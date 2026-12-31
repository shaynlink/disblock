use std::env;
use std::str::FromStr;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use disblock_core::storage::StorageConfig;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("environment variable {0} is not set")]
    Missing(&'static str),
    #[error("environment variable {name} is invalid: {reason}")]
    Invalid {
        name: &'static str,
        reason: &'static str,
    },
}

pub struct Config {
    pub database_url: String,
    /// Connections the pool opens at most, shared by the API and every bot.
    pub database_max_connections: u32,
    /// Origin the app is served from, without trailing slash.
    pub public_url: String,
    /// Origin incoming webhooks are served from, without trailing slash.
    pub webhook: WebhookOrigin,
    pub discord_client_id: String,
    pub discord_client_secret: String,
    pub encryption_key: [u8; 32],
    /// Stripe is optional locally, but its four values must be configured as a set.
    pub stripe: Option<StripeConfig>,
    /// Where the images of the Cloud are stored; the Cloud is closed without it.
    pub storage: Option<StorageConfig>,
    /// Error tracking is disabled until a DSN is explicitly configured.
    pub sentry: Option<SentryConfig>,
    /// Shared with the Cloudflare Worker, which then vouches for client IPs.
    pub origin_secret: Option<String>,
    /// Answer only what the Worker forwards (`PRIVATE_ORIGIN=true`), so whatever
    /// guards the Worker cannot be bypassed through the Fly address.
    pub private_origin: bool,
    pub port: u16,
    /// Bind address for the private admin listener (`fly-local-6pn` on Fly, `127.0.0.1` locally).
    pub admin_host: String,
    /// Private admin listener port (`8081` by default; `None` when `ADMIN_PORT=0`).
    pub admin_port: Option<u16>,
    /// PostHog event capture and HogQL query configuration.
    pub posthog: Option<PosthogConfig>,
    /// External infrastructure/platform provider credentials for the private admin monitor.
    pub providers: ProvidersConfig,
}

/// Where incoming webhooks are served. Bot programs write their responses, so
/// they never share a host with the app: the session cookie, set without a
/// `Domain`, is not sent there.
pub struct WebhookOrigin {
    /// The origin, without trailing slash: `https://hooks.disblock.org`.
    pub url: String,
    /// `host[:port]` as clients send it in `Host`, to refuse webhook requests
    /// that reach the server under any other name.
    pub authority: String,
}

/// Server-only Stripe credentials and the Prices to sell.
pub struct StripeConfig {
    pub secret_key: String,
    pub webhook_secret: String,
    pub nano: PlanPrices,
    pub starter: PlanPrices,
    pub pro: PlanPrices,
    pub ultra: PlanPrices,
    pub max: PlanPrices,
    /// One-time Prices of the credit top-ups, in the order of
    /// `plans::CREDIT_TOP_UPS_CENTS`.
    pub credits: [String; 3],
    /// Optional Stripe Coupon ID granting the referred-user first-month discount (#33).
    pub referral_coupon_id: Option<String>,
}

/// Optional PostHog ingestion and HogQL Query API configuration.
#[derive(Debug, Clone)]
pub struct PosthogConfig {
    pub project_api_key: String,
    pub personal_api_key: Option<String>,
    pub project_id: Option<String>,
    pub ingest_host: String,
    pub app_host: String,
}

/// Optional read-only provider credentials used exclusively by the private admin listener.
#[derive(Debug, Clone)]
pub struct ProvidersConfig {
    pub fly_api_token: Option<String>,
    pub fly_app_name: Option<String>,
    pub fly_org_slug: Option<String>,
    pub neon_api_key: Option<String>,
    pub neon_project_id: Option<String>,
    pub neon_org_id: Option<String>,
    pub cloudflare_api_token: Option<String>,
    pub cloudflare_account_id: Option<String>,
    pub cloudflare_zone_id: Option<String>,
    pub cloudflare_worker_name: String,
    pub sentry_auth_token: Option<String>,
    pub sentry_org: String,
    pub sentry_server_project: String,
    pub sentry_web_project: String,
    pub sentry_base_url: String,
    pub github_token: Option<String>,
    pub github_repo: String,
}

