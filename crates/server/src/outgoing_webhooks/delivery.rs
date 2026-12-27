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
use tokio::time::Instant;
use uuid::Uuid;

use disblock_core::crypto::TokenCipher;
use disblock_core::events::{RUNS_SETTLE, RUNS_WINDOW, gather_failed_runs};
use disblock_core::signals;
use disblock_runtime::outbound::{self, Refused};

/// The shortest pause between two looks at the queue.
const MIN_DELAY: Duration = Duration::from_secs(1);
/// The longest wait on this machine's clock before reading the database's again.
const MAX_DELAY: Duration = Duration::from_hours(24);
/// The pause after the database did not answer.
const RETRY_DELAY: Duration = Duration::from_mins(1);
/// A signal is sent from inside a transaction: the queue is looked at again
/// until it is surely committed.
const COMMIT_GRACE: Duration = Duration::from_secs(10);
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

/// When the failed runs are gathered: soon after the first failure, then at
/// most once per window while there are more.
#[derive(Default)]
struct Gathering {
    last_failure: Option<Instant>,
    last: Option<Instant>,
}

impl Gathering {
    /// When to gather next; `None` while every failure was looked at.
    fn next(&self) -> Option<Instant> {
        let settled = self.last_failure? + RUNS_SETTLE;
        match self.last {
            Some(last) if settled <= last => None,
            Some(last) => Some(settled.max(last + RUNS_WINDOW)),
            None => Some(settled),
        }
    }
}

/// Send what is due, for as long as the process runs. `http` refuses private
/// addresses and follows no redirect: owners choose the addresses.
///
/// The database is only read when a signal, a retry or a gathering is due.
pub async fn run(db: PgPool, cipher: TokenCipher, http: reqwest::Client) {
    let mut queued = signals::QUEUED.listen();
    let mut runs_failed = signals::RUNS_FAILED.listen();
    let started = Instant::now();
    let mut gathering = Gathering {
        last_failure: Some(started),
        last: None,
    };
    let mut committed = started;
    // When to look at the queue: now, for what was left before this start,
    // then when the next attempt is due. `None` while nothing is pending.
    let mut next_look = Some(started);
    let mut sending: JoinSet<Uuid> = JoinSet::new();
    let mut busy: HashSet<Uuid> = HashSet::new();
    loop {
        tokio::select! {
            // The senders live as long as the process.
            _ = queued.changed() => committed = Instant::now() + COMMIT_GRACE,
            _ = runs_failed.changed() => {
                gathering.last_failure = Some(Instant::now());
                continue;
            }
            () = sleep_until(next_look) => {}
            () = sleep_until(gathering.next()) => {
                gathering.last = Some(Instant::now());
                if let Err(error) = gather_failed_runs(&db).await {
                    tracing::error!(%error, "could not gather the failed runs for webhooks");
                    gathering.last_failure = gathering.last;
                }
            }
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
        }
        let free = CONCURRENCY.saturating_sub(sending.len());
        if free == 0 {
            // The first delivery to end makes room, and looks again.
            next_look = None;
            continue;
        }
        let delay = match take_due(&db, &busy, free).await {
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
                next_delay(&db, &busy).await
            }
            Err(error) => Err(error),
        };
        let now = Instant::now();
        next_look = match delay {
            Ok(_) if now < committed => Some(now + MIN_DELAY),
            Ok(delay) => delay.map(|delay| now + delay),
            Err(error) => {
                tracing::error!(%error, "could not read the webhook deliveries due");
                Some(now + RETRY_DELAY)
            }
        };
    }
}

/// Wait until `at`, or forever without one.
async fn sleep_until(at: Option<Instant>) {
    match at {
        Some(at) => tokio::time::sleep_until(at).await,
        None => std::future::pending().await,
    }
}

/// How long until the next attempt of a webhook that is not `busy`, on the
/// database's clock; `None` when none is pending.
pub(super) async fn next_delay(
    db: &PgPool,
    busy: &HashSet<Uuid>,
) -> Result<Option<Duration>, sqlx::Error> {
    let busy: Vec<Uuid> = busy.iter().copied().collect();
    let seconds = sqlx::query_scalar!(
        "SELECT EXTRACT(EPOCH FROM min(d.next_attempt_at) - now())::float8
         FROM webhook_deliveries d
         JOIN outgoing_webhooks w ON w.id = d.webhook_id AND w.enabled
         WHERE d.status = 'pending' AND d.webhook_id <> ALL($1)",
        &busy,
    )
    .fetch_one(db)
    .await?;
    Ok(seconds.map(|seconds| {
        Duration::from_secs_f64(seconds.clamp(MIN_DELAY.as_secs_f64(), MAX_DELAY.as_secs_f64()))
    }))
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

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn gathers_soon_after_a_failure_then_once_per_window() {
        let start = Instant::now();
        let mut gathering = Gathering::default();
        assert_eq!(gathering.next(), None, "nothing failed");

        gathering.last_failure = Some(start);
        let first = start + RUNS_SETTLE;
        assert_eq!(gathering.next(), Some(first));
        gathering.last = Some(first);
        assert_eq!(gathering.next(), None, "every failure was looked at");

        // Too recent for the first gathering, or soon after it.
        for failure in [
            start + Duration::from_secs(5),
            start + Duration::from_secs(60),
        ] {
            gathering.last_failure = Some(failure);
            assert_eq!(gathering.next(), Some(first + RUNS_WINDOW));
        }
        let later = start + Duration::from_hours(1);
        gathering.last_failure = Some(later);
        assert_eq!(gathering.next(), Some(later + RUNS_SETTLE));
    }
}
