//! What waits for a click on a button of Disblock's own, for 15 minutes. It is in the
//! database, so that a click still finds it after a restart, or on another machine.

use disblock_program::Bilingual;
use serde::Serialize;
use serde::de::DeserializeOwned;
use sqlx::PgPool;
use sqlx::types::Json;
use twilight_model::id::Id;
use twilight_model::id::marker::UserMarker;
use uuid::Uuid;

/// A run cannot leave more than this behind while it waits.
const MAX_STATE_BYTES: usize = 256 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Kind {
    /// Used once: the first answer takes it.
    Confirmation,
    /// Read again at each page.
    Pages,
}

impl Kind {
    const fn name(self) -> &'static str {
        match self {
            Self::Confirmation => "confirmation",
            Self::Pages => "pages",
        }
    }
}

/// Keep `state` under `id`, for the clicks of `user_id` only.
pub(crate) async fn store(
    db: &PgPool,
    environment_id: Uuid,
    id: Uuid,
    user_id: Id<UserMarker>,
    kind: Kind,
    state: &(impl Serialize + Sync),
) -> Result<(), Bilingual> {
    let state = serde_json::value::to_raw_value(state).map_err(|error| {
        Bilingual::new(
            format!("could not keep what the buttons need: {error}"),
            format!("impossible de garder ce dont les boutons ont besoin : {error}"),
        )
    })?;
    if state.get().len() > MAX_STATE_BYTES {
        return Err(Bilingual::new(
            "this run holds too much data to wait for a click",
            "cette exécution garde trop de données pour attendre un clic",
        ));
    }
    sqlx::query!(
        "INSERT INTO pending_interactions (id, environment_id, user_id, kind, state)
         VALUES ($1, $2, $3, $4, $5)",
        id,
        environment_id,
        user_id.get().cast_signed(),
        kind.name(),
        Json(state) as _,
    )
    .execute(db)
    .await
    .map(drop)
    .map_err(|error| {
        tracing::error!(environment = %environment_id, %error, "failed to store a pending interaction");
        Bilingual::new(
            "could not keep what the buttons need",
            "impossible de garder ce dont les boutons ont besoin",
        )
    })
}

/// Take a confirmation: of two clicks, even at the same time, only one gets it.
pub(crate) async fn take_confirmation<T>(
    db: &PgPool,
    environment_id: Uuid,
    id: Uuid,
    user_id: Id<UserMarker>,
) -> Result<Option<T>, sqlx::Error>
where
    T: DeserializeOwned + Send + Unpin + 'static,
{
    sqlx::query_scalar!(
        r#"DELETE FROM pending_interactions
           WHERE id = $1 AND environment_id = $2 AND user_id = $3
             AND kind = 'confirmation' AND expires_at > now()
           RETURNING state AS "state: Json<T>""#,
        id,
        environment_id,
        user_id.get().cast_signed(),
    )
    .fetch_optional(db)
    .await
    .map(|state| state.map(|Json(state)| state))
}

/// Read the pages of a list.
pub(crate) async fn pages<T>(
    db: &PgPool,
    environment_id: Uuid,
    id: Uuid,
    user_id: Id<UserMarker>,
) -> Result<Option<T>, sqlx::Error>
where
    T: DeserializeOwned + Send + Unpin + 'static,
{
    sqlx::query_scalar!(
        r#"SELECT state AS "state: Json<T>" FROM pending_interactions
           WHERE id = $1 AND environment_id = $2 AND user_id = $3
             AND kind = 'pages' AND expires_at > now()"#,
        id,
        environment_id,
        user_id.get().cast_signed(),
    )
    .fetch_optional(db)
    .await
    .map(|state| state.map(|Json(state)| state))
}

/// Whether `id` still waits, for somebody.
pub(crate) async fn is_waiting(
    db: &PgPool,
    environment_id: Uuid,
    id: Uuid,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar!(
        r#"SELECT EXISTS (
             SELECT 1 FROM pending_interactions
             WHERE id = $1 AND environment_id = $2 AND expires_at > now()
           ) AS "waiting!""#,
        id,
        environment_id,
    )
    .fetch_one(db)
    .await
}

/// Forget `id`, whose buttons never reached Discord.
pub(crate) async fn forget(db: &PgPool, id: Uuid) -> Result<(), sqlx::Error> {
    sqlx::query!("DELETE FROM pending_interactions WHERE id = $1", id)
        .execute(db)
        .await
        .map(drop)
}

/// Drop what no click can use anymore.
///
/// # Errors
///
/// Returns the database's error.
pub async fn delete_expired(db: &PgPool) -> Result<(), sqlx::Error> {
    sqlx::query!("DELETE FROM pending_interactions WHERE expires_at <= now()")
        .execute(db)
        .await
        .map(drop)
}
