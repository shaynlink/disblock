//! The plan of a bot, set by an admin without a payment. It replaces the plan
//! of the bot's subscription, up or down, and leaves that subscription alone.

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Json, Router, routing};
use disblock_program::Bilingual;
use serde::Deserialize;
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use super::AdminUser;
use crate::AppState;
use disblock_core::error::ApiError;
use disblock_core::guards;
use disblock_core::plans::{BotPlan, Plan};

/// Matches the CHECK of `bot_plan_overrides.note`.
const MAX_NOTE_CHARS: usize = 240;

pub fn routes() -> Router<AppState> {
    Router::new().route(
        "/admin/bots/{id}/plan",
        routing::put(set_plan).delete(follow_subscription),
    )
}

#[derive(Debug, Deserialize)]
struct SetPlanRequest {
    plan: Plan,
    note: String,
}

async fn set_plan(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<Uuid>,
    Json(request): Json<SetPlanRequest>,
) -> Result<StatusCode, ApiError> {
    let admitted = store(&state.db, admin.id, id, request.plan, &request.note).await?;
    tracing::info!(admin = %admin.id, bot = %id, plan = request.plan.name(), "bot plan set by an admin");
    apply(&state, id, admitted).await;
    Ok(StatusCode::NO_CONTENT)
}

/// Give the bot back the plan its subscription pays for, or Free without one.
async fn follow_subscription(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let admitted = remove(&state.db, admin.id, id).await?;
    tracing::info!(admin = %admin.id, bot = %id, "bot plan follows its subscription again");
    apply(&state, id, admitted).await;
    Ok(StatusCode::NO_CONTENT)
}

/// Make the running bot follow its new limits, and start the bots of an owner
/// this plan let in from the waiting list. The plan is already saved, so a
/// failure is logged and not returned.
async fn apply(state: &AppState, bot_id: Uuid, admitted_owner: Option<Uuid>) {
    if let Err(error) = state.runtime.refresh_program(bot_id).await {
        tracing::warn!(bot = %bot_id, %error, "could not refresh the limits of the new plan");
    }
    if let Some(owner_id) = admitted_owner {
        state.runtime.start_bots_of(owner_id).await;
    }
}

/// Save the plan of `bot_id`. Returns its owner when that admitted them.
async fn store(
    db: &PgPool,
    admin_id: Uuid,
    bot_id: Uuid,
    plan: Plan,
    note: &str,
) -> Result<Option<Uuid>, ApiError> {
    let note = note.trim();
    if note.is_empty() || note.chars().count() > MAX_NOTE_CHARS {
        return Err(ApiError::BadRequest(Bilingual::new(
            "provide an audit note between 1 and 240 characters",
            "donnez une note d'audit de 1 à 240 caractères",
        )));
    }
    let mut tx = db.begin().await?;
    let previous = locked_plan(&mut tx, bot_id).await?;
    sqlx::query!(
        "INSERT INTO bot_plan_overrides (bot_id, plan, note, admin_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (bot_id) DO UPDATE
         SET plan = EXCLUDED.plan, note = EXCLUDED.note, admin_id = EXCLUDED.admin_id,
             created_at = now()",
        bot_id,
        plan.as_str(),
        note,
        admin_id,
    )
    .execute(&mut *tx)
    .await?;
    let admitted = guards::admit_paying_owner(&mut tx, bot_id).await?;
    guards::audit(
        &mut tx,
        admin_id,
        "set_bot_plan",
        Some(bot_id),
        &json!({ "from": previous, "to": plan, "note": note }),
    )
    .await?;
    tx.commit().await?;
    Ok(admitted)
}

/// Remove the plan an admin set. Returns the owner of the bot when the plan
/// its subscription pays for admitted them.
async fn remove(db: &PgPool, admin_id: Uuid, bot_id: Uuid) -> Result<Option<Uuid>, ApiError> {
    let mut tx = db.begin().await?;
    let previous = locked_plan(&mut tx, bot_id).await?;
    let removed = sqlx::query!("DELETE FROM bot_plan_overrides WHERE bot_id = $1", bot_id)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    if removed == 0 {
        return Err(ApiError::Conflict(Bilingual::new(
            "this bot already follows its subscription",
            "ce bot suit déjà son abonnement",
        )));
    }
    let admitted = guards::admit_paying_owner(&mut tx, bot_id).await?;
    let plan = locked_plan(&mut tx, bot_id).await?;
    guards::audit(
        &mut tx,
        admin_id,
        "remove_bot_plan",
        Some(bot_id),
        &json!({ "from": previous, "to": plan }),
    )
    .await?;
    tx.commit().await?;
    Ok(admitted)
}

/// The plan of `bot_id`, whose row stays locked until the transaction ends so
/// that two admins cannot both start from the same plan.
async fn locked_plan(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    bot_id: Uuid,
) -> Result<Plan, ApiError> {
    sqlx::query_scalar!("SELECT id FROM bots WHERE id = $1 FOR UPDATE", bot_id)
        .fetch_optional(&mut **tx)
        .await?
        .ok_or(ApiError::NotFound)?;
    Ok(BotPlan::load(&mut **tx, bot_id, None)
        .await?
        .ok_or(ApiError::NotFound)?
        .plan)
}

