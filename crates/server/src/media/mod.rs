//! The Cloud of a bot: the images it shows in its messages.
//!
//! A browser uploads straight to the object storage, at an address signed for
//! one file. The server then reads that file once, checks it, and stores its
//! own clean copy where no browser can write. Programs name an image by its
//! id; addresses are only signed for the bot's owner to look at it.

mod inspect;

use std::time::Duration;

use axum::extract::{Path, Query, State};
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::{Json, Router, routing};
use disblock_core::error::ApiError;
use disblock_core::plans::{BotPlan, CloudQuota, Plan};
use disblock_core::storage::{
    MAX_FILE_BYTES, ObjectStorage, StorageError, incoming_key, media_key,
};
use disblock_program::{Bilingual, French as _};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use time::OffsetDateTime;
use tokio::sync::Semaphore;
use uuid::Uuid;

use crate::AppState;
use crate::auth::CurrentUser;
const MAX_NAME_CHARS: usize = 100;
const CONTENT_TYPES: [&str; 3] = ["image/webp", "image/png", "image/jpeg"];
const PAGE: i64 = 48;
/// How long a browser has to start an upload.
const UPLOAD_LIFETIME: Duration = Duration::from_mins(5);
/// How long an image can be read at the address given to its owner's browser,
/// which keeps that address a little less long.
const READ_LIFETIME: Duration = Duration::from_hours(1);
const READ_CACHE: HeaderValue = HeaderValue::from_static("private, max-age=3300");
/// Uploads checked at once: each holds its file in memory twice.
static CHECKS: Semaphore = Semaphore::const_new(2);
const SWEEP_PAGE: i64 = 100;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/bots/{bot_id}/media",
            routing::get(list).post(begin_upload),
        )
        .route(
            "/bots/{bot_id}/media/{id}",
            routing::get(get).patch(rename).delete(delete),
        )
        .route(
            "/bots/{bot_id}/media/{id}/complete",
            routing::post(complete_upload),
        )
        .route("/bots/{bot_id}/media/{id}/file", routing::get(file))
        .route("/bots/{bot_id}/media/{id}/uses", routing::get(uses))
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
struct Media {
    id: Uuid,
    name: String,
    content_type: String,
    bytes: i64,
    width: i32,
    height: i32,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

/// Selects a [`Media`]: only rows of checked images, which have a size.
macro_rules! media_query {
    ($rest:literal, $($arg:expr),* $(,)?) => {
        sqlx::query_as!(
            Media,
            r#"SELECT id, name, content_type, bytes, width AS "width!", height AS "height!", created_at
               FROM media WHERE ready_at IS NOT NULL AND "# + $rest,
            $($arg),*
        )
    };
}

fn storage(state: &AppState) -> Result<&ObjectStorage, ApiError> {
    state.storage.as_ref().ok_or(ApiError::CloudUnavailable)
}

/// Refuses the Cloud of a bot that is not the user's.
async fn check_owner(db: &PgPool, user: &CurrentUser, bot_id: Uuid) -> Result<(), ApiError> {
    sqlx::query_scalar!(
        "SELECT id FROM bots WHERE id = $1 AND owner_id = $2",
        bot_id,
        user.id,
    )
    .fetch_optional(db)
    .await?
    .map(drop)
    .ok_or(ApiError::NotFound)
}

#[derive(Debug, Serialize)]
struct Usage {
    bytes: i64,
    files: i64,
    quota: CloudQuota,
}

impl Usage {
    /// Uploads that are awaited count: several at once cannot pass the quota.
    async fn load(db: &mut sqlx::PgConnection, bot_id: Uuid) -> Result<Self, sqlx::Error> {
        let used = sqlx::query!(
            r#"SELECT COALESCE(sum(bytes), 0)::bigint AS "bytes!", count(*) AS "files!"
               FROM media WHERE bot_id = $1"#,
            bot_id,
        )
        .fetch_one(&mut *db)
        .await?;
        Ok(Self {
            bytes: used.bytes,
            files: used.files,
            quota: BotPlan::load(db, bot_id, None)
                .await?
                .map_or(Plan::Free, |bot| bot.plan)
                .limits()
                .cloud,
        })
    }

