use serde_json::{Value, json};
use time::OffsetDateTime;

use super::{ProviderReport, ProviderStatus, merge_latency, metric, send_json, unconfigured};
use crate::AppState;

pub async fn fetch(state: &AppState) -> ProviderReport {
    let providers = &state.config.providers;
    let org = &providers.sentry_org;
    let console_url = format!("{}/{org}/issues/", providers.sentry_base_url);

    let Some(token) = providers.sentry_auth_token.as_deref() else {
        return unconfigured(
            "sentry",
            "Sentry",
            &console_url,
            &["SENTRY_AUTH_TOKEN", "SENTRY_ORG"],
        );
    };

    let base = format!("{}/api/0", providers.sentry_base_url);
    let srv_url = format!(
        "{base}/projects/{org}/{}/issues/",
        providers.sentry_server_project
    );
    let web_url = format!(
        "{base}/projects/{org}/{}/issues/",
        providers.sentry_web_project
    );
    let stats_url = format!("{base}/organizations/{org}/stats_v2/");
    let releases_url = format!("{base}/organizations/{org}/releases/");

    let (srv_res, web_res, stats_res, rel_res) = tokio::join!(
        send_json(
            state
                .http
                .get(&srv_url)
                .bearer_auth(token)
                .query(&[("statsPeriod", "24h"), ("query", "is:unresolved")])
        ),
        send_json(
            state
                .http
                .get(&web_url)
                .bearer_auth(token)
                .query(&[("statsPeriod", "24h"), ("query", "is:unresolved")])
        ),
        send_json(state.http.get(&stats_url).bearer_auth(token).query(&[
            ("field", "sum(quantity)"),
            ("groupBy", "category"),
            ("groupBy", "outcome"),
            ("statsPeriod", "7d"),
            ("interval", "1d"),
        ])),
        send_json(
            state
                .http
                .get(&releases_url)
                .bearer_auth(token)
                .query(&[("per_page", "5")])
        ),
    );

    let mut errors = Vec::new();
    let mut latency_ms: Option<i32> = None;
    let mut issues = Vec::new();

    for (project_label, res) in [
        (&providers.sentry_server_project, srv_res),
        (&providers.sentry_web_project, web_res),
    ] {
        match res {
            Ok((Value::Array(items), ms)) => {
                merge_latency(&mut latency_ms, ms);
                for item in items.into_iter().take(6) {
                    issues.push(json!({
                        "project": project_label,
                        "id": item.get("id").and_then(Value::as_str),
                        "short_id": item.get("shortId").and_then(Value::as_str),
                        "title": item.get("title").and_then(Value::as_str),
                        "culprit": item.get("culprit").and_then(Value::as_str),
                        "level": item.get("level").and_then(Value::as_str),
                        "count": item.get("count").and_then(Value::as_str),
                        "user_count": item.get("userCount").and_then(Value::as_i64),
                        "last_seen": item.get("lastSeen").and_then(Value::as_str),
                        "permalink": item.get("permalink").and_then(Value::as_str),
                    }));
                }
            }
            Ok((_, ms)) => {
                merge_latency(&mut latency_ms, ms);
            }
            Err(err) => errors.push(format!("{project_label}: {err}")),
        }
    }

    let mut accepted_errors_7d: i64 = 0;
    let mut accepted_transactions_7d: i64 = 0;
    let mut dropped_events_7d: i64 = 0;
    if let Ok((stats, ms)) = stats_res {
        merge_latency(&mut latency_ms, ms);
        if let Some(groups) = stats.get("groups").and_then(Value::as_array) {
            for group in groups {
                let category = group
                    .pointer("/by/category")
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let outcome = group
                    .pointer("/by/outcome")
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let total = group
                    .pointer("/totals/sum(quantity)")
                    .and_then(Value::as_i64)
                    .unwrap_or(0);
                match (category, outcome) {
                    ("error", "accepted") => accepted_errors_7d += total,
                    ("transaction", "accepted") => accepted_transactions_7d += total,
                    (_, "rate_limited" | "invalid" | "filtered") => dropped_events_7d += total,
                    _ => {}
                }
            }
        }
    } else if let Err(err) = stats_res {
        errors.push(format!("stats_v2: {err}"));
    }

    let releases = match rel_res {
        Ok((Value::Array(items), ms)) => {
            merge_latency(&mut latency_ms, ms);
            items
                .into_iter()
                .take(5)
                .map(|r| {
                    json!({
                        "version": r.get("version").and_then(Value::as_str),
                        "date_created": r.get("dateCreated").and_then(Value::as_str),
                        "new_groups": r.get("newGroups").and_then(Value::as_i64),
                    })
                })
                .collect::<Vec<_>>()
        }
        Ok((_, ms)) => {
            merge_latency(&mut latency_ms, ms);
            Vec::new()
        }
        Err(err) => {
            errors.push(format!("releases: {err}"));
            Vec::new()
        }
    };

    let status = if !errors.is_empty() && issues.is_empty() && releases.is_empty() {
        ProviderStatus::Down
    } else if !errors.is_empty() || !issues.is_empty() {
        ProviderStatus::Degraded
    } else {
        ProviderStatus::Healthy
    };

    let highlights = vec![
        metric("Unresolved issues", issues.len().to_string()),
        metric("Accepted errors (7d)", accepted_errors_7d.to_string()),
        metric("Transactions (7d)", accepted_transactions_7d.to_string()),
        metric(
            "Latest release",
            releases
                .first()
                .and_then(|r| r.get("version").and_then(Value::as_str))
                .map(|v| v.chars().take(10).collect::<String>())
                .unwrap_or_else(|| "none".to_owned()),
        ),
    ];

    ProviderReport {
        provider: "sentry".to_owned(),
        label: "Sentry".to_owned(),
        configured: true,
        status,
        latency_ms,
        console_url,
        highlights,
        details: json!({
            "sdk_configured": state.config.sentry.is_some(),
            "accepted_errors_7d": accepted_errors_7d,
            "accepted_transactions_7d": accepted_transactions_7d,
            "dropped_events_7d": dropped_events_7d,
            "issues": issues,
            "releases": releases,
        }),
        error: (!errors.is_empty()).then(|| errors.join("; ")),
        fetched_at: OffsetDateTime::now_utc(),
    }
}
