//! Prepaid credits: an account's wallet, filled by Stripe top-ups and spent on
//! executions past a bot's monthly quota. Nothing is billed after the fact: a
//! bot whose owner has no credits left stops at its quota.
//!
//! Every change to a wallet writes a row in `credit_ledger` in the same
//! transaction, so the balance is always the sum of the ledger.

use serde::Serialize;
use sqlx::{Connection as _, PgConnection, PgPool};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::plans::{CREDIT_BLOCK_CENTS, CREDIT_BLOCK_EXECUTIONS};

/// Credit `cents` bought in the Checkout Session `session_id`. Stripe may
/// deliver the same event more than once: only the first delivery counts.
/// Returns whether this call credited the wallet.
pub async fn top_up(
    conn: &mut PgConnection,
    user_id: Uuid,
    cents: i64,
    session_id: &str,
) -> Result<bool, sqlx::Error> {
    let mut transaction = conn.begin().await?;
    let recorded = sqlx::query!(
        "INSERT INTO credit_ledger (user_id, delta_cents, reason, stripe_checkout_session_id)
         VALUES ($1, $2, 'top_up', $3)
         ON CONFLICT (stripe_checkout_session_id) DO NOTHING",
        user_id,
        cents,
        session_id,
    )
    .execute(&mut *transaction)
    .await?
    .rows_affected()
        == 1;
    if recorded {
        sqlx::query!(
            "INSERT INTO credit_wallets (user_id, balance_cents) VALUES ($1, $2)
             ON CONFLICT (user_id) DO UPDATE
             SET balance_cents = credit_wallets.balance_cents + EXCLUDED.balance_cents,
                 updated_at = now()",
            user_id,
            cents,
        )
        .execute(&mut *transaction)
        .await?;
    }
    transaction.commit().await?;
    Ok(recorded)
}

/// Buy, from its owner's credits, the blocks of executions `bot_id` needs to
/// run `count` more times this month on top of `monthly`. Returns whether the
/// bot now has room: blocks were bought, or a concurrent run bought them.
pub async fn buy_executions(
    conn: &mut PgConnection,
    bot_id: Uuid,
    count: i32,
    monthly: i32,
) -> Result<bool, sqlx::Error> {
    // Most bots over their quota have no credits: answer without a write.
    let balance = sqlx::query_scalar!(
        "SELECT w.balance_cents FROM credit_wallets w
         JOIN bots b ON b.owner_id = w.user_id
         WHERE b.id = $1",
        bot_id,
    )
    .fetch_optional(&mut *conn)
    .await?;
    if balance.is_none_or(|balance| balance < CREDIT_BLOCK_CENTS) {
        return Ok(false);
    }

    let mut transaction = conn.begin().await?;
    // Locks this month's usage row, so concurrent buyers wait for each other
    // and the second one sees the blocks the first bought.
    let usage = sqlx::query!(
        "INSERT INTO bot_execution_usage (bot_id, period_start, executions)
         VALUES ($1, date_trunc('month', now() AT TIME ZONE 'UTC')::date, 0)
         ON CONFLICT (bot_id, period_start) DO UPDATE SET updated_at = now()
         RETURNING executions, extra_executions",
        bot_id,
    )
    .fetch_one(&mut *transaction)
    .await?;
    let shortfall = i64::from(usage.executions) + i64::from(count)
        - i64::from(monthly)
        - i64::from(usage.extra_executions);
    if shortfall <= 0 {
        transaction.commit().await?;
        return Ok(true);
    }
    let block = i64::from(CREDIT_BLOCK_EXECUTIONS);
    let blocks = (shortfall + block - 1) / block;
    let Ok(executions) = i32::try_from(blocks * block) else {
        return Ok(false);
    };
    let cost = blocks * CREDIT_BLOCK_CENTS;

    let Some(user_id) = sqlx::query_scalar!(
        "UPDATE credit_wallets w
         SET balance_cents = w.balance_cents - $2, updated_at = now()
         FROM bots b
         WHERE b.id = $1 AND w.user_id = b.owner_id AND w.balance_cents >= $2
         RETURNING w.user_id",
        bot_id,
        cost,
    )
    .fetch_optional(&mut *transaction)
    .await?
    else {
        // Dropping the transaction rolls it back.
        return Ok(false);
    };
    sqlx::query!(
        "INSERT INTO credit_ledger (user_id, delta_cents, reason, bot_id, executions)
         VALUES ($1, $2, 'executions', $3, $4)",
        user_id,
        -cost,
        bot_id,
        executions,
    )
    .execute(&mut *transaction)
    .await?;
    sqlx::query!(
        "UPDATE bot_execution_usage
         SET extra_executions = extra_executions + $2, updated_at = now()
         WHERE bot_id = $1 AND period_start = date_trunc('month', now() AT TIME ZONE 'UTC')::date",
        bot_id,
        executions,
    )
    .execute(&mut *transaction)
    .await?;
    transaction.commit().await?;
    Ok(true)
}

