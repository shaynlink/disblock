//! A bot's analytics page, for its owner: runs and durations over time, what fails, how healthy
//! an environment is, its log, and the trace of each run. All of it is read from the run
//! history, which each plan keeps for a number of days.

use axum::extract::{Path, Query, State};
use axum::{Json, Router, routing};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use sqlx::types::Json as Jsonb;
use time::{Duration, OffsetDateTime};
use uuid::Uuid;

use crate::AppState;
use crate::auth::CurrentUser;
use crate::bots::environment_id;
use disblock_core::error::ApiError;
use disblock_core::plans::BotPlan;
use disblock_runtime::trace::Step;

/// Runs or log entries sent at once.
const PAGE_SIZE: usize = 50;
/// The most rows of each ranking.
const MAX_RANKED: i64 = 10;
/// The latest runs whose actions are compared: reading every step of a busy bot would take long.
const SAMPLED_RUNS: i64 = 1_000;
const MAX_SEARCH_LEN: usize = 200;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/bots/{id}/analytics", routing::get(overview))
        .route("/bots/{id}/analytics/health", routing::get(health))
        .route("/bots/{id}/analytics/logs", routing::get(logs))
        .route("/bots/{id}/analytics/runs", routing::get(runs))
        .route("/bots/{id}/analytics/runs/{run_id}", routing::get(run))
}

/// The period of the figures, cut in steps the charts can hold.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
enum Range {
    #[serde(rename = "24h")]
    Day,
    #[default]
    #[serde(rename = "7d")]
    Week,
    #[serde(rename = "30d")]
    Month,
    #[serde(rename = "90d")]
    Quarter,
}

impl Range {
    const fn step(self) -> Duration {
        match self {
            Self::Day => Duration::hours(1),
            Self::Week => Duration::hours(6),
            Self::Month | Self::Quarter => Duration::days(1),
        }
    }

    const fn points(self) -> i32 {
        match self {
            Self::Day => 24,
            Self::Week => 28,
            Self::Month => 30,
            Self::Quarter => 90,
        }
    }

    fn window(self, now: OffsetDateTime) -> Window {
        let step = self.step();
        let elapsed = now.unix_timestamp().rem_euclid(step.whole_seconds());
        let current =
            now - Duration::seconds(elapsed) - Duration::nanoseconds(now.nanosecond().into());
        let span = step * self.points();
        Window {
            start: current - step * (self.points() - 1),
            step,
            points: self.points(),
            span,
            now,
        }
    }
}

#[derive(Debug, Clone, Copy)]
struct Window {
    start: OffsetDateTime,
    step: Duration,
    points: i32,
    span: Duration,
    now: OffsetDateTime,
}

impl Window {
    /// The period before this one, up to the same moment: comparing with all of it would make a
    /// step still running look like a drop.
    fn previous(&self) -> (OffsetDateTime, OffsetDateTime) {
        (self.start - self.span, self.now - self.span)
    }
}

#[derive(Debug, Deserialize)]
struct OverviewQuery {
    environment: Option<String>,
    #[serde(default)]
    range: Range,
}

fn slug(environment: Option<&str>) -> &str {
    environment.unwrap_or("production")
}

#[derive(Debug, Serialize)]
struct Overview {
    step_seconds: i64,
    totals: Figures,
    /// Absent when the plan's history does not go back over all of the previous period.
    previous: Option<Figures>,
    series: Vec<Point>,
    triggers: Vec<TriggerRow>,
    errors: Vec<ErrorRow>,
    actions: Vec<ActionRow>,
    counters: Vec<Counter>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize)]
struct Figures {
    runs: i64,
    failed: i64,
    /// `None` without a run.
    p50_ms: Option<f64>,
    p95_ms: Option<f64>,
    p99_ms: Option<f64>,
}

#[derive(Debug, Serialize)]
struct Point {
    #[serde(with = "time::serde::rfc3339")]
    at: OffsetDateTime,
    #[serde(flatten)]
    figures: Figures,
}

