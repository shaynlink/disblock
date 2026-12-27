//! What outgoing webhooks tell, and how it enters their queue.
//!
//! An event is one insert, made where it happens and in the same transaction
//! when there is one: nothing is sent for what was rolled back, and nothing
//! that happened is lost if the process stops. A bot without a webhook for the
//! event costs an index lookup and writes nothing.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;
use uuid::Uuid;

use crate::plans::Plan;
use crate::signals;
use crate::suspension::SuspensionReason;

/// The shortest time between two gatherings of the failed runs.
pub const RUNS_WINDOW: Duration = Duration::from_mins(5);
/// Runs are recorded a moment after they end: the newest wait for the next
/// gathering.
pub const RUNS_SETTLE: Duration = Duration::from_secs(10);
/// Older failures are no longer news. Longer than the hour between two passes
/// that catch up.
const RUNS_LOOKBACK_MINUTES: i32 = 90;
/// The distinct failures one delivery details, the most frequent first.
const MAX_FAILURES: i64 = 20;
const MAX_ERROR_CHARS: i32 = 500;
/// The webhooks looked at in one transaction.
const RUNS_BATCH: usize = 20;

/// An event a webhook can ask for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub enum EventKind {
    #[serde(rename = "deployment.succeeded")]
    DeploymentSucceeded,
    #[serde(rename = "deployment.failed")]
    DeploymentFailed,
    #[serde(rename = "runs.failed")]
    RunsFailed,
    #[serde(rename = "token.rejected")]
    TokenRejected,
    #[serde(rename = "quota.reached")]
    QuotaReached,
    #[serde(rename = "bot.suspended")]
    BotSuspended,
}

impl EventKind {
    pub const ALL: [Self; 6] = [
        Self::DeploymentSucceeded,
        Self::DeploymentFailed,
        Self::RunsFailed,
        Self::TokenRejected,
        Self::QuotaReached,
        Self::BotSuspended,
    ];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::DeploymentSucceeded => "deployment.succeeded",
            Self::DeploymentFailed => "deployment.failed",
            Self::RunsFailed => "runs.failed",
            Self::TokenRejected => "token.rejected",
            Self::QuotaReached => "quota.reached",
            Self::BotSuspended => "bot.suspended",
        }
    }

    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|event| event.as_str() == name)
    }
}

/// The event of a test delivery: a webhook cannot ask for it.
pub const TEST_EVENT: &str = "webhook.test";

/// The value `plan_limits` gives to bots without a subscription.
const FREE: &str = "free";

/// How many webhooks each plan sends to, by the value its subscriptions hold.
fn plan_limits() -> (Vec<String>, Vec<i64>) {
    Plan::ALL
        .into_iter()
        .map(|plan| {
            (
                plan.subscription_value().unwrap_or(FREE).to_owned(),
                plan.limits().outgoing_webhooks,
            )
        })
        .unzip()
}

/// The body of a delivery, but for the bot, which the insert adds to `data`.
fn payload(event: &str, data: &Value) -> Value {
    let now = OffsetDateTime::now_utc();
    json!({
        "type": event,
        "timestamp": now
            .replace_nanosecond(0)
            .unwrap_or(now)
            .format(&Rfc3339)
            .unwrap_or_default(),
        "data": data,
    })
}

