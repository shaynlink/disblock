//! Outgoing webhooks: the addresses Disblock calls when something happens to a
//! bot. `events` queues what happens, `delivery` sends it.
//!
//! The app and the public API manage them through the same functions, each
//! after checking who asks. A signing secret is shown once, when it is made.

pub mod delivery;
#[cfg(test)]
mod tests;

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Json, Router, routing};
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use reqwest::Url;
use serde::{Deserialize, Serialize};
use serde_json::json;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use crate::auth::CurrentUser;
use delivery::SECRET_PREFIX;
use disblock_core::error::ApiError;
use disblock_core::events::{self, EventKind};
use disblock_core::plans::BotPlan;
use disblock_core::signals;
use disblock_program::Bilingual;
use disblock_runtime::outbound;

const MAX_URL_CHARS: usize = 2_000;
const MAX_DELIVERIES: i64 = 50;
fn over_limit() -> ApiError {
    ApiError::Conflict(Bilingual::new(
        "this bot's plan has no more webhooks: turn another one off, or upgrade the bot",
        "l'offre de ce bot n'a plus de webhook disponible : désactivez-en un autre, ou changez d'offre",
    ))
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/bots/{id}/outgoing-webhooks",
            routing::get(list_route).post(create_route),
        )
        .route(
            "/bots/{id}/outgoing-webhooks/{webhook}",
            routing::patch(update_route).delete(delete_route),
        )
        .route(
            "/bots/{id}/outgoing-webhooks/{webhook}/secret",
            routing::post(renew_secret_route),
        )
        .route(
            "/bots/{id}/outgoing-webhooks/{webhook}/test",
            routing::post(test_route),
        )
        .route(
            "/bots/{id}/outgoing-webhooks/{webhook}/deliveries",
            routing::get(deliveries_route),
        )
        .route(
            "/bots/{id}/outgoing-webhooks/{webhook}/deliveries/{delivery}/replay",
            routing::post(replay_route),
        )
}

/// A webhook, named by its owner, its bot and its own ID: one of another
/// account does not exist.
#[derive(Debug, Clone, Copy)]
pub struct WebhookRef {
    pub owner_id: Uuid,
    pub bot_id: Uuid,
    pub id: Uuid,
}

#[derive(Debug, Serialize)]
pub struct Webhook {
    pub id: Uuid,
    pub url: String,
    pub events: Vec<EventKind>,
    pub enabled: bool,
    /// On, but past what the bot's plan has: it receives nothing.
    pub over_limit: bool,
    /// When Disblock turned it off, because its address kept failing.
    #[serde(with = "time::serde::rfc3339::option")]
    pub gave_up_at: Option<OffsetDateTime>,
    /// The first failure since a delivery last got through.
    #[serde(with = "time::serde::rfc3339::option")]
    pub failing_since: Option<OffsetDateTime>,
    #[serde(with = "time::serde::rfc3339")]
    pub created_at: OffsetDateTime,
}

/// A webhook with its new signing secret, never readable again.
#[derive(Debug, Serialize)]
pub struct WebhookWithSecret {
    #[serde(flatten)]
    pub webhook: Webhook,
    pub secret: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewWebhook {
    pub url: String,
    pub events: Vec<EventKind>,
}

/// What to change; the rest stays.
#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WebhookChanges {
    pub url: Option<String>,
    pub events: Option<Vec<EventKind>>,
    pub enabled: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct Delivery {
    pub id: Uuid,
    pub event: String,
    /// `pending`, `delivered` or `failed`.
    pub status: String,
    pub attempts: i32,
    /// The HTTP status the address last answered with; `null` without an answer.
    pub response_status: Option<i32>,
    pub error: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    pub created_at: OffsetDateTime,
    /// When it is sent again; `null` once it is over.
    #[serde(with = "time::serde::rfc3339::option")]
    pub next_attempt_at: Option<OffsetDateTime>,
}

struct WebhookRow {
    id: Uuid,
    url: String,
    events: Vec<String>,
    enabled: bool,
    gave_up_at: Option<OffsetDateTime>,
    failing_since: Option<OffsetDateTime>,
    created_at: OffsetDateTime,
}

impl From<WebhookRow> for Webhook {
    fn from(row: WebhookRow) -> Self {
        Self {
            id: row.id,
            url: row.url,
            events: row
                .events
                .iter()
                .filter_map(|name| EventKind::parse(name))
                .collect(),
            enabled: row.enabled,
            over_limit: false,
            gave_up_at: row.gave_up_at,
            failing_since: row.failing_since,
            created_at: row.created_at,
        }
    }
}

/// The address of a webhook: HTTPS, on the public Internet.
fn checked_url(url: &str) -> Result<String, ApiError> {
    let refuse = |en: &str, fr: &str| Err(ApiError::BadRequest(Bilingual::new(en, fr)));
    let url = url.trim();
    if url.chars().count() > MAX_URL_CHARS {
        return refuse(
            &format!("a webhook's address takes at most {MAX_URL_CHARS} characters"),
            &format!("l'adresse d'un webhook fait {MAX_URL_CHARS} caractères au plus"),
        );
    }
    let Ok(parsed) = Url::parse(url) else {
        return refuse(
            "a webhook's address is a full URL, such as https://example.com/disblock",
            "l'adresse d'un webhook est une URL complète, comme https://example.com/disblock",
        );
    };
    let Some(host) = parsed.host_str().filter(|_| parsed.scheme() == "https") else {
        return refuse(
            "a webhook's address starts with https://",
            "l'adresse d'un webhook commence par https://",
        );
    };
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return refuse(
            "a webhook's address holds no user name or password",
            "l'adresse d'un webhook ne contient ni nom d'utilisateur ni mot de passe",
        );
    }
    if outbound::check_host(host).is_err() {
        return refuse(
            "a webhook's address must be reachable from the Internet",
            "l'adresse d'un webhook doit être accessible depuis Internet",
        );
    }
    Ok(parsed.into())
}

