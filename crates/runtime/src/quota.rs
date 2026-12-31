//! Atomic, per-bot reservations of the monthly quota, in compute units: one per
//! run, and more for those that draw large canvases (`Execution::units`).

use sqlx::{Connection as _, PgConnection, PgExecutor, PgPool};
use thiserror::Error;
use uuid::Uuid;

use disblock_core::credits::{self, Purchase};
use disblock_core::events;
use disblock_core::plans::Plan;
use disblock_program::French;

/// Why a bot over its monthly quota may not run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum Refusal {
    #[error("monthly DCU limit reached for this bot's plan")]
    Quota,
    #[error("monthly DCU limit reached: this bot spent the monthly credit cap you set")]
    CreditCap,
}

impl French for Refusal {
    fn french(&self) -> String {
        match self {
            Self::Quota => "limite mensuelle de DCU de l'offre de ce bot atteinte",
            Self::CreditCap => {
                "limite mensuelle de DCU atteinte : ce bot a dépensé le plafond mensuel de crédits que vous avez fixé"
            }
        }
        .to_owned()
    }
}

/// Reserve `count` compute units in the bot's current month. The limit is the
/// monthly executions of the bot's plan plus those bought with credits. Past
/// it, the owner's credits buy more when they cover the run and the bot's
/// monthly credit cap allows it; otherwise the run is refused.
pub async fn reserve(
    conn: &mut PgConnection,
    bot_id: Uuid,
    count: i32,
) -> Result<Result<(), Refusal>, sqlx::Error> {
    if count == 0 || try_reserve(&mut *conn, bot_id, count).await? {
        return Ok(Ok(()));
    }
    let monthly = monthly_executions(conn, bot_id).await?;
    let refusal = match credits::buy_executions(conn, bot_id, count, monthly).await? {
        Purchase::Covered if try_reserve(&mut *conn, bot_id, count).await? => return Ok(Ok(())),
        Purchase::Covered | Purchase::NoCredits => Refusal::Quota,
        Purchase::CapReached => Refusal::CreditCap,
    };
    tell_limit_reached(conn, bot_id, monthly).await?;
    Ok(Err(refusal))
}

/// Tell the bot's webhooks that it reached its limit, once per month and per
/// limit: the runs refused after the first write nothing.
async fn tell_limit_reached(
    conn: &mut PgConnection,
    bot_id: Uuid,
    monthly: i32,
) -> Result<(), sqlx::Error> {
    let mut tx = conn.begin().await?;
    let limit = sqlx::query_scalar!(
        r#"UPDATE bot_execution_usage
           SET told_limit = $2 + extra_executions
           WHERE bot_id = $1
             AND period_start = date_trunc('month', now() AT TIME ZONE 'UTC')::date
             AND told_limit IS DISTINCT FROM $2 + extra_executions
           RETURNING told_limit AS "told_limit!""#,
        bot_id,
        monthly,
    )
    .fetch_optional(&mut *tx)
    .await?;
    if let Some(limit) = limit {
        events::quota_reached(&mut tx, bot_id, limit).await?;
    }
    tx.commit().await
}

/// Compatibility wrapper for program execution paths that only hold the pool.
pub async fn reserve_many(
    db: &PgPool,
    bot_id: Uuid,
    count: i32,
) -> Result<Result<(), Refusal>, sqlx::Error> {
    let mut connection = db.acquire().await?;
    reserve(&mut connection, bot_id, count).await
}

/// The monthly executions of the bot's current plan.
async fn monthly_executions(conn: &mut PgConnection, bot_id: Uuid) -> Result<i32, sqlx::Error> {
    let plan = sqlx::query_scalar!(
        "SELECT plan FROM bot_subscriptions
         WHERE bot_id = $1 AND status IN ('active', 'trialing')",
        bot_id,
    )
    .fetch_optional(conn)
    .await?;
    Ok(plan
        .as_deref()
        .and_then(Plan::from_subscription)
        .unwrap_or(Plan::Free)
        .limits()
        .monthly_executions)
}

