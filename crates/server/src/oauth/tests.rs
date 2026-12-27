//! The authorization flow and the public API, over HTTP.

use std::net::SocketAddr;

use reqwest::{Method, RequestBuilder, StatusCode, Url};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

use crate::AppState;
use crate::access::hash_token;
use crate::tests::{spawn_public, test_state};
use disblock_core::plans::Plan;

const REDIRECT: &str = "http://localhost:3118/callback";
/// The verifier and challenge of RFC 7636, appendix B.
const VERIFIER: &str = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE: &str = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const ISSUER: &str = "http://localhost:5173";

struct Harness {
    state: AppState,
    address: SocketAddr,
    user: Uuid,
    session: String,
}

impl Harness {
    async fn new(db: &PgPool) -> Self {
        let (state, _log_writer) = test_state(db.clone());
        let address = spawn_public(state.clone()).await;
        let (user, session) = insert_account(db, "1001").await;
        Self {
            state,
            address,
            user,
            session,
        }
    }

    fn call(&self, method: Method, path: &str) -> RequestBuilder {
        self.state
            .http
            .request(method, format!("http://{}{path}", self.address))
    }

    fn as_user(&self, method: Method, path: &str) -> RequestBuilder {
        self.call(method, path)
            .header("cookie", format!("disblock_session={}", self.session))
    }

    async fn status_with(&self, token: &str, path: &str) -> StatusCode {
        self.call(Method::GET, path)
            .bearer_auth(token)
            .send()
            .await
            .expect("response")
            .status()
    }

    async fn register(&self) -> String {
        let response = self
            .call(Method::POST, "/api/oauth/register")
            .json(&json!({ "client_name": "Test app", "redirect_uris": [REDIRECT] }))
            .send()
            .await
            .expect("registration");
        assert_eq!(response.status(), StatusCode::CREATED);
        let body: Value = response.json().await.expect("registration body");
        assert_eq!(body["token_endpoint_auth_method"], "none");
        body["client_id"].as_str().expect("client id").to_owned()
    }

    /// Approve the application and return the code it receives.
    async fn approve(&self, client_id: &str, scopes: &[&str], bots: Option<&[Uuid]>) -> String {
        self.approve_for(&authorization(client_id, &scopes.join(" ")), scopes, bots)
            .await
    }

    async fn approve_for(&self, path: &str, scopes: &[&str], bots: Option<&[Uuid]>) -> String {
        let response = self
            .as_user(Method::POST, path)
            .json(&json!({ "approved": true, "scopes": scopes, "bot_ids": bots }))
            .send()
            .await
            .expect("approval");
        assert_eq!(response.status(), StatusCode::OK);
        let answer: Value = response.json().await.expect("answer");
        let url = Url::parse(answer["redirect_to"].as_str().expect("redirect")).expect("url");
        assert!(url.as_str().starts_with(REDIRECT));
        assert_eq!(parameter(&url, "state").as_deref(), Some("a&b"));
        assert_eq!(parameter(&url, "iss").as_deref(), Some(ISSUER));
        parameter(&url, "code").expect("code")
    }

    async fn token(&self, form: &[(&str, &str)]) -> (StatusCode, Value) {
        let response = self
            .call(Method::POST, "/api/oauth/token")
            .form(form)
            .send()
            .await
            .expect("token response");
        assert_eq!(response.headers()["cache-control"], "no-store");
        (
            response.status(),
            response.json().await.expect("token body"),
        )
    }

    async fn exchange(&self, client_id: &str, code: &str) -> (StatusCode, Value) {
        self.token(&[
            ("grant_type", "authorization_code"),
            ("client_id", client_id),
            ("code", code),
            ("redirect_uri", REDIRECT),
            ("code_verifier", VERIFIER),
        ])
        .await
    }

    async fn renew(&self, client_id: &str, refresh_token: &str) -> (StatusCode, Value) {
        self.token(&[
            ("grant_type", "refresh_token"),
            ("client_id", client_id),
            ("refresh_token", refresh_token),
        ])
        .await
    }
}

fn parameter(url: &Url, name: &str) -> Option<String> {
    url.query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.into_owned())
}

fn text<'a>(body: &'a Value, field: &str) -> &'a str {
    body[field].as_str().expect("text field")
}

