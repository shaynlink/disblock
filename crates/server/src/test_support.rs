//! Database fixtures shared by the server's `sqlx::test` suites.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, MutexGuard};

use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, Path, RawQuery, State};
use axum::http::{Method, StatusCode};
use axum::{Router, routing};
use sqlx::PgPool;
use uuid::Uuid;

use crate::config::StorageConfig;
use crate::media::ObjectStorage;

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
        self.0.lock().expect("objects")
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
    let mut pixmap = resvg::tiny_skia::Pixmap::new(width, height).expect("a size");
    pixmap.fill(resvg::tiny_skia::Color::from_rgba8(red, 80, 200, 255));
    pixmap.encode_png().expect("a PNG image")
}
