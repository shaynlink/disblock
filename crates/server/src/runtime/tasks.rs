//! Durable dynamic tasks emitted by program flows.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use disblock_program::{Scope, Value};
use sqlx::types::Json;
use sqlx::{PgPool, Postgres, Transaction};
use tokio::sync::Notify;
use uuid::Uuid;

/// The shortest pause between two claims, so a backlog runs batch by batch.
const MIN_DELAY: Duration = Duration::from_secs(1);
/// The longest wait on this machine's clock before reading the database's again.
const MAX_DELAY: Duration = Duration::from_hours(24);
/// Pause after a failed claim: every bot retries, so an unreachable database
/// must not get a query, and an error report, from each of them every second.
pub(crate) const RETRY_DELAY: Duration = Duration::from_mins(1);

/// Wakes an environment's scheduler when one of its runs stores a task, so the
/// scheduler sleeps until the next due task instead of polling the database.
/// A run may outlive the worker it started on: it finds the current one here.
#[derive(Debug, Default)]
pub(crate) struct Wakeups(Mutex<HashMap<Uuid, Arc<Notify>>>);

impl Wakeups {
    /// The signal of one environment. It keeps one wake-up sent while nobody
    /// waits.
    pub(crate) fn of(&self, environment_id: Uuid) -> Arc<Notify> {
        Arc::clone(
            self.0
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .entry(environment_id)
                .or_default(),
        )
    }
}

#[derive(Debug)]
pub(crate) struct DueTask {
    pub(crate) id: Uuid,
    pub(crate) event_name: String,
    pub(crate) payload: Json<Value>,
}

#[derive(Debug)]
struct DebounceIdentity {
    scope: String,
    scope_id: String,
    key: String,
}

/// Inputs needed to replace one delayed custom event for a scoped debounce key.
pub(crate) struct DebounceRequest<'a> {
    pub(crate) environment_id: Uuid,
    pub(crate) scope: Scope,
    pub(crate) scope_id: &'a str,
    pub(crate) key: &'a str,
    pub(crate) seconds: u32,
    pub(crate) event_name: &'a str,
    pub(crate) payload: Value,
}

fn scope_name(scope: Scope) -> &'static str {
    match scope {
        Scope::Local => "local",
        Scope::Bot => "bot",
        Scope::Guild => "guild",
        Scope::Channel => "channel",
        Scope::Member => "member",
        Scope::User => "user",
        Scope::Message => "message",
        Scope::Server => "server",
    }
}

fn debounce_identity(environment_id: Uuid, scope: &str, scope_id: &str, key: &str) -> String {
    format!("{environment_id}:{scope}:{scope_id}:{key}")
}

/// Store a task to be claimed by the owning environment's runtime at or after `timestamp`.
pub(crate) async fn schedule(
    db: &PgPool,
    environment_id: Uuid,
    timestamp: i64,
    event_name: &str,
    payload: Value,
) -> Result<Uuid, sqlx::Error> {
    let id = Uuid::new_v4();
    sqlx::query!(
        "INSERT INTO bot_scheduled_tasks (id, environment_id, event_name, payload, run_at) \
         VALUES ($1, $2, $3, $4, to_timestamp($5::double precision))",
        id,
        environment_id,
        event_name,
        Json(payload) as _,
        timestamp as f64,
    )
    .execute(db)
    .await?;
    Ok(id)
}

/// Cancel one still-pending task. It is intentionally idempotent.
pub(crate) async fn cancel(db: &PgPool, environment_id: Uuid, id: Uuid) -> Result<(), sqlx::Error> {
    let mut tx = db.begin().await?;
    cancel_pending(&mut tx, environment_id, id).await?;
    // Keep the replacement mapping accurate even when the caller cancels a debounce task
    // explicitly. The predicate cannot remove a newer replacement for the same scoped key.
    forget_debounce(&mut tx, environment_id, id).await?;
    tx.commit().await
}

/// Cancel `id` unless it already ran or was cancelled.
async fn cancel_pending(
    tx: &mut Transaction<'_, Postgres>,
    environment_id: Uuid,
    id: Uuid,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "UPDATE bot_scheduled_tasks SET cancelled_at = now() \
         WHERE id = $1 AND environment_id = $2 AND cancelled_at IS NULL AND executed_at IS NULL",
        id,
        environment_id,
    )
    .execute(&mut **tx)
    .await
    .map(drop)
}

/// Drop the debounce mapping that still points at `task_id`.
async fn forget_debounce(
    tx: &mut Transaction<'_, Postgres>,
    environment_id: Uuid,
    task_id: Uuid,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "DELETE FROM bot_debounces WHERE environment_id = $1 AND task_id = $2",
        environment_id,
        task_id,
    )
    .execute(&mut **tx)
    .await
    .map(drop)
}

/// Serialize every operation on one debounce key until the transaction ends.
async fn lock_debounce(
    tx: &mut Transaction<'_, Postgres>,
    identity: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
        identity,
    )
    .execute(&mut **tx)
    .await
    .map(drop)
}

