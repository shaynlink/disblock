//! The token endpoint: codes and refresh tokens against access tokens, and
//! their revocation (RFC 7009).

use axum::extract::State;
use axum::extract::rejection::FormRejection;
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::{Form, Json, Router, routing};
use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest as _, Sha256};
use sqlx::PgConnection;
use uuid::Uuid;

use super::Resource;
use crate::AppState;
use crate::access::{self, ACCESS_TOKEN_PREFIX, REFRESH_TOKEN_PREFIX};
use crate::ratelimit::constant_time_eq;

const ACCESS_TOKEN_SECONDS: i32 = 60 * 60;
/// An application left unused this long has to be authorized again.
const REFRESH_TOKEN_DAYS: i32 = 60;
/// Two processes of one application may renew with the same refresh token at
/// the same time. Later than this, a second use means that it was stolen.
const ROTATION_GRACE_SECONDS: i32 = 30;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/oauth/token", routing::post(exchange))
        .route("/oauth/revoke", routing::post(revoke))
}

#[derive(Debug, Deserialize)]
struct TokenRequest {
    grant_type: Option<String>,
    client_id: Option<String>,
    code: Option<String>,
    redirect_uri: Option<String>,
    code_verifier: Option<String>,
    refresh_token: Option<String>,
    resource: Option<String>,
}

#[derive(Debug, Serialize)]
struct TokenResponse {
    access_token: String,
    token_type: &'static str,
    expires_in: i32,
    refresh_token: String,
    scope: String,
}

/// The errors of RFC 6749, section 5.2.
#[derive(Debug)]
enum TokenError {
    InvalidRequest(&'static str),
    UnsupportedGrantType,
    /// The code or refresh token is unknown, expired, used or not this
    /// client's. Which one is not said.
    InvalidGrant,
    InvalidTarget,
    Database(sqlx::Error),
}

impl From<sqlx::Error> for TokenError {
    fn from(error: sqlx::Error) -> Self {
        Self::Database(error)
    }
}

impl IntoResponse for TokenError {
    fn into_response(self) -> Response {
        let (status, code, description) = match self {
            Self::InvalidRequest(description) => {
                (StatusCode::BAD_REQUEST, "invalid_request", description)
            }
            Self::UnsupportedGrantType => (
                StatusCode::BAD_REQUEST,
                "unsupported_grant_type",
                "use authorization_code or refresh_token",
            ),
            Self::InvalidGrant => (
                StatusCode::BAD_REQUEST,
                "invalid_grant",
                "this code or refresh token is not valid anymore, authorize the application again",
            ),
            Self::InvalidTarget => (
                StatusCode::BAD_REQUEST,
                "invalid_target",
                "this resource is not the authorized one",
            ),
            Self::Database(error) => {
                tracing::error!(%error, "database error");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "server_error",
                    "internal error",
                )
            }
        };
        not_stored((
            status,
            Json(json!({ "error": code, "error_description": description })),
        ))
    }
}

