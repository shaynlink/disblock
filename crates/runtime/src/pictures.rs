//! Where bots get the images they show: addresses on the web, and their
//! Cloud.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};

use disblock_core::storage::{MAX_FILE_BYTES, ObjectStorage, media_key};
use disblock_program::media_id;
use sqlx::PgPool;
use tokio::task::JoinSet;
use uuid::Uuid;

/// What the images kept between two messages can take, across every bot.
pub const CACHE_BYTES: usize = 16 * 1_024 * 1_024;

/// Shared by every bot.
pub struct Pictures {
    /// Loads images from the web; refuses private addresses.
    pub web: reqwest::Client,
    db: PgPool,
    storage: Option<ObjectStorage>,
    cache: Mutex<Cache>,
}

/// An image of a Cloud.
#[derive(Debug, Clone)]
pub struct CloudImage {
    pub bytes: Arc<Vec<u8>>,
    /// `webp`, `png` or `jpeg`.
    pub extension: String,
}

impl Pictures {
    pub fn new(web: reqwest::Client, db: PgPool, storage: Option<ObjectStorage>) -> Self {
        Self {
            web,
            db,
            storage,
            cache: Mutex::new(Cache::new(CACHE_BYTES)),
        }
    }

    /// The images of the Cloud among `addresses`, by id. One that is gone,
    /// that belongs to another bot than `bot_id` or that cannot be read is
    /// left out: a welcome matters more than its picture.
    pub async fn load_cloud<'a>(
        &self,
        bot_id: Uuid,
        addresses: impl Iterator<Item = &'a str>,
    ) -> HashMap<Uuid, CloudImage> {
        let mut ids: Vec<Uuid> = addresses.filter_map(cloud_id).collect();
        ids.sort_unstable();
        ids.dedup();
        let Some(storage) = self.storage.as_ref().filter(|_| !ids.is_empty()) else {
            return HashMap::new();
        };
        // Asked each time, even for an image in the cache: it may be deleted.
        let owned = sqlx::query!(
            "SELECT id, content_type FROM media
             WHERE bot_id = $1 AND id = ANY($2) AND ready_at IS NOT NULL",
            bot_id,
            &ids,
        )
        .fetch_all(&self.db)
        .await
        .unwrap_or_else(|error| {
            tracing::error!(bot = %bot_id, %error, "could not look up images");
            Vec::new()
        });

        let mut images = HashMap::new();
        let mut loads = JoinSet::new();
        for media in owned {
            let extension = media
                .content_type
                .strip_prefix("image/")
                .unwrap_or("webp")
                .to_owned();
            if let Some(bytes) = self.cache().get(media.id) {
                images.insert(media.id, CloudImage { bytes, extension });
                continue;
            }
            let storage = storage.clone();
            loads.spawn(async move {
                let key = media_key(bot_id, media.id);
                (media.id, extension, storage.get(&key, MAX_FILE_BYTES).await)
            });
        }
        while let Some(Ok((id, extension, loaded))) = loads.join_next().await {
            match loaded {
                Ok(bytes) => {
                    let bytes = Arc::new(bytes);
                    self.cache().insert(id, Arc::clone(&bytes));
                    images.insert(id, CloudImage { bytes, extension });
                }
                Err(error) => tracing::warn!(media = %id, %error, "could not read an image"),
            }
        }
        images
    }

    fn cache(&self) -> std::sync::MutexGuard<'_, Cache> {
        self.cache.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// The id in `media:<id>`.
pub fn cloud_id(address: &str) -> Option<Uuid> {
    media_id(address)?.parse().ok()
}

/// Images by id, the least recently shown dropped first. An image never
/// changes: a new file gets a new id.
struct Cache {
    images: HashMap<Uuid, Cached>,
    bytes: usize,
    max_bytes: usize,
    clock: u64,
}

struct Cached {
    bytes: Arc<Vec<u8>>,
    used_at: u64,
}