impl Default for ProvidersConfig {
    fn default() -> Self {
        Self {
            fly_api_token: None,
            fly_app_name: None,
            fly_org_slug: None,
            neon_api_key: None,
            neon_project_id: None,
            neon_org_id: None,
            cloudflare_api_token: None,
            cloudflare_account_id: None,
            cloudflare_zone_id: None,
            cloudflare_worker_name: "disblock".to_owned(),
            sentry_auth_token: None,
            sentry_org: "nvbes".to_owned(),
            sentry_server_project: "disblock-server".to_owned(),
            sentry_web_project: "disblock-web".to_owned(),
            sentry_base_url: "https://sentry.io".to_owned(),
            github_token: None,
            github_repo: "shaynlink/disblock".to_owned(),
        }
    }
}

/// The recurring Prices of one paid plan.
pub struct PlanPrices {
    pub month: String,
    pub year: String,
}

/// Sentry is intentionally opt-in so local development never exports telemetry.
pub struct SentryConfig {
    pub dsn: String,
    pub environment: String,
    pub release: Option<String>,
    pub traces_sample_rate: f32,
}

impl Config {
    pub fn from_env() -> Result<Self, ConfigError> {
        let public_url = public_origin(&required("PUBLIC_URL")?)?;

        let webhook = webhook_origin(&public_url, &required("WEBHOOK_URL")?)?;

        let encryption_key = STANDARD
            .decode(required("ENCRYPTION_KEY")?.trim())
            .ok()
            .and_then(|bytes| <[u8; 32]>::try_from(bytes).ok())
            .ok_or(ConfigError::Invalid {
                name: "ENCRYPTION_KEY",
                reason: "must be 32 bytes encoded in base64 (openssl rand -base64 32)",
            })?;

        let port = match env::var("PORT") {
            Ok(value) => value.parse().map_err(|_| ConfigError::Invalid {
                name: "PORT",
                reason: "must be a port number",
            })?,
            Err(_) => 8080,
        };

        let stripe = stripe_from_env()?;
        let storage = storage_from(env_non_empty)?;
        let sentry = sentry_from_env()?;
        let origin_secret = env::var("ORIGIN_SECRET")
            .ok()
            .filter(|value| !value.trim().is_empty());
        if origin_secret
            .as_ref()
            .is_some_and(|secret| secret.len() < 32)
        {
            return Err(ConfigError::Invalid {
                name: "ORIGIN_SECRET",
                reason: "must be at least 32 characters (openssl rand -hex 32)",
            });
        }
        let private_origin = private_origin(
            env::var("PRIVATE_ORIGIN").ok().as_deref(),
            origin_secret.is_some(),
        )?;

        let database_max_connections =
            database_max_connections(env::var("DATABASE_MAX_CONNECTIONS").ok().as_deref())?;
        let (admin_host, admin_port) = admin_from_env()?;
        let posthog = posthog_from_env();
        let providers = providers_from_env();

        Ok(Self {
            database_url: required("DATABASE_URL")?,
            database_max_connections,
            public_url,
            webhook,
            discord_client_id: required("DISCORD_CLIENT_ID")?,
            discord_client_secret: required("DISCORD_CLIENT_SECRET")?,
            encryption_key,
            stripe,
            storage,
            sentry,
            origin_secret,
            private_origin,
            port,
            admin_host,
            admin_port,
            posthog,
            providers,
        })
    }

    /// Cookies are `Secure` everywhere except local development over http.
    pub fn secure_cookies(&self) -> bool {
        self.public_url.starts_with("https://")
    }

    pub fn oauth_redirect_uri(&self) -> String {
        format!("{}/api/auth/callback", self.public_url)
    }
}

