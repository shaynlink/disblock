use std::env;
use std::str::FromStr;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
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
    /// Origin the app is served from, without trailing slash.
    pub public_url: String,
    pub discord_client_id: String,
    pub discord_client_secret: String,
    pub encryption_key: [u8; 32],
    /// Stripe is optional locally, but its four values must be configured as a set.
    pub stripe: Option<StripeConfig>,
    /// Error tracking is disabled until a DSN is explicitly configured.
    pub sentry: Option<SentryConfig>,
    /// Shared with the Cloudflare Worker, which then vouches for client IPs.
    pub origin_secret: Option<String>,
    pub port: u16,
}

/// Server-only Stripe credentials and the Prices to sell.
pub struct StripeConfig {
    pub secret_key: String,
    pub webhook_secret: String,
    pub pro: PlanPrices,
    pub ultra: PlanPrices,
    pub max: PlanPrices,
    /// One-time Prices of the credit top-ups, in the order of
    /// `plans::CREDIT_TOP_UPS_CENTS`.
    pub credits: [String; 3],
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
        let public_url = required("PUBLIC_URL")?.trim_end_matches('/').to_owned();
        if !(public_url.starts_with("https://") || public_url.starts_with("http://localhost")) {
            return Err(ConfigError::Invalid {
                name: "PUBLIC_URL",
                reason: "must use https outside of localhost",
            });
        }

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

        Ok(Self {
            database_url: required("DATABASE_URL")?,
            public_url,
            discord_client_id: required("DISCORD_CLIENT_ID")?,
            discord_client_secret: required("DISCORD_CLIENT_SECRET")?,
            encryption_key,
            stripe,
            sentry,
            origin_secret,
            port,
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
const STRIPE_VARIABLES: [&str; 11] = [
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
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
        reason: "the secret key, webhook secret and the nine STRIPE_PRICE_* values must be set together",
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
        pro_month,
        pro_year,
        ultra_month,
        ultra_year,
        max_month,
        max_year,
        credits_5,
        credits_10,
        credits_20,
    ]: [String; 11] = values.try_into().map_err(|_| incomplete())?;
    Ok(Some(StripeConfig {
        secret_key,
        webhook_secret,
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

fn required(name: &'static str) -> Result<String, ConfigError> {
    match env::var(name) {
        Ok(value) if !value.trim().is_empty() => Ok(value),
        _ => Err(ConfigError::Missing(name)),
    }
}

#[cfg(test)]
mod tests {
    use super::{STRIPE_VARIABLES, stripe_from, stripe_prefixes};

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
