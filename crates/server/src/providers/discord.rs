use serde_json::{Value, json};
use time::OffsetDateTime;

use super::{ProviderReport, ProviderStatus, metric, send_json};
use crate::AppState;

const DISCORD_STATUS_SUMMARY_URL: &str = "https://discordstatus.com/api/v2/summary.json";

pub async fn fetch(state: &AppState) -> ProviderReport {
    let (status_res, runtime_snap, db_bots) = tokio::join!(
        send_json(state.http.get(DISCORD_STATUS_SUMMARY_URL)),
        state.runtime.monitoring_snapshot(),
        sqlx::query!(
            r#"SELECT
                 count(*) FILTER (WHERE b.enabled) AS "enabled!",
                 count(*) FILTER (WHERE e.status = 'online') AS "online!",
                 count(*) FILTER (WHERE e.status = 'error') AS "errored!",
                 count(*) FILTER (WHERE b.interactions_verified_at IS NOT NULL) AS "http_verified!"
               FROM bots b
               LEFT JOIN bot_environments e ON e.bot_id = b.id AND e.slug = 'production'"#,
        )
        .fetch_one(&state.db),
    );

    let (enabled_bots, online_bots, errored_bots, http_verified) = match db_bots {
        Ok(row) => (row.enabled, row.online, row.errored, row.http_verified),
        Err(_) => (0, 0, 0, 0),
    };

    let (discord_indicator, discord_description, components, incidents, latency_ms, err) =
        match status_res {
            Ok((val, ms)) => {
                let indicator = val
                    .pointer("/status/indicator")
                    .and_then(Value::as_str)
                    .unwrap_or("none")
                    .to_owned();
                let description = val
                    .pointer("/status/description")
                    .and_then(Value::as_str)
                    .unwrap_or("Operational")
                    .to_owned();
                let components: Vec<Value> = val
                    .get("components")
                    .and_then(Value::as_array)
                    .map(|arr| {
                        arr.iter()
                            .filter(|c| {
                                matches!(
                                    c.get("name").and_then(Value::as_str),
                                    Some("API" | "Gateway" | "Media Proxy" | "Cloudflare")
                                )
                            })
                            .map(|c| {
                                json!({
                                    "name": c.get("name").and_then(Value::as_str),
                                    "status": c.get("status").and_then(Value::as_str),
                                })
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                let incidents: Vec<Value> = val
                    .get("incidents")
                    .and_then(Value::as_array)
                    .map(|arr| {
                        arr.iter()
                            .take(5)
                            .map(|i| {
                                json!({
                                    "name": i.get("name").and_then(Value::as_str),
                                    "status": i.get("status").and_then(Value::as_str),
                                    "impact": i.get("impact").and_then(Value::as_str),
                                    "shortlink": i.get("shortlink").and_then(Value::as_str),
                                })
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                (
                    indicator,
                    description,
                    components,
                    incidents,
                    Some(ms),
                    None,
                )
            }
            Err(error) => (
                "unknown".to_owned(),
                "Status endpoint unreachable".to_owned(),
                Vec::new(),
                Vec::new(),
                None,
                Some(error),
            ),
        };

    let status = if err.is_some() && runtime_snap.gateway_sessions == 0 && enabled_bots == 0 {
        ProviderStatus::Degraded
    } else if matches!(discord_indicator.as_str(), "major" | "critical") {
        ProviderStatus::Down
    } else if discord_indicator != "none" || errored_bots > 0 || err.is_some() {
        ProviderStatus::Degraded
    } else {
        ProviderStatus::Healthy
    };

    ProviderReport {
        provider: "discord".to_owned(),
        label: "Discord Platform & Gateway".to_owned(),
        configured: true,
        status,
        latency_ms,
        console_url: "https://discord.com/developers/applications".to_owned(),
        highlights: vec![
            metric("Platform status", discord_description.clone()),
            metric(
                "Bots online / enabled",
                format!("{online_bots} / {enabled_bots}"),
            ),
            metric("Gateway workers", runtime_snap.gateway_sessions.to_string()),
            metric("Interactions verified", http_verified.to_string()),
        ],
        details: json!({
            "indicator": discord_indicator,
            "description": discord_description,
            "components": components,
            "incidents": incidents,
            "enabled_bots": enabled_bots,
            "online_bots": online_bots,
            "errored_bots": errored_bots,
            "http_verified_bots": http_verified,
            "gateway_sessions": runtime_snap.gateway_sessions,
            "gateway_held": runtime_snap.gateway_held,
            "gateway_over_server_limit": runtime_snap.gateway_over_server_limit,
        }),
        error: err,
        fetched_at: OffsetDateTime::now_utc(),
    }
}
