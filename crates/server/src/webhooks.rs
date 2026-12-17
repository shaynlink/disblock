//! Incoming HTTP webhooks: per-bot endpoints with optional HMAC-SHA256
//! signature verification and customizable HTTP responses.
//!
//! Bot programs write these responses, so they are served only from the
//! webhook origin (`WEBHOOK_URL`), a host that never receives the app's
//! session cookie, and always sandboxed: no script, no cookie, no sniffing.

use axum::body::Bytes;
use axum::extract::{Path, RawQuery, State};
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use axum::{Json, Router, routing};
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use disblock_program::{
    Bilingual, French, RESERVED_WEBHOOK_RESPONSE_HEADERS, Value, WebhookSignatureAlgorithm,
};
use ring::hmac;
use serde_json::json;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use disblock_core::error::ApiError;
use disblock_runtime::RuntimeError;
use disblock_runtime::dispatch::{
    IncomingWebhookRequest, WebhookExecutionOutcome, handle_incoming_webhook,
};

const TIMESTAMP_TOLERANCE_SECONDS: u64 = 300;
/// Responses are opaque documents: a browser opening one runs nothing, and no
/// page can frame it.
const WEBHOOK_RESPONSE_POLICY: &str = "sandbox; default-src 'none'; frame-ancestors 'none'";
const MAX_STORED_HEADERS: usize = 50;
const MAX_STORED_HEADER_LEN: usize = 2_000;
const MAX_STORED_QUERY_PARAMS: usize = 50;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/webhooks/{id}/{name}", routing::post(handle))
        .route(
            "/webhooks/websub/feed/{id}",
            routing::get(verify_feed).post(deliver_feed).layer(
                axum::extract::DefaultBodyLimit::max(disblock_program::feeds::MAX_BYTES),
            ),
        )
}

#[derive(serde::Deserialize)]
struct HubChallenge {
    #[serde(rename = "hub.topic")]
    topic: String,
    #[serde(rename = "hub.mode")]
    mode: String,
    #[serde(rename = "hub.challenge")]
    challenge: String,
    #[serde(rename = "hub.lease_seconds")]
    seconds: Option<u64>,
}

async fn verify_feed(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    uri: Uri,
    headers: HeaderMap,
    axum::extract::Query(query): axum::extract::Query<HubChallenge>,
) -> Result<String, StatusCode> {
    if !is_webhook_host(&state.config.webhook.authority, &headers, &uri)
        || query.challenge.is_empty()
        || query.challenge.len() > 4096
        || !state
            .runtime
            .verify_feed(id, &query.topic, &query.mode, query.seconds)
            .await
    {
        return Err(StatusCode::NOT_FOUND);
    }
    Ok(query.challenge)
}

async fn deliver_feed(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    uri: Uri,
    headers: HeaderMap,
    body: Bytes,
) -> StatusCode {
    let signature = headers
        .get("x-hub-signature")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    if !is_webhook_host(&state.config.webhook.authority, &headers, &uri)
        || !state.runtime.wake_feed(id, signature, &body).await
    {
        return StatusCode::NOT_FOUND;
    }
    StatusCode::NO_CONTENT
}

