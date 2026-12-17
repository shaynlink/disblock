mod access;
mod account_export;
mod admin;
mod admin_tokens;
mod analytics;
mod assistant;
mod auth;
mod billing;
mod bot_analytics;
mod bot_servers;
mod bots;
mod config;
mod drafts;
mod environment_locks;
mod interactions;
mod mcp;
mod media;
mod monitoring;
mod oauth;
mod outgoing_webhooks;
mod personal_tokens;
mod private_origin;
mod providers;
mod public_api;
mod ratelimit;
mod referrals;
mod schema;
mod webhooks;

use std::sync::Arc;
use std::time::Duration;

use axum::extract::{DefaultBodyLimit, State};
use axum::http::{HeaderValue, header};
use axum::response::Redirect;
use axum::{Router, routing};
use sqlx::PgPool;
use sqlx::postgres::PgPoolOptions;
use thiserror::Error;
use tokio::net::TcpListener;
use tokio_util::sync::CancellationToken;
use tower_http::set_header::SetResponseHeaderLayer;
use tower_http::trace::TraceLayer;

use config::Config;
use disblock_core::crypto::TokenCipher;
use disblock_core::storage::{ObjectStorage, StorageError};
use disblock_core::{plans, signals};
use disblock_runtime::Runtime;
use disblock_runtime::log::ExecutionLog;

/// Request bodies carry at most a block workspace.
const MAX_BODY_BYTES: usize = 1024 * 1024;
const CLEANUP_INTERVAL: Duration = Duration::from_hours(1);
const BOT_MAINTENANCE_INTERVAL: Duration = Duration::from_hours(1);
/// Longer than the five idle minutes after which Neon suspends its compute: a
/// pass every minute kept the database running, and billed, day and night.
const ADMISSION_INTERVAL: Duration = Duration::from_hours(1);
const MEDIA_SWEEP_INTERVAL: Duration = Duration::from_hours(1);
const LOG_FLUSH_TIMEOUT: Duration = Duration::from_secs(10);

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub config: Arc<Config>,
    pub http: reqwest::Client,
    pub cipher: TokenCipher,
    pub runtime: Runtime,
    /// Where the images of the Cloud are, when it is open.
    pub storage: Option<ObjectStorage>,
    pub limits: Arc<ratelimit::RateLimits>,
    pub environments: Arc<environment_locks::EnvironmentLocks>,
    pub posthog: analytics::PosthogClient,
}

