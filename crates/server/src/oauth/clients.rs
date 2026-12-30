//! The applications: who they are, and where their users may be sent back.

use std::time::Duration;

use axum::extract::State;
use axum::extract::rejection::JsonRejection;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::{Json, Router, routing};
use reqwest::Url;
use serde::Deserialize;
use serde_json::json;
use sqlx::PgPool;
use thiserror::Error;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use disblock_program::French;
use disblock_runtime::outbound;

const METADATA_TIMEOUT: Duration = Duration::from_secs(5);
const MAX_METADATA_BYTES: usize = 64 * 1024;
const MAX_CLIENT_ID_LEN: usize = 500;
const MAX_REDIRECT_URIS: usize = 20;
const MAX_REDIRECT_URI_LEN: usize = 2_000;
const MAX_NAME_CHARS: usize = 80;

/// Disblock's own command line tool. It is part of the product, so it neither
/// registers nor publishes a document.
const CLI_CLIENT_ID: &str = "disblock-cli";

/// Schemes a browser gives a meaning of its own: a redirect there would run a
/// script or open a document instead of returning to an application.
const REFUSED_SCHEMES: [&str; 12] = [
    "about",
    "blob",
    "chrome",
    "data",
    "file",
    "filesystem",
    "ftp",
    "javascript",
    "vbscript",
    "view-source",
    "ws",
    "wss",
];

pub fn routes() -> Router<AppState> {
    Router::new().route("/oauth/register", routing::post(register))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Client {
    pub id: String,
    pub name: String,
    pub redirect_uris: Vec<String>,
}

impl Client {
    /// The command line tool, which listens on the user's own computer.
    fn cli() -> Self {
        Self {
            id: CLI_CLIENT_ID.to_owned(),
            name: "Disblock CLI".to_owned(),
            redirect_uris: vec!["http://127.0.0.1/callback".to_owned()],
        }
    }

    /// The site that vouches for the application: the host of its metadata
    /// document, or Disblock itself, at `public_url`, for its own tool. A
    /// registered client chose its name freely, so it has none.
    pub fn verified_host(&self, public_url: &str) -> Option<String> {
        let url = if self.id == CLI_CLIENT_ID {
            Url::parse(public_url).ok()?
        } else {
            metadata_url(&self.id).ok()?
        };
        url.host_str().map(str::to_owned)
    }

    pub fn allows_redirect(&self, presented: &str) -> bool {
        self.redirect_uris
            .iter()
            .any(|registered| redirect_matches(registered, presented))
    }
}

#[derive(Debug, Error)]
pub enum ClientError {
    #[error(
        "this application is not registered on Disblock, connect it again from the application"
    )]
    Unknown,
    #[error("the application's metadata document cannot be used: {0}")]
    Metadata(String),
    #[error("internal error")]
    Database(#[from] sqlx::Error),
}

impl French for ClientError {
    fn french(&self) -> String {
        match self {
            Self::Unknown => "cette application n'est pas enregistrée sur Disblock, reconnectez-la depuis l'application".to_owned(),
            Self::Metadata(reason) => {
                format!("le document de métadonnées de l'application est inutilisable : {reason}")
            }
            Self::Database(_) => "erreur interne".to_owned(),
        }
    }
}

/// The client a request names, reading its metadata document when it has one.
pub async fn resolve(state: &AppState, client_id: &str) -> Result<Client, ClientError> {
    if client_id == CLI_CLIENT_ID {
        let client = Client::cli();
        sqlx::query!(
            "INSERT INTO oauth_clients (id, name, redirect_uris) VALUES ($1, $2, $3)
             ON CONFLICT (id) DO UPDATE
             SET name = EXCLUDED.name, redirect_uris = EXCLUDED.redirect_uris,
                 last_used_at = now()",
            client.id,
            client.name,
            &client.redirect_uris,
        )
        .execute(&state.db)
        .await?;
        return Ok(client);
    }
    if client_id.starts_with("https://") {
        return resolve_metadata(state, client_id).await;
    }
    sqlx::query_as!(
        Client,
        "UPDATE oauth_clients SET last_used_at = now()
         WHERE id = $1 AND metadata_fetched_at IS NULL
         RETURNING id, name, redirect_uris",
        client_id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(ClientError::Unknown)
}

async fn resolve_metadata(state: &AppState, client_id: &str) -> Result<Client, ClientError> {
    let url = metadata_url(client_id)?;
    let cached = sqlx::query_as!(
        Client,
        "UPDATE oauth_clients SET last_used_at = now()
         WHERE id = $1 AND metadata_fetched_at > now() - interval '1 hour'
         RETURNING id, name, redirect_uris",
        client_id,
    )
    .fetch_optional(&state.db)
    .await?;
    if let Some(client) = cached {
        return Ok(client);
    }
    let document = fetch_metadata(state.runtime.outbound(), url).await?;
    let client = parse_metadata(client_id, &document)?;
    store_metadata_client(&state.db, &client).await?;
    Ok(client)
}

async fn store_metadata_client(db: &PgPool, client: &Client) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO oauth_clients (id, name, redirect_uris, metadata_fetched_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (id) DO UPDATE
         SET name = EXCLUDED.name, redirect_uris = EXCLUDED.redirect_uris,
             metadata_fetched_at = now(), last_used_at = now()",
        client.id,
        client.name,
        &client.redirect_uris,
    )
    .execute(db)
    .await?;
    Ok(())
}