/// Grant bonus credits or apply a signed admin adjustment atomically in
/// `credit_wallets` and `credit_ledger`. Negative adjustments require sufficient
/// available balance so wallets never drop below zero.
pub async fn apply_ledger_delta(
    conn: &mut PgConnection,
    user_id: Uuid,
    delta_cents: i64,
    reason: &str,
    note: Option<&str>,
    admin_id: Option<Uuid>,
    referral_reward_id: Option<Uuid>,
) -> Result<i64, sqlx::Error> {
    let mut transaction = conn.begin().await?;
    sqlx::query!(
        "INSERT INTO credit_wallets (user_id, balance_cents) VALUES ($1, 0)
         ON CONFLICT (user_id) DO NOTHING",
        user_id,
    )
    .execute(&mut *transaction)
    .await?;

    let balance_cents = if delta_cents >= 0 {
        sqlx::query_scalar!(
            "UPDATE credit_wallets
             SET balance_cents = balance_cents + $2, updated_at = now()
             WHERE user_id = $1
             RETURNING balance_cents",
            user_id,
            delta_cents,
        )
        .fetch_one(&mut *transaction)
        .await?
    } else {
        let debit = delta_cents.saturating_abs();
        sqlx::query_scalar!(
            "UPDATE credit_wallets
             SET balance_cents = balance_cents - $2, updated_at = now()
             WHERE user_id = $1 AND balance_cents >= $2
             RETURNING balance_cents",
            user_id,
            debit,
        )
        .fetch_optional(&mut *transaction)
        .await?
        .ok_or(sqlx::Error::RowNotFound)?
    };

    sqlx::query!(
        "INSERT INTO credit_ledger (user_id, delta_cents, reason, note, admin_id, referral_reward_id)
         VALUES ($1, $2, $3, $4, $5, $6)",
        user_id,
        delta_cents,
        reason,
        note,
        admin_id,
        referral_reward_id,
    )
    .execute(&mut *transaction)
    .await?;
    transaction.commit().await?;
    Ok(balance_cents)
}

/// One change to a wallet, newest first in [`Wallet::ledger`].
#[derive(Debug, Serialize)]
pub struct LedgerEntry {
    pub delta_cents: i64,
    /// `top_up`, `executions`, `admin_adjustment`, `referral_reward`, or `promo`.
    pub reason: String,
    pub bot_id: Option<Uuid>,
    pub bot_name: Option<String>,
    pub executions: Option<i32>,
    pub note: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    pub created_at: OffsetDateTime,
}

#[derive(Debug, Serialize)]
pub struct Wallet {
    pub balance_cents: i64,
    pub ledger: Vec<LedgerEntry>,
}

/// How many ledger rows the account page shows.
const LEDGER_PAGE: i64 = 50;

/// The balance of `user_id`'s wallet and its latest changes.
pub async fn wallet(db: &PgPool, user_id: Uuid) -> Result<Wallet, sqlx::Error> {
    let balance_cents = sqlx::query_scalar!(
        "SELECT balance_cents FROM credit_wallets WHERE user_id = $1",
        user_id,
    )
    .fetch_optional(db)
    .await?
    .unwrap_or(0);
    let ledger = sqlx::query_as!(
        LedgerEntry,
        r#"SELECT l.delta_cents, l.reason, l.bot_id, b.name AS "bot_name?", l.executions,
                  l.note, l.created_at
           FROM credit_ledger l
           LEFT JOIN bots b ON b.id = l.bot_id
           WHERE l.user_id = $1
           ORDER BY l.created_at DESC, l.id DESC
           LIMIT $2"#,
        user_id,
        LEDGER_PAGE,
    )
    .fetch_all(db)
    .await?;
    Ok(Wallet {
        balance_cents,
        ledger,
    })
}

#[cfg(test)]
mod tests {
    use sqlx::PgPool;
    use uuid::Uuid;

    use super::{buy_executions, top_up, wallet};

    async fn bot(db: &PgPool) -> (Uuid, Uuid) {
        let (owner, bot) = (Uuid::new_v4(), Uuid::new_v4());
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
        (owner, bot)
    }

    async fn use_executions(db: &PgPool, bot: Uuid, executions: i32) {
        sqlx::query!(
            "INSERT INTO bot_execution_usage (bot_id, period_start, executions)
             VALUES ($1, date_trunc('month', now() AT TIME ZONE 'UTC')::date, $2)",
            bot,
            executions,
        )
        .execute(db)
        .await
        .expect("usage");
    }