/// Queue `event` for the webhooks of `bot_id` that ask for it. A bot with more
/// webhooks on than its plan has, since it left a better one, only tells the
/// oldest.
async fn emit(
    conn: &mut PgConnection,
    bot_id: Uuid,
    event: EventKind,
    data: Value,
) -> Result<(), sqlx::Error> {
    let (plans, limits) = plan_limits();
    let queued = sqlx::query!(
        "INSERT INTO webhook_deliveries (id, webhook_id, event, payload)
         SELECT gen_random_uuid(), w.id, $2,
                jsonb_set($3, '{data,bot}', jsonb_build_object('id', b.id, 'name', b.name))
         FROM outgoing_webhooks w
         JOIN bots b ON b.id = w.bot_id
         LEFT JOIN bot_subscriptions s
           ON s.bot_id = b.id AND s.status IN ('active', 'trialing')
         JOIN unnest($4::text[], $5::int8[]) AS allowed(plan, webhooks)
           ON allowed.plan = COALESCE(s.plan, $6)
         WHERE w.bot_id = $1 AND w.enabled AND $2 = ANY(w.events)
           AND (SELECT count(*) FROM outgoing_webhooks older
                WHERE older.bot_id = w.bot_id AND older.enabled
                  AND (older.created_at, older.id) < (w.created_at, w.id)) < allowed.webhooks",
        bot_id,
        event.as_str(),
        payload(event.as_str(), &data),
        &plans,
        &limits,
        FREE,
    )
    .execute(conn)
    .await?;
    if queued.rows_affected() > 0 {
        signals::QUEUED.send();
    }
    Ok(())
}

/// A deployment ended, `outcome` saying why when it failed.
pub async fn deployment(
    conn: &mut PgConnection,
    environment_id: Uuid,
    version_id: i64,
    outcome: Result<(), &str>,
) -> Result<(), sqlx::Error> {
    let Some(deployed) = sqlx::query!(
        "SELECT e.bot_id, e.slug, v.version
         FROM bot_environments e
         JOIN bot_versions v ON v.bot_id = e.bot_id
         WHERE e.id = $1 AND v.id = $2",
        environment_id,
        version_id,
    )
    .fetch_optional(&mut *conn)
    .await?
    else {
        return Ok(());
    };
    let mut data = json!({ "environment": deployed.slug, "version": deployed.version });
    let event = match outcome {
        Ok(()) => EventKind::DeploymentSucceeded,
        Err(reason) => {
            data["reason"] = json!(reason);
            EventKind::DeploymentFailed
        }
    };
    emit(conn, deployed.bot_id, event, data).await
}

/// Discord started to refuse the token of one of the bot's environments.
pub async fn token_rejected(
    conn: &mut PgConnection,
    bot_id: Uuid,
    environment: &str,
) -> Result<(), sqlx::Error> {
    let data = json!({ "environment": environment });
    emit(conn, bot_id, EventKind::TokenRejected, data).await
}

/// The bot ran as many times as `limit` allows this month: its runs are refused.
pub async fn quota_reached(
    conn: &mut PgConnection,
    bot_id: Uuid,
    limit: i32,
) -> Result<(), sqlx::Error> {
    let data = json!({ "monthly_runs": limit });
    emit(conn, bot_id, EventKind::QuotaReached, data).await
}

pub async fn bot_suspended(
    conn: &mut PgConnection,
    bot_id: Uuid,
    reason: SuspensionReason,
    note: Option<&str>,
) -> Result<(), sqlx::Error> {
    let data = json!({ "reason": reason, "note": note });
    emit(conn, bot_id, EventKind::BotSuspended, data).await
}

/// Queue a delivery that only checks the address answers.
pub async fn test(conn: &mut PgConnection, webhook_id: Uuid) -> Result<Uuid, sqlx::Error> {
    let id = sqlx::query_scalar!(
        "INSERT INTO webhook_deliveries (id, webhook_id, event, payload)
         SELECT gen_random_uuid(), w.id, $2,
                jsonb_set($3, '{data,bot}', jsonb_build_object('id', b.id, 'name', b.name))
         FROM outgoing_webhooks w JOIN bots b ON b.id = w.bot_id
         WHERE w.id = $1
         RETURNING id",
        webhook_id,
        TEST_EVENT,
        payload(TEST_EVENT, &json!({})),
    )
    .fetch_one(conn)
    .await?;
    signals::QUEUED.send();
    Ok(id)
}

