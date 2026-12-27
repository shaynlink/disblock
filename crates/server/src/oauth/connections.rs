//! The applications an account authorized, and the way to disconnect them.

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Json, Router, routing};
use serde::Serialize;
use time::OffsetDateTime;
use uuid::Uuid;

use super::clients::Client;
use crate::AppState;
use crate::access::{self, Scope};
use crate::auth::CurrentUser;
use disblock_core::error::ApiError;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/account/connections", routing::get(list))
        .route("/account/connections/{id}", routing::delete(disconnect))
}

/// One authorization: an application used on two computers has two.
#[derive(Debug, Serialize)]
struct Connection {
    id: Uuid,
    client_name: String,
    client_host: Option<String>,
    scopes: Vec<Scope>,
    /// `null` when the application reaches every bot of the account.
    bot_ids: Option<Vec<Uuid>>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    last_used_at: Option<OffsetDateTime>,
}

async fn list(
    State(state): State<AppState>,
    user: CurrentUser,
) -> Result<Json<Vec<Connection>>, ApiError> {
    let rows = sqlx::query!(
        "SELECT g.id, g.scopes, g.bot_ids, g.created_at, g.last_used_at,
                c.id AS client_id, c.name, c.redirect_uris
         FROM oauth_grants g
         JOIN oauth_clients c ON c.id = g.client_id
         WHERE g.user_id = $1
           AND EXISTS (
             SELECT 1 FROM oauth_refresh_tokens r
             WHERE r.grant_id = g.id AND r.expires_at > now()
           )
         ORDER BY g.created_at DESC, g.id",
        user.id,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(
        rows.into_iter()
            .map(|row| {
                let client = Client {
                    id: row.client_id,
                    name: row.name,
                    redirect_uris: row.redirect_uris,
                };
                Connection {
                    id: row.id,
                    client_host: client.verified_host(&state.config.public_url),
                    client_name: client.name,
                    scopes: access::scopes_from_names(&row.scopes),
                    bot_ids: row.bot_ids,
                    created_at: row.created_at,
                    last_used_at: row.last_used_at,
                }
            })
            .collect(),
    ))
}

async fn disconnect(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let deleted = sqlx::query!(
        "DELETE FROM oauth_grants WHERE id = $1 AND user_id = $2",
        id,
        user.id,
    )
    .execute(&state.db)
    .await?;
    if deleted.rows_affected() == 0 {
        return Err(ApiError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}
