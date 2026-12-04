//! The admin API: read and change the cost guards, and let accounts in from
//! the waiting list. Admins are granted with SQL only (`docs/operations.md`).

use axum::extract::{FromRequestParts, Path, State};
use axum::http::StatusCode;
use axum::http::request::Parts;
use axum::{Json, Router, routing};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use crate::auth::CurrentUser;
use crate::error::ApiError;
use crate::guards::{self, Admission, Settings, Suspension, SuspensionReason};
use crate::plans::Plan;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/admin/overview", routing::get(overview))
        .route("/admin/settings", routing::put(update_settings))
        .route("/admin/waitlist/admit", routing::post(admit))
        .route("/admin/bots/{id}/suspend", routing::post(suspend))
        .route("/admin/bots/{id}/resume", routing::post(resume))
}

/// A signed-in user with `users.is_admin`.
pub struct AdminUser(pub CurrentUser);

impl FromRequestParts<AppState> for AdminUser {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let user = CurrentUser::from_request_parts(parts, state).await?;
        require_admin(user).map(Self)
    }
}

fn require_admin(user: CurrentUser) -> Result<CurrentUser, ApiError> {
    if user.is_admin {
        Ok(user)
    } else {
        Err(ApiError::Forbidden)
    }
}

#[derive(Debug, Serialize)]
struct Overview {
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
}

/// How many bots each admin list shows.
const ADMIN_LIST_LENGTH: i64 = 20;

#[derive(Debug, Serialize)]
struct AdminBot {
    id: Uuid,
    name: String,
    owner: String,
    plan: Plan,
    runs_last_hour: i64,
    suspension: Option<Suspension>,
}

struct AdminBotRow {
    id: Uuid,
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
        r#"SELECT b.id, b.name, u.username AS owner, s.plan AS "plan?",
                  (SELECT count(*) FROM executions e
                   WHERE e.bot_id = b.id AND e.created_at > now() - interval '1 hour'
                  ) AS "runs_last_hour!",
                  b.suspended_at, b.suspension_reason, b.suspension_note
           FROM bots b
           JOIN users u ON u.id = b.owner_id
           LEFT JOIN bot_subscriptions s
             ON s.bot_id = b.id AND s.status IN ('active', 'trialing')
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
        r#"SELECT b.id, b.name, u.username AS owner, s.plan AS "plan?",
                  runs.count AS "runs_last_hour!",
                  b.suspended_at, b.suspension_reason, b.suspension_note
           FROM (
             SELECT bot_id, count(*) AS count FROM executions
             WHERE created_at > now() - interval '1 hour'
             GROUP BY bot_id ORDER BY count DESC LIMIT $1
           ) runs
           JOIN bots b ON b.id = runs.bot_id
           JOIN users u ON u.id = b.owner_id
           LEFT JOIN bot_subscriptions s
             ON s.bot_id = b.id AND s.status IN ('active', 'trialing')
           ORDER BY runs.count DESC"#,
        ADMIN_LIST_LENGTH,
    )
    .fetch_all(db)
    .await?;
    Ok(rows.into_iter().map(AdminBot::from).collect())
}

#[derive(Debug, Serialize, PartialEq, Eq)]
struct PlanBots {
    plan: Plan,
    /// Bots on this plan.
    bots: i64,
    /// Of which enabled and not suspended.
    enabled: i64,
}

async fn overview(
    State(state): State<AppState>,
    AdminUser(_): AdminUser,
) -> Result<Json<Overview>, ApiError> {
    let waiting = sqlx::query!(
        r#"SELECT count(*) AS "count!", min(created_at) AS oldest
           FROM users WHERE admitted_at IS NULL"#,
    )
    .fetch_one(&state.db)
    .await?;
    Ok(Json(Overview {
        settings: Settings::load(&state.db).await?,
        active_free_bots: guards::active_free_bots(&state.db).await?,
        plans: plan_bots(&state.db).await?,
        waiting_accounts: waiting.count,
        oldest_waiting_since: waiting.oldest,
        suspended: suspended_bots(&state.db).await?,
        busiest: busiest_bots(&state.db).await?,
    }))
}

/// Bots per plan, every plan listed.
async fn plan_bots(db: &PgPool) -> Result<Vec<PlanBots>, sqlx::Error> {
    let rows = sqlx::query!(
        r#"SELECT s.plan AS "plan?", count(*) AS "bots!",
                  count(*) FILTER (WHERE b.enabled AND b.suspended_at IS NULL) AS "enabled!"
           FROM bots b
           LEFT JOIN bot_subscriptions s
             ON s.bot_id = b.id AND s.status IN ('active', 'trialing')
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
        return Err(ApiError::BadRequest(
            "let in between 1 and 100 accounts at a time".to_owned(),
        ));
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
        return Err(ApiError::BadRequest(format!(
            "keep the note under {MAX_NOTE_CHARS} characters"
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
    state.runtime.stop(id).await;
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
        return Err(ApiError::Conflict("this bot is not suspended".to_owned()));
    }
    let mut conn = state.db.acquire().await?;
    guards::audit(&mut conn, admin.id, "resume", Some(id), &json!({})).await?;
    drop(conn);
    let enabled = sqlx::query_scalar!("SELECT enabled FROM bots WHERE id = $1", id)
        .fetch_one(&state.db)
        .await?;
    if enabled && let Err(error) = state.runtime.start(id, true).await {
        tracing::warn!(bot = %id, %error, "resumed bot failed to start");
    }
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use sqlx::PgPool;
    use uuid::Uuid;

    use super::{PlanBots, plan_bots, require_admin};
    use crate::auth::CurrentUser;
    use crate::error::ApiError;
    use crate::plans::Plan;

    fn user(is_admin: bool) -> CurrentUser {
        CurrentUser {
            id: Uuid::new_v4(),
            discord_id: "1".to_owned(),
            username: "user".to_owned(),
            avatar: None,
            is_admin,
        }
    }

    #[test]
    fn only_admins_pass() {
        assert!(require_admin(user(true)).is_ok());
        assert!(matches!(
            require_admin(user(false)),
            Err(ApiError::Forbidden)
        ));
    }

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
                   (id, owner_id, application_id, name, token_nonce, token_ciphertext, enabled)
                 VALUES ($1, $2, $3, 'bot', '\\x00', '\\x00', $4)",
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
