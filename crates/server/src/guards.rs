//! Cost guards (`docs/v1-blueprint.md`, workstream C): the settings admins
//! change without a deploy, the waiting list for new accounts, and the single
//! rule that decides whether a bot may run.

use disblock_program::Bilingual;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use sqlx::{PgConnection, PgExecutor, PgPool};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::error::ApiError;

/// The most executions per minute a setting accepts.
const MAX_EXECUTIONS_PER_MINUTE: i32 = 100_000;
/// The longest a bot may stay over its per-minute limit before it is
/// suspended: one day.
const MAX_SUSPEND_AFTER_MINUTES: i32 = 1_440;
/// The most accounts one admission pass lets in.
const MAX_ADMISSIONS_PER_PASS: i64 = 100;

/// The cost guards in force, from the single `admin_settings` row.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Settings {
    pub free_signups_open: bool,
    /// Enabled Free bots of admitted accounts, across Disblock.
    pub max_active_free_bots: i32,
    pub free_executions_per_minute: i32,
    pub paid_executions_per_minute: i32,
    /// Minutes in a row over the per-minute limit before a bot is suspended.
    pub suspend_after_minutes: i32,
}

impl Settings {
    /// The defaults decided on 3 December 2026, as the migration inserts
    /// them: what the runtime uses until it has read the database.
    pub const DEFAULT: Self = Self {
        free_signups_open: true,
        max_active_free_bots: 500,
        free_executions_per_minute: 60,
        paid_executions_per_minute: 600,
        suspend_after_minutes: 5,
    };

    /// The executions a bot may run in one minute.
    #[must_use]
    pub fn executions_per_minute(&self, paid: bool) -> u32 {
        let limit = if paid {
            self.paid_executions_per_minute
        } else {
            self.free_executions_per_minute
        };
        u32::try_from(limit).unwrap_or(1).max(1)
    }

    #[must_use]
    pub fn suspend_after(&self) -> u32 {
        u32::try_from(self.suspend_after_minutes)
            .unwrap_or(1)
            .max(1)
    }

    pub async fn load(executor: impl PgExecutor<'_>) -> Result<Self, sqlx::Error> {
        sqlx::query_as!(
            Self,
            "SELECT free_signups_open, max_active_free_bots, free_executions_per_minute,
                    paid_executions_per_minute, suspend_after_minutes
             FROM admin_settings",
        )
        .fetch_one(executor)
        .await
    }

    /// Refuse values the guards cannot work with.
    pub fn validate(&self) -> Result<(), ApiError> {
        if self.max_active_free_bots < 0 {
            return Err(ApiError::BadRequest(Bilingual::new(
                "the active Free bots cap cannot be negative",
                "la limite de bots Free actifs ne peut pas être négative",
            )));
        }
        for (name, name_fr, value) in [
            ("Free", "Free", self.free_executions_per_minute),
            ("paid", "payants", self.paid_executions_per_minute),
        ] {
            if !(1..=MAX_EXECUTIONS_PER_MINUTE).contains(&value) {
                return Err(ApiError::BadRequest(Bilingual::new(
                    format!(
                        "executions per minute on {name} bots must be between 1 and {MAX_EXECUTIONS_PER_MINUTE}"
                    ),
                    format!(
                        "les exécutions par minute des bots {name_fr} doivent être entre 1 et {MAX_EXECUTIONS_PER_MINUTE}"
                    ),
                )));
            }
        }
        if !(1..=MAX_SUSPEND_AFTER_MINUTES).contains(&self.suspend_after_minutes) {
            return Err(ApiError::BadRequest(Bilingual::new(
                format!("suspension must come after 1 to {MAX_SUSPEND_AFTER_MINUTES} minutes"),
                format!(
                    "la suspension doit intervenir après 1 à {MAX_SUSPEND_AFTER_MINUTES} minutes"
                ),
            )));
        }
        Ok(())
    }

