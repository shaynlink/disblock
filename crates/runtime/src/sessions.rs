//! Durable Discord gateway resume state.
//!
//! A shard's sequence moves with every gateway event. It is kept in memory and
//! written at most every [`FLUSH_INTERVAL`], when the session starts or
//! resumes, and when the shard stops: a restart resumes from a sequence at
//! most that old, and Discord replays the events since.

use std::collections::HashMap;
use std::time::Duration;

use sqlx::PgPool;
use twilight_gateway::Session;
use uuid::Uuid;

/// The longest a stored sequence lags behind the shard's.
pub const FLUSH_INTERVAL: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoredSession {
    pub session_id: String,
    pub sequence: u64,
    pub resume_url: String,
}

/// What a shard needs to resume: its session and where to reconnect.
#[must_use]
pub fn snapshot(session: Option<&Session>, resume_url: Option<&str>) -> Option<StoredSession> {
    session
        .zip(resume_url)
        .map(|(session, resume_url)| StoredSession {
            session_id: session.id().to_owned(),
            sequence: session.sequence(),
            resume_url: resume_url.to_owned(),
        })
}

pub async fn load(
    db: &PgPool,
    environment_id: Uuid,
) -> Result<HashMap<u32, StoredSession>, sqlx::Error> {
    let rows = sqlx::query!(
        "SELECT shard_id, session_id, sequence, resume_url FROM gateway_sessions
         WHERE environment_id = $1",
        environment_id,
    )
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|row| {
            Some((
                u32::try_from(row.shard_id).ok()?,
                StoredSession {
                    session_id: row.session_id,
                    sequence: u64::try_from(row.sequence).ok()?,
                    resume_url: row.resume_url,
                },
            ))
        })
        .collect())
}

pub async fn save(
    db: &PgPool,
    environment_id: Uuid,
    shard_id: u32,
    session: &StoredSession,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO gateway_sessions (environment_id, shard_id, session_id, sequence, resume_url)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (environment_id, shard_id) DO UPDATE SET
           session_id = EXCLUDED.session_id, sequence = EXCLUDED.sequence,
           resume_url = EXCLUDED.resume_url, updated_at = now()",
        environment_id,
        i32::try_from(shard_id).map_err(|error| sqlx::Error::Encode(Box::new(error)))?,
        session.session_id,
        i64::try_from(session.sequence).map_err(|error| sqlx::Error::Encode(Box::new(error)))?,
        session.resume_url,
    )
    .execute(db)
    .await
    .map(drop)
}

pub async fn clear(db: &PgPool, environment_id: Uuid, shard_id: u32) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "DELETE FROM gateway_sessions WHERE environment_id = $1 AND shard_id = $2",
        environment_id,
        i32::try_from(shard_id).map_err(|error| sqlx::Error::Encode(Box::new(error)))?,
    )
    .execute(db)
    .await
    .map(drop)
}

/// One shard's resume state, written only when it changed since the last
/// write.
pub struct ShardSession {
    environment_id: Uuid,
    shard_id: u32,
    stored: Option<StoredSession>,
}

impl ShardSession {
    #[must_use]
    pub fn new(environment_id: Uuid, shard_id: u32, stored: Option<StoredSession>) -> Self {
        Self {
            environment_id,
            shard_id,
            stored,
        }
    }

    /// Write the shard's current session if it moved since the last write.
    pub async fn flush(
        &mut self,
        db: &PgPool,
        current: Option<StoredSession>,
    ) -> Result<(), sqlx::Error> {
        if current == self.stored {
            return Ok(());
        }
        match &current {
            Some(current) => save(db, self.environment_id, self.shard_id, current).await?,
            None => clear(db, self.environment_id, self.shard_id).await?,
        }
        self.stored = current;
        Ok(())
    }

    /// Forget the session Discord invalidated, so a restart identifies anew.
    pub async fn invalidate(&mut self, db: &PgPool) -> Result<(), sqlx::Error> {
        clear(db, self.environment_id, self.shard_id).await?;
        self.stored = None;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn environment(db: &PgPool) -> Uuid {
        let owner = Uuid::new_v4();
        let bot = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, 'owner')",
            owner,
            owner.to_string(),
        )
        .execute(db)
        .await
        .expect("user");
        sqlx::query!(
            "INSERT INTO bots (id, owner_id, application_id, name)
             VALUES ($1, $2, $3, 'bot')",
            bot,
            owner,
            bot.to_string(),
        )
        .execute(db)
        .await
        .expect("bot");
        sqlx::query!(
            "INSERT INTO bot_environments (id, bot_id, slug, application_id, token_nonce, token_ciphertext)
             VALUES ($1, $1, 'production', $2, '\\x00', '\\x00')",
            bot,
            bot.to_string(),
        )
        .execute(db)
        .await
        .expect("environment");
        bot
    }

    async fn stored_sequence(db: &PgPool, environment: Uuid) -> Option<u64> {
        load(db, environment)
            .await
            .expect("load")
            .get(&0)
            .map(|session| session.sequence)
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn writes_a_resume_session_only_when_it_moved(db: PgPool) {
        let environment = environment(&db).await;
        let url = "wss://gateway.discord.gg";
        let mut shard = ShardSession::new(environment, 0, None);

        shard
            .flush(
                &db,
                snapshot(Some(&Session::new(42, "session-id".to_owned())), Some(url)),
            )
            .await
            .expect("flush");
        let saved = load(&db, environment).await.expect("load");
        let saved = saved.get(&0).expect("shard session");
        assert_eq!(saved.session_id, "session-id");
        assert_eq!(saved.sequence, 42);
        assert_eq!(saved.resume_url, url);

        // Writes nothing when the sequence did not move: a row changed behind
        // its back stays as it is.
        sqlx::query!(
            "UPDATE gateway_sessions SET sequence = 7 WHERE environment_id = $1",
            environment,
        )
        .execute(&db)
        .await
        .expect("tamper");
        shard
            .flush(
                &db,
                snapshot(Some(&Session::new(42, "session-id".to_owned())), Some(url)),
            )
            .await
            .expect("unchanged flush");
        assert_eq!(stored_sequence(&db, environment).await, Some(7));
        shard
            .flush(
                &db,
                snapshot(Some(&Session::new(50, "session-id".to_owned())), Some(url)),
            )
            .await
            .expect("moved flush");
        assert_eq!(stored_sequence(&db, environment).await, Some(50));

        shard.invalidate(&db).await.expect("invalidate");
        assert_eq!(stored_sequence(&db, environment).await, None);
        shard
            .flush(
                &db,
                snapshot(Some(&Session::new(1, "next".to_owned())), Some(url)),
            )
            .await
            .expect("new session");
        assert_eq!(stored_sequence(&db, environment).await, Some(1));
    }
}
