//! Durable Discord gateway resume state.
//!
//! A shard's sequence moves with every gateway event. It is kept in memory and
//! written at most every [`FLUSH_INTERVAL`], when the session starts or
//! resumes, and when the shard stops: a restart resumes from a sequence at
//! most that old, and Discord replays the events since. The members in voice are
//! written with it, as they were at that sequence.

use std::collections::HashMap;
use std::time::Duration;

use sqlx::PgPool;
use sqlx::types::Json;
use twilight_gateway::Session;
use twilight_model::gateway::event::Event;
use uuid::Uuid;

use crate::voice::{Members, VoiceChange, VoiceMembers};

/// The longest a stored sequence lags behind the shard's.
pub const FLUSH_INTERVAL: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoredSession {
    pub session_id: String,
    pub sequence: u64,
    pub resume_url: String,
}

/// What the database holds of a shard.
#[derive(Debug, PartialEq, Eq)]
pub struct StoredShard {
    pub session: StoredSession,
    /// Absent when the session followed no voice event.
    pub voice: Option<Members>,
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
) -> Result<HashMap<u32, StoredShard>, sqlx::Error> {
    let rows = sqlx::query!(
        r#"SELECT shard_id, session_id, sequence, resume_url,
                  voice_members AS "voice_members: Json<Members>"
           FROM gateway_sessions
           WHERE environment_id = $1"#,
        environment_id,
    )
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|row| {
            Some((
                u32::try_from(row.shard_id).ok()?,
                StoredShard {
                    session: StoredSession {
                        session_id: row.session_id,
                        sequence: u64::try_from(row.sequence).ok()?,
                        resume_url: row.resume_url,
                    },
                    voice: row.voice_members.map(|Json(members)| members),
                },
            ))
        })
        .collect())
}