    /// Store new settings on behalf of `admin`, with an audit row.
    pub async fn update(db: &PgPool, admin: Uuid, settings: Self) -> Result<(), ApiError> {
        settings.validate()?;
        let mut transaction = db.begin().await?;
        sqlx::query!(
            "UPDATE admin_settings
             SET free_signups_open = $1, max_active_free_bots = $2,
                 free_executions_per_minute = $3, paid_executions_per_minute = $4,
                 suspend_after_minutes = $5, updated_at = now(), updated_by = $6",
            settings.free_signups_open,
            settings.max_active_free_bots,
            settings.free_executions_per_minute,
            settings.paid_executions_per_minute,
            settings.suspend_after_minutes,
            admin,
        )
        .execute(&mut *transaction)
        .await?;
        audit(
            &mut transaction,
            admin,
            "settings",
            None,
            &serde_json::to_value(settings).unwrap_or_default(),
        )
        .await?;
        transaction.commit().await?;
        Ok(())
    }
}

/// Record an admin's action.
pub async fn audit(
    conn: &mut PgConnection,
    admin: Uuid,
    action: &str,
    target: Option<Uuid>,
    detail: &serde_json::Value,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO admin_audit (admin_id, action, target, detail) VALUES ($1, $2, $3, $4)",
        admin,
        action,
        target,
        detail,
    )
    .execute(conn)
    .await?;
    Ok(())
}

/// Enabled Free bots of admitted accounts that are not suspended: the bots the
/// Free capacity is spent on.
pub async fn active_free_bots(executor: impl PgExecutor<'_>) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar!(
        r#"SELECT count(*) AS "count!" FROM bots b
           JOIN users u ON u.id = b.owner_id
           WHERE b.enabled AND b.suspended_at IS NULL AND u.admitted_at IS NOT NULL
             AND NOT EXISTS (
               SELECT 1 FROM bot_subscriptions s
               WHERE s.bot_id = b.id AND s.status IN ('active', 'trialing')
             )"#,
    )
    .fetch_one(executor)
    .await
}

/// Holds, until the transaction ends, the lock every admission decision takes:
/// otherwise a newcomer could be let in past an account a concurrent sign-in
/// or admission pass just left on the waiting list.
pub async fn lock_admissions(conn: &mut PgConnection) -> Result<(), sqlx::Error> {
    sqlx::query!("SELECT pg_advisory_xact_lock(hashtextextended('user_admissions', 0))")
        .execute(conn)
        .await?;
    Ok(())
}

/// Whether an account signing up now is let in straight away: Free sign-ups
/// are open, the Free capacity has room, and nobody is already waiting (first
/// come, first in).
/// Call it under [`lock_admissions`], in the transaction that creates the account.
pub async fn admits_new_account(conn: &mut PgConnection) -> Result<bool, sqlx::Error> {
    let settings = Settings::load(&mut *conn).await?;
    if !settings.free_signups_open {
        return Ok(false);
    }
    let waiting = sqlx::query_scalar!(
        r#"SELECT EXISTS (SELECT 1 FROM users WHERE admitted_at IS NULL) AS "waiting!""#
    )
    .fetch_one(&mut *conn)
    .await?;
    Ok(!waiting && active_free_bots(&mut *conn).await? < i64::from(settings.max_active_free_bots))
}

/// Who an admission pass lets in.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Admission {
    /// While Free sign-ups are open, the oldest accounts whose Free bots fit
    /// under the cap.
    UpToCap,
    /// The `n` oldest accounts, whatever the settings: an admin's decision.
    Next(i64),
}

/// Let waiting accounts in by order of arrival. Returns the accounts admitted,
/// whose enabled bots can now start.
pub async fn admit_waiting(db: &PgPool, admission: Admission) -> Result<Vec<Uuid>, sqlx::Error> {
    let mut transaction = db.begin().await?;
    lock_admissions(&mut transaction).await?;
    let admitted = admit_waiting_locked(&mut transaction, admission).await?;
    transaction.commit().await?;
    Ok(admitted)
}