#[derive(Debug, Serialize)]
struct TriggerRow {
    trigger: String,
    #[serde(flatten)]
    figures: Figures,
}

#[derive(Debug, Serialize)]
struct ErrorRow {
    error: String,
    error_fr: Option<String>,
    count: i64,
    #[serde(with = "time::serde::rfc3339")]
    last_seen: OffsetDateTime,
}

/// One kind of action, over the latest traced runs.
#[derive(Debug, Serialize)]
struct ActionRow {
    kind: String,
    count: i64,
    failed: i64,
    p95_ms: f64,
}

/// A counter of the "add to the counter" block, since the bot first used it.
#[derive(Debug, Serialize)]
struct Counter {
    name: String,
    value: i64,
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
}

async fn overview(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Query(query): Query<OverviewQuery>,
) -> Result<Json<Overview>, ApiError> {
    let environment =
        environment_id(&state.db, id, user.id, slug(query.environment.as_deref())).await?;
    let plan = BotPlan::load(&state.db, id, Some(user.id))
        .await?
        .ok_or(ApiError::NotFound)?
        .plan;
    let kept = Duration::days(i64::from(plan.limits().history_days));
    let window = query.range.window(OffsetDateTime::now_utc());
    Ok(Json(
        load_overview(&state.db, environment, window, kept).await?,
    ))
}

async fn load_overview(
    db: &PgPool,
    environment: Uuid,
    window: Window,
    kept: Duration,
) -> Result<Overview, sqlx::Error> {
    let (mut overview, previous, errors, actions, counters) = tokio::try_join!(
        load_runs(db, environment, window),
        load_previous(db, environment, window, kept),
        load_errors(db, environment, window.start),
        load_actions(db, environment, window.start),
        load_counters(db, environment),
    )?;
    overview.previous = previous;
    overview.errors = errors;
    overview.actions = actions;
    overview.counters = counters;
    Ok(overview)
}

/// The totals, each step and each trigger, from one read of the period's runs.
async fn load_runs(
    db: &PgPool,
    environment: Uuid,
    window: Window,
) -> Result<Overview, sqlx::Error> {
    let rows = sqlx::query!(
        r#"SELECT step AS "step?", trigger AS "trigger?",
                  count(*) AS "runs!",
                  count(*) FILTER (WHERE NOT success) AS "failed!",
                  percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms) AS p50_ms,
                  percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95_ms,
                  percentile_cont(0.99) WITHIN GROUP (ORDER BY duration_ms) AS p99_ms
           FROM (SELECT date_bin(make_interval(secs => $3), created_at, $2) AS step,
                        trigger, success, duration_ms
                 FROM executions
                 WHERE environment_id = $1 AND created_at >= $2) x
           GROUP BY GROUPING SETS ((), (step), (trigger))"#,
        environment,
        window.start,
        window.step.as_seconds_f64(),
    )
    .fetch_all(db)
    .await?;

    let mut totals = Figures::default();
    let mut series: Vec<_> = (0..window.points)
        .map(|index| Point {
            at: window.start + window.step * index,
            figures: Figures::default(),
        })
        .collect();
    let mut triggers = Vec::new();
    for row in rows {
        let figures = Figures {
            runs: row.runs,
            failed: row.failed,
            p50_ms: row.p50_ms,
            p95_ms: row.p95_ms,
            p99_ms: row.p99_ms,
        };
        match (row.step, row.trigger) {
            (Some(at), _) => {
                if let Some(point) = series.iter_mut().find(|point| point.at == at) {
                    point.figures = figures;
                }
            }
            (None, Some(trigger)) => triggers.push(TriggerRow { trigger, figures }),
            (None, None) => totals = figures,
        }
    }
    triggers.sort_by(|a, b| {
        (b.figures.runs, &a.trigger)
            .partial_cmp(&(a.figures.runs, &b.trigger))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    triggers.truncate(usize::try_from(MAX_RANKED).unwrap_or(usize::MAX));

    Ok(Overview {
        step_seconds: window.step.whole_seconds(),
        totals,
        previous: None,
        series,
        triggers,
        errors: Vec::new(),
        actions: Vec::new(),
        counters: Vec::new(),
    })
}

async fn load_previous(
    db: &PgPool,
    environment: Uuid,
    window: Window,
    kept: Duration,
) -> Result<Option<Figures>, sqlx::Error> {
    let (start, end) = window.previous();
    if start < window.now - kept {
        return Ok(None);
    }
    sqlx::query_as!(
        Figures,
        r#"SELECT count(*) AS "runs!",
                  count(*) FILTER (WHERE NOT success) AS "failed!",
                  percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms) AS p50_ms,
                  percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95_ms,
                  percentile_cont(0.99) WITHIN GROUP (ORDER BY duration_ms) AS p99_ms
           FROM executions
           WHERE environment_id = $1 AND created_at >= $2 AND created_at < $3"#,
        environment,
        start,
        end,
    )
    .fetch_one(db)
    .await
    .map(Some)
}

