mod admin;
mod auth;
mod billing;
mod bots;
mod config;
mod credits;
mod crypto;
mod error;
mod guards;
mod interactions;
mod monitoring;
mod plans;
mod ratelimit;
mod runtime;
mod schema;
mod webhooks;

use std::sync::Arc;
use std::time::Duration;

use axum::extract::DefaultBodyLimit;
use axum::{Router, routing};
use sqlx::PgPool;
use sqlx::postgres::PgPoolOptions;
use thiserror::Error;
use tokio::net::TcpListener;
use tower_http::trace::TraceLayer;

use config::Config;
use crypto::TokenCipher;
use runtime::Runtime;
use runtime::log::ExecutionLog;

/// Request bodies carry at most a block workspace.
const MAX_BODY_BYTES: usize = 1024 * 1024;
const CLEANUP_INTERVAL: Duration = Duration::from_hours(1);
const BOT_MAINTENANCE_INTERVAL: Duration = Duration::from_hours(1);
const ADMISSION_INTERVAL: Duration = Duration::from_mins(1);
const LOG_FLUSH_TIMEOUT: Duration = Duration::from_secs(10);

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub config: Arc<Config>,
    pub http: reqwest::Client,
    pub cipher: TokenCipher,
    pub runtime: Runtime,
    pub limits: Arc<ratelimit::RateLimits>,
}

#[derive(Debug, Error)]
enum StartupError {
    #[error("database: {0}")]
    Database(#[from] sqlx::Error),
    #[error(transparent)]
    Schema(#[from] schema::SchemaError),
    #[error("http client: {0}")]
    Http(#[from] reqwest::Error),
    #[error("server: {0}")]
    Io(#[from] std::io::Error),
    #[error("runtime: {0}")]
    Runtime(#[from] runtime::RuntimeError),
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
        Some(other) => {
            eprintln!("unknown command `{other}`: run without arguments to serve, or `migrate`");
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
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(10))
        .connect(&config.database_url)
        .await?;
    schema::ensure_up_to_date(&db).await?;

    let cipher = TokenCipher::new(&config.encryption_key);
    let (log, log_writer) = ExecutionLog::spawn(db.clone());
    let runtime = Runtime::new(db.clone(), cipher.clone(), log, &config.public_url);
    runtime.start_enabled().await?;
    tokio::spawn(cleanup(db.clone()));
    tokio::spawn(maintain_bots(runtime.clone()));
    tokio::spawn(admit_waiting(db.clone(), runtime.clone()));

    let state = AppState {
        db,
        config: config.clone(),
        http: reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .build()?,
        cipher,
        runtime: runtime.clone(),
        limits: Arc::new(ratelimit::RateLimits::new(config.origin_secret.clone())),
    };
    tokio::spawn(forget_idle_clients(state.limits.clone()));
    let api = Router::new()
        .merge(admin::routes())
        .merge(auth::routes())
        .merge(billing::routes())
        .merge(bots::routes())
        .merge(webhooks::routes())
        .route("/health", routing::get(|| async { "ok" }));
    let app = Router::new()
        .merge(interactions::routes())
        .nest("/api", api)
        .layer(axum::middleware::from_fn_with_state(
            state.clone(),
            ratelimit::limit,
        ))
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
        .layer(TraceLayer::new_for_http())
        // One transaction per request, named after the matched route, continuing
        // the browser's trace (sentry-trace / baggage headers).
        .layer(sentry::integrations::tower::SentryHttpLayer::new().enable_transaction())
        .layer(sentry::integrations::tower::NewSentryLayer::<
            axum::extract::Request,
        >::new_from_top())
        .with_state(state);

    let listener = TcpListener::bind(("0.0.0.0", config.port)).await?;
    tracing::info!(port = config.port, "listening");
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<std::net::SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await?;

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

/// Drop expired sessions and the execution history each bot's plan no
/// longer keeps.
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
        if let Err(error) = plans::delete_expired_executions(&db).await {
            tracing::error!(%error, "execution history cleanup failed");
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

/// Every minute: read the cost guards again, then let waiting accounts in by
/// order of arrival as room frees up under the Free capacity, and start their
/// bots.
async fn admit_waiting(db: PgPool, runtime: Runtime) {
    let mut interval = tokio::time::interval(ADMISSION_INTERVAL);
    loop {
        interval.tick().await;
        // Admins change the cost guards from the admin page: read them again.
        if let Err(error) = runtime.refresh_settings().await {
            tracing::error!(%error, "could not read the cost guards");
        }
        match guards::admit_waiting(&db, guards::Admission::UpToCap).await {
            Ok(admitted) => {
                if !admitted.is_empty() {
                    tracing::info!(
                        count = admitted.len(),
                        "let accounts in from the waiting list"
                    );
                }
                for owner_id in admitted {
                    runtime.start_bots_of(owner_id).await;
                }
            }
            Err(error) => tracing::error!(%error, "waiting list admission failed"),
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