async fn handle(
    State(state): State<AppState>,
    Path((environment_id, name)): Path<(Uuid, String)>,
    method: Method,
    uri: Uri,
    RawQuery(raw_query): RawQuery,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Response, ApiError> {
    if !is_webhook_host(&state.config.webhook.authority, &headers, &uri) {
        return Err(ApiError::NotFound);
    }
    let Some((bot_context, program)) = state
        .runtime
        .load_for_webhook(environment_id)
        .await
        .map_err(runtime_error)?
    else {
        return Err(ApiError::NotFound);
    };

    let spec = program.webhook(&name).ok_or(ApiError::NotFound)?;

    if spec.signature_algorithm != WebhookSignatureAlgorithm::None {
        let sealed = sqlx::query!(
            "SELECT secret_nonce, secret_ciphertext
             FROM bot_webhook_secrets
             WHERE environment_id = $1 AND webhook_name = $2",
            environment_id,
            name,
        )
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| {
            tracing::warn!(
                environment = %environment_id,
                webhook = %name,
                "incoming webhook requires signature verification but no secret is configured"
            );
            ApiError::Unauthorized
        })?;

        let secret = state.cipher.open_webhook_secret(
            environment_id,
            &name,
            &sealed.secret_nonce,
            &sealed.secret_ciphertext,
        )?;
        let now = OffsetDateTime::now_utc().unix_timestamp();
        if !verify_webhook_signature(
            spec.signature_algorithm,
            &secret,
            &spec.signature_header,
            &spec.timestamp_header,
            &headers,
            &body,
            now,
        ) {
            return Err(ApiError::Unauthorized);
        }
    }

    let body_text = std::str::from_utf8(&body)
        .map_err(|_| {
            ApiError::BadRequest(Bilingual::new(
                "webhook body must be valid UTF-8",
                "le corps du webhook doit être en UTF-8 valide",
            ))
        })?
        .to_owned();
    let json = if body_text.trim().is_empty() {
        None
    } else {
        serde_json::from_str::<Value>(&body_text).ok()
    };
    let safe_headers = extract_safe_headers(&headers);
    let query = parse_query(raw_query.as_deref());

    let outcome = handle_incoming_webhook(
        bot_context,
        program,
        IncomingWebhookRequest {
            name,
            method: method.as_str().to_owned(),
            body: body_text,
            json,
            headers: safe_headers,
            query,
        },
    )
    .await;

    Ok(sandboxed(outcome_to_response(outcome)))
}

/// Whether the request reached the server under the webhook origin's name.
/// Under any other name, such as the app's through a misrouted proxy, a bot's
/// response could run where the session cookie is sent.
fn is_webhook_host(expected: &str, headers: &HeaderMap, uri: &Uri) -> bool {
    headers
        .get(header::HOST)
        .and_then(|value| value.to_str().ok())
        .or_else(|| uri.authority().map(axum::http::uri::Authority::as_str))
        .is_some_and(|host| host.trim_end_matches('.').eq_ignore_ascii_case(expected))
}

/// Serve a response a bot's program wrote: its reserved headers dropped, then
/// the sandbox policy set.
fn sandboxed(mut response: Response) -> Response {
    let headers = response.headers_mut();
    for name in RESERVED_WEBHOOK_RESPONSE_HEADERS {
        headers.remove(name);
    }
    headers.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static(WEBHOOK_RESPONSE_POLICY),
    );
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response
}

fn outcome_to_response(outcome: WebhookExecutionOutcome) -> Response {
    match outcome {
        WebhookExecutionOutcome::Response(res) => {
            let status = StatusCode::from_u16(res.status).unwrap_or(StatusCode::OK);
            let mut header_map = HeaderMap::new();
            for (name, value) in res.headers {
                let Ok(header_name) = HeaderName::from_bytes(name.as_bytes()) else {
                    continue;
                };
                let Ok(header_value) = HeaderValue::from_str(&value) else {
                    continue;
                };
                header_map.append(header_name, header_value);
            }
            match res.body {
                Some(body) => (status, header_map, body).into_response(),
                None => (status, header_map).into_response(),
            }
        }
        WebhookExecutionOutcome::CompletedDefault => {
            (StatusCode::OK, Json(json!({ "ok": true }))).into_response()
        }
        WebhookExecutionOutcome::AcceptedAsync => {
            (StatusCode::ACCEPTED, Json(json!({ "accepted": true }))).into_response()
        }
        WebhookExecutionOutcome::Held => (
            StatusCode::SERVICE_UNAVAILABLE,
            error_body(&Bilingual::new(
                "this bot is paused on Disblock",
                "ce bot est en pause sur Disblock",
            )),
        )
            .into_response(),
        WebhookExecutionOutcome::RateLimited(error) => {
            (StatusCode::TOO_MANY_REQUESTS, error_body(&error)).into_response()
        }
        WebhookExecutionOutcome::QuotaExceeded(error) => {
            (StatusCode::TOO_MANY_REQUESTS, error_body(&error)).into_response()
        }
        WebhookExecutionOutcome::Failed(error) => {
            (StatusCode::INTERNAL_SERVER_ERROR, error_body(&error)).into_response()
        }
    }
}