async fn load_errors(
    db: &PgPool,
    environment: Uuid,
    since: OffsetDateTime,
) -> Result<Vec<ErrorRow>, sqlx::Error> {
    sqlx::query_as!(
        ErrorRow,
        r#"SELECT error AS "error!", max(error_fr) AS error_fr, count(*) AS "count!",
                  max(created_at) AS "last_seen!"
           FROM executions
           WHERE environment_id = $1 AND created_at >= $2 AND NOT success AND error IS NOT NULL
           GROUP BY error
           ORDER BY count(*) DESC, max(created_at) DESC
           LIMIT $3"#,
        environment,
        since,
        MAX_RANKED,
    )
    .fetch_all(db)
    .await
}

async fn load_actions(
    db: &PgPool,
    environment: Uuid,
    since: OffsetDateTime,
) -> Result<Vec<ActionRow>, sqlx::Error> {
    sqlx::query_as!(
        ActionRow,
        r#"SELECT s.kind AS "kind!", count(*) AS "count!",
                  count(*) FILTER (WHERE s.failed) AS "failed!",
                  percentile_cont(0.95) WITHIN GROUP (ORDER BY s.ms) AS "p95_ms!"
           FROM (SELECT steps FROM executions
                 WHERE environment_id = $1 AND created_at >= $2 AND steps IS NOT NULL
                 ORDER BY created_at DESC
                 LIMIT $3) x
           CROSS JOIN LATERAL jsonb_to_recordset(x.steps) AS s (kind TEXT, ms INT4, failed BOOL)
           WHERE s.kind NOT IN ('debug_log', 'trace_branch')
           GROUP BY s.kind
           ORDER BY 4 DESC, 1
           LIMIT $4"#,
        environment,
        since,
        SAMPLED_RUNS,
        MAX_RANKED,
    )
    .fetch_all(db)
    .await
}

async fn load_counters(db: &PgPool, environment: Uuid) -> Result<Vec<Counter>, sqlx::Error> {
    sqlx::query_as!(
        Counter,
        "SELECT name, value, updated_at FROM bot_custom_metrics
         WHERE environment_id = $1 ORDER BY value DESC, name",
        environment,
    )
    .fetch_all(db)
    .await
}

#[derive(Debug, Deserialize)]
struct HealthQuery {
    environment: Option<String>,
}

#[derive(Debug, Serialize)]
struct Health {
    status: String,
    status_detail: Option<String>,
    status_detail_fr: Option<String>,
    token_rejected: bool,
    deployed_version: Option<i32>,
    /// Gateway connections open, and when one last received an event. None for a bot that only
    /// answers interactions.
    gateway_connections: i64,
    #[serde(with = "time::serde::rfc3339::option")]
    gateway_event_at: Option<OffsetDateTime>,
    #[serde(with = "time::serde::rfc3339::option")]
    last_run_at: Option<OffsetDateTime>,
    #[serde(with = "time::serde::rfc3339::option")]
    last_failure_at: Option<OffsetDateTime>,
    hour_runs: i64,
    hour_failed: i64,
    /// Tasks waiting for their time.
    pending_tasks: i64,
}