    fn has_room_for(&self, bytes: i64) -> bool {
        self.files < self.quota.files && self.bytes + bytes <= self.quota.bytes
    }
}

#[derive(Debug, Default, Deserialize)]
struct ListQuery {
    /// Part of a name.
    #[serde(default)]
    q: String,
    /// `next` of the previous page.
    after: Option<String>,
}

#[derive(Debug, Serialize)]
struct MediaPage {
    items: Vec<Media>,
    next: Option<String>,
    usage: Usage,
}

/// The place of an image in the list: newest first.
fn cursor(media: &Media) -> String {
    let micros = media.created_at.unix_timestamp_nanos() / 1_000;
    format!("{micros}_{}", media.id)
}

fn read_cursor(cursor: &str) -> Option<(OffsetDateTime, Uuid)> {
    let (micros, id) = cursor.split_once('_')?;
    let nanos = micros.parse::<i128>().ok()?.checked_mul(1_000)?;
    Some((
        OffsetDateTime::from_unix_timestamp_nanos(nanos).ok()?,
        id.parse().ok()?,
    ))
}

async fn list(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(bot_id): Path<Uuid>,
    Query(query): Query<ListQuery>,
) -> Result<Json<MediaPage>, ApiError> {
    storage(&state)?;
    check_owner(&state.db, &user, bot_id).await?;
    let after = query
        .after
        .as_deref()
        .map(|after| {
            read_cursor(after).ok_or_else(|| {
                ApiError::BadRequest(Bilingual::new("unknown page", "page inconnue"))
            })
        })
        .transpose()?;
    list_page(&state.db, bot_id, &query.q, after)
        .await
        .map(Json)
}

async fn list_page(
    db: &PgPool,
    bot_id: Uuid,
    search: &str,
    after: Option<(OffsetDateTime, Uuid)>,
) -> Result<MediaPage, ApiError> {
    let (after_time, after_id) = after.unzip();
    let mut items = media_query!(
        "bot_id = $1 AND strpos(lower(name), lower($2)) > 0
           AND ($3::timestamptz IS NULL OR (created_at, id) < ($3, $4::uuid))
         ORDER BY created_at DESC, id DESC LIMIT $5",
        bot_id,
        search.trim(),
        after_time,
        after_id,
        PAGE + 1,
    )
    .fetch_all(db)
    .await?;
    let page = usize::try_from(PAGE).unwrap_or(usize::MAX);
    let next = (items.len() > page).then(|| {
        items.truncate(page);
        items.last().map(cursor)
    });
    let usage = Usage::load(&mut *db.acquire().await?, bot_id).await?;
    Ok(MediaPage {
        items,
        next: next.flatten(),
        usage,
    })
}

async fn get(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((bot_id, id)): Path<(Uuid, Uuid)>,
) -> Result<Json<Media>, ApiError> {
    check_owner(&state.db, &user, bot_id).await?;
    find(&state.db, bot_id, id)
        .await?
        .map(Json)
        .ok_or(ApiError::NotFound)
}

async fn find(db: &PgPool, bot_id: Uuid, id: Uuid) -> Result<Option<Media>, sqlx::Error> {
    media_query!("bot_id = $1 AND id = $2", bot_id, id)
        .fetch_optional(db)
        .await
}

#[derive(Debug, Deserialize)]
struct BeginUpload {
    name: String,
    content_type: String,
    bytes: i64,
    /// Of the file the owner picked, in hexadecimal. It only says whether
    /// this bot already has it: the stored file is hashed by the server.
    source_sha256: String,
}

/// Where to upload a file, or the image it already became.
#[derive(Debug, Serialize)]
#[serde(rename_all = "snake_case")]
enum BegunUpload {
    Media(Media),
    Upload { id: Uuid, url: String },
}

async fn begin_upload(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(bot_id): Path<Uuid>,
    Json(body): Json<BeginUpload>,
) -> Result<Json<BegunUpload>, ApiError> {
    let storage = storage(&state)?;
    check_owner(&state.db, &user, bot_id).await?;
    let reserved = match reserve(&state.db, bot_id, &body).await? {
        Reserved::Known(media) => return Ok(Json(BegunUpload::Media(media))),
        Reserved::Awaited(id) => id,
    };
    let url = storage.upload_url(
        &incoming_key(reserved),
        &body.content_type,
        body.bytes.unsigned_abs(),
        UPLOAD_LIFETIME,
    );
    Ok(Json(BegunUpload::Upload {
        id: reserved,
        url: url.into(),
    }))
}

#[derive(Debug)]
enum Reserved {
    Known(Media),
    Awaited(Uuid),
}

/// Holds room for a file in the quota of a bot.
async fn reserve(db: &PgPool, bot_id: Uuid, body: &BeginUpload) -> Result<Reserved, ApiError> {
    let refused = |en: &str, fr: &str| Err(ApiError::BadRequest(Bilingual::new(en, fr)));
    if !CONTENT_TYPES.contains(&body.content_type.as_str()) {
        return refused(
            "an image must be a WebP, PNG or JPEG file",
            "une image doit être un fichier WebP, PNG ou JPEG",
        );
    }
    if body.bytes < 1 || usize::try_from(body.bytes).is_ok_and(|bytes| bytes > MAX_FILE_BYTES) {
        return refused(
            "an image can weigh at most 4 MB",
            "une image peut peser 4 Mo au plus",
        );
    }
    let Some(source) = hex::decode(&body.source_sha256)
        .ok()
        .filter(|digest| digest.len() == 32)
    else {
        return refused(
            "the digest of the file is not valid",
            "l'empreinte du fichier n'est pas valide",
        );
    };

    let mut tx = db.begin().await?;
    // One upload of a bot at a time gets past this point.
    let admitted = sqlx::query_scalar!(
        r#"SELECT u.admitted_at IS NOT NULL AS "admitted!"
           FROM bots b JOIN users u ON u.id = b.owner_id
           WHERE b.id = $1 FOR NO KEY UPDATE OF b"#,
        bot_id,
    )
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(ApiError::NotFound)?;
    if !admitted {
        return Err(ApiError::Forbidden(Bilingual::new(
            "the Cloud opens once your account leaves the waiting list",
            "le Cloud s'ouvre quand votre compte quitte la liste d'attente",
        )));
    }
    let known = media_query!("bot_id = $1 AND source_sha256 = $2", bot_id, source)
        .fetch_optional(&mut *tx)
        .await?;
    if let Some(media) = known {
        return Ok(Reserved::Known(media));
    }
    // The same file again, after an upload that failed.
    sqlx::query!(
        "DELETE FROM media WHERE bot_id = $1 AND source_sha256 = $2 AND ready_at IS NULL",
        bot_id,
        source,
    )
    .execute(&mut *tx)
    .await?;
    if !Usage::load(&mut tx, bot_id).await?.has_room_for(body.bytes) {
        return Err(ApiError::Conflict(Bilingual::new(
            "this bot's Cloud is full: delete images, or upgrade the bot to get more room",
            "le Cloud de ce bot est plein : supprimez des images, ou passez le bot à une offre supérieure pour avoir plus de place",
        )));
    }
    let id = Uuid::new_v4();
    sqlx::query!(
        "INSERT INTO media (id, bot_id, name, content_type, bytes, source_sha256)
         VALUES ($1, $2, $3, $4, $5, $6)",
        id,
        bot_id,
        clean_name(&body.name).unwrap_or_else(|| "image".to_owned()),
        body.content_type,
        body.bytes,
        source,
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Reserved::Awaited(id))
}

/// A name as it is shown, on one line; `None` when nothing is left of it.
fn clean_name(name: &str) -> Option<String> {
    let name: String = name
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect::<String>()
        .trim()
        .chars()
        .take(MAX_NAME_CHARS)
        .collect();
    let name = name.trim_end();
    (!name.is_empty()).then(|| name.to_owned())
}

async fn complete_upload(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((bot_id, id)): Path<(Uuid, Uuid)>,
) -> Result<Json<Media>, ApiError> {
    check_owner(&state.db, &user, bot_id).await?;
    complete(&state.db, storage(&state)?, bot_id, id)
        .await
        .map(Json)
}

/// Checks an uploaded file and keeps a clean copy of it.
async fn complete(
    db: &PgPool,
    storage: &ObjectStorage,
    bot_id: Uuid,
    id: Uuid,
) -> Result<Media, ApiError> {
    if let Some(media) = find(db, bot_id, id).await? {
        return Ok(media);
    }
    let announced = sqlx::query_scalar!(
        "SELECT bytes FROM media WHERE id = $1 AND bot_id = $2",
        id,
        bot_id,
    )
    .fetch_optional(db)
    .await?
    .ok_or(ApiError::NotFound)?;

    let _check = CHECKS
        .acquire()
        .await
        .map_err(|_| ApiError::Storage("checks are closed".to_owned()))?;
    let incoming = incoming_key(id);
    let file = match storage
        .get(&incoming, usize::try_from(announced).unwrap_or(0))
        .await
    {
        Ok(file) => file,
        Err(StorageError::NotFound) => {
            return Err(ApiError::Conflict(Bilingual::new(
                "the image was not uploaded, try again",
                "l'image n'a pas été envoyée, réessayez",
            )));
        }
        Err(StorageError::TooLarge) => {
            forget(db, id).await?;
            return Err(ApiError::BadRequest(Bilingual::new(
                "the image is heavier than announced",
                "l'image est plus lourde qu'annoncé",
            )));
        }
        Err(error) => return Err(error.into()),
    };
    let image = match inspect::inspect(&file) {
        Ok(image) => image,
        Err(error) => {
            forget(db, id).await?;
            return Err(ApiError::BadRequest(error.bilingual()));
        }
    };
    drop(file);
    let digest = Sha256::digest(&image.bytes).to_vec();
    if let Some(media) = find_stored(db, bot_id, &digest).await? {
        forget(db, id).await?;
        return Ok(media);
    }

    let key = media_key(bot_id, id);
    let bytes = i64::try_from(image.bytes.len()).unwrap_or(i64::MAX);
    storage.put(&key, image.content_type, image.bytes).await?;
    let stored = sqlx::query_as!(
        Media,
        r#"UPDATE media
           SET content_type = $3, bytes = $4, width = $5, height = $6, sha256 = $7,
               ready_at = now()
           WHERE id = $1 AND bot_id = $2 AND ready_at IS NULL
           RETURNING id, name, content_type, bytes, width AS "width!", height AS "height!",
                     created_at"#,
        id,
        bot_id,
        image.content_type,
        bytes,
        i32::try_from(image.width).unwrap_or(i32::MAX),
        i32::try_from(image.height).unwrap_or(i32::MAX),
        digest,
    )
    .fetch_optional(db)
    .await;
    match stored {
        Ok(Some(media)) => {
            sqlx::query!(
                "INSERT INTO media_deletions (object_key, delete_after)
                 VALUES ($1, now() + interval '15 minutes')
                 ON CONFLICT (object_key) DO NOTHING",
                incoming,
            )
            .execute(db)
            .await?;
            Ok(media)
        }
        // Completed twice at once, or deleted meanwhile.
        Ok(None) => match find(db, bot_id, id).await? {
            Some(media) => Ok(media),
            None => {
                sqlx::query!(
                    "INSERT INTO media_deletions (object_key) VALUES ($1)
                     ON CONFLICT (object_key) DO UPDATE SET delete_after = now()",
                    key,
                )
                .execute(db)
                .await?;
                Err(ApiError::NotFound)
            }
        },
        // The same image, uploaded twice at once.
        Err(sqlx::Error::Database(error)) if error.is_unique_violation() => {
            forget(db, id).await?;
            find_stored(db, bot_id, &digest)
                .await?
                .ok_or(ApiError::NotFound)
        }
        Err(error) => Err(error.into()),
    }
}

async fn find_stored(
    db: &PgPool,
    bot_id: Uuid,
    digest: &[u8],
) -> Result<Option<Media>, sqlx::Error> {
    media_query!("bot_id = $1 AND sha256 = $2", bot_id, digest)
        .fetch_optional(db)
        .await
}

/// Drops an upload that will not become an image.
async fn forget(db: &PgPool, id: Uuid) -> Result<(), sqlx::Error> {
    sqlx::query!("DELETE FROM media WHERE id = $1 AND ready_at IS NULL", id)
        .execute(db)
        .await
        .map(drop)
}

#[derive(Debug, Deserialize)]
struct Rename {
    name: String,
}

async fn rename(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((bot_id, id)): Path<(Uuid, Uuid)>,
    Json(body): Json<Rename>,
) -> Result<Json<Media>, ApiError> {
    check_owner(&state.db, &user, bot_id).await?;
    let name = clean_name(&body.name).ok_or_else(|| {
        ApiError::BadRequest(Bilingual::new(
            "an image needs a name",
            "une image a besoin d'un nom",
        ))
    })?;
    sqlx::query!(
        "UPDATE media SET name = $3 WHERE id = $1 AND bot_id = $2",
        id,
        bot_id,
        name,
    )
    .execute(&state.db)
    .await?;
    find(&state.db, bot_id, id)
        .await?
        .map(Json)
        .ok_or(ApiError::NotFound)
}

/// Deletes an image. The bot sends the messages that show it without it.
async fn delete(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((bot_id, id)): Path<(Uuid, Uuid)>,
) -> Result<StatusCode, ApiError> {
    check_owner(&state.db, &user, bot_id).await?;
    let deleted = sqlx::query!(
        "DELETE FROM media WHERE id = $1 AND bot_id = $2",
        id,
        bot_id,
    )
    .execute(&state.db)
    .await?;
    if deleted.rows_affected() == 0 {
        return Err(ApiError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

/// Sends the owner's browser to the image, at an address that soon expires.
async fn file(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((bot_id, id)): Path<(Uuid, Uuid)>,
) -> Result<Response, ApiError> {
    let storage = storage(&state)?;
    check_owner(&state.db, &user, bot_id).await?;
    find(&state.db, bot_id, id)
        .await?
        .ok_or(ApiError::NotFound)?;
    let url = storage.read_url(&media_key(bot_id, id), READ_LIFETIME, None);
    let location = HeaderValue::from_str(url.as_str())
        .map_err(|_| ApiError::Storage("the signed address is not a header".to_owned()))?;
    Ok((
        StatusCode::FOUND,
        [
            (header::LOCATION, location),
            (header::CACHE_CONTROL, READ_CACHE),
        ],
    )
        .into_response())
}

/// Where a bot shows an image.
#[derive(Debug, PartialEq, Eq, Serialize)]
struct MediaUses {
    /// In a program that runs.
    live: bool,
    /// In the blocks of the editor.
    drafted: bool,
}

async fn uses(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((bot_id, id)): Path<(Uuid, Uuid)>,
) -> Result<Json<MediaUses>, ApiError> {
    check_owner(&state.db, &user, bot_id).await?;
    find_uses(&state.db, bot_id, id).await.map(Json)
}

async fn find_uses(db: &PgPool, bot_id: Uuid, id: Uuid) -> Result<MediaUses, ApiError> {
    // An id is found as text: programs and workspaces can hold it anywhere.
    sqlx::query_as!(
        MediaUses,
        r#"SELECT EXISTS (
                    SELECT 1 FROM bot_environments e
                    JOIN bot_versions v ON v.id = e.deployed_version_id
                    WHERE e.bot_id = b.id AND strpos(v.program::text, $2) > 0
                  ) AS "live!",
                  (strpos(b.workspace::text, $2) > 0 OR EXISTS (
                    SELECT 1 FROM bot_drafts d
                    WHERE d.bot_id = b.id AND strpos(d.workspace::text, $2) > 0
                  )) AS "drafted!"
           FROM bots b WHERE b.id = $1"#,
        bot_id,
        format!("{}{id}", disblock_program::MEDIA_SCHEME),
    )
    .fetch_optional(db)
    .await?
    .ok_or(ApiError::NotFound)
}

/// Drops the uploads that never came, then deletes from the storage the files
/// no row names anymore.
pub async fn sweep(db: &PgPool, storage: &ObjectStorage) -> Result<(), SweepError> {
    sqlx::query!(
        "DELETE FROM media WHERE ready_at IS NULL AND created_at < now() - interval '1 hour'"
    )
    .execute(db)
    .await?;
    loop {
        let keys = sqlx::query_scalar!(
            "SELECT object_key FROM media_deletions WHERE delete_after <= now()
             ORDER BY delete_after LIMIT $1",
            SWEEP_PAGE,
        )
        .fetch_all(db)
        .await?;
        if keys.is_empty() {
            return Ok(());
        }
        for key in &keys {
            storage.delete(key).await?;
        }
        sqlx::query!(
            "DELETE FROM media_deletions WHERE object_key = ANY($1)",
            &keys,
        )
        .execute(db)
        .await?;
    }
}

#[derive(Debug, thiserror::Error)]
pub enum SweepError {
    #[error(transparent)]
    Database(#[from] sqlx::Error),
    #[error(transparent)]
    Storage(#[from] StorageError),
}

/// The address to download an image from the account export. It outlives the
/// reading of the document, as long as a signed address can.
pub fn export_url(storage: &ObjectStorage, bot_id: Uuid, id: Uuid, content_type: &str) -> String {
    const EXPORT_LIFETIME: Duration = Duration::from_hours(7 * 24);
    let extension = content_type.strip_prefix("image/").unwrap_or("image");
    storage
        .read_url(
            &media_key(bot_id, id),
            EXPORT_LIFETIME,
            Some(&format!("{id}.{extension}")),
        )
        .into()
}

#[cfg(test)]
mod tests;