/// An error as every response of the API carries it: in both languages.
fn error_body(error: &Bilingual) -> Json<serde_json::Value> {
    Json(json!({ "error": error.en, "error_fr": error.fr }))
}

fn is_sensitive_incoming_header(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "authorization"
            | "proxy-authorization"
            | "cookie"
            | "set-cookie"
            | "x-disblock-origin-secret"
            | "x-disblock-client-ip"
    )
}

fn extract_safe_headers(headers: &HeaderMap) -> Vec<(String, String)> {
    headers
        .iter()
        .filter(|(name, _)| !is_sensitive_incoming_header(name.as_str()))
        .filter_map(|(name, value)| {
            value.to_str().ok().map(|text| {
                let truncated: String = text.chars().take(MAX_STORED_HEADER_LEN).collect();
                (name.as_str().to_owned(), truncated)
            })
        })
        .take(MAX_STORED_HEADERS)
        .collect()
}

fn parse_query(raw: Option<&str>) -> Vec<(String, String)> {
    let Some(raw) = raw.filter(|value| !value.is_empty()) else {
        return Vec::new();
    };
    let Ok(parsed) = reqwest::Url::parse(&format!("https://disblock.invalid/?{raw}")) else {
        return Vec::new();
    };
    parsed
        .query_pairs()
        .take(MAX_STORED_QUERY_PARAMS)
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect()
}

/// Verify an incoming webhook's HMAC-SHA256 signature in constant time.
pub fn verify_webhook_signature(
    algorithm: WebhookSignatureAlgorithm,
    secret: &str,
    signature_header: &str,
    timestamp_header: &str,
    headers: &HeaderMap,
    body: &[u8],
    now_unix: i64,
) -> bool {
    if secret.is_empty() {
        return false;
    }
    let key = hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes());
    let Some(sig_value) = headers
        .get(signature_header)
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return false;
    };

    match algorithm {
        WebhookSignatureAlgorithm::None => true,
        WebhookSignatureAlgorithm::HmacSha256Hex => {
            let hex_sig = strip_prefix_ignore_ascii_case(sig_value, "sha256=");
            let Ok(decoded) = hex::decode(hex_sig) else {
                return false;
            };
            decoded.len() == 32 && hmac::verify(&key, body, &decoded).is_ok()
        }
        WebhookSignatureAlgorithm::HmacSha256Base64 => {
            let b64_sig = strip_prefix_ignore_ascii_case(sig_value, "sha256=");
            let Ok(decoded) = BASE64.decode(b64_sig) else {
                return false;
            };
            decoded.len() == 32 && hmac::verify(&key, body, &decoded).is_ok()
        }
        WebhookSignatureAlgorithm::HmacSha256Timestamp => {
            if timestamp_header.trim().is_empty() {
                verify_timestamped_stripe_style(&key, sig_value, body, now_unix)
            } else {
                let Some(ts_str) = headers
                    .get(timestamp_header)
                    .and_then(|value| value.to_str().ok())
                    .map(str::trim)
                else {
                    return false;
                };
                if !is_fresh_timestamp(ts_str, now_unix) {
                    return false;
                }
                let hex_sig = strip_prefix_ignore_ascii_case(
                    strip_prefix_ignore_ascii_case(sig_value, "sha256="),
                    "v1=",
                );
                let Ok(decoded) = hex::decode(hex_sig) else {
                    return false;
                };
                if decoded.len() != 32 {
                    return false;
                }
                let mut payload = Vec::with_capacity(ts_str.len() + 1 + body.len());
                payload.extend_from_slice(ts_str.as_bytes());
                payload.push(b'.');
                payload.extend_from_slice(body);
                hmac::verify(&key, &payload, &decoded).is_ok()
            }
        }
    }
}

