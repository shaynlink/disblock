//! External service and infrastructure provider aggregators for the private admin monitor.
//!
//! Each connector runs with an explicit HTTP timeout, returns structured metrics
//! plus direct console links, and never panics or exposes credentials in errors.

pub mod cloudflare;
pub mod discord;
pub mod fly;
pub mod github;
pub mod neon;
pub mod posthog;
pub mod sentry_api;
pub mod stripe_api;

use std::time::{Duration, Instant};

use reqwest::RequestBuilder;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::PgPool;
use time::OffsetDateTime;

use crate::AppState;

const UPSTREAM_TIMEOUT: Duration = Duration::from_secs(8);
const CACHE_TTL_SECONDS: i64 = 60;
const USER_AGENT: &str = "disblock-admin-monitor/1.0";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProviderStatus {
    Healthy,
    Degraded,
    Down,
    Unconfigured,
}

impl ProviderStatus {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Healthy => "healthy",
            Self::Degraded => "degraded",
            Self::Down => "down",
            Self::Unconfigured => "unconfigured",
        }
    }

    #[must_use]
    pub fn parse(value: &str) -> Self {
        match value {
            "healthy" => Self::Healthy,
            "degraded" => Self::Degraded,
            "down" => Self::Down,
            _ => Self::Unconfigured,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MetricHighlight {
    pub label: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderReport {
    pub provider: String,
    pub label: String,
    pub configured: bool,
    pub status: ProviderStatus,
    pub latency_ms: Option<i32>,
    pub console_url: String,
    pub highlights: Vec<MetricHighlight>,
    pub details: Value,
    pub error: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    pub fetched_at: OffsetDateTime,
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct ProviderSummaryEnvelope {
    pub(crate) label: String,
    pub(crate) console_url: String,
    pub(crate) highlights: Vec<MetricHighlight>,
    pub(crate) details: Value,
}

/// Read cached provider snapshots if all 8 providers were fetched recently, or
/// refresh concurrently across every external service.
pub async fn load_or_refresh(
    state: &AppState,
    force_refresh: bool,
) -> Result<Vec<ProviderReport>, sqlx::Error> {
    if !force_refresh {
        let rows = sqlx::query!(
            "SELECT provider, configured, status, latency_ms, summary, error, fetched_at
             FROM provider_snapshots
             ORDER BY provider"
        )
        .fetch_all(&state.db)
        .await?;
        let now = OffsetDateTime::now_utc();
        if rows.len() == 8
            && rows
                .iter()
                .all(|row| (now - row.fetched_at).whole_seconds() < CACHE_TTL_SECONDS)
        {
            return Ok(rows
                .into_iter()
                .map(|row| {
                    let label = row
                        .summary
                        .get("label")
                        .and_then(Value::as_str)
                        .unwrap_or(&row.provider)
                        .to_owned();
                    let console_url = row
                        .summary
                        .get("console_url")
                        .and_then(Value::as_str)
                        .unwrap_or_default()
                        .to_owned();
                    let highlights = row
                        .summary
                        .get("highlights")
                        .cloned()
                        .and_then(|v| serde_json::from_value(v).ok())
                        .unwrap_or_default();
                    let details = row
                        .summary
                        .get("details")
                        .cloned()
                        .unwrap_or_else(|| Value::Object(Default::default()));
                    ProviderReport {
                        provider: row.provider,
                        label,
                        configured: row.configured,
                        status: ProviderStatus::parse(&row.status),
                        latency_ms: row.latency_ms,
                        console_url,
                        highlights,
                        details,
                        error: row.error,
                        fetched_at: row.fetched_at,
                    }
                })
                .collect());
        }
    }

    let reports = refresh_all(state).await;
    persist_snapshots(&state.db, &reports).await?;
    Ok(reports)
}

pub async fn refresh_all(state: &AppState) -> Vec<ProviderReport> {
    let (fly_r, neon_r, cf_r, sentry_r, gh_r, stripe_r, ph_r, discord_r) = tokio::join!(
        fly::fetch(state),
        neon::fetch(state),
        cloudflare::fetch(state),
        sentry_api::fetch(state),
        github::fetch(state),
        stripe_api::fetch(state),
        posthog::fetch(state),
        discord::fetch(state),
    );
    vec![
        fly_r, neon_r, cf_r, sentry_r, gh_r, stripe_r, ph_r, discord_r,
    ]
}

async fn persist_snapshots(db: &PgPool, reports: &[ProviderReport]) -> Result<(), sqlx::Error> {
    for report in reports {
        let envelope = serde_json::to_value(ProviderSummaryEnvelope {
            label: report.label.clone(),
            console_url: report.console_url.clone(),
            highlights: report.highlights.clone(),
            details: report.details.clone(),
        })
        .unwrap_or_default();
        sqlx::query!(
            "INSERT INTO provider_snapshots (provider, configured, status, latency_ms, summary, error, fetched_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT (provider) DO UPDATE SET
                 configured = EXCLUDED.configured,
                 status = EXCLUDED.status,
                 latency_ms = EXCLUDED.latency_ms,
                 summary = EXCLUDED.summary,
                 error = EXCLUDED.error,
                 fetched_at = EXCLUDED.fetched_at",
            report.provider,
            report.configured,
            report.status.as_str(),
            report.latency_ms,
            envelope,
            report.error,
            report.fetched_at,
        )
        .execute(db)
        .await?;
    }
    Ok(())
}

pub(crate) fn unconfigured(
    provider: &str,
    label: &str,
    console_url: &str,
    missing_env: &[&str],
) -> ProviderReport {
    ProviderReport {
        provider: provider.to_owned(),
        label: label.to_owned(),
        configured: false,
        status: ProviderStatus::Unconfigured,
        latency_ms: None,
        console_url: console_url.to_owned(),
        highlights: vec![MetricHighlight {
            label: "Configuration".to_owned(),
            value: format!("Missing {}", missing_env.join(", ")),
        }],
        details: serde_json::json!({ "missing_env": missing_env }),
        error: Some(format!(
            "Configure {} to aggregate live metrics",
            missing_env.join(", ")
        )),
        fetched_at: OffsetDateTime::now_utc(),
    }
}

pub(crate) fn metric(label: impl Into<String>, value: impl Into<String>) -> MetricHighlight {
    MetricHighlight {
        label: label.into(),
        value: value.into(),
    }
}

pub(crate) fn merge_latency(acc: &mut Option<i32>, sample: i32) {
    *acc = Some(acc.map_or(sample, |prev| prev.max(sample)));
}

pub(crate) async fn send_json(builder: RequestBuilder) -> Result<(Value, i32), String> {
    let started = Instant::now();
    let response = builder
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .timeout(UPSTREAM_TIMEOUT)
        .send()
        .await
        .map_err(|error| error.to_string())?;
    let latency = i32::try_from(started.elapsed().as_millis()).unwrap_or(i32::MAX);
    let status = response.status();
    if !status.is_success() {
        let body = response.text().await.unwrap_or_default();
        let snippet: String = body.chars().take(180).collect();
        return Err(if snippet.trim().is_empty() {
            format!("HTTP {status}")
        } else {
            format!("HTTP {status}: {}", snippet.trim())
        });
    }
    let json = response
        .json::<Value>()
        .await
        .map_err(|error| format!("invalid JSON: {error}"))?;
    Ok((json, latency))
}