async fn admit_waiting_locked(
    conn: &mut PgConnection,
    admission: Admission,
) -> Result<Vec<Uuid>, sqlx::Error> {
    match admission {
        Admission::Next(count) => {
            sqlx::query_scalar!(
                "UPDATE users SET admitted_at = now(), updated_at = now()
                 WHERE id IN (
                   SELECT id FROM users WHERE admitted_at IS NULL
                   ORDER BY created_at, id LIMIT $1
                 )
                 RETURNING id",
                count.clamp(0, MAX_ADMISSIONS_PER_PASS),
            )
            .fetch_all(&mut *conn)
            .await
        }
        Admission::UpToCap => {
            let settings = Settings::load(&mut *conn).await?;
            if !settings.free_signups_open {
                return Ok(Vec::new());
            }
            let mut active = active_free_bots(&mut *conn).await?;
            let mut admitted = Vec::new();
            while i64::try_from(admitted.len()).unwrap_or(i64::MAX) < MAX_ADMISSIONS_PER_PASS {
                let Some(next) = sqlx::query!(
                    r#"SELECT u.id, (
                         SELECT count(*) FROM bots b
                         WHERE b.owner_id = u.id AND b.enabled AND b.suspended_at IS NULL
                           AND NOT EXISTS (
                             SELECT 1 FROM bot_subscriptions s
                             WHERE s.bot_id = b.id AND s.status IN ('active', 'trialing')
                           )
                       ) AS "free_bots!"
                       FROM users u WHERE u.admitted_at IS NULL
                       ORDER BY u.created_at, u.id LIMIT 1"#,
                )
                .fetch_optional(&mut *conn)
                .await?
                else {
                    break;
                };
                // An account without bots yet still takes a place: it signed
                // up to run one.
                let needed = next.free_bots.max(1);
                if active + needed > i64::from(settings.max_active_free_bots) {
                    break;
                }
                sqlx::query!(
                    "UPDATE users SET admitted_at = now(), updated_at = now()
                     WHERE id = $1 AND admitted_at IS NULL",
                    next.id,
                )
                .execute(&mut *conn)
                .await?;
                active += needed;
                admitted.push(next.id);
            }
            Ok(admitted)
        }
    }
}

/// Admit one specific waiting account. Returns whether it was on the waiting list.
pub async fn admit_user(db: &PgPool, user_id: Uuid) -> Result<bool, sqlx::Error> {
    Ok(sqlx::query!(
        "UPDATE users SET admitted_at = now(), updated_at = now()
         WHERE id = $1 AND admitted_at IS NULL",
        user_id,
    )
    .execute(db)
    .await?
    .rows_affected()
        == 1)
}

/// Admit the owner of `bot_id` once it has a paid plan: paying accounts never
/// wait. Returns the owner when this call admitted it.
pub async fn admit_paying_owner(
    conn: &mut PgConnection,
    bot_id: Uuid,
) -> Result<Option<Uuid>, sqlx::Error> {
    sqlx::query_scalar!(
        "UPDATE users u SET admitted_at = now(), updated_at = now()
         FROM bots b
         WHERE b.id = $1 AND u.id = b.owner_id AND u.admitted_at IS NULL
           AND EXISTS (
             SELECT 1 FROM bot_subscriptions s
             WHERE s.bot_id = b.id AND s.status IN ('active', 'trialing')
           )
         RETURNING u.id",
        bot_id,
    )
    .fetch_optional(conn)
    .await
}

/// A waiting account's place in the queue, 1 for the next one let in.
pub async fn waitlist_position(db: &PgPool, user_id: Uuid) -> Result<Option<i64>, sqlx::Error> {
    sqlx::query_scalar!(
        r#"SELECT (
             SELECT count(*) FROM users w
             WHERE w.admitted_at IS NULL AND (w.created_at, w.id) <= (u.created_at, u.id)
           ) AS "position!"
           FROM users u WHERE u.id = $1 AND u.admitted_at IS NULL"#,
        user_id,
    )
    .fetch_optional(db)
    .await
}

/// Why a bot is suspended.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SuspensionReason {
    /// It ran over its per-minute limit for too many minutes in a row.
    RateLimit,
    /// An admin suspended it.
    Admin,
}

impl SuspensionReason {
    fn parse(value: &str) -> Option<Self> {
        match value {
            "rate_limit" => Some(Self::RateLimit),
            "admin" => Some(Self::Admin),
            _ => None,
        }
    }
}

/// A bot's suspension, as its owner and admins see it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Suspension {
    pub reason: SuspensionReason,
    #[serde(with = "time::serde::rfc3339")]
    pub at: OffsetDateTime,
    /// An admin's message to the owner.
    pub note: Option<String>,
}

impl Suspension {
    /// Read from a bot row's `suspended_at`, `suspension_reason` and
    /// `suspension_note`.
    #[must_use]
    pub fn from_columns(
        at: Option<OffsetDateTime>,
        reason: Option<&str>,
        note: Option<String>,
    ) -> Option<Self> {
        Some(Self {
            reason: reason
                .and_then(SuspensionReason::parse)
                .unwrap_or(SuspensionReason::Admin),
            at: at?,
            note,
        })
    }
}