fn verify_timestamped_stripe_style(
    key: &hmac::Key,
    header_value: &str,
    body: &[u8],
    now_unix: i64,
) -> bool {
    let mut timestamp: Option<&str> = None;
    let mut signatures: Vec<&str> = Vec::new();
    for part in header_value.split(',') {
        let Some((k, v)) = part.trim().split_once('=') else {
            continue;
        };
        match k.trim() {
            "t" if timestamp.is_none() => timestamp = Some(v.trim()),
            "v1" => signatures.push(v.trim()),
            _ => {}
        }
    }
    let Some(ts_str) = timestamp else {
        return false;
    };
    if !is_fresh_timestamp(ts_str, now_unix) {
        return false;
    }
    let mut payload = Vec::with_capacity(ts_str.len() + 1 + body.len());
    payload.extend_from_slice(ts_str.as_bytes());
    payload.push(b'.');
    payload.extend_from_slice(body);
    signatures.into_iter().any(|candidate| {
        let Ok(decoded) = hex::decode(candidate) else {
            return false;
        };
        decoded.len() == 32 && hmac::verify(key, &payload, &decoded).is_ok()
    })
}

fn is_fresh_timestamp(timestamp: &str, now_unix: i64) -> bool {
    timestamp
        .parse::<i64>()
        .ok()
        .is_some_and(|sent| sent.abs_diff(now_unix) <= TIMESTAMP_TOLERANCE_SECONDS)
}

fn strip_prefix_ignore_ascii_case<'a>(value: &'a str, prefix: &str) -> &'a str {
    if value.len() >= prefix.len() && value[..prefix.len()].eq_ignore_ascii_case(prefix) {
        &value[prefix.len()..]
    } else {
        value
    }
}