fn authorization_with(parameters: &[(&str, &str)]) -> String {
    let url = Url::parse_with_params("http://localhost/api/oauth/authorization", parameters)
        .expect("authorization url");
    format!("{}?{}", url.path(), url.query().expect("query"))
}

fn authorization(client_id: &str, scope: &str) -> String {
    authorization_for("/api/v1", client_id, scope)
}

fn authorization_for(resource: &str, client_id: &str, scope: &str) -> String {
    authorization_with(&[
        ("client_id", client_id),
        ("redirect_uri", REDIRECT),
        ("response_type", "code"),
        ("scope", scope),
        ("state", "a&b"),
        ("code_challenge", CHALLENGE),
        ("code_challenge_method", "S256"),
        ("resource", &format!("{ISSUER}{resource}")),
    ])
}

async fn insert_account(db: &PgPool, discord_id: &str) -> (Uuid, String) {
    let user = Uuid::new_v4();
    let session = format!("session-{discord_id}");
    sqlx::query!(
        "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, 'alice')",
        user,
        discord_id,
    )
    .execute(db)
    .await
    .expect("user");
    sqlx::query!(
        "INSERT INTO sessions (token_hash, user_id, expires_at)
         VALUES ($1, $2, now() + interval '1 day')",
        hash_token(&session),
        user,
    )
    .execute(db)
    .await
    .expect("session");
    (user, session)
}

async fn insert_bot(db: &PgPool, owner: Uuid, name: &str) -> Uuid {
    let bot = Uuid::new_v4();
    sqlx::query!(
        "INSERT INTO bots (id, owner_id, application_id, name) VALUES ($1, $2, $3, $4)",
        bot,
        owner,
        bot.to_string(),
        name,
    )
    .execute(db)
    .await
    .expect("bot");
    bot
}