fn not_stored(response: impl IntoResponse) -> Response {
    let mut response = response.into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

async fn exchange(
    State(state): State<AppState>,
    form: Result<Form<TokenRequest>, FormRejection>,
) -> Result<Response, TokenError> {
    let Form(request) =
        form.map_err(|_| TokenError::InvalidRequest("send the parameters as a form, each once"))?;
    let tokens = match request.grant_type.as_deref() {
        Some("authorization_code") => exchange_code(&state, request).await?,
        Some("refresh_token") => refresh(&state, request).await?,
        Some(_) => return Err(TokenError::UnsupportedGrantType),
        None => return Err(TokenError::InvalidRequest("grant_type is required")),
    };
    Ok(not_stored(Json(tokens)))
}

async fn exchange_code(
    state: &AppState,
    request: TokenRequest,
) -> Result<TokenResponse, TokenError> {
    let (Some(code), Some(client_id), Some(verifier)) =
        (request.code, request.client_id, request.code_verifier)
    else {
        return Err(TokenError::InvalidRequest(
            "code, client_id and code_verifier are required",
        ));
    };
    let hash = access::hash_token(&code);
    let mut transaction = state.db.begin().await?;
    let row = sqlx::query!(
        r#"SELECT c.grant_id, c.redirect_uri, c.code_challenge,
                  c.used_at IS NOT NULL AS "used!", c.expires_at < now() AS "expired!",
                  g.client_id, g.resource, g.scopes, u.banned_at IS NOT NULL AS "banned!"
           FROM oauth_codes c
           JOIN oauth_grants g ON g.id = c.grant_id
           JOIN users u ON u.id = g.user_id
           WHERE c.code_hash = $1
           FOR UPDATE OF c"#,
        hash,
    )
    .fetch_optional(&mut *transaction)
    .await?
    .ok_or(TokenError::InvalidGrant)?;
    if row.used {
        // Someone else holds the code: end what it gave.
        revoke_grant(&mut transaction, row.grant_id).await?;
        transaction.commit().await?;
        return Err(TokenError::InvalidGrant);
    }
    let valid = !row.expired
        && !row.banned
        && row.client_id == client_id
        && request
            .redirect_uri
            .is_none_or(|redirect_uri| redirect_uri == row.redirect_uri)
        && verifies(&verifier, &row.code_challenge);
    if !valid {
        return Err(TokenError::InvalidGrant);
    }
    check_resource(
        request.resource.as_deref(),
        &row.resource,
        &state.config.public_url,
    )?;
    sqlx::query!(
        "UPDATE oauth_codes SET used_at = now() WHERE code_hash = $1",
        hash,
    )
    .execute(&mut *transaction)
    .await?;
    let tokens = issue(&mut transaction, row.grant_id, &row.scopes).await?;
    transaction.commit().await?;
    Ok(tokens)
}

async fn refresh(state: &AppState, request: TokenRequest) -> Result<TokenResponse, TokenError> {
    let (Some(token), Some(client_id)) = (request.refresh_token, request.client_id) else {
        return Err(TokenError::InvalidRequest(
            "refresh_token and client_id are required",
        ));
    };
    let hash = access::hash_token(&token);
    let mut transaction = state.db.begin().await?;
    let row = sqlx::query!(
        r#"SELECT r.grant_id, r.expires_at < now() AS "expired!",
                  COALESCE(r.rotated_at < now() - make_interval(secs => $2), false) AS "replayed!",
                  g.client_id, g.resource, g.scopes, u.banned_at IS NOT NULL AS "banned!"
           FROM oauth_refresh_tokens r
           JOIN oauth_grants g ON g.id = r.grant_id
           JOIN users u ON u.id = g.user_id
           WHERE r.token_hash = $1
           FOR UPDATE OF r"#,
        hash,
        f64::from(ROTATION_GRACE_SECONDS),
    )
    .fetch_optional(&mut *transaction)
    .await?
    .ok_or(TokenError::InvalidGrant)?;
    if row.replayed {
        tracing::warn!(grant = %row.grant_id, "refresh token used again, grant revoked");
        revoke_grant(&mut transaction, row.grant_id).await?;
        transaction.commit().await?;
        return Err(TokenError::InvalidGrant);
    }
    if row.expired || row.banned || row.client_id != client_id {
        return Err(TokenError::InvalidGrant);
    }
    check_resource(
        request.resource.as_deref(),
        &row.resource,
        &state.config.public_url,
    )?;
    sqlx::query!(
        "UPDATE oauth_refresh_tokens SET rotated_at = COALESCE(rotated_at, now())
         WHERE token_hash = $1",
        hash,
    )
    .execute(&mut *transaction)
    .await?;
    let tokens = issue(&mut transaction, row.grant_id, &row.scopes).await?;
    transaction.commit().await?;
    Ok(tokens)
}

/// Tokens stay bound to the resource the account authorized.
fn check_resource(
    asked: Option<&str>,
    authorized: &str,
    public_url: &str,
) -> Result<(), TokenError> {
    let same = |asked: &str| {
        Resource::named(asked, public_url)
            .is_some_and(|resource| resource.identifier(public_url) == authorized)
    };
    if asked.is_none_or(same) {
        Ok(())
    } else {
        Err(TokenError::InvalidTarget)
    }
}

/// PKCE with S256 (RFC 7636): the verifier hashes to the challenge.
fn verifies(verifier: &str, challenge: &str) -> bool {
    let digest = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    constant_time_eq(digest.as_bytes(), challenge.as_bytes())
}

async fn issue(
    connection: &mut PgConnection,
    grant_id: Uuid,
    scopes: &[String],
) -> Result<TokenResponse, sqlx::Error> {
    let access_token = access::new_token(ACCESS_TOKEN_PREFIX);
    let refresh_token = access::new_token(REFRESH_TOKEN_PREFIX);
    sqlx::query!(
        "INSERT INTO oauth_access_tokens (token_hash, grant_id, expires_at)
         VALUES ($1, $2, now() + make_interval(secs => $3))",
        access::hash_token(&access_token),
        grant_id,
        f64::from(ACCESS_TOKEN_SECONDS),
    )
    .execute(&mut *connection)
    .await?;
    sqlx::query!(
        "INSERT INTO oauth_refresh_tokens (token_hash, grant_id, expires_at)
         VALUES ($1, $2, now() + make_interval(days => $3))",
        access::hash_token(&refresh_token),
        grant_id,
        REFRESH_TOKEN_DAYS,
    )
    .execute(&mut *connection)
    .await?;
    Ok(TokenResponse {
        access_token,
        token_type: "Bearer",
        expires_in: ACCESS_TOKEN_SECONDS,
        refresh_token,
        scope: scopes.join(" "),
    })
}

async fn revoke_grant(connection: &mut PgConnection, grant_id: Uuid) -> Result<(), sqlx::Error> {
    sqlx::query!("DELETE FROM oauth_grants WHERE id = $1", grant_id)
        .execute(connection)
        .await?;
    Ok(())
}

#[derive(Debug, Deserialize)]
struct Revocation {
    token: Option<String>,
}

/// Holding a token is enough to revoke it. An unknown one is already revoked,
/// so the answer is the same.
async fn revoke(
    State(state): State<AppState>,
    form: Result<Form<Revocation>, FormRejection>,
) -> Result<StatusCode, TokenError> {
    let token = form
        .ok()
        .and_then(|Form(revocation)| revocation.token)
        .ok_or(TokenError::InvalidRequest("token is required"))?;
    let hash = access::hash_token(&token);
    sqlx::query!(
        "DELETE FROM oauth_grants
         WHERE id = (SELECT grant_id FROM oauth_refresh_tokens WHERE token_hash = $1)",
        hash,
    )
    .execute(&state.db)
    .await?;
    sqlx::query!(
        "DELETE FROM oauth_access_tokens WHERE token_hash = $1",
        hash
    )
    .execute(&state.db)
    .await?;
    Ok(StatusCode::OK)
}

#[cfg(test)]
mod tests {
    use super::verifies;

    #[test]
    fn verifies_the_example_of_rfc_7636() {
        let challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
        assert!(verifies(
            "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
            challenge
        ));
        assert!(!verifies("another verifier", challenge));
        assert!(!verifies(challenge, challenge));
    }
}
