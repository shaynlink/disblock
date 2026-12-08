use serde_json::{Value, json};
use time::{Duration, OffsetDateTime, format_description::well_known::Rfc3339};

use super::{ProviderReport, ProviderStatus, merge_latency, metric, send_json, unconfigured};
use crate::AppState;

pub async fn fetch(state: &AppState) -> ProviderReport {
    let providers = &state.config.providers;
    let (Some(api_key), Some(project_id)) = (
        providers.neon_api_key.as_deref(),
        providers.neon_project_id.as_deref(),
    ) else {
        return unconfigured(
            "neon",
            "Neon PostgreSQL",
            "https://console.neon.tech",
            &["NEON_API_KEY", "NEON_PROJECT_ID"],
        );
    };

    let console_url = format!("https://console.neon.tech/app/projects/{project_id}");
    let base = format!("https://console.neon.tech/api/v2/projects/{project_id}");

    let project_fut = send_json(state.http.get(&base).bearer_auth(api_key));
    let branches_fut = send_json(
        state
            .http
            .get(format!("{base}/branches"))
            .bearer_auth(api_key),
    );
    let endpoints_fut = send_json(
        state
            .http
            .get(format!("{base}/endpoints"))
            .bearer_auth(api_key),
    );

    let now = OffsetDateTime::now_utc();
    let week_ago = now - Duration::days(7);
    let mut consumption_req = state
        .http
        .get("https://console.neon.tech/api/v2/consumption_history/v2/projects")
        .bearer_auth(api_key)
        .query(&[
            ("project_ids", project_id),
            ("from", &week_ago.format(&Rfc3339).unwrap_or_default()),
            ("to", &now.format(&Rfc3339).unwrap_or_default()),
            ("granularity", "daily"),
            (
                "metrics",
                "compute_unit_seconds,root_branch_bytes_month,public_network_transfer_bytes",
            ),
        ]);
    if let Some(org_id) = providers.neon_org_id.as_deref() {
        consumption_req = consumption_req.query(&[("org_id", org_id)]);
    }

    let (proj_res, br_res, ep_res, cons_res) = tokio::join!(
        project_fut,
        branches_fut,
        endpoints_fut,
        send_json(consumption_req)
    );

    let mut errors = Vec::new();
    let mut latency_ms: Option<i32> = None;

    let project_json = match proj_res {
        Ok((val, ms)) => {
            merge_latency(&mut latency_ms, ms);
            val.get("project").cloned().unwrap_or(val)
        }
        Err(err) => {
            errors.push(format!("project: {err}"));
            Value::Null
        }
    };
    let branches = match br_res {
        Ok((val, ms)) => {
            merge_latency(&mut latency_ms, ms);
            val.get("branches")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default()
        }
        Err(err) => {
            errors.push(format!("branches: {err}"));
            Vec::new()
        }
    };
    let endpoints = match ep_res {
        Ok((val, ms)) => {
            merge_latency(&mut latency_ms, ms);
            val.get("endpoints")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default()
        }
        Err(err) => {
            errors.push(format!("endpoints: {err}"));
            Vec::new()
        }
    };
    let consumption = cons_res.ok().map(|(val, _)| val);

    let pg_version = project_json.get("pg_version").and_then(Value::as_i64);
    let region_id = project_json
        .get("region_id")
        .and_then(Value::as_str)
        .unwrap_or("unknown");
    let active_endpoints = endpoints
        .iter()
        .filter(|e| e.get("current_state").and_then(Value::as_str) == Some("active"))
        .count();
    let total_logical_bytes: u64 = branches
        .iter()
        .filter_map(|b| b.get("logical_size").and_then(Value::as_u64))
        .sum();

    let status = if project_json.is_null() && !errors.is_empty() {
        ProviderStatus::Down
    } else if !errors.is_empty() {
        ProviderStatus::Degraded
    } else {
        ProviderStatus::Healthy
    };

    let highlights = vec![
        metric(
            "PostgreSQL",
            format!(
                "v{} · {region_id}",
                pg_version.map_or_else(|| "?".to_owned(), |v| v.to_string())
            ),
        ),
        metric("Branches", branches.len().to_string()),
        metric(
            "Computes active",
            format!("{active_endpoints} / {}", endpoints.len()),
        ),
        metric(
            "Logical size",
            format!("{:.1} MB", total_logical_bytes as f64 / (1024.0 * 1024.0)),
        ),
    ];

    ProviderReport {
        provider: "neon".to_owned(),
        label: "Neon PostgreSQL".to_owned(),
        configured: true,
        status,
        latency_ms,
        console_url,
        highlights,
        details: json!({
            "project_name": project_json.get("name").and_then(Value::as_str),
            "region_id": region_id,
            "pg_version": pg_version,
            "quota": project_json.pointer("/settings/quota"),
            "branches": branches.iter().take(10).map(|b| json!({
                "id": b.get("id").and_then(Value::as_str),
                "name": b.get("name").and_then(Value::as_str),
                "state": b.get("current_state").and_then(Value::as_str),
                "logical_size": b.get("logical_size").and_then(Value::as_u64),
                "default": b.get("default").and_then(Value::as_bool),
            })).collect::<Vec<_>>(),
            "endpoints": endpoints.iter().take(10).map(|e| json!({
                "id": e.get("id").and_then(Value::as_str),
                "state": e.get("current_state").and_then(Value::as_str),
                "min_cu": e.get("autoscaling_limit_min_cu"),
                "max_cu": e.get("autoscaling_limit_max_cu"),
                "pooler_enabled": e.get("pooler_enabled").and_then(Value::as_bool),
            })).collect::<Vec<_>>(),
            "consumption": consumption,
        }),
        error: (!errors.is_empty()).then(|| errors.join("; ")),
        fetched_at: OffsetDateTime::now_utc(),
    }
}