/// Read `PRIVATE_ORIGIN`. Without the shared secret the Worker cannot be told
/// from anyone else, and the server would refuse every request.
fn private_origin(raw: Option<&str>, has_origin_secret: bool) -> Result<bool, ConfigError> {
    let invalid = |reason| ConfigError::Invalid {
        name: "PRIVATE_ORIGIN",
        reason,
    };
    match raw.map(str::trim) {
        None | Some("" | "false") => Ok(false),
        Some("true") if has_origin_secret => Ok(true),
        Some("true") => Err(invalid("needs ORIGIN_SECRET, shared with the Worker")),
        Some(_) => Err(invalid("must be true or false")),
    }
}

/// Read `PUBLIC_URL`: a bare origin where the web app is served. It is used to
/// construct OAuth callback URLs, so accepting a path would duplicate it.
fn public_origin(raw: &str) -> Result<String, ConfigError> {
    let invalid = |reason| ConfigError::Invalid {
        name: "PUBLIC_URL",
        reason,
    };
    let url = reqwest::Url::parse(raw.trim())
        .map_err(|_| invalid("must be an origin such as https://disblock.org"))?;
    let host = url
        .host_str()
        .ok_or_else(|| invalid("must be an origin such as https://disblock.org"))?;
    let loopback = matches!(host, "localhost" | "127.0.0.1" | "[::1]");
    if !(url.scheme() == "https" || (url.scheme() == "http" && loopback)) {
        return Err(invalid("must use https outside of a loopback address"));
    }
    if url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(invalid(
            "must be a bare origin, without path, query or credentials",
        ));
    }
    Ok(url.as_str().trim_end_matches('/').to_owned())
}

/// Read `WEBHOOK_URL`: a bare https origin (http only on a loopback address)
/// whose host differs from the app's.
fn webhook_origin(public_url: &str, raw: &str) -> Result<WebhookOrigin, ConfigError> {
    let invalid = |reason| ConfigError::Invalid {
        name: "WEBHOOK_URL",
        reason,
    };
    let url = reqwest::Url::parse(raw.trim())
        .map_err(|_| invalid("must be an origin such as https://hooks.disblock.org"))?;
    let host = url
        .host_str()
        .ok_or_else(|| invalid("must be an origin such as https://hooks.disblock.org"))?;
    let loopback = matches!(host, "localhost" | "127.0.0.1" | "[::1]");
    if !(url.scheme() == "https" || (url.scheme() == "http" && loopback)) {
        return Err(invalid("must use https outside of a loopback address"));
    }
    if url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(invalid(
            "must be a bare origin, without path, query or credentials",
        ));
    }
    let app_host = reqwest::Url::parse(public_url)
        .ok()
        .and_then(|app| app.host_str().map(str::to_owned));
    // Cookies ignore ports: another port on the app's host would still
    // receive the session cookie.
    if app_host.as_deref() == Some(host) {
        return Err(invalid(
            "must use another host than PUBLIC_URL, so webhook responses never run where the session cookie is sent",
        ));
    }
    let authority = match url.port() {
        Some(port) => format!("{host}:{port}"),
        None => host.to_owned(),
    };
    Ok(WebhookOrigin {
        url: url.as_str().trim_end_matches('/').to_owned(),
        authority,
    })
}