/// Tell the runs that failed since each webhook was last told, one delivery per
/// webhook however many failed.
pub async fn gather_failed_runs(db: &PgPool) -> Result<(), sqlx::Error> {
    let until = sqlx::query_scalar!(
        r#"SELECT now() - make_interval(secs => $1) AS "until!""#,
        RUNS_SETTLE.as_secs_f64(),
    )
    .fetch_one(db)
    .await?;
    while gather_batch(db, until).await? == RUNS_BATCH {}
    Ok(())
}

/// Tell the runs that failed before `until` to the webhooks that wait the
/// longest. Returns how many were looked at.
async fn gather_batch(db: &PgPool, until: OffsetDateTime) -> Result<usize, sqlx::Error> {
    let (plans, limits) = plan_limits();
    let mut tx = db.begin().await?;
    let due = sqlx::query!(
        r#"SELECT w.id, w.bot_id,
                  greatest(w.runs_seen_until, $1::timestamptz - make_interval(mins => $2)) AS "since!"
           FROM outgoing_webhooks w
           LEFT JOIN bot_subscriptions s
             ON s.bot_id = w.bot_id AND s.status IN ('active', 'trialing')
           JOIN unnest($4::text[], $5::int8[]) AS allowed(plan, webhooks)
             ON allowed.plan = COALESCE(s.plan, $6)
           WHERE w.enabled AND 'runs.failed' = ANY(w.events)
             AND (SELECT count(*) FROM outgoing_webhooks older
                  WHERE older.bot_id = w.bot_id AND older.enabled
                    AND (older.created_at, older.id) < (w.created_at, w.id)) < allowed.webhooks
             AND w.runs_seen_until < $1
           ORDER BY w.runs_seen_until
           LIMIT $3
           FOR UPDATE OF w SKIP LOCKED"#,
        until,
        RUNS_LOOKBACK_MINUTES,
        RUNS_BATCH as i64,
        &plans,
        &limits,
        FREE,
    )
    .fetch_all(&mut *tx)
    .await?;
    for webhook in &due {
        let failures = sqlx::query!(
            r#"SELECT e.slug AS "environment?", x.trigger, left(x.error, $4) AS error,
                      count(*) AS "count!", max(x.created_at) AS "last_at!",
                      (sum(count(*)) OVER ())::int8 AS "total!"
               FROM executions x
               LEFT JOIN bot_environments e ON e.id = x.environment_id
               WHERE x.bot_id = $1 AND NOT x.success
                 AND x.created_at > $2 AND x.created_at <= $3
               GROUP BY 1, 2, 3
               ORDER BY 4 DESC, 5 DESC
               LIMIT $5"#,
            webhook.bot_id,
            webhook.since,
            until,
            MAX_ERROR_CHARS,
            MAX_FAILURES,
        )
        .fetch_all(&mut *tx)
        .await?;
        if let Some(first) = failures.first() {
            let data = json!({
                "since": rfc3339(webhook.since),
                "until": rfc3339(until),
                "total": first.total,
                "failures": failures
                    .iter()
                    .map(|failure| json!({
                        "environment": failure.environment,
                        "trigger": failure.trigger,
                        "error": failure.error,
                        "count": failure.count,
                        "last_at": rfc3339(failure.last_at),
                    }))
                    .collect::<Vec<_>>(),
            });
            sqlx::query!(
                "INSERT INTO webhook_deliveries (id, webhook_id, event, payload)
                 SELECT gen_random_uuid(), $1, $2,
                        jsonb_set($3, '{data,bot}', jsonb_build_object('id', b.id, 'name', b.name))
                 FROM bots b WHERE b.id = $4",
                webhook.id,
                EventKind::RunsFailed.as_str(),
                payload(EventKind::RunsFailed.as_str(), &data),
                webhook.bot_id,
            )
            .execute(&mut *tx)
            .await?;
        }
        sqlx::query!(
            "UPDATE outgoing_webhooks SET runs_seen_until = $2 WHERE id = $1",
            webhook.id,
            until,
        )
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(due.len())
}

fn rfc3339(at: OffsetDateTime) -> String {
    at.format(&Rfc3339).unwrap_or_default()
}
