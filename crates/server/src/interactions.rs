//! Discord outgoing interaction webhooks.

use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::HeaderMap;
use axum::{Json, Router, routing};
use ring::signature::{ED25519, UnparsedPublicKey};
use time::OffsetDateTime;
use twilight_model::application::interaction::{Interaction, InteractionType};
use twilight_model::http::interaction::{InteractionResponse, InteractionResponseType};
use uuid::Uuid;

use crate::AppState;
use crate::error::ApiError;
use crate::runtime::dispatch;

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
    let public_key: Option<String> =
        sqlx::query_scalar("SELECT interaction_public_key FROM bots WHERE id = $1 AND enabled")
            .bind(id)
            .fetch_optional(&state.db)
            .await?;
    let public_key = public_key
        .filter(|key| !key.is_empty())
        .ok_or(ApiError::Unauthorized)?;

    let signature = headers
        .get(SIGNATURE_HEADER)
        .and_then(|value| value.to_str().ok())
        .ok_or(ApiError::Unauthorized)?;
    let timestamp = headers
        .get(TIMESTAMP_HEADER)
        .and_then(|value| value.to_str().ok())
        .ok_or(ApiError::Unauthorized)?;
    if !is_fresh_timestamp(timestamp, OffsetDateTime::now_utc().unix_timestamp())
        || !verify_signature(&public_key, timestamp, &body, signature)
    {
        return Err(ApiError::Unauthorized);
    }

    let interaction: Interaction = serde_json::from_slice(&body)
        .map_err(|_| ApiError::BadRequest("invalid Discord interaction".to_owned()))?;
    if interaction.kind == InteractionType::Ping {
        return Ok(Json(InteractionResponse {
            kind: InteractionResponseType::Pong,
            data: None,
        }));
    }

    if interaction.kind == InteractionType::ApplicationCommandAutocomplete {
        let response = state
            .runtime
            .http_autocomplete(id, interaction)
            .await
            .map_err(runtime_error)?
            .ok_or_else(|| ApiError::BadRequest("invalid autocomplete interaction".to_owned()))?;
        return Ok(Json(response));
    }

    let response = dispatch::http_deferred_response(&interaction);
    state
        .runtime
        .dispatch_http_interaction(id, interaction)
        .await
        .map_err(runtime_error)?;
    Ok(Json(response))
}

fn is_fresh_timestamp(timestamp: &str, now: i64) -> bool {
    timestamp
        .parse::<i64>()
        .ok()
        .is_some_and(|sent| sent.abs_diff(now) <= TIMESTAMP_TOLERANCE_SECONDS)
}

fn runtime_error(error: crate::runtime::RuntimeError) -> ApiError {
    match error {
        crate::runtime::RuntimeError::NotFound => ApiError::NotFound,
        crate::runtime::RuntimeError::Database(error) => ApiError::Database(error),
        crate::runtime::RuntimeError::Crypto(error) => ApiError::Crypto(error),
        crate::runtime::RuntimeError::Program(error) => ApiError::BadRequest(error.to_string()),
        crate::runtime::RuntimeError::Discord(error) => ApiError::Discord(error),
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
    use super::{is_fresh_timestamp, verify_signature};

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
