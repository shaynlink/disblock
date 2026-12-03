//! The admin API: read and change the cost guards, and let accounts in from
//! the waiting list. Admins are granted with SQL only (`docs/operations.md`).

use axum::extract::{FromRequestParts, State};
use axum::http::request::Parts;
use axum::{Json, Router, routing};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;
use time::OffsetDateTime;

use crate::AppState;
use crate::auth::CurrentUser;
use crate::error::ApiError;
use crate::guards::{self, Admission, Settings};
use crate::plans::Plan;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/admin/overview", routing::get(overview))
        .route("/admin/settings", routing::put(update_settings))
        .route("/admin/waitlist/admit", routing::post(admit))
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
