//! Durable dynamic tasks emitted by program flows.

use disblock_program::Value;
use sqlx::PgPool;
use sqlx::types::Json;
use uuid::Uuid;

#[derive(Debug, sqlx::FromRow)]
pub(crate) struct DueTask {
    pub(crate) event_name: String,
    pub(crate) payload: Json<Value>,
}

/// Store a task to be claimed by the owning bot's runtime at or after `timestamp`.
pub(crate) async fn schedule(
    db: &PgPool,
    bot_id: Uuid,
    timestamp: i64,
    event_name: &str,
    payload: Value,
) -> Result<Uuid, sqlx::Error> {
    let id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO bot_scheduled_tasks (id, bot_id, event_name, payload, run_at) \
         VALUES ($1, $2, $3, $4, to_timestamp($5::double precision))",
    )
    .bind(id)
    .bind(bot_id)
    .bind(event_name)
    .bind(Json(payload))
    .bind(timestamp as f64)
    .execute(db)
    .await?;
    Ok(id)
}

/// Cancel one still-pending task. It is intentionally idempotent.
pub(crate) async fn cancel(db: &PgPool, bot_id: Uuid, id: Uuid) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE bot_scheduled_tasks SET cancelled_at = now() \
         WHERE id = $1 AND bot_id = $2 AND cancelled_at IS NULL AND executed_at IS NULL",
    )
    .bind(id)
    .bind(bot_id)
    .execute(db)
    .await?;
    Ok(())
}

/// Atomically claim a small due batch. `SKIP LOCKED` permits a future
/// multi-worker runtime without executing the same task twice.
pub(crate) async fn claim_due(
    db: &PgPool,
    bot_id: Uuid,
    limit: i64,
) -> Result<Vec<DueTask>, sqlx::Error> {
    sqlx::query_as(
        "WITH due AS ( \
             SELECT id FROM bot_scheduled_tasks \
             WHERE bot_id = $1 AND run_at <= now() \
               AND cancelled_at IS NULL AND executed_at IS NULL \
             ORDER BY run_at, id \
             FOR UPDATE SKIP LOCKED \
             LIMIT $2 \
         ) \
         UPDATE bot_scheduled_tasks AS task \
         SET executed_at = now() \
         FROM due \
         WHERE task.id = due.id \
         RETURNING task.event_name, task.payload",
    )
    .bind(bot_id)
    .bind(limit)
    .fetch_all(db)
    .await
}
