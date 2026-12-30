//! Keeps a private deployment private (`PRIVATE_ORIGIN=true`, used by staging).
//!
//! Cloudflare Access guards the Worker, but the Fly app has a public address of
//! its own. This refuses what reaches that address without the Worker's secret.

use axum::Json;
use axum::extract::{Request, State};
use axum::http::StatusCode;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use serde_json::json;

use crate::AppState;

/// Paths called on the Fly address itself: health checks, which say only "ok",
/// and incoming webhooks, which are served nowhere else.
fn open_to_everyone(path: &str) -> bool {
    path == "/api/health" || path.starts_with("/webhooks/")
}

pub async fn refuse_direct_requests(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Response {
    let refused = state.config.private_origin
        && !open_to_everyone(request.uri().path())
        && !state.limits.is_from_worker(request.headers());
    if refused {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "error": "this deployment is private" })),
        )
            .into_response();
    }
    next.run(request).await
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use axum::http::StatusCode;
    use sqlx::PgPool;

    use crate::config::Config;
    use crate::ratelimit::RateLimits;
    use crate::tests::{spawn_public, test_state};

    const SECRET: &str = "0123456789abcdef0123456789abcdef";

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_private_origin_answers_only_the_worker(db: PgPool) {
        let (mut state, _log_writer) = test_state(db);
        state.limits = Arc::new(RateLimits::new(Some(SECRET.to_owned())));
        let config: &mut Config = Arc::get_mut(&mut state.config).expect("sole owner");
        config.origin_secret = Some(SECRET.to_owned());
        config.private_origin = true;
        let http = state.http.clone();
        let address = spawn_public(state).await;

        let status = async |path: &str, secret: Option<&str>| {
            let mut request = http.get(format!("http://{address}{path}"));
            if let Some(secret) = secret {
                request = request.header("x-disblock-origin-secret", secret);
            }
            request.send().await.expect("response").status()
        };

        for path in ["/api/auth/login", "/api/v1/me", "/mcp", "/interactions/x"] {
            assert_eq!(status(path, None).await, StatusCode::FORBIDDEN, "{path}");
            assert_eq!(
                status(path, Some("wrong")).await,
                StatusCode::FORBIDDEN,
                "{path}"
            );
            assert_ne!(
                status(path, Some(SECRET)).await,
                StatusCode::FORBIDDEN,
                "{path}"
            );
        }
        assert_eq!(status("/api/health", None).await, StatusCode::OK);
        assert_ne!(
            status("/webhooks/x/orders", None).await,
            StatusCode::FORBIDDEN
        );
    }
}