/// The conditional upsert is the authorization point, so concurrent runs can
/// never go past the limit.
async fn try_reserve<'e>(
    executor: impl PgExecutor<'e>,
    bot_id: Uuid,
    count: i32,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar!(
        r#"WITH plan AS (
             SELECT CASE (
                 SELECT s.plan FROM bot_subscriptions s
                 WHERE s.bot_id = $1 AND s.status IN ('active', 'trialing')
             )
               WHEN 'nano' THEN $3::int4
               WHEN 'starter' THEN $4::int4
               WHEN 'pro' THEN $5::int4
               WHEN 'ultra' THEN $6::int4
               WHEN 'max' THEN $7::int4
               ELSE $2::int4
             END AS monthly
           ), reserved AS (
             INSERT INTO bot_execution_usage (bot_id, period_start, executions)
             SELECT $1, date_trunc('month', now() AT TIME ZONE 'UTC')::date, $8
             FROM plan WHERE $8 <= plan.monthly
             ON CONFLICT (bot_id, period_start) DO UPDATE
             SET executions = bot_execution_usage.executions + $8, updated_at = now()
             WHERE bot_execution_usage.executions + $8
                   <= (SELECT monthly FROM plan) + bot_execution_usage.extra_executions
             RETURNING executions
           )
           SELECT EXISTS(SELECT 1 FROM reserved) AS "reserved!""#,
        bot_id,
        Plan::Free.limits().monthly_executions,
        Plan::Nano.limits().monthly_executions,
        Plan::Starter.limits().monthly_executions,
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
    use disblock_core::test_support::{outgoing_webhook, queued_events};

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
            "INSERT INTO bots (id, owner_id, application_id, name)
             VALUES ($1, $2, $3, 'bot')",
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

    async fn run(db: &PgPool, bot: Uuid, count: i32) -> bool {
        let mut conn = db.acquire().await.expect("connection");
        reserve(&mut conn, bot, count)
            .await
            .expect("reserve")
            .is_ok()
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn webhooks_are_told_once_per_limit_reached(db: PgPool) {
        let bot = bot(&db, Some("pro")).await;
        let webhook = outgoing_webhook(
            &db,
            bot,
            "https://example.com",
            &[events::EventKind::QuotaReached],
        )
        .await;
        assert!(run(&db, bot, 25_000).await);
        assert!(queued_events(&db, webhook).await.is_empty());
        for _ in 0..3 {
            assert!(!run(&db, bot, 1).await);
        }
        sqlx::query!("UPDATE bot_execution_usage SET extra_executions = 1000")
            .execute(&db)
            .await
            .expect("credits");
        assert!(run(&db, bot, 1_000).await);
        for _ in 0..3 {
            assert!(!run(&db, bot, 1).await);
        }
        let limits: Vec<_> = queued_events(&db, webhook)
            .await
            .into_iter()
            .map(|(_, data)| data["monthly_runs"].clone())
            .collect();
        assert_eq!(limits, [25_000, 26_000]);
    }

    /// The plan's monthly executions fit, one more does not.
    async fn assert_limit(db: &PgPool, plan: Option<&str>, limit: i32) {
        let bot = bot(db, plan).await;
        assert!(run(db, bot, limit - 1).await);
        assert!(run(db, bot, 1).await);
        assert!(!run(db, bot, 1).await);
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
    async fn nano_bots_run_5000_times_a_month(db: PgPool) {
        assert_limit(&db, Some("nano"), 5_000).await;
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn starter_bots_run_10000_times_a_month(db: PgPool) {
        assert_limit(&db, Some("starter"), 10_000).await;
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn ultra_bots_run_60000_times_a_month(db: PgPool) {
        assert_limit(&db, Some("ultra"), 60_000).await;
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn max_bots_run_150000_times_a_month(db: PgPool) {
        assert_limit(&db, Some("max"), 150_000).await;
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
        assert!(!run(&db, bot, 1_001).await);
        assert!(run(&db, bot, 1_000).await);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn credits_buy_runs_past_the_quota(db: PgPool) {
        let bot = bot(&db, None).await;
        assert!(run(&db, bot, 1_000).await);
        let owner = sqlx::query_scalar!("SELECT owner_id FROM bots WHERE id = $1", bot)
            .fetch_one(&db)
            .await
            .expect("owner");
        let mut conn = db.acquire().await.expect("connection");
        disblock_core::credits::top_up(&mut conn, owner, 500, "cs_1")
            .await
            .expect("top-up");
        drop(conn);

        // €5.00 buys 10 blocks of 1,000 executions, one block at a time.
        for _ in 0..10 {
            assert!(run(&db, bot, 1_000).await);
        }
        assert!(!run(&db, bot, 1).await);
        let balance = sqlx::query_scalar!(
            "SELECT balance_cents FROM credit_wallets WHERE user_id = $1",
            owner
        )
        .fetch_one(&db)
        .await
        .expect("wallet");
        assert_eq!(balance, 0);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_refused_run_says_whether_the_plan_or_the_cap_stopped_it(db: PgPool) {
        let bot = bot(&db, None).await;
        assert!(run(&db, bot, 1_000).await);
        let mut conn = db.acquire().await.expect("connection");
        assert_eq!(
            reserve(&mut conn, bot, 1).await.expect("reserve"),
            Err(Refusal::Quota)
        );
        let owner = sqlx::query_scalar!(
            "UPDATE bots SET monthly_credit_cap_cents = 50 WHERE id = $1 RETURNING owner_id",
            bot
        )
        .fetch_one(&db)
        .await
        .expect("cap");
        disblock_core::credits::top_up(&mut conn, owner, 500, "cs_1")
            .await
            .expect("top-up");
        assert!(run(&db, bot, 1_000).await);
        assert_eq!(
            reserve(&mut conn, bot, 1).await.expect("reserve"),
            Err(Refusal::CreditCap)
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn extra_executions_raise_the_limit(db: PgPool) {
        let bot = bot(&db, None).await;
        assert!(run(&db, bot, 1_000).await);
        sqlx::query!(
            "UPDATE bot_execution_usage SET extra_executions = 1000 WHERE bot_id = $1",
            bot
        )
        .execute(&db)
        .await
        .expect("credits");
        assert!(run(&db, bot, 1_000).await);
        assert!(!run(&db, bot, 1).await);
    }
}