/// The object storage variables, all set or all unset.
fn storage_from(
    lookup: impl Fn(&str) -> Option<String>,
) -> Result<Option<StorageConfig>, ConfigError> {
    let values = [
        "R2_ENDPOINT",
        "R2_BUCKET",
        "R2_ACCESS_KEY_ID",
        "R2_SECRET_ACCESS_KEY",
    ]
    .map(lookup);
    if values.iter().all(Option::is_none) {
        return Ok(None);
    }
    let [
        Some(endpoint),
        Some(bucket),
        Some(access_key_id),
        Some(secret_access_key),
    ] = values
    else {
        return Err(ConfigError::Invalid {
            name: "R2_*",
            reason: "the endpoint, bucket, access key ID and secret access key must be set together",
        });
    };
    let invalid = ConfigError::Invalid {
        name: "R2_ENDPOINT",
        reason: "must be an https origin such as https://<account>.r2.cloudflarestorage.com, without the bucket",
    };
    let Ok(endpoint) = reqwest::Url::parse(&endpoint) else {
        return Err(invalid);
    };
    let loopback = matches!(
        endpoint.host_str(),
        Some("localhost" | "127.0.0.1" | "[::1]")
    );
    let secure = endpoint.scheme() == "https" || (endpoint.scheme() == "http" && loopback);
    if !secure || endpoint.path() != "/" || endpoint.query().is_some() {
        return Err(invalid);
    }
    Ok(Some(StorageConfig {
        endpoint,
        bucket,
        access_key_id,
        secret_access_key,
    }))
}

fn sentry_from_env() -> Result<Option<SentryConfig>, ConfigError> {
    let Some(dsn) = env::var("SENTRY_DSN")
        .ok()
        .filter(|value| !value.trim().is_empty())
    else {
        return Ok(None);
    };
    sentry::types::Dsn::from_str(&dsn).map_err(|_| ConfigError::Invalid {
        name: "SENTRY_DSN",
        reason: "must be a valid Sentry DSN",
    })?;

    let traces_sample_rate = env::var("SENTRY_TRACES_SAMPLE_RATE")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .map(|value| {
            value.parse::<f32>().map_err(|_| ConfigError::Invalid {
                name: "SENTRY_TRACES_SAMPLE_RATE",
                reason: "must be a number between 0 and 1",
            })
        })
        .transpose()?
        .unwrap_or(0.1);
    if !(0.0..=1.0).contains(&traces_sample_rate) {
        return Err(ConfigError::Invalid {
            name: "SENTRY_TRACES_SAMPLE_RATE",
            reason: "must be a number between 0 and 1",
        });
    }

    Ok(Some(SentryConfig {
        dsn,
        environment: env::var("SENTRY_ENVIRONMENT")
            .ok()
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| "development".to_owned()),
        release: env::var("RELEASE_VERSION")
            .ok()
            .filter(|value| !value.trim().is_empty()),
        traces_sample_rate,
    }))
}

/// The Stripe variables, all set or all unset.
const STRIPE_VARIABLES: [&str; 15] = [
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "STRIPE_PRICE_NANO_MONTH",
    "STRIPE_PRICE_NANO_YEAR",
    "STRIPE_PRICE_STARTER_MONTH",
    "STRIPE_PRICE_STARTER_YEAR",
    "STRIPE_PRICE_PRO_MONTH",
    "STRIPE_PRICE_PRO_YEAR",
    "STRIPE_PRICE_ULTRA_MONTH",
    "STRIPE_PRICE_ULTRA_YEAR",
    "STRIPE_PRICE_MAX_MONTH",
    "STRIPE_PRICE_MAX_YEAR",
    "STRIPE_PRICE_CREDITS_5",
    "STRIPE_PRICE_CREDITS_10",
    "STRIPE_PRICE_CREDITS_20",
];

fn stripe_from_env() -> Result<Option<StripeConfig>, ConfigError> {
    stripe_from(|name| env::var(name).ok().filter(|value| !value.trim().is_empty()))
}