/// Suspend `bot_id`. A rate-limit suspension never replaces another one; an
/// admin's does, so the owner cannot lift it. Returns whether the bot was
/// running until now (not suspended before this call).
pub async fn suspend(
    db: &PgPool,
    bot_id: Uuid,
    reason: SuspensionReason,
    note: Option<&str>,
) -> Result<bool, sqlx::Error> {
    let previous = sqlx::query_scalar!(
        r#"WITH previous AS (SELECT suspended_at FROM bots WHERE id = $1 FOR UPDATE)
           UPDATE bots b
           SET suspended_at = now(), suspension_reason = $2, suspension_note = $3,
               updated_at = now()
           FROM previous
           WHERE b.id = $1 AND ($2 = 'admin' OR b.suspended_at IS NULL)
           RETURNING previous.suspended_at IS NULL AS "was_running!""#,
        bot_id,
        match reason {
            SuspensionReason::RateLimit => "rate_limit",
            SuspensionReason::Admin => "admin",
        },
        note,
    )
    .fetch_optional(db)
    .await?;
    Ok(previous.unwrap_or(false))
}

/// Lift `bot_id`'s suspension. Returns whether it was suspended.
pub async fn resume(db: &PgPool, bot_id: Uuid) -> Result<bool, sqlx::Error> {
    Ok(sqlx::query!(
        "UPDATE bots
         SET suspended_at = NULL, suspension_reason = NULL, suspension_note = NULL,
             updated_at = now()
         WHERE id = $1 AND suspended_at IS NOT NULL",
        bot_id,
    )
    .execute(db)
    .await?
    .rows_affected()
        == 1)
}

/// What a bot's per-minute limit says about one more run.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RateDecision {
    Allowed,
    /// Over the limit for the rest of this minute.
    Refused,
    /// Over the limit for the configured number of minutes in a row.
    Suspend,
}

/// A bot's executions in fixed one-minute windows, kept in the process (one
/// machine runs every bot), and how many minutes in a row it went over.
#[derive(Debug, Default)]
pub struct RateWindow {
    state: Mutex<WindowState>,
}

#[derive(Debug, Default)]
struct WindowState {
    minute: i64,
    count: u32,
    over: bool,
    /// Finished minutes in a row, just before `minute`, spent over the limit.
    streak: u32,
}

impl RateWindow {
    /// Whether one more run may start in `minute` (Unix minutes) under
    /// `limit` executions per minute.
    pub fn admit(&self, minute: i64, limit: u32, suspend_after: u32) -> RateDecision {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if minute != state.minute {
            // A minute over the limit continues the streak only when the
            // next one follows it directly; a quiet minute breaks it.
            state.streak = if state.over && minute == state.minute + 1 {
                state.streak + 1
            } else {
                0
            };
            state.minute = minute;
            state.count = 0;
            state.over = false;
        }
        if state.count < limit {
            return RateDecision::Allowed;
        }
        state.over = true;
        if state.streak + 1 >= suspend_after {
            RateDecision::Suspend
        } else {
            RateDecision::Refused
        }
    }

    /// Count `executions` that started in `minute`.
    pub fn record(&self, minute: i64, executions: u32) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if minute == state.minute {
            state.count = state.count.saturating_add(executions);
        }
    }
}

/// Why an enabled bot does not run.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RunBlock {
    /// Its owner is on the waiting list and the bot has no paid plan.
    Waitlisted,
    Suspended(SuspensionReason),
}

/// Whether `bot_id` may run: a suspended bot or banned owner never does; otherwise a bot with
/// a paid plan always does, and a Free bot once its owner is admitted.
pub async fn run_block(db: &PgPool, bot_id: Uuid) -> Result<Option<RunBlock>, sqlx::Error> {
    let Some(row) = sqlx::query!(
        r#"SELECT b.suspension_reason, u.admitted_at IS NOT NULL AS "admitted!",
                  u.banned_at IS NOT NULL AS "banned!",
                  EXISTS (
                    SELECT 1 FROM bot_subscriptions s
                    WHERE s.bot_id = b.id AND s.status IN ('active', 'trialing')
                  ) AS "paid!"
           FROM bots b JOIN users u ON u.id = b.owner_id
           WHERE b.id = $1"#,
        bot_id,
    )
    .fetch_optional(db)
    .await?
    else {
        return Ok(None);
    };
    Ok(if row.banned {
        Some(RunBlock::Suspended(SuspensionReason::Admin))
    } else if let Some(reason) = row.suspension_reason.as_deref() {
        // The column's CHECK allows only the two reasons; an admin suspension
        // is the safe reading of anything else.
        Some(RunBlock::Suspended(
            SuspensionReason::parse(reason).unwrap_or(SuspensionReason::Admin),
        ))
    } else if row.paid || row.admitted {
        None
    } else {
        Some(RunBlock::Waitlisted)
    })
}

