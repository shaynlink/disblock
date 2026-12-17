//! Database and storage fixtures shared by the `sqlx::test` suites of every crate.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, Path, RawQuery, State};
use axum::http::{Method, StatusCode};
use axum::{Router, routing};
use sqlx::PgPool;
use uuid::Uuid;

use crate::crypto::TokenCipher;
use crate::events::EventKind;
use crate::storage::{ObjectStorage, StorageConfig};

/// A bot with both of its environments, as an owner who configured a test
/// application has it. Production shares the bot's id, as every production
/// environment does.
pub struct EnvironmentFixture {
    pub bot: Uuid,
    pub production: Uuid,
    pub test: Uuid,
}

pub async fn bot_with_environments(db: &PgPool) -> EnvironmentFixture {
    let owner = Uuid::new_v4();
    let bot = Uuid::new_v4();
    let test = Uuid::new_v4();
    sqlx::query!(
        "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, 'owner')",
        owner,
        owner.to_string(),
    )
    .execute(db)
    .await
    .expect("user");
    sqlx::query!(
        "INSERT INTO bots (id, owner_id, application_id, name) VALUES ($1, $2, $3, 'bot')",
        bot,
        owner,
        bot.to_string(),
    )
    .execute(db)
    .await
    .expect("bot");
    sqlx::query!(
        "INSERT INTO bot_environments (id, bot_id, slug, application_id, token_nonce, token_ciphertext)
         VALUES ($1, $1, 'production', $2, '\\x00', '\\x00'),
                ($3, $1, 'test', $4, '\\x00', '\\x00')",
        bot,
        bot.to_string(),
        test,
        test.to_string(),
    )
    .execute(db)
    .await
    .expect("environments");
    EnvironmentFixture {
        bot,
        production: bot,
        test,
    }
}

pub const WEBHOOK_SECRET: &str = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";

/// Put `bot` on `plan`, or back on Free with `None`.
pub async fn subscribe(db: &PgPool, bot: Uuid, plan: Option<&str>) {
    sqlx::query!("DELETE FROM bot_subscriptions WHERE bot_id = $1", bot)
        .execute(db)
        .await
        .expect("no subscription");
    if let Some(plan) = plan {
        sqlx::query!(
            "INSERT INTO bot_subscriptions
               (bot_id, stripe_subscription_id, stripe_customer_id, status, plan, source_event_created_at)
             VALUES ($1, $2, 'cus_1', 'active', $3, now())",
            bot,
            format!("sub_{bot}"),
            plan,
        )
        .execute(db)
        .await
        .expect("subscription");
    }
}

/// A webhook of `bot`, whatever its address: tests listen on this computer.
pub async fn outgoing_webhook(db: &PgPool, bot: Uuid, url: &str, events: &[EventKind]) -> Uuid {
    let id = Uuid::new_v4();
    let secret = TokenCipher::new(&[7_u8; 32])
        .seal_outgoing_webhook_secret(id, WEBHOOK_SECRET)
        .expect("sealed secret");
    let events: Vec<String> = events
        .iter()
        .map(|event| event.as_str().to_owned())
        .collect();
    sqlx::query!(
        "INSERT INTO outgoing_webhooks (id, bot_id, url, events, secret_nonce, secret_ciphertext)
         VALUES ($1, $2, $3, $4, $5, $6)",
        id,
        bot,
        url,
        &events,
        secret.nonce,
        secret.ciphertext,
    )
    .execute(db)
    .await
    .expect("webhook");
    id
}

/// The event and the `data` of each delivery of `webhook`, oldest first.
pub async fn queued_events(db: &PgPool, webhook: Uuid) -> Vec<(String, serde_json::Value)> {
    sqlx::query!(
        r#"SELECT event, payload->'data' AS "data!" FROM webhook_deliveries
           WHERE webhook_id = $1 ORDER BY created_at, id"#,
        webhook,
    )
    .fetch_all(db)
    .await
    .expect("deliveries")
    .into_iter()
    .map(|row| (row.event, row.data))
    .collect()
}

/// The objects of a storage that lives in the test's memory, by key.
#[derive(Clone, Default)]
pub struct StoredObjects(Arc<Mutex<BTreeMap<String, Vec<u8>>>>);

impl StoredObjects {
    pub fn keys(&self) -> Vec<String> {
        self.lock().keys().cloned().collect()
    }

    pub fn get(&self, key: &str) -> Option<Vec<u8>> {
        self.lock().get(key).cloned()
    }

    pub fn put(&self, key: &str, bytes: Vec<u8>) {
        self.lock().insert(key.to_owned(), bytes);
    }

    fn lock(&self) -> MutexGuard<'_, BTreeMap<String, Vec<u8>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// An S3-compatible storage that answers on the loopback interface. It refuses
/// requests that are not signed, but does not check signatures.
pub async fn object_storage() -> (ObjectStorage, StoredObjects) {
    async fn answer(
        State(objects): State<StoredObjects>,
        method: Method,
        Path(key): Path<String>,
        RawQuery(query): RawQuery,
        body: Bytes,
    ) -> Result<Vec<u8>, StatusCode> {
        if !query.is_some_and(|query| query.contains("X-Amz-Signature=")) {
            return Err(StatusCode::FORBIDDEN);
        }
        match method {
            Method::PUT => {
                objects.put(&key, body.to_vec());
                Ok(Vec::new())
            }
            Method::DELETE => objects
                .lock()
                .remove(&key)
                .map(|_| Vec::new())
                .ok_or(StatusCode::NOT_FOUND),
            _ => objects.get(&key).ok_or(StatusCode::NOT_FOUND),
        }
    }

    let _ = rustls::crypto::ring::default_provider().install_default();
    let objects = StoredObjects::default();
    let router = Router::new()
        .route("/images/{*key}", routing::any(answer))
        .layer(DefaultBodyLimit::disable())
        .with_state(objects.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("a port");
    let address = listener.local_addr().expect("an address");
    tokio::spawn(async move { axum::serve(listener, router).await });
    let storage = ObjectStorage::new(&StorageConfig {
        endpoint: format!("http://{address}").parse().expect("an origin"),
        bucket: "images".to_owned(),
        access_key_id: "key".to_owned(),
        secret_access_key: "secret".to_owned(),
    })
    .expect("a storage");
    (storage, objects)
}

/// An opaque PNG image of one colour.
pub fn png(width: u32, height: u32, red: u8) -> Vec<u8> {
    let mut file = Vec::new();
    let mut encoder = png::Encoder::new(&mut file, width, height);
    encoder.set_color(png::ColorType::Rgb);
    let pixels = [red, 80, 200].repeat((width * height) as usize);
    let mut writer = encoder.write_header().expect("a size");
    writer.write_image_data(&pixels).expect("the pixels");
    writer.finish().expect("a PNG image");
    file
}
