//! Sends the queued deliveries: signed, one at a time per webhook, and again
//! later when the address does not answer with success.
//!
//! No database connection is held while an address answers. A delivery is taken
//! by moving its next attempt ahead, so one interrupted by a restart is simply
//! made again: receivers recognize it by its `webhook-id`.

use std::collections::HashSet;
use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use reqwest::StatusCode;
use reqwest::header::{CONTENT_TYPE, USER_AGENT};
use ring::hmac;
use serde_json::Value;
use sqlx::PgPool;
use time::OffsetDateTime;
use tokio::task::JoinSet;
use uuid::Uuid;

use super::events::gather_failed_runs;
use crate::crypto::TokenCipher;
use crate::runtime::outbound::{self, Refused};

const POLL_INTERVAL: Duration = Duration::from_secs(2);
const GATHER_INTERVAL: Duration = Duration::from_secs(15);
const ANSWER_TIMEOUT: Duration = Duration::from_secs(10);
/// The webhooks served at the same time.
const CONCURRENCY: usize = 8;
/// The wait after each failed attempt, in seconds: 1 minute, 5 minutes, 30
/// minutes, 2 hours, 8 hours and 24 hours. One more attempt than there are
/// waits is made, over about a day and a half.
const RETRY_AFTER_SECONDS: [f64; 6] = [60.0, 300.0, 1_800.0, 7_200.0, 28_800.0, 86_400.0];
pub const MAX_ATTEMPTS: i32 = RETRY_AFTER_SECONDS.len() as i32 + 1;
/// A webhook is turned off when a delivery used up its attempts and nothing
/// got through for this long.
pub const GIVE_UP_AFTER_DAYS: i32 = 3;
const RETENTION_DAYS: i32 = 30;
const USER_AGENT_NAME: &str = "disblock-webhooks/1.0";
pub const SECRET_PREFIX: &str = "whsec_";

/// What an attempt needs, taken from the queue.
pub(super) struct Attempt {
    id: Uuid,
    webhook_id: Uuid,
    payload: Value,
    url: String,
    secret_nonce: Vec<u8>,
    secret_ciphertext: Vec<u8>,
}

struct Failure {
    status: Option<StatusCode>,
    reason: String,
}

/// Send what is due, for as long as the process runs. `http` refuses private
/// addresses and follows no redirect: owners choose the addresses.
pub async fn run(db: PgPool, cipher: TokenCipher, http: reqwest::Client) {
    let mut poll = tokio::time::interval(POLL_INTERVAL);
    let mut gather = tokio::time::interval(GATHER_INTERVAL);
    let mut sending: JoinSet<Uuid> = JoinSet::new();
    let mut busy: HashSet<Uuid> = HashSet::new();
    loop {
        tokio::select! {
            _ = poll.tick() => {}
            Some(done) = sending.join_next() => match done {
                Ok(webhook_id) => {
                    busy.remove(&webhook_id);
                }
                Err(error) => {
                    tracing::error!(%error, "a webhook delivery stopped halfway");
                    // Which webhook it was is lost: serve every one again once
                    // the others are done.
                    if sending.is_empty() {
                        busy.clear();
                    }
                }
            },
            _ = gather.tick() => {
                if let Err(error) = gather_failed_runs(&db).await {
                    tracing::error!(%error, "could not gather the failed runs for webhooks");
                }
            }
        }
        let free = CONCURRENCY.saturating_sub(sending.len());
        if free == 0 {
            continue;
        }
        match take_due(&db, &busy, free).await {
            Ok(attempts) => {
                for attempt in attempts {
                    busy.insert(attempt.webhook_id);
                    let (db, cipher, http) = (db.clone(), cipher.clone(), http.clone());
                    sending.spawn(async move {
                        let webhook_id = attempt.webhook_id;
                        if let Err(error) = deliver(&db, &cipher, &http, attempt).await {
                            tracing::error!(webhook = %webhook_id, %error, "could not record a webhook delivery");
                        }
                        webhook_id
                    });
                }
            }
            Err(error) => tracing::error!(%error, "could not read the webhook deliveries due"),
        }
    }
}