#[cfg(test)]
mod tests {
    use sqlx::PgPool;
    use uuid::Uuid;

    use super::{
        Admission, RateDecision, RateWindow, RunBlock, Settings, SuspensionReason,
        active_free_bots, admit_paying_owner, admit_waiting, admits_new_account, resume, run_block,
        suspend, waitlist_position,
    };

    const DEFAULTS: Settings = Settings::DEFAULT;

    /// A user who signed up `minutes_ago`, admitted or waiting.
    async fn user(db: &PgPool, minutes_ago: i32, admitted: bool) -> Uuid {
        let id = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username, created_at, admitted_at)
             VALUES ($1, $2, 'user', now() - make_interval(mins => $3),
                     CASE WHEN $4 THEN now() END)",
            id,
            id.to_string(),
            minutes_ago,
            admitted,
        )
        .execute(db)
        .await
        .expect("user");
        id
    }

    async fn bot(db: &PgPool, owner: Uuid, paid: bool) -> Uuid {
        let bot = Uuid::new_v4();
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
        if paid {
            sqlx::query!(
                "INSERT INTO bot_subscriptions
                   (bot_id, stripe_subscription_id, stripe_customer_id, status, plan,
                    source_event_created_at)
                 VALUES ($1, $2, 'cus_1', 'active', 'pro', now())",
                bot,
                format!("sub_{bot}"),
            )
            .execute(db)
            .await
            .expect("subscription");
        }
        bot
    }

    async fn set_cap(db: &PgPool, cap: i32, open: bool) {
        sqlx::query!(
            "UPDATE admin_settings SET max_active_free_bots = $1, free_signups_open = $2",
            cap,
            open,
        )
        .execute(db)
        .await
        .expect("settings");
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn the_migration_sets_the_decided_defaults(db: PgPool) {
        assert_eq!(Settings::load(&db).await.expect("settings"), DEFAULTS);
    }

    #[test]
    fn settings_are_validated() {
        assert!(DEFAULTS.validate().is_ok());
        let closed = Settings {
            max_active_free_bots: 0,
            free_signups_open: false,
            ..DEFAULTS
        };
        assert!(closed.validate().is_ok());
        for invalid in [
            Settings {
                max_active_free_bots: -1,
                ..DEFAULTS
            },
            Settings {
                free_executions_per_minute: 0,
                ..DEFAULTS
            },
            Settings {
                paid_executions_per_minute: 100_001,
                ..DEFAULTS
            },
            Settings {
                suspend_after_minutes: 0,
                ..DEFAULTS
            },
            Settings {
                suspend_after_minutes: 1_441,
                ..DEFAULTS
            },
        ] {
            assert!(invalid.validate().is_err(), "{invalid:?}");
        }
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn an_update_is_stored_and_audited(db: PgPool) {
        let admin = user(&db, 0, true).await;
        let closed = Settings {
            free_signups_open: false,
            ..DEFAULTS
        };
        Settings::update(&db, admin, closed).await.expect("update");
        assert_eq!(Settings::load(&db).await.expect("settings"), closed);
        let audit = sqlx::query!("SELECT admin_id, action, detail FROM admin_audit")
            .fetch_one(&db)
            .await
            .expect("audit");
        assert_eq!(audit.admin_id, Some(admin));
        assert_eq!(audit.action, "settings");
        assert_eq!(audit.detail["free_signups_open"], false);

        let invalid = Settings {
            free_executions_per_minute: 0,
            ..DEFAULTS
        };
        assert!(Settings::update(&db, admin, invalid).await.is_err());
        assert_eq!(Settings::load(&db).await.expect("settings"), closed);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn only_admitted_unsuspended_free_bots_are_active(db: PgPool) {
        let admitted = user(&db, 10, true).await;
        let waiting = user(&db, 5, false).await;
        bot(&db, admitted, false).await;
        bot(&db, admitted, true).await;
        bot(&db, waiting, false).await;
        let suspended = bot(&db, admitted, false).await;
        sqlx::query!(
            "UPDATE bots SET suspended_at = now(), suspension_reason = 'admin' WHERE id = $1",
            suspended,
        )
        .execute(&db)
        .await
        .expect("suspend");
        let disabled = bot(&db, admitted, false).await;
        sqlx::query!("UPDATE bots SET enabled = false WHERE id = $1", disabled)
            .execute(&db)
            .await
            .expect("disable");
        assert_eq!(active_free_bots(&db).await.expect("count"), 1);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn closing_sign_ups_puts_new_accounts_on_the_waiting_list(db: PgPool) {
        assert!(
            admits_new_account(&mut db.acquire().await.expect("connection"))
                .await
                .expect("open")
        );
        set_cap(&db, 500, false).await;
        assert!(
            !admits_new_account(&mut db.acquire().await.expect("connection"))
                .await
                .expect("closed")
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_full_cap_or_a_queue_puts_new_accounts_on_the_waiting_list(db: PgPool) {
        let admitted = user(&db, 10, true).await;
        bot(&db, admitted, false).await;
        set_cap(&db, 1, true).await;
        assert!(
            !admits_new_account(&mut db.acquire().await.expect("connection"))
                .await
                .expect("cap reached")
        );

        set_cap(&db, 10, true).await;
        assert!(
            admits_new_account(&mut db.acquire().await.expect("connection"))
                .await
                .expect("room")
        );
        user(&db, 5, false).await;
        assert!(
            !admits_new_account(&mut db.acquire().await.expect("connection"))
                .await
                .expect("queue"),
            "a newcomer does not pass someone already waiting"
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn waiting_accounts_are_let_in_by_order_of_arrival_under_the_cap(db: PgPool) {
        let admitted = user(&db, 60, true).await;
        bot(&db, admitted, false).await;
        let first = user(&db, 30, false).await;
        bot(&db, first, false).await;
        bot(&db, first, false).await;
        let second = user(&db, 20, false).await;
        let third = user(&db, 10, false).await;
        assert_eq!(waitlist_position(&db, first).await.expect("first"), Some(1));
        assert_eq!(waitlist_position(&db, third).await.expect("third"), Some(3));
        assert_eq!(waitlist_position(&db, admitted).await.expect("in"), None);

        // 1 active bot, cap 4: the first account's two bots fit, the second
        // account (no bot yet, one place) fits, the third does not.
        set_cap(&db, 4, false).await;
        assert!(
            admit_waiting(&db, Admission::UpToCap)
                .await
                .expect("closed")
                .is_empty()
        );
        set_cap(&db, 4, true).await;
        assert_eq!(
            admit_waiting(&db, Admission::UpToCap).await.expect("pass"),
            vec![first, second]
        );
        assert_eq!(waitlist_position(&db, third).await.expect("third"), Some(1));

        // An admin lets the rest in whatever the cap.
        assert_eq!(
            admit_waiting(&db, Admission::Next(5)).await.expect("admin"),
            vec![third]
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_paid_bot_runs_while_its_owner_waits_and_paying_admits_the_owner(db: PgPool) {
        let owner = user(&db, 0, false).await;
        let free = bot(&db, owner, false).await;
        let paid = bot(&db, owner, true).await;
        assert_eq!(
            run_block(&db, free).await.expect("free"),
            Some(RunBlock::Waitlisted)
        );
        assert_eq!(run_block(&db, paid).await.expect("paid"), None);

        let mut conn = db.acquire().await.expect("connection");
        assert_eq!(
            admit_paying_owner(&mut conn, free).await.expect("free bot"),
            None
        );
        assert_eq!(
            admit_paying_owner(&mut conn, paid).await.expect("paid bot"),
            Some(owner)
        );
        assert_eq!(
            admit_paying_owner(&mut conn, paid).await.expect("again"),
            None
        );
        drop(conn);
        assert_eq!(run_block(&db, free).await.expect("admitted"), None);
    }

    /// Run `runs` executions, one at a time, in `minute`; returns the last
    /// decision.
    fn run(window: &RateWindow, minute: i64, runs: u32) -> RateDecision {
        let mut decision = RateDecision::Allowed;
        for _ in 0..runs {
            decision = window.admit(minute, 60, 5);
            if decision == RateDecision::Allowed {
                window.record(minute, 1);
            }
        }
        decision
    }

    #[test]
    fn the_window_refuses_runs_past_the_limit_until_the_next_minute() {
        let window = RateWindow::default();
        assert_eq!(run(&window, 100, 60), RateDecision::Allowed);
        assert_eq!(run(&window, 100, 1), RateDecision::Refused);
        assert_eq!(run(&window, 101, 1), RateDecision::Allowed);
    }

    #[test]
    fn a_batch_counts_all_its_executions() {
        let window = RateWindow::default();
        assert_eq!(window.admit(100, 60, 5), RateDecision::Allowed);
        window.record(100, 60);
        assert_eq!(window.admit(100, 60, 5), RateDecision::Refused);
    }

    #[test]
    fn five_minutes_in_a_row_over_the_limit_suspend() {
        let window = RateWindow::default();
        for minute in 200..204 {
            assert_eq!(run(&window, minute, 61), RateDecision::Refused, "{minute}");
        }
        assert_eq!(run(&window, 204, 61), RateDecision::Suspend);
    }

    #[test]
    fn a_quiet_or_calm_minute_breaks_the_streak() {
        let window = RateWindow::default();
        for minute in 300..304 {
            run(&window, minute, 61);
        }
        // Minute 304 under the limit: the streak starts again.
        assert_eq!(run(&window, 304, 10), RateDecision::Allowed);
        for minute in 305..309 {
            assert_eq!(run(&window, minute, 61), RateDecision::Refused, "{minute}");
        }
        // Minute 309 is skipped: idle.
        assert_eq!(run(&window, 310, 61), RateDecision::Refused);
    }

    #[test]
    fn paid_bots_get_their_own_limit() {
        assert_eq!(DEFAULTS.executions_per_minute(false), 60);
        assert_eq!(DEFAULTS.executions_per_minute(true), 600);
        assert_eq!(DEFAULTS.suspend_after(), 5);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_looping_bot_is_suspended_and_only_an_admin_suspension_sticks(db: PgPool) {
        let owner = user(&db, 0, true).await;
        let looping = bot(&db, owner, false).await;
        // A bot looping on its own events, every minute for five minutes.
        let window = RateWindow::default();
        let mut decision = RateDecision::Allowed;
        for minute in 0..5 {
            decision = run(&window, minute, 200);
        }
        assert_eq!(decision, RateDecision::Suspend);
        assert!(
            suspend(&db, looping, SuspensionReason::RateLimit, None)
                .await
                .expect("suspend")
        );
        assert!(
            !suspend(&db, looping, SuspensionReason::RateLimit, None)
                .await
                .expect("again"),
            "already suspended"
        );
        assert_eq!(
            run_block(&db, looping).await.expect("block"),
            Some(RunBlock::Suspended(SuspensionReason::RateLimit))
        );

        // An admin's suspension replaces it, with a note.
        assert!(
            !suspend(&db, looping, SuspensionReason::Admin, Some("spam"))
                .await
                .expect("admin")
        );
        assert!(
            !suspend(&db, looping, SuspensionReason::RateLimit, None)
                .await
                .expect("rate limit after admin")
        );
        assert_eq!(
            run_block(&db, looping).await.expect("block"),
            Some(RunBlock::Suspended(SuspensionReason::Admin))
        );
        let note = sqlx::query_scalar!("SELECT suspension_note FROM bots WHERE id = $1", looping)
            .fetch_one(&db)
            .await
            .expect("note");
        assert_eq!(note.as_deref(), Some("spam"));

        assert!(resume(&db, looping).await.expect("resume"));
        assert!(!resume(&db, looping).await.expect("resume again"));
        assert_eq!(run_block(&db, looping).await.expect("block"), None);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_suspended_bot_does_not_run_even_on_a_paid_plan(db: PgPool) {
        let owner = user(&db, 0, true).await;
        let paid = bot(&db, owner, true).await;
        sqlx::query!(
            "UPDATE bots SET suspended_at = now(), suspension_reason = 'rate_limit' WHERE id = $1",
            paid,
        )
        .execute(&db)
        .await
        .expect("suspend");
        assert_eq!(
            run_block(&db, paid).await.expect("suspended"),
            Some(RunBlock::Suspended(SuspensionReason::RateLimit))
        );
        assert_eq!(run_block(&db, Uuid::new_v4()).await.expect("missing"), None);
    }
}
