//! "Sign in with Discord" (`OAuth2` authorization code flow) and cookie sessions.

use axum::extract::{FromRequestParts, Query, State};
use axum::http::request::Parts;
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Redirect, Response};
use axum::{Json, Router, routing};
use axum_extra::extract::CookieJar;
use axum_extra::extract::cookie::{Cookie, SameSite};
use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::{Deserialize, Serialize};
use sha2::{Digest as _, Sha256};
use time::Duration;
use uuid::Uuid;

use crate::AppState;
use crate::error::ApiError;
use crate::guards;
use crate::referrals::{self, SignupAttribution};

const SESSION_COOKIE: &str = "disblock_session";
const STATE_COOKIE: &str = "disblock_oauth_state";
const ATTRIBUTION_COOKIE: &str = "disblock_attribution";
const SESSION_DAYS: i64 = 30;
const DISCORD_API: &str = "https://discord.com/api/v10";

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/auth/login", routing::get(login))
        .route("/auth/callback", routing::get(callback))
        .route("/auth/logout", routing::post(logout))
        .route("/account/export", routing::get(export_account))
        .route("/account", routing::delete(delete_account))
        .route("/me", routing::get(me))
}

/// The signed-in user, extracted from the session cookie.
#[derive(Debug, Clone, Serialize)]
pub struct CurrentUser {
    pub id: Uuid,
    pub discord_id: String,
    pub username: String,
    pub avatar: Option<String>,
}

impl FromRequestParts<AppState> for CurrentUser {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let jar = CookieJar::from_headers(&parts.headers);
        let token = jar.get(SESSION_COOKIE).ok_or(ApiError::Unauthorized)?;
        let hash = hash_token(token.value());

        sqlx::query_as!(
            CurrentUser,
            r#"SELECT u.id, u.discord_id, u.username, u.avatar
               FROM sessions s JOIN users u ON u.id = s.user_id
               WHERE s.token_hash = $1 AND s.expires_at > now() AND u.banned_at IS NULL"#,
            hash,
        )
        .fetch_optional(&state.db)
        .await?
        .ok_or(ApiError::Unauthorized)
    }
}

/// The signed-in user and their place on the waiting list.
#[derive(Debug, Serialize)]
struct Me {
    #[serde(flatten)]
    user: CurrentUser,
    admitted: bool,
    /// 1 for the next account let in; absent once admitted.
    waitlist_position: Option<i64>,
}

async fn me(State(state): State<AppState>, user: CurrentUser) -> Result<Json<Me>, ApiError> {
    let waitlist_position = guards::waitlist_position(&state.db, user.id).await?;
    Ok(Json(Me {
        user,
        admitted: waitlist_position.is_none(),
        waitlist_position,
    }))
}