async fn health(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Query(query): Query<HealthQuery>,
) -> Result<Json<Health>, ApiError> {
    let environment =
        environment_id(&state.db, id, user.id, slug(query.environment.as_deref())).await?;
    Ok(Json(load_health(&state.db, environment).await?))
}

async fn load_health(db: &PgPool, environment: Uuid) -> Result<Health, sqlx::Error> {
    sqlx::query_as!(
        Health,
        r#"SELECT e.status, e.status_detail, e.status_detail_fr,
                  e.token_rejected_at IS NOT NULL AS "token_rejected!",
                  v.version AS "deployed_version?",
                  g.connections AS "gateway_connections!", g.event_at AS gateway_event_at,
                  (SELECT max(created_at) FROM executions
                   WHERE environment_id = e.id) AS last_run_at,
                  (SELECT max(created_at) FROM executions
                   WHERE environment_id = e.id AND NOT success) AS last_failure_at,
                  h.runs AS "hour_runs!", h.failed AS "hour_failed!",
                  (SELECT count(*) FROM bot_scheduled_tasks
                   WHERE environment_id = e.id AND cancelled_at IS NULL
                     AND executed_at IS NULL) AS "pending_tasks!"
           FROM bot_environments e
           LEFT JOIN bot_versions v ON v.id = e.deployed_version_id
           CROSS JOIN LATERAL (SELECT count(*) AS connections, max(updated_at) AS event_at
                               FROM gateway_sessions WHERE environment_id = e.id) g
           CROSS JOIN LATERAL (SELECT count(*) AS runs,
                                      count(*) FILTER (WHERE NOT success) AS failed
                               FROM executions
                               WHERE environment_id = e.id
                                 AND created_at >= now() - interval '1 hour') h
           WHERE e.id = $1"#,
        environment,
    )
    .fetch_one(db)
    .await
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Status {
    #[default]
    All,
    Success,
    Failed,
}

impl Status {
    const fn success(self) -> Option<bool> {
        match self {
            Self::All => None,
            Self::Success => Some(true),
            Self::Failed => Some(false),
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Sort {
    #[default]
    Newest,
    Slowest,
}

#[derive(Debug, Default, Deserialize)]
struct RunsQuery {
    environment: Option<String>,
    #[serde(default)]
    status: Status,
    #[serde(default)]
    sort: Sort,
    trigger: Option<String>,
    q: Option<String>,
    /// The last run of the page before.
    before: Option<i64>,
}

/// What to look for, in lower case; `None` finds everything.
fn searched(text: Option<&str>) -> Option<String> {
    let text: String = text?.trim().chars().take(MAX_SEARCH_LEN).collect();
    (!text.is_empty()).then(|| text.to_lowercase())
}

#[derive(Debug, Serialize)]
struct Run {
    id: i64,
    trigger: String,
    success: bool,
    error: Option<String>,
    error_fr: Option<String>,
    duration_ms: i32,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

#[derive(Debug, Serialize)]
struct Page<T> {
    items: Vec<T>,
    more: bool,
}

/// `rows` holds one more than a page when there are more.
fn page<T>(mut rows: Vec<T>) -> Page<T> {
    let more = rows.len() > PAGE_SIZE;
    rows.truncate(PAGE_SIZE);
    Page { items: rows, more }
}

const PAGE_ROWS: i64 = PAGE_SIZE as i64 + 1;

async fn runs(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Query(query): Query<RunsQuery>,
) -> Result<Json<Page<Run>>, ApiError> {
    let environment =
        environment_id(&state.db, id, user.id, slug(query.environment.as_deref())).await?;
    Ok(Json(page(load_page(&state.db, environment, &query).await?)))
}

async fn load_page(
    db: &PgPool,
    environment: Uuid,
    query: &RunsQuery,
) -> Result<Vec<Run>, sqlx::Error> {
    let search = searched(query.q.as_deref());
    match query.sort {
        Sort::Newest => {
            sqlx::query_as!(
                Run,
                "SELECT id, trigger, success, error, error_fr, duration_ms, created_at
                 FROM executions
                 WHERE environment_id = $1
                   AND ($2::bool IS NULL OR success = $2)
                   AND ($3::text IS NULL OR trigger = $3)
                   AND ($4::text IS NULL
                        OR strpos(lower(concat_ws(' ', trigger, error, error_fr)), $4) > 0)
                   AND ($5::int8 IS NULL OR (created_at, id) <
                        (SELECT b.created_at, b.id FROM executions b
                         WHERE b.id = $5 AND b.environment_id = $1))
                 ORDER BY created_at DESC, id DESC
                 LIMIT $6",
                environment,
                query.status.success(),
                query.trigger,
                search,
                query.before,
                PAGE_ROWS,
            )
            .fetch_all(db)
            .await
        }
        Sort::Slowest => {
            sqlx::query_as!(
                Run,
                "SELECT id, trigger, success, error, error_fr, duration_ms, created_at
                 FROM executions
                 WHERE environment_id = $1
                   AND ($2::bool IS NULL OR success = $2)
                   AND ($3::text IS NULL OR trigger = $3)
                   AND ($4::text IS NULL
                        OR strpos(lower(concat_ws(' ', trigger, error, error_fr)), $4) > 0)
                   AND ($5::int8 IS NULL OR (duration_ms, id) <
                        (SELECT b.duration_ms, b.id FROM executions b
                         WHERE b.id = $5 AND b.environment_id = $1))
                 ORDER BY duration_ms DESC, id DESC
                 LIMIT $6",
                environment,
                query.status.success(),
                query.trigger,
                search,
                query.before,
                PAGE_ROWS,
            )
            .fetch_all(db)
            .await
        }
    }
}

#[derive(Debug, Default, Deserialize)]
struct LogsQuery {
    environment: Option<String>,
    /// Only what failed.
    #[serde(default)]
    errors: bool,
    q: Option<String>,
    before: Option<i64>,
}

/// A run that failed or wrote in the log, with the lines it wrote.
#[derive(Debug, Serialize)]
struct LogEntry {
    #[serde(flatten)]
    run: Run,
    lines: Vec<Step>,
}

async fn logs(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Query(query): Query<LogsQuery>,
) -> Result<Json<Page<LogEntry>>, ApiError> {
    let environment =
        environment_id(&state.db, id, user.id, slug(query.environment.as_deref())).await?;
    Ok(Json(page(load_log(&state.db, environment, &query).await?)))
}

async fn load_log(
    db: &PgPool,
    environment: Uuid,
    query: &LogsQuery,
) -> Result<Vec<LogEntry>, sqlx::Error> {
    // The first condition is the one of `executions_log_idx`, word for word.
    let rows = sqlx::query!(
        r#"SELECT id, trigger, success, error, error_fr, duration_ms, created_at,
                  CASE WHEN logged THEN steps END AS "steps: Jsonb<Vec<Step>>"
           FROM executions
           WHERE environment_id = $1
             AND (logged OR NOT success)
             AND (NOT $2::bool OR NOT success)
             AND ($3::text IS NULL
                  OR strpos(lower(concat_ws(' ', trigger, error, error_fr)), $3) > 0
                  OR (logged AND EXISTS (
                        SELECT 1 FROM jsonb_to_recordset(steps) AS s (kind TEXT, detail TEXT)
                        WHERE s.kind IN ('debug_log', 'trace_branch', 'measure_duration')
                          AND strpos(lower(s.detail), $3) > 0)))
             AND ($4::int8 IS NULL OR (created_at, id) <
                  (SELECT b.created_at, b.id FROM executions b
                   WHERE b.id = $4 AND b.environment_id = $1))
           ORDER BY created_at DESC, id DESC
           LIMIT $5"#,
        environment,
        query.errors,
        searched(query.q.as_deref()),
        query.before,
        PAGE_ROWS,
    )
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .map(|row| LogEntry {
            lines: row.steps.map_or_else(Vec::new, |Jsonb(mut steps)| {
                steps.retain(Step::is_log_line);
                steps
            }),
            run: Run {
                id: row.id,
                trigger: row.trigger,
                success: row.success,
                error: row.error,
                error_fr: row.error_fr,
                duration_ms: row.duration_ms,
                created_at: row.created_at,
            },
        })
        .collect())
}

#[derive(Debug, Serialize)]
struct TracedRun {
    #[serde(flatten)]
    run: Run,
    /// `None` when nothing was traced: the run did no action, or is older than traces.
    steps: Option<Vec<Step>>,
}

async fn run(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((id, run_id)): Path<(Uuid, i64)>,
) -> Result<Json<TracedRun>, ApiError> {
    load_run(&state.db, id, user.id, run_id)
        .await?
        .map(Json)
        .ok_or(ApiError::NotFound)
}

async fn load_run(
    db: &PgPool,
    bot: Uuid,
    owner: Uuid,
    run: i64,
) -> Result<Option<TracedRun>, sqlx::Error> {
    let row = sqlx::query!(
        r#"SELECT x.id, x.trigger, x.success, x.error, x.error_fr, x.duration_ms, x.created_at,
                  x.steps AS "steps: Jsonb<Vec<Step>>"
           FROM executions x JOIN bots b ON b.id = x.bot_id
           WHERE x.id = $1 AND x.bot_id = $2 AND b.owner_id = $3"#,
        run,
        bot,
        owner,
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|row| TracedRun {
        steps: row.steps.map(|Jsonb(steps)| steps),
        run: Run {
            id: row.id,
            trigger: row.trigger,
            success: row.success,
            error: row.error,
            error_fr: row.error_fr,
            duration_ms: row.duration_ms,
            created_at: row.created_at,
        },
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use disblock_core::test_support::bot_with_environments;
    use serde_json::{Value, json};
    use time::macros::datetime;

    const NOW: OffsetDateTime = datetime!(2026-12-30 14:20 UTC);

    async fn ran(
        db: &PgPool,
        environment: Uuid,
        at: OffsetDateTime,
        trigger: &str,
        error: Option<&str>,
        ms: i32,
        steps: Option<Value>,
    ) -> i64 {
        let logged = steps
            .as_ref()
            .is_some_and(|steps| steps.to_string().contains("debug_log"));
        sqlx::query_scalar(
            "INSERT INTO executions
               (bot_id, environment_id, trigger, success, error, duration_ms, created_at, steps,
                logged)
             SELECT bot_id, id, $2, $3::text IS NULL, $3, $4, $5, $6, $7
             FROM bot_environments WHERE id = $1
             RETURNING id",
        )
        .bind(environment)
        .bind(trigger)
        .bind(error)
        .bind(ms)
        .bind(at)
        .bind(steps)
        .bind(logged)
        .fetch_one(db)
        .await
        .expect("run")
    }

    #[test]
    fn a_window_ends_with_the_running_step() {
        let day = Range::Day.window(NOW);
        assert_eq!(day.start, datetime!(2026-12-29 15:00 UTC));
        assert_eq!(
            day.start + day.step * (day.points - 1),
            datetime!(2026-12-30 14:00 UTC)
        );
        assert_eq!(
            day.previous(),
            (
                datetime!(2026-12-28 15:00 UTC),
                datetime!(2026-12-29 14:20 UTC)
            )
        );
        let quarter = Range::Quarter.window(NOW);
        assert_eq!(quarter.start, datetime!(2026-10-02 00:00 UTC));
    }

    #[test]
    fn a_search_ignores_case_and_blanks() {
        assert_eq!(searched(None), None);
        assert_eq!(searched(Some("  ")), None);
        assert_eq!(searched(Some(" Missing É ")).as_deref(), Some("missing é"));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn sums_up_an_environment(db: PgPool) {
        let bot = bot_with_environments(&db).await;
        let hour = |hours: i64| NOW - Duration::hours(hours);
        let steps = json!([
            {"kind": "debug_log", "at_ms": 0, "ms": 0, "detail": "hi"},
            {"kind": "send_message", "at_ms": 1, "ms": 80, "failed": true},
            {"kind": "add_role", "at_ms": 81, "ms": 30},
        ]);
        ran(&db, bot.production, hour(0), "/hi", None, 10, Some(steps)).await;
        ran(&db, bot.production, hour(0), "/hi", Some("no"), 30, None).await;
        ran(&db, bot.production, hour(2), "/bye", None, 50, None).await;
        ran(&db, bot.production, hour(30), "/hi", None, 10, None).await;
        ran(&db, bot.test, hour(0), "/hi", Some("test"), 900, None).await;
        sqlx::query(
            "INSERT INTO bot_custom_metrics (environment_id, name, value) VALUES ($1, 'sales', 4)",
        )
        .bind(bot.production)
        .execute(&db)
        .await
        .expect("counter");

        let window = Range::Day.window(NOW);
        let found = load_overview(&db, bot.production, window, Duration::days(7))
            .await
            .expect("overview");
        assert_eq!((found.totals.runs, found.totals.failed), (3, 1));
        assert_eq!(found.totals.p50_ms, Some(30.0));
        assert_eq!(found.previous.expect("previous").runs, 1);
        assert_eq!(found.series.len(), 24);
        let filled: Vec<_> = found
            .series
            .iter()
            .filter(|point| point.figures.runs > 0)
            .map(|point| (point.at, point.figures.runs, point.figures.failed))
            .collect();
        assert_eq!(
            filled,
            [
                (datetime!(2026-12-30 12:00 UTC), 1, 0),
                (datetime!(2026-12-30 14:00 UTC), 2, 1),
            ]
        );
        let triggers: Vec<_> = found
            .triggers
            .iter()
            .map(|row| (row.trigger.as_str(), row.figures.runs))
            .collect();
        assert_eq!(triggers, [("/hi", 2), ("/bye", 1)]);
        assert_eq!(found.errors.len(), 1);
        assert_eq!(
            (found.errors[0].error.as_str(), found.errors[0].count),
            ("no", 1)
        );
        let actions: Vec<_> = found
            .actions
            .iter()
            .map(|row| (row.kind.as_str(), row.failed, row.p95_ms))
            .collect();
        assert_eq!(actions, [("send_message", 1, 80.0), ("add_role", 0, 30.0)]);
        assert_eq!(
            (found.counters[0].name.as_str(), found.counters[0].value),
            ("sales", 4)
        );

        // Free keeps 7 days: the week before is only partly there.
        let week = Range::Week.window(NOW);
        let found = load_overview(&db, bot.production, week, Duration::days(7))
            .await
            .expect("overview");
        assert_eq!(found.previous, None);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn an_environment_that_never_ran_has_empty_figures(db: PgPool) {
        let bot = bot_with_environments(&db).await;
        let window = Range::Week.window(NOW);
        let found = load_overview(&db, bot.production, window, Duration::days(30))
            .await
            .expect("overview");
        assert_eq!(found.totals, Figures::default());
        assert_eq!(found.previous, Some(Figures::default()));
        assert_eq!(found.series.len(), 28);
        assert!(found.triggers.is_empty() && found.actions.is_empty());

        let health = load_health(&db, bot.production).await.expect("health");
        assert_eq!(health.status, "stopped");
        assert_eq!(health.last_run_at, None);
        assert_eq!((health.hour_runs, health.gateway_connections), (0, 0));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn pages_through_runs_with_filters(db: PgPool) {
        let bot = bot_with_environments(&db).await;
        for index in 0..60 {
            let error = (index % 10 == 0).then_some("Missing Permissions");
            // Runs saved in one batch have the same time.
            let at = NOW - Duration::minutes(index / 4);
            let ms = i32::try_from(index).expect("ms");
            ran(&db, bot.production, at, "/hi", error, ms, None).await;
        }
        let ids = |runs: &[Run]| runs.iter().map(|run| run.id).collect::<Vec<_>>();
        for sort in [Sort::Newest, Sort::Slowest] {
            let first = page(
                load_page(
                    &db,
                    bot.production,
                    &RunsQuery {
                        sort,
                        ..Default::default()
                    },
                )
                .await
                .expect("first page"),
            );
            assert!(first.more);
            let query = RunsQuery {
                sort,
                before: first.items.last().map(|run| run.id),
                ..Default::default()
            };
            let rest = page(load_page(&db, bot.production, &query).await.expect("rest"));
            assert!(!rest.more);
            let mut all = ids(&first.items);
            all.extend(ids(&rest.items));
            all.sort_unstable();
            all.dedup();
            assert_eq!(all.len(), 60, "each run once with {sort:?}");
        }

        let failed = RunsQuery {
            status: Status::Failed,
            q: Some("missing PERM".to_owned()),
            trigger: Some("/hi".to_owned()),
            ..Default::default()
        };
        let found = load_page(&db, bot.production, &failed)
            .await
            .expect("failed");
        assert_eq!(found.len(), 6);
        let other = load_page(&db, bot.test, &failed).await.expect("test");
        assert!(other.is_empty());
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn the_log_holds_lines_and_failures_only(db: PgPool) {
        let bot = bot_with_environments(&db).await;
        let steps = json!([
            {"kind": "reply", "at_ms": 0, "ms": 90},
            {"kind": "debug_log", "at_ms": 90, "ms": 0, "detail": "Order \"42\" paid"},
        ]);
        ran(&db, bot.production, NOW, "/quiet", None, 5, Some(json!([]))).await;
        let wrote = ran(&db, bot.production, NOW, "/buy", None, 5, Some(steps)).await;
        let failed = ran(&db, bot.production, NOW, "/ban", Some("Refused"), 5, None).await;

        let read = async |query: LogsQuery| {
            load_log(&db, bot.production, &query)
                .await
                .expect("log")
                .iter()
                .map(|entry| (entry.run.id, entry.lines.len()))
                .collect::<Vec<_>>()
        };
        assert_eq!(read(LogsQuery::default()).await, [(failed, 0), (wrote, 1)]);
        let errors = LogsQuery {
            errors: true,
            ..Default::default()
        };
        assert_eq!(read(errors).await, [(failed, 0)]);
        let line = LogsQuery {
            q: Some("order \"42".to_owned()),
            ..Default::default()
        };
        assert_eq!(read(line).await, [(wrote, 1)]);
        let before = LogsQuery {
            before: Some(failed),
            ..Default::default()
        };
        assert_eq!(read(before).await, [(wrote, 1)]);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn only_the_owner_reads_a_trace(db: PgPool) {
        let bot = bot_with_environments(&db).await;
        let steps = json!([{"kind": "reply", "at_ms": 0, "ms": 90}]);
        let id = ran(&db, bot.production, NOW, "/hi", None, 90, Some(steps)).await;
        let owner: Uuid = sqlx::query_scalar("SELECT owner_id FROM bots WHERE id = $1")
            .bind(bot.bot)
            .fetch_one(&db)
            .await
            .expect("owner");

        let found = load_run(&db, bot.bot, owner, id).await.expect("run");
        let steps = found.expect("traced run").steps.expect("steps");
        assert_eq!((steps[0].kind.as_ref(), steps[0].ms), ("reply", 90));
        for (bot, owner) in [(bot.bot, Uuid::new_v4()), (Uuid::new_v4(), owner)] {
            assert!(load_run(&db, bot, owner, id).await.expect("run").is_none());
        }
    }
}
