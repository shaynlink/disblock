//! Admin user directory, detailed user dossiers ("relevés"), governance
//! actions (admit, note, ban/unban, credit adjustments), and CSV/JSON exports.

use axum::extract::{Path, Query, State};
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::{Json, Router, routing};
use disblock_program::Bilingual;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{PgPool, Postgres, QueryBuilder};
use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;
use uuid::Uuid;

use super::{AdminUser, csv_cell};
use crate::AppState;
use disblock_core::credits;
use disblock_core::error::ApiError;
use disblock_core::events;
use disblock_core::guards;
use disblock_core::plans::Plan;
use disblock_core::suspension::{Suspension, SuspensionReason};

const MAX_NOTE_CHARS: usize = 2_000;
const MAX_BAN_REASON_CHARS: usize = 500;
const MAX_ADMIN_CREDIT_ADJUSTMENT_CENTS: i64 = 100_000;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/admin/users", routing::get(list_users))
        .route("/admin/users/export.csv", routing::get(export_users_csv))
        .route("/admin/users/{id}", routing::get(get_user_dossier))
        .route(
            "/admin/users/{id}/export",
            routing::get(export_user_dossier),
        )
        .route(
            "/admin/users/{id}/admit",
            routing::post(admit_specific_user),
        )
        .route("/admin/users/{id}/note", routing::put(update_note))
        .route("/admin/users/{id}/ban", routing::post(ban_user))
        .route("/admin/users/{id}/unban", routing::post(unban_user))
        .route("/admin/users/{id}/credits", routing::post(adjust_credits))
}

#[derive(Debug, Default, Deserialize)]
struct UsersQuery {
    q: Option<String>,
    status: Option<String>,
    plan: Option<String>,
    sort: Option<String>,
    dir: Option<String>,
    limit: Option<i64>,
    offset: Option<i64>,
}

#[derive(Debug, Serialize)]
struct AdminUsersPage {
    total: i64,
    items: Vec<AdminUserListItem>,
}

#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
struct AdminUserListItem {
    id: Uuid,
    discord_id: String,
    username: String,
    avatar: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    admitted_at: Option<OffsetDateTime>,
    #[serde(with = "time::serde::rfc3339::option")]
    banned_at: Option<OffsetDateTime>,
    ban_reason: Option<String>,
    bots_count: i64,
    paid_bots_count: i64,
    suspended_bots_count: i64,
    executions_30d: i64,
    credit_balance_cents: i64,
    signup_source: Option<String>,
    campaign_code: Option<String>,
    referred_count: i64,
    has_admin_token: bool,
    has_note: bool,
    highest_plan: String,
}

async fn query_users(
    db: &PgPool,
    query: &UsersQuery,
    limit: i64,
    offset: i64,
) -> Result<(i64, Vec<AdminUserListItem>), sqlx::Error> {
    let search = query
        .q
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| format!("%{value}%"));
    let status = query.status.as_deref().unwrap_or("all");
    let plan = query.plan.as_deref().unwrap_or("all");

    let mut count_qb: QueryBuilder<Postgres> = QueryBuilder::new(
        "SELECT count(*)
         FROM users u
         LEFT JOIN credit_wallets w ON w.user_id = u.id
         WHERE 1=1",
    );
    push_user_filters(&mut count_qb, search.as_deref(), status, plan);
    let total: i64 = count_qb.build_query_scalar().fetch_one(db).await?;

    let mut qb: QueryBuilder<Postgres> = QueryBuilder::new(
        "SELECT u.id,
                u.discord_id,
                u.username,
                u.avatar,
                u.created_at,
                u.admitted_at,
                u.banned_at,
                u.ban_reason,
                COALESCE(bs.bots_count, 0)::int8 AS bots_count,
                COALESCE(bs.paid_bots_count, 0)::int8 AS paid_bots_count,
                COALESCE(bs.suspended_bots_count, 0)::int8 AS suspended_bots_count,
                COALESCE(ex.runs_30d, 0)::int8 AS executions_30d,
                COALESCE(w.balance_cents, 0)::int8 AS credit_balance_cents,
                u.signup_source,
                u.campaign_code,
                COALESCE(rf.referred_count, 0)::int8 AS referred_count,
                EXISTS (SELECT 1 FROM admin_tokens t WHERE t.user_id = u.id AND t.revoked_at IS NULL) AS has_admin_token,
                (u.admin_note IS NOT NULL AND length(trim(u.admin_note)) > 0) AS has_note,
                COALESCE(bs.highest_plan, 'free') AS highest_plan
         FROM users u
         LEFT JOIN credit_wallets w ON w.user_id = u.id
         LEFT JOIN LATERAL (
             SELECT count(*) AS bots_count,
                    count(*) FILTER (WHERE s.status IN ('active', 'trialing')) AS paid_bots_count,
                    count(*) FILTER (WHERE b.suspended_at IS NOT NULL) AS suspended_bots_count,
                    CASE
                      WHEN bool_or(p.plan = 'max') THEN 'max'
                      WHEN bool_or(p.plan = 'ultra') THEN 'ultra'
                      WHEN bool_or(p.plan = 'pro') THEN 'pro'
                      WHEN bool_or(p.plan = 'starter') THEN 'starter'
                      WHEN bool_or(p.plan = 'nano') THEN 'nano'
                      ELSE 'free'
                    END AS highest_plan
             FROM bots b
             LEFT JOIN bot_subscriptions s ON s.bot_id = b.id
             LEFT JOIN bot_plans p ON p.bot_id = b.id
             WHERE b.owner_id = u.id
         ) bs ON true
         LEFT JOIN LATERAL (
             SELECT count(*) AS runs_30d
             FROM executions e
             JOIN bots b ON b.id = e.bot_id
             WHERE b.owner_id = u.id AND e.created_at > now() - interval '30 days'
         ) ex ON true
         LEFT JOIN LATERAL (
             SELECT count(*) AS referred_count
             FROM referral_rewards rr
             WHERE rr.referrer_id = u.id
         ) rf ON true
         WHERE 1=1",
    );
    push_user_filters(&mut qb, search.as_deref(), status, plan);

    let sort_col = match query.sort.as_deref() {
        Some("username") => "lower(u.username)",
        Some("bots") => "COALESCE(bs.bots_count, 0)",
        Some("executions") => "COALESCE(ex.runs_30d, 0)",
        Some("credits") => "COALESCE(w.balance_cents, 0)",
        _ => "u.created_at",
    };
    let dir = match query.dir.as_deref() {
        Some("asc") => "ASC",
        _ => "DESC",
    };
    qb.push(" ORDER BY ");
    qb.push(sort_col);
    qb.push(" ");
    qb.push(dir);
    qb.push(", u.id DESC LIMIT ");
    qb.push_bind(limit);
    qb.push(" OFFSET ");
    qb.push_bind(offset);

    let items = qb
        .build_query_as::<AdminUserListItem>()
        .fetch_all(db)
        .await?;
    Ok((total, items))
}