/// Data portability export. Deliberately excludes encrypted bot tokens and reusable secrets:
/// they are credentials, never returned to browsers, and cannot be safely exported.
async fn export_account(
    State(state): State<AppState>,
    user: CurrentUser,
) -> Result<Response, ApiError> {
    let data = sqlx::query_scalar!(
        r#"SELECT jsonb_build_object(
             'format', 'disblock-account-export-v1',
             'exported_at', now(),
             'account', jsonb_build_object(
                'discord_id', u.discord_id, 'username', u.username, 'avatar', u.avatar,
                'created_at', u.created_at, 'updated_at', u.updated_at
             ),
             'bots', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                   'id', b.id, 'application_id', b.application_id, 'name', b.name,
                   'avatar', b.avatar, 'enabled', b.enabled, 'status', pe.status,
                   'status_detail', pe.status_detail, 'workspace', b.workspace, 'program', pv.program,
                   'created_at', b.created_at, 'updated_at', b.updated_at,
                   'executions', COALESCE((
                     SELECT jsonb_agg(jsonb_build_object(
                       'trigger', e.trigger, 'success', e.success, 'error', e.error,
                       'duration_ms', e.duration_ms, 'created_at', e.created_at
                     ) ORDER BY e.created_at)
                     FROM executions e WHERE e.bot_id = b.id
                   ), '[]'::jsonb),
                   'variables', COALESCE((
                     SELECT jsonb_agg(jsonb_build_object(
                       'guild_id', v.guild_id, 'user_id', v.user_id, 'scope', v.scope, 'name', v.name,
                       'value', v.value, 'expires_at', v.expires_at, 'updated_at', v.updated_at
                     ) ORDER BY v.guild_id, v.user_id, v.name)
                     FROM bot_variables v WHERE v.bot_id = b.id
                   ), '[]'::jsonb)
                ) ORDER BY b.created_at)
                FROM bots b
                LEFT JOIN bot_environments pe ON pe.bot_id = b.id AND pe.slug = 'production'
                LEFT JOIN bot_versions pv ON pv.id = pe.deployed_version_id
                WHERE b.owner_id = u.id
             ), '[]'::jsonb),
             'credits', jsonb_build_object(
                'balance_cents', COALESCE((
                  SELECT w.balance_cents FROM credit_wallets w WHERE w.user_id = u.id
                ), 0),
                'ledger', COALESCE((
                  SELECT jsonb_agg(jsonb_build_object(
                    'delta_cents', l.delta_cents, 'reason', l.reason, 'bot_id', l.bot_id,
                    'executions', l.executions, 'created_at', l.created_at
                  ) ORDER BY l.created_at, l.id)
                  FROM credit_ledger l WHERE l.user_id = u.id
                ), '[]'::jsonb)
             )
           ) AS "data!" FROM users u WHERE u.id = $1"#,
        user.id,
    )
    .fetch_one(&state.db)
    .await?;
    let mut response = Json(data).into_response();
    response.headers_mut().insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_static("attachment; filename=disblock-account-export.json"),
    );
    Ok(response)
}

#[derive(Deserialize)]
struct DeleteAccount {
    confirmation: String,
}

async fn delete_account(
    State(state): State<AppState>,
    jar: CookieJar,
    user: CurrentUser,
    Json(body): Json<DeleteAccount>,
) -> Result<Response, ApiError> {
    if body.confirmation != "DELETE" {
        return Err(ApiError::BadRequest(
            "type DELETE to confirm account deletion".to_owned(),
        ));
    }

    let bot_ids = sqlx::query_scalar!("SELECT id FROM bots WHERE owner_id = $1", user.id)
        .fetch_all(&state.db)
        .await?;
    for bot_id in bot_ids {
        state.runtime.stop_bot(bot_id).await;
        if let Err(error) = state.runtime.clear_commands(bot_id).await {
            tracing::warn!(bot = %bot_id, %error, "could not remove commands during account deletion");
        }
    }

    crate::billing::delete_customer(&state, user.id).await?;
    sqlx::query!("DELETE FROM users WHERE id = $1", user.id)
        .execute(&state.db)
        .await?;
    state.runtime.interaction_keys().invalidate();
    let jar = jar.remove(Cookie::build(SESSION_COOKIE).path("/"));
    Ok((jar, StatusCode::NO_CONTENT).into_response())
}

#[derive(Deserialize)]
struct LoginQuery {
    #[serde(rename = "ref")]
    ref_code: Option<String>,
    campaign: Option<String>,
    utm_source: Option<String>,
    utm_medium: Option<String>,
    utm_campaign: Option<String>,
    utm_term: Option<String>,
    utm_content: Option<String>,
    landing_path: Option<String>,
    referrer: Option<String>,
}

