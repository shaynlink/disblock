use serde_json::{Value, json};
use time::OffsetDateTime;

use super::{ProviderReport, ProviderStatus, merge_latency, metric, send_json, unconfigured};
use crate::AppState;

pub async fn fetch(state: &AppState) -> ProviderReport {
    let providers = &state.config.providers;
    let Some(token) = providers.fly_api_token.as_deref() else {
        return unconfigured(
            "fly",
            "Fly.io",
            "https://fly.io/dashboard",
            &["FLY_API_TOKEN", "FLY_APP"],
        );
    };
    let app = providers.fly_app_name.as_deref().unwrap_or("disblock-api");
    let console_url = format!("https://fly.io/apps/{app}/monitoring");

    let machines_fut = send_json(
        state
            .http
            .get(format!("https://api.machines.dev/v1/apps/{app}/machines"))
            .bearer_auth(token),
    );
    let graphql_fut = send_json(
        state
            .http
            .post("https://api.fly.io/graphql")
            .bearer_auth(token)
            .json(&json!({
                "query": "query($app: String!) { app(name: $app) { deployed status hostname currentRelease { version status createdAt } organization { slug } } }",
                "variables": { "app": app }
            })),
    );

    let (machines_res, graphql_res) = tokio::join!(machines_fut, graphql_fut);
    let mut errors = Vec::new();
    let mut latency_ms: Option<i32> = None;

    let machines: Vec<Value> = match machines_res {
        Ok((Value::Array(items), ms)) => {
            merge_latency(&mut latency_ms, ms);
            items
        }
        Ok((other, ms)) => {
            merge_latency(&mut latency_ms, ms);
            other.as_array().cloned().unwrap_or_default()
        }
        Err(err) => {
            errors.push(format!("machines: {err}"));
            Vec::new()
        }
    };

    let app_info = match graphql_res {
        Ok((val, ms)) => {
            merge_latency(&mut latency_ms, ms);
            val.pointer("/data/app").cloned().unwrap_or(Value::Null)
        }
        Err(err) => {
            errors.push(format!("graphql: {err}"));
            Value::Null
        }
    };

    let org_slug = providers.fly_org_slug.clone().or_else(|| {
        app_info
            .pointer("/organization/slug")
            .and_then(Value::as_str)
            .map(str::to_owned)
    });

    let edge_requests_1h = if let Some(slug) = org_slug.as_deref() {
        let prom_query =
            format!("sum(increase(fly_edge_http_responses_count{{app=\"{app}\"}}[1h]))");
        send_json(
            state
                .http
                .get(format!("https://api.fly.io/prometheus/{slug}/api/v1/query"))
                .bearer_auth(token)
                .query(&[("query", prom_query)]),
        )
        .await
        .ok()
        .and_then(|(val, _)| {
            val.pointer("/data/result/0/value/1")
                .and_then(Value::as_str)
                .and_then(|s| s.parse::<f64>().ok())
        })
    } else {
        None
    };

    let total_machines = machines.len();
    let started_machines = machines
        .iter()
        .filter(|m| m.get("state").and_then(Value::as_str) == Some("started"))
        .count();
    let release_version = app_info
        .pointer("/currentRelease/version")
        .and_then(Value::as_i64);
    let release_status = app_info
        .pointer("/currentRelease/status")
        .and_then(Value::as_str)
        .unwrap_or("unknown");

    let status = if !errors.is_empty() && total_machines == 0 && app_info.is_null() {
        ProviderStatus::Down
    } else if !errors.is_empty() || started_machines == 0 {
        ProviderStatus::Degraded
    } else {
        ProviderStatus::Healthy
    };

    let mut highlights = vec![
        metric("App", app),
        metric(
            "Machines started",
            format!("{started_machines} / {total_machines}"),
        ),
        metric(
            "Release",
            release_version.map_or_else(
                || "unknown".to_owned(),
                |v| format!("v{v} ({release_status})"),
            ),
        ),
    ];
    if let Some(reqs) = edge_requests_1h {
        highlights.push(metric("Edge HTTP (1h)", format!("{reqs:.0}")));
    }

    let summarized_machines: Vec<Value> = machines
        .iter()
        .take(10)
        .map(|m| {
            json!({
                "id": m.get("id").and_then(Value::as_str),
                "name": m.get("name").and_then(Value::as_str),
                "region": m.get("region").and_then(Value::as_str),
                "state": m.get("state").and_then(Value::as_str),
                "memory_mb": m.pointer("/config/guest/memory_mb").and_then(Value::as_i64),
                "cpus": m.pointer("/config/guest/cpus").and_then(Value::as_i64),
                "updated_at": m.get("updated_at").and_then(Value::as_str),
            })
        })
        .collect();

    ProviderReport {
        provider: "fly".to_owned(),
        label: "Fly.io".to_owned(),
        configured: true,
        status,
        latency_ms,
        console_url,
        highlights,
        details: json!({
            "app": app,
            "hostname": app_info.get("hostname").and_then(Value::as_str),
            "release_version": release_version,
            "release_status": release_status,
            "machines": summarized_machines,
            "edge_requests_1h": edge_requests_1h,
        }),
        error: (!errors.is_empty()).then(|| errors.join("; ")),
        fetched_at: OffsetDateTime::now_utc(),
    }
}