/// The URL of a metadata document, if `client_id` is a valid one: HTTPS, with a
/// path, written exactly as it parses, and nothing that could hide its host.
fn metadata_url(client_id: &str) -> Result<Url, ClientError> {
    let invalid = || ClientError::Metadata("its URL is not valid".to_owned());
    if client_id.len() > MAX_CLIENT_ID_LEN {
        return Err(invalid());
    }
    let url = Url::parse(client_id).map_err(|_| invalid())?;
    let valid = url.scheme() == "https"
        && url.as_str() == client_id
        && url.path() != "/"
        && url.fragment().is_none()
        && url.username().is_empty()
        && url.password().is_none();
    if !valid {
        return Err(invalid());
    }
    let host = url.host_str().ok_or_else(invalid)?;
    outbound::check_host(host).map_err(|error| ClientError::Metadata(error.to_string()))?;
    Ok(url)
}

/// Read the document through the client of outbound requests, which reaches
/// public addresses only and follows no redirect.
async fn fetch_metadata(http: &reqwest::Client, url: Url) -> Result<Vec<u8>, ClientError> {
    let unreachable = |error: reqwest::Error| {
        tracing::info!(%error, "could not read an OAuth client's metadata document");
        ClientError::Metadata("it could not be read".to_owned())
    };
    let mut response = http
        .get(url)
        .header(reqwest::header::ACCEPT, "application/json")
        .timeout(METADATA_TIMEOUT)
        .send()
        .await
        .map_err(unreachable)?;
    if response.status() != StatusCode::OK {
        return Err(ClientError::Metadata(format!(
            "its site answered {}",
            response.status().as_u16()
        )));
    }
    let mut document = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(unreachable)? {
        if document.len() + chunk.len() > MAX_METADATA_BYTES {
            return Err(ClientError::Metadata("it is too large".to_owned()));
        }
        document.extend_from_slice(&chunk);
    }
    Ok(document)
}

#[derive(Deserialize)]
struct MetadataDocument {
    client_id: String,
    client_name: Option<String>,
    redirect_uris: Vec<String>,
}

fn parse_metadata(client_id: &str, document: &[u8]) -> Result<Client, ClientError> {
    let document: MetadataDocument = serde_json::from_slice(document)
        .map_err(|_| ClientError::Metadata("it is not a client description".to_owned()))?;
    if document.client_id != client_id {
        return Err(ClientError::Metadata(
            "it describes another client".to_owned(),
        ));
    }
    let redirect_uris = usable_redirects(document.redirect_uris)
        .ok_or_else(|| ClientError::Metadata("it has no usable redirect URI".to_owned()))?;
    let host = metadata_url(client_id)?
        .host_str()
        .unwrap_or_default()
        .to_owned();
    Ok(Client {
        id: client_id.to_owned(),
        name: display_name(document.client_name.as_deref()).unwrap_or(host),
        redirect_uris,
    })
}

#[derive(Deserialize)]
struct Registration {
    client_name: Option<String>,
    redirect_uris: Vec<String>,
}