fn stripe_from(
    lookup: impl Fn(&str) -> Option<String>,
) -> Result<Option<StripeConfig>, ConfigError> {
    let values: Vec<Option<String>> = STRIPE_VARIABLES.iter().map(|name| lookup(name)).collect();
    if values.iter().all(Option::is_none) {
        return Ok(None);
    }
    let incomplete = || ConfigError::Invalid {
        name: "STRIPE_*",
        reason: "the secret key, webhook secret and the thirteen STRIPE_PRICE_* values must be set together",
    };
    let values: Vec<String> = values
        .into_iter()
        .map(|value| value.map(|value| value.trim().to_owned()))
        .collect::<Option<_>>()
        .ok_or_else(incomplete)?;
    for (name, value) in STRIPE_VARIABLES.into_iter().zip(&values) {
        let (prefixes, reason) = stripe_prefixes(name);
        if !prefixes.iter().any(|prefix| value.starts_with(prefix)) {
            return Err(ConfigError::Invalid { name, reason });
        }
    }
    let [
        secret_key,
        webhook_secret,
        nano_month,
        nano_year,
        starter_month,
        starter_year,
        pro_month,
        pro_year,
        ultra_month,
        ultra_year,
        max_month,
        max_year,
        credits_5,
        credits_10,
        credits_20,
    ]: [String; 15] = values.try_into().map_err(|_| incomplete())?;
    Ok(Some(StripeConfig {
        secret_key,
        webhook_secret,
        nano: PlanPrices {
            month: nano_month,
            year: nano_year,
        },
        starter: PlanPrices {
            month: starter_month,
            year: starter_year,
        },
        pro: PlanPrices {
            month: pro_month,
            year: pro_year,
        },
        ultra: PlanPrices {
            month: ultra_month,
            year: ultra_year,
        },
        max: PlanPrices {
            month: max_month,
            year: max_year,
        },
        credits: [credits_5, credits_10, credits_20],
        referral_coupon_id: lookup("STRIPE_REFERRAL_COUPON_ID")
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty()),
    }))
}

/// The ID prefixes a Stripe variable accepts. Stripe itself would only refuse
/// a Product ID or publishable key at checkout, with an opaque HTTP 400.
fn stripe_prefixes(name: &str) -> (&'static [&'static str], &'static str) {
    match name {
        "STRIPE_SECRET_KEY" => (
            &["sk_", "rk_"],
            "must be a secret or restricted key (sk_... or rk_...)",
        ),
        "STRIPE_WEBHOOK_SECRET" => (&["whsec_"], "must be a webhook signing secret (whsec_...)"),
        _ => (
            &["price_"],
            "must be a Price ID (price_...), not a Product ID",
        ),
    }
}

fn admin_from_env() -> Result<(String, Option<u16>), ConfigError> {
    admin_from(|name| env::var(name).ok())
}

fn admin_from(
    lookup: impl Fn(&str) -> Option<String>,
) -> Result<(String, Option<u16>), ConfigError> {
    let port = match lookup("ADMIN_PORT").filter(|value| !value.trim().is_empty()) {
        Some(value) => match value.trim().parse::<u16>() {
            Ok(0) => None,
            Ok(port) => Some(port),
            Err(_) => {
                return Err(ConfigError::Invalid {
                    name: "ADMIN_PORT",
                    reason: "must be a port number (or 0 to disable)",
                });
            }
        },
        None => Some(8081),
    };
    let on_fly = lookup("FLY_APP_NAME")
        .or_else(|| lookup("FLY_MACHINE_ID"))
        .is_some_and(|value| !value.trim().is_empty());
    let host = lookup("ADMIN_HOST")
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| {
            if on_fly {
                "fly-local-6pn".to_owned()
            } else {
                "127.0.0.1".to_owned()
            }
        });
    Ok((host, port))
}

fn non_empty(lookup: impl Fn(&str) -> Option<String>, name: &str) -> Option<String> {
    lookup(name)
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}

fn env_non_empty(name: &str) -> Option<String> {
    non_empty(|key| env::var(key).ok(), name)
}

fn posthog_from_env() -> Option<PosthogConfig> {
    posthog_from(|key| env::var(key).ok())
}