fn push_user_filters(
    qb: &mut QueryBuilder<Postgres>,
    search: Option<&str>,
    status: &str,
    plan: &str,
) {
    if let Some(pattern) = search {
        qb.push(" AND (u.username ILIKE ");
        qb.push_bind(pattern.to_owned());
        qb.push(" OR u.discord_id ILIKE ");
        qb.push_bind(pattern.to_owned());
        qb.push(" OR u.id::text ILIKE ");
        qb.push_bind(pattern.to_owned());
        qb.push(" OR u.referral_code ILIKE ");
        qb.push_bind(pattern.to_owned());
        qb.push(" OR EXISTS (SELECT 1 FROM bots sb WHERE sb.owner_id = u.id AND (sb.name ILIKE ");
        qb.push_bind(pattern.to_owned());
        qb.push(" OR sb.application_id ILIKE ");
        qb.push_bind(pattern.to_owned());
        qb.push(")))");
    }

    match status {
        "waitlisted" => {
            qb.push(" AND u.admitted_at IS NULL AND u.banned_at IS NULL");
        }
        "banned" => {
            qb.push(" AND u.banned_at IS NOT NULL");
        }
        "active" => {
            qb.push(" AND u.admitted_at IS NOT NULL AND u.banned_at IS NULL");
        }
        "paid" => {
            qb.push(
                " AND EXISTS (SELECT 1 FROM bots pb JOIN bot_subscriptions ps ON ps.bot_id = pb.id WHERE pb.owner_id = u.id AND ps.status IN ('active', 'trialing'))",
            );
        }
        "has_suspended_bot" => {
            qb.push(
                " AND EXISTS (SELECT 1 FROM bots sb2 WHERE sb2.owner_id = u.id AND sb2.suspended_at IS NOT NULL)",
            );
        }
        _ => {}
    }

    match plan {
        "nano" | "starter" | "pro" | "ultra" | "max" => {
            qb.push(
                " AND EXISTS (SELECT 1 FROM bots pb2 JOIN bot_plans ps2 ON ps2.bot_id = pb2.id WHERE pb2.owner_id = u.id AND ps2.plan = ",
            );
            qb.push_bind(plan.to_owned());
            qb.push(")");
        }
        "free" => {
            qb.push(
                " AND NOT EXISTS (SELECT 1 FROM bots pb2 JOIN bot_plans ps2 ON ps2.bot_id = pb2.id WHERE pb2.owner_id = u.id)",
            );
        }
        _ => {}
    }
}

