//! Who calls the public API, and what they may do there: the scopes and bots
//! of a personal token (`personal_tokens`) or of an application's OAuth access
//! token (`oauth`).
//!
//! The session cookie never opens the public API, and a token never opens the
//! app's own routes: a token cannot create another one, read a secret, change
//! the billing or delete the account.

use axum::Json;
use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest as _, Sha256};
use sqlx::PgPool;
use thiserror::Error;
use uuid::Uuid;

use crate::AppState;
use crate::admin::bearer_token;
use crate::oauth::Resource;
use crate::ratelimit;
use disblock_core::error::ApiError;
use disblock_core::plans;
use disblock_program::Bilingual;

/// Prefixes tell the tokens apart, and let secret scanners find leaked ones.
pub const PERSONAL_TOKEN_PREFIX: &str = "disblock_pat_";
pub const ACCESS_TOKEN_PREFIX: &str = "disblock_at_";
pub const REFRESH_TOKEN_PREFIX: &str = "disblock_rt_";

/// One permission of a token, from the least to the most sensitive.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Scope {
    #[serde(rename = "bots:read")]
    BotsRead,
    #[serde(rename = "logs:read")]
    LogsRead,
    #[serde(rename = "programs:write")]
    ProgramsWrite,
    #[serde(rename = "webhooks:manage")]
    WebhooksManage,
    #[serde(rename = "deploy:test")]
    DeployTest,
    #[serde(rename = "deploy:production")]
    DeployProduction,
}

impl Scope {
    pub const ALL: [Self; 6] = [
        Self::BotsRead,
        Self::LogsRead,
        Self::ProgramsWrite,
        Self::WebhooksManage,
        Self::DeployTest,
        Self::DeployProduction,
    ];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::BotsRead => "bots:read",
            Self::LogsRead => "logs:read",
            Self::ProgramsWrite => "programs:write",
            Self::WebhooksManage => "webhooks:manage",
            Self::DeployTest => "deploy:test",
            Self::DeployProduction => "deploy:production",
        }
    }

    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|scope| scope.as_str() == name)
    }
}

/// What an application gets to ask for when it does not say: reading.
pub const DEFAULT_SCOPES: [Scope; 2] = [Scope::BotsRead, Scope::LogsRead];

/// What the tools of the MCP server use.
pub const MCP_SCOPES: [Scope; 6] = Scope::ALL;

/// The scopes in their canonical order, each once.
pub fn normalized(mut scopes: Vec<Scope>) -> Vec<Scope> {
    scopes.sort_unstable();
    scopes.dedup();
    scopes
}

/// The scopes as a `TEXT[]` column stores them.
pub fn scope_names(scopes: &[Scope]) -> Vec<String> {
    scopes
        .iter()
        .map(|scope| scope.as_str().to_owned())
        .collect()
}

/// The scopes of a `TEXT[]` column. A name this build does not know grants
/// nothing.
pub fn scopes_from_names(names: &[String]) -> Vec<Scope> {
    names.iter().filter_map(|name| Scope::parse(name)).collect()
}

/// A new random token: 256 bits after its prefix.
pub fn new_token(prefix: &str) -> String {
    let mut bytes = [0_u8; 32];
    rand::fill(&mut bytes);
    format!("{prefix}{}", URL_SAFE_NO_PAD.encode(bytes))
}