async fn grants(db: &PgPool) -> i64 {
    sqlx::query_scalar!(r#"SELECT count(*) AS "count!" FROM oauth_grants"#)
        .fetch_one(db)
        .await
        .expect("grants")
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_application_gets_only_what_the_account_gives(db: PgPool) {
    let app = Harness::new(&db).await;
    let shared = insert_bot(&db, app.user, "shared").await;
    insert_bot(&db, app.user, "private").await;
    let client = app.register().await;

    let review: Value = app
        .as_user(
            Method::GET,
            &authorization(&client, "deploy:production bots:read other"),
        )
        .send()
        .await
        .expect("review")
        .json()
        .await
        .expect("review body");
    assert_eq!(review["client_name"], "Test app");
    assert_eq!(review["client_host"], Value::Null);
    assert_eq!(review["returns_to"], Value::Null);
    assert_eq!(review["scopes"], json!(["bots:read", "deploy:production"]));

    let code = app.approve(&client, &["bots:read"], Some(&[shared])).await;
    let (status, tokens) = app.exchange(&client, &code).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(tokens["token_type"], "Bearer");
    assert_eq!(tokens["scope"], "bots:read");
    let access_token = text(&tokens, "access_token");

    let bots: Value = app
        .call(Method::GET, "/api/v1/bots")
        .bearer_auth(access_token)
        .send()
        .await
        .expect("bots")
        .json()
        .await
        .expect("bots body");
    assert_eq!(bots.as_array().map(Vec::len), Some(1));
    assert_eq!(bots[0]["name"], "shared");

    // The app's own routes ignore the token.
    for path in ["/api/me", "/api/bots", "/api/account/tokens"] {
        assert_eq!(
            app.status_with(access_token, path).await,
            StatusCode::UNAUTHORIZED,
            "{path}"
        );
    }

    let connections: Value = app
        .as_user(Method::GET, "/api/account/connections")
        .send()
        .await
        .expect("connections")
        .json()
        .await
        .expect("connections body");
    assert_eq!(connections[0]["client_name"], "Test app");
    assert_eq!(connections[0]["bot_ids"], json!([shared]));

    // Disconnecting ends the access token at once, and the refresh token.
    let id = text(&connections[0], "id");
    let disconnected = app
        .as_user(Method::DELETE, &format!("/api/account/connections/{id}"))
        .send()
        .await
        .expect("disconnect");
    assert_eq!(disconnected.status(), StatusCode::NO_CONTENT);
    assert_eq!(
        app.status_with(access_token, "/api/v1/me").await,
        StatusCode::UNAUTHORIZED
    );
    let (status, body) = app.renew(&client, text(&tokens, "refresh_token")).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"], "invalid_grant");
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_approval_stays_within_the_request_and_the_account(db: PgPool) {
    let app = Harness::new(&db).await;
    let (stranger, _) = insert_account(&db, "1002").await;
    let foreign = insert_bot(&db, stranger, "foreign").await;
    let client = app.register().await;
    let path = authorization(&client, "bots:read");

    let anonymous = app.call(Method::GET, &path).send().await.expect("review");
    assert_eq!(anonymous.status(), StatusCode::UNAUTHORIZED);

    for decision in [
        json!({ "approved": true, "scopes": ["deploy:production"] }),
        json!({ "approved": true, "scopes": [] }),
        json!({ "approved": true, "scopes": ["bots:read"], "bot_ids": [foreign] }),
        json!({ "approved": true, "scopes": ["bots:read"], "bot_ids": [] }),
    ] {
        let response = app
            .as_user(Method::POST, &path)
            .json(&decision)
            .send()
            .await
            .expect("decision");
        assert_eq!(response.status(), StatusCode::BAD_REQUEST, "{decision}");
    }
    let refused: Value = app
        .as_user(Method::POST, &path)
        .json(&json!({ "approved": false }))
        .send()
        .await
        .expect("refusal")
        .json()
        .await
        .expect("refusal body");
    let url = Url::parse(text(&refused, "redirect_to")).expect("url");
    assert_eq!(parameter(&url, "error").as_deref(), Some("access_denied"));
    assert_eq!(grants(&db).await, 0);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_faulty_request_never_leads_to_an_unknown_address(db: PgPool) {
    let app = Harness::new(&db).await;
    let client = app.register().await;
    let review = async |parameters: &[(&str, &str)]| -> Value {
        let response = app
            .as_user(Method::GET, &authorization_with(parameters))
            .send()
            .await
            .expect("review");
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
        response.json().await.expect("error body")
    };

    let elsewhere = review(&[
        ("client_id", &client),
        ("redirect_uri", "https://evil.test/callback"),
        ("response_type", "code"),
    ])
    .await;
    assert_eq!(elsewhere.get("redirect_to"), None);
    let unknown = review(&[
        ("client_id", "disblock_client_unknown"),
        ("redirect_uri", REDIRECT),
    ])
    .await;
    assert_eq!(unknown.get("redirect_to"), None);
    let private = review(&[
        ("client_id", "https://127.0.0.1/client.json"),
        ("redirect_uri", REDIRECT),
    ])
    .await;
    assert_eq!(private.get("redirect_to"), None);

    let request = [
        ("client_id", client.as_str()),
        ("redirect_uri", REDIRECT),
        ("response_type", "code"),
        ("code_challenge", CHALLENGE),
    ];
    let without_method = review(&request).await;
    assert_eq!(without_method["code"], "invalid_request");
    assert!(text(&without_method, "redirect_to").starts_with(REDIRECT));

    let mut elsewhere = request.to_vec();
    elsewhere.extend([
        ("code_challenge_method", "S256"),
        ("resource", "https://example.com/mcp"),
    ]);
    assert_eq!(review(&elsewhere).await["code"], "invalid_target");
    let mut unknown_scope = request.to_vec();
    unknown_scope.extend([("code_challenge_method", "S256"), ("scope", "admin")]);
    assert_eq!(review(&unknown_scope).await["code"], "invalid_scope");
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_code_works_once_and_only_for_its_application(db: PgPool) {
    let app = Harness::new(&db).await;
    let client = app.register().await;
    let other = app.register().await;
    let code = app.approve(&client, &["bots:read"], None).await;

    assert_eq!(
        app.exchange(&other, &code).await.1["error"],
        "invalid_grant"
    );
    let (_, wrong_verifier) = app
        .token(&[
            ("grant_type", "authorization_code"),
            ("client_id", &client),
            ("code", &code),
            ("redirect_uri", REDIRECT),
            ("code_verifier", "wrong"),
        ])
        .await;
    assert_eq!(wrong_verifier["error"], "invalid_grant");

    let (status, tokens) = app.exchange(&client, &code).await;
    assert_eq!(status, StatusCode::OK);
    let access_token = text(&tokens, "access_token");
    assert_eq!(
        app.status_with(access_token, "/api/v1/me").await,
        StatusCode::OK
    );

    // A second exchange means the code leaked: what it gave ends.
    assert_eq!(
        app.exchange(&client, &code).await.1["error"],
        "invalid_grant"
    );
    assert_eq!(
        app.status_with(access_token, "/api/v1/me").await,
        StatusCode::UNAUTHORIZED
    );

    let late = app.approve(&client, &["bots:read"], None).await;
    sqlx::query!("UPDATE oauth_codes SET expires_at = now() - interval '1 second'")
        .execute(&db)
        .await
        .expect("expire");
    assert_eq!(
        app.exchange(&client, &late).await.1["error"],
        "invalid_grant"
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_site_address_names_the_public_api(db: PgPool) {
    let app = Harness::new(&db).await;
    let client = app.register().await;
    let code = app
        .approve_for(
            &authorization_for("", &client, "bots:read"),
            &["bots:read"],
            None,
        )
        .await;
    let exchange = async |resource: &str| {
        app.token(&[
            ("grant_type", "authorization_code"),
            ("client_id", &client),
            ("code", &code),
            ("redirect_uri", REDIRECT),
            ("code_verifier", VERIFIER),
            ("resource", resource),
        ])
        .await
    };
    let (_, assistant) = exchange(&format!("{ISSUER}/mcp")).await;
    assert_eq!(assistant["error"], "invalid_target");

    let (status, tokens) = exchange(ISSUER).await;
    assert_eq!(status, StatusCode::OK);
    let access_token = text(&tokens, "access_token");
    assert_eq!(
        app.status_with(access_token, "/api/v1/me").await,
        StatusCode::OK
    );
    assert_eq!(
        app.status_with(access_token, "/mcp").await,
        StatusCode::UNAUTHORIZED
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_refresh_token_used_again_later_ends_the_grant(db: PgPool) {
    let app = Harness::new(&db).await;
    let client = app.register().await;
    let code = app.approve(&client, &["bots:read"], None).await;
    let (_, first) = app.exchange(&client, &code).await;
    let first_refresh = text(&first, "refresh_token");

    let (status, second) = app.renew(&client, first_refresh).await;
    assert_eq!(status, StatusCode::OK);
    assert_ne!(first["refresh_token"], second["refresh_token"]);
    // Another process of the application renewing at the same moment.
    let (status, _) = app.renew(&client, first_refresh).await;
    assert_eq!(status, StatusCode::OK);

    sqlx::query!(
        "UPDATE oauth_refresh_tokens SET rotated_at = rotated_at - interval '1 minute'
         WHERE rotated_at IS NOT NULL"
    )
    .execute(&db)
    .await
    .expect("age");
    let (status, _) = app.renew(&client, first_refresh).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(grants(&db).await, 0);
    assert_eq!(
        app.status_with(text(&second, "access_token"), "/api/v1/me")
            .await,
        StatusCode::UNAUTHORIZED
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_application_revokes_its_own_access(db: PgPool) {
    let app = Harness::new(&db).await;
    let client = app.register().await;
    let code = app.approve(&client, &["bots:read"], None).await;
    let (_, tokens) = app.exchange(&client, &code).await;
    for token in ["unknown", text(&tokens, "refresh_token")] {
        let response = app
            .call(Method::POST, "/api/oauth/revoke")
            .form(&[("token", token)])
            .send()
            .await
            .expect("revocation");
        assert_eq!(response.status(), StatusCode::OK);
    }
    assert_eq!(grants(&db).await, 0);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_personal_token_opens_the_public_api_only(db: PgPool) {
    let app = Harness::new(&db).await;
    let created = app
        .as_user(Method::POST, "/api/account/tokens")
        .json(&json!({ "name": " CI ", "scopes": ["logs:read"], "expires_in_days": 30 }))
        .send()
        .await
        .expect("creation");
    assert_eq!(created.status(), StatusCode::CREATED);
    let created: Value = created.json().await.expect("created body");
    let token = text(&created, "token");
    assert_eq!(created["name"], "CI");
    assert!(token.ends_with(text(&created, "hint")));

    let me: Value = app
        .call(Method::GET, "/api/v1/me")
        .bearer_auth(token)
        .send()
        .await
        .expect("me")
        .json()
        .await
        .expect("me body");
    assert_eq!(me["id"], app.user.to_string());
    assert_eq!(me["scopes"], json!(["logs:read"]));

    let forbidden = app
        .call(Method::GET, "/api/v1/bots")
        .bearer_auth(token)
        .send()
        .await
        .expect("bots");
    assert_eq!(forbidden.status(), StatusCode::FORBIDDEN);
    assert_eq!(
        forbidden.headers()["www-authenticate"],
        r#"Bearer error="insufficient_scope", scope="bots:read""#
    );
    assert_eq!(
        app.status_with(token, "/api/account/tokens").await,
        StatusCode::UNAUTHORIZED
    );
    let with_session = app
        .as_user(Method::GET, "/api/v1/me")
        .send()
        .await
        .expect("session on v1");
    assert_eq!(with_session.status(), StatusCode::UNAUTHORIZED);

    let listed: Value = app
        .as_user(Method::GET, "/api/account/tokens")
        .send()
        .await
        .expect("list")
        .json()
        .await
        .expect("list body");
    assert_eq!(listed[0].get("token"), None);
    assert!(listed[0]["last_used_at"].is_string());

    sqlx::query!("UPDATE users SET banned_at = now() WHERE id = $1", app.user)
        .execute(&db)
        .await
        .expect("ban");
    assert_eq!(
        app.status_with(token, "/api/v1/me").await,
        StatusCode::UNAUTHORIZED
    );
    sqlx::query!("UPDATE users SET banned_at = NULL WHERE id = $1", app.user)
        .execute(&db)
        .await
        .expect("unban");

    // Another account cannot revoke it; its owner can.
    let path = format!("/api/account/tokens/{}", text(&created, "id"));
    let (_, stranger) = insert_account(&db, "1002").await;
    let foreign = app
        .call(Method::DELETE, &path)
        .header("cookie", format!("disblock_session={stranger}"))
        .send()
        .await
        .expect("foreign revocation");
    assert_eq!(foreign.status(), StatusCode::NOT_FOUND);
    let revoked = app
        .as_user(Method::DELETE, &path)
        .send()
        .await
        .expect("revocation");
    assert_eq!(revoked.status(), StatusCode::NO_CONTENT);
    assert_eq!(
        app.status_with(token, "/api/v1/me").await,
        StatusCode::UNAUTHORIZED
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn refuses_faulty_personal_tokens(db: PgPool) {
    let app = Harness::new(&db).await;
    for (body, status) in [
        (
            json!({ "name": " ", "scopes": ["bots:read"] }),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({ "name": "CI", "scopes": [] }),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({ "name": "CI", "scopes": ["bots:read"], "expires_in_days": 0 }),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({ "name": "CI", "scopes": ["admin"] }),
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
    ] {
        let response = app
            .as_user(Method::POST, "/api/account/tokens")
            .json(&body)
            .send()
            .await
            .expect("creation");
        assert_eq!(response.status(), status, "{body}");
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_account_has_its_own_request_limit(db: PgPool) {
    let app = Harness::new(&db).await;
    let created: Value = app
        .as_user(Method::POST, "/api/account/tokens")
        .json(&json!({ "name": "CI", "scopes": ["bots:read"] }))
        .send()
        .await
        .expect("creation")
        .json()
        .await
        .expect("created body");
    let token = text(&created, "token");
    while app.state.limits.check_account(app.user, Plan::Free).is_ok() {}
    let limited = app
        .call(Method::GET, "/api/v1/me")
        .bearer_auth(token)
        .send()
        .await
        .expect("limited");
    assert_eq!(limited.status(), StatusCode::TOO_MANY_REQUESTS);
    assert!(limited.headers().contains_key("retry-after"));
}

#[sqlx::test(migrations = "../../migrations")]
async fn applications_discover_the_server(db: PgPool) {
    let app = Harness::new(&db).await;
    let unauthorized = app
        .call(Method::GET, "/api/v1/me")
        .header("origin", "https://app.test")
        .send()
        .await
        .expect("no token");
    assert_eq!(unauthorized.status(), StatusCode::UNAUTHORIZED);
    assert_eq!(unauthorized.headers()["access-control-allow-origin"], "*");
    assert_eq!(
        unauthorized.headers()["www-authenticate"],
        format!(
            r#"Bearer resource_metadata="{ISSUER}/.well-known/oauth-protected-resource/api/v1", scope="bots:read logs:read""#
        )
        .as_str()
    );

    let resource: Value = app
        .call(Method::GET, "/.well-known/oauth-protected-resource/api/v1")
        .send()
        .await
        .expect("resource metadata")
        .json()
        .await
        .expect("resource body");
    assert_eq!(resource["resource"], format!("{ISSUER}/api/v1"));
    assert_eq!(resource["authorization_servers"], json!([ISSUER]));

    // A client that only knows the site's address asks about that address.
    let site: Value = app
        .call(Method::GET, "/.well-known/oauth-protected-resource")
        .send()
        .await
        .expect("site metadata")
        .json()
        .await
        .expect("site body");
    assert_eq!(site["resource"], ISSUER);
    assert_eq!(site["authorization_servers"], json!([ISSUER]));
    assert_eq!(site["scopes_supported"], resource["scopes_supported"]);

    let server: Value = app
        .call(Method::GET, "/.well-known/oauth-authorization-server")
        .send()
        .await
        .expect("server metadata")
        .json()
        .await
        .expect("server body");
    assert_eq!(server["issuer"], ISSUER);
    assert_eq!(server["code_challenge_methods_supported"], json!(["S256"]));

    // The session's routes stay closed to other origins.
    let private = app
        .as_user(Method::GET, "/api/account/tokens")
        .header("origin", "https://app.test")
        .send()
        .await
        .expect("private route");
    assert!(
        !private
            .headers()
            .contains_key("access-control-allow-origin")
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn cleanup_keeps_what_is_still_usable(db: PgPool) {
    let app = Harness::new(&db).await;
    let client = app.register().await;
    let kept = app.approve(&client, &["bots:read"], None).await;
    app.exchange(&client, &kept).await;
    app.approve(&client, &["bots:read"], None).await;
    super::delete_expired(&db).await.expect("cleanup");
    assert_eq!(grants(&db).await, 2, "a fresh code may still be exchanged");

    sqlx::query!("UPDATE oauth_grants SET created_at = now() - interval '2 hours'")
        .execute(&db)
        .await
        .expect("age");
    super::delete_expired(&db).await.expect("cleanup");
    assert_eq!(grants(&db).await, 1, "only the exchanged grant is left");

    sqlx::query!("UPDATE oauth_clients SET last_used_at = now() - interval '1 year'")
        .execute(&db)
        .await
        .expect("age clients");
    super::delete_expired(&db).await.expect("cleanup");
    assert_eq!(grants(&db).await, 1, "a client in use is kept");
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_token_opens_only_the_resource_it_was_issued_for(db: PgPool) {
    let app = Harness::new(&db).await;
    let client = app.register().await;
    let mcp_status = async |token: String| {
        app.call(Method::POST, "/mcp")
            .bearer_auth(token)
            .header("accept", "application/json, text/event-stream")
            .json(&json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list" }))
            .send()
            .await
            .expect("response")
            .status()
    };
    for (resource, api, mcp) in [
        ("/mcp", StatusCode::UNAUTHORIZED, StatusCode::OK),
        ("/api/v1", StatusCode::OK, StatusCode::UNAUTHORIZED),
    ] {
        let path = authorization_for(resource, &client, "bots:read");
        let code = app.approve_for(&path, &["bots:read"], None).await;
        let (status, tokens) = app.exchange(&client, &code).await;
        assert_eq!(status, StatusCode::OK);
        let token = text(&tokens, "access_token");
        assert_eq!(
            app.status_with(token, "/api/v1/me").await,
            api,
            "{resource}"
        );
        assert_eq!(mcp_status(token.to_owned()).await, mcp, "{resource}");
    }
}
