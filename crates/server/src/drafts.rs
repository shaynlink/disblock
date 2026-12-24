//! The editor's drafts: the working copy of a bot's blocks, saved as its owner
//! types. A draft never runs; saving the program replaces it.

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Json, Router, routing};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use crate::auth::CurrentUser;
use disblock_core::error::ApiError;

pub fn routes() -> Router<AppState> {
    Router::new().route(
        "/bots/{id}/draft",
        routing::get(get).put(save).delete(discard),
    )
}

#[derive(Debug, Serialize)]
struct Draft {
    workspace: serde_json::Value,
    /// The version it was made from, when the editor said it.
    base_version: Option<i32>,
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
}

#[derive(Debug, Serialize)]
struct DraftState {
    draft: Option<Draft>,
    /// When the bot's program was last saved. The editor compares it with the
    /// copy its browser kept, which may predate a save made elsewhere.
    #[serde(with = "time::serde::rfc3339::option")]
    program_saved_at: Option<OffsetDateTime>,
}

#[derive(Deserialize)]
struct SaveDraft {
    workspace: serde_json::Map<String, serde_json::Value>,
    #[serde(default)]
    base_version: Option<i32>,
}

#[derive(Debug, Serialize)]
struct SavedDraft {
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
}

async fn get(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<Json<DraftState>, ApiError> {
    Ok(Json(load_draft(&state.db, id, user.id).await?))
}

async fn save(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Json(body): Json<SaveDraft>,
) -> Result<Json<SavedDraft>, ApiError> {
    let workspace = serde_json::Value::Object(body.workspace);
    let updated_at = store_draft(&state.db, id, user.id, &workspace, body.base_version).await?;
    Ok(Json(SavedDraft { updated_at }))
}

async fn discard(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    sqlx::query!(
        "DELETE FROM bot_drafts d USING bots b
         WHERE d.bot_id = $1 AND b.id = d.bot_id AND b.owner_id = $2",
        id,
        user.id,
    )
    .execute(&state.db)
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn load_draft(db: &PgPool, bot_id: Uuid, owner_id: Uuid) -> Result<DraftState, ApiError> {
    let row = sqlx::query!(
        r#"SELECT d.workspace AS "workspace?", d.updated_at AS "updated_at?", d.base_version,
                  (SELECT max(v.created_at) FROM bot_versions v WHERE v.bot_id = b.id)
                    AS program_saved_at
           FROM bots b
           LEFT JOIN bot_drafts d ON d.bot_id = b.id
           WHERE b.id = $1 AND b.owner_id = $2"#,
        bot_id,
        owner_id,
    )
    .fetch_optional(db)
    .await?
    .ok_or(ApiError::NotFound)?;
    Ok(DraftState {
        draft: row
            .workspace
            .zip(row.updated_at)
            .map(|(workspace, updated_at)| Draft {
                workspace,
                base_version: row.base_version,
                updated_at,
            }),
        program_saved_at: row.program_saved_at,
    })
}

async fn store_draft(
    db: &PgPool,
    bot_id: Uuid,
    owner_id: Uuid,
    workspace: &serde_json::Value,
    base_version: Option<i32>,
) -> Result<OffsetDateTime, ApiError> {
    sqlx::query_scalar!(
        "INSERT INTO bot_drafts (bot_id, workspace, base_version)
         SELECT id, $3, $4 FROM bots WHERE id = $1 AND owner_id = $2
         ON CONFLICT (bot_id) DO UPDATE
         SET workspace = EXCLUDED.workspace, base_version = EXCLUDED.base_version,
             updated_at = now()
         RETURNING updated_at",
        bot_id,
        owner_id,
        workspace,
        base_version,
    )
    .fetch_optional(db)
    .await?
    .ok_or(ApiError::NotFound)
}

#[cfg(test)]
mod tests {
    use super::*;
    use disblock_core::test_support::bot_with_environments;

    async fn owner_of(db: &PgPool, bot: Uuid) -> Uuid {
        sqlx::query_scalar!("SELECT owner_id FROM bots WHERE id = $1", bot)
            .fetch_one(db)
            .await
            .expect("owner")
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn keeps_one_draft_per_bot(db: PgPool) {
        let bot = bot_with_environments(&db).await.bot;
        let owner = owner_of(&db, bot).await;
        assert!(
            load_draft(&db, bot, owner)
                .await
                .expect("no draft")
                .draft
                .is_none()
        );

        let first = store_draft(&db, bot, owner, &serde_json::json!({"step": 1}), None)
            .await
            .expect("first");
        let second = store_draft(&db, bot, owner, &serde_json::json!({"step": 2}), Some(4))
            .await
            .expect("second");
        assert!(second >= first);

        let draft = load_draft(&db, bot, owner)
            .await
            .expect("state")
            .draft
            .expect("draft");
        assert_eq!(draft.workspace, serde_json::json!({"step": 2}));
        assert_eq!(draft.base_version, Some(4));
        assert_eq!(draft.updated_at, second);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn hides_a_bot_from_other_accounts(db: PgPool) {
        let bot = bot_with_environments(&db).await.bot;
        let stranger = Uuid::new_v4();
        assert!(matches!(
            store_draft(&db, bot, stranger, &serde_json::json!({}), None).await,
            Err(ApiError::NotFound)
        ));
        assert!(matches!(
            load_draft(&db, bot, stranger).await,
            Err(ApiError::NotFound)
        ));
    }
}