/// Write a shard's session and, when they changed, the members in voice. Those of another
/// session are dropped.
pub async fn save(
    db: &PgPool,
    environment_id: Uuid,
    shard_id: u32,
    session: &StoredSession,
    voice: Option<&Members>,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO gateway_sessions
           (environment_id, shard_id, session_id, sequence, resume_url, voice_members)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (environment_id, shard_id) DO UPDATE SET
           voice_members = CASE WHEN gateway_sessions.session_id = EXCLUDED.session_id
             THEN COALESCE(EXCLUDED.voice_members, gateway_sessions.voice_members)
             ELSE EXCLUDED.voice_members END,
           session_id = EXCLUDED.session_id, sequence = EXCLUDED.sequence,
           resume_url = EXCLUDED.resume_url, updated_at = now()",
        environment_id,
        i32::try_from(shard_id).map_err(|error| sqlx::Error::Encode(Box::new(error)))?,
        session.session_id,
        i64::try_from(session.sequence).map_err(|error| sqlx::Error::Encode(Box::new(error)))?,
        session.resume_url,
        voice.map(Json) as _,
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

/// Drop the sessions that did not move for a day: Discord forgot them long before.
///
/// # Errors
///
/// Returns the database's error.
pub async fn delete_old(db: &PgPool) -> Result<(), sqlx::Error> {
    sqlx::query!("DELETE FROM gateway_sessions WHERE updated_at < now() - interval '1 day'")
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
    /// The members in voice, when the program follows voice events.
    voice: Option<VoiceMembers>,
}

impl ShardSession {
    #[must_use]
    pub fn new(
        environment_id: Uuid,
        shard_id: u32,
        stored: Option<StoredShard>,
        follows_voice: bool,
    ) -> Self {
        let (stored, voice) =
            stored.map_or((None, None), |shard| (Some(shard.session), shard.voice));
        Self {
            environment_id,
            shard_id,
            stored,
            voice: follows_voice
                .then(|| voice.map_or_else(VoiceMembers::default, VoiceMembers::stored)),
        }
    }

    #[must_use]
    pub const fn follows_voice(&self) -> bool {
        self.voice.is_some()
    }

    /// The members in voice, when the program follows voice events.
    #[must_use]
    pub const fn voice(&self) -> Option<&VoiceMembers> {
        self.voice.as_ref()
    }

    /// Keep the members in voice up to date with an event, in the order of the shard, and
    /// tell which change of channel it is.
    pub fn follow(&mut self, event: &Event) -> Option<VoiceChange> {
        self.voice.as_mut()?.follow(event)
    }

    /// Write the shard's current session if it moved since the last write. A change of
    /// voice channel moves it.
    pub async fn flush(
        &mut self,
        db: &PgPool,
        current: Option<StoredSession>,
    ) -> Result<(), sqlx::Error> {
        if current == self.stored {
            return Ok(());
        }
        match &current {
            Some(current) => {
                let voice = self.voice.as_ref().and_then(VoiceMembers::unsaved);
                save(db, self.environment_id, self.shard_id, current, voice).await?;
                if let Some(voice) = &mut self.voice {
                    voice.mark_saved();
                }
            }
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
    use crate::voice::tests::{server, voice};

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
            .map(|shard| shard.session.sequence)
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn writes_a_resume_session_only_when_it_moved(db: PgPool) {
        let environment = environment(&db).await;
        let url = "wss://gateway.discord.gg";
        let mut shard = ShardSession::new(environment, 0, None, false);

        shard
            .flush(
                &db,
                snapshot(Some(&Session::new(42, "session-id".to_owned())), Some(url)),
            )
            .await
            .expect("flush");
        let saved = load(&db, environment).await.expect("load");
        let StoredShard {
            session: saved,
            voice,
        } = saved.get(&0).expect("shard session");
        assert_eq!(*voice, None);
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

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_member_already_in_voice_does_not_arrive_after_a_restart(db: PgPool) {
        let environment = environment(&db).await;
        let at = |sequence, session: &str| {
            snapshot(
                Some(&Session::new(sequence, session.to_owned())),
                Some("wss://gateway.discord.gg"),
            )
        };
        let mut shard = ShardSession::new(environment, 0, None, true);
        shard.follow(&server(&[]));
        assert!(shard.follow(&voice(42, Some(10), false)).is_some());
        shard.flush(&db, at(5, "one")).await.expect("flush");
        // Nobody moved since: the members already stored stay.
        shard.flush(&db, at(9, "one")).await.expect("flush");

        let stored = load(&db, environment).await.expect("load").remove(&0);
        assert_eq!(stored.as_ref().map(|shard| shard.session.sequence), Some(9));
        let mut restarted = ShardSession::new(environment, 0, stored, true);
        assert_eq!(restarted.follow(&voice(42, Some(10), true)), None);
        assert!(restarted.follow(&voice(42, None, true)).is_some());

        // Those of an older session say nothing of a new one.
        let mut without_voice = ShardSession::new(environment, 0, None, false);
        without_voice.flush(&db, at(1, "two")).await.expect("flush");
        let stored = load(&db, environment).await.expect("load").remove(&0);
        assert_eq!(stored.expect("shard").voice, None);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn drops_the_sessions_that_stopped_moving(db: PgPool) {
        let environment = environment(&db).await;
        let session = StoredSession {
            session_id: "old".to_owned(),
            sequence: 1,
            resume_url: "wss://gateway.discord.gg".to_owned(),
        };
        save(&db, environment, 0, &session, None)
            .await
            .expect("save");
        delete_old(&db).await.expect("cleanup");
        assert_eq!(stored_sequence(&db, environment).await, Some(1));

        sqlx::query!("UPDATE gateway_sessions SET updated_at = now() - interval '2 days'")
            .execute(&db)
            .await
            .expect("age");
        delete_old(&db).await.expect("cleanup");
        assert_eq!(stored_sequence(&db, environment).await, None);
    }
}
