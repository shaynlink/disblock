//! Persistent, bot-scoped counters emitted by observability blocks.

use sqlx::PgPool;
use uuid::Uuid;

/// Atomically add `by` to a named counter. Names are validated by the program
/// compiler, so they remain a small, operator-defined set per bot.
pub async fn increment(db: &PgPool, bot_id: Uuid, name: &str, by: i64) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO bot_custom_metrics (bot_id, name, value)
         VALUES ($1, $2, $3)
         ON CONFLICT (bot_id, name) DO UPDATE
         SET value = bot_custom_metrics.value + EXCLUDED.value, updated_at = now()",
        bot_id,
        name,
        by,
    )
    .execute(db)
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[sqlx::test(migrations = "../../migrations")]
    async fn adds_to_an_existing_counter(db: PgPool) {
        let owner = Uuid::new_v4();
        let bot = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, '1', 'owner')",
            owner
        )
        .execute(&db)
        .await
        .expect("user");
        sqlx::query!(
            "INSERT INTO bots (id, owner_id, application_id, name) VALUES ($1, $2, '2', 'bot')",
            bot,
            owner
        )
        .execute(&db)
        .await
        .expect("bot");

        increment(&db, bot, "orders", 2).await.expect("first");
        increment(&db, bot, "orders", 3).await.expect("second");

        let value = sqlx::query_scalar!(
            "SELECT value FROM bot_custom_metrics WHERE bot_id = $1 AND name = 'orders'",
            bot
        )
        .fetch_one(&db)
        .await
        .expect("counter");
        assert_eq!(value, 5);
    }
}
