//! Disblock as an OAuth 2.1 authorization server: applications ask an account
//! for access to the public API, the account chooses what it gives, and may
//! take it back.
//!
//! Every client is public, so PKCE is required and no client secret exists. A
//! client is known by its metadata document (its `client_id` is the document's
//! URL) or by dynamic registration (RFC 7591), kept for the clients that do not
//! publish one. Tokens are opaque: revoking a grant ends them at once.
//!
//! The authorization page is `/oauth/authorize` in the web app; its API is in
//! `consent`. The rest is served under `/api/oauth`, and the discovery
//! documents (RFC 8414 and RFC 9728) under `/.well-known`.

mod clients;
mod connections;
mod consent;
#[cfg(test)]
mod tests;
mod token;

use axum::extract::State;
use axum::http::{HeaderName, Method, header};
use axum::{Json, Router, routing};
use serde_json::{Value, json};
use sqlx::PgPool;
use tower_http::cors::{Any, CorsLayer};

use crate::AppState;
use crate::access::Scope;

const RESOURCE_METADATA_PATH: &str = "/.well-known/oauth-protected-resource/api/v1";

/// Clients registered through RFC 7591 that no grant uses are forgotten after
/// this long, as are the cached documents of the others.
const UNUSED_CLIENT_DAYS: i32 = 90;

/// The routes of the signed-in account, opened by its session.
pub fn account_routes() -> Router<AppState> {
    Router::new()
        .merge(consent::routes())
        .merge(connections::routes())
}

/// The routes applications call, without any cookie.
pub fn client_routes() -> Router<AppState> {
    Router::new()
        .merge(clients::routes())
        .merge(token::routes())
}

pub fn discovery_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/.well-known/oauth-authorization-server",
            routing::get(server_metadata),
        )
        .route(RESOURCE_METADATA_PATH, routing::get(resource_metadata))
}

/// Let applications running in a browser call the routes that read no cookie.
pub fn cors() -> CorsLayer {
    CorsLayer::new()
        .allow_origin(Any)
        .allow_methods([Method::GET, Method::POST])
        .allow_headers([
            header::AUTHORIZATION,
            header::CONTENT_TYPE,
            HeaderName::from_static("mcp-protocol-version"),
        ])
        .expose_headers([header::WWW_AUTHENTICATE, header::RETRY_AFTER])
}

/// The identifier of the public API, which tokens are issued for (RFC 8707).
pub fn api_resource(public_url: &str) -> String {
    format!("{public_url}/api/v1")
}

/// Where the API says which server issues its tokens.
pub fn resource_metadata_url(public_url: &str) -> String {
    format!("{public_url}{RESOURCE_METADATA_PATH}")
}

async fn server_metadata(State(state): State<AppState>) -> Json<Value> {
    let issuer = &state.config.public_url;
    Json(json!({
        "issuer": issuer,
        "authorization_endpoint": format!("{issuer}/oauth/authorize"),
        "token_endpoint": format!("{issuer}/api/oauth/token"),
        "registration_endpoint": format!("{issuer}/api/oauth/register"),
        "revocation_endpoint": format!("{issuer}/api/oauth/revoke"),
        "scopes_supported": Scope::ALL,
        "response_types_supported": ["code"],
        "response_modes_supported": ["query"],
        "grant_types_supported": ["authorization_code", "refresh_token"],
        "code_challenge_methods_supported": ["S256"],
        "token_endpoint_auth_methods_supported": ["none"],
        "revocation_endpoint_auth_methods_supported": ["none"],
        "client_id_metadata_document_supported": true,
        "authorization_response_iss_parameter_supported": true,
    }))
}

async fn resource_metadata(State(state): State<AppState>) -> Json<Value> {
    let issuer = &state.config.public_url;
    Json(json!({
        "resource": api_resource(issuer),
        "resource_name": "Disblock API",
        "authorization_servers": [issuer],
        "scopes_supported": Scope::ALL,
        "bearer_methods_supported": ["header"],
    }))
}

/// Drop what expired: codes, tokens, the grants no token can renew anymore,
/// and the clients nobody uses.
pub async fn delete_expired(db: &PgPool) -> Result<(), sqlx::Error> {
    sqlx::query!("DELETE FROM oauth_codes WHERE expires_at < now() - interval '1 hour'")
        .execute(db)
        .await?;
    sqlx::query!("DELETE FROM oauth_access_tokens WHERE expires_at < now()")
        .execute(db)
        .await?;
    sqlx::query!("DELETE FROM oauth_refresh_tokens WHERE expires_at < now()")
        .execute(db)
        .await?;
    // A grant younger than an hour may still wait for its code to be exchanged.
    sqlx::query!(
        "DELETE FROM oauth_grants g
         WHERE g.created_at < now() - interval '1 hour'
           AND NOT EXISTS (SELECT 1 FROM oauth_refresh_tokens r WHERE r.grant_id = g.id)
           AND NOT EXISTS (SELECT 1 FROM oauth_access_tokens a WHERE a.grant_id = g.id)"
    )
    .execute(db)
    .await?;
    sqlx::query!(
        "DELETE FROM oauth_clients c
         WHERE c.last_used_at < now() - make_interval(days => $1)
           AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id = c.id)",
        UNUSED_CLIENT_DAYS,
    )
    .execute(db)
    .await?;
    Ok(())
}
