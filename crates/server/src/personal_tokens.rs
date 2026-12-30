//! Personal access tokens: what an account creates for its own scripts and
//! continuous integration. A token is shown once, at its creation.

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Json, Router, routing};
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use crate::access::{self, PERSONAL_TOKEN_PREFIX, Scope};
use crate::auth::CurrentUser;
use disblock_core::error::ApiError;
use disblock_program::Bilingual;

const MAX_TOKENS: i64 = 50;
const MAX_NAME_CHARS: usize = 100;
const MAX_EXPIRY_DAYS: i32 = 365;
const HINT_CHARS: usize = 4;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/account/tokens", routing::get(list).post(create))
        .route("/account/tokens/{id}", routing::delete(revoke))
}

#[derive(Debug, Serialize)]
struct PersonalToken {
    id: Uuid,
    name: String,
    hint: String,
    scopes: Vec<Scope>,
    /// `null` when the token reaches every bot of the account.
    bot_ids: Option<Vec<Uuid>>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    expires_at: Option<OffsetDateTime>,
    #[serde(with = "time::serde::rfc3339::option")]
    last_used_at: Option<OffsetDateTime>,
}

#[derive(Debug, Serialize)]
struct CreatedToken {
    #[serde(flatten)]
    details: PersonalToken,
    /// The token itself, never readable again.
    token: String,
}

#[derive(Debug, Deserialize)]
struct CreateToken {
    name: String,
    scopes: Vec<Scope>,
    bot_ids: Option<Vec<Uuid>>,
    /// `null` for a token that does not expire.
    expires_in_days: Option<i32>,
}

async fn list(
    State(state): State<AppState>,
    user: CurrentUser,
) -> Result<Json<Vec<PersonalToken>>, ApiError> {
    let rows = sqlx::query!(
        "SELECT id, name, hint, scopes, bot_ids, created_at, expires_at, last_used_at
         FROM personal_access_tokens
         WHERE user_id = $1
         ORDER BY created_at DESC, id",
        user.id,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(
        rows.into_iter()
            .map(|row| PersonalToken {
                id: row.id,
                name: row.name,
                hint: row.hint,
                scopes: access::scopes_from_names(&row.scopes),
                bot_ids: row.bot_ids,
                created_at: row.created_at,
                expires_at: row.expires_at,
                last_used_at: row.last_used_at,
            })
            .collect(),
    ))
}

async fn create(
    State(state): State<AppState>,
    user: CurrentUser,
    Json(body): Json<CreateToken>,
) -> Result<(StatusCode, Json<CreatedToken>), ApiError> {
    let name = body.name.trim();
    if name.is_empty() || name.chars().count() > MAX_NAME_CHARS {
        return Err(ApiError::BadRequest(Bilingual::new(
            format!("a token's name takes 1 to {MAX_NAME_CHARS} characters"),
            format!("le nom d'un jeton fait de 1 à {MAX_NAME_CHARS} caractères"),
        )));
    }
    let scopes = access::normalized(body.scopes);
    if scopes.is_empty() {
        return Err(ApiError::BadRequest(Bilingual::new(
            "choose at least one permission",
            "choisissez au moins une permission",
        )));
    }
    if body
        .expires_in_days
        .is_some_and(|days| !(1..=MAX_EXPIRY_DAYS).contains(&days))
    {
        return Err(ApiError::BadRequest(Bilingual::new(
            format!("a token lasts 1 to {MAX_EXPIRY_DAYS} days, or does not expire"),
            format!("un jeton dure de 1 à {MAX_EXPIRY_DAYS} jours, ou n'expire pas"),
        )));
    }
    let bot_ids = access::owned_bots(&state.db, user.id, body.bot_ids).await?;

    let token = access::new_token(PERSONAL_TOKEN_PREFIX);
    let hint = &token[token.len() - HINT_CHARS..];
    let row = sqlx::query!(
        "INSERT INTO personal_access_tokens
           (id, user_id, name, token_hash, hint, scopes, bot_ids, expires_at)
         SELECT $1, $2, $3, $4, $5, $6, $7, now() + make_interval(days => $8)
         WHERE (SELECT count(*) FROM personal_access_tokens WHERE user_id = $2) < $9
         RETURNING id, created_at, expires_at",
        Uuid::new_v4(),
        user.id,
        name,
        access::hash_token(&token),
        hint,
        &access::scope_names(&scopes),
        bot_ids.as_deref(),
        body.expires_in_days,
        MAX_TOKENS,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| {
        ApiError::Conflict(Bilingual::new(
            format!("an account has at most {MAX_TOKENS} tokens, revoke one first"),
            format!("un compte a {MAX_TOKENS} jetons au plus, révoquez-en un d'abord"),
        ))
    })?;

    state.posthog.capture(
        "api_token_created",
        user.id,
        serde_json::json!({
            "scopes": scopes,
            "limited_to_bots": bot_ids.is_some(),
            "expires_in_days": body.expires_in_days,
        }),
    );
    Ok((
        StatusCode::CREATED,
        Json(CreatedToken {
            details: PersonalToken {
                id: row.id,
                name: name.to_owned(),
                hint: hint.to_owned(),
                scopes,
                bot_ids,
                created_at: row.created_at,
                expires_at: row.expires_at,
                last_used_at: None,
            },
            token,
        }),
    ))
}

async fn revoke(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let deleted = sqlx::query!(
        "DELETE FROM personal_access_tokens WHERE id = $1 AND user_id = $2",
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