async fn list_users(
    State(state): State<AppState>,
    AdminUser(_admin): AdminUser,
    Query(query): Query<UsersQuery>,
) -> Result<Json<AdminUsersPage>, ApiError> {
    let limit = query.limit.unwrap_or(50).clamp(1, 200);
    let offset = query.offset.unwrap_or(0).max(0);
    let (total, items) = query_users(&state.db, &query, limit, offset).await?;
    Ok(Json(AdminUsersPage { total, items }))
}

async fn export_users_csv(
    State(state): State<AppState>,
    AdminUser(_admin): AdminUser,
    Query(query): Query<UsersQuery>,
) -> Result<Response, ApiError> {
    let (_, items) = query_users(&state.db, &query, 5_000, 0).await?;
    let mut csv = String::from(
        "id,discord_id,username,status,highest_plan,bots_count,paid_bots_count,suspended_bots_count,executions_30d,credit_balance_cents,signup_source,campaign_code,referred_count,created_at,admitted_at,banned_at\n",
    );
    for row in items {
        let account_status = if row.banned_at.is_some() {
            "banned"
        } else if row.admitted_at.is_none() {
            "waitlisted"
        } else {
            "active"
        };
        let created = row.created_at.format(&Rfc3339).unwrap_or_default();
        let admitted = row
            .admitted_at
            .and_then(|ts| ts.format(&Rfc3339).ok())
            .unwrap_or_default();
        let banned = row
            .banned_at
            .and_then(|ts| ts.format(&Rfc3339).ok())
            .unwrap_or_default();
        csv.push_str(&format!(
            "{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}\n",
            csv_cell(&row.id.to_string()),
            csv_cell(&row.discord_id),
            csv_cell(&row.username),
            csv_cell(account_status),
            csv_cell(&row.highest_plan),
            row.bots_count,
            row.paid_bots_count,
            row.suspended_bots_count,
            row.executions_30d,
            row.credit_balance_cents,
            csv_cell(row.signup_source.as_deref().unwrap_or("")),
            csv_cell(row.campaign_code.as_deref().unwrap_or("")),
            row.referred_count,
            csv_cell(&created),
            csv_cell(&admitted),
            csv_cell(&banned),
        ));
    }

    let mut response = csv.into_response();
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/csv; charset=utf-8"),
    );
    response.headers_mut().insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_static("attachment; filename=disblock-users.csv"),
    );
    Ok(response)
}

#[derive(Debug, Serialize)]
struct UserDossier {
    id: Uuid,
    discord_id: String,
    username: String,
    avatar: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    admitted_at: Option<OffsetDateTime>,
    waitlist_position: Option<i64>,
    #[serde(with = "time::serde::rfc3339::option")]
    banned_at: Option<OffsetDateTime>,
    ban_reason: Option<String>,
    banned_by_username: Option<String>,
    admin_note: Option<String>,
    attribution: UserAttribution,
    sessions: UserSessionSummary,
    admin_tokens: Vec<UserAdminTokenMeta>,
    billing: UserBillingSummary,
    bots: Vec<UserBotDetail>,
    recent_executions: Vec<UserExecutionEntry>,
    referrals_made: Vec<UserReferralMade>,
    audit_history: Vec<UserAuditEntry>,
}

#[derive(Debug, Serialize)]
struct UserAttribution {
    signup_source: Option<String>,
    signup_medium: Option<String>,
    signup_campaign: Option<String>,
    signup_term: Option<String>,
    signup_content: Option<String>,
    signup_referrer: Option<String>,
    landing_path: Option<String>,
    campaign_code: Option<String>,
    referral_code: String,
    referred_by_id: Option<Uuid>,
    referred_by_username: Option<String>,
}

#[derive(Debug, Serialize)]
struct UserSessionSummary {
    active_count: i64,
    #[serde(with = "time::serde::rfc3339::option")]
    latest_expires_at: Option<OffsetDateTime>,
}

#[derive(Debug, Serialize)]
struct UserAdminTokenMeta {
    id: Uuid,
    label: String,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    last_used_at: Option<OffsetDateTime>,
    #[serde(with = "time::serde::rfc3339::option")]
    revoked_at: Option<OffsetDateTime>,
}

#[derive(Debug, Serialize)]
struct UserBillingSummary {
    stripe_customer_id: Option<String>,
    balance_cents: i64,
    total_top_ups_cents: i64,
    total_spent_executions_cents: i64,
    total_admin_adjustments_cents: i64,
    total_referral_bonus_cents: i64,
    ledger: Vec<UserLedgerEntry>,
}

