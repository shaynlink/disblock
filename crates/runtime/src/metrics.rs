//! Persistent counters emitted by observability blocks, kept per environment.

use sqlx::PgPool;
use uuid::Uuid;

/// Atomically add `by` to a named counter. Names are validated by the program
/// compiler, so they remain a small, operator-defined set per environment.
pub async fn increment(
    db: &PgPool,
    environment_id: Uuid,
    name: &str,
    by: i64,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO bot_custom_metrics (environment_id, name, value)
         VALUES ($1, $2, $3)
         ON CONFLICT (environment_id, name) DO UPDATE
         SET value = bot_custom_metrics.value + EXCLUDED.value, updated_at = now()",
        environment_id,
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
    use disblock_core::test_support::bot_with_environments;

    async fn counter(db: &PgPool, environment_id: Uuid) -> Option<i64> {
        sqlx::query_scalar!(
            "SELECT value FROM bot_custom_metrics WHERE environment_id = $1 AND name = 'orders'",
            environment_id,
        )
        .fetch_optional(db)
        .await
        .expect("counter")
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn adds_to_an_existing_counter(db: PgPool) {
        let fixture = bot_with_environments(&db).await;

        increment(&db, fixture.production, "orders", 2)
            .await
            .expect("first");
        increment(&db, fixture.production, "orders", 3)
            .await
            .expect("second");

        assert_eq!(counter(&db, fixture.production).await, Some(5));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn counts_each_environment_apart(db: PgPool) {
        let fixture = bot_with_environments(&db).await;

        increment(&db, fixture.test, "orders", 7)
            .await
            .expect("test");

        assert_eq!(counter(&db, fixture.test).await, Some(7));
        assert_eq!(counter(&db, fixture.production).await, None);
    }
}