/// The events in their canonical order, each once.
fn checked_events(mut events: Vec<EventKind>) -> Result<Vec<String>, ApiError> {
    events.sort_unstable();
    events.dedup();
    if events.is_empty() {
        return Err(ApiError::BadRequest(Bilingual::new(
            "choose at least one event",
            "choisissez au moins un événement",
        )));
    }
    Ok(events
        .into_iter()
        .map(|event| event.as_str().to_owned())
        .collect())
}

fn new_secret() -> String {
    let mut bytes = [0_u8; 32];
    rand::fill(&mut bytes);
    format!("{SECRET_PREFIX}{}", BASE64.encode(bytes))
}

/// How many webhooks the bot's plan sends to.
async fn allowed_webhooks(state: &AppState, owner_id: Uuid, bot_id: Uuid) -> Result<i64, ApiError> {
    Ok(BotPlan::load(&state.db, bot_id, Some(owner_id))
        .await?
        .ok_or(ApiError::NotFound)?
        .plan
        .limits()
        .outgoing_webhooks)
}

/// The webhooks of a bot, oldest first.
pub async fn list(
    state: &AppState,
    owner_id: Uuid,
    bot_id: Uuid,
) -> Result<Vec<Webhook>, ApiError> {
    let mut left = allowed_webhooks(state, owner_id, bot_id).await?;
    let rows = sqlx::query_as!(
        WebhookRow,
        "SELECT id, url, events, enabled, gave_up_at, failing_since, created_at
         FROM outgoing_webhooks WHERE bot_id = $1 ORDER BY created_at, id",
        bot_id,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(rows
        .into_iter()
        .map(|row| {
            let mut webhook = Webhook::from(row);
            if webhook.enabled {
                webhook.over_limit = left <= 0;
                left -= 1;
            }
            webhook
        })
        .collect())
}

pub async fn find(state: &AppState, webhook: WebhookRef) -> Result<Webhook, ApiError> {
    list(state, webhook.owner_id, webhook.bot_id)
        .await?
        .into_iter()
        .find(|found| found.id == webhook.id)
        .ok_or(ApiError::NotFound)
}

pub async fn create(
    state: &AppState,
    owner_id: Uuid,
    bot_id: Uuid,
    new: NewWebhook,
) -> Result<WebhookWithSecret, ApiError> {
    let allowed = allowed_webhooks(state, owner_id, bot_id).await?;
    let url = checked_url(&new.url)?;
    let events = checked_events(new.events)?;
    let id = Uuid::new_v4();
    let secret = new_secret();
    let sealed = state.cipher.seal_outgoing_webhook_secret(id, &secret)?;
    let row = sqlx::query_as!(
        WebhookRow,
        "INSERT INTO outgoing_webhooks (id, bot_id, url, events, secret_nonce, secret_ciphertext)
         SELECT $1, $2, $3, $4, $5, $6
         WHERE (SELECT count(*) FROM outgoing_webhooks WHERE bot_id = $2) < $7
         RETURNING id, url, events, enabled, gave_up_at, failing_since, created_at",
        id,
        bot_id,
        url,
        &events,
        sealed.nonce,
        sealed.ciphertext,
        allowed,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| {
        ApiError::Conflict(Bilingual::new(
            format!("this bot's plan has {allowed} at most, delete a webhook or upgrade the bot"),
            format!(
                "l'offre de ce bot en permet {allowed} au plus, supprimez un webhook ou changez d'offre"
            ),
        ))
    })?;
    state.posthog.capture(
        "outgoing_webhook_created",
        owner_id,
        json!({ "bot_id": bot_id, "events": events }),
    );
    Ok(WebhookWithSecret {
        webhook: row.into(),
        secret,
    })
}

/// Turning a webhook on again, or changing its address, forgets its failures.
pub async fn update(
    state: &AppState,
    webhook: WebhookRef,
    changes: WebhookChanges,
) -> Result<Webhook, ApiError> {
    if changes.enabled == Some(true) {
        let allowed = allowed_webhooks(state, webhook.owner_id, webhook.bot_id).await?;
        let others = list(state, webhook.owner_id, webhook.bot_id)
            .await?
            .iter()
            .filter(|other| other.enabled && other.id != webhook.id)
            .count();
        if i64::try_from(others).is_ok_and(|others| others >= allowed) {
            return Err(over_limit());
        }
    }
    let url = changes.url.as_deref().map(checked_url).transpose()?;
    let events = changes.events.map(checked_events).transpose()?;
    let mut tx = state.db.begin().await?;
    let row = sqlx::query_as!(
        WebhookRow,
        "UPDATE outgoing_webhooks w
         SET url = COALESCE($4, w.url),
             events = COALESCE($5, w.events),
             enabled = COALESCE($6, w.enabled),
             gave_up_at = CASE WHEN COALESCE($6, w.enabled) THEN NULL ELSE w.gave_up_at END,
             failing_since = CASE
               WHEN (COALESCE($6, FALSE) AND NOT w.enabled) OR COALESCE($4 <> w.url, FALSE) THEN NULL
               ELSE w.failing_since END,
             -- The runs that failed before it asked are not told.
             runs_seen_until = CASE
               WHEN w.enabled AND 'runs.failed' = ANY(w.events) THEN w.runs_seen_until
               ELSE now() END,
             updated_at = now()
         FROM bots b
         WHERE w.id = $1 AND w.bot_id = $2 AND b.id = w.bot_id AND b.owner_id = $3
         RETURNING w.id, w.url, w.events, w.enabled, w.gave_up_at, w.failing_since, w.created_at",
        webhook.id,
        webhook.bot_id,
        webhook.owner_id,
        url,
        events.as_deref(),
        changes.enabled,
    )
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(ApiError::NotFound)?;
    if !row.enabled {
        delivery::drop_pending(&mut tx, row.id).await?;
    }
    tx.commit().await?;
    find(state, webhook).await
}

pub async fn delete(state: &AppState, webhook: WebhookRef) -> Result<(), ApiError> {
    let deleted = sqlx::query!(
        "DELETE FROM outgoing_webhooks w USING bots b
         WHERE w.id = $1 AND w.bot_id = $2 AND b.id = w.bot_id AND b.owner_id = $3",
        webhook.id,
        webhook.bot_id,
        webhook.owner_id,
    )
    .execute(&state.db)
    .await?;
    if deleted.rows_affected() == 0 {
        return Err(ApiError::NotFound);
    }
    Ok(())
}

/// Sign with a new secret from now on; the old one stops at once.
pub async fn renew_secret(
    state: &AppState,
    webhook: WebhookRef,
) -> Result<WebhookWithSecret, ApiError> {
    let found = find(state, webhook).await?;
    let secret = new_secret();
    let sealed = state
        .cipher
        .seal_outgoing_webhook_secret(found.id, &secret)?;
    sqlx::query!(
        "UPDATE outgoing_webhooks
         SET secret_nonce = $2, secret_ciphertext = $3, updated_at = now()
         WHERE id = $1",
        found.id,
        sealed.nonce,
        sealed.ciphertext,
    )
    .execute(&state.db)
    .await?;
    Ok(WebhookWithSecret {
        webhook: found,
        secret,
    })
}

/// Refuse to send to a webhook that is off, or past what the plan has.
async fn require_sending(state: &AppState, webhook: WebhookRef) -> Result<(), ApiError> {
    let found = find(state, webhook).await?;
    if !found.enabled {
        return Err(ApiError::Conflict(Bilingual::new(
            "this webhook is off, turn it on first",
            "ce webhook est désactivé, activez-le d'abord",
        )));
    }
    if found.over_limit {
        return Err(over_limit());
    }
    Ok(())
}

/// Queue a test event, sent within seconds.
pub async fn test(state: &AppState, webhook: WebhookRef) -> Result<Delivery, ApiError> {
    require_sending(state, webhook).await?;
    let mut conn = state.db.acquire().await?;
    let id = events::test(&mut conn, webhook.id).await?;
    drop(conn);
    delivery_by_id(state, webhook.id, id).await
}

/// Send a delivery again, whatever became of it, with the same ID and content.
pub async fn replay(
    state: &AppState,
    webhook: WebhookRef,
    delivery_id: Uuid,
) -> Result<Delivery, ApiError> {
    require_sending(state, webhook).await?;
    sqlx::query!(
        "UPDATE webhook_deliveries
         SET status = 'pending', attempts = 0, next_attempt_at = now(),
             response_status = NULL, error = NULL
         WHERE id = $1 AND webhook_id = $2",
        delivery_id,
        webhook.id,
    )
    .execute(&state.db)
    .await?;
    signals::QUEUED.send();
    delivery_by_id(state, webhook.id, delivery_id).await
}

async fn delivery_by_id(
    state: &AppState,
    webhook_id: Uuid,
    delivery_id: Uuid,
) -> Result<Delivery, ApiError> {
    sqlx::query_as!(
        Delivery,
        r#"SELECT id, event, status, attempts, response_status, error, created_at,
                  CASE WHEN status = 'pending' THEN next_attempt_at END AS next_attempt_at
           FROM webhook_deliveries WHERE id = $1 AND webhook_id = $2"#,
        delivery_id,
        webhook_id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(ApiError::NotFound)
}

/// The latest deliveries of a webhook, latest first.
pub async fn deliveries(state: &AppState, webhook: WebhookRef) -> Result<Vec<Delivery>, ApiError> {
    let found = find(state, webhook).await?;
    let deliveries = sqlx::query_as!(
        Delivery,
        r#"SELECT id, event, status, attempts, response_status, error, created_at,
                  CASE WHEN status = 'pending' THEN next_attempt_at END AS next_attempt_at
           FROM webhook_deliveries WHERE webhook_id = $1
           ORDER BY created_at DESC, id LIMIT $2"#,
        found.id,
        MAX_DELIVERIES,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(deliveries)
}

async fn list_route(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(bot_id): Path<Uuid>,
) -> Result<Json<Vec<Webhook>>, ApiError> {
    Ok(Json(list(&state, user.id, bot_id).await?))
}

async fn create_route(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(bot_id): Path<Uuid>,
    Json(body): Json<NewWebhook>,
) -> Result<(StatusCode, Json<WebhookWithSecret>), ApiError> {
    let created = create(&state, user.id, bot_id, body).await?;
    Ok((StatusCode::CREATED, Json(created)))
}

fn owned(user: &CurrentUser, (bot_id, id): (Uuid, Uuid)) -> WebhookRef {
    WebhookRef {
        owner_id: user.id,
        bot_id,
        id,
    }
}

async fn update_route(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(path): Path<(Uuid, Uuid)>,
    Json(body): Json<WebhookChanges>,
) -> Result<Json<Webhook>, ApiError> {
    Ok(Json(update(&state, owned(&user, path), body).await?))
}

async fn delete_route(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(path): Path<(Uuid, Uuid)>,
) -> Result<StatusCode, ApiError> {
    delete(&state, owned(&user, path)).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn renew_secret_route(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(path): Path<(Uuid, Uuid)>,
) -> Result<Json<WebhookWithSecret>, ApiError> {
    Ok(Json(renew_secret(&state, owned(&user, path)).await?))
}

async fn test_route(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(path): Path<(Uuid, Uuid)>,
) -> Result<(StatusCode, Json<Delivery>), ApiError> {
    let queued = test(&state, owned(&user, path)).await?;
    Ok((StatusCode::ACCEPTED, Json(queued)))
}

async fn deliveries_route(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(path): Path<(Uuid, Uuid)>,
) -> Result<Json<Vec<Delivery>>, ApiError> {
    Ok(Json(deliveries(&state, owned(&user, path)).await?))
}

async fn replay_route(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((bot_id, id, delivery_id)): Path<(Uuid, Uuid, Uuid)>,
) -> Result<(StatusCode, Json<Delivery>), ApiError> {
    let queued = replay(&state, owned(&user, (bot_id, id)), delivery_id).await?;
    Ok((StatusCode::ACCEPTED, Json(queued)))
}
