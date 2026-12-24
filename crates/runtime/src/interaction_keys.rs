//! The public keys Discord's interaction requests are verified with.
//!
//! The interaction endpoint takes requests from anyone and is not rate
//! limited, since every bot's requests come from Discord's few addresses. The
//! keys of every enabled environment are therefore kept in memory: a request
//! costs no database query, whatever id it names. They are read again at most
//! every [`MAX_AGE`], or on the next request after the runtime starts or stops
//! an environment.

use std::collections::HashMap;
use std::sync::{Arc, PoisonError, RwLock};
use std::time::{Duration, Instant};

use sqlx::PgPool;
use tokio::sync::Mutex;
use uuid::Uuid;

/// How long a key change made outside the runtime can take to apply.
pub const MAX_AGE: Duration = Duration::from_secs(30);

#[derive(Default)]
pub struct InteractionKeys {
    loaded: RwLock<Option<Loaded>>,
    /// One reload at a time: the requests that arrive meanwhile wait for it.
    reload: Mutex<()>,
}

struct Loaded {
    keys: Arc<HashMap<Uuid, String>>,
    at: Instant,
}

impl InteractionKeys {
    /// The public key of an enabled environment that has one.
    pub async fn get(&self, db: &PgPool, id: Uuid) -> Result<Option<String>, sqlx::Error> {
        if let Some(keys) = self.fresh() {
            return Ok(keys.get(&id).cloned());
        }
        let _reload = self.reload.lock().await;
        if let Some(keys) = self.fresh() {
            return Ok(keys.get(&id).cloned());
        }
        let keys: HashMap<Uuid, String> = sqlx::query!(
            "SELECT e.id, e.interaction_public_key FROM bot_environments e
             JOIN bots b ON b.id = e.bot_id
             WHERE b.enabled AND e.interaction_public_key <> ''",
        )
        .fetch_all(db)
        .await?
        .into_iter()
        .map(|row| (row.id, row.interaction_public_key))
        .collect();
        let key = keys.get(&id).cloned();
        *self.loaded.write().unwrap_or_else(PoisonError::into_inner) = Some(Loaded {
            keys: Arc::new(keys),
            at: Instant::now(),
        });
        Ok(key)
    }

    /// Read the keys again on the next request.
    pub fn invalidate(&self) {
        *self.loaded.write().unwrap_or_else(PoisonError::into_inner) = None;
    }

    fn fresh(&self) -> Option<Arc<HashMap<Uuid, String>>> {
        self.loaded
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .as_ref()
            .filter(|loaded| loaded.at.elapsed() < MAX_AGE)
            .map(|loaded| Arc::clone(&loaded.keys))
    }
}
