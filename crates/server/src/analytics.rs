//! Server-side PostHog product analytics capture client.
//!
//! Batches funnel, billing, and referral events in the background and falls back
//! to a harmless no-op when `POSTHOG_PROJECT_API_KEY` is not set.

use std::time::Duration;

use serde_json::{Value, json};
use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;
use tokio::sync::mpsc;
use tokio::task::JoinHandle;
use uuid::Uuid;

use crate::config::PosthogConfig;

const CHANNEL_CAPACITY: usize = 2_048;
const BATCH_SIZE: usize = 100;
const COALESCE_DELAY: Duration = Duration::from_millis(500);

#[derive(Debug, Clone)]
pub struct CaptureEvent {
    pub event: &'static str,
    pub distinct_id: String,
    pub properties: Value,
    pub timestamp: OffsetDateTime,
}

#[derive(Clone)]
pub struct PosthogClient {
    tx: Option<mpsc::Sender<CaptureEvent>>,
}

impl PosthogClient {
    /// Create a no-op client for tests or local environments without PostHog.
    #[must_use]
    pub const fn disabled() -> Self {
        Self { tx: None }
    }

    /// Spawn the background capture dispatcher when a project API key is present.
    pub fn spawn(
        config: Option<&PosthogConfig>,
        http: reqwest::Client,
    ) -> (Self, Option<JoinHandle<()>>) {
        let Some(config) = config.filter(|cfg| !cfg.project_api_key.is_empty()) else {
            return (Self::disabled(), None);
        };
        let (tx, rx) = mpsc::channel(CHANNEL_CAPACITY);
        let endpoint = format!("{}/batch/", config.ingest_host);
        let api_key = config.project_api_key.clone();
        let handle = tokio::spawn(dispatch_loop(http, endpoint, api_key, rx));
        (Self { tx: Some(tx) }, Some(handle))
    }

    pub fn capture(&self, event: &'static str, user_id: Uuid, properties: Value) {
        let Some(tx) = &self.tx else {
            return;
        };
        let record = CaptureEvent {
            event,
            distinct_id: user_id.to_string(),
            properties,
            timestamp: OffsetDateTime::now_utc(),
        };
        if let Err(error) = tx.try_send(record) {
            tracing::debug!(%error, event, "posthog capture channel full or closed");
        }
    }

    /// Capture an event identifying a user profile's non-sensitive traits.
    pub fn identify(&self, user_id: Uuid, set_props: Value) {
        self.capture("$identify", user_id, json!({ "$set": set_props }));
    }
}

fn build_batch_payload(api_key: &str, batch: &[CaptureEvent]) -> Value {
    let items: Vec<Value> = batch
        .iter()
        .map(|item| {
            let timestamp = item
                .timestamp
                .format(&Rfc3339)
                .unwrap_or_else(|_| item.timestamp.to_string());
            json!({
                "event": item.event,
                "distinct_id": item.distinct_id,
                "properties": item.properties,
                "timestamp": timestamp,
            })
        })
        .collect();
    json!({
        "api_key": api_key,
        "batch": items,
    })
}

async fn dispatch_loop(
    http: reqwest::Client,
    endpoint: String,
    api_key: String,
    mut rx: mpsc::Receiver<CaptureEvent>,
) {
    let mut batch = Vec::with_capacity(BATCH_SIZE);
    while rx.recv_many(&mut batch, BATCH_SIZE).await > 0 {
        let payload = build_batch_payload(&api_key, &batch);
        batch.clear();
        match http.post(&endpoint).json(&payload).send().await {
            Ok(response) if response.status().is_success() => {}
            Ok(response) => {
                tracing::debug!(status = %response.status(), "posthog capture batch rejected");
            }
            Err(error) => {
                tracing::debug!(%error, "posthog capture request failed");
            }
        }
        tokio::time::sleep(COALESCE_DELAY).await;
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;
    use time::OffsetDateTime;
    use uuid::Uuid;

    use super::{CaptureEvent, PosthogClient, build_batch_payload};

    #[test]
    fn builds_valid_batch_payload() {
        let user_id = Uuid::new_v4();
        let payload = build_batch_payload(
            "phc_demo",
            &[CaptureEvent {
                event: "user_signed_up",
                distinct_id: user_id.to_string(),
                properties: json!({ "source": "youtube", "admitted": true }),
                timestamp: OffsetDateTime::UNIX_EPOCH,
            }],
        );
        assert_eq!(payload["api_key"], "phc_demo");
        assert_eq!(payload["batch"][0]["event"], "user_signed_up");
        assert_eq!(payload["batch"][0]["distinct_id"], user_id.to_string());
        assert_eq!(payload["batch"][0]["properties"]["source"], "youtube");
    }

    #[test]
    fn disabled_client_never_blocks() {
        let client = PosthogClient::disabled();
        client.capture("bot_created", Uuid::new_v4(), json!({}));
        client.identify(Uuid::new_v4(), json!({ "username": "alice" }));
    }
}