pub fn hash_token(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

/// The bots a token is limited to, checked to belong to `owner_id`. `None`
/// covers every bot of the account.
pub async fn owned_bots(
    db: &PgPool,
    owner_id: Uuid,
    bot_ids: Option<Vec<Uuid>>,
) -> Result<Option<Vec<Uuid>>, ApiError> {
    let Some(mut bot_ids) = bot_ids else {
        return Ok(None);
    };
    bot_ids.sort_unstable();
    bot_ids.dedup();
    if bot_ids.is_empty() {
        return Err(ApiError::BadRequest(Bilingual::new(
            "choose at least one bot",
            "choisissez au moins un bot",
        )));
    }
    let owned = sqlx::query_scalar!(
        r#"SELECT count(*) AS "count!" FROM bots WHERE owner_id = $1 AND id = ANY($2)"#,
        owner_id,
        &bot_ids,
    )
    .fetch_one(db)
    .await?;
    if usize::try_from(owned) != Ok(bot_ids.len()) {
        return Err(ApiError::BadRequest(Bilingual::new(
            "one of these bots does not exist anymore",
            "un de ces bots n'existe plus",
        )));
    }
    Ok(Some(bot_ids))
}

/// The caller of the public API, read from its bearer token.
#[derive(Debug, Clone)]
pub struct Access {
    pub user_id: Uuid,
    pub username: String,
    pub scopes: Vec<Scope>,
    /// The only bots the token reaches; `None` for all of them.
    pub bot_ids: Option<Vec<Uuid>>,
}

impl Access {
    /// Refuse a token that was not given `scope`.
    pub fn require(&self, scope: Scope) -> Result<(), AccessError> {
        if self.scopes.contains(&scope) {
            Ok(())
        } else {
            Err(AccessError::InsufficientScope(scope))
        }
    }

    /// The caller of `resource`, counted against its account's request limit.
    pub async fn read(
        state: &AppState,
        headers: &HeaderMap,
        resource: Resource,
    ) -> Result<Self, AccessError> {
        let public_url = &state.config.public_url;
        let metadata_url = resource.metadata_url(public_url);
        let Some(token) = bearer_token(headers) else {
            return Err(AccessError::MissingToken {
                resource,
                metadata_url,
            });
        };
        let access = authenticate(&state.db, token, &resource.identifier(public_url))
            .await?
            .ok_or(AccessError::InvalidToken {
                resource,
                metadata_url,
            })?;
        // Counted per account, so more tokens do not buy more requests.
        let plan = plans::best_plan(&state.db, access.user_id).await?;
        state
            .limits
            .check_account(access.user_id, plan)
            .map_err(|wait| AccessError::RateLimited(ratelimit::retry_after_seconds(wait)))?;
        Ok(access)
    }

    /// Whether the token was given `bot_id`, among the account's own bots.
    pub fn reaches(&self, bot_id: Uuid) -> bool {
        self.bot_ids
            .as_ref()
            .is_none_or(|bot_ids| bot_ids.contains(&bot_id))
    }
}

#[derive(Debug, Error)]
pub enum AccessError {
    /// No bearer token was sent; the metadata URL says how to get one.
    #[error("send a Disblock token in the Authorization header")]
    MissingToken {
        resource: Resource,
        metadata_url: String,
    },
    #[error("this token is invalid, expired or revoked")]
    InvalidToken {
        resource: Resource,
        metadata_url: String,
    },
    #[error("this token lacks the `{}` permission", .0.as_str())]
    InsufficientScope(Scope),
    #[error("too many requests, try again in {0} s")]
    RateLimited(u64),
    #[error("internal error")]
    Database(#[from] sqlx::Error),
}

impl AccessError {
    /// The error's stable name, for programs.
    pub const fn code(&self) -> &'static str {
        match self {
            Self::MissingToken { .. } => "missing_token",
            Self::InvalidToken { .. } => "invalid_token",
            Self::InsufficientScope(_) => "insufficient_scope",
            Self::RateLimited(_) => "rate_limited",
            Self::Database(_) => "internal_error",
        }
    }

    /// Log the cause of the errors whose response does not tell it.
    pub fn log(&self) {
        if let Self::Database(error) = self {
            tracing::error!(%error, "database error");
        }
    }
}

impl IntoResponse for AccessError {
    fn into_response(self) -> Response {
        self.log();
        // The challenges of RFC 6750, with the metadata URL of RFC 9728 and the
        // scopes to ask for first.
        let first = |resource: &Resource| scope_names(resource.first_scopes()).join(" ");
        let (status, challenge) = match &self {
            Self::MissingToken {
                resource,
                metadata_url,
            } => (
                StatusCode::UNAUTHORIZED,
                Some(format!(
                    r#"Bearer resource_metadata="{metadata_url}", scope="{}""#,
                    first(resource)
                )),
            ),
            Self::InvalidToken {
                resource,
                metadata_url,
            } => (
                StatusCode::UNAUTHORIZED,
                Some(format!(
                    r#"Bearer error="invalid_token", resource_metadata="{metadata_url}", scope="{}""#,
                    first(resource)
                )),
            ),
            Self::InsufficientScope(scope) => (
                StatusCode::FORBIDDEN,
                Some(format!(
                    r#"Bearer error="insufficient_scope", scope="{}""#,
                    scope.as_str()
                )),
            ),
            Self::RateLimited(_) => (StatusCode::TOO_MANY_REQUESTS, None),
            Self::Database(_) => (StatusCode::INTERNAL_SERVER_ERROR, None),
        };
        let mut response = (
            status,
            Json(json!({ "error": self.to_string(), "code": self.code() })),
        )
            .into_response();
        let headers = response.headers_mut();
        if let Some(value) = challenge.and_then(|text| HeaderValue::from_str(&text).ok()) {
            headers.insert(header::WWW_AUTHENTICATE, value);
        }
        if let Self::RateLimited(seconds) = self {
            headers.insert(header::RETRY_AFTER, HeaderValue::from(seconds));
        }
        response
    }
}

impl FromRequestParts<AppState> for Access {
    type Rejection = AccessError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        Self::read(state, &parts.headers, Resource::Api).await
    }
}

