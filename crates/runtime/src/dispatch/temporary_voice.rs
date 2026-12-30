//! Voice channels created for a member and deleted once nobody is in them.
//!
//! None may outlive its use, even if the process stops at the worst time: a channel is
//! recorded before Discord is asked for it, and [`due`] gives back every minute those that
//! are left over.

use std::collections::BTreeSet;

use disblock_program::Bilingual;
use sqlx::PgPool;
use time::{Duration, OffsetDateTime};
use twilight_http::api_error::ApiError;
use twilight_http::error::ErrorType;
use twilight_model::channel::{Channel, ChannelType};
use twilight_model::id::Id;
use twilight_model::id::marker::{ChannelMarker, GuildMarker, UserMarker};
use uuid::Uuid;

use super::describe;
use crate::BotContext;

/// Temporary channels a bot may have at the same time in a server.
const MAX_PER_GUILD: i64 = 50;
/// How far the clocks of Discord and Disblock may be from each other.
const CLOCK_SKEW: Duration = Duration::seconds(5);
/// How long after asking for it a channel may have been created.
const CREATION_WINDOW: Duration = Duration::minutes(1);
const DISCORD_EPOCH_MS: i128 = 1_420_070_400_000;
const UNKNOWN_CHANNEL: u64 = 10_003;

/// A recorded channel to check.
#[derive(Debug)]
pub(crate) struct TemporaryChannel {
    id: Uuid,
    pub(crate) guild_id: u64,
    channel: Recorded,
    created_at: OffsetDateTime,
}

#[derive(Debug)]
enum Recorded {
    Created(Id<ChannelMarker>),
    /// Discord was asked for a channel of this name, and its answer was lost.
    Pending(String),
}

impl TemporaryChannel {
    /// Whether to look into it, given the channels of its server where somebody is.
    pub(crate) fn is_unused(&self, occupied: &BTreeSet<u64>) -> bool {
        match &self.channel {
            Recorded::Created(channel) => !occupied.contains(&channel.get()),
            Recorded::Pending(_) => true,
        }
    }
}

/// Create a voice channel and move a member in it. It is deleted at once if they cannot be
/// moved, for instance because they left voice in the meantime.
pub(super) async fn open(
    bot: &BotContext,
    guild_id: Id<GuildMarker>,
    member_id: Id<UserMarker>,
    name: &str,
    category_id: Option<Id<ChannelMarker>>,
    user_limit: Option<u16>,
) -> Result<Id<ChannelMarker>, Bilingual> {
    let unrecorded = |error: sqlx::Error| {
        Bilingual::new(
            format!("could not record the voice channel: {error}"),
            format!("impossible d'enregistrer le salon vocal : {error}"),
        )
    };
    let id = Uuid::new_v4();
    let reserved = reserve(bot, id, guild_id, name).await.map_err(unrecorded)?;
    if !reserved {
        return Err(Bilingual::new(
            format!("this server already has {MAX_PER_GUILD} temporary voice channels"),
            format!("ce serveur a déjà {MAX_PER_GUILD} salons vocaux temporaires"),
        ));
    }

    let mut request = bot
        .http
        .create_guild_channel(guild_id, name)
        .kind(ChannelType::GuildVoice);
    if let Some(category_id) = category_id {
        request = request.parent_id(category_id);
    }
    if let Some(limit) = user_limit {
        request = request.user_limit(limit);
    }
    let response = match request.await {
        Ok(response) => response,
        Err(error) => {
            // Any other failure may hide a created channel: its record stays, to look for it.
            if is_refusal(&error) {
                forget(&bot.db, id).await;
            }
            return Err(describe(
                &error,
                ("create the voice channel", "créer le salon vocal"),
            ));
        }
    };
    let channel_id = response
        .model()
        .await
        .map_err(|error| {
            Bilingual::new(
                format!("could not read the created voice channel: {error}"),
                format!("impossible de lire le salon vocal créé : {error}"),
            )
        })?
        .id;

    if let Err(error) = record(bot, id, guild_id, channel_id).await {
        let _ = bot.http.delete_channel(channel_id).await;
        return Err(unrecorded(error));
    }
    if let Err(error) = bot
        .http
        .update_guild_member(guild_id, member_id)
        .channel_id(Some(channel_id))
        .await
    {
        delete(bot, id, channel_id).await;
        return Err(describe(
            &error,
            (
                "move the member to their voice channel",
                "déplacer le membre dans son salon vocal",
            ),
        ));
    }
    Ok(channel_id)
}