fn posthog_from(lookup: impl Fn(&str) -> Option<String>) -> Option<PosthogConfig> {
    let project_api_key = non_empty(&lookup, "POSTHOG_PROJECT_API_KEY")
        .or_else(|| non_empty(&lookup, "VITE_POSTHOG_KEY"));
    let personal_api_key = non_empty(&lookup, "POSTHOG_PERSONAL_API_KEY");
    let project_id = non_empty(&lookup, "POSTHOG_PROJECT_ID");

    if project_api_key.is_none() && personal_api_key.is_none() && project_id.is_none() {
        return None;
    }

    let ingest_host = non_empty(&lookup, "POSTHOG_HOST")
        .or_else(|| non_empty(&lookup, "VITE_POSTHOG_HOST"))
        .unwrap_or_else(|| "https://eu.i.posthog.com".to_owned())
        .trim_end_matches('/')
        .to_owned();
    let app_host = non_empty(&lookup, "POSTHOG_APP_HOST")
        .unwrap_or_else(|| derive_posthog_app_host(&ingest_host))
        .trim_end_matches('/')
        .to_owned();

    Some(PosthogConfig {
        project_api_key: project_api_key.unwrap_or_default(),
        personal_api_key,
        project_id,
        ingest_host,
        app_host,
    })
}

fn derive_posthog_app_host(ingest_host: &str) -> String {
    if ingest_host.contains(".i.posthog.com") {
        ingest_host.replace(".i.posthog.com", ".posthog.com")
    } else if ingest_host.contains("i.posthog.com") {
        ingest_host.replace("i.posthog.com", "us.posthog.com")
    } else {
        ingest_host.to_owned()
    }
}

fn providers_from_env() -> ProvidersConfig {
    ProvidersConfig {
        fly_api_token: env_non_empty("FLY_API_TOKEN"),
        fly_app_name: env_non_empty("FLY_APP").or_else(|| env_non_empty("FLY_APP_NAME")),
        fly_org_slug: env_non_empty("FLY_ORG_SLUG"),
        neon_api_key: env_non_empty("NEON_API_KEY"),
        neon_project_id: env_non_empty("NEON_PROJECT_ID"),
        neon_org_id: env_non_empty("NEON_ORG_ID"),
        cloudflare_api_token: env_non_empty("CLOUDFLARE_API_TOKEN"),
        cloudflare_account_id: env_non_empty("CLOUDFLARE_ACCOUNT_ID"),
        cloudflare_zone_id: env_non_empty("CLOUDFLARE_ZONE_ID"),
        cloudflare_worker_name: env_non_empty("CLOUDFLARE_WORKER_NAME")
            .unwrap_or_else(|| "disblock".to_owned()),
        sentry_auth_token: env_non_empty("SENTRY_AUTH_TOKEN"),
        sentry_org: env_non_empty("SENTRY_ORG").unwrap_or_else(|| "nvbes".to_owned()),
        sentry_server_project: env_non_empty("SENTRY_SERVER_PROJECT")
            .unwrap_or_else(|| "disblock-server".to_owned()),
        sentry_web_project: env_non_empty("SENTRY_WEB_PROJECT")
            .unwrap_or_else(|| "disblock-web".to_owned()),
        sentry_base_url: env_non_empty("SENTRY_BASE_URL")
            .unwrap_or_else(|| "https://sentry.io".to_owned())
            .trim_end_matches('/')
            .to_owned(),
        github_token: env_non_empty("GITHUB_TOKEN"),
        github_repo: env_non_empty("GITHUB_REPO")
            .unwrap_or_else(|| "shaynlink/disblock".to_owned()),
    }
}

/// Ten connections unless set: enough for one machine on Neon's pooler.
fn database_max_connections(raw: Option<&str>) -> Result<u32, ConfigError> {
    match raw.map(str::trim).filter(|value| !value.is_empty()) {
        None => Ok(10),
        Some(value) => value
            .parse::<u32>()
            .ok()
            .filter(|count| (2..=500).contains(count))
            .ok_or(ConfigError::Invalid {
                name: "DATABASE_MAX_CONNECTIONS",
                reason: "must be a number of connections between 2 and 500",
            }),
    }
}