    async fn extra_executions(db: &PgPool, bot: Uuid) -> i32 {
        sqlx::query_scalar!(
            "SELECT extra_executions FROM bot_execution_usage WHERE bot_id = $1",
            bot,
        )
        .fetch_one(db)
        .await
        .expect("usage")
    }

    /// The wallet's balance equals the sum of its ledger.
    async fn assert_balanced(db: &PgPool, owner: Uuid) {
        let sum = sqlx::query_scalar!(
            r#"SELECT COALESCE(sum(delta_cents), 0)::int8 AS "sum!" FROM credit_ledger
               WHERE user_id = $1"#,
            owner,
        )
        .fetch_one(db)
        .await
        .expect("sum");
        assert_eq!(wallet(db, owner).await.expect("wallet").balance_cents, sum);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_top_up_counts_once_per_checkout_session(db: PgPool) {
        let (owner, _) = bot(&db).await;
        let mut conn = db.acquire().await.expect("connection");
        assert!(top_up(&mut conn, owner, 500, "cs_1").await.expect("first"));
        assert!(!top_up(&mut conn, owner, 500, "cs_1").await.expect("again"));
        assert!(
            top_up(&mut conn, owner, 1_000, "cs_2")
                .await
                .expect("second")
        );
        drop(conn);

        let wallet = wallet(&db, owner).await.expect("wallet");
        assert_eq!(wallet.balance_cents, 1_500);
        assert_eq!(wallet.ledger.len(), 2);
        assert_balanced(&db, owner).await;
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn buys_the_blocks_a_run_needs(db: PgPool) {
        let (owner, bot) = bot(&db).await;
        use_executions(&db, bot, 1_000).await;
        let mut conn = db.acquire().await.expect("connection");
        top_up(&mut conn, owner, 500, "cs_1").await.expect("top-up");

        // 1,500 executions past a quota of 1,000: two blocks, €1.00.
        assert!(
            buy_executions(&mut conn, bot, 1_500, 1_000)
                .await
                .expect("bought")
        );
        // Room left: nothing more to buy.
        assert!(
            buy_executions(&mut conn, bot, 500, 1_000)
                .await
                .expect("room")
        );
        drop(conn);

        assert_eq!(extra_executions(&db, bot).await, 2_000);
        let wallet = wallet(&db, owner).await.expect("wallet");
        assert_eq!(wallet.balance_cents, 400);
        assert_eq!(wallet.ledger[0].delta_cents, -100);
        assert_eq!(wallet.ledger[0].executions, Some(2_000));
        assert_eq!(wallet.ledger[0].bot_name.as_deref(), Some("bot"));
        assert_balanced(&db, owner).await;
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn refuses_when_the_credits_do_not_cover_the_run(db: PgPool) {
        let (owner, bot) = bot(&db).await;
        use_executions(&db, bot, 1_000).await;
        let mut conn = db.acquire().await.expect("connection");
        assert!(
            !buy_executions(&mut conn, bot, 1, 1_000)
                .await
                .expect("no wallet")
        );

        top_up(&mut conn, owner, 500, "cs_1").await.expect("top-up");
        // 11 blocks cost €5.50, more than the €5.00 balance.
        assert!(
            !buy_executions(&mut conn, bot, 10_001, 1_000)
                .await
                .expect("too many")
        );
        drop(conn);

        assert_eq!(extra_executions(&db, bot).await, 0);
        assert_eq!(wallet(&db, owner).await.expect("wallet").balance_cents, 500);
        assert_balanced(&db, owner).await;
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn admin_adjustments_keep_ledger_balanced_and_forbid_negative_wallet(db: PgPool) {
        let (owner, _) = bot(&db).await;
        let mut conn = db.acquire().await.expect("connection");
        let after_credit = super::apply_ledger_delta(
            &mut conn,
            owner,
            750,
            "admin_adjustment",
            Some("Goodwill credit"),
            Some(owner),
            None,
        )
        .await
        .expect("credit");
        assert_eq!(after_credit, 750);

        let err = super::apply_ledger_delta(
            &mut conn,
            owner,
            -1_000,
            "admin_adjustment",
            Some("Too large"),
            Some(owner),
            None,
        )
        .await
        .expect_err("overdraw must fail");
        assert!(matches!(err, sqlx::Error::RowNotFound));

        let after_debit = super::apply_ledger_delta(
            &mut conn,
            owner,
            -250,
            "admin_adjustment",
            Some("Correction"),
            Some(owner),
            None,
        )
        .await
        .expect("debit");
        assert_eq!(after_debit, 500);
        drop(conn);

        let w = wallet(&db, owner).await.expect("wallet");
        assert_eq!(w.balance_cents, 500);
        assert_eq!(w.ledger[0].reason, "admin_adjustment");
        assert_eq!(w.ledger[0].note.as_deref(), Some("Correction"));
        assert_balanced(&db, owner).await;
    }
}
