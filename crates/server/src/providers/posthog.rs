use serde_json::{Value, json};
use time::OffsetDateTime;

use super::{ProviderReport, ProviderStatus, metric, send_json, unconfigured};
use crate::AppState;
use crate::config::PosthogConfig;

#[derive(Debug, Clone)]
pub struct HogqlResult {
    pub results: Vec<Vec<Value>>,
    pub latency_ms: i32,
}

/// Execute an ad-hoc HogQL query against the PostHog Query API using a Personal API Key.
pub async fn run_hogql(
    http: &reqwest::Client,
    config: &PosthogConfig,
    hogql: &str,
) -> Result<HogqlResult, String> {
    let personal_key = config
        .personal_api_key
        .as_deref()
        .ok_or_else(|| "missing POSTHOG_PERSONAL_API_KEY".to_owned())?;
    let project_id = config
        .project_id
        .as_deref()
        .ok_or_else(|| "missing POSTHOG_PROJECT_ID".to_owned())?;

    let url = format!("{}/api/projects/{project_id}/query/", config.app_host);
    let (json, latency_ms) = send_json(http.post(&url).bearer_auth(personal_key).json(&json!({
        "query": {
            "kind": "HogQLQuery",
            "query": hogql,
        },
    })))
    .await?;

    let results = json
        .get("results")
        .and_then(Value::as_array)
        .map(|rows| {
            rows.iter()
                .map(|r| r.as_array().cloned().unwrap_or_default())
                .collect()
        })
        .unwrap_or_default();

    Ok(HogqlResult {
        results,
        latency_ms,
    })
}

pub async fn fetch(state: &AppState) -> ProviderReport {
    let Some(ph) = state.config.posthog.as_ref() else {
        return unconfigured(
            "posthog",
            "PostHog Analytics",
            "https://eu.posthog.com",
            &[
                "POSTHOG_PROJECT_API_KEY",
                "POSTHOG_PERSONAL_API_KEY",
                "POSTHOG_PROJECT_ID",
            ],
        );
    };

    let console_url = ph.project_id.as_deref().map_or_else(
        || ph.app_host.clone(),
        |id| format!("{}/project/{id}", ph.app_host),
    );

    if ph.personal_api_key.is_none() || ph.project_id.is_none() {
        return ProviderReport {
            provider: "posthog".to_owned(),
            label: "PostHog Analytics".to_owned(),
            configured: !ph.project_api_key.is_empty(),
            status: ProviderStatus::Unconfigured,
            latency_ms: None,
            console_url,
            highlights: vec![
                metric(
                    "Capture SDK",
                    if ph.project_api_key.is_empty() {
                        "Missing POSTHOG_PROJECT_API_KEY"
                    } else {
                        "Configured"
                    },
                ),
                metric("Query API", "Missing POSTHOG_PERSONAL_API_KEY / PROJECT_ID"),
            ],
            details: json!({
                "ingest_host": ph.ingest_host,
                "app_host": ph.app_host,
                "capture_enabled": !ph.project_api_key.is_empty(),
            }),
            error: Some(
                "Configure POSTHOG_PERSONAL_API_KEY and POSTHOG_PROJECT_ID to read HogQL insights"
                    .to_owned(),
            ),
            fetched_at: OffsetDateTime::now_utc(),
        };
    }

    let summary_q = "SELECT count() AS events_7d, uniqExact(distinct_id) AS visitors_7d, countIf(event = '$pageview') AS pageviews_7d FROM events WHERE timestamp >= now() - INTERVAL 7 DAY";
    let events_q = "SELECT event, count() AS c FROM events WHERE timestamp >= now() - INTERVAL 7 DAY GROUP BY event ORDER BY c DESC LIMIT 8";

    let (sum_res, ev_res) = tokio::join!(
        run_hogql(&state.http, ph, summary_q),
        run_hogql(&state.http, ph, events_q),
    );

    match (sum_res, ev_res) {
        (Ok(summary), Ok(top_events)) => {
            let row = summary.results.first();
            let events_7d = row
                .and_then(|r| r.first())
                .and_then(Value::as_i64)
                .unwrap_or(0);
            let visitors_7d = row
                .and_then(|r| r.get(1))
                .and_then(Value::as_i64)
                .unwrap_or(0);
            let pageviews_7d = row
                .and_then(|r| r.get(2))
                .and_then(Value::as_i64)
                .unwrap_or(0);
            let top: Vec<Value> = top_events
                .results
                .iter()
                .map(|r| {
                    json!({
                        "event": r.first().and_then(Value::as_str).unwrap_or("unknown"),
                        "count": r.get(1).and_then(Value::as_i64).unwrap_or(0),
                    })
                })
                .collect();

            ProviderReport {
                provider: "posthog".to_owned(),
                label: "PostHog Analytics".to_owned(),
                configured: true,
                status: ProviderStatus::Healthy,
                latency_ms: Some(summary.latency_ms.max(top_events.latency_ms)),
                console_url,
                highlights: vec![
                    metric("Events (7d)", events_7d.to_string()),
                    metric("Pageviews (7d)", pageviews_7d.to_string()),
                    metric("Unique actors (7d)", visitors_7d.to_string()),
                    metric(
                        "Capture API",
                        if ph.project_api_key.is_empty() {
                            "Query only"
                        } else {
                            "Active"
                        },
                    ),
                ],
                details: json!({
                    "ingest_host": ph.ingest_host,
                    "app_host": ph.app_host,
                    "events_7d": events_7d,
                    "pageviews_7d": pageviews_7d,
                    "visitors_7d": visitors_7d,
                    "top_events_7d": top,
                }),
                error: None,
                fetched_at: OffsetDateTime::now_utc(),
            }
        }
        (Err(err), _) | (_, Err(err)) => ProviderReport {
            provider: "posthog".to_owned(),
            label: "PostHog Analytics".to_owned(),
            configured: true,
            status: ProviderStatus::Down,
            latency_ms: None,
            console_url,
            highlights: vec![metric("Host", ph.app_host.clone())],
            details: json!({ "app_host": ph.app_host }),
            error: Some(err),
            fetched_at: OffsetDateTime::now_utc(),
        },
    }
}
