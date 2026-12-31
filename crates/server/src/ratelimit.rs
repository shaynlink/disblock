//! Per-client request limits, so one client cannot exhaust the API or
//! Discord's limits for everyone else.

use std::net::{IpAddr, SocketAddr};
use std::num::NonZeroU32;
use std::time::Duration;

use axum::Json;
use axum::extract::{ConnectInfo, Request, State};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use governor::clock::{Clock, DefaultClock};
use governor::{DefaultKeyedRateLimiter, Quota, RateLimiter};
use serde_json::json;
use uuid::Uuid;

use crate::AppState;
use disblock_core::plans::Plan;

/// Header the Cloudflare Worker sets with the shared origin secret.
const ORIGIN_SECRET_HEADER: &str = "x-disblock-origin-secret";
/// Header the Cloudflare Worker sets with the browser's IP address.
const CLIENT_IP_HEADER: &str = "x-disblock-client-ip";
/// Set by Fly.io's edge, which clients cannot forge.
const FLY_CLIENT_IP_HEADER: &str = "fly-client-ip";

/// Dashboards poll every few seconds, so ordinary reads get room to spare.
const GENERAL_PER_MINUTE: NonZeroU32 = NonZeroU32::new(300).expect("non-zero");
const GENERAL_BURST: NonZeroU32 = NonZeroU32::new(100).expect("non-zero");
/// Sign in, bot creation, program saves and billing call Discord or Stripe.
const SENSITIVE_PER_MINUTE: NonZeroU32 = NonZeroU32::new(20).expect("non-zero");
const SENSITIVE_BURST: NonZeroU32 = NonZeroU32::new(10).expect("non-zero");
/// Hosted applications call the public API and renew their tokens for all their
/// users from a few addresses: the limit that counts there is the account's.
const PUBLIC_API_PER_MINUTE: NonZeroU32 = NonZeroU32::new(3_000).expect("non-zero");
const PUBLIC_API_BURST: NonZeroU32 = NonZeroU32::new(500).expect("non-zero");

/// A page of the Cloud, or the editor, shows many images at once.
const IMAGES_PER_MINUTE: NonZeroU32 = NonZeroU32::new(1_200).expect("non-zero");
const IMAGES_BURST: NonZeroU32 = NonZeroU32::new(400).expect("non-zero");

pub struct RateLimits {
    images: DefaultKeyedRateLimiter<IpAddr>,
    general: DefaultKeyedRateLimiter<IpAddr>,
    sensitive: DefaultKeyedRateLimiter<IpAddr>,
    public_api: DefaultKeyedRateLimiter<IpAddr>,
    /// The accounts calling the public API, one limiter per plan.
    accounts: [DefaultKeyedRateLimiter<Uuid>; Plan::ALL.len()],
    origin_secret: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Bucket {
    Exempt,
    Images,
    General,
    Sensitive,
    PublicApi,
}

impl RateLimits {
    /// `origin_secret` is shared with the Cloudflare Worker; without it, the
    /// client IP header it forwards is ignored.
    pub fn new(origin_secret: Option<String>) -> Self {
        Self {
            images: RateLimiter::keyed(
                Quota::per_minute(IMAGES_PER_MINUTE).allow_burst(IMAGES_BURST),
            ),
            general: RateLimiter::keyed(
                Quota::per_minute(GENERAL_PER_MINUTE).allow_burst(GENERAL_BURST),
            ),
            sensitive: RateLimiter::keyed(
                Quota::per_minute(SENSITIVE_PER_MINUTE).allow_burst(SENSITIVE_BURST),
            ),
            public_api: RateLimiter::keyed(
                Quota::per_minute(PUBLIC_API_PER_MINUTE).allow_burst(PUBLIC_API_BURST),
            ),
            accounts: Plan::ALL.map(|plan| {
                RateLimiter::keyed(Quota::per_minute(plan.limits().api_requests_per_minute))
            }),
            origin_secret,
        }
    }

    /// Forget clients whose limits have fully recovered, to bound memory.
    pub fn forget_idle_clients(&self) {
        self.images.retain_recent();
        self.general.retain_recent();
        self.sensitive.retain_recent();
        self.public_api.retain_recent();
        for accounts in &self.accounts {
            accounts.retain_recent();
        }
    }

