//! Persistent, bot-scoped counters emitted by observability blocks.

use sqlx::PgPool;
use uuid::Uuid;

/// Atomically add `by` to a named counter. Names are validated by the program
/// compiler, so they remain a small, operator-defined set per bot.
pub async fn increment(db: &PgPool, bot_id: Uuid, name: &str, by: i64) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO bot_custom_metrics (bot_id, name, value)\
         VALUES ($1, $2, $3)\
         ON CONFLICT (bot_id, name) DO UPDATE\
         SET value = bot_custom_metrics.value + EXCLUDED.value, updated_at = now()",
    )
    .bind(bot_id)
    .bind(name)
    .bind(by)
    .execute(db)
    .await?;
    Ok(())
}