/// Take the oldest delivery due of up to `count` webhooks that are not `busy`.
pub(super) async fn take_due(
    db: &PgPool,
    busy: &HashSet<Uuid>,
    count: usize,
) -> Result<Vec<Attempt>, sqlx::Error> {
    let busy: Vec<Uuid> = busy.iter().copied().collect();
    sqlx::query_as!(
        Attempt,
        "WITH due AS (
           SELECT d.id FROM webhook_deliveries d
           JOIN outgoing_webhooks w ON w.id = d.webhook_id AND w.enabled
           WHERE d.status = 'pending' AND d.next_attempt_at <= now()
             AND d.webhook_id <> ALL($1)
             AND NOT EXISTS (
               SELECT 1 FROM webhook_deliveries earlier
               WHERE earlier.webhook_id = d.webhook_id AND earlier.status = 'pending'
                 AND (earlier.next_attempt_at, earlier.id) < (d.next_attempt_at, d.id)
             )
           ORDER BY d.next_attempt_at
           LIMIT $2
           FOR UPDATE OF d SKIP LOCKED
         )
         UPDATE webhook_deliveries d
         SET attempts = d.attempts + 1,
             next_attempt_at = now() + make_interval(
               secs => ($3::float8[])[least(d.attempts + 1, cardinality($3::float8[]))]
             )
         FROM outgoing_webhooks w, due
         WHERE d.id = due.id AND w.id = d.webhook_id
         RETURNING d.id, d.webhook_id, d.payload, w.url, w.secret_nonce, w.secret_ciphertext",
        &busy,
        i64::try_from(count).unwrap_or(i64::MAX),
        &RETRY_AFTER_SECONDS[..],
    )
    .fetch_all(db)
    .await
}

pub(super) async fn deliver(
    db: &PgPool,
    cipher: &TokenCipher,
    http: &reqwest::Client,
    attempt: Attempt,
) -> Result<(), sqlx::Error> {
    let secret = cipher.open_outgoing_webhook_secret(
        attempt.webhook_id,
        &attempt.secret_nonce,
        &attempt.secret_ciphertext,
    );
    let outcome = match secret {
        Ok(secret) => send(http, &attempt, &secret).await,
        Err(error) => {
            tracing::error!(webhook = %attempt.webhook_id, %error, "cannot open a webhook's signing secret");
            Err(Failure {
                status: None,
                reason: "the signing secret cannot be read: make a new one".to_owned(),
            })
        }
    };
    match outcome {
        Ok(status) => record_success(db, &attempt, status).await,
        Err(failure) => record_failure(db, &attempt, &failure).await,
    }
}

async fn send(
    http: &reqwest::Client,
    attempt: &Attempt,
    secret: &str,
) -> Result<StatusCode, Failure> {
    let id = attempt.id.to_string();
    let body = attempt.payload.to_string();
    let timestamp = OffsetDateTime::now_utc().unix_timestamp();
    let response = http
        .post(&attempt.url)
        .timeout(ANSWER_TIMEOUT)
        .header(USER_AGENT, USER_AGENT_NAME)
        .header(CONTENT_TYPE, "application/json")
        .header("webhook-id", &id)
        .header("webhook-timestamp", timestamp.to_string())
        .header(
            "webhook-signature",
            signature(secret, &id, timestamp, &body),
        )
        .body(body)
        .send()
        .await
        .map_err(|error| Failure {
            status: None,
            reason: unanswered(&error),
        })?;
    let status = response.status();
    if status.is_success() {
        Ok(status)
    } else {
        Err(Failure {
            status: Some(status),
            reason: format!("the address answered {}", status.as_u16()),
        })
    }
}

/// Why there was no answer, without the address: it may hold a secret.
fn unanswered(error: &reqwest::Error) -> String {
    if let Some(refused) = outbound::refusal(error) {
        match refused {
            Refused::Resolve(_) | Refused::NoAddress => "the address's host was not found",
            Refused::PrivateLiteral | Refused::InternalName | Refused::PrivateAddress => {
                "the address is not reachable from the Internet"
            }
        }
        .to_owned()
    } else if error.is_timeout() {
        format!(
            "the address did not answer within {} seconds",
            ANSWER_TIMEOUT.as_secs()
        )
    } else if error.is_connect() {
        "could not connect to the address".to_owned()
    } else {
        "the connection to the address was interrupted".to_owned()
    }
}

