//! The authorization page's API: what an application asks for, then the
//! account's answer. Both requests carry the query string the application sent
//! its user with, which is checked again each time.

use axum::extract::rejection::QueryRejection;
use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::{Json, Router, routing};
use reqwest::Url;
use serde::{Deserialize, Serialize};
use serde_json::json;
use uuid::Uuid;

use super::Resource;
use super::clients::{self, Client, ClientError};
use crate::AppState;
use crate::access::{self, DEFAULT_SCOPES, Scope};
use crate::auth::CurrentUser;
use disblock_core::error::ApiError;
use disblock_program::{Bilingual, French};

/// Codes are exchanged as soon as the application receives them.
const CODE_SECONDS: i32 = 60;
const CODE_PREFIX: &str = "disblock_ac_";
/// The length of a SHA-256 digest in unpadded base64url.
const CHALLENGE_LEN: usize = 43;

pub fn routes() -> Router<AppState> {
    Router::new().route("/oauth/authorization", routing::get(review).post(decide))
}

#[derive(Debug, Deserialize)]
struct AuthorizationQuery {
    client_id: Option<String>,
    redirect_uri: Option<String>,
    response_type: Option<String>,
    scope: Option<String>,
    state: Option<String>,
    code_challenge: Option<String>,
    code_challenge_method: Option<String>,
    resource: Option<String>,
}

/// A request that may be shown to the account and approved.
#[derive(Debug)]
struct AuthorizationRequest {
    client: Client,
    redirect: Redirect,
    scopes: Vec<Scope>,
    code_challenge: String,
    resource: String,
}

/// Where the answer goes: one of the client's redirect URIs.
#[derive(Debug, Clone)]
struct Redirect {
    uri: Url,
    /// The URI as the application wrote it, which it repeats to get its token.
    raw: String,
    state: Option<String>,
    issuer: String,
}

impl Redirect {
    fn with(&self, parameters: &[(&str, &str)]) -> String {
        let mut uri = self.uri.clone();
        {
            let mut query = uri.query_pairs_mut();
            query.extend_pairs(parameters);
            if let Some(state) = &self.state {
                query.append_pair("state", state);
            }
            // Lets the application check who answered (RFC 9207).
            query.append_pair("iss", &self.issuer);
        }
        uri.into()
    }
}

#[derive(Debug)]
enum ConsentError {
    /// The application or its redirect URI is not trusted: nothing goes back.
    Refused(ApiError),
    /// The application made a mistake, which the page offers to report to it.
    /// The user is never sent there without a click: the link that brought
    /// them could come from anyone.
    Invalid {
        code: &'static str,
        message: &'static str,
        /// The page tells the user in their language; the application gets the English.
        french: &'static str,
        redirect: Box<Redirect>,
    },
}

impl<E: Into<ApiError>> From<E> for ConsentError {
    fn from(error: E) -> Self {
        Self::Refused(error.into())
    }
}

impl From<ClientError> for ApiError {
    fn from(error: ClientError) -> Self {
        match error {
            ClientError::Database(error) => Self::Database(error),
            ClientError::Unknown | ClientError::Metadata(_) => Self::BadRequest(error.bilingual()),
        }
    }
}

impl IntoResponse for ConsentError {
    fn into_response(self) -> Response {
        match self {
            Self::Refused(error) => error.into_response(),
            Self::Invalid {
                code,
                message,
                french,
                redirect,
            } => (
                StatusCode::BAD_REQUEST,
                Json(json!({
                    "error": message,
                    "error_fr": french,
                    "code": code,
                    "redirect_to": redirect.with(&[
                        ("error", code),
                        ("error_description", message),
                    ]),
                })),
            )
                .into_response(),
        }
    }
}

type AuthorizationParameters = Result<Query<AuthorizationQuery>, QueryRejection>;