impl Cache {
    fn new(max_bytes: usize) -> Self {
        Self {
            images: HashMap::new(),
            bytes: 0,
            max_bytes,
            clock: 0,
        }
    }

    fn get(&mut self, id: Uuid) -> Option<Arc<Vec<u8>>> {
        self.clock += 1;
        let cached = self.images.get_mut(&id)?;
        cached.used_at = self.clock;
        Some(Arc::clone(&cached.bytes))
    }

    fn insert(&mut self, id: Uuid, bytes: Arc<Vec<u8>>) {
        if bytes.len() > self.max_bytes {
            return;
        }
        self.clock += 1;
        self.bytes += bytes.len();
        let cached = Cached {
            bytes,
            used_at: self.clock,
        };
        if let Some(previous) = self.images.insert(id, cached) {
            self.bytes -= previous.bytes.len();
        }
        while self.bytes > self.max_bytes {
            let oldest = self.images.iter().min_by_key(|(_, image)| image.used_at);
            let Some(oldest) = oldest.map(|(id, _)| *id) else {
                return;
            };
            if let Some(dropped) = self.images.remove(&oldest) {
                self.bytes -= dropped.bytes.len();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use disblock_core::test_support;

    #[test]
    fn keeps_the_images_shown_last_within_its_size() {
        let mut cache = Cache::new(100);
        let [a, b, c, huge] = [1, 2, 3, 4].map(Uuid::from_u128);
        let image = |bytes: usize| Arc::new(vec![0; bytes]);
        cache.insert(a, image(40));
        cache.insert(b, image(40));
        assert!(cache.get(a).is_some());
        cache.insert(c, image(40));
        assert!(cache.get(b).is_none());
        assert!(cache.get(a).is_some() && cache.get(c).is_some());
        assert_eq!(cache.bytes, 80);

        cache.insert(a, image(10));
        assert_eq!(cache.bytes, 50);
        cache.insert(huge, image(101));
        assert!(cache.get(huge).is_none());
        assert_eq!(cache.images.len(), 2);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn shows_a_bot_only_its_own_images(db: PgPool) {
        let (storage, objects) = test_support::object_storage().await;
        let bot = test_support::bot_with_environments(&db).await.bot;
        let other = test_support::bot_with_environments(&db).await.bot;
        // Not even another bot of the same account sees them.
        sqlx::query!(
            "UPDATE bots SET owner_id = (SELECT owner_id FROM bots WHERE id = $1) WHERE id = $2",
            bot,
            other,
        )
        .execute(&db)
        .await
        .expect("owner");
        let image = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO media (id, bot_id, name, content_type, bytes, width, height, sha256,
                                source_sha256, ready_at)
             VALUES ($1, $2, 'photo', 'image/png', 10, 8, 8, sha256(''), sha256(''), now())",
            image,
            bot,
        )
        .execute(&db)
        .await
        .expect("image");
        let file = test_support::png(8, 8, 1);
        objects.put(&media_key(bot, image), file.clone());

        let pictures = Pictures::new(reqwest::Client::new(), db.clone(), Some(storage));
        let address = format!("media:{image}");
        let shown = |bot| {
            let addresses = [
                address.as_str(),
                address.as_str(),
                "https://example.com/a.png",
            ];
            let pictures = &pictures;
            async move { pictures.load_cloud(bot, addresses.into_iter()).await }
        };
        let images = shown(bot).await;
        assert_eq!(images.len(), 1);
        assert_eq!(*images[&image].bytes, file);
        assert_eq!(images[&image].extension, "png");
        // Not even from the cache.
        assert!(shown(other).await.is_empty());

        // It is now kept in memory, until it is deleted.
        objects.put(&media_key(bot, image), Vec::new());
        assert_eq!(*shown(bot).await[&image].bytes, file);
        sqlx::query!("DELETE FROM media")
            .execute(&db)
            .await
            .expect("deletion");
        assert!(shown(bot).await.is_empty());
    }
}