#[cfg(test)]
mod tests {
    use disblock_core::test_support::subscribe;

    use super::*;
    use crate::admin::overview::{estimate_mrr_cents, plan_bots};

    /// An admin, and a bot whose owner is on the waiting list.
    async fn admin_and_bot(db: &PgPool) -> (Uuid, Uuid, Uuid) {
        let (admin, owner, bot) = (Uuid::new_v4(), Uuid::new_v4(), Uuid::new_v4());
        for id in [admin, owner] {
            sqlx::query!(
                "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, 'someone')",
                id,
                id.to_string(),
            )
            .execute(db)
            .await
            .expect("user");
        }
        sqlx::query!(
            "INSERT INTO bots (id, owner_id, application_id, name) VALUES ($1, $2, $3, 'bot')",
            bot,
            owner,
            bot.to_string(),
        )
        .execute(db)
        .await
        .expect("bot");
        (admin, owner, bot)
    }

    async fn plan_of(db: &PgPool, bot: Uuid) -> Plan {
        BotPlan::load(db, bot, None)
            .await
            .expect("query")
            .expect("bot")
            .plan
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn gives_every_plan_without_a_payment(db: PgPool) {
        let (admin, owner, bot) = admin_and_bot(&db).await;
        assert_eq!(
            store(&db, admin, bot, Plan::Max, " Community bot ")
                .await
                .expect("max"),
            Some(owner),
            "a plan above Free lets the owner in",
        );
        for plan in Plan::ALL {
            assert_eq!(
                store(&db, admin, bot, plan, "Community bot")
                    .await
                    .expect("set"),
                None
            );
            assert_eq!(plan_of(&db, bot).await, plan);
        }
        store(&db, admin, bot, Plan::Max, "Community bot")
            .await
            .expect("max again");
        let max = plan_bots(&db)
            .await
            .expect("counts")
            .into_iter()
            .find(|row| row.plan == Plan::Max)
            .expect("max row");
        assert_eq!(max.bots, 1);
        assert_eq!(estimate_mrr_cents(&db).await.expect("revenue"), 0);

        remove(&db, admin, bot).await.expect("removed");
        assert_eq!(plan_of(&db, bot).await, Plan::Free);
        assert!(matches!(
            remove(&db, admin, bot).await,
            Err(ApiError::Conflict(_))
        ));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn replaces_a_paid_plan_and_gives_it_back(db: PgPool) {
        let (admin, _, bot) = admin_and_bot(&db).await;
        subscribe(&db, bot, Some("pro")).await;
        let revenue = i64::from(Plan::Pro.limits().price_month_cents);
        for plan in [Plan::Ultra, Plan::Nano, Plan::Free] {
            store(&db, admin, bot, plan, "Support").await.expect("set");
            assert_eq!(plan_of(&db, bot).await, plan);
            assert_eq!(estimate_mrr_cents(&db).await.expect("revenue"), revenue);
        }
        remove(&db, admin, bot).await.expect("removed");
        assert_eq!(plan_of(&db, bot).await, Plan::Pro);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn records_each_change_in_the_audit_log(db: PgPool) {
        let (admin, _, bot) = admin_and_bot(&db).await;
        store(&db, admin, bot, Plan::Max, " Community bot ")
            .await
            .expect("set");
        remove(&db, admin, bot).await.expect("removed");
        let entries =
            sqlx::query!("SELECT admin_id, action, target, detail FROM admin_audit ORDER BY id")
                .fetch_all(&db)
                .await
                .expect("audit");
        assert_eq!(entries.len(), 2);
        assert!(
            entries
                .iter()
                .all(|entry| entry.admin_id == Some(admin) && entry.target == Some(bot))
        );
        assert_eq!(entries[0].action, "set_bot_plan");
        assert_eq!(
            entries[0].detail,
            json!({ "from": "free", "to": "max", "note": "Community bot" })
        );
        assert_eq!(entries[1].action, "remove_bot_plan");
        assert_eq!(entries[1].detail, json!({ "from": "max", "to": "free" }));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn refuses_a_missing_note_and_an_unknown_bot(db: PgPool) {
        let (admin, _, bot) = admin_and_bot(&db).await;
        for note in ["  ".to_owned(), "é".repeat(MAX_NOTE_CHARS + 1)] {
            assert!(matches!(
                store(&db, admin, bot, Plan::Max, &note).await,
                Err(ApiError::BadRequest(_))
            ));
        }
        store(&db, admin, bot, Plan::Max, &"é".repeat(MAX_NOTE_CHARS))
            .await
            .expect("longest note");
        assert!(matches!(
            store(&db, admin, Uuid::new_v4(), Plan::Max, "Support").await,
            Err(ApiError::NotFound)
        ));
    }
}