#[derive(Debug, Error)]
enum StartupError {
    #[error("database: {0}")]
    Database(#[from] sqlx::Error),
    #[error(transparent)]
    Schema(#[from] schema::SchemaError),
    #[error("http client: {0}")]
    Http(#[from] reqwest::Error),
    #[error("image storage: {0}")]
    Storage(#[from] StorageError),
    #[error("server: {0}")]
    Io(#[from] std::io::Error),
    #[error("runtime: {0}")]
    Runtime(#[from] disblock_runtime::RuntimeError),
}

#[tokio::main]
async fn main() {
    match std::env::args().nth(1).as_deref() {
        None => {}
        Some("migrate") => {
            install_tls_provider();
            monitoring::init_tracing();
            if let Err(error) = schema::migrate().await {
                tracing::error!(%error, "migration failed");
                std::process::exit(1);
            }
            return;
        }
        Some("admin-token") => {
            install_tls_provider();
            monitoring::init_tracing();
            let args: Vec<String> = std::env::args().skip(2).collect();
            if let Err(error) = admin_tokens::run_cli(&args).await {
                eprintln!("admin-token error: {error}");
                std::process::exit(1);
            }
            return;
        }
        Some(other) => {
            eprintln!(
                "unknown command `{other}`: run without arguments to serve, `migrate`, or `admin-token`"
            );
            std::process::exit(2);
        }
    }

    let config = match Config::from_env() {
        Ok(config) => Arc::new(config),
        Err(error) => {
            eprintln!("disblock configuration error: {error}");
            std::process::exit(1);
        }
    };
    install_tls_provider();
    let _sentry = monitoring::init(config.sentry.as_ref());
    monitoring::init_tracing();

    if let Err(error) = run(config).await {
        tracing::error!(%error, "disblock stopped");
        std::process::exit(1);
    }
}

/// Install the explicit ring provider before creating any TLS client
/// (Discord, Neon, and Sentry's optional Rustls transport).
fn install_tls_provider() {
    if rustls::crypto::ring::default_provider()
        .install_default()
        .is_err()
    {
        eprintln!("disblock startup error: a TLS crypto provider was already installed");
        std::process::exit(1);
    }
}

async fn run(config: Arc<Config>) -> Result<(), StartupError> {
    let db = PgPoolOptions::new()
        .max_connections(config.database_max_connections)
        .acquire_timeout(Duration::from_secs(10))
        .connect(&config.database_url)
        .await?;
    schema::ensure_up_to_date(&db).await?;

    let cipher = TokenCipher::new(&config.encryption_key);
    let (log, log_writer) = ExecutionLog::spawn(db.clone());
    let storage = config
        .storage
        .as_ref()
        .map(ObjectStorage::new)
        .transpose()?;
    let runtime = Runtime::new(
        db.clone(),
        cipher.clone(),
        log,
        &config.public_url,
        storage.clone(),
    )?;
    runtime.set_feed_origin(&config.webhook.url);
    runtime.start_enabled().await?;
    tokio::spawn(cleanup(db.clone()));
    let maintenance = [
        tokio::spawn(maintain_bots(runtime.clone())),
        tokio::spawn(admit_waiting(runtime.clone())),
    ];
    if let Some(storage) = &storage {
        tokio::spawn(sweep_media(db.clone(), storage.clone()));
    }
    // Holds the HTTP client only, not the runtime: nothing to stop before the log.
    tokio::spawn(outgoing_webhooks::delivery::run(
        db.clone(),
        cipher.clone(),
        runtime.outbound().clone(),
    ));

    let http = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()?;
    let (posthog, _posthog_worker) =
        analytics::PosthogClient::spawn(config.posthog.as_ref(), http.clone());

    let state = AppState {
        environments: Arc::new(environment_locks::EnvironmentLocks::new(&db)),
        db,
        config: config.clone(),
        http,
        cipher,
        runtime: runtime.clone(),
        storage,
        limits: Arc::new(ratelimit::RateLimits::new(config.origin_secret.clone())),
        posthog,
    };
    tokio::spawn(forget_idle_clients(state.limits.clone()));

    let shutdown = CancellationToken::new();
    let signal_shutdown = shutdown.clone();
    tokio::spawn(async move {
        shutdown_signal().await;
        signal_shutdown.cancel();
    });

    let public_listener = TcpListener::bind(("0.0.0.0", config.port)).await?;
    tracing::info!(port = config.port, "listening");

    let public_shutdown = shutdown.clone();
    let public_app = build_public_app(state.clone());
    let public_server = axum::serve(
        public_listener,
        public_app.into_make_service_with_connect_info::<std::net::SocketAddr>(),
    )
    .with_graceful_shutdown(async move { public_shutdown.cancelled().await });

    if let Some(admin_port) = config.admin_port {
        let admin_listener = TcpListener::bind((config.admin_host.as_str(), admin_port)).await?;
        tracing::info!(host = %config.admin_host, port = admin_port, "admin listening");
        let admin_shutdown = shutdown.clone();
        let admin_server = axum::serve(admin_listener, build_admin_app(state))
            .with_graceful_shutdown(async move { admin_shutdown.cancelled().await });

        let public_done = shutdown.clone();
        let public_fut = async move {
            let result = public_server.await;
            public_done.cancel();
            result
        };
        let admin_done = shutdown.clone();
        let admin_fut = async move {
            let result = admin_server.await;
            admin_done.cancel();
            result
        };
        let (public_result, admin_result) = tokio::join!(public_fut, admin_fut);
        public_result?;
        admin_result?;
    } else {
        tracing::info!("admin listener disabled (ADMIN_PORT=0)");
        public_server.await?;
    }

    // These tasks never end and hold the runtime, hence the execution log: its writer would wait for
    // them until the timeout.
    for task in maintenance {
        task.abort();
        // Dropped only once the aborted task has ended.
        let _ = task.await;
    }
    // Close gateway connections cleanly, then flush the execution history.
    runtime.shutdown().await;
    drop(runtime);
    if tokio::time::timeout(LOG_FLUSH_TIMEOUT, log_writer)
        .await
        .is_err()
    {
        tracing::warn!("execution history was not fully flushed");
    }
    Ok(())
}

/// The policy of every public response that sets none: the API answers JSON
/// and redirects, which load nothing and are never framed. Incoming webhook
/// replies set their own sandbox policy, which this leaves in place.
const API_RESPONSE_POLICY: &str = "default-src 'none'; frame-ancestors 'none'";

/// The robots.txt of this server's own names: the webhook origin and the Fly
/// address, which hold nothing to index. The site's is a file the web build
/// writes, and the Worker answers it without asking this server.
const ROBOTS_TXT: &str = "User-agent: *
Content-Signal: search=no, ai-input=no, ai-train=no
Disallow: /
";

const SECURITY_TXT_PATH: &str = "/.well-known/security.txt";

/// Where to report a vulnerability (RFC 9116), asked on this server's own names:
/// a security.txt holds for its own host only. The site's file answers for all
/// of them, so the contact and the expiry date live in one place.
async fn security_txt(State(state): State<AppState>) -> Redirect {
    Redirect::temporary(&format!("{}{SECURITY_TXT_PATH}", state.config.public_url))
}

async fn health() -> impl axum::response::IntoResponse {
    let release = std::env::var("RELEASE_VERSION")
        .ok()
        .filter(|value| value.len() == 40 && value.bytes().all(|b| b.is_ascii_hexdigit()))
        .unwrap_or_else(|| "unknown".to_owned());
    ([("x-disblock-revision", release)], "ok")
}

fn build_public_app(state: AppState) -> Router {
    let api = Router::new()
        .merge(auth::routes())
        .merge(billing::routes())
        .merge(referrals::routes())
        .merge(bot_servers::routes())
        .merge(bots::routes())
        .merge(bot_analytics::routes())
        .merge(drafts::routes())
        .merge(media::routes())
        .merge(assistant::routes())
        .merge(personal_tokens::routes())
        .merge(outgoing_webhooks::routes())
        .merge(oauth::account_routes())
        .merge(
            Router::new()
                .merge(oauth::client_routes())
                .merge(public_api::routes())
                .layer(oauth::cors()),
        )
        .route("/health", routing::get(health));
    Router::new()
        .merge(interactions::routes())
        // Outside /api: the Worker never forwards these from the app's host.
        .merge(webhooks::routes())
        .merge(oauth::discovery_routes().layer(oauth::cors()))
        .merge(mcp::routes(&state))
        .nest("/api", api)
        .route("/robots.txt", routing::get(|| async { ROBOTS_TXT }))
        .route(SECURITY_TXT_PATH, routing::get(security_txt))
        .layer(axum::middleware::from_fn_with_state(
            state.clone(),
            ratelimit::limit,
        ))
        .layer(axum::middleware::from_fn_with_state(
            state.clone(),
            private_origin::refuse_direct_requests,
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            header::CONTENT_SECURITY_POLICY,
            HeaderValue::from_static(API_RESPONSE_POLICY),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            header::X_CONTENT_TYPE_OPTIONS,
            HeaderValue::from_static("nosniff"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            header::X_FRAME_OPTIONS,
            HeaderValue::from_static("DENY"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            header::REFERRER_POLICY,
            HeaderValue::from_static("no-referrer"),
        ))
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
        .layer(TraceLayer::new_for_http())
        // One transaction per request, named after the matched route, continuing
        // the browser's trace (sentry-trace / baggage headers).
        .layer(sentry::integrations::tower::SentryHttpLayer::new().enable_transaction())
        .layer(sentry::integrations::tower::NewSentryLayer::<
            axum::extract::Request,
        >::new_from_top())
        .with_state(state)
}

fn build_admin_app(state: AppState) -> Router {
    admin::routes()
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
        .layer(TraceLayer::new_for_http())
        .layer(sentry::integrations::tower::SentryHttpLayer::new().enable_transaction())
        .layer(sentry::integrations::tower::NewSentryLayer::<
            axum::extract::Request,
        >::new_from_top())
        .with_state(state)
}

async fn shutdown_signal() {
    let ctrl_c = async {
        if let Err(error) = tokio::signal::ctrl_c().await {
            tracing::error!(%error, "cannot listen for ctrl-c");
        }
    };
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut signal) => {
                signal.recv().await;
            }
            Err(error) => tracing::error!(%error, "cannot listen for SIGTERM"),
        }
    };
    tokio::select! {
        () = ctrl_c => {}
        () = terminate => {}
    }
    tracing::info!("shutting down");
}

/// Drop expired sessions, API access and pending buttons, old gateway sessions and webhook
/// deliveries, and the execution history each bot's plan no longer keeps.
async fn cleanup(db: PgPool) {
    let mut interval = tokio::time::interval(CLEANUP_INTERVAL);
    loop {
        interval.tick().await;
        if let Err(error) = sqlx::query!("DELETE FROM sessions WHERE expires_at < now()")
            .execute(&db)
            .await
        {
            tracing::error!(%error, "session cleanup failed");
        }
        if let Err(error) = oauth::delete_expired(&db).await {
            tracing::error!(%error, "OAuth cleanup failed");
        }
        if let Err(error) = plans::delete_expired_executions(&db).await {
            tracing::error!(%error, "execution history cleanup failed");
        }
        if let Err(error) = disblock_runtime::pending::delete_expired(&db).await {
            tracing::error!(%error, "pending interaction cleanup failed");
        }
        if let Err(error) = disblock_runtime::sessions::delete_old(&db).await {
            tracing::error!(%error, "gateway session cleanup failed");
        }
        if let Err(error) = outgoing_webhooks::delivery::delete_expired(&db).await {
            tracing::error!(%error, "webhook delivery cleanup failed");
        }
        // The database is awake: catch up with what no signal told.
        signals::QUEUED.send();
        signals::RUNS_FAILED.send();
    }
}

/// Delete the files of deleted images, and uploads that never came.
async fn sweep_media(db: PgPool, storage: ObjectStorage) {
    let mut interval = tokio::time::interval(MEDIA_SWEEP_INTERVAL);
    loop {
        interval.tick().await;
        if let Err(error) = media::sweep(&db, &storage).await {
            tracing::error!(%error, "image cleanup failed");
        }
    }
}

/// Keep running bots within their plan: server counts, and the end of the
/// gateway grace period for Free bots.
async fn maintain_bots(runtime: Runtime) {
    let mut interval = tokio::time::interval(BOT_MAINTENANCE_INTERVAL);
    loop {
        interval.tick().await;
        runtime.refresh_server_counts().await;
        runtime.end_expired_grace().await;
    }
}

/// Every hour: read the cost guards again, then let waiting accounts in as
/// room frees up under the Free capacity. A change made on the admin page does
/// both at once.
async fn admit_waiting(runtime: Runtime) {
    let mut interval = tokio::time::interval(ADMISSION_INTERVAL);
    loop {
        interval.tick().await;
        if let Err(error) = runtime.refresh_settings().await {
            tracing::error!(%error, "could not read the cost guards");
        }
        if let Err(error) = runtime.admit_waiting().await {
            tracing::error!(%error, "waiting list admission failed");
        }
    }
}

/// Drop rate limit state of clients that went quiet.
async fn forget_idle_clients(limits: Arc<ratelimit::RateLimits>) {
    let mut interval = tokio::time::interval(Duration::from_mins(5));
    loop {
        interval.tick().await;
        limits.forget_idle_clients();
    }
}

#[cfg(test)]
mod tests {
    use std::net::SocketAddr;
    use std::sync::Arc;
    use std::time::Duration;

    use axum::http::StatusCode;
    use serde_json::{Value, json};
    use sqlx::PgPool;
    use tokio::net::TcpListener;
    use uuid::Uuid;

    use super::{AppState, Config, TokenCipher, build_admin_app, build_public_app};
    use crate::admin_tokens::hash_token;
    use crate::ratelimit::RateLimits;
    use disblock_runtime::Runtime;
    use disblock_runtime::log::ExecutionLog;

    pub(crate) fn test_state(db: PgPool) -> (AppState, tokio::task::JoinHandle<()>) {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let (log, log_writer) = ExecutionLog::spawn(db.clone());
        let cipher = TokenCipher::new(&[7_u8; 32]);
        let public_url = "http://localhost:5173".to_owned();
        let runtime =
            Runtime::new(db.clone(), cipher.clone(), log, &public_url, None).expect("runtime");
        let config = Arc::new(Config {
            database_url: String::new(),
            database_max_connections: 2,
            public_url,
            webhook: crate::config::WebhookOrigin {
                url: "http://127.0.0.1:8080".to_owned(),
                authority: "127.0.0.1:8080".to_owned(),
            },
            discord_client_id: "client".to_owned(),
            discord_client_secret: "secret".to_owned(),
            encryption_key: [7_u8; 32],
            stripe: None,
            storage: None,
            sentry: None,
            origin_secret: None,
            private_origin: false,
            port: 0,
            admin_host: "127.0.0.1".to_owned(),
            admin_port: Some(0),
            posthog: None,
            providers: Default::default(),
        });
        let state = AppState {
            environments: Arc::new(crate::environment_locks::EnvironmentLocks::new(&db)),
            db,
            config,
            http: reqwest::Client::builder()
                .no_proxy()
                .timeout(Duration::from_secs(5))
                .build()
                .expect("http client"),
            cipher,
            runtime,
            storage: None,
            limits: Arc::new(RateLimits::new(None)),
            posthog: crate::analytics::PosthogClient::disabled(),
        };
        (state, log_writer)
    }

    pub(crate) async fn spawn_public(state: AppState) -> SocketAddr {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind public");
        let addr = listener.local_addr().expect("public addr");
        serve_public(listener, state);
        addr
    }

    pub(crate) fn serve_public(listener: TcpListener, state: AppState) {
        let app = build_public_app(state);
        tokio::spawn(async move {
            let _ = axum::serve(
                listener,
                app.into_make_service_with_connect_info::<SocketAddr>(),
            )
            .await;
        });
    }

    async fn spawn_admin(state: AppState) -> SocketAddr {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind admin");
        let addr = listener.local_addr().expect("admin addr");
        let app = build_admin_app(state);
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        addr
    }

    async fn insert_user_with_token(
        db: &PgPool,
        discord_id: &str,
        username: &str,
        raw_token: &str,
    ) -> (Uuid, Uuid) {
        let user_id = Uuid::new_v4();
        let token_id = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, $3)",
            user_id,
            discord_id,
            username,
        )
        .execute(db)
        .await
        .expect("user");
        sqlx::query!(
            "INSERT INTO admin_tokens (id, user_id, label, token_hash) VALUES ($1, $2, $3, $4)",
            token_id,
            user_id,
            format!("{username}-laptop"),
            hash_token(raw_token),
        )
        .execute(db)
        .await
        .expect("token");
        (user_id, token_id)
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn raising_the_cap_lets_waiting_accounts_in_at_once(db: PgPool) {
        let (state, _log_writer) = test_state(db.clone());
        let token = "disblock_adm_alice_token_0123456789abcdef";
        let (waiting, _) = insert_user_with_token(&db, "1001", "alice", token).await;
        let admin_addr = spawn_admin(state.clone()).await;
        let admitted_with_cap = async |cap: i32| {
            let response = state
                .http
                .put(format!("http://{admin_addr}/admin/settings"))
                .bearer_auth(token)
                .json(&json!({
                    "free_signups_open": true,
                    "max_active_free_bots": cap,
                    "free_executions_per_minute": 60,
                    "paid_executions_per_minute": 600,
                    "suspend_after_minutes": 5
                }))
                .send()
                .await
                .expect("update settings");
            assert_eq!(response.status(), StatusCode::OK);
            sqlx::query_scalar!("SELECT admitted_at FROM users WHERE id = $1", waiting)
                .fetch_one(&db)
                .await
                .expect("account")
                .is_some()
        };

        assert!(!admitted_with_cap(0).await, "no room yet");
        assert!(admitted_with_cap(1).await, "the hourly pass is not awaited");
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn sends_security_researchers_to_the_site(db: PgPool) {
        let (state, _log_writer) = test_state(db);
        let expected = format!("{}/.well-known/security.txt", state.config.public_url);
        let address = spawn_public(state).await;
        let client = reqwest::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .expect("http client");

        let response = client
            .get(format!("http://{address}/.well-known/security.txt"))
            .send()
            .await
            .expect("security.txt");
        assert_eq!(response.status(), StatusCode::TEMPORARY_REDIRECT);
        assert_eq!(
            response
                .headers()
                .get("location")
                .map(|value| value.as_bytes()),
            Some(expected.as_bytes())
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn separates_public_api_from_authenticated_admin_listener(db: PgPool) {
        let (state, _log_writer) = test_state(db.clone());
        let alice_token = "disblock_adm_alice_token_0123456789abcdef";
        let bob_token = "disblock_adm_bob_token_0123456789abcdef00";
        let (alice_id, alice_token_id) =
            insert_user_with_token(&db, "1001", "alice", alice_token).await;
        let (bob_id, _bob_token_id) = insert_user_with_token(&db, "1002", "bob", bob_token).await;

        let public_addr = spawn_public(state.clone()).await;
        let admin_addr = spawn_admin(state.clone()).await;
        let client = &state.http;

        // 1. Public API must never expose admin routes (even with a valid Bearer token).
        let public_health = client
            .get(format!("http://{public_addr}/api/health"))
            .send()
            .await
            .expect("public health");
        assert_eq!(public_health.status(), StatusCode::OK);
        assert!(public_health.headers().contains_key("x-disblock-revision"));
        for (name, value) in [
            ("content-security-policy", super::API_RESPONSE_POLICY),
            ("x-content-type-options", "nosniff"),
            ("x-frame-options", "DENY"),
            ("referrer-policy", "no-referrer"),
        ] {
            assert_eq!(
                public_health
                    .headers()
                    .get(name)
                    .map(|value| value.as_bytes()),
                Some(value.as_bytes()),
                "{name}"
            );
        }
        let robots = client
            .get(format!("http://{public_addr}/robots.txt"))
            .send()
            .await
            .expect("public robots.txt");
        assert_eq!(robots.status(), StatusCode::OK);
        assert_eq!(
            robots
                .headers()
                .get("content-type")
                .map(|value| value.as_bytes()),
            Some("text/plain; charset=utf-8".as_bytes())
        );
        assert_eq!(robots.text().await.expect("robots body"), super::ROBOTS_TXT);

        let public_admin = client
            .get(format!("http://{public_addr}/api/admin/overview"))
            .bearer_auth(alice_token)
            .send()
            .await
            .expect("public admin");
        assert_eq!(public_admin.status(), StatusCode::NOT_FOUND);

        // 2. Private admin listener requires a valid Bearer token.
        let missing_auth = client
            .get(format!("http://{admin_addr}/admin/overview"))
            .send()
            .await
            .expect("no token");
        assert_eq!(missing_auth.status(), StatusCode::UNAUTHORIZED);

        let invalid_auth = client
            .get(format!("http://{admin_addr}/admin/overview"))
            .bearer_auth("disblock_adm_invalid")
            .send()
            .await
            .expect("wrong token");
        assert_eq!(invalid_auth.status(), StatusCode::UNAUTHORIZED);

        // 3. Valid token succeeds and returns the token owner's identity.
        let ok_resp = client
            .get(format!("http://{admin_addr}/admin/overview"))
            .bearer_auth(alice_token)
            .send()
            .await
            .expect("alice overview");
        assert_eq!(ok_resp.status(), StatusCode::OK);
        let overview: Value = ok_resp.json().await.expect("overview json");
        assert_eq!(overview["admin"]["id"], alice_id.to_string());
        assert_eq!(overview["admin"]["username"], "alice");

        // 4. Actions by distinct admins record their specific user_id in admin_audit.
        let update_bob = client
            .put(format!("http://{admin_addr}/admin/settings"))
            .bearer_auth(bob_token)
            .json(&json!({
                "free_signups_open": false,
                "max_active_free_bots": 250,
                "free_executions_per_minute": 60,
                "paid_executions_per_minute": 600,
                "suspend_after_minutes": 5
            }))
            .send()
            .await
            .expect("bob update settings");
        assert_eq!(update_bob.status(), StatusCode::OK);

        let audit_admin: Option<Uuid> =
            sqlx::query_scalar!("SELECT admin_id FROM admin_audit ORDER BY id DESC LIMIT 1")
                .fetch_one(&db)
                .await
                .expect("audit row");
        assert_eq!(audit_admin, Some(bob_id));

        // 5. Revoking a token in SQL immediately blocks requests without restarting.
        sqlx::query!(
            "UPDATE admin_tokens SET revoked_at = now() WHERE id = $1",
            alice_token_id
        )
        .execute(&db)
        .await
        .expect("revoke alice");

        let revoked_resp = client
            .get(format!("http://{admin_addr}/admin/overview"))
            .bearer_auth(alice_token)
            .send()
            .await
            .expect("revoked overview");
        assert_eq!(revoked_resp.status(), StatusCode::UNAUTHORIZED);

        state.runtime.shutdown().await;
    }
}