/// Delete a channel that its last member just left, if it is a temporary one.
pub(crate) async fn emptied(bot: &BotContext, channel_id: Id<ChannelMarker>) {
    let id = sqlx::query_scalar!(
        "SELECT id FROM temporary_channels WHERE environment_id = $1 AND channel_id = $2",
        bot.environment_id,
        channel_id.get().cast_signed(),
    )
    .fetch_optional(&bot.db)
    .await;
    match id {
        Ok(Some(id)) => delete(bot, id, channel_id).await,
        Ok(None) => {}
        Err(error) => {
            tracing::warn!(bot = %bot.id, %error, "could not look up a temporary voice channel");
        }
    }
}

/// The channels to check now: created more than a minute ago, or not deleted when tried.
pub(crate) async fn due(
    db: &PgPool,
    environment_id: Uuid,
) -> Result<Vec<TemporaryChannel>, sqlx::Error> {
    let rows = sqlx::query!(
        "SELECT id, guild_id, channel_id, name, created_at FROM temporary_channels
         WHERE environment_id = $1 AND check_after <= now()
         ORDER BY created_at",
        environment_id,
    )
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|row| {
            let channel = match row.channel_id {
                Some(id) => Recorded::Created(Id::new_checked(id.cast_unsigned())?),
                None => Recorded::Pending(row.name?),
            };
            Some(TemporaryChannel {
                id: row.id,
                guild_id: row.guild_id.cast_unsigned(),
                channel,
                created_at: row.created_at,
            })
        })
        .collect())
}

/// Delete the unused channels that [`due`] gave. `occupied` tells the channels of their
/// server where somebody is.
pub(crate) async fn sweep(bot: &BotContext, unused: Vec<(TemporaryChannel, BTreeSet<u64>)>) {
    for (channel, occupied) in unused {
        let id = channel.id;
        match &channel.channel {
            Recorded::Created(channel_id) => delete(bot, id, *channel_id).await,
            Recorded::Pending(name) => {
                if let Err(error) = settle(bot, &channel, name, &occupied).await {
                    tracing::warn!(bot = %bot.id, error, "could not look for a temporary voice channel");
                    postpone(&bot.db, id).await;
                }
            }
        }
    }
}

/// Forget the channels of a server that the bot left: it cannot delete them anymore.
pub(crate) async fn left_guild(bot: &BotContext, guild_id: Id<GuildMarker>) {
    let forgotten = sqlx::query!(
        "DELETE FROM temporary_channels WHERE environment_id = $1 AND guild_id = $2",
        bot.environment_id,
        guild_id.get().cast_signed(),
    )
    .execute(&bot.db)
    .await;
    if let Err(error) = forgotten {
        tracing::warn!(bot = %bot.id, %error, "could not forget the temporary voice channels of a server");
    }
}

/// Look for the channel whose creation was not confirmed, and delete it unless it is used.
async fn settle(
    bot: &BotContext,
    pending: &TemporaryChannel,
    name: &str,
    occupied: &BTreeSet<u64>,
) -> Result<(), String> {
    let guild_id = Id::new_checked(pending.guild_id).ok_or("invalid server ID")?;
    let channels = bot
        .http
        .guild_channels(guild_id)
        .await
        .map_err(|error| describe(&error, ("list the channels", "lister les salons")).en)?
        .models()
        .await
        .map_err(|error| format!("could not read the channels: {error}"))?;
    let known = sqlx::query_scalar!(
        r#"SELECT channel_id AS "channel_id!" FROM temporary_channels
           WHERE environment_id = $1 AND guild_id = $2 AND channel_id IS NOT NULL"#,
        bot.environment_id,
        pending.guild_id.cast_signed(),
    )
    .fetch_all(&bot.db)
    .await
    .map_err(|error| error.to_string())?;
    let created = channels
        .iter()
        .filter(|channel| !known.contains(&channel.id.get().cast_signed()))
        .find(|channel| answers(channel, name, pending.created_at));
    let Some(channel) = created else {
        forget(&bot.db, pending.id).await;
        return Ok(());
    };
    record(bot, pending.id, guild_id, channel.id)
        .await
        .map_err(|error| error.to_string())?;
    if !occupied.contains(&channel.id.get()) {
        delete(bot, pending.id, channel.id).await;
    }
    Ok(())
}

