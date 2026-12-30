//! Monitoring endpoint aggregating internal server/database/runtime metrics,
//! execution telemetry, and live external provider checks.

use std::time::Instant;

use axum::extract::{Query, State};
use axum::{Json, Router, routing};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use time::OffsetDateTime;

use super::AdminUser;
use crate::AppState;
use crate::providers::{self, ProviderReport};
use disblock_core::error::ApiError;
use disblock_runtime::RuntimeSnapshot;

pub fn routes() -> Router<AppState> {
    Router::new().route("/admin/monitoring", routing::get(get_monitoring))
}

#[derive(Debug, Default, Deserialize)]
struct MonitoringQuery {
    refresh: Option<bool>,
}

#[derive(Debug, Serialize)]
struct MonitoringOverview {
    #[serde(with = "time::serde::rfc3339")]
    generated_at: OffsetDateTime,
    server: ServerTelemetry,
    database: DatabaseTelemetry,
    runtime: RuntimeSnapshot,
    bots: BotsHealthSummary,
    executions: ExecutionTelemetry,
    providers: Vec<ProviderReport>,
}

#[derive(Debug, Serialize)]
struct ServerTelemetry {
    release: String,
    admin_host: String,
    admin_port: Option<u16>,
    process_rss_bytes: Option<u64>,
    process_pid: u32,
}

#[derive(Debug, Serialize)]
struct DatabaseTelemetry {
    ping_ms: i32,
    pool_size: u32,
    pool_idle: usize,
    db_size_bytes: i64,
    active_connections: i64,
    cache_hit_pct: f64,
    tables: Vec<TableSizeInfo>,
}

#[derive(Debug, Serialize)]
struct TableSizeInfo {
    name: String,
    row_estimate: i64,
    total_bytes: i64,
}

#[derive(Debug, Serialize)]
struct BotsHealthSummary {
    total: i64,
    enabled: i64,
    online: i64,
    starting: i64,
    error: i64,
    stopped: i64,
    suspended: i64,
    verified_http: i64,
}

#[derive(Debug, Serialize)]
struct ExecutionTelemetry {
    runs_1h: i64,
    errors_1h: i64,
    runs_24h: i64,
    errors_24h: i64,
    p50_duration_ms_24h: f64,
    p95_duration_ms_24h: f64,
    hourly: Vec<HourlyExecutionPoint>,
    top_errors_24h: Vec<TopErrorRow>,
}

#[derive(Debug, Serialize)]
struct HourlyExecutionPoint {
    hour: String,
    runs: i64,
    errors: i64,
    avg_ms: i64,
}

#[derive(Debug, Serialize)]
struct TopErrorRow {
    bot_name: String,
    error: String,
    error_fr: Option<String>,
    count: i64,
    #[serde(with = "time::serde::rfc3339")]
    last_seen: OffsetDateTime,
}

fn read_linux_rss_bytes() -> Option<u64> {
    let contents = std::fs::read_to_string("/proc/self/statm").ok()?;
    let rss_pages = contents.split_whitespace().nth(1)?.parse::<u64>().ok()?;
    Some(rss_pages.saturating_mul(4_096))
}

async fn load_database_telemetry(db: &PgPool) -> Result<DatabaseTelemetry, sqlx::Error> {
    let ping_start = Instant::now();
    sqlx::query_scalar!("SELECT 1").fetch_one(db).await?;
    let ping_ms = i32::try_from(ping_start.elapsed().as_millis()).unwrap_or(i32::MAX);

    let db_stats = sqlx::query!(
        r#"SELECT
             pg_database_size(current_database())::int8 AS "db_size_bytes!",
             (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database())::int8 AS "active_conns!",
             COALESCE((
               SELECT CASE WHEN (blks_hit + blks_read) > 0
                           THEN (blks_hit::float8 * 100.0) / (blks_hit + blks_read)::float8
                           ELSE 100.0 END
               FROM pg_stat_database WHERE datname = current_database()
             ), 100.0) AS "cache_hit_pct!""#,
    )
    .fetch_one(db)
    .await?;

    let table_rows = sqlx::query!(
        r#"SELECT relname AS "name!",
                  GREATEST(c.reltuples::bigint, 0)::int8 AS "row_estimate!",
                  pg_total_relation_size(c.oid)::int8 AS "total_bytes!"
           FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public'
             AND c.relkind = 'r'
             AND c.relname IN (
               'users', 'bots', 'executions', 'bot_variables',
               'bot_scheduled_tasks', 'pending_interactions', 'member_warnings', 'temporary_channels', 'sessions', 'credit_ledger', 'admin_audit'
             )
           ORDER BY pg_total_relation_size(c.oid) DESC"#,
    )
    .fetch_all(db)
    .await?;

    Ok(DatabaseTelemetry {
        ping_ms,
        pool_size: db.size(),
        pool_idle: db.num_idle(),
        db_size_bytes: db_stats.db_size_bytes,
        active_connections: db_stats.active_conns,
        cache_hit_pct: (db_stats.cache_hit_pct * 10.0).round() / 10.0,
        tables: table_rows
            .into_iter()
            .map(|r| TableSizeInfo {
                name: r.name,
                row_estimate: r.row_estimate,
                total_bytes: r.total_bytes,
            })
            .collect(),
    })
}