/// Dynamic client registration (RFC 7591). Whatever the client asks for, it is
/// registered as a public one, which the response says.
async fn register(
    State(state): State<AppState>,
    body: Result<Json<Registration>, JsonRejection>,
) -> Response {
    let Ok(Json(registration)) = body else {
        return registration_error(
            "invalid_client_metadata",
            "send a JSON object with redirect_uris",
        );
    };
    if registration.redirect_uris.len() > MAX_REDIRECT_URIS
        || registration.redirect_uris.is_empty()
        || !registration
            .redirect_uris
            .iter()
            .all(|uri| is_valid_redirect(uri))
    {
        return registration_error(
            "invalid_redirect_uri",
            "redirect URIs use HTTPS, an application's own scheme, or HTTP on this computer",
        );
    }
    let client = Client {
        id: format!("disblock_client_{}", Uuid::new_v4().simple()),
        name: display_name(registration.client_name.as_deref())
            .unwrap_or_else(|| "Unnamed application".to_owned()),
        redirect_uris: registration.redirect_uris,
    };
    if let Err(error) = sqlx::query!(
        "INSERT INTO oauth_clients (id, name, redirect_uris) VALUES ($1, $2, $3)",
        client.id,
        client.name,
        &client.redirect_uris,
    )
    .execute(&state.db)
    .await
    {
        tracing::error!(%error, "could not register an OAuth client");
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": "server_error" })),
        )
            .into_response();
    }
    (
        StatusCode::CREATED,
        Json(json!({
            "client_id": client.id,
            "client_id_issued_at": OffsetDateTime::now_utc().unix_timestamp(),
            "client_name": client.name,
            "redirect_uris": client.redirect_uris,
            "token_endpoint_auth_method": "none",
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
        })),
    )
        .into_response()
}

fn registration_error(error: &str, description: &str) -> Response {
    (
        StatusCode::BAD_REQUEST,
        Json(json!({ "error": error, "error_description": description })),
    )
        .into_response()
}

/// A name safe to show on the authorization page: one line, without the
/// invisible characters that could reorder or hide text.
fn display_name(name: Option<&str>) -> Option<String> {
    let visible: String = name?
        .chars()
        .map(|c| if c.is_whitespace() { ' ' } else { c })
        .filter(|c| !c.is_control() && !is_invisible(*c))
        .collect();
    let words: Vec<&str> = visible.split_whitespace().collect();
    let name: String = words.join(" ").chars().take(MAX_NAME_CHARS).collect();
    (!name.is_empty()).then_some(name)
}

fn is_invisible(c: char) -> bool {
    matches!(
        c,
        '\u{ad}' | '\u{61c}' | '\u{180e}' | '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}'
            | '\u{2060}'..='\u{206f}' | '\u{feff}' | '\u{e0000}'..='\u{e007f}'
    )
}

fn usable_redirects(uris: Vec<String>) -> Option<Vec<String>> {
    let usable: Vec<String> = uris
        .into_iter()
        .filter(|uri| is_valid_redirect(uri))
        .take(MAX_REDIRECT_URIS)
        .collect();
    (!usable.is_empty()).then_some(usable)
}

/// Whether users may be sent back to `uri`: an HTTPS page, a program listening
/// on their own computer, or an installed application's scheme.
fn is_valid_redirect(uri: &str) -> bool {
    if uri.len() > MAX_REDIRECT_URI_LEN {
        return false;
    }
    let Ok(url) = Url::parse(uri) else {
        return false;
    };
    if url.fragment().is_some() || !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    match url.scheme() {
        "https" => true,
        "http" => is_loopback(&url),
        scheme => !REFUSED_SCHEMES.contains(&scheme),
    }
}

/// Whether the URL leads back to the user's own computer.
pub fn is_loopback(url: &Url) -> bool {
    matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))
}