/// The caller a token stands for, unless it is unknown, expired, issued for
/// another API than `resource`, or its account is banned.
async fn authenticate(
    db: &PgPool,
    token: &str,
    resource: &str,
) -> Result<Option<Access>, sqlx::Error> {
    let hash = hash_token(token);
    if token.starts_with(PERSONAL_TOKEN_PREFIX) {
        let Some(row) = sqlx::query!(
            "SELECT t.id, t.scopes, t.bot_ids, u.id AS user_id, u.username
             FROM personal_access_tokens t
             JOIN users u ON u.id = t.user_id
             WHERE t.token_hash = $1
               AND (t.expires_at IS NULL OR t.expires_at > now())
               AND u.banned_at IS NULL",
            hash,
        )
        .fetch_optional(db)
        .await?
        else {
            return Ok(None);
        };
        sqlx::query!(
            "UPDATE personal_access_tokens SET last_used_at = now()
             WHERE id = $1
               AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')",
            row.id,
        )
        .execute(db)
        .await?;
        return Ok(Some(Access {
            user_id: row.user_id,
            username: row.username,
            scopes: scopes_from_names(&row.scopes),
            bot_ids: row.bot_ids,
        }));
    }
    if token.starts_with(ACCESS_TOKEN_PREFIX) {
        let Some(row) = sqlx::query!(
            "SELECT g.id, g.scopes, g.bot_ids, u.id AS user_id, u.username
             FROM oauth_access_tokens t
             JOIN oauth_grants g ON g.id = t.grant_id
             JOIN users u ON u.id = g.user_id
             WHERE t.token_hash = $1
               AND t.expires_at > now()
               AND g.resource = $2
               AND u.banned_at IS NULL",
            hash,
            resource,
        )
        .fetch_optional(db)
        .await?
        else {
            return Ok(None);
        };
        sqlx::query!(
            "UPDATE oauth_grants SET last_used_at = now()
             WHERE id = $1
               AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')",
            row.id,
        )
        .execute(db)
        .await?;
        return Ok(Some(Access {
            user_id: row.user_id,
            username: row.username,
            scopes: scopes_from_names(&row.scopes),
            bot_ids: row.bot_ids,
        }));
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scope_names_round_trip() {
        for scope in Scope::ALL {
            assert_eq!(Scope::parse(scope.as_str()), Some(scope));
            assert_eq!(serde_json::json!(scope), scope.as_str());
        }
        assert_eq!(Scope::parse("bots:write"), None);
        assert_eq!(
            scopes_from_names(&["bots:read".to_owned(), "gone:scope".to_owned()]),
            [Scope::BotsRead]
        );
    }

    #[test]
    fn normalizes_scopes() {
        assert_eq!(
            normalized(vec![
                Scope::DeployProduction,
                Scope::BotsRead,
                Scope::DeployProduction
            ]),
            [Scope::BotsRead, Scope::DeployProduction]
        );
    }
}
