//! Persistent bot variables, separated by their Discord context.

use std::collections::BTreeMap;

use disblock_program::{Execution, SavedVariables, Scope, Value, VariableWrite};
use sqlx::{PgPool, Postgres, Row, Transaction};
use time::OffsetDateTime;
use uuid::Uuid;

use super::quota;

const ROOT: i64 = 0;

/// IDs available while an event is being handled.
#[derive(Debug, Clone, Copy)]
pub struct VariableContext {
    pub guild_id: Option<u64>,
    pub user_id: Option<u64>,
    pub channel_id: Option<u64>,
    pub message_id: Option<u64>,
}

impl VariableContext {
    #[must_use]
    pub const fn member(guild_id: u64, user_id: u64) -> Self {
        Self {
            guild_id: Some(guild_id),
            user_id: Some(user_id),
            channel_id: None,
            message_id: None,
        }
    }

    #[cfg(test)]
    #[must_use]
    pub const fn bot_only() -> Self {
        Self {
            guild_id: None,
            user_id: None,
            channel_id: None,
            message_id: None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct StorageKey {
    guild_id: i64,
    owner_id: i64,
    scope: &'static str,
}

fn snowflake(id: u64) -> Result<i64, sqlx::Error> {
    i64::try_from(id).map_err(|error| sqlx::Error::Encode(Box::new(error)))
}

fn missing_context(scope: Scope) -> sqlx::Error {
    sqlx::Error::Protocol(format!(
        "{scope:?} variable scope is unavailable for this event"
    ))
}

fn key(scope: Scope, context: VariableContext) -> Result<StorageKey, sqlx::Error> {
    match scope {
        Scope::Local => Err(missing_context(scope)),
        Scope::Bot => Ok(StorageKey {
            guild_id: ROOT,
            owner_id: ROOT,
            scope: "bot",
        }),
        Scope::Guild | Scope::Server => Ok(StorageKey {
            guild_id: snowflake(context.guild_id.ok_or_else(|| missing_context(scope))?)?,
            owner_id: ROOT,
            scope: "guild",
        }),
        Scope::Channel => Ok(StorageKey {
            guild_id: snowflake(context.guild_id.ok_or_else(|| missing_context(scope))?)?,
            owner_id: snowflake(context.channel_id.ok_or_else(|| missing_context(scope))?)?,
            scope: "channel",
        }),
        Scope::Member => Ok(StorageKey {
            guild_id: snowflake(context.guild_id.ok_or_else(|| missing_context(scope))?)?,
            owner_id: snowflake(context.user_id.ok_or_else(|| missing_context(scope))?)?,
            scope: "member",
        }),
        Scope::User => Ok(StorageKey {
            guild_id: ROOT,
            owner_id: snowflake(context.user_id.ok_or_else(|| missing_context(scope))?)?,
            scope: "user",
        }),
        Scope::Message => Ok(StorageKey {
            guild_id: snowflake(context.guild_id.ok_or_else(|| missing_context(scope))?)?,
            owner_id: snowflake(context.message_id.ok_or_else(|| missing_context(scope))?)?,
            scope: "message",
        }),
    }
}

fn read_keys(context: VariableContext) -> Result<Vec<StorageKey>, sqlx::Error> {
    let mut keys = vec![key(Scope::Bot, context)?];
    if context.guild_id.is_some() {
        keys.push(key(Scope::Guild, context)?);
        if context.user_id.is_some() {
            keys.push(key(Scope::Member, context)?);
        }
        if context.channel_id.is_some() {
            keys.push(key(Scope::Channel, context)?);
        }
        if context.message_id.is_some() {
            keys.push(key(Scope::Message, context)?);
        }
    }
    if context.user_id.is_some() {
        keys.push(key(Scope::User, context)?);
    }
    Ok(keys)
}

/// Load the legacy member/server contexts, retained for diagnostic callers.
#[allow(dead_code)]
pub async fn load(
    db: &PgPool,
    bot_id: Uuid,
    guild_id: u64,
    user_id: u64,
) -> Result<SavedVariables, sqlx::Error> {
    load_with_context(db, bot_id, VariableContext::member(guild_id, user_id)).await
}

pub async fn load_with_context(
    db: &PgPool,
    bot_id: Uuid,
    context: VariableContext,
) -> Result<SavedVariables, sqlx::Error> {
    let keys = read_keys(context)?;
    let rows = query_saved(db, bot_id, &keys).await?;
    saved_from_rows(rows)
}

pub async fn save(
    db: &PgPool,
    bot_id: Uuid,
    guild_id: Option<u64>,
    user_id: Option<u64>,
    writes: &[VariableWrite],
) -> Result<(), sqlx::Error> {
    save_with_context(
        db,
        bot_id,
        VariableContext {
            guild_id,
            user_id,
            channel_id: None,
            message_id: None,
        },
        writes,
    )
    .await
}

pub async fn save_with_context(
    db: &PgPool,
    bot_id: Uuid,
    context: VariableContext,
    writes: &[VariableWrite],
) -> Result<(), sqlx::Error> {
    let mut transaction = db.begin().await?;
    lock(&mut transaction, bot_id).await?;
    save_tx(&mut transaction, bot_id, context, writes).await?;
    transaction.commit().await
}

/// Read, plan, reserve all matching executions, and persist their writes in one transaction.
/// The bot-wide advisory lock keeps global, guild, channel, member, user and message values atomic.
pub async fn plan_and_save(
    db: &PgPool,
    bot_id: Uuid,
    context: VariableContext,
    plan: impl FnOnce(&SavedVariables) -> Vec<Execution>,
) -> Result<Option<Vec<Execution>>, sqlx::Error> {
    let mut transaction = db.begin().await?;
    lock(&mut transaction, bot_id).await?;
    let keys = read_keys(context)?;
    let saved = saved_from_rows(query_saved_tx(&mut transaction, bot_id, &keys).await?)?;
    let mut executions = plan(&saved);
    let count =
        i32::try_from(executions.len()).map_err(|error| sqlx::Error::Encode(Box::new(error)))?;
    if !quota::reserve(&mut transaction, bot_id, count).await? {
        return Ok(None);
    }
    let writes: Vec<VariableWrite> = executions
        .iter()
        .flat_map(|execution| execution.writes.iter().cloned())
        .collect();
    save_tx(&mut transaction, bot_id, context, &writes).await?;
    for execution in &mut executions {
        execution.writes.clear();
    }
    transaction.commit().await?;
    Ok(Some(executions))
}

async fn lock(
    transaction: &mut Transaction<'_, Postgres>,
    bot_id: Uuid,
) -> Result<(), sqlx::Error> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(bot_id.to_string())
        .execute(&mut **transaction)
        .await?;
    Ok(())
}

fn key_arrays(keys: &[StorageKey]) -> (Vec<i64>, Vec<i64>, Vec<&str>) {
    (
        keys.iter().map(|key| key.guild_id).collect(),
        keys.iter().map(|key| key.owner_id).collect(),
        keys.iter().map(|key| key.scope).collect(),
    )
}

const LOAD_SQL: &str = "SELECT value.scope, value.name, value.value
    FROM bot_variables AS value
    JOIN UNNEST($2::int8[], $3::int8[], $4::text[]) AS requested (guild_id, user_id, scope)
      ON value.guild_id = requested.guild_id AND value.user_id = requested.user_id AND value.scope = requested.scope
    WHERE value.bot_id = $1
      AND (value.expires_at IS NULL OR value.expires_at > now())";

async fn query_saved(
    db: &PgPool,
    bot_id: Uuid,
    keys: &[StorageKey],
) -> Result<Vec<sqlx::postgres::PgRow>, sqlx::Error> {
    let (guilds, owners, scopes) = key_arrays(keys);
    sqlx::query(LOAD_SQL)
        .bind(bot_id)
        .bind(guilds)
        .bind(owners)
        .bind(scopes)
        .fetch_all(db)
        .await
}

async fn query_saved_tx(
    transaction: &mut Transaction<'_, Postgres>,
    bot_id: Uuid,
    keys: &[StorageKey],
) -> Result<Vec<sqlx::postgres::PgRow>, sqlx::Error> {
    let (guilds, owners, scopes) = key_arrays(keys);
    sqlx::query(LOAD_SQL)
        .bind(bot_id)
        .bind(guilds)
        .bind(owners)
        .bind(scopes)
        .fetch_all(&mut **transaction)
        .await
}

fn saved_from_rows(rows: Vec<sqlx::postgres::PgRow>) -> Result<SavedVariables, sqlx::Error> {
    let mut saved = SavedVariables::default();
    for row in rows {
        let scope: String = row.try_get("scope")?;
        let name: String = row.try_get("name")?;
        let value: serde_json::Value = row.try_get("value")?;
        let Ok(value) = serde_json::from_value::<Value>(value) else {
            continue;
        };
        match scope.as_str() {
            "bot" => {
                saved.bot.insert(name, value);
            }
            "guild" => {
                saved.guild.insert(name.clone(), value.clone());
                saved.server.insert(name, value);
            }
            "channel" => {
                saved.channel.insert(name, value);
            }
            "member" => {
                saved.member.insert(name, value);
            }
            "user" => {
                saved.user.insert(name, value);
            }
            "message" => {
                saved.message.insert(name, value);
            }
            _ => {}
        }
    }
    Ok(saved)
}

async fn save_tx(
    transaction: &mut Transaction<'_, Postgres>,
    bot_id: Uuid,
    context: VariableContext,
    writes: &[VariableWrite],
) -> Result<(), sqlx::Error> {
    let mut unique = BTreeMap::new();
    for write in writes {
        if write.scope != Scope::Local {
            unique.insert(
                (key(write.scope, context)?, write.name.clone()),
                write.clone(),
            );
        }
    }
    let mut write_guilds = Vec::new();
    let mut write_owners = Vec::new();
    let mut write_scopes = Vec::new();
    let mut write_names = Vec::new();
    let mut values = Vec::new();
    let mut expirations = Vec::new();
    let mut delete_guilds = Vec::new();
    let mut delete_owners = Vec::new();
    let mut delete_scopes = Vec::new();
    let mut delete_names = Vec::new();
    for ((key, name), write) in unique {
        if let Some(value) = write.value {
            write_guilds.push(key.guild_id);
            write_owners.push(key.owner_id);
            write_scopes.push(key.scope);
            write_names.push(name);
            values.push(
                serde_json::to_value(value)
                    .map_err(|error| sqlx::Error::Encode(Box::new(error)))?,
            );
            expirations.push(
                write
                    .expires_at
                    .map(OffsetDateTime::from_unix_timestamp)
                    .transpose()
                    .map_err(|error| sqlx::Error::Encode(Box::new(error)))?,
            );
        } else {
            delete_guilds.push(key.guild_id);
            delete_owners.push(key.owner_id);
            delete_scopes.push(key.scope);
            delete_names.push(name);
        }
    }
    if !delete_names.is_empty() {
        sqlx::query("DELETE FROM bot_variables AS value USING UNNEST($2::int8[], $3::int8[], $4::text[], $5::text[]) AS deleted (guild_id, user_id, scope, name) WHERE value.bot_id = $1 AND value.guild_id = deleted.guild_id AND value.user_id = deleted.user_id AND value.scope = deleted.scope AND value.name = deleted.name")
            .bind(bot_id).bind(delete_guilds).bind(delete_owners).bind(delete_scopes).bind(delete_names).execute(&mut **transaction).await?;
    }
    if write_names.is_empty() {
        return Ok(());
    }
    sqlx::query("INSERT INTO bot_variables (bot_id, guild_id, user_id, scope, name, value, expires_at) SELECT $1, w.guild_id, w.user_id, w.scope, w.name, w.value, w.expires_at FROM UNNEST($2::int8[], $3::int8[], $4::text[], $5::text[], $6::jsonb[], $7::timestamptz[]) AS w (guild_id, user_id, scope, name, value, expires_at) ON CONFLICT (bot_id, guild_id, user_id, scope, name) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at, updated_at = now()")
        .bind(bot_id).bind(write_guilds).bind(write_owners).bind(write_scopes).bind(write_names).bind(values).bind(expirations).execute(&mut **transaction).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    async fn bot(db: &PgPool) -> Uuid {
        let owner = Uuid::new_v4();
        let bot = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, '1', 'owner')",
            owner
        )
        .execute(db)
        .await
        .expect("user");
        sqlx::query!(
            "INSERT INTO bots (id, owner_id, application_id, name) VALUES ($1, $2, '2', 'bot')",
            bot,
            owner
        )
        .execute(db)
        .await
        .expect("bot");
        bot
    }
    fn write(scope: Scope, name: &str, value: Value) -> VariableWrite {
        VariableWrite {
            scope,
            name: name.to_owned(),
            value: Some(value),
            expires_at: None,
        }
    }
    #[sqlx::test(migrations = "../../migrations")]
    async fn saves_and_loads_each_persistent_scope(db: PgPool) {
        let bot = bot(&db).await;
        let context = VariableContext {
            guild_id: Some(10),
            user_id: Some(20),
            channel_id: Some(30),
            message_id: Some(40),
        };
        save_with_context(
            &db,
            bot,
            context,
            &[
                write(Scope::Bot, "maintenance", Value::Bool(true)),
                write(Scope::Guild, "joins", Value::Number(1)),
                write(Scope::Channel, "topic", Value::Text("support".to_owned())),
                write(Scope::Member, "xp", Value::Number(12)),
                write(Scope::User, "color", Value::Text("blue".to_owned())),
                write(Scope::Message, "stars", Value::Number(2)),
            ],
        )
        .await
        .expect("save");
        let saved = load_with_context(&db, bot, context).await.expect("load");
        assert_eq!(saved.bot.get("maintenance"), Some(&Value::Bool(true)));
        assert_eq!(saved.guild.get("joins"), Some(&Value::Number(1)));
        assert_eq!(
            saved.channel.get("topic"),
            Some(&Value::Text("support".to_owned()))
        );
        assert_eq!(saved.member.get("xp"), Some(&Value::Number(12)));
        assert_eq!(
            saved.user.get("color"),
            Some(&Value::Text("blue".to_owned()))
        );
        assert_eq!(saved.message.get("stars"), Some(&Value::Number(2)));
        assert_eq!(saved.server.get("joins"), Some(&Value::Number(1)));
    }
    #[sqlx::test(migrations = "../../migrations")]
    async fn deletes_a_saved_value_without_conflating_it_with_null(db: PgPool) {
        let bot = bot(&db).await;
        save(
            &db,
            bot,
            Some(10),
            Some(20),
            &[
                write(Scope::Member, "remove", Value::Number(1)),
                write(Scope::Member, "keep_null", Value::Null(())),
            ],
        )
        .await
        .expect("seed");
        save(
            &db,
            bot,
            Some(10),
            Some(20),
            &[VariableWrite {
                scope: Scope::Member,
                name: "remove".to_owned(),
                value: None,
                expires_at: None,
            }],
        )
        .await
        .expect("delete");
        let saved = load(&db, bot, 10, 20).await.expect("load");
        assert!(!saved.member.contains_key("remove"));
        assert_eq!(saved.member.get("keep_null"), Some(&Value::Null(())));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn saves_and_loads_bot_scope_without_guild_or_user(db: PgPool) {
        let bot = bot(&db).await;
        save_with_context(
            &db,
            bot,
            VariableContext::bot_only(),
            &[write(Scope::Bot, "webhook_count", Value::Number(7))],
        )
        .await
        .expect("save");
        let saved = load_with_context(&db, bot, VariableContext::bot_only())
            .await
            .expect("load");
        assert_eq!(saved.bot.get("webhook_count"), Some(&Value::Number(7)));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn hides_expired_values_when_loading(db: PgPool) {
        let bot = bot(&db).await;
        let mut expired = write(Scope::Member, "code", Value::Text("old".to_owned()));
        expired.expires_at = Some(OffsetDateTime::now_utc().unix_timestamp() - 1);
        let mut live = write(Scope::Member, "session", Value::Text("active".to_owned()));
        live.expires_at = Some(OffsetDateTime::now_utc().unix_timestamp() + 60);
        save(&db, bot, Some(10), Some(20), &[expired, live])
            .await
            .expect("save");

        let saved = load(&db, bot, 10, 20).await.expect("load");
        assert!(!saved.member.contains_key("code"));
        assert_eq!(
            saved.member.get("session"),
            Some(&Value::Text("active".to_owned()))
        );
    }
}
