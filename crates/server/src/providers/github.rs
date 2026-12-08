use std::collections::BTreeMap;

use serde_json::{Value, json};
use time::OffsetDateTime;

use super::{ProviderReport, ProviderStatus, metric, send_json};
use crate::AppState;

pub async fn fetch(state: &AppState) -> ProviderReport {
    let providers = &state.config.providers;
    let repo = &providers.github_repo;
    let console_url = format!("https://github.com/{repo}/actions");
    let url = format!("https://api.github.com/repos/{repo}/actions/runs");

    let mut request = state
        .http
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .query(&[("per_page", "25")]);
    if let Some(token) = providers.github_token.as_deref() {
        request = request.bearer_auth(token);
    }

    match send_json(request).await {
        Ok((val, latency_ms)) => {
            let runs = val
                .get("workflow_runs")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();

            let mut latest_by_workflow: BTreeMap<String, Value> = BTreeMap::new();
            let mut failed_workflows = 0;
            for run in &runs {
                let wf = run
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("Workflow")
                    .to_owned();
                if latest_by_workflow.contains_key(&wf) {
                    continue;
                }
                let conclusion = run.get("conclusion").and_then(Value::as_str);
                if matches!(
                    conclusion,
                    Some("failure" | "timed_out" | "action_required")
                ) {
                    failed_workflows += 1;
                }
                latest_by_workflow.insert(
                    wf,
                    json!({
                        "id": run.get("id").and_then(Value::as_i64),
                        "name": run.get("name").and_then(Value::as_str),
                        "status": run.get("status").and_then(Value::as_str),
                        "conclusion": conclusion,
                        "branch": run.get("head_branch").and_then(Value::as_str),
                        "sha": run.get("head_sha").and_then(Value::as_str).map(|s| s.chars().take(7).collect::<String>()),
                        "created_at": run.get("created_at").and_then(Value::as_str),
                        "html_url": run.get("html_url").and_then(Value::as_str),
                    }),
                );
            }

            let status = if failed_workflows > 0 {
                ProviderStatus::Degraded
            } else {
                ProviderStatus::Healthy
            };

            let highlights = vec![
                metric("Repository", repo.clone()),
                metric("Workflows tracked", latest_by_workflow.len().to_string()),
                metric("Failing workflows", failed_workflows.to_string()),
                metric(
                    "Last run",
                    runs.first()
                        .and_then(|r| r.get("conclusion").or_else(|| r.get("status")))
                        .and_then(Value::as_str)
                        .unwrap_or("none")
                        .to_owned(),
                ),
            ];

            let workflows: Vec<Value> = latest_by_workflow.into_values().collect();
            let recent_runs: Vec<Value> = runs
                .iter()
                .take(10)
                .map(|run| {
                    json!({
                        "name": run.get("name").and_then(Value::as_str),
                        "status": run.get("status").and_then(Value::as_str),
                        "conclusion": run.get("conclusion").and_then(Value::as_str),
                        "branch": run.get("head_branch").and_then(Value::as_str),
                        "created_at": run.get("created_at").and_then(Value::as_str),
                        "html_url": run.get("html_url").and_then(Value::as_str),
                    })
                })
                .collect();

            ProviderReport {
                provider: "github".to_owned(),
                label: "GitHub Actions".to_owned(),
                configured: true,
                status,
                latency_ms: Some(latency_ms),
                console_url,
                highlights,
                details: json!({
                    "repo": repo,
                    "authenticated": providers.github_token.is_some(),
                    "workflows": workflows,
                    "recent_runs": recent_runs,
                }),
                error: None,
                fetched_at: OffsetDateTime::now_utc(),
            }
        }
        Err(err) => ProviderReport {
            provider: "github".to_owned(),
            label: "GitHub Actions".to_owned(),
            configured: providers.github_token.is_some(),
            status: ProviderStatus::Down,
            latency_ms: None,
            console_url,
            highlights: vec![metric("Repository", repo.clone())],
            details: json!({ "repo": repo }),
            error: Some(err),
            fetched_at: OffsetDateTime::now_utc(),
        },
    }
}
