use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::{Json, Router, routing};
use disblock_program::Bilingual;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use super::{AdminIdentity, AdminUser};
use crate::AppState;
use disblock_core::error::ApiError;
use disblock_core::guards::{self, Admission, Settings};
use disblock_core::plans::Plan;
use disblock_core::suspension::{Suspension, SuspensionReason};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/admin/overview", routing::get(overview))
        .route("/admin/settings", routing::put(update_settings))
        .route("/admin/waitlist/admit", routing::post(admit))
        .route("/admin/bots/{id}/suspend", routing::post(suspend))
        .route("/admin/bots/{id}/resume", routing::post(resume))
        .route("/admin/audit", routing::get(audit_log))
}

#[derive(Debug, Serialize)]
struct Overview {
    admin: AdminIdentity,
    settings: Settings,
    /// The bots the Free capacity is spent on, against the cap.
    active_free_bots: i64,
    plans: Vec<PlanBots>,
    waiting_accounts: i64,
    #[serde(with = "time::serde::rfc3339::option")]
    oldest_waiting_since: Option<OffsetDateTime>,
    /// The most recently suspended bots.
    suspended: Vec<AdminBot>,
    /// The bots that ran the most in the last hour.
    busiest: Vec<AdminBot>,
    total_users: i64,
    banned_users: i64,
    runs_last_hour: i64,
    errors_last_hour: i64,
    estimated_mrr_cents: i64,
    provider_badges: Vec<ProviderBadge>,
}

#[derive(Debug, Serialize)]
struct ProviderBadge {
    provider: String,
    configured: bool,
    status: String,
    latency_ms: Option<i32>,
    #[serde(with = "time::serde::rfc3339")]
    fetched_at: OffsetDateTime,
}

/// How many bots each admin list shows.
const ADMIN_LIST_LENGTH: i64 = 20;

#[derive(Debug, Serialize)]
struct AdminBot {
    id: Uuid,
    owner_id: Uuid,
    name: String,
    owner: String,
    plan: Plan,
    runs_last_hour: i64,
    suspension: Option<Suspension>,
}

struct AdminBotRow {
    id: Uuid,
    owner_id: Uuid,
    name: String,
    owner: String,
    plan: Option<String>,
    runs_last_hour: i64,
    suspended_at: Option<OffsetDateTime>,
    suspension_reason: Option<String>,
    suspension_note: Option<String>,
}

impl From<AdminBotRow> for AdminBot {
    fn from(row: AdminBotRow) -> Self {
        Self {
            id: row.id,
            owner_id: row.owner_id,
            name: row.name,
            owner: row.owner,
            plan: row
                .plan
                .as_deref()
                .and_then(Plan::from_subscription)
                .unwrap_or(Plan::Free),
            runs_last_hour: row.runs_last_hour,
            suspension: Suspension::from_columns(
                row.suspended_at,
                row.suspension_reason.as_deref(),
                row.suspension_note,
            ),
        }
    }
}

async fn suspended_bots(db: &PgPool) -> Result<Vec<AdminBot>, sqlx::Error> {
    let rows = sqlx::query_as!(
        AdminBotRow,
        r#"SELECT b.id, b.owner_id, b.name, u.username AS owner, s.plan AS "plan?",
                  (SELECT count(*) FROM executions e
                   WHERE e.bot_id = b.id AND e.created_at > now() - interval '1 hour'
                  ) AS "runs_last_hour!",
                  b.suspended_at, b.suspension_reason, b.suspension_note
           FROM bots b
           JOIN users u ON u.id = b.owner_id
           LEFT JOIN bot_plans s ON s.bot_id = b.id
           WHERE b.suspended_at IS NOT NULL
           ORDER BY b.suspended_at DESC
           LIMIT $1"#,
        ADMIN_LIST_LENGTH,
    )
    .fetch_all(db)
    .await?;
    Ok(rows.into_iter().map(AdminBot::from).collect())
}