/// Replace the pending delayed custom event for one scoped key. The advisory transaction lock
/// makes two gateway deliveries for the same debounce key deterministic even with many workers.
pub(crate) async fn debounce(db: &PgPool, request: DebounceRequest<'_>) -> Result<(), sqlx::Error> {
    let DebounceRequest {
        environment_id,
        scope,
        scope_id,
        key,
        seconds,
        event_name,
        payload,
    } = request;
    let scope = scope_name(scope);
    let identity = debounce_identity(environment_id, scope, scope_id, key);
    let mut tx = db.begin().await?;
    lock_debounce(&mut tx, &identity).await?;
    let prior = sqlx::query_scalar!(
        "SELECT task_id FROM bot_debounces \
         WHERE environment_id = $1 AND scope = $2 AND scope_id = $3 AND key = $4",
        environment_id,
        scope,
        scope_id,
        key,
    )
    .fetch_optional(&mut *tx)
    .await?;
    if let Some(id) = prior {
        cancel_pending(&mut tx, environment_id, id).await?;
    }
    let id = Uuid::new_v4();
    sqlx::query!(
        "INSERT INTO bot_scheduled_tasks (id, environment_id, event_name, payload, run_at) \
         VALUES ($1, $2, $3, $4, now() + ($5::bigint * interval '1 second'))",
        id,
        environment_id,
        event_name,
        Json(payload) as _,
        i64::from(seconds),
    )
    .execute(&mut *tx)
    .await?;
    sqlx::query!(
        "INSERT INTO bot_debounces (environment_id, scope, scope_id, key, task_id) \
         VALUES ($1, $2, $3, $4, $5) \
         ON CONFLICT (environment_id, scope, scope_id, key) DO UPDATE \
         SET task_id = EXCLUDED.task_id, updated_at = now()",
        environment_id,
        scope,
        scope_id,
        key,
        id,
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await
}

/// Atomically claim a small due batch. `SKIP LOCKED` permits a future
/// multi-worker runtime without executing the same task twice.
pub(crate) async fn claim_due(
    db: &PgPool,
    environment_id: Uuid,
    limit: i64,
) -> Result<Vec<DueTask>, sqlx::Error> {
    // Read candidates first, then serialize every mapped debounce claim with the same advisory
    // lock used by `debounce`. This makes the deadline race deterministic: whichever operation
    // acquires that lock first wins. A newer debounce always prevents an older task from running.
    let candidates = sqlx::query_scalar!(
        "SELECT id FROM bot_scheduled_tasks \
         WHERE environment_id = $1 AND run_at <= now() \
           AND cancelled_at IS NULL AND executed_at IS NULL \
         ORDER BY run_at, id \
         LIMIT $2",
        environment_id,
        limit,
    )
    .fetch_all(db)
    .await?;

    let mut due = Vec::with_capacity(candidates.len());
    for id in candidates {
        if let Some(task) = claim_one(db, environment_id, id).await? {
            due.push(task);
        }
    }
    Ok(due)
}

/// How long until the environment's next pending task is due, on the database's
/// clock; `None` when none is pending.
pub(crate) async fn next_delay(
    db: &PgPool,
    environment_id: Uuid,
) -> Result<Option<Duration>, sqlx::Error> {
    let seconds = sqlx::query_scalar!(
        "SELECT EXTRACT(EPOCH FROM min(run_at) - now())::float8 FROM bot_scheduled_tasks \
         WHERE environment_id = $1 AND cancelled_at IS NULL AND executed_at IS NULL",
        environment_id,
    )
    .fetch_one(db)
    .await?;
    Ok(seconds.map(|seconds| {
        Duration::from_secs_f64(seconds.clamp(MIN_DELAY.as_secs_f64(), MAX_DELAY.as_secs_f64()))
    }))
}

async fn claim_one(
    db: &PgPool,
    environment_id: Uuid,
    id: Uuid,
) -> Result<Option<DueTask>, sqlx::Error> {
    let mut tx = db.begin().await?;
    let mapping = sqlx::query_as!(
        DebounceIdentity,
        "SELECT scope, scope_id, key FROM bot_debounces \
         WHERE environment_id = $1 AND task_id = $2",
        environment_id,
        id,
    )
    .fetch_optional(&mut *tx)
    .await?;

    if let Some(mapping) = &mapping {
        let identity = debounce_identity(
            environment_id,
            &mapping.scope,
            &mapping.scope_id,
            &mapping.key,
        );
        lock_debounce(&mut tx, &identity).await?;
    }

    let task = sqlx::query_as!(
        DueTask,
        r#"SELECT id, event_name, payload AS "payload: Json<Value>" FROM bot_scheduled_tasks
           WHERE id = $1 AND environment_id = $2 AND run_at <= now()
             AND cancelled_at IS NULL AND executed_at IS NULL
           FOR UPDATE SKIP LOCKED"#,
        id,
        environment_id,
    )
    .fetch_optional(&mut *tx)
    .await?;
    let Some(task) = task else {
        tx.commit().await?;
        return Ok(None);
    };

    if let Some(mapping) = &mapping {
        let still_current = sqlx::query_scalar!(
            r#"SELECT EXISTS (SELECT 1 FROM bot_debounces
               WHERE environment_id = $1 AND scope = $2 AND scope_id = $3 AND key = $4 AND task_id = $5)
               AS "still_current!""#,
            environment_id,
            mapping.scope,
            mapping.scope_id,
            mapping.key,
            id,
        )
        .fetch_one(&mut *tx)
        .await?;
        if !still_current {
            // A newer debounce won while this claim was waiting on its advisory lock. Mark this
            // obsolete task canceled as a defensive cleanup; it must never emit its old event.
            sqlx::query!(
                "UPDATE bot_scheduled_tasks SET cancelled_at = now() \
                 WHERE id = $1 AND environment_id = $2 AND executed_at IS NULL",
                id,
                environment_id,
            )
            .execute(&mut *tx)
            .await?;
            tx.commit().await?;
            return Ok(None);
        }
    }

    sqlx::query!(
        "UPDATE bot_scheduled_tasks SET executed_at = now() \
         WHERE id = $1 AND environment_id = $2 AND cancelled_at IS NULL AND executed_at IS NULL",
        id,
        environment_id,
    )
    .execute(&mut *tx)
    .await?;
    forget_debounce(&mut tx, environment_id, task.id).await?;
    tx.commit().await?;
    Ok(Some(task))
}

