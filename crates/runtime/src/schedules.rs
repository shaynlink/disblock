//! The timers of a program's repeating triggers. The database remembers when each
//! was last due, so a restart neither delays nor repeats a run.

use std::time::Duration;

use disblock_program::{CalendarSpec, CompiledProgram, ScheduleSpec};
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

/// How late a run missed while the bot was offline may still start, in seconds.
const CATCH_UP: i64 = 60 * 60;
/// The longest wait before reading the clock again, as it may be adjusted.
const MAX_WAIT: Duration = Duration::from_hours(1);

/// A trigger that runs again and again.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub(crate) enum Timer {
    Interval(ScheduleSpec),
    Calendar(CalendarSpec),
}

impl Timer {
    /// Every distinct timer the program needs.
    pub(crate) fn of(program: &CompiledProgram) -> Vec<Self> {
        let intervals = program.schedules().into_iter().map(Self::Interval);
        let calendars = program.calendars().into_iter().cloned();
        intervals.chain(calendars.map(Self::Calendar)).collect()
    }

    /// The name the timer is stored under.
    pub(crate) fn name(&self) -> String {
        match self {
            Self::Interval(spec) => spec.label(),
            Self::Calendar(spec) => spec.label(),
        }
    }

    /// The run to wait for, as a Unix timestamp. It is in the past when the
    /// latest run was missed less than [`CATCH_UP`] ago; older ones are skipped.
    pub(crate) fn next_due(&self, last_due: i64, now: i64) -> Option<i64> {
        let oldest = now - CATCH_UP;
        match self {
            Self::Interval(spec) => {
                let period = i64::try_from(spec.seconds()).ok()?;
                let elapsed = (now - last_due).max(0) / period;
                let latest = last_due + elapsed * period;
                if elapsed > 0 && latest > oldest {
                    Some(latest)
                } else {
                    Some(latest + period)
                }
            }
            Self::Calendar(spec) => spec.next_after(last_due.max(oldest)),
        }
    }
}

/// How long to wait for `due`, or until the clock must be read again.
pub(crate) fn wait(due: i64, now: OffsetDateTime) -> Duration {
    OffsetDateTime::from_unix_timestamp(due)
        .ok()
        .and_then(|due| Duration::try_from(due - now).ok())
        .unwrap_or_default()
        .min(MAX_WAIT)
}

/// When the timer was last due. A timer seen for the first time counts from `now`.
pub(crate) async fn last_due(
    db: &PgPool,
    environment_id: Uuid,
    schedule: &str,
    now: OffsetDateTime,
) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar!(
        "INSERT INTO bot_schedules (environment_id, schedule, last_due_at) VALUES ($1, $2, $3) \
         ON CONFLICT (environment_id, schedule) DO UPDATE SET schedule = EXCLUDED.schedule \
         RETURNING last_due_at",
        environment_id,
        schedule,
        now,
    )
    .fetch_one(db)
    .await
    .map(OffsetDateTime::unix_timestamp)
}

/// Take the run due at `due`. Returns false when it was already taken, as two
/// runtimes overlap during a deployment.
pub(crate) async fn claim(
    db: &PgPool,
    environment_id: Uuid,
    schedule: &str,
    due: i64,
) -> Result<bool, sqlx::Error> {
    let claimed = sqlx::query!(
        "UPDATE bot_schedules SET last_due_at = to_timestamp($3::bigint) \
         WHERE environment_id = $1 AND schedule = $2 AND last_due_at < to_timestamp($3::bigint)",
        environment_id,
        schedule,
        due,
    )
    .execute(db)
    .await?;
    Ok(claimed.rows_affected() > 0)
}