    /// Count a request to the public API against the account its token stands
    /// for, or say how long to wait. `plan` is the account's best one.
    pub fn check_account(&self, user_id: Uuid, plan: Plan) -> Result<(), Duration> {
        self.accounts[plan as usize]
            .check_key(&user_id)
            .map_err(|not_until| not_until.wait_time_from(DefaultClock::default().now()))
    }

    /// Whether the Cloudflare Worker sent the request: it alone knows the secret.
    pub fn is_from_worker(&self, headers: &HeaderMap) -> bool {
        self.origin_secret.as_deref().is_some_and(|secret| {
            headers
                .get(ORIGIN_SECRET_HEADER)
                .is_some_and(|sent| constant_time_eq(sent.as_bytes(), secret.as_bytes()))
        })
    }

    /// The browser's address: the one the Worker vouches for, else Fly's edge
    /// view, else the TCP peer.
    fn client_ip(&self, headers: &HeaderMap, peer: SocketAddr) -> IpAddr {
        let header_ip = |name: &str| {
            headers
                .get(name)
                .and_then(|value| value.to_str().ok())
                .and_then(|value| value.trim().parse::<IpAddr>().ok())
        };
        self.is_from_worker(headers)
            .then(|| header_ip(CLIENT_IP_HEADER))
            .flatten()
            .or_else(|| header_ip(FLY_CLIENT_IP_HEADER))
            .unwrap_or_else(|| peer.ip())
    }
}

fn bucket(method: &Method, path: &str) -> Bucket {
    let path = path.trim_end_matches('/');
    // Discord's interaction webhooks are signed and all come from Discord's
    // few addresses: one client limit would throttle every bot at once.
    if path == "/api/health" || path == "/api/stripe/webhook" || path.starts_with("/interactions/")
    {
        return Bucket::Exempt;
    }
    if path == "/mcp"
        || path.starts_with("/api/v1/")
        || path.starts_with("/.well-known/")
        || matches!(path, "/api/oauth/token" | "/api/oauth/revoke")
    {
        return Bucket::PublicApi;
    }
    if method == Method::GET && path.contains("/media/") && path.ends_with("/file") {
        return Bucket::Images;
    }
    let sensitive = matches!(
        path,
        "/api/auth/login"
            | "/api/auth/callback"
            | "/api/billing/checkout"
            | "/api/billing/portal"
            | "/api/oauth/authorization"
            | "/api/oauth/register"
    ) || (method == Method::POST && path == "/api/bots")
        // They call an address the user chose.
        || (method == Method::POST
            && path.contains("/outgoing-webhooks/")
            && (path.ends_with("/test") || path.ends_with("/replay")))
        || (method == Method::PUT && path.ends_with("/program"))
        || (method == Method::POST && path.ends_with("/program/check"))
        || (method == Method::DELETE && path == "/api/account");
    if sensitive {
        Bucket::Sensitive
    } else {
        Bucket::General
    }
}

/// Compare secrets without leaking how many leading bytes match.
pub(crate) fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    left.len() == right.len()
        && left
            .iter()
            .zip(right)
            .fold(0, |acc, (a, b)| std::hint::black_box(acc | (a ^ b)))
            == 0
}

pub async fn limit(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    request: Request,
    next: Next,
) -> Response {
    let limits = &state.limits;
    let limiter = match bucket(request.method(), request.uri().path()) {
        Bucket::Exempt => return next.run(request).await,
        Bucket::Images => &limits.images,
        Bucket::General => &limits.general,
        Bucket::Sensitive => &limits.sensitive,
        Bucket::PublicApi => &limits.public_api,
    };
    let ip = limits.client_ip(request.headers(), peer);

    match limiter.check_key(&ip) {
        Ok(()) => next.run(request).await,
        Err(not_until) => {
            let wait = not_until.wait_time_from(DefaultClock::default().now());
            too_many_requests(wait)
        }
    }
}

/// What `Retry-After` says: at least a second.
pub(crate) fn retry_after_seconds(wait: Duration) -> u64 {
    wait.as_secs().max(1)
}