fn runtime_error(error: RuntimeError) -> ApiError {
    match error {
        RuntimeError::NotFound => ApiError::NotFound,
        RuntimeError::Database(error) => ApiError::Database(error),
        RuntimeError::Crypto(error) => ApiError::Crypto(error),
        RuntimeError::Program(error) => ApiError::BadRequest(error.bilingual()),
        error @ RuntimeError::TokenRejected => ApiError::Discord(error.to_string()),
        RuntimeError::Discord(error) => ApiError::Discord(error.en),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use disblock_runtime::dispatch::WebhookHttpResponse;

    #[test]
    fn verifies_hmac_sha256_hex_with_or_without_prefix() {
        let secret = "whsec_github_test";
        let body = br#"{"action":"opened"}"#;
        let key = hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes());
        let digest = hex::encode(hmac::sign(&key, body));

        let mut headers = HeaderMap::new();
        headers.insert(
            "x-hub-signature-256",
            HeaderValue::from_str(&format!("sha256={digest}")).expect("header"),
        );
        assert!(verify_webhook_signature(
            WebhookSignatureAlgorithm::HmacSha256Hex,
            secret,
            "x-hub-signature-256",
            "",
            &headers,
            body,
            1_800_000_000,
        ));

        headers.insert(
            "x-hub-signature-256",
            HeaderValue::from_str(&digest).expect("header"),
        );
        assert!(verify_webhook_signature(
            WebhookSignatureAlgorithm::HmacSha256Hex,
            secret,
            "x-hub-signature-256",
            "",
            &headers,
            body,
            1_800_000_000,
        ));

        assert!(!verify_webhook_signature(
            WebhookSignatureAlgorithm::HmacSha256Hex,
            secret,
            "x-hub-signature-256",
            "",
            &headers,
            br#"{"action":"tampered"}"#,
            1_800_000_000,
        ));
    }

    #[test]
    fn verifies_hmac_sha256_base64() {
        let secret = "shopify_secret";
        let body = br#"{"id":123}"#;
        let key = hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes());
        let digest = BASE64.encode(hmac::sign(&key, body));

        let mut headers = HeaderMap::new();
        headers.insert(
            "x-shopify-hmac-sha256",
            HeaderValue::from_str(&digest).expect("header"),
        );
        assert!(verify_webhook_signature(
            WebhookSignatureAlgorithm::HmacSha256Base64,
            secret,
            "x-shopify-hmac-sha256",
            "",
            &headers,
            body,
            1_800_000_000,
        ));
        assert!(!verify_webhook_signature(
            WebhookSignatureAlgorithm::HmacSha256Base64,
            "wrong",
            "x-shopify-hmac-sha256",
            "",
            &headers,
            body,
            1_800_000_000,
        ));
    }

    #[test]
    fn verifies_timestamped_hmac_both_combined_and_split_headers() {
        let secret = "whsec_ts";
        let body = br#"{"event":"invoice.paid"}"#;
        let now = 1_800_000_000;
        let mut payload = format!("{now}.").into_bytes();
        payload.extend_from_slice(body);
        let key = hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes());
        let sig = hex::encode(hmac::sign(&key, &payload));

        let mut combined = HeaderMap::new();
        combined.insert(
            "stripe-signature",
            HeaderValue::from_str(&format!("t={now},v1={sig}")).expect("header"),
        );
        assert!(verify_webhook_signature(
            WebhookSignatureAlgorithm::HmacSha256Timestamp,
            secret,
            "stripe-signature",
            "",
            &combined,
            body,
            now + 60,
        ));
        assert!(!verify_webhook_signature(
            WebhookSignatureAlgorithm::HmacSha256Timestamp,
            secret,
            "stripe-signature",
            "",
            &combined,
            body,
            now + 400,
        ));

        let mut split = HeaderMap::new();
        split.insert(
            "x-webhook-timestamp",
            HeaderValue::from_str(&now.to_string()).expect("ts"),
        );
        split.insert(
            "x-webhook-signature",
            HeaderValue::from_str(&format!("sha256={sig}")).expect("sig"),
        );
        assert!(verify_webhook_signature(
            WebhookSignatureAlgorithm::HmacSha256Timestamp,
            secret,
            "x-webhook-signature",
            "x-webhook-timestamp",
            &split,
            body,
            now,
        ));
    }

    #[test]
    fn answers_only_under_the_webhook_host() {
        let uri = Uri::from_static("/webhooks/bot/orders");
        let with_host = |host: &'static str| {
            let mut headers = HeaderMap::new();
            headers.insert(header::HOST, HeaderValue::from_static(host));
            headers
        };
        let expected = "hooks.disblock.org";
        assert!(is_webhook_host(
            expected,
            &with_host("hooks.disblock.org"),
            &uri
        ));
        assert!(is_webhook_host(
            expected,
            &with_host("HOOKS.disblock.org."),
            &uri
        ));
        assert!(!is_webhook_host(expected, &with_host("disblock.org"), &uri));
        assert!(!is_webhook_host(
            expected,
            &with_host("disblock-api.fly.dev"),
            &uri
        ));
        assert!(!is_webhook_host(expected, &HeaderMap::new(), &uri));
        // HTTP/2 carries the host in the request target.
        let absolute = Uri::from_static("https://hooks.disblock.org/webhooks/bot/orders");
        assert!(is_webhook_host(expected, &HeaderMap::new(), &absolute));
    }

    #[test]
    fn sandboxes_responses_written_by_programs() {
        let response = sandboxed(outcome_to_response(WebhookExecutionOutcome::Response(
            WebhookHttpResponse {
                status: 200,
                headers: vec![
                    ("Content-Type".to_owned(), "text/html".to_owned()),
                    (
                        "Set-Cookie".to_owned(),
                        "disblock_session=x; Path=/".to_owned(),
                    ),
                    (
                        "Content-Security-Policy".to_owned(),
                        "script-src *".to_owned(),
                    ),
                ],
                body: Some("<script>alert(1)</script>".to_owned()),
            },
        )));
        let headers = response.headers();
        assert!(headers.get(header::SET_COOKIE).is_none());
        assert_eq!(
            headers
                .get_all(header::CONTENT_SECURITY_POLICY)
                .iter()
                .count(),
            1
        );
        assert_eq!(
            headers.get(header::CONTENT_SECURITY_POLICY),
            Some(&HeaderValue::from_static(WEBHOOK_RESPONSE_POLICY))
        );
        assert_eq!(
            headers.get(header::X_CONTENT_TYPE_OPTIONS),
            Some(&HeaderValue::from_static("nosniff"))
        );

        let default = sandboxed(outcome_to_response(
            WebhookExecutionOutcome::CompletedDefault,
        ));
        assert_eq!(
            default.headers().get(header::CONTENT_SECURITY_POLICY),
            Some(&HeaderValue::from_static(WEBHOOK_RESPONSE_POLICY))
        );
    }

    #[test]
    fn strips_sensitive_headers_from_context() {
        let mut headers = HeaderMap::new();
        headers.insert("authorization", HeaderValue::from_static("Bearer secret"));
        headers.insert("cookie", HeaderValue::from_static("sid=123"));
        headers.insert(
            "x-disblock-origin-secret",
            HeaderValue::from_static("origin"),
        );
        headers.insert("x-github-event", HeaderValue::from_static("push"));

        let safe = extract_safe_headers(&headers);
        assert_eq!(safe, vec![("x-github-event".to_owned(), "push".to_owned())]);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn handles_signed_incoming_webhook_and_returns_custom_response(db: sqlx::PgPool) {
        use crate::config::{Config, WebhookOrigin};
        use crate::ratelimit::RateLimits;
        use disblock_core::crypto::TokenCipher;
        use disblock_runtime::Runtime;
        use disblock_runtime::log::ExecutionLog;
        use std::sync::Arc;

        let owner = Uuid::new_v4();
        let bot_id = Uuid::new_v4();
        let cipher = TokenCipher::new(&[11; 32]);
        let sealed_token = cipher.seal(bot_id, "dummy-token").expect("seal token");
        let secret = "whsec_integration_test";
        let sealed_secret = cipher
            .seal_webhook_secret(bot_id, "orders", secret)
            .expect("seal webhook secret");

        let program = serde_json::json!({
            "handlers": [
                {
                    "trigger": {
                        "type": "webhook_received",
                        "name": "orders",
                        "signature_algorithm": "hmac_sha256_hex",
                        "signature_header": "x-hub-signature-256"
                    },
                    "actions": [
                        {
                            "type": "set_variable",
                            "scope": "bot",
                            "name": "last_order",
                            "value": { "type": "webhook_payload", "path": { "type": "text", "value": "order.id" } }
                        },
                        {
                            "type": "webhook_response",
                            "status": 201,
                            "headers": "X-Webhook-Source: {webhook.header.x-source}",
                            "json_body": {
                                "type": "object_create",
                                "key": { "type": "text", "value": "received" },
                                "value": { "type": "webhook_payload", "path": { "type": "text", "value": "order.id" } }
                            }
                        }
                    ]
                }
            ]
        });

        // An admitted owner: a waiting-list owner's bot is held and runs nothing.
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username, admitted_at)
             VALUES ($1, $2, 'tester', now())",
            owner,
            owner.to_string()
        )
        .execute(&db)
        .await
        .expect("user");
        sqlx::query!(
            "INSERT INTO bots (id, owner_id, application_id, name, enabled)
             VALUES ($1, $2, $3, 'webhook-bot', true)",
            bot_id,
            owner,
            "100000000000000001"
        )
        .execute(&db)
        .await
        .expect("bot");
        let version_id: i64 = sqlx::query_scalar!(
            "INSERT INTO bot_versions
                (bot_id, version, summary, handler_count, subflow_count, workspace, program)
             VALUES ($1, 1, 'webhook test', 1, 0, '{}'::jsonb, $2)
             RETURNING id",
            bot_id,
            program
        )
        .fetch_one(&db)
        .await
        .expect("version");
        sqlx::query!("INSERT INTO bot_environments
                (id, bot_id, slug, application_id, token_nonce, token_ciphertext, deployed_version_id)
             VALUES ($1, $1, 'production', $2, $3, $4, $5)", bot_id, "100000000000000001", sealed_token.nonce, sealed_token.ciphertext, version_id)
        .execute(&db)
        .await
        .expect("production environment");
        sqlx::query!("INSERT INTO bot_webhook_secrets (environment_id, webhook_name, secret_nonce, secret_ciphertext)
             VALUES ($1, 'orders', $2, $3)", bot_id, sealed_secret.nonce, sealed_secret.ciphertext)
        .execute(&db)
        .await
        .expect("secret");

        let _ = rustls::crypto::ring::default_provider().install_default();
        let (log, _writer) = ExecutionLog::spawn(db.clone());
        let public_url = "http://localhost:5173";
        let runtime =
            Runtime::new(db.clone(), cipher.clone(), log, public_url, None).expect("runtime");
        let state = AppState {
            db: db.clone(),
            config: Arc::new(Config {
                database_url: String::new(),
                database_max_connections: 2,
                public_url: public_url.to_owned(),
                webhook: WebhookOrigin {
                    url: "http://127.0.0.1:8080".to_owned(),
                    authority: "127.0.0.1:8080".to_owned(),
                },
                discord_client_id: "id".to_owned(),
                discord_client_secret: "secret".to_owned(),
                encryption_key: [11; 32],
                stripe: None,
                storage: None,
                sentry: None,
                origin_secret: None,
                private_origin: false,
                port: 8080,
                admin_host: "127.0.0.1".to_owned(),
                admin_port: None,
                posthog: None,
                providers: Default::default(),
            }),
            http: reqwest::Client::new(),
            cipher,
            runtime,
            storage: None,
            limits: Arc::new(RateLimits::new(None)),
            environments: Arc::new(crate::environment_locks::EnvironmentLocks::new(&db)),
            posthog: crate::analytics::PosthogClient::disabled(),
        };

        let uri = Uri::from_static("/webhooks/bot/orders");
        let payload = br#"{"order":{"id":"ord_99"}}"#;
        let key = hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes());
        let sig = hex::encode(hmac::sign(&key, payload));
        let mut good_headers = HeaderMap::new();
        good_headers.insert(header::HOST, HeaderValue::from_static("127.0.0.1:8080"));
        good_headers.insert(
            "x-hub-signature-256",
            HeaderValue::from_str(&format!("sha256={sig}")).expect("sig"),
        );
        good_headers.insert("x-source", HeaderValue::from_static("shopify"));

        // Under the app's host, the webhook does not exist, even correctly signed.
        let mut app_host_headers = good_headers.clone();
        app_host_headers.insert(header::HOST, HeaderValue::from_static("localhost:5173"));
        let err = handle(
            State(state.clone()),
            Path((bot_id, "orders".to_owned())),
            Method::POST,
            uri.clone(),
            RawQuery(None),
            app_host_headers,
            Bytes::from_static(payload),
        )
        .await
        .expect_err("the app's host must not serve webhooks");
        assert!(matches!(err, ApiError::NotFound));

        // Invalid signature is rejected with 401 before touching quota.
        let mut bad_headers = HeaderMap::new();
        bad_headers.insert(header::HOST, HeaderValue::from_static("127.0.0.1:8080"));
        bad_headers.insert(
            "x-hub-signature-256",
            HeaderValue::from_static("sha256=deadbeef"),
        );
        let err = handle(
            State(state.clone()),
            Path((bot_id, "orders".to_owned())),
            Method::POST,
            uri.clone(),
            RawQuery(None),
            bad_headers,
            Bytes::from_static(payload),
        )
        .await
        .expect_err("invalid signature must fail");
        assert!(matches!(err, ApiError::Unauthorized));

        // Valid signature executes the handler and returns the custom 201 response.
        let response = handle(
            State(state.clone()),
            Path((bot_id, "orders".to_owned())),
            Method::POST,
            uri,
            RawQuery(None),
            good_headers,
            Bytes::from_static(payload),
        )
        .await
        .expect("valid webhook");

        assert_eq!(response.status(), StatusCode::CREATED);
        assert_eq!(
            response
                .headers()
                .get("x-webhook-source")
                .and_then(|v| v.to_str().ok()),
            Some("shopify")
        );
        assert_eq!(
            response.headers().get(header::CONTENT_SECURITY_POLICY),
            Some(&HeaderValue::from_static(WEBHOOK_RESPONSE_POLICY))
        );
        let body_bytes = axum::body::to_bytes(response.into_body(), 16_384)
            .await
            .expect("body");
        let json_resp: serde_json::Value =
            serde_json::from_slice(&body_bytes).expect("json response");
        assert_eq!(json_resp, serde_json::json!({ "received": "ord_99" }));

        let saved_val: serde_json::Value = sqlx::query_scalar!("SELECT value FROM bot_variables WHERE environment_id = $1 AND scope = 'bot' AND name = 'last_order'", bot_id)
        .fetch_one(&db)
        .await
        .expect("saved bot var");
        assert_eq!(saved_val, serde_json::json!("ord_99"));
    }
}