/// Redirect URIs match exactly, except for the port of a program on the user's
/// computer, which it picks when it starts (RFC 8252, section 7.3).
fn redirect_matches(registered: &str, presented: &str) -> bool {
    if registered == presented {
        return true;
    }
    let (Ok(mut registered), Ok(mut presented)) = (Url::parse(registered), Url::parse(presented))
    else {
        return false;
    };
    let both_local = [&registered, &presented]
        .into_iter()
        .all(|url| url.scheme() == "http" && is_loopback(url));
    both_local
        && registered.set_port(None).is_ok()
        && presented.set_port(None).is_ok()
        && registered == presented
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_redirects_that_return_to_an_application() {
        for uri in [
            "https://claude.ai/api/mcp/auth_callback",
            "http://localhost:3118/callback",
            "http://127.0.0.1/callback",
            "http://[::1]:8000/",
            "cursor://anysphere.cursor-retrieval/oauth/callback",
            "com.example.app:/callback",
        ] {
            assert!(is_valid_redirect(uri), "{uri}");
        }
        for uri in [
            "http://example.com/callback",
            "javascript:alert(1)//",
            "JavaScript:alert(1)",
            "data:text/html,x",
            "https://example.com/callback#fragment",
            "https://user@example.com/callback",
            "http://localhost.example.com/callback",
            "/callback",
            "",
        ] {
            assert!(!is_valid_redirect(uri), "{uri}");
        }
    }

    #[test]
    fn matches_redirects_exactly_but_for_a_local_port() {
        let local = "http://localhost:3118/callback";
        assert!(redirect_matches(local, local));
        assert!(redirect_matches(local, "http://localhost:50123/callback"));
        assert!(redirect_matches(
            "http://127.0.0.1/callback",
            "http://127.0.0.1:50123/callback"
        ));
        assert!(!redirect_matches(local, "http://127.0.0.1:3118/callback"));
        assert!(!redirect_matches(local, "http://localhost:3118/other"));
        assert!(!redirect_matches(
            local,
            "http://localhost:3118/callback?x=1"
        ));
        assert!(!redirect_matches(
            local,
            "http://user@localhost:3118/callback"
        ));
        assert!(!redirect_matches(local, "http://localhost:3118/callback#x"));

        let site = "https://example.com/callback";
        assert!(redirect_matches(site, site));
        assert!(!redirect_matches(site, "https://example.com:8443/callback"));
        assert!(!redirect_matches(site, "https://example.com/callback/"));
        assert!(!redirect_matches(
            site,
            "https://example.com.evil.test/callback"
        ));
    }

    #[test]
    fn accepts_only_plain_public_metadata_urls() {
        assert!(metadata_url("https://example.com/client.json").is_ok());
        for url in [
            "https://example.com",
            "https://example.com/",
            "http://example.com/client.json",
            "https://example.com/client.json#x",
            "https://user:pass@example.com/client.json",
            "https://example.com/a/../client.json",
            "https://EXAMPLE.com/client.json",
            "https://localhost/client.json",
            "https://127.0.0.1/client.json",
            "https://169.254.169.254/latest",
            "https://db.internal/client.json",
        ] {
            assert!(metadata_url(url).is_err(), "{url}");
        }
    }

    #[test]
    fn reads_a_metadata_document() {
        let id = "https://example.com/client.json";
        let document = json!({
            "client_id": id,
            "client_name": "Example\u{202e}\n app",
            "redirect_uris": ["javascript:alert(1)", "http://localhost/callback"],
            "token_endpoint_auth_method": "none",
        });
        let client = parse_metadata(id, document.to_string().as_bytes()).expect("client");
        assert_eq!(client.name, "Example app");
        assert_eq!(client.redirect_uris, ["http://localhost/callback"]);
        assert_eq!(
            client.verified_host("https://disblock.test").as_deref(),
            Some("example.com")
        );

        let other =
            json!({ "client_id": "https://evil.test/c", "redirect_uris": ["https://a.test/"] });
        assert!(parse_metadata(id, other.to_string().as_bytes()).is_err());
        let unusable = json!({ "client_id": id, "redirect_uris": ["http://a.test/"] });
        assert!(parse_metadata(id, unusable.to_string().as_bytes()).is_err());
        assert!(parse_metadata(id, b"<html>").is_err());
    }

    /// A site serving `answer` on this computer, which the client of outbound
    /// requests would refuse: these tests read it with a plain one.
    async fn serve(answer: impl IntoResponse + Clone + Send + Sync + 'static) -> Url {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("listener");
        let address = listener.local_addr().expect("address");
        let site = Router::new().route(
            "/client.json",
            routing::get(move || std::future::ready(answer.clone())),
        );
        tokio::spawn(async move { axum::serve(listener, site).await });
        Url::parse(&format!("http://{address}/client.json")).expect("url")
    }

    #[tokio::test]
    async fn fetches_a_metadata_document_of_a_reasonable_size() {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let http = reqwest::Client::new();
        let url = serve("{}").await;
        assert_eq!(fetch_metadata(&http, url).await.expect("document"), b"{}");

        let too_large = serve("x".repeat(MAX_METADATA_BYTES + 1)).await;
        assert!(fetch_metadata(&http, too_large).await.is_err());
        let missing = serve(StatusCode::NOT_FOUND).await;
        assert!(fetch_metadata(&http, missing).await.is_err());
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn keeps_a_metadata_client_for_an_hour(db: PgPool) {
        let (state, _log_writer) = crate::tests::test_state(db.clone());
        let id = "https://example.invalid/client.json";
        let client = Client {
            id: id.to_owned(),
            name: "Example".to_owned(),
            redirect_uris: vec!["https://example.invalid/callback".to_owned()],
        };
        store_metadata_client(&db, &client).await.expect("stored");
        assert_eq!(resolve(&state, id).await.expect("cached"), client);

        sqlx::query!("UPDATE oauth_clients SET metadata_fetched_at = now() - interval '2 hours'")
            .execute(&db)
            .await
            .expect("age");
        assert!(matches!(
            resolve(&state, id).await,
            Err(ClientError::Metadata(_))
        ));
    }
}