fn required(name: &'static str) -> Result<String, ConfigError> {
    match env::var(name) {
        Ok(value) if !value.trim().is_empty() => Ok(value),
        _ => Err(ConfigError::Missing(name)),
    }
}

#[cfg(test)]
mod tests {
    use super::{
        STRIPE_VARIABLES, admin_from, database_max_connections, posthog_from, private_origin,
        public_origin, storage_from, stripe_from, stripe_prefixes, webhook_origin,
    };

    #[test]
    fn accepts_only_a_bare_public_origin() {
        assert_eq!(
            public_origin("https://disblock.org/").expect("production origin"),
            "https://disblock.org"
        );
        assert_eq!(
            public_origin("http://localhost:5173").expect("local origin"),
            "http://localhost:5173"
        );

        for refused in [
            "https://disblock.org/api/auth/callback",
            "https://disblock.org/?campaign=launch",
            "https://user:pass@disblock.org",
            "http://disblock.org",
            "http://localhost.evil.example",
            "disblock.org",
        ] {
            assert!(public_origin(refused).is_err(), "{refused} was accepted");
        }
    }

    #[test]
    fn a_private_origin_needs_the_shared_secret() {
        for (raw, has_secret, expected) in [
            (None, false, Some(false)),
            (Some(""), true, Some(false)),
            (Some("false"), false, Some(false)),
            (Some("true"), true, Some(true)),
            (Some("true"), false, None),
            (Some("yes"), true, None),
        ] {
            assert_eq!(
                private_origin(raw, has_secret).ok(),
                expected,
                "{raw:?}, secret: {has_secret}"
            );
        }
    }

    #[test]
    fn sizes_the_database_pool() {
        assert_eq!(database_max_connections(None).expect("default"), 10);
        assert_eq!(database_max_connections(Some(" ")).expect("blank"), 10);
        assert_eq!(database_max_connections(Some("40")).expect("set"), 40);
        for invalid in ["1", "501", "many"] {
            assert!(
                database_max_connections(Some(invalid)).is_err(),
                "{invalid}"
            );
        }
    }

    #[test]
    fn derives_posthog_hosts_safely() {
        assert!(posthog_from(|_| None).is_none());
        let eu =
            posthog_from(|name| (name == "POSTHOG_PROJECT_API_KEY").then(|| "phc_test".to_owned()))
                .expect("configured");
        assert_eq!(eu.ingest_host, "https://eu.i.posthog.com");
        assert_eq!(eu.app_host, "https://eu.posthog.com");

        let us = posthog_from(|name| match name {
            "POSTHOG_PERSONAL_API_KEY" => Some("phx_key".to_owned()),
            "POSTHOG_HOST" => Some("https://us.i.posthog.com/".to_owned()),
            _ => None,
        })
        .expect("us");
        assert_eq!(us.ingest_host, "https://us.i.posthog.com");
        assert_eq!(us.app_host, "https://us.posthog.com");
    }

    #[test]
    fn defaults_admin_listener_for_local_and_fly() {
        assert_eq!(
            admin_from(|_| None).expect("local defaults"),
            ("127.0.0.1".to_owned(), Some(8081))
        );
        assert_eq!(
            admin_from(|name| (name == "FLY_APP_NAME").then(|| "disblock-api".to_owned()))
                .expect("fly defaults"),
            ("fly-local-6pn".to_owned(), Some(8081))
        );
        assert_eq!(
            admin_from(|name| match name {
                "ADMIN_HOST" => Some(" ::1 ".to_owned()),
                "ADMIN_PORT" => Some("9091".to_owned()),
                _ => None,
            })
            .expect("explicit override"),
            ("::1".to_owned(), Some(9091))
        );
        assert_eq!(
            admin_from(|name| (name == "ADMIN_PORT").then(|| "0".to_owned())).expect("disabled"),
            ("127.0.0.1".to_owned(), None)
        );
        assert!(admin_from(|name| (name == "ADMIN_PORT").then(|| "abc".to_owned())).is_err());
    }

