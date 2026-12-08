use serde_json::{Value, json};
use time::{Duration, OffsetDateTime, format_description::well_known::Rfc3339};

use super::{ProviderReport, ProviderStatus, merge_latency, metric, send_json, unconfigured};
use crate::AppState;

pub async fn fetch(state: &AppState) -> ProviderReport {
    let providers = &state.config.providers;
    let (Some(token), Some(account_id)) = (
        providers.cloudflare_api_token.as_deref(),
        providers.cloudflare_account_id.as_deref(),
    ) else {
        return unconfigured(
            "cloudflare",
            "Cloudflare",
            "https://dash.cloudflare.com",
            &["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"],
        );
    };

    let console_url = format!(
        "https://dash.cloudflare.com/{account_id}/workers/services/view/{}/production",
        providers.cloudflare_worker_name
    );

    let now = OffsetDateTime::now_utc();
    let day_ago = now - Duration::hours(24);
    let gql_workers = json!({
        "query": r#"
          query WorkersStats($accountTag: string!, $start: Time!, $end: Time!, $script: string!) {
            viewer {
              accounts(filter: { accountTag: $accountTag }) {
                workersInvocationsAdaptive(
                  limit: 200,
                  filter: {
                    scriptName: $script,
                    datetime_geq: $start,
                    datetime_leq: $end
                  }
                ) {
                  sum { requests errors subrequests }
                  quantiles { cpuTimeP50 cpuTimeP99 }
                  dimensions { status }
                }
              }
            }
          }
        "#,
        "variables": {
            "accountTag": account_id,
            "start": day_ago.format(&Rfc3339).unwrap_or_default(),
            "end": now.format(&Rfc3339).unwrap_or_default(),
            "script": providers.cloudflare_worker_name,
        }
    });

    let worker_stats_fut = send_json(
        state
            .http
            .post("https://api.cloudflare.com/client/v4/graphql")
            .bearer_auth(token)
            .json(&gql_workers),
    );
    let deploy_fut = send_json(
        state
            .http
            .get(format!(
                "https://api.cloudflare.com/client/v4/accounts/{account_id}/workers/scripts/{}/deployments",
                providers.cloudflare_worker_name
            ))
            .bearer_auth(token),
    );

    let (worker_res, deploy_res) = tokio::join!(worker_stats_fut, deploy_fut);
    let mut errors = Vec::new();
    let mut latency_ms: Option<i32> = None;

    let invocations = match worker_res {
        Ok((val, ms)) => {
            merge_latency(&mut latency_ms, ms);
            if let Some(errs) = val.get("errors").and_then(Value::as_array)
                && !errs.is_empty()
            {
                let msg = errs[0]
                    .get("message")
                    .and_then(Value::as_str)
                    .unwrap_or("GraphQL error");
                errors.push(msg.to_owned());
            }
            val.pointer("/data/viewer/accounts/0/workersInvocationsAdaptive")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default()
        }
        Err(err) => {
            errors.push(format!("workers analytics: {err}"));
            Vec::new()
        }
    };

    let latest_deployment = match deploy_res {
        Ok((val, ms)) => {
            merge_latency(&mut latency_ms, ms);
            val.pointer("/result/deployments/0")
                .cloned()
                .or_else(|| val.pointer("/result/0").cloned())
                .unwrap_or(Value::Null)
        }
        Err(err) => {
            errors.push(format!("deployments: {err}"));
            Value::Null
        }
    };

    let mut total_requests: i64 = 0;
    let mut total_errors: i64 = 0;
    let mut total_subrequests: i64 = 0;
    let mut max_cpu_p99: f64 = 0.0;
    for group in &invocations {
        total_requests += group
            .pointer("/sum/requests")
            .and_then(Value::as_i64)
            .unwrap_or(0);
        total_errors += group
            .pointer("/sum/errors")
            .and_then(Value::as_i64)
            .unwrap_or(0);
        total_subrequests += group
            .pointer("/sum/subrequests")
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let p99 = group
            .pointer("/quantiles/cpuTimeP99")
            .and_then(Value::as_f64)
            .unwrap_or(0.0);
        if p99 > max_cpu_p99 {
            max_cpu_p99 = p99;
        }
    }

    let zone_stats = if let Some(zone_id) = providers.cloudflare_zone_id.as_deref() {
        let week_date = (now - Duration::days(7)).date().to_string();
        let gql_zone = json!({
            "query": r#"
              query ZoneHTTP($zoneTag: string!, $dateGeq: Date!) {
                viewer {
                  zones(filter: { zoneTag: $zoneTag }) {
                    httpRequests1dGroups(limit: 7, filter: { date_geq: $dateGeq }) {
                      sum { requests bytes cachedRequests }
                      dimensions { date }
                    }
                  }
                }
              }
            "#,
            "variables": { "zoneTag": zone_id, "dateGeq": week_date }
        });
        send_json(
            state
                .http
                .post("https://api.cloudflare.com/client/v4/graphql")
                .bearer_auth(token)
                .json(&gql_zone),
        )
        .await
        .ok()
        .map(|(v, _)| {
            v.pointer("/data/viewer/zones/0/httpRequests1dGroups")
                .cloned()
                .unwrap_or(Value::Null)
        })
    } else {
        None
    };

    let status = if !errors.is_empty() && invocations.is_empty() && latest_deployment.is_null() {
        ProviderStatus::Down
    } else if !errors.is_empty() || total_errors > 0 {
        ProviderStatus::Degraded
    } else {
        ProviderStatus::Healthy
    };

    let highlights = vec![
        metric("Worker requests (24h)", total_requests.to_string()),
        metric("Worker errors (24h)", total_errors.to_string()),
        metric("Subrequests (24h)", total_subrequests.to_string()),
        metric("CPU P99 (us)", format!("{max_cpu_p99:.0}")),
    ];

    ProviderReport {
        provider: "cloudflare".to_owned(),
        label: "Cloudflare Workers".to_owned(),
        configured: true,
        status,
        latency_ms,
        console_url,
        highlights,
        details: json!({
            "worker_name": providers.cloudflare_worker_name,
            "origin_secret_configured": state.config.origin_secret.is_some(),
            "worker_requests_24h": total_requests,
            "worker_errors_24h": total_errors,
            "worker_subrequests_24h": total_subrequests,
            "cpu_p99_us": max_cpu_p99,
            "latest_deployment": latest_deployment,
            "zone_7d": zone_stats,
        }),
        error: (!errors.is_empty()).then(|| errors.join("; ")),
        fetched_at: OffsetDateTime::now_utc(),
    }
}
