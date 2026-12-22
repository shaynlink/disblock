//! The public API, versioned under `/api/v1`: a stable contract for scripts and
//! applications, opened by a token (`access`) and never by the session cookie.

use axum::extract::State;
use axum::{Json, Router, routing};
use serde::Serialize;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use crate::access::{Access, AccessError, Scope};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/v1/me", routing::get(me))
        .route("/v1/bots", routing::get(list_bots))
}

/// Who a token stands for and what it may do.
#[derive(Debug, Serialize)]
struct Me {
    id: Uuid,
    username: String,
    scopes: Vec<Scope>,
    /// The only bots the token reaches; `null` for all of them.
    bot_ids: Option<Vec<Uuid>>,
}

async fn me(access: Access) -> Json<Me> {
    Json(Me {
        id: access.user_id,
        username: access.username,
        scopes: access.scopes,
        bot_ids: access.bot_ids,
    })
}

#[derive(Debug, Serialize)]
struct Bot {
    id: Uuid,
    application_id: String,
    name: String,
    enabled: bool,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

async fn list_bots(
    State(state): State<AppState>,
    access: Access,
) -> Result<Json<Vec<Bot>>, AccessError> {
    access.require(Scope::BotsRead)?;
    let bots = sqlx::query_as!(
        Bot,
        "SELECT id, application_id, name, enabled, created_at
         FROM bots
         WHERE owner_id = $1 AND ($2::uuid[] IS NULL OR id = ANY($2))
         ORDER BY created_at, id",
        access.user_id,
        access.bot_ids.as_deref(),
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(bots))
}
