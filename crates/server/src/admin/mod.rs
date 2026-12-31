//! Private admin API: cost guards, user governance & dossiers ("relevés"),
//! PostHog + marketing growth analytics, and external provider monitoring.
//!
//! Exposed exclusively on the private listener (`ADMIN_PORT`), authenticated per
//! user via SHA-256 hashed Bearer tokens in `admin_tokens`.

pub mod marketing;
pub mod monitoring;
pub mod overview;
pub mod plan;
pub mod users;

use axum::Router;
use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum::http::{HeaderMap, header};
use serde::Serialize;
use sqlx::PgPool;
use uuid::Uuid;

use crate::AppState;
use crate::admin_tokens;
use disblock_core::error::ApiError;

pub fn routes() -> Router<AppState> {
    Router::new()
        .merge(overview::routes())
        .merge(plan::routes())
        .merge(users::routes())
        .merge(marketing::routes())
        .merge(monitoring::routes())
}

/// An admin authenticated via a personal token in `admin_tokens`.
#[derive(Debug, Clone, Serialize)]
pub struct AdminIdentity {
    pub id: Uuid,
    pub discord_id: String,
    pub username: String,
    pub token_id: Uuid,
    pub token_label: String,
}

pub struct AdminUser(pub AdminIdentity);

impl FromRequestParts<AppState> for AdminUser {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let token = bearer_token(&parts.headers).ok_or(ApiError::Unauthorized)?;
        authenticate_token(&state.db, token).await.map(Self)
    }
}

pub(crate) fn bearer_token(headers: &HeaderMap) -> Option<&str> {
    let value = headers.get(header::AUTHORIZATION)?.to_str().ok()?;
    let (scheme, token) = value.trim().split_once(' ')?;
    if !scheme.eq_ignore_ascii_case("bearer") {
        return None;
    }
    let token = token.trim();
    (!token.is_empty()).then_some(token)
}

pub(crate) async fn authenticate_token(
    db: &PgPool,
    raw_token: &str,
) -> Result<AdminIdentity, ApiError> {
    let presented_hash = admin_tokens::hash_token(raw_token);
    let row = sqlx::query!(
        r#"SELECT t.id AS token_id, t.label AS token_label, t.token_hash,
                  u.id, u.discord_id, u.username, u.banned_at
           FROM admin_tokens t
           JOIN users u ON u.id = t.user_id
           WHERE t.token_hash = $1 AND t.revoked_at IS NULL"#,
        presented_hash,
    )
    .fetch_optional(db)
    .await?
    .ok_or(ApiError::Unauthorized)?;

    if !crate::ratelimit::constant_time_eq(&presented_hash, &row.token_hash) {
        return Err(ApiError::Unauthorized);
    }
    if row.banned_at.is_some() {
        return Err(ApiError::Unauthorized);
    }

    if let Err(error) = sqlx::query!(
        "UPDATE admin_tokens
         SET last_used_at = now()
         WHERE id = $1
           AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')",
        row.token_id,
    )
    .execute(db)
    .await
    {
        tracing::warn!(token = %row.token_id, %error, "could not record admin token usage");
    }

    Ok(AdminIdentity {
        id: row.id,
        discord_id: row.discord_id,
        username: row.username,
        token_id: row.token_id,
        token_label: row.token_label,
    })
}

/// Escape CSV formula prefixes (`=`, `+`, `-`, `@`) and wrap fields cleanly per RFC 4180.
pub(crate) fn csv_cell(value: &str) -> String {
    let safe = if value.starts_with(['=', '+', '-', '@']) {
        format!("'{value}")
    } else {
        value.to_owned()
    };
    if safe.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", safe.replace('"', "\"\""))
    } else {
        safe
    }
}

#[cfg(test)]
mod tests {
    use axum::http::{HeaderMap, HeaderValue, header};
    use sqlx::PgPool;
    use uuid::Uuid;

    use super::{authenticate_token, bearer_token, csv_cell};
    use crate::admin_tokens::hash_token;
    use disblock_core::error::ApiError;

    #[test]
    fn extracts_bearer_token() {
        let mut headers = HeaderMap::new();
        assert_eq!(bearer_token(&headers), None);

        headers.insert(header::AUTHORIZATION, HeaderValue::from_static("Basic abc"));
        assert_eq!(bearer_token(&headers), None);

        headers.insert(header::AUTHORIZATION, HeaderValue::from_static("Bearer "));
        assert_eq!(bearer_token(&headers), None);

        headers.insert(
            header::AUTHORIZATION,
            HeaderValue::from_static("Bearer disblock_adm_secret"),
        );
        assert_eq!(bearer_token(&headers), Some("disblock_adm_secret"));
    }

    #[test]
    fn sanitizes_csv_cells() {
        assert_eq!(csv_cell("normal"), "normal");
        assert_eq!(csv_cell("=CMD()"), "'=CMD()");
        assert_eq!(csv_cell("hello, \"world\""), "\"hello, \"\"world\"\"\"");
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn authenticates_active_user_tokens_and_rejects_revoked(db: PgPool) {
        let user_id = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, '4242', 'admin_user')",
            user_id,
        )
        .execute(&db)
        .await
        .expect("user");

        let token_id = Uuid::new_v4();
        let raw = "disblock_adm_valid_secret_token_0123456789";
        sqlx::query!(
            "INSERT INTO admin_tokens (id, user_id, label, token_hash) VALUES ($1, $2, 'mac', $3)",
            token_id,
            user_id,
            hash_token(raw),
        )
        .execute(&db)
        .await
        .expect("token");

        let identity = authenticate_token(&db, raw).await.expect("valid token");
        assert_eq!(identity.id, user_id);
        assert_eq!(identity.username, "admin_user");
        assert_eq!(identity.token_id, token_id);
        assert_eq!(identity.token_label, "mac");

        assert!(matches!(
            authenticate_token(&db, "wrong").await,
            Err(ApiError::Unauthorized)
        ));

        sqlx::query!(
            "UPDATE admin_tokens SET revoked_at = now() WHERE id = $1",
            token_id,
        )
        .execute(&db)
        .await
        .expect("revoke");

        assert!(matches!(
            authenticate_token(&db, raw).await,
            Err(ApiError::Unauthorized)
        ));
    }
}