async fn busiest_bots(db: &PgPool) -> Result<Vec<AdminBot>, sqlx::Error> {
    let rows = sqlx::query_as!(
        AdminBotRow,
        r#"SELECT b.id, b.owner_id, b.name, u.username AS owner, s.plan AS "plan?",
                  runs.count AS "runs_last_hour!",
                  b.suspended_at, b.suspension_reason, b.suspension_note
           FROM (
             SELECT bot_id, count(*) AS count FROM executions
             WHERE created_at > now() - interval '1 hour'
             GROUP BY bot_id ORDER BY count DESC LIMIT $1
           ) runs
           JOIN bots b ON b.id = runs.bot_id
           JOIN users u ON u.id = b.owner_id
           LEFT JOIN bot_plans s ON s.bot_id = b.id
           ORDER BY runs.count DESC"#,
        ADMIN_LIST_LENGTH,
    )
    .fetch_all(db)
    .await?;
    Ok(rows.into_iter().map(AdminBot::from).collect())
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub(crate) struct PlanBots {
    pub(crate) plan: Plan,
    /// Bots on this plan.
    pub(crate) bots: i64,
    /// Of which enabled and not suspended.
    pub(crate) enabled: i64,
}

async fn overview(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
) -> Result<Json<Overview>, ApiError> {
    let user_counts = sqlx::query!(
        r#"SELECT
             count(*) AS "total_users!",
             count(*) FILTER (WHERE admitted_at IS NULL AND banned_at IS NULL) AS "waiting!",
             count(*) FILTER (WHERE banned_at IS NOT NULL) AS "banned!",
             min(created_at) FILTER (WHERE admitted_at IS NULL AND banned_at IS NULL) AS oldest
           FROM users"#,
    )
    .fetch_one(&state.db)
    .await?;

    let exec_counts = sqlx::query!(
        r#"SELECT
             count(*) AS "runs!",
             count(*) FILTER (WHERE NOT success) AS "errors!"
           FROM executions
           WHERE created_at > now() - interval '1 hour'"#,
    )
    .fetch_one(&state.db)
    .await?;

    let plans = plan_bots(&state.db).await?;
    let estimated_mrr_cents = estimate_mrr_cents(&state.db).await?;
    let provider_badges = sqlx::query_as!(
        ProviderBadge,
        "SELECT provider, configured, status, latency_ms, fetched_at
         FROM provider_snapshots
         ORDER BY provider",
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(Overview {
        admin,
        settings: Settings::load(&state.db).await?,
        active_free_bots: guards::active_free_bots(&state.db).await?,
        plans,
        waiting_accounts: user_counts.waiting,
        oldest_waiting_since: user_counts.oldest,
        suspended: suspended_bots(&state.db).await?,
        busiest: busiest_bots(&state.db).await?,
        total_users: user_counts.total_users,
        banned_users: user_counts.banned,
        runs_last_hour: exec_counts.runs,
        errors_last_hour: exec_counts.errors,
        estimated_mrr_cents,
        provider_badges,
    }))
}

/// The paid plans and their monthly prices, as two columns to join in SQL.
pub(crate) fn paid_plan_prices() -> (Vec<String>, Vec<i64>) {
    Plan::PAID
        .into_iter()
        .filter_map(|plan| {
            let price = i64::from(plan.limits().price_month_cents);
            Some((plan.subscription_value()?.to_owned(), price))
        })
        .unzip()
}

/// What the paid subscriptions bring in a month, at the monthly price. A plan
/// an admin set brings nothing.
pub(crate) async fn estimate_mrr_cents(db: &PgPool) -> Result<i64, sqlx::Error> {
    let (plans, prices) = paid_plan_prices();
    sqlx::query_scalar!(
        r#"SELECT COALESCE(sum(price.cents), 0)::int8 AS "cents!"
           FROM bot_subscriptions s
           JOIN unnest($1::text[], $2::int8[]) AS price (plan, cents) ON price.plan = s.plan
           WHERE s.status IN ('active', 'trialing')"#,
        &plans,
        &prices,
    )
    .fetch_one(db)
    .await
}

/// Bots per plan, every plan listed.
pub(crate) async fn plan_bots(db: &PgPool) -> Result<Vec<PlanBots>, sqlx::Error> {
    let rows = sqlx::query!(
        r#"SELECT s.plan AS "plan?", count(*) AS "bots!",
                  count(*) FILTER (WHERE b.enabled AND b.suspended_at IS NULL) AS "enabled!"
           FROM bots b
           LEFT JOIN bot_plans s ON s.bot_id = b.id
           GROUP BY s.plan"#,
    )
    .fetch_all(db)
    .await?;
    Ok(Plan::ALL
        .into_iter()
        .map(|plan| {
            let (bots, enabled) = rows
                .iter()
                .filter(|row| {
                    row.plan
                        .as_deref()
                        .and_then(Plan::from_subscription)
                        .unwrap_or(Plan::Free)
                        == plan
                })
                .fold((0, 0), |(bots, enabled), row| {
                    (bots + row.bots, enabled + row.enabled)
                });
            PlanBots {
                plan,
                bots,
                enabled,
            }
        })
        .collect())
}

async fn update_settings(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Json(settings): Json<Settings>,
) -> Result<Json<Settings>, ApiError> {
    Settings::update(&state.db, admin.id, settings).await?;
    state.runtime.refresh_settings().await?;
    tracing::info!(admin = %admin.id, ?settings, "cost guards changed");
    // The settings are saved: a failed admission is retried by the hourly pass.
    if let Err(error) = state.runtime.admit_waiting().await {
        tracing::error!(%error, "waiting list admission failed");
    }
    Ok(Json(settings))
}

#[derive(Debug, Deserialize)]
struct AdmitRequest {
    count: i64,
}

#[derive(Debug, Serialize)]
struct Admitted {
    admitted: usize,
}

/// Let the next `count` waiting accounts in, whatever the cap, and start
/// their bots.
async fn admit(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Json(request): Json<AdmitRequest>,
) -> Result<Json<Admitted>, ApiError> {
    if !(1..=100).contains(&request.count) {
        return Err(ApiError::BadRequest(Bilingual::new(
            "let in between 1 and 100 accounts at a time",
            "faites entrer 1 à 100 comptes à la fois",
        )));
    }
    let admitted = guards::admit_waiting(&state.db, Admission::Next(request.count)).await?;
    let mut conn = state.db.acquire().await?;
    guards::audit(
        &mut conn,
        admin.id,
        "admit",
        None,
        &json!({ "requested": request.count, "admitted": admitted }),
    )
    .await?;
    drop(conn);
    for owner_id in &admitted {
        state.runtime.start_bots_of(*owner_id).await;
    }
    Ok(Json(Admitted {
        admitted: admitted.len(),
    }))
}

#[derive(Debug, Deserialize)]
struct SuspendRequest {
    /// Shown to the bot's owner.
    note: Option<String>,
}

/// The longest note an admin leaves the owner.
const MAX_NOTE_CHARS: usize = 500;

/// Emergency stop: suspend a bot at once, with a note for its owner.
async fn suspend(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<Uuid>,
    Json(request): Json<SuspendRequest>,
) -> Result<StatusCode, ApiError> {
    let note = request
        .note
        .as_deref()
        .map(str::trim)
        .filter(|note| !note.is_empty());
    if note.is_some_and(|note| note.chars().count() > MAX_NOTE_CHARS) {
        return Err(ApiError::BadRequest(Bilingual::new(
            format!("keep the note under {MAX_NOTE_CHARS} characters"),
            format!("gardez la note sous {MAX_NOTE_CHARS} caractères"),
        )));
    }
    let exists = sqlx::query_scalar!(
        r#"SELECT EXISTS (SELECT 1 FROM bots WHERE id = $1) AS "exists!""#,
        id
    )
    .fetch_one(&state.db)
    .await?;
    if !exists {
        return Err(ApiError::NotFound);
    }
    guards::suspend(&state.db, id, SuspensionReason::Admin, note).await?;
    let mut conn = state.db.acquire().await?;
    guards::audit(
        &mut conn,
        admin.id,
        "suspend",
        Some(id),
        &json!({ "note": note }),
    )
    .await?;
    drop(conn);
    state.runtime.stop_bot(id).await;
    tracing::warn!(admin = %admin.id, bot = %id, "bot suspended by an admin");
    Ok(StatusCode::NO_CONTENT)
}

/// Lift any suspension and start the bot again if it is enabled.
async fn resume(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    if !guards::resume(&state.db, id).await? {
        return Err(ApiError::Conflict(Bilingual::new(
            "this bot is not suspended",
            "ce bot n'est pas suspendu",
        )));
    }
    let mut conn = state.db.acquire().await?;
    guards::audit(&mut conn, admin.id, "resume", Some(id), &json!({})).await?;
    drop(conn);
    let enabled = sqlx::query_scalar!("SELECT enabled FROM bots WHERE id = $1", id)
        .fetch_one(&state.db)
        .await?;
    if enabled && let Err(error) = state.runtime.start_bot(id, true).await {
        tracing::warn!(bot = %id, %error, "resumed bot failed to start");
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
struct AuditQuery {
    action: Option<String>,
    q: Option<String>,
    limit: Option<i64>,
    offset: Option<i64>,
}

#[derive(Debug, Serialize)]
struct AuditPage {
    total: i64,
    items: Vec<AuditLogEntry>,
}

#[derive(Debug, Serialize)]
pub(crate) struct AuditLogEntry {
    pub(crate) id: i64,
    pub(crate) admin_id: Option<Uuid>,
    pub(crate) admin_username: Option<String>,
    pub(crate) action: String,
    pub(crate) target: Option<Uuid>,
    pub(crate) target_label: Option<String>,
    pub(crate) detail: serde_json::Value,
    #[serde(with = "time::serde::rfc3339")]
    pub(crate) created_at: OffsetDateTime,
}

async fn audit_log(
    State(state): State<AppState>,
    AdminUser(_admin): AdminUser,
    Query(query): Query<AuditQuery>,
) -> Result<Json<AuditPage>, ApiError> {
    let action = query
        .action
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty() && *value != "all")
        .map(str::to_owned);
    let search = query
        .q
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| format!("%{value}%"));
    let limit = query.limit.unwrap_or(50).clamp(1, 200);
    let offset = query.offset.unwrap_or(0).max(0);

    let total = sqlx::query_scalar!(
        r#"SELECT count(*) AS "count!"
           FROM admin_audit a
           LEFT JOIN users adm ON adm.id = a.admin_id
           LEFT JOIN users tu ON tu.id = a.target
           LEFT JOIN bots tb ON tb.id = a.target
           WHERE ($1::text IS NULL OR a.action = $1)
             AND (
               $2::text IS NULL
               OR a.action ILIKE $2
               OR COALESCE(adm.username, '') ILIKE $2
               OR COALESCE(tu.username, '') ILIKE $2
               OR COALESCE(tb.name, '') ILIKE $2
               OR COALESCE(a.target::text, '') ILIKE $2
               OR a.detail::text ILIKE $2
             )"#,
        action.as_deref(),
        search.as_deref(),
    )
    .fetch_one(&state.db)
    .await?;

    let items = sqlx::query_as!(
        AuditLogEntry,
        r#"SELECT a.id,
                  a.admin_id,
                  adm.username AS "admin_username?",
                  a.action,
                  a.target,
                  COALESCE(tu.username, tb.name) AS "target_label?",
                  a.detail,
                  a.created_at
           FROM admin_audit a
           LEFT JOIN users adm ON adm.id = a.admin_id
           LEFT JOIN users tu ON tu.id = a.target
           LEFT JOIN bots tb ON tb.id = a.target
           WHERE ($1::text IS NULL OR a.action = $1)
             AND (
               $2::text IS NULL
               OR a.action ILIKE $2
               OR COALESCE(adm.username, '') ILIKE $2
               OR COALESCE(tu.username, '') ILIKE $2
               OR COALESCE(tb.name, '') ILIKE $2
               OR COALESCE(a.target::text, '') ILIKE $2
               OR a.detail::text ILIKE $2
             )
           ORDER BY a.created_at DESC, a.id DESC
           LIMIT $3 OFFSET $4"#,
        action.as_deref(),
        search.as_deref(),
        limit,
        offset,
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(AuditPage { total, items }))
}

#[cfg(test)]
mod tests {
    use sqlx::PgPool;
    use uuid::Uuid;

    use super::{PlanBots, plan_bots};
    use disblock_core::plans::Plan;

    #[sqlx::test(migrations = "../../migrations")]
    async fn counts_bots_per_plan(db: PgPool) {
        let owner = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, 'owner')",
            owner,
            owner.to_string(),
        )
        .execute(&db)
        .await
        .expect("user");
        for (plan, enabled) in [(None, true), (None, false), (Some("ultra"), true)] {
            let bot = Uuid::new_v4();
            sqlx::query!(
                "INSERT INTO bots
                   (id, owner_id, application_id, name, enabled)
                 VALUES ($1, $2, $3, 'bot', $4)",
                bot,
                owner,
                bot.to_string(),
                enabled,
            )
            .execute(&db)
            .await
            .expect("bot");
            if let Some(plan) = plan {
                sqlx::query!(
                    "INSERT INTO bot_subscriptions
                       (bot_id, stripe_subscription_id, stripe_customer_id, status, plan,
                        source_event_created_at)
                     VALUES ($1, $2, 'cus_1', 'active', $3, now())",
                    bot,
                    format!("sub_{bot}"),
                    plan,
                )
                .execute(&db)
                .await
                .expect("subscription");
            }
        }
        let counts = plan_bots(&db).await.expect("counts");
        assert_eq!(
            counts,
            vec![
                PlanBots {
                    plan: Plan::Free,
                    bots: 2,
                    enabled: 1
                },
                PlanBots {
                    plan: Plan::Nano,
                    bots: 0,
                    enabled: 0
                },
                PlanBots {
                    plan: Plan::Starter,
                    bots: 0,
                    enabled: 0
                },
                PlanBots {
                    plan: Plan::Pro,
                    bots: 0,
                    enabled: 0
                },
                PlanBots {
                    plan: Plan::Ultra,
                    bots: 1,
                    enabled: 1
                },
                PlanBots {
                    plan: Plan::Max,
                    bots: 0,
                    enabled: 0
                },
            ]
        );
    }
}
