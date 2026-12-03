//! Atomic, per-bot execution reservations.

use sqlx::PgExecutor;
use uuid::Uuid;

use crate::plans::Plan;

/// Reserve `count` executions in the bot's current month. The limit is the
/// monthly executions of the bot's plan plus those bought with credits; the
/// conditional upsert is the authorization point, so concurrent runs can never
/// go past it.
pub async fn reserve<'e>(
    executor: impl PgExecutor<'e>,
    bot_id: Uuid,
    count: i32,
) -> Result<bool, sqlx::Error> {
    if count == 0 {
        return Ok(true);
    }
    sqlx::query_scalar!(
        r#"WITH plan AS (
             SELECT CASE (
                 SELECT s.plan FROM bot_subscriptions s
                 WHERE s.bot_id = $1 AND s.status IN ('active', 'trialing')
             )
               WHEN 'pro' THEN $3::int4
               WHEN 'ultra' THEN $4::int4
               WHEN 'max' THEN $5::int4
               ELSE $2::int4
             END AS monthly
           ), reserved AS (
             INSERT INTO bot_execution_usage (bot_id, period_start, executions)
             SELECT $1, date_trunc('month', now() AT TIME ZONE 'UTC')::date, $6
             FROM plan WHERE $6 <= plan.monthly
             ON CONFLICT (bot_id, period_start) DO UPDATE
             SET executions = bot_execution_usage.executions + $6, updated_at = now()
             WHERE bot_execution_usage.executions + $6
                   <= (SELECT monthly FROM plan) + bot_execution_usage.extra_executions
             RETURNING executions
           )
           SELECT EXISTS(SELECT 1 FROM reserved) AS "reserved!""#,
        bot_id,
        Plan::Free.limits().monthly_executions,
        Plan::Pro.limits().monthly_executions,
        Plan::Ultra.limits().monthly_executions,
        Plan::Max.limits().monthly_executions,
        count,
    )
    .fetch_one(executor)
    .await
}

#[cfg(test)]
mod tests {
    use sqlx::PgPool;

    use super::*;

    async fn bot(db: &PgPool, plan: Option<&str>) -> Uuid {
        let owner = Uuid::new_v4();
        let bot = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, 'owner')",
            owner,
            owner.to_string(),
        )
        .execute(db)
        .await
        .expect("user");
        sqlx::query!(
            "INSERT INTO bots (id, owner_id, application_id, name, token_nonce, token_ciphertext)
             VALUES ($1, $2, $3, 'bot', '\\x00', '\\x00')",
            bot,
            owner,
            bot.to_string(),
        )
        .execute(db)
        .await
        .expect("bot");
        if let Some(plan) = plan {
            sqlx::query!(
                "INSERT INTO bot_subscriptions
                   (bot_id, stripe_subscription_id, stripe_customer_id, status, plan, source_event_created_at)
                 VALUES ($1, $2, 'cus_1', 'active', $3, now())",
                bot,
                format!("sub_{bot}"),
                plan,
            )
            .execute(db)
            .await
            .expect("subscription");
        }
        bot
    }

    /// The plan's monthly executions fit, one more does not.
    async fn assert_limit(db: &PgPool, plan: Option<&str>, limit: i32) {
        let bot = bot(db, plan).await;
        assert!(reserve(db, bot, limit - 1).await.expect("most"));
        assert!(reserve(db, bot, 1).await.expect("last"));
        assert!(!reserve(db, bot, 1).await.expect("over"));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn free_bots_run_1000_times_a_month(db: PgPool) {
        assert_limit(&db, None, 1_000).await;
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn pro_bots_run_25000_times_a_month(db: PgPool) {
        assert_limit(&db, Some("pro"), 25_000).await;
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn ultra_bots_run_100000_times_a_month(db: PgPool) {
        assert_limit(&db, Some("ultra"), 100_000).await;
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn max_bots_run_1000000_times_a_month(db: PgPool) {
        assert_limit(&db, Some("max"), 1_000_000).await;
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_lapsed_subscription_falls_back_to_free(db: PgPool) {
        let bot = bot(&db, Some("max")).await;
        sqlx::query!(
            "UPDATE bot_subscriptions SET status = 'canceled' WHERE bot_id = $1",
            bot
        )
        .execute(&db)
        .await
        .expect("cancel");
        assert!(!reserve(&db, bot, 1_001).await.expect("over free"));
        assert!(reserve(&db, bot, 1_000).await.expect("free"));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn extra_executions_raise_the_limit(db: PgPool) {
        let bot = bot(&db, None).await;
        assert!(reserve(&db, bot, 1_000).await.expect("free"));
        sqlx::query!(
            "UPDATE bot_execution_usage SET extra_executions = 1000 WHERE bot_id = $1",
            bot
        )
        .execute(&db)
        .await
        .expect("credits");
        assert!(reserve(&db, bot, 1_000).await.expect("extra"));
        assert!(!reserve(&db, bot, 1).await.expect("over"));
    }
}