/// Forget the timers the program no longer has: one that comes back later starts over.
pub(crate) async fn keep_only(
    db: &PgPool,
    environment_id: Uuid,
    schedules: &[String],
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "DELETE FROM bot_schedules WHERE environment_id = $1 AND schedule <> ALL($2)",
        environment_id,
        schedules,
    )
    .execute(db)
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use disblock_core::test_support::bot_with_environments;
    use disblock_program::Program;
    use serde_json::json;
    use tokio::sync::watch;
    use tokio_util::sync::CancellationToken;

    use super::*;
    use crate::run_scheduler;
    use crate::test_support::{Harness, executions};

    const MINUTE: i64 = 60;
    const HOUR: i64 = 60 * MINUTE;
    const DAY: i64 = 24 * HOUR;

    fn program(trigger: &serde_json::Value) -> CompiledProgram {
        serde_json::from_value::<Program>(json!({"handlers": [{
            "trigger": trigger,
            "actions": [{"type": "debug_log", "message": "run"}],
        }]}))
        .expect("program")
        .compile()
        .expect("compiles")
    }

    fn timer(trigger: &serde_json::Value) -> Timer {
        Timer::of(&program(trigger)).remove(0)
    }

    #[test]
    fn an_interval_goes_on_from_its_last_run() {
        let weekly = timer(&json!({"type": "schedule", "interval": 7, "unit": "days"}));
        let last = 1_800_000_000;
        let due = last + 7 * DAY;
        // However often the bot restarts in between, the run stays due then.
        assert_eq!(weekly.next_due(last, last), Some(due));
        assert_eq!(weekly.next_due(last, due - 1), Some(due));
        assert_eq!(weekly.next_due(last, due), Some(due));
        // Missed for less than an hour, it still runs; then the next one is waited for.
        assert_eq!(weekly.next_due(last, due + HOUR - 1), Some(due));
        assert_eq!(weekly.next_due(last, due + HOUR), Some(due + 7 * DAY));

        // Several missed runs are caught up once, by the latest.
        let often = timer(&json!({"type": "schedule", "interval": 5, "unit": "minutes"}));
        assert_eq!(
            often.next_due(last, last + 3 * DAY + MINUTE),
            Some(last + 3 * DAY)
        );
    }

    #[test]
    fn a_calendar_catches_up_a_run_missed_for_less_than_an_hour() {
        let daily = timer(&json!({
            "type": "calendar", "hour": 9, "minute": 0, "timezone": "Europe/Paris",
            "repeat": {"type": "daily"},
        }));
        // January 15, 2027, 09:00 in Paris.
        let due = 1_800_000_000;
        let last = due - DAY;
        assert_eq!(daily.next_due(last, due - 1), Some(due));
        assert_eq!(daily.next_due(last, due), Some(due));
        assert_eq!(daily.next_due(last, due + HOUR - 1), Some(due));
        assert_eq!(daily.next_due(last, due + HOUR), Some(due + DAY));
        assert_eq!(daily.next_due(due, due + 1), Some(due + DAY));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_run_is_taken_once(db: PgPool) {
        let bot = bot_with_environments(&db).await;
        let now = OffsetDateTime::now_utc();
        let seen = last_due(&db, bot.production, "every 1 day", now)
            .await
            .expect("first look");
        assert_eq!(seen, now.unix_timestamp());
        let later = last_due(
            &db,
            bot.production,
            "every 1 day",
            now + time::Duration::HOUR,
        )
        .await
        .expect("second look");
        assert_eq!(later, seen, "a restart does not start the interval over");

        let due = seen + DAY;
        for (environment, taken) in [
            (bot.production, true),
            (bot.production, false),
            (bot.test, false),
        ] {
            assert_eq!(
                claim(&db, environment, "every 1 day", due)
                    .await
                    .expect("claim"),
                taken
            );
        }

        keep_only(&db, bot.production, &["every 2 days".to_owned()])
            .await
            .expect("forget");
        let again = now + time::Duration::days(3);
        assert_eq!(
            last_due(&db, bot.production, "every 1 day", again)
                .await
                .expect("third look"),
            again.unix_timestamp(),
            "a trigger that comes back starts over"
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_restart_at_the_due_time_runs_the_trigger_once(db: PgPool) {
        let Harness { db, bot, .. } = Harness::new(db).await;
        let bot = Arc::new(bot);
        let now = OffsetDateTime::now_utc();
        let missed = now - time::Duration::minutes(5);
        let program = program(&json!({
            "type": "calendar", "hour": missed.hour(), "minute": missed.minute(),
            "timezone": "UTC", "repeat": {"type": "daily"},
        }));
        let name = Timer::of(&program)[0].name();
        last_due(
            &db,
            bot.environment_id,
            &name,
            now - time::Duration::days(1),
        )
        .await
        .expect("yesterday's run");

        let (_program, programs) = watch::channel(Arc::new(program));
        for _ in 0..2 {
            let cancel = CancellationToken::new();
            let scheduler = tokio::spawn(run_scheduler(
                Arc::clone(&bot),
                programs.clone(),
                cancel.clone(),
            ));
            for _ in 0..100 {
                if !executions(&db, bot.environment_id).await.is_empty() {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
            tokio::time::sleep(Duration::from_millis(300)).await;
            assert_eq!(
                executions(&db, bot.environment_id).await,
                [(name.clone(), None)]
            );
            cancel.cancel();
            scheduler.await.expect("scheduler");
        }
    }
}