/// The `webhook-signature` header of the Standard Webhooks specification, which
/// existing libraries check: HMAC-SHA256 of the ID, the time and the body.
pub(super) fn signature(secret: &str, id: &str, timestamp: i64, body: &str) -> String {
    let encoded = secret.strip_prefix(SECRET_PREFIX).unwrap_or(secret);
    // Every secret is made here, in base64; any other text signs as it is.
    let key = BASE64
        .decode(encoded)
        .unwrap_or_else(|_| encoded.as_bytes().to_vec());
    let key = hmac::Key::new(hmac::HMAC_SHA256, &key);
    let digest = hmac::sign(&key, format!("{id}.{timestamp}.{body}").as_bytes());
    format!("v1,{}", BASE64.encode(digest))
}

async fn record_success(
    db: &PgPool,
    attempt: &Attempt,
    status: StatusCode,
) -> Result<(), sqlx::Error> {
    let mut tx = db.begin().await?;
    sqlx::query!(
        "UPDATE webhook_deliveries
         SET status = 'delivered', response_status = $2, error = NULL
         WHERE id = $1",
        attempt.id,
        i32::from(status.as_u16()),
    )
    .execute(&mut *tx)
    .await?;
    sqlx::query!(
        "UPDATE outgoing_webhooks SET failing_since = NULL
         WHERE id = $1 AND failing_since IS NOT NULL",
        attempt.webhook_id,
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await
}

/// Keep why the attempt failed. The delivery is over after its last attempt,
/// and the webhook is turned off when nothing got through for days, or at once
/// when its address says it is gone.
async fn record_failure(
    db: &PgPool,
    attempt: &Attempt,
    failure: &Failure,
) -> Result<(), sqlx::Error> {
    let mut tx = db.begin().await?;
    let ended = sqlx::query_scalar!(
        r#"UPDATE webhook_deliveries
           SET status = CASE WHEN attempts >= $4 THEN 'failed' ELSE 'pending' END,
               response_status = $2, error = $3
           WHERE id = $1 AND status = 'pending'
           RETURNING status = 'failed' AS "ended!""#,
        attempt.id,
        failure.status.map(|status| i32::from(status.as_u16())),
        failure.reason,
        MAX_ATTEMPTS,
    )
    .fetch_optional(&mut *tx)
    .await?
    .unwrap_or(false);
    let gave_up = sqlx::query_scalar!(
        r#"UPDATE outgoing_webhooks
           SET failing_since = COALESCE(failing_since, now()),
               enabled = enabled AND NOT over.over,
               gave_up_at = CASE WHEN enabled AND over.over THEN now() ELSE gave_up_at END
           FROM (SELECT id, $2 OR ($4 AND COALESCE(
                          failing_since < now() - make_interval(days => $3), FALSE)) AS over
                 FROM outgoing_webhooks WHERE id = $1) over
           WHERE outgoing_webhooks.id = over.id
           RETURNING over.over AS "gave_up!""#,
        attempt.webhook_id,
        failure.status == Some(StatusCode::GONE),
        GIVE_UP_AFTER_DAYS,
        ended,
    )
    .fetch_optional(&mut *tx)
    .await?;
    if gave_up == Some(true) {
        drop_pending(&mut tx, attempt.webhook_id).await?;
    }
    tx.commit().await
}

/// End the deliveries a webhook turned off was still to make: they can be sent
/// again by hand, and do not all leave at once when it is turned on again.
pub async fn drop_pending(
    conn: &mut sqlx::PgConnection,
    webhook_id: Uuid,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "UPDATE webhook_deliveries
         SET status = 'failed', error = COALESCE(error, 'the webhook was turned off')
         WHERE webhook_id = $1 AND status = 'pending'",
        webhook_id,
    )
    .execute(conn)
    .await
    .map(drop)
}

/// Forget the deliveries older than the history the app shows.
pub async fn delete_expired(db: &PgPool) -> Result<u64, sqlx::Error> {
    let deleted = sqlx::query!(
        "DELETE FROM webhook_deliveries WHERE created_at < now() - make_interval(days => $1)",
        RETENTION_DAYS,
    )
    .execute(db)
    .await?;
    Ok(deleted.rows_affected())
}