#[cfg(test)]
mod tests {
    use super::*;
    use disblock_core::test_support::bot_with_environments;

    #[sqlx::test(migrations = "../../migrations")]
    async fn only_the_scheduling_environment_claims_its_tasks(db: PgPool) {
        let fixture = bot_with_environments(&db).await;
        let due = time::OffsetDateTime::now_utc().unix_timestamp() - 1;
        let task = schedule(&db, fixture.test, due, "remind", Value::Null(()))
            .await
            .expect("schedule");

        cancel(&db, fixture.production, task)
            .await
            .expect("cancel from production");
        assert!(
            claim_due(&db, fixture.production, 25)
                .await
                .expect("production claim")
                .is_empty(),
            "production must not run a test task"
        );

        let claimed = claim_due(&db, fixture.test, 25).await.expect("test claim");
        assert_eq!(
            claimed.iter().map(|task| task.id).collect::<Vec<_>>(),
            vec![task],
            "production's cancel must not reach a test task"
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn waits_for_the_next_pending_task(db: PgPool) {
        let fixture = bot_with_environments(&db).await;
        let now = time::OffsetDateTime::now_utc().unix_timestamp();
        let next = async |environment_id| next_delay(&db, environment_id).await.expect("next");
        assert_eq!(next(fixture.test).await, None, "nothing is pending");

        let distant = schedule(&db, fixture.test, now + 90 * 86_400, "a", Value::Null(()))
            .await
            .expect("distant task");
        assert_eq!(next(fixture.test).await, Some(MAX_DELAY));
        assert_eq!(
            next(fixture.production).await,
            None,
            "a test task must not wake production"
        );

        let soon = schedule(&db, fixture.test, now + 600, "b", Value::Null(()))
            .await
            .expect("soon task");
        let delay = next(fixture.test).await.expect("a pending task");
        assert!(
            (Duration::from_secs(540)..=Duration::from_secs(600)).contains(&delay),
            "{delay:?}"
        );

        let overdue = schedule(&db, fixture.test, now - 60, "c", Value::Null(()))
            .await
            .expect("overdue task");
        assert_eq!(next(fixture.test).await, Some(MIN_DELAY));

        for task in [distant, soon, overdue] {
            cancel(&db, fixture.test, task).await.expect("cancel");
        }
        assert_eq!(next(fixture.test).await, None, "cancelled tasks are over");
    }

    #[tokio::test]
    async fn keeps_a_wakeup_for_a_scheduler_that_is_not_waiting_yet() {
        let wakeups = Wakeups::default();
        let environment = Uuid::new_v4();
        wakeups.of(environment).notify_one();
        tokio::time::timeout(Duration::from_secs(1), wakeups.of(environment).notified())
            .await
            .expect("the stored wake-up");
        tokio::time::timeout(
            Duration::from_millis(20),
            wakeups.of(Uuid::new_v4()).notified(),
        )
        .await
        .expect_err("another environment must not wake");
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn debounces_each_environment_apart(db: PgPool) {
        let fixture = bot_with_environments(&db).await;
        for environment_id in [fixture.production, fixture.test] {
            debounce(
                &db,
                DebounceRequest {
                    environment_id,
                    scope: Scope::Bot,
                    scope_id: "0",
                    key: "sync",
                    seconds: 60,
                    event_name: "sync",
                    payload: Value::Null(()),
                },
            )
            .await
            .expect("debounce");
        }

        let pending: i64 = sqlx::query_scalar!(
            r#"SELECT count(*) AS "count!" FROM bot_scheduled_tasks
               WHERE cancelled_at IS NULL AND environment_id = ANY($1)"#,
            &[fixture.production, fixture.test],
        )
        .fetch_one(&db)
        .await
        .expect("pending tasks");
        assert_eq!(
            pending, 2,
            "a test debounce must not replace production's pending event"
        );
    }
}
