//! Discord outgoing interaction webhooks.

use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::HeaderMap;
use axum::{Json, Router, routing};
use disblock_program::{Bilingual, French};
use ring::signature::{ED25519, UnparsedPublicKey};
use serde::Deserialize;
use sqlx::PgPool;
use time::OffsetDateTime;
use twilight_model::application::interaction::{Interaction, InteractionType};
use twilight_model::http::interaction::{InteractionResponse, InteractionResponseType};
use uuid::Uuid;

use crate::AppState;
use disblock_core::error::ApiError;
use disblock_runtime::interaction_ack::ACK_TIMEOUT;
use disblock_runtime::interaction_keys::InteractionKeys;

const SIGNATURE_HEADER: &str = "x-signature-ed25519";
const TIMESTAMP_HEADER: &str = "x-signature-timestamp";
const TIMESTAMP_TOLERANCE_SECONDS: u64 = 300;

pub fn routes() -> Router<AppState> {
    Router::new().route("/interactions/{id}", routing::post(handle))
}

async fn handle(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<InteractionResponse>, ApiError> {
    let now = OffsetDateTime::now_utc().unix_timestamp();
    authenticate(
        state.runtime.interaction_keys(),
        &state.db,
        id,
        &headers,
        &body,
        now,
    )
    .await?;
    if interaction_kind(&body)? == InteractionType::Ping {
        let response = pong(&state.db, id).await?;
        state.runtime.recheck_after_portal_save(id);
        return Ok(Json(response));
    }
    let interaction: Interaction = serde_json::from_slice(&body).map_err(|_| invalid())?;
    match interaction.kind {
        InteractionType::ApplicationCommandAutocomplete => {
            let response = state
                .runtime
                .http_autocomplete(id, interaction)
                .await
                .map_err(runtime_error)?
                .ok_or_else(|| {
                    ApiError::BadRequest(Bilingual::new(
                        "invalid autocomplete interaction",
                        "interaction d'autocomplétion non valide",
                    ))
                })?;
            Ok(Json(response))
        }
        _ => {
            let receiver = state
                .runtime
                .dispatch_http_interaction(id, interaction)
                .await
                .map_err(runtime_error)?;
            Ok(Json(receiver.response(ACK_TIMEOUT).await))
        }
    }
}

/// Check that the request comes from Discord for this enabled environment: the
/// Ed25519 signature over the timestamp and body, with the application's
/// public key, and a timestamp within 5 minutes of `now`. The headers are
/// checked first, and the key comes from memory: a forged request costs no
/// database query.
async fn authenticate(
    keys: &InteractionKeys,
    db: &PgPool,
    id: Uuid,
    headers: &HeaderMap,
    body: &[u8],
    now: i64,
) -> Result<(), ApiError> {
    let signature = headers
        .get(SIGNATURE_HEADER)
        .and_then(|value| value.to_str().ok())
        .ok_or(ApiError::Unauthorized)?;
    let timestamp = headers
        .get(TIMESTAMP_HEADER)
        .and_then(|value| value.to_str().ok())
        .ok_or(ApiError::Unauthorized)?;
    if !is_fresh_timestamp(timestamp, now) {
        return Err(ApiError::Unauthorized);
    }
    let public_key = keys.get(db, id).await?.ok_or(ApiError::Unauthorized)?;
    if !verify_signature(&public_key, timestamp, body, signature) {
        return Err(ApiError::Unauthorized);
    }
    Ok(())
}

/// Read only the interaction type, so Discord's endpoint check is answered
/// whatever other fields its `PING` carries.
fn interaction_kind(body: &[u8]) -> Result<InteractionType, ApiError> {
    #[derive(Deserialize)]
    struct Kind {
        #[serde(rename = "type")]
        kind: InteractionType,
    }
    serde_json::from_slice::<Kind>(body)
        .map(|kind| kind.kind)
        .map_err(|_| invalid())
}

fn invalid() -> ApiError {
    ApiError::BadRequest(Bilingual::new(
        "invalid Discord interaction",
        "interaction Discord non valide",
    ))
}

/// Answer Discord's endpoint check, and remember that it reached the bot.
async fn pong(db: &PgPool, id: Uuid) -> Result<InteractionResponse, ApiError> {
    sqlx::query!(
        "UPDATE bots SET interactions_verified_at = now()
         WHERE id = $1 AND interactions_verified_at IS NULL",
        id,
    )
    .execute(db)
    .await?;
    Ok(InteractionResponse {
        kind: InteractionResponseType::Pong,
        data: None,
    })
}

fn is_fresh_timestamp(timestamp: &str, now: i64) -> bool {
    timestamp
        .parse::<i64>()
        .ok()
        .is_some_and(|sent| sent.abs_diff(now) <= TIMESTAMP_TOLERANCE_SECONDS)
}

fn runtime_error(error: disblock_runtime::RuntimeError) -> ApiError {
    match error {
        disblock_runtime::RuntimeError::NotFound => ApiError::NotFound,
        disblock_runtime::RuntimeError::Database(error) => ApiError::Database(error),
        disblock_runtime::RuntimeError::Crypto(error) => ApiError::Crypto(error),
        disblock_runtime::RuntimeError::Program(error) => ApiError::BadRequest(error.bilingual()),
        error @ disblock_runtime::RuntimeError::TokenRejected => {
            ApiError::Discord(error.to_string())
        }
        disblock_runtime::RuntimeError::Discord(error) => ApiError::Discord(error.en),
    }
}

fn verify_signature(public_key: &str, timestamp: &str, body: &[u8], signature: &str) -> bool {
    let Ok(public_key) = hex::decode(public_key) else {
        return false;
    };
    let Ok(signature) = hex::decode(signature) else {
        return false;
    };
    let mut message = Vec::with_capacity(timestamp.len() + body.len());
    message.extend_from_slice(timestamp.as_bytes());
    message.extend_from_slice(body);
    UnparsedPublicKey::new(&ED25519, public_key)
        .verify(&message, &signature)
        .is_ok()
}

#[cfg(test)]
mod tests {
    use axum::http::{HeaderMap, HeaderValue};
    use ring::rand::SystemRandom;
    use ring::signature::{Ed25519KeyPair, KeyPair as _};
    use sqlx::PgPool;
    use twilight_model::application::interaction::InteractionType;
    use twilight_model::http::interaction::InteractionResponseType;
    use uuid::Uuid;

    use super::{
        SIGNATURE_HEADER, TIMESTAMP_HEADER, authenticate, interaction_kind, is_fresh_timestamp,
        pong, verify_signature,
    };
    use disblock_core::error::ApiError;
    use disblock_runtime::interaction_keys::InteractionKeys;

    const NOW: i64 = 1_800_000_000;
    const PING: &str = r#"{"id":"1","application_id":"2","type":1,"token":"token","version":1}"#;

    fn key_pair() -> Ed25519KeyPair {
        let document = Ed25519KeyPair::generate_pkcs8(&SystemRandom::new()).expect("pkcs8");
        Ed25519KeyPair::from_pkcs8(document.as_ref()).expect("key pair")
    }

    fn signed_headers(key: &Ed25519KeyPair, timestamp: i64, body: &str) -> HeaderMap {
        let timestamp = timestamp.to_string();
        let mut message = timestamp.clone().into_bytes();
        message.extend_from_slice(body.as_bytes());
        let mut headers = HeaderMap::new();
        headers.insert(
            SIGNATURE_HEADER,
            HeaderValue::from_str(&hex::encode(key.sign(&message))).expect("signature"),
        );
        headers.insert(
            TIMESTAMP_HEADER,
            HeaderValue::from_str(&timestamp).expect("timestamp"),
        );
        headers
    }

    async fn insert_bot(db: &PgPool, public_key: &str, enabled: bool) -> Uuid {
        let owner = Uuid::new_v4();
        let bot = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, 'tester')",
            owner,
            owner.to_string(),
        )
        .execute(db)
        .await
        .expect("user");
        sqlx::query!(
            "INSERT INTO bots (id, owner_id, application_id, name, enabled)
             VALUES ($1, $2, $3, 'bot', $4)",
            bot,
            owner,
            bot.to_string(),
            enabled,
        )
        .execute(db)
        .await
        .expect("bot");
        sqlx::query!("INSERT INTO bot_environments
                (id, bot_id, slug, application_id, token_nonce, token_ciphertext, interaction_public_key)
             VALUES ($1, $1, 'production', $2, '\\x00'::bytea, '\\x00'::bytea, $3)", bot, bot.to_string(), public_key)
        .execute(db)
        .await
        .expect("production environment");
        bot
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn answers_a_signed_ping_and_marks_the_endpoint_verified(db: PgPool) {
        let key = key_pair();
        let bot = insert_bot(&db, &hex::encode(key.public_key()), true).await;

        authenticate(
            &InteractionKeys::default(),
            &db,
            bot,
            &signed_headers(&key, NOW, PING),
            PING.as_bytes(),
            NOW,
        )
        .await
        .expect("authenticated");
        assert_eq!(
            interaction_kind(PING.as_bytes()).expect("kind"),
            InteractionType::Ping
        );

        let response = pong(&db, bot).await.expect("pong");
        assert_eq!(response.kind, InteractionResponseType::Pong);
        let verified = sqlx::query_scalar!(
            "SELECT interactions_verified_at FROM bots WHERE id = $1",
            bot,
        )
        .fetch_one(&db)
        .await
        .expect("bot");
        assert!(verified.is_some());
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn reads_the_keys_from_memory_until_invalidated(db: PgPool) {
        let key = key_pair();
        let bot = insert_bot(&db, &hex::encode(key.public_key()), true).await;
        let keys = InteractionKeys::default();
        let headers = signed_headers(&key, NOW, PING);
        authenticate(&keys, &db, bot, &headers, PING.as_bytes(), NOW)
            .await
            .expect("authenticated");

        // Unknown ids and later requests are answered from memory.
        sqlx::query!("UPDATE bots SET enabled = false WHERE id = $1", bot)
            .execute(&db)
            .await
            .expect("disable");
        let unknown =
            authenticate(&keys, &db, Uuid::new_v4(), &headers, PING.as_bytes(), NOW).await;
        assert!(matches!(unknown, Err(ApiError::Unauthorized)));
        authenticate(&keys, &db, bot, &headers, PING.as_bytes(), NOW)
            .await
            .expect("still in memory");

        keys.invalidate();
        let disabled = authenticate(&keys, &db, bot, &headers, PING.as_bytes(), NOW).await;
        assert!(matches!(disabled, Err(ApiError::Unauthorized)));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn rejects_a_tampered_body(db: PgPool) {
        let key = key_pair();
        let bot = insert_bot(&db, &hex::encode(key.public_key()), true).await;
        let tampered = PING.replace(r#""token":"token""#, r#""token":"other""#);
        let result = authenticate(
            &InteractionKeys::default(),
            &db,
            bot,
            &signed_headers(&key, NOW, PING),
            tampered.as_bytes(),
            NOW,
        )
        .await;
        assert!(matches!(result, Err(ApiError::Unauthorized)));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn rejects_a_stale_timestamp(db: PgPool) {
        let key = key_pair();
        let bot = insert_bot(&db, &hex::encode(key.public_key()), true).await;
        let sent = NOW - 301;
        let result = authenticate(
            &InteractionKeys::default(),
            &db,
            bot,
            &signed_headers(&key, sent, PING),
            PING.as_bytes(),
            NOW,
        )
        .await;
        assert!(matches!(result, Err(ApiError::Unauthorized)));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn rejects_a_disabled_bot(db: PgPool) {
        let key = key_pair();
        let bot = insert_bot(&db, &hex::encode(key.public_key()), false).await;
        let result = authenticate(
            &InteractionKeys::default(),
            &db,
            bot,
            &signed_headers(&key, NOW, PING),
            PING.as_bytes(),
            NOW,
        )
        .await;
        assert!(matches!(result, Err(ApiError::Unauthorized)));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn rejects_a_bot_without_a_public_key(db: PgPool) {
        let key = key_pair();
        let bot = insert_bot(&db, "", true).await;
        let result = authenticate(
            &InteractionKeys::default(),
            &db,
            bot,
            &signed_headers(&key, NOW, PING),
            PING.as_bytes(),
            NOW,
        )
        .await;
        assert!(matches!(result, Err(ApiError::Unauthorized)));
    }

    #[test]
    fn verifies_the_rfc8032_ed25519_vector() {
        assert!(verify_signature(
            "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a",
            "",
            b"",
            "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155\
             5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"
                .replace(char::is_whitespace, "")
                .as_str(),
        ));
    }

    #[test]
    fn rejects_a_tampered_signature() {
        assert!(!verify_signature(
            "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a",
            "",
            b"x",
            "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155\
             5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"
                .replace(char::is_whitespace, "")
                .as_str(),
        ));
    }

    #[test]
    fn rejects_stale_or_invalid_timestamps() {
        assert!(is_fresh_timestamp("1000", 700));
        assert!(!is_fresh_timestamp("699", 1000));
        assert!(!is_fresh_timestamp("not-a-timestamp", 1000));
    }
}