/// Whether a channel is the one asked for under this name at this time.
fn answers(channel: &Channel, name: &str, asked_at: OffsetDateTime) -> bool {
    let created_ms = i128::from(channel.id.get() >> 22) + DISCORD_EPOCH_MS;
    let earliest = (asked_at - CLOCK_SKEW).unix_timestamp_nanos() / 1_000_000;
    let latest = (asked_at + CREATION_WINDOW).unix_timestamp_nanos() / 1_000_000;
    channel.kind == ChannelType::GuildVoice
        && channel.name.as_deref().map(str::trim) == Some(name.trim())
        && (earliest..=latest).contains(&created_ms)
}

/// Record that a channel is about to be created, unless the server has too many.
async fn reserve(
    bot: &BotContext,
    id: Uuid,
    guild_id: Id<GuildMarker>,
    name: &str,
) -> Result<bool, sqlx::Error> {
    let guild = guild_id.get().cast_signed();
    let mut transaction = bot.db.begin().await?;
    sqlx::query!(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
        format!("temporary_channels:{}:{guild}", bot.environment_id),
    )
    .execute(&mut *transaction)
    .await?;
    let reserved = sqlx::query!(
        "INSERT INTO temporary_channels (id, environment_id, guild_id, name)
         SELECT $1, $2, $3, $4
         WHERE (SELECT count(*) FROM temporary_channels
                WHERE environment_id = $2 AND guild_id = $3) < $5",
        id,
        bot.environment_id,
        guild,
        name,
        MAX_PER_GUILD,
    )
    .execute(&mut *transaction)
    .await?
    .rows_affected()
        == 1;
    transaction.commit().await?;
    Ok(reserved)
}

/// Record which channel Discord created. A creation that waited long enough for its record
/// to be given up is recorded again.
async fn record(
    bot: &BotContext,
    id: Uuid,
    guild_id: Id<GuildMarker>,
    channel_id: Id<ChannelMarker>,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO temporary_channels (id, environment_id, guild_id, channel_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE
         SET channel_id = EXCLUDED.channel_id, name = NULL, check_after = EXCLUDED.check_after",
        id,
        bot.environment_id,
        guild_id.get().cast_signed(),
        channel_id.get().cast_signed(),
    )
    .execute(&bot.db)
    .await
    .map(drop)
}

/// Delete a channel and its record. If Discord refuses, the record stays to try again.
async fn delete(bot: &BotContext, id: Uuid, channel_id: Id<ChannelMarker>) {
    match bot.http.delete_channel(channel_id).await {
        Ok(_) => forget(&bot.db, id).await,
        Err(error) if is_unknown_channel(&error) => forget(&bot.db, id).await,
        Err(error) => {
            tracing::warn!(
                bot = %bot.id,
                error = describe(&error, ("delete the voice channel", "supprimer le salon vocal")).en,
                "a temporary voice channel stays for now"
            );
            postpone(&bot.db, id).await;
        }
    }
}

async fn forget(db: &PgPool, id: Uuid) {
    if let Err(error) = sqlx::query!("DELETE FROM temporary_channels WHERE id = $1", id)
        .execute(db)
        .await
    {
        // The next check finds that the channel does not exist anymore.
        tracing::warn!(%error, "could not forget a temporary voice channel");
    }
}

/// Leave time for a missing permission to be given back.
async fn postpone(db: &PgPool, id: Uuid) {
    if let Err(error) = sqlx::query!(
        "UPDATE temporary_channels SET check_after = now() + interval '1 hour' WHERE id = $1",
        id
    )
    .execute(db)
    .await
    {
        tracing::warn!(%error, "could not postpone the check of a temporary voice channel");
    }
}

/// Whether Discord answered that it did not do what it was asked.
fn is_refusal(error: &twilight_http::Error) -> bool {
    matches!(error.kind(), ErrorType::Response { status, .. } if (400..500).contains(&status.get()))
}

fn is_unknown_channel(error: &twilight_http::Error) -> bool {
    matches!(
        error.kind(),
        ErrorType::Response { error: ApiError::General(api), .. } if api.code == UNKNOWN_CHANNEL
    )
}