    #[test]
    fn serves_webhooks_from_another_host_than_the_app() {
        let origin = webhook_origin("https://disblock.org", "https://hooks.disblock.org/")
            .expect("dedicated subdomain");
        assert_eq!(origin.url, "https://hooks.disblock.org");
        assert_eq!(origin.authority, "hooks.disblock.org");

        let local = webhook_origin("http://localhost:5173", "http://127.0.0.1:8080")
            .expect("loopback in development");
        assert_eq!(local.url, "http://127.0.0.1:8080");
        assert_eq!(local.authority, "127.0.0.1:8080");

        for refused in [
            // The app's own host, on any port, receives the session cookie.
            "https://disblock.org",
            "https://disblock.org:8443",
            "http://hooks.disblock.org",
            "https://hooks.disblock.org/api",
            "https://hooks.disblock.org/?bot=1",
            "https://user:pass@hooks.disblock.org",
            "hooks.disblock.org",
        ] {
            assert!(
                webhook_origin("https://disblock.org", refused).is_err(),
                "{refused} was accepted"
            );
        }
        assert!(webhook_origin("http://localhost:5173", "http://localhost:8080").is_err());
    }

    /// A well-formed value for each Stripe variable.
    fn valid(name: &str) -> Option<String> {
        Some(format!(
            "{}{}",
            stripe_prefixes(name).0[0],
            name.to_lowercase()
        ))
    }

    #[test]
    fn reads_every_stripe_price_or_none() {
        assert!(stripe_from(|_| None).expect("unset").is_none());

        let stripe = stripe_from(valid).expect("complete").expect("configured");
        assert_eq!(stripe.secret_key, "sk_stripe_secret_key");
        assert_eq!(stripe.nano.month, "price_stripe_price_nano_month");
        assert_eq!(stripe.starter.year, "price_stripe_price_starter_year");
        assert_eq!(stripe.ultra.year, "price_stripe_price_ultra_year");
        assert_eq!(stripe.credits[2], "price_stripe_price_credits_20");

        for missing in STRIPE_VARIABLES {
            assert!(
                stripe_from(|name| if name == missing { None } else { valid(name) }).is_err(),
                "{missing} is required with the others"
            );
        }
    }

    #[test]
    fn reads_the_object_storage_or_none() {
        let read = |endpoint: &str, missing: &str| {
            storage_from(|name| match name {
                _ if name == missing => None,
                "R2_ENDPOINT" => Some(endpoint.to_owned()),
                _ => Some(name.to_lowercase()),
            })
        };
        assert!(storage_from(|_| None).expect("unset").is_none());
        let endpoint = "https://account.r2.cloudflarestorage.com";
        let storage = read(endpoint, "").expect("complete").expect("configured");
        assert_eq!(storage.bucket, "r2_bucket");
        assert!(read(endpoint, "R2_SECRET_ACCESS_KEY").is_err());
        assert!(read("http://127.0.0.1:9000", "").is_ok());
        for refused in [
            "http://account.r2.cloudflarestorage.com",
            "https://account.r2.cloudflarestorage.com/bucket",
            "account.r2.cloudflarestorage.com",
        ] {
            assert!(read(refused, "").is_err(), "{refused} was accepted");
        }
    }

    #[test]
    fn trims_stripe_values() {
        let stripe = stripe_from(|name| valid(name).map(|value| format!(" {value}\n")))
            .expect("complete")
            .expect("configured");
        assert_eq!(stripe.pro.year, "price_stripe_price_pro_year");
    }

    #[test]
    fn rejects_a_product_id_in_place_of_a_price() {
        for name in STRIPE_VARIABLES {
            let result = stripe_from(|other| {
                if other == name {
                    Some("prod_ABC".to_owned())
                } else {
                    valid(other)
                }
            });
            assert!(result.is_err(), "{name} accepted a Product ID");
        }
    }
}