async fn login(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(query): Query<LoginQuery>,
) -> Response {
    let oauth_state = random_token();
    let authorize = reqwest::Url::parse_with_params(
        "https://discord.com/oauth2/authorize",
        [
            ("response_type", "code"),
            ("client_id", state.config.discord_client_id.as_str()),
            ("scope", "identify"),
            ("redirect_uri", state.config.oauth_redirect_uri().as_str()),
            ("state", oauth_state.as_str()),
            ("prompt", "none"),
        ],
    )
    .expect("static authorize URL is valid");

    let cookie = Cookie::build((STATE_COOKIE, oauth_state))
        .path("/api/auth")
        .http_only(true)
        .secure(state.config.secure_cookies())
        .same_site(SameSite::Lax)
        .max_age(Duration::minutes(10));
    let mut jar = jar.add(cookie);

    let attribution = SignupAttribution {
        ref_code: query.ref_code,
        campaign_slug: query.campaign,
        source: query.utm_source,
        medium: query.utm_medium,
        campaign: query.utm_campaign,
        term: query.utm_term,
        content: query.utm_content,
        referrer: query.referrer,
        landing_path: query.landing_path,
    }
    .sanitized();
    if attribution.has_any()
        && let Ok(encoded) = serde_json::to_vec(&attribution)
    {
        let attr_cookie = Cookie::build((ATTRIBUTION_COOKIE, URL_SAFE_NO_PAD.encode(encoded)))
            .path("/api/auth")
            .http_only(true)
            .secure(state.config.secure_cookies())
            .same_site(SameSite::Lax)
            .max_age(Duration::minutes(10));
        jar = jar.add(attr_cookie);
    }

    (jar, Redirect::to(authorize.as_str())).into_response()
}

#[derive(Deserialize)]
struct CallbackQuery {
    code: Option<String>,
    state: Option<String>,
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
}

#[derive(Deserialize)]
struct DiscordUser {
    id: String,
    username: String,
    global_name: Option<String>,
    avatar: Option<String>,
}

async fn callback(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(query): Query<CallbackQuery>,
) -> Result<Response, ApiError> {
    let expected_state = jar
        .get(STATE_COOKIE)
        .map(|cookie| cookie.value().to_owned());
    let attribution = jar
        .get(ATTRIBUTION_COOKIE)
        .and_then(|cookie| URL_SAFE_NO_PAD.decode(cookie.value()).ok())
        .and_then(|bytes| serde_json::from_slice::<SignupAttribution>(&bytes).ok())
        .unwrap_or_default();
    let jar = jar
        .remove(Cookie::build(STATE_COOKIE).path("/api/auth"))
        .remove(Cookie::build(ATTRIBUTION_COOKIE).path("/api/auth"));

    let (Some(code), Some(returned_state), Some(expected_state)) =
        (query.code, query.state, expected_state)
    else {
        // The user cancelled on Discord, or the state cookie expired.
        return Ok((jar, Redirect::to("/?login=cancelled")).into_response());
    };
    if returned_state != expected_state {
        return Err(ApiError::BadRequest(
            "sign in expired, please try again".to_owned(),
        ));
    }

    let discord_user = fetch_discord_user(&state, &code).await?;
    // A new account is let in straight away only while the Free capacity has
    // room; otherwise it joins the waiting list. Existing accounts keep their
    // place, and banned accounts cannot sign back in.
    let display_name = discord_user
        .global_name
        .unwrap_or_else(|| discord_user.username.clone());
    let mut transaction = state.db.begin().await?;
    let existing = sqlx::query!(
        "SELECT banned_at FROM users WHERE discord_id = $1 FOR UPDATE",
        discord_user.id,
    )
    .fetch_optional(&mut *transaction)
    .await?;
    if existing.as_ref().is_some_and(|row| row.banned_at.is_some()) {
        return Err(ApiError::Forbidden(
            "this account has been suspended by Disblock".to_owned(),
        ));
    }
    let admit = if existing.is_none() {
        guards::lock_admissions(&mut transaction).await?;
        guards::admits_new_account(&mut transaction).await?
    } else {
        false
    };
    // `xmax = 0` holds for a row this statement inserted, not for one it
    // updated: a concurrent first sign-in of the same account counts once.
    let account = sqlx::query!(
        r#"INSERT INTO users (id, discord_id, username, avatar, admitted_at)
           VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN now() END)
           ON CONFLICT (discord_id) DO UPDATE
           SET username = EXCLUDED.username, avatar = EXCLUDED.avatar, updated_at = now()
           RETURNING id, (xmax = 0) AS "created!""#,
        Uuid::new_v4(),
        discord_user.id,
        display_name,
        discord_user.avatar,
        admit,
    )
    .fetch_one(&mut *transaction)
    .await?;
    transaction.commit().await?;
    let user_id = account.id;
    let is_new_user = account.created;

    if is_new_user {
        if attribution.has_any()
            && let Err(error) = referrals::apply_signup_attribution(
                &state.db,
                user_id,
                &discord_user.id,
                &attribution,
            )
            .await
        {
            tracing::warn!(user = %user_id, %error, "failed to record signup attribution");
        }
        state.posthog.identify(
            user_id,
            serde_json::json!({
                "discord_id": discord_user.id,
                "username": display_name,
                "admitted": admit,
                "signup_source": attribution.source,
                "signup_campaign": attribution.campaign,
                "campaign_slug": attribution.campaign_slug,
            }),
        );
        state.posthog.capture(
            "user_signed_up",
            user_id,
            serde_json::json!({
                "admitted": admit,
                "waitlisted": !admit,
                "referred": attribution.ref_code.is_some(),
                "utm_source": attribution.source,
                "utm_medium": attribution.medium,
                "utm_campaign": attribution.campaign,
                "campaign_slug": attribution.campaign_slug,
                "landing_path": attribution.landing_path,
            }),
        );
    }

    let token = random_token();
    sqlx::query!(
        "INSERT INTO sessions (token_hash, user_id, expires_at)
         VALUES ($1, $2, now() + make_interval(days => $3))",
        hash_token(&token),
        user_id,
        i32::try_from(SESSION_DAYS).expect("session length fits in i32"),
    )
    .execute(&state.db)
    .await?;

    let cookie = Cookie::build((SESSION_COOKIE, token))
        .path("/")
        .http_only(true)
        .secure(state.config.secure_cookies())
        .same_site(SameSite::Lax)
        .max_age(Duration::days(SESSION_DAYS));

    // The marker tells the web app a session now exists: its landing asks for
    // the user only then, instead of sending every visitor's `/api/me` to a 401.
    Ok((jar.add(cookie), Redirect::to("/?signed_in=1")).into_response())
}