#[derive(Debug, Serialize)]
struct UserLedgerEntry {
    id: i64,
    delta_cents: i64,
    reason: String,
    bot_name: Option<String>,
    executions: Option<i32>,
    note: Option<String>,
    admin_username: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

#[derive(Debug, Serialize)]
struct PlanOverride {
    note: String,
    admin_username: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

#[derive(Debug, Serialize)]
struct UserBotDetail {
    id: Uuid,
    application_id: String,
    name: String,
    enabled: bool,
    status: String,
    status_detail: Option<String>,
    status_detail_fr: Option<String>,
    plan: Plan,
    /// The plan an admin set, which replaces the one of the subscription.
    plan_override: Option<PlanOverride>,
    /// The plan the subscription pays for, whether or not it applies.
    paid_plan: Plan,
    subscription_status: Option<String>,
    cancel_at_period_end: bool,
    #[serde(with = "time::serde::rfc3339::option")]
    current_period_end: Option<OffsetDateTime>,
    approximate_guild_count: Option<i32>,
    executions_this_month: i32,
    extra_executions: i32,
    monthly_executions: i32,
    runs_last_hour: i64,
    runs_last_30d: i64,
    errors_last_30d: i64,
    #[serde(with = "time::serde::rfc3339::option")]
    interactions_verified_at: Option<OffsetDateTime>,
    source_template: Option<String>,
    suspension: Option<Suspension>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

#[derive(Debug, Serialize)]
struct UserExecutionEntry {
    bot_name: String,
    trigger: String,
    success: bool,
    error: Option<String>,
    error_fr: Option<String>,
    duration_ms: i32,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

#[derive(Debug, Serialize)]
struct UserReferralMade {
    referred_id: Uuid,
    referred_username: String,
    status: String,
    reward_cents: i64,
    rejection_reason: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    rewarded_at: Option<OffsetDateTime>,
}

#[derive(Debug, Serialize)]
struct UserAuditEntry {
    id: i64,
    admin_username: Option<String>,
    action: String,
    target: Option<Uuid>,
    detail: serde_json::Value,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

async fn load_user_dossier(db: &PgPool, user_id: Uuid) -> Result<Option<UserDossier>, sqlx::Error> {
    let Some(user) = sqlx::query!(
        r#"SELECT u.id, u.discord_id, u.username, u.avatar, u.created_at, u.updated_at,
                  u.admitted_at, u.banned_at, u.ban_reason, bu.username AS "banned_by_username?",
                  u.admin_note, u.signup_source, u.signup_medium, u.signup_campaign,
                  u.signup_term, u.signup_content, u.signup_referrer, u.landing_path,
                  u.campaign_code, u.referral_code, u.referred_by,
                  ru.username AS "referred_by_username?"
           FROM users u
           LEFT JOIN users bu ON bu.id = u.banned_by
           LEFT JOIN users ru ON ru.id = u.referred_by
           WHERE u.id = $1"#,
        user_id,
    )
    .fetch_optional(db)
    .await?
    else {
        return Ok(None);
    };

    let waitlist_position = guards::waitlist_position(db, user_id).await?;
    let session_stats = sqlx::query!(
        r#"SELECT count(*) FILTER (WHERE expires_at > now()) AS "active_count!",
                  max(expires_at) FILTER (WHERE expires_at > now()) AS latest_expires_at
           FROM sessions
           WHERE user_id = $1"#,
        user_id,
    )
    .fetch_one(db)
    .await?;

    let admin_tokens = sqlx::query_as!(
        UserAdminTokenMeta,
        "SELECT id, label, created_at, last_used_at, revoked_at
         FROM admin_tokens
         WHERE user_id = $1
         ORDER BY created_at DESC",
        user_id,
    )
    .fetch_all(db)
    .await?;

    let stripe_customer_id = sqlx::query_scalar!(
        "SELECT stripe_customer_id FROM stripe_customers WHERE user_id = $1",
        user_id,
    )
    .fetch_optional(db)
    .await?;

    let wallet_totals = sqlx::query!(
        r#"SELECT
             COALESCE((SELECT balance_cents FROM credit_wallets WHERE user_id = $1), 0)::int8 AS "balance!",
             COALESCE(sum(delta_cents) FILTER (WHERE reason = 'top_up'), 0)::int8 AS "top_ups!",
             COALESCE(sum(-delta_cents) FILTER (WHERE reason = 'executions'), 0)::int8 AS "spent_exec!",
             COALESCE(sum(delta_cents) FILTER (WHERE reason = 'admin_adjustment'), 0)::int8 AS "admin_adj!",
             COALESCE(sum(delta_cents) FILTER (WHERE reason IN ('referral_reward', 'promo')), 0)::int8 AS "bonuses!"
           FROM credit_ledger
           WHERE user_id = $1"#,
        user_id,
    )
    .fetch_one(db)
    .await?;

    let ledger = sqlx::query_as!(
        UserLedgerEntry,
        r#"SELECT l.id, l.delta_cents, l.reason, b.name AS "bot_name?", l.executions,
                  l.note, adm.username AS "admin_username?", l.created_at
           FROM credit_ledger l
           LEFT JOIN bots b ON b.id = l.bot_id
           LEFT JOIN users adm ON adm.id = l.admin_id
           WHERE l.user_id = $1
           ORDER BY l.created_at DESC, l.id DESC
           LIMIT 100"#,
        user_id,
    )
    .fetch_all(db)
    .await?;

    let bot_rows = sqlx::query!(
        r#"SELECT b.id, b.application_id, b.name, b.enabled, pe.status, pe.status_detail,
                  pe.status_detail_fr,
                  b.approximate_guild_count, b.interactions_verified_at, b.source_template,
                  b.suspended_at, b.suspension_reason, b.suspension_note, b.created_at,
                  p.plan AS "plan?", s.plan AS "sub_plan?", s.status AS "sub_status?",
                  o.note AS "override_note?", o.created_at AS "override_created_at?",
                  oa.username AS "override_admin?",
                  COALESCE(s.cancel_at_period_end, false) AS "cancel_at_period_end!",
                  s.current_period_end,
                  COALESCE(u.executions, 0) AS "executions_this_month!",
                  COALESCE(u.extra_executions, 0) AS "extra_executions!",
                  COALESCE((SELECT count(*) FROM executions e WHERE e.bot_id = b.id AND e.created_at > now() - interval '1 hour'), 0) AS "runs_1h!",
                  COALESCE((SELECT count(*) FROM executions e WHERE e.bot_id = b.id AND e.created_at > now() - interval '30 days'), 0) AS "runs_30d!",
                  COALESCE((SELECT count(*) FROM executions e WHERE e.bot_id = b.id AND e.created_at > now() - interval '30 days' AND NOT e.success), 0) AS "errors_30d!"
           FROM bots b
           JOIN bot_environments pe ON pe.bot_id = b.id AND pe.slug = 'production'
           LEFT JOIN bot_plans p ON p.bot_id = b.id
           LEFT JOIN bot_subscriptions s ON s.bot_id = b.id
           LEFT JOIN bot_plan_overrides o ON o.bot_id = b.id
           LEFT JOIN users oa ON oa.id = o.admin_id
           LEFT JOIN bot_execution_usage u
             ON u.bot_id = b.id
            AND u.period_start = date_trunc('month', now() AT TIME ZONE 'UTC')::date
           WHERE b.owner_id = $1
           ORDER BY b.created_at DESC"#,
        user_id,
    )
    .fetch_all(db)
    .await?;

    let bots = bot_rows
        .into_iter()
        .map(|row| {
            let plan = row
                .plan
                .as_deref()
                .and_then(Plan::from_subscription)
                .unwrap_or(Plan::Free);
            let paid_plan = row
                .sub_plan
                .as_deref()
                .filter(|_| matches!(row.sub_status.as_deref(), Some("active" | "trialing")))
                .and_then(Plan::from_subscription)
                .unwrap_or(Plan::Free);
            UserBotDetail {
                id: row.id,
                application_id: row.application_id,
                name: row.name,
                enabled: row.enabled,
                status: row.status,
                status_detail: row.status_detail,
                status_detail_fr: row.status_detail_fr,
                plan,
                plan_override: row.override_note.zip(row.override_created_at).map(
                    |(note, created_at)| PlanOverride {
                        note,
                        admin_username: row.override_admin,
                        created_at,
                    },
                ),
                paid_plan,
                subscription_status: row.sub_status,
                cancel_at_period_end: row.cancel_at_period_end,
                current_period_end: row.current_period_end,
                approximate_guild_count: row.approximate_guild_count,
                executions_this_month: row.executions_this_month,
                extra_executions: row.extra_executions,
                monthly_executions: plan.limits().monthly_executions,
                runs_last_hour: row.runs_1h,
                runs_last_30d: row.runs_30d,
                errors_last_30d: row.errors_30d,
                interactions_verified_at: row.interactions_verified_at,
                source_template: row.source_template,
                suspension: Suspension::from_columns(
                    row.suspended_at,
                    row.suspension_reason.as_deref(),
                    row.suspension_note,
                ),
                created_at: row.created_at,
            }
        })
        .collect();

    let recent_executions = sqlx::query_as!(
        UserExecutionEntry,
        "SELECT b.name AS bot_name, e.trigger, e.success, e.error, e.error_fr, e.duration_ms, e.created_at
         FROM executions e
         JOIN bots b ON b.id = e.bot_id
         WHERE b.owner_id = $1
         ORDER BY e.created_at DESC
         LIMIT 30",
        user_id,
    )
    .fetch_all(db)
    .await?;

    let referrals_made = sqlx::query_as!(
        UserReferralMade,
        "SELECT rr.referred_id, ru.username AS referred_username, rr.status,
                rr.reward_cents, rr.rejection_reason, rr.created_at, rr.rewarded_at
         FROM referral_rewards rr
         JOIN users ru ON ru.id = rr.referred_id
         WHERE rr.referrer_id = $1
         ORDER BY rr.created_at DESC
         LIMIT 50",
        user_id,
    )
    .fetch_all(db)
    .await?;

    let audit_history = sqlx::query_as!(
        UserAuditEntry,
        r#"SELECT a.id, adm.username AS "admin_username?", a.action, a.target, a.detail, a.created_at
           FROM admin_audit a
           LEFT JOIN users adm ON adm.id = a.admin_id
           WHERE a.target = $1
              OR a.target IN (SELECT id FROM bots WHERE owner_id = $1)
           ORDER BY a.created_at DESC, a.id DESC
           LIMIT 30"#,
        user_id,
    )
    .fetch_all(db)
    .await?;

    Ok(Some(UserDossier {
        id: user.id,
        discord_id: user.discord_id,
        username: user.username,
        avatar: user.avatar,
        created_at: user.created_at,
        updated_at: user.updated_at,
        admitted_at: user.admitted_at,
        waitlist_position,
        banned_at: user.banned_at,
        ban_reason: user.ban_reason,
        banned_by_username: user.banned_by_username,
        admin_note: user.admin_note,
        attribution: UserAttribution {
            signup_source: user.signup_source,
            signup_medium: user.signup_medium,
            signup_campaign: user.signup_campaign,
            signup_term: user.signup_term,
            signup_content: user.signup_content,
            signup_referrer: user.signup_referrer,
            landing_path: user.landing_path,
            campaign_code: user.campaign_code,
            referral_code: user.referral_code,
            referred_by_id: user.referred_by,
            referred_by_username: user.referred_by_username,
        },
        sessions: UserSessionSummary {
            active_count: session_stats.active_count,
            latest_expires_at: session_stats.latest_expires_at,
        },
        admin_tokens,
        billing: UserBillingSummary {
            stripe_customer_id,
            balance_cents: wallet_totals.balance,
            total_top_ups_cents: wallet_totals.top_ups,
            total_spent_executions_cents: wallet_totals.spent_exec,
            total_admin_adjustments_cents: wallet_totals.admin_adj,
            total_referral_bonus_cents: wallet_totals.bonuses,
            ledger,
        },
        bots,
        recent_executions,
        referrals_made,
        audit_history,
    }))
}

async fn get_user_dossier(
    State(state): State<AppState>,
    AdminUser(_admin): AdminUser,
    Path(id): Path<Uuid>,
) -> Result<Json<UserDossier>, ApiError> {
    load_user_dossier(&state.db, id)
        .await?
        .map(Json)
        .ok_or(ApiError::NotFound)
}

#[derive(Debug, Deserialize)]
struct ExportFormatQuery {
    format: Option<String>,
}

async fn export_user_dossier(
    State(state): State<AppState>,
    AdminUser(_admin): AdminUser,
    Path(id): Path<Uuid>,
    Query(query): Query<ExportFormatQuery>,
) -> Result<Response, ApiError> {
    let dossier = load_user_dossier(&state.db, id)
        .await?
        .ok_or(ApiError::NotFound)?;

    if query.format.as_deref() == Some("csv") {
        let mut out = String::from("section,item,field,value,extra\n");
        out.push_str(&format!(
            "account,{},username,{},{}\n",
            csv_cell(&dossier.discord_id),
            csv_cell(&dossier.username),
            csv_cell(&dossier.id.to_string()),
        ));
        out.push_str(&format!(
            "billing,wallet,balance_cents,{},\n",
            dossier.billing.balance_cents
        ));
        for bot in &dossier.bots {
            out.push_str(&format!(
                "bot,{},{},{},runs_30d={}\n",
                csv_cell(&bot.application_id),
                csv_cell(&bot.name),
                csv_cell(bot.plan.name()),
                bot.runs_last_30d,
            ));
        }
        for row in &dossier.billing.ledger {
            out.push_str(&format!(
                "ledger,{},{},{},{}\n",
                row.id,
                csv_cell(&row.reason),
                row.delta_cents,
                csv_cell(row.note.as_deref().unwrap_or("")),
            ));
        }
        let mut response = out.into_response();
        response.headers_mut().insert(
            header::CONTENT_TYPE,
            HeaderValue::from_static("text/csv; charset=utf-8"),
        );
        if let Ok(disposition) = HeaderValue::from_str(&format!(
            "attachment; filename=disblock-user-{}.csv",
            dossier.discord_id
        )) {
            response
                .headers_mut()
                .insert(header::CONTENT_DISPOSITION, disposition);
        }
        return Ok(response);
    }

    let mut response = Json(dossier).into_response();
    if let Ok(disposition) =
        HeaderValue::from_str(&format!("attachment; filename=disblock-user-{id}.json"))
    {
        response
            .headers_mut()
            .insert(header::CONTENT_DISPOSITION, disposition);
    }
    Ok(response)
}

async fn admit_specific_user(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let exists = sqlx::query_scalar!(
        r#"SELECT EXISTS(SELECT 1 FROM users WHERE id = $1) AS "exists!""#,
        id
    )
    .fetch_one(&state.db)
    .await?;
    if !exists {
        return Err(ApiError::NotFound);
    }
    if !guards::admit_user(&state.db, id).await? {
        return Err(ApiError::Conflict(Bilingual::new(
            "this user is already admitted",
            "cet utilisateur est déjà admis",
        )));
    }
    let mut conn = state.db.acquire().await?;
    guards::audit(&mut conn, admin.id, "admit_user", Some(id), &json!({})).await?;
    drop(conn);
    state.runtime.start_bots_of(id).await;
    state
        .posthog
        .capture("account_admitted", id, json!({ "by_admin": admin.id }));
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
struct NoteRequest {
    note: String,
}

async fn update_note(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<Uuid>,
    Json(body): Json<NoteRequest>,
) -> Result<StatusCode, ApiError> {
    let trimmed = body.note.trim();
    if trimmed.chars().count() > MAX_NOTE_CHARS {
        return Err(ApiError::BadRequest(Bilingual::new(
            format!("keep the admin note under {MAX_NOTE_CHARS} characters"),
            format!("gardez la note admin sous {MAX_NOTE_CHARS} caractères"),
        )));
    }
    let note_opt = (!trimmed.is_empty()).then_some(trimmed);
    let updated = sqlx::query!(
        "UPDATE users SET admin_note = $2, updated_at = now() WHERE id = $1",
        id,
        note_opt,
    )
    .execute(&state.db)
    .await?
    .rows_affected();
    if updated == 0 {
        return Err(ApiError::NotFound);
    }
    let mut conn = state.db.acquire().await?;
    guards::audit(
        &mut conn,
        admin.id,
        "note_user",
        Some(id),
        &json!({ "length": trimmed.chars().count() }),
    )
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
struct BanRequest {
    reason: String,
}

async fn ban_user(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<Uuid>,
    Json(body): Json<BanRequest>,
) -> Result<StatusCode, ApiError> {
    if id == admin.id {
        return Err(ApiError::BadRequest(Bilingual::new(
            "cannot ban your own admin account",
            "vous ne pouvez pas bannir votre propre compte admin",
        )));
    }
    let reason = body.reason.trim();
    if reason.is_empty() || reason.chars().count() > MAX_BAN_REASON_CHARS {
        return Err(ApiError::BadRequest(Bilingual::new(
            format!("provide a ban reason between 1 and {MAX_BAN_REASON_CHARS} characters"),
            format!("donnez une raison de bannissement de 1 à {MAX_BAN_REASON_CHARS} caractères"),
        )));
    }

    let mut tx = state.db.begin().await?;
    let updated = sqlx::query!(
        "UPDATE users
         SET banned_at = now(), ban_reason = $2, banned_by = $3, updated_at = now()
         WHERE id = $1 AND banned_at IS NULL",
        id,
        reason,
        admin.id,
    )
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if updated == 0 {
        let exists = sqlx::query_scalar!(
            r#"SELECT EXISTS(SELECT 1 FROM users WHERE id = $1) AS "exists!""#,
            id
        )
        .fetch_one(&mut *tx)
        .await?;
        return Err(if exists {
            ApiError::Conflict(Bilingual::new(
                "this user is already banned",
                "cet utilisateur est déjà banni",
            ))
        } else {
            ApiError::NotFound
        });
    }

    sqlx::query!("DELETE FROM sessions WHERE user_id = $1", id)
        .execute(&mut *tx)
        .await?;

    let bots = sqlx::query!(
        r#"WITH previous AS (
             SELECT id, suspended_at FROM bots WHERE owner_id = $1 FOR UPDATE
           )
           UPDATE bots b
           SET suspended_at = now(), suspension_reason = 'admin', suspension_note = $2, updated_at = now()
           FROM previous
           WHERE b.id = previous.id
           RETURNING b.id, previous.suspended_at IS NULL AS "was_running!""#,
        id,
        reason,
    )
    .fetch_all(&mut *tx)
    .await?;
    for bot in bots.iter().filter(|bot| bot.was_running) {
        events::bot_suspended(&mut tx, bot.id, SuspensionReason::Admin, Some(reason)).await?;
    }

    guards::audit(
        &mut tx,
        admin.id,
        "ban_user",
        Some(id),
        &json!({ "reason": reason, "suspended_bots": bots.len() }),
    )
    .await?;
    tx.commit().await?;

    for bot in bots {
        state.runtime.stop_bot(bot.id).await;
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn unban_user(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let mut tx = state.db.begin().await?;
    let updated = sqlx::query!(
        "UPDATE users
         SET banned_at = NULL, ban_reason = NULL, banned_by = NULL, updated_at = now()
         WHERE id = $1 AND banned_at IS NOT NULL",
        id,
    )
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if updated == 0 {
        let exists = sqlx::query_scalar!(
            r#"SELECT EXISTS(SELECT 1 FROM users WHERE id = $1) AS "exists!""#,
            id
        )
        .fetch_one(&mut *tx)
        .await?;
        return Err(if exists {
            ApiError::Conflict(Bilingual::new(
                "this user is not banned",
                "cet utilisateur n'est pas banni",
            ))
        } else {
            ApiError::NotFound
        });
    }
    guards::audit(&mut tx, admin.id, "unban_user", Some(id), &json!({})).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
struct CreditAdjustmentRequest {
    delta_cents: i64,
    note: String,
}

#[derive(Debug, Serialize)]
struct CreditAdjustmentResponse {
    balance_cents: i64,
}

async fn adjust_credits(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<Uuid>,
    Json(body): Json<CreditAdjustmentRequest>,
) -> Result<Json<CreditAdjustmentResponse>, ApiError> {
    if body.delta_cents == 0 || body.delta_cents.abs() > MAX_ADMIN_CREDIT_ADJUSTMENT_CENTS {
        return Err(ApiError::BadRequest(Bilingual::new(
            format!(
                "adjustment must be non-zero and within ±{MAX_ADMIN_CREDIT_ADJUSTMENT_CENTS} cents"
            ),
            format!(
                "l'ajustement doit être différent de zéro et rester entre ±{MAX_ADMIN_CREDIT_ADJUSTMENT_CENTS} centimes"
            ),
        )));
    }
    let note = body.note.trim();
    if note.is_empty() || note.chars().count() > 240 {
        return Err(ApiError::BadRequest(Bilingual::new(
            "provide an audit note between 1 and 240 characters",
            "donnez une note d'audit de 1 à 240 caractères",
        )));
    }

    let exists = sqlx::query_scalar!(
        r#"SELECT EXISTS(SELECT 1 FROM users WHERE id = $1) AS "exists!""#,
        id
    )
    .fetch_one(&state.db)
    .await?;
    if !exists {
        return Err(ApiError::NotFound);
    }

    let mut conn = state.db.acquire().await?;
    let balance_cents = credits::apply_ledger_delta(
        &mut conn,
        id,
        body.delta_cents,
        "admin_adjustment",
        Some(note),
        Some(admin.id),
        None,
    )
    .await
    .map_err(|err| match err {
        sqlx::Error::RowNotFound => ApiError::Conflict(Bilingual::new(
            "user wallet balance cannot drop below zero",
            "le solde de crédits de l'utilisateur ne peut pas passer sous zéro",
        )),
        other => ApiError::Database(other),
    })?;

    guards::audit(
        &mut conn,
        admin.id,
        "credit_adjustment",
        Some(id),
        &json!({ "delta_cents": body.delta_cents, "note": note, "balance_cents": balance_cents }),
    )
    .await?;

    Ok(Json(CreditAdjustmentResponse { balance_cents }))
}

#[cfg(test)]
mod tests {
    use sqlx::PgPool;
    use uuid::Uuid;

    use super::{UsersQuery, load_user_dossier, query_users};
    use disblock_core::credits;
    use disblock_core::guards;

    #[sqlx::test(migrations = "../../migrations")]
    async fn filters_users_and_builds_complete_dossier(db: PgPool) {
        let user_a = Uuid::new_v4();
        let user_b = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username, signup_source, admitted_at)
             VALUES ($1, '111111', 'Alice', 'youtube', now()),
                    ($2, '222222', 'BobWaiting', 'direct', NULL)",
            user_a,
            user_b,
        )
        .execute(&db)
        .await
        .expect("users");

        let mut conn = db.acquire().await.expect("conn");
        credits::apply_ledger_delta(
            &mut conn,
            user_a,
            1_200,
            "promo",
            Some("Welcome"),
            None,
            None,
        )
        .await
        .expect("promo");
        drop(conn);

        let (total_wait, wait_items) = query_users(
            &db,
            &UsersQuery {
                status: Some("waitlisted".to_owned()),
                ..Default::default()
            },
            50,
            0,
        )
        .await
        .expect("waitlist query");
        assert_eq!(total_wait, 1);
        assert_eq!(wait_items[0].username, "BobWaiting");

        assert!(guards::admit_user(&db, user_b).await.expect("admit"));
        assert!(!guards::admit_user(&db, user_b).await.expect("admit twice"));

        let dossier = load_user_dossier(&db, user_a)
            .await
            .expect("dossier")
            .expect("exists");
        assert_eq!(dossier.billing.balance_cents, 1_200);
        assert_eq!(
            dossier.attribution.signup_source.as_deref(),
            Some("youtube")
        );
    }
}