async fn validate(
    state: &AppState,
    query: AuthorizationParameters,
) -> Result<AuthorizationRequest, ConsentError> {
    let refused =
        |en: &str, fr: &str| ConsentError::Refused(ApiError::BadRequest(Bilingual::new(en, fr)));
    let Query(query) = query.map_err(|_| {
        refused(
            "this authorization link is malformed",
            "ce lien d'autorisation est mal formé",
        )
    })?;
    let client_id = query.client_id.ok_or_else(|| {
        refused(
            "this authorization link names no application",
            "ce lien d'autorisation ne nomme aucune application",
        )
    })?;
    let client = clients::resolve(state, &client_id)
        .await
        .map_err(|error| ConsentError::Refused(error.into()))?;
    let raw = query
        .redirect_uri
        .filter(|uri| client.allows_redirect(uri))
        .ok_or_else(|| {
            refused(
                "this authorization link leads to an address the application did not register",
                "ce lien d'autorisation mène à une adresse que l'application n'a pas déclarée",
            )
        })?;
    let uri = Url::parse(&raw).map_err(|_| {
        refused(
            "this authorization link is malformed",
            "ce lien d'autorisation est mal formé",
        )
    })?;
    let redirect = Redirect {
        uri,
        raw,
        state: query.state,
        issuer: state.config.public_url.clone(),
    };
    let invalid = |code, message, french| ConsentError::Invalid {
        code,
        message,
        french,
        redirect: Box::new(redirect.clone()),
    };

    if query.response_type.as_deref() != Some("code") {
        return Err(invalid(
            "unsupported_response_type",
            "response_type must be code",
            "response_type doit être code",
        ));
    }
    let code_challenge = query
        .code_challenge
        .filter(|challenge| is_challenge(challenge))
        .filter(|_| query.code_challenge_method.as_deref() == Some("S256"))
        .ok_or_else(|| {
            invalid(
                "invalid_request",
                "a PKCE code_challenge with the S256 method is required",
                "un code_challenge PKCE avec la méthode S256 est obligatoire",
            )
        })?;
    let public_url = &state.config.public_url;
    let resource = match query.resource.as_deref() {
        None => Resource::Api,
        Some(asked) => Resource::named(asked, public_url).ok_or_else(|| {
            invalid(
                "invalid_target",
                "this resource does not exist on Disblock",
                "cette ressource n'existe pas sur Disblock",
            )
        })?,
    };
    let scopes = match query.scope.as_deref().map(str::trim) {
        None | Some("") => DEFAULT_SCOPES.to_vec(),
        // Scopes of other servers are left out, as RFC 6749 allows: the token
        // response says what was granted.
        Some(names) => {
            access::normalized(names.split_whitespace().filter_map(Scope::parse).collect())
        }
    };
    if scopes.is_empty() {
        return Err(invalid(
            "invalid_scope",
            "none of these scopes exists on Disblock",
            "aucune de ces permissions n'existe sur Disblock",
        ));
    }
    Ok(AuthorizationRequest {
        client,
        redirect,
        scopes,
        code_challenge,
        resource: resource.identifier(public_url),
    })
}

fn is_challenge(value: &str) -> bool {
    value.len() == CHALLENGE_LEN
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

/// What the page shows before the account answers.
#[derive(Debug, Serialize)]
struct Review {
    client_name: String,
    /// The site that vouches for the application, if one does.
    client_host: Option<String>,
    /// Where the answer goes: a site's host, an application's scheme, or
    /// `null` for a program on the user's computer.
    returns_to: Option<String>,
    scopes: Vec<Scope>,
    username: String,
}

async fn review(
    State(state): State<AppState>,
    user: CurrentUser,
    query: AuthorizationParameters,
) -> Result<Json<Review>, ConsentError> {
    let request = validate(&state, query).await?;
    let uri = &request.redirect.uri;
    let returns_to = match uri.scheme() {
        "https" => uri.host_str().map(str::to_owned),
        "http" => None,
        scheme => Some(format!("{scheme}:")),
    };
    Ok(Json(Review {
        client_host: request.client.verified_host(&state.config.public_url),
        client_name: request.client.name,
        returns_to,
        scopes: request.scopes,
        username: user.username,
    }))
}

#[derive(Debug, Deserialize)]
struct Decision {
    approved: bool,
    #[serde(default)]
    scopes: Vec<Scope>,
    bot_ids: Option<Vec<Uuid>>,
}

#[derive(Debug, Serialize)]
struct Answer {
    redirect_to: String,
}

async fn decide(
    State(state): State<AppState>,
    user: CurrentUser,
    query: AuthorizationParameters,
    Json(decision): Json<Decision>,
) -> Result<Json<Answer>, ConsentError> {
    let request = validate(&state, query).await?;
    if !decision.approved {
        return Ok(Json(Answer {
            redirect_to: request.redirect.with(&[
                ("error", "access_denied"),
                ("error_description", "the account refused the access"),
            ]),
        }));
    }
    let scopes = access::normalized(decision.scopes);
    if scopes.is_empty() || !scopes.iter().all(|scope| request.scopes.contains(scope)) {
        return Err(ConsentError::Refused(ApiError::BadRequest(Bilingual::new(
            "choose at least one of the permissions the application asks for",
            "choisissez au moins une des permissions que l'application demande",
        ))));
    }
    let bot_ids = access::owned_bots(&state.db, user.id, decision.bot_ids).await?;

    let code = access::new_token(CODE_PREFIX);
    let grant_id = Uuid::new_v4();
    let mut transaction = state.db.begin().await?;
    sqlx::query!(
        "INSERT INTO oauth_grants (id, user_id, client_id, scopes, bot_ids, resource)
         VALUES ($1, $2, $3, $4, $5, $6)",
        grant_id,
        user.id,
        request.client.id,
        &access::scope_names(&scopes),
        bot_ids.as_deref(),
        request.resource,
    )
    .execute(&mut *transaction)
    .await?;
    sqlx::query!(
        "INSERT INTO oauth_codes (code_hash, grant_id, redirect_uri, code_challenge, expires_at)
         VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5))",
        access::hash_token(&code),
        grant_id,
        request.redirect.raw,
        request.code_challenge,
        f64::from(CODE_SECONDS),
    )
    .execute(&mut *transaction)
    .await?;
    transaction.commit().await?;

    state.posthog.capture(
        "oauth_app_authorized",
        user.id,
        json!({
            "client": request.client.name,
            "scopes": scopes,
            "limited_to_bots": bot_ids.is_some(),
        }),
    );
    Ok(Json(Answer {
        redirect_to: request.redirect.with(&[("code", &code)]),
    }))
}
