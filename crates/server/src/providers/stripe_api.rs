use serde_json::{Value, json};
use time::OffsetDateTime;

use super::{ProviderReport, ProviderStatus, merge_latency, metric, send_json, unconfigured};
use crate::AppState;

const STRIPE_API: &str = "https://api.stripe.com/v1";
const STRIPE_API_VERSION: &str = "2026-02-25.clover";

pub async fn fetch(state: &AppState) -> ProviderReport {
    let Some(stripe) = state.config.stripe.as_ref() else {
        return unconfigured(
            "stripe",
            "Stripe Billing",
            "https://dashboard.stripe.com",
            &[
                "STRIPE_SECRET_KEY",
                "STRIPE_WEBHOOK_SECRET",
                "STRIPE_PRICE_*",
            ],
        );
    };

    let get = |path: &str| {
        state
            .http
            .get(format!("{STRIPE_API}{path}"))
            .basic_auth(&stripe.secret_key, Some(""))
            .header("Stripe-Version", STRIPE_API_VERSION)
    };

    let (bal_res, subs_res, charges_res, disputes_res, local_webhooks) = tokio::join!(
        send_json(get("/balance")),
        send_json(get("/subscriptions?status=active&limit=100")),
        send_json(get("/charges?limit=25")),
        send_json(get("/disputes?limit=10")),
        sqlx::query!(
            r#"SELECT count(*) AS "events!", max(received_at) AS last_received
               FROM stripe_webhook_events"#
        )
        .fetch_one(&state.db),
    );

    let mut errors = Vec::new();
    let mut latency_ms: Option<i32> = None;

    let balance = match bal_res {
        Ok((val, ms)) => {
            merge_latency(&mut latency_ms, ms);
            val
        }
        Err(err) => {
            errors.push(format!("balance: {err}"));
            Value::Null
        }
    };
    let active_subs = match subs_res {
        Ok((val, ms)) => {
            merge_latency(&mut latency_ms, ms);
            val.get("data")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default()
        }
        Err(err) => {
            errors.push(format!("subscriptions: {err}"));
            Vec::new()
        }
    };
    let charges = match charges_res {
        Ok((val, ms)) => {
            merge_latency(&mut latency_ms, ms);
            val.get("data")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default()
        }
        Err(err) => {
            errors.push(format!("charges: {err}"));
            Vec::new()
        }
    };
    let disputes = match disputes_res {
        Ok((val, ms)) => {
            merge_latency(&mut latency_ms, ms);
            val.get("data")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default()
        }
        Err(err) => {
            errors.push(format!("disputes: {err}"));
            Vec::new()
        }
    };

    let available_cents: i64 = balance
        .get("available")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|x| x.get("amount").and_then(Value::as_i64))
                .sum()
        })
        .unwrap_or(0);
    let pending_cents: i64 = balance
        .get("pending")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|x| x.get("amount").and_then(Value::as_i64))
                .sum()
        })
        .unwrap_or(0);
    let failed_charges = charges
        .iter()
        .filter(|c| c.get("status").and_then(Value::as_str) == Some("failed"))
        .count();
    let livemode = balance
        .get("livemode")
        .and_then(Value::as_bool)
        .unwrap_or_else(|| !stripe.secret_key.starts_with("sk_test_"));

    let (webhook_events_count, last_webhook_at) = match local_webhooks {
        Ok(row) => (row.events, row.last_received),
        Err(_) => (0, None),
    };

    let status = if balance.is_null() && !errors.is_empty() {
        ProviderStatus::Down
    } else if !errors.is_empty() || !disputes.is_empty() {
        ProviderStatus::Degraded
    } else {
        ProviderStatus::Healthy
    };

    let console_url = if livemode {
        "https://dashboard.stripe.com".to_owned()
    } else {
        "https://dashboard.stripe.com/test".to_owned()
    };

    let highlights = vec![
        metric("Mode", if livemode { "Live" } else { "Test" }),
        metric(
            "Balance",
            format!(
                "€{:.2} (+€{:.2} pending)",
                available_cents as f64 / 100.0,
                pending_cents as f64 / 100.0
            ),
        ),
        metric("Active subscriptions", active_subs.len().to_string()),
        metric(
            "Disputes / Failed",
            format!("{} / {failed_charges}", disputes.len()),
        ),
    ];

    ProviderReport {
        provider: "stripe".to_owned(),
        label: "Stripe Billing".to_owned(),
        configured: true,
        status,
        latency_ms,
        console_url,
        highlights,
        details: json!({
            "livemode": livemode,
            "available_cents": available_cents,
            "pending_cents": pending_cents,
            "active_subscriptions": active_subs.len(),
            "recent_charges": charges.len(),
            "failed_charges": failed_charges,
            "disputes_count": disputes.len(),
            "local_webhooks_processed": webhook_events_count,
            "last_webhook_at": last_webhook_at,
        }),
        error: (!errors.is_empty()).then(|| errors.join("; ")),
        fetched_at: OffsetDateTime::now_utc(),
    }
}