async fn load_execution_telemetry(db: &PgPool) -> Result<ExecutionTelemetry, sqlx::Error> {
    let summary = sqlx::query!(
        r#"SELECT
             count(*) FILTER (WHERE created_at > now() - interval '1 hour') AS "runs_1h!",
             count(*) FILTER (WHERE created_at > now() - interval '1 hour' AND NOT success) AS "errors_1h!",
             count(*) AS "runs_24h!",
             count(*) FILTER (WHERE NOT success) AS "errors_24h!",
             COALESCE(percentile_cont(0.50) WITHIN GROUP (ORDER BY duration_ms), 0.0)::float8 AS "p50!",
             COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms), 0.0)::float8 AS "p95!"
           FROM executions
           WHERE created_at > now() - interval '24 hours'"#,
    )
    .fetch_one(db)
    .await?;

    let hourly_rows = sqlx::query!(
        r#"SELECT to_char(gs, 'YYYY-MM-DD"T"HH24:00:00"Z"') AS "hour!",
                  COALESCE(count(e.id), 0)::int8 AS "runs!",
                  COALESCE(count(e.id) FILTER (WHERE e.success = false), 0)::int8 AS "errors!",
                  COALESCE(avg(e.duration_ms), 0)::int8 AS "avg_ms!"
           FROM generate_series(
             date_trunc('hour', now() - interval '23 hours'),
             date_trunc('hour', now()),
             interval '1 hour'
           ) AS gs
           LEFT JOIN executions e
             ON e.created_at >= gs AND e.created_at < gs + interval '1 hour'
           GROUP BY gs
           ORDER BY gs"#,
    )
    .fetch_all(db)
    .await?;

    let top_errors = sqlx::query_as!(
        TopErrorRow,
        r#"SELECT b.name AS bot_name,
                  COALESCE(e.error, 'unknown error') AS "error!",
                  CASE WHEN e.error IS NULL THEN 'erreur inconnue' ELSE max(e.error_fr) END AS error_fr,
                  count(*)::int8 AS "count!",
                  max(e.created_at) AS "last_seen!"
           FROM executions e
           JOIN bots b ON b.id = e.bot_id
           WHERE e.created_at > now() - interval '24 hours' AND NOT e.success
           GROUP BY b.name, e.error
           ORDER BY count(*) DESC
           LIMIT 10"#,
    )
    .fetch_all(db)
    .await?;

    Ok(ExecutionTelemetry {
        runs_1h: summary.runs_1h,
        errors_1h: summary.errors_1h,
        runs_24h: summary.runs_24h,
        errors_24h: summary.errors_24h,
        p50_duration_ms_24h: (summary.p50 * 10.0).round() / 10.0,
        p95_duration_ms_24h: (summary.p95 * 10.0).round() / 10.0,
        hourly: hourly_rows
            .into_iter()
            .map(|r| HourlyExecutionPoint {
                hour: r.hour,
                runs: r.runs,
                errors: r.errors,
                avg_ms: r.avg_ms,
            })
            .collect(),
        top_errors_24h: top_errors,
    })
}

async fn get_monitoring(
    State(state): State<AppState>,
    AdminUser(_admin): AdminUser,
    Query(query): Query<MonitoringQuery>,
) -> Result<Json<MonitoringOverview>, ApiError> {
    let force_refresh = query.refresh.unwrap_or(false);
    let (db_tel, exec_tel, runtime_snap, bots_health, providers_res) = tokio::join!(
        load_database_telemetry(&state.db),
        load_execution_telemetry(&state.db),
        state.runtime.monitoring_snapshot(),
        sqlx::query_as!(
            BotsHealthSummary,
            r#"SELECT
                 count(*)::int8 AS "total!",
                 count(*) FILTER (WHERE b.enabled)::int8 AS "enabled!",
                 count(*) FILTER (WHERE e.status = 'online')::int8 AS "online!",
                 count(*) FILTER (WHERE e.status = 'starting')::int8 AS "starting!",
                 count(*) FILTER (WHERE e.status = 'error')::int8 AS "error!",
                 count(*) FILTER (WHERE e.status = 'stopped')::int8 AS "stopped!",
                 count(*) FILTER (WHERE b.suspended_at IS NOT NULL)::int8 AS "suspended!",
                 count(*) FILTER (WHERE b.interactions_verified_at IS NOT NULL)::int8 AS "verified_http!"
               FROM bots b
               LEFT JOIN bot_environments e ON e.bot_id = b.id AND e.slug = 'production'"#,
        )
        .fetch_one(&state.db),
        providers::load_or_refresh(&state, force_refresh),
    );

    let release = option_env!("RELEASE_VERSION")
        .filter(|s| !s.is_empty())
        .or_else(|| {
            state
                .config
                .sentry
                .as_ref()
                .and_then(|s| s.release.as_deref())
        })
        .unwrap_or(env!("CARGO_PKG_VERSION"))
        .to_owned();

    Ok(Json(MonitoringOverview {
        generated_at: OffsetDateTime::now_utc(),
        server: ServerTelemetry {
            release,
            admin_host: state.config.admin_host.clone(),
            admin_port: state.config.admin_port,
            process_rss_bytes: read_linux_rss_bytes(),
            process_pid: std::process::id(),
        },
        database: db_tel?,
        runtime: runtime_snap,
        bots: bots_health?,
        executions: exec_tel?,
        providers: providers_res?,
    }))
}
