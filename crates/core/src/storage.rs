//! The bucket that holds the images of every Cloud: Cloudflare R2, or any
//! S3-compatible storage. It is private: each request is signed for one
//! object, one method and a short time.

use std::sync::Arc;
use std::time::Duration;

use reqwest::{StatusCode, Url, header};
use rusty_s3::{Bucket, Credentials, S3Action, UrlStyle};
use thiserror::Error;
use uuid::Uuid;

use crate::error::ApiError;

/// What one image can weigh: what bots set aside to load any image.
pub const MAX_FILE_BYTES: usize = 4 * 1024 * 1024;
/// R2 has one region.
const REGION: &str = "auto";
/// The server signs a request right before it sends it.
const SERVER_URL_LIFETIME: Duration = Duration::from_mins(1);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);

/// A private bucket of an S3-compatible object storage, Cloudflare R2 in
/// production, and the key that reads and writes its objects.
#[derive(Clone)]
pub struct StorageConfig {
    /// `https://<account>.r2.cloudflarestorage.com`. Browsers upload to it.
    pub endpoint: Url,
    pub bucket: String,
    pub access_key_id: String,
    pub secret_access_key: String,
}

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("the bucket name or endpoint is not valid")]
    Bucket,
    #[error("there is no such file")]
    NotFound,
    #[error("the file is larger than expected")]
    TooLarge,
    #[error("the storage answered {0}")]
    Status(u16),
    #[error("{0}")]
    Request(reqwest::Error),
}

impl From<reqwest::Error> for StorageError {
    /// Without the address: it is signed.
    fn from(error: reqwest::Error) -> Self {
        Self::Request(error.without_url())
    }
}

impl From<StorageError> for ApiError {
    fn from(error: StorageError) -> Self {
        Self::Storage(error.to_string())
    }
}

/// Where a browser uploads, before the server checked anything.
pub fn incoming_key(id: Uuid) -> String {
    format!("incoming/{id}")
}

/// Where a checked image stays. No address to write to it is ever given.
/// The `queue_media_deletion` trigger builds the same keys.
pub fn media_key(owner_id: Uuid, id: Uuid) -> String {
    format!("media/{owner_id}/{id}")
}

#[derive(Clone)]
pub struct ObjectStorage {
    inner: Arc<Inner>,
}

struct Inner {
    bucket: Bucket,
    credentials: Credentials,
    client: reqwest::Client,
}

impl ObjectStorage {
    pub fn new(config: &StorageConfig) -> Result<Self, StorageError> {
        let bucket = Bucket::new(
            config.endpoint.clone(),
            UrlStyle::Path,
            config.bucket.clone(),
            REGION,
        )
        .map_err(|_| StorageError::Bucket)?;
        let client = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(REQUEST_TIMEOUT)
            .build()?;
        Ok(Self {
            inner: Arc::new(Inner {
                bucket,
                credentials: Credentials::new(&config.access_key_id, &config.secret_access_key),
                client,
            }),
        })
    }

    /// An address a browser can `PUT` one file to, of exactly this type and
    /// weight.
    pub fn upload_url(&self, key: &str, content_type: &str, bytes: u64, lifetime: Duration) -> Url {
        let mut action = self
            .inner
            .bucket
            .put_object(Some(&self.inner.credentials), key);
        let headers = action.headers_mut();
        headers.insert("content-type", content_type.to_owned());
        headers.insert("content-length", bytes.to_string());
        action.sign(lifetime)
    }

    /// An address that shows one file, or saves it as `download_name`.
    pub fn read_url(&self, key: &str, lifetime: Duration, download_name: Option<&str>) -> Url {
        let mut action = self
            .inner
            .bucket
            .get_object(Some(&self.inner.credentials), key);
        if let Some(name) = download_name {
            action.query_mut().insert(
                "response-content-disposition",
                format!("attachment; filename=\"{name}\""),
            );
        }
        action.sign(lifetime)
    }

    pub async fn get(&self, key: &str, max_bytes: usize) -> Result<Vec<u8>, StorageError> {
        let url = self.read_url(key, SERVER_URL_LIFETIME, None);
        let mut response = accepted(self.inner.client.get(url).send().await?)?;
        let announced = response
            .content_length()
            .and_then(|length| usize::try_from(length).ok())
            .unwrap_or(0);
        if announced > max_bytes {
            return Err(StorageError::TooLarge);
        }
        let mut bytes = Vec::with_capacity(announced);
        while let Some(chunk) = response.chunk().await? {
            if bytes.len() + chunk.len() > max_bytes {
                return Err(StorageError::TooLarge);
            }
            bytes.extend_from_slice(&chunk);
        }
        Ok(bytes)
    }

    pub async fn put(
        &self,
        key: &str,
        content_type: &str,
        bytes: Vec<u8>,
    ) -> Result<(), StorageError> {
        let url = self
            .inner
            .bucket
            .put_object(Some(&self.inner.credentials), key)
            .sign(SERVER_URL_LIFETIME);
        let request = self
            .inner
            .client
            .put(url)
            .header(header::CONTENT_TYPE, content_type)
            .body(bytes);
        accepted(request.send().await?).map(drop)
    }

    /// Deletes a file, which may already be gone.
    pub async fn delete(&self, key: &str) -> Result<(), StorageError> {
        let url = self
            .inner
            .bucket
            .delete_object(Some(&self.inner.credentials), key)
            .sign(SERVER_URL_LIFETIME);
        match accepted(self.inner.client.delete(url).send().await?) {
            Ok(_) | Err(StorageError::NotFound) => Ok(()),
            Err(error) => Err(error),
        }
    }
}

fn accepted(response: reqwest::Response) -> Result<reqwest::Response, StorageError> {
    match response.status() {
        status if status.is_success() => Ok(response),
        StatusCode::NOT_FOUND => Err(StorageError::NotFound),
        status => Err(StorageError::Status(status.as_u16())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn signs_the_type_and_weight_of_an_upload() {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let storage = ObjectStorage::new(&StorageConfig {
            endpoint: "https://account.r2.cloudflarestorage.com"
                .parse()
                .expect("an origin"),
            bucket: "images".to_owned(),
            access_key_id: "key".to_owned(),
            secret_access_key: "never-shown".to_owned(),
        })
        .expect("a storage");
        let url = storage.upload_url("incoming/a", "image/webp", 42, Duration::from_mins(5));
        assert_eq!(url.path(), "/images/incoming/a");
        let query: std::collections::HashMap<_, _> = url.query_pairs().collect();
        assert_eq!(
            query["X-Amz-SignedHeaders"],
            "content-length;content-type;host"
        );
        assert_eq!(query["X-Amz-Expires"], "300");
        assert!(!url.as_str().contains("never-shown"));
    }
}