fn too_many_requests(wait: Duration) -> Response {
    let seconds = retry_after_seconds(wait);
    let mut response = (
        StatusCode::TOO_MANY_REQUESTS,
        Json(json!({
            "error": format!("too many requests, try again in {seconds} s"),
            "error_fr": format!("trop de requêtes, réessayez dans {seconds} s"),
        })),
    )
        .into_response();
    response
        .headers_mut()
        .insert(header::RETRY_AFTER, HeaderValue::from(seconds));
    response
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_routes() {
        assert_eq!(bucket(&Method::GET, "/api/health"), Bucket::Exempt);
        assert_eq!(bucket(&Method::POST, "/api/stripe/webhook"), Bucket::Exempt);
        assert_eq!(
            bucket(
                &Method::POST,
                "/interactions/00000000-0000-0000-0000-000000000000"
            ),
            Bucket::Exempt
        );
        assert_eq!(bucket(&Method::GET, "/api/auth/login"), Bucket::Sensitive);
        assert_eq!(bucket(&Method::POST, "/api/bots"), Bucket::Sensitive);
        for (path, expected) in [
            ("/api/bots/1/program/check", Bucket::Sensitive),
            ("/api/bots/1/outgoing-webhooks", Bucket::General),
            ("/api/bots/1/outgoing-webhooks/2/test", Bucket::Sensitive),
            (
                "/api/bots/1/outgoing-webhooks/2/deliveries/3/replay",
                Bucket::Sensitive,
            ),
        ] {
            assert_eq!(bucket(&Method::POST, path), expected, "{path}");
        }
        assert_eq!(bucket(&Method::GET, "/api/bots"), Bucket::General);
        assert_eq!(
            bucket(&Method::GET, "/api/bots/1/media/42/file"),
            Bucket::Images
        );
        assert_eq!(bucket(&Method::POST, "/api/bots/1/media"), Bucket::General);
        assert_eq!(
            bucket(&Method::PUT, "/api/bots/42/program"),
            Bucket::Sensitive
        );
        assert_eq!(
            bucket(&Method::GET, "/api/bots/42/executions"),
            Bucket::General
        );
        assert_eq!(bucket(&Method::GET, "/api/v1/bots"), Bucket::PublicApi);
        assert_eq!(bucket(&Method::POST, "/mcp"), Bucket::PublicApi);
        assert_eq!(bucket(&Method::POST, "/api/oauth/token"), Bucket::PublicApi);
        assert_eq!(
            bucket(&Method::POST, "/api/oauth/register"),
            Bucket::Sensitive
        );
    }

    #[test]
    fn trusts_the_forwarded_ip_only_with_the_secret() {
        let peer: SocketAddr = "10.0.0.1:443".parse().expect("addr");
        let limits = RateLimits::new(Some("s".repeat(32)));
        let mut headers = HeaderMap::new();
        headers.insert(CLIENT_IP_HEADER, HeaderValue::from_static("203.0.113.7"));
        headers.insert(
            FLY_CLIENT_IP_HEADER,
            HeaderValue::from_static("198.51.100.2"),
        );

        assert_eq!(
            limits.client_ip(&headers, peer),
            "198.51.100.2".parse::<IpAddr>().expect("ip")
        );

        headers.insert(ORIGIN_SECRET_HEADER, HeaderValue::from_static("wrong"));
        assert_eq!(
            limits.client_ip(&headers, peer),
            "198.51.100.2".parse::<IpAddr>().expect("ip")
        );

        headers.insert(
            ORIGIN_SECRET_HEADER,
            HeaderValue::from_str(&"s".repeat(32)).expect("value"),
        );
        assert_eq!(
            limits.client_ip(&headers, peer),
            "203.0.113.7".parse::<IpAddr>().expect("ip")
        );
    }

    #[test]
    fn rejects_bursts_beyond_the_quota() {
        let limits = RateLimits::new(None);
        let ip: IpAddr = "203.0.113.9".parse().expect("ip");
        let allowed = (0..SENSITIVE_BURST.get() + 5)
            .filter(|_| limits.sensitive.check_key(&ip).is_ok())
            .count();
        assert_eq!(allowed, SENSITIVE_BURST.get() as usize);
    }
}