async fn fetch_discord_user(state: &AppState, code: &str) -> Result<DiscordUser, ApiError> {
    let redirect_uri = state.config.oauth_redirect_uri();
    let token: TokenResponse = state
        .http
        .post(format!("{DISCORD_API}/oauth2/token"))
        .basic_auth(
            &state.config.discord_client_id,
            Some(&state.config.discord_client_secret),
        )
        .form(&[
            ("grant_type", "authorization_code"),
            ("code", code),
            ("redirect_uri", redirect_uri.as_str()),
        ])
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|error| ApiError::Discord(format!("oauth token exchange: {error}")))?
        .json()
        .await
        .map_err(|error| ApiError::Discord(format!("oauth token body: {error}")))?;

    state
        .http
        .get(format!("{DISCORD_API}/users/@me"))
        .bearer_auth(token.access_token)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|error| ApiError::Discord(format!("fetch user: {error}")))?
        .json()
        .await
        .map_err(|error| ApiError::Discord(format!("user body: {error}")))
}

async fn logout(State(state): State<AppState>, jar: CookieJar) -> Result<Response, ApiError> {
    if let Some(cookie) = jar.get(SESSION_COOKIE) {
        sqlx::query!(
            "DELETE FROM sessions WHERE token_hash = $1",
            hash_token(cookie.value())
        )
        .execute(&state.db)
        .await?;
    }
    let jar = jar.remove(Cookie::build(SESSION_COOKIE).path("/"));
    Ok((jar, StatusCode::NO_CONTENT).into_response())
}

fn random_token() -> String {
    let mut bytes = [0_u8; 32];
    rand::fill(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

fn hash_token(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}
