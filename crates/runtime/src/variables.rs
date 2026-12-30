//! Persistent bot variables, separated by their Discord context, and the warnings of
//! members.

use std::collections::BTreeMap;

use disblock_program::{
    Execution, SavedVariables, Scope, Value, VariableWrite, Warning, WarningWrite,
};
use sqlx::{PgExecutor, PgPool, Postgres, Transaction};
use time::OffsetDateTime;
use uuid::Uuid;

use super::quota::{self, Refusal};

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
    #[cfg(test)]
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

pub async fn save(
    db: &PgPool,
    environment_id: Uuid,
    guild_id: Option<u64>,
    user_id: Option<u64>,
    writes: &[VariableWrite],
) -> Result<(), sqlx::Error> {
    save_with_context(
        db,
        environment_id,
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
    environment_id: Uuid,
    context: VariableContext,
    writes: &[VariableWrite],
) -> Result<(), sqlx::Error> {
    let mut transaction = db.begin().await?;
    lock(&mut transaction, environment_id).await?;
    save_tx(&mut transaction, environment_id, context, writes).await?;
    transaction.commit().await
}

/// Read what the event's context saved, and the warnings of `members`, without waiting
/// for the runs that write it.
pub async fn read(
    db: &PgPool,
    environment_id: Uuid,
    context: VariableContext,
    members: &[u64],
) -> Result<SavedVariables, sqlx::Error> {
    let keys = read_keys(context)?;
    let mut saved = saved_from_rows(query_saved(db, environment_id, &keys).await?);
    saved.warnings = query_warnings(db, environment_id, context.guild_id, members).await?;
    Ok(saved)
}

/// Read, plan, reserve all matching executions, and persist their writes in one transaction.
/// The environment-wide advisory lock keeps global, guild, channel, member, user and message
/// values atomic; the executions are reserved against the bot's quota, which its environments
/// share. The warnings of `members` are read and saved with them, so that two moderators
/// who warn the same member at once are both counted.
pub async fn plan_and_save(
    db: &PgPool,
    bot_id: Uuid,
    environment_id: Uuid,
    context: VariableContext,
    members: &[u64],
    plan: impl FnOnce(&SavedVariables) -> Vec<Execution>,
) -> Result<Result<Vec<Execution>, Refusal>, sqlx::Error> {
    let mut transaction = db.begin().await?;
    lock(&mut transaction, environment_id).await?;
    let keys = read_keys(context)?;
    let mut saved = saved_from_rows(query_saved(&mut *transaction, environment_id, &keys).await?);
    saved.warnings =
        query_warnings(&mut *transaction, environment_id, context.guild_id, members).await?;
    let mut executions = plan(&saved);
    let count =
        i32::try_from(executions.len()).map_err(|error| sqlx::Error::Encode(Box::new(error)))?;
    if let Err(refusal) = quota::reserve(&mut transaction, bot_id, count).await? {
        // Keeps that the limit was reached, and that it was told.
        transaction.commit().await?;
        return Ok(Err(refusal));
    }
    let writes: Vec<VariableWrite> = executions
        .iter()
        .flat_map(|execution| execution.writes.iter().cloned())
        .collect();
    save_tx(&mut transaction, environment_id, context, &writes).await?;
    for execution in &mut executions {
        execution.writes.clear();
        if let Some(guild_id) = context.guild_id {
            let warnings = std::mem::take(&mut execution.warnings);
            save_warnings(&mut transaction, environment_id, guild_id, &warnings).await?;
        }
    }
    transaction.commit().await?;
    Ok(Ok(executions))
}

async fn lock(
    transaction: &mut Transaction<'_, Postgres>,
    environment_id: Uuid,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
        format!("variables:{environment_id}"),
    )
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

/// One stored variable of the keys a flow reads.
struct SavedRow {
    scope: String,
    name: String,
    value: serde_json::Value,
}

async fn query_saved(
    executor: impl PgExecutor<'_>,
    environment_id: Uuid,
    keys: &[StorageKey],
) -> Result<Vec<SavedRow>, sqlx::Error> {
    let (guilds, owners, scopes) = key_arrays(keys);
    sqlx::query_as!(
        SavedRow,
        "SELECT value.scope, value.name, value.value
         FROM bot_variables AS value
         JOIN UNNEST($2::int8[], $3::int8[], $4::text[]) AS requested (guild_id, user_id, scope)
           ON value.guild_id = requested.guild_id AND value.user_id = requested.user_id
          AND value.scope = requested.scope
         WHERE value.environment_id = $1
           AND (value.expires_at IS NULL OR value.expires_at > now())",
        environment_id,
        &guilds,
        &owners,
        &scopes as &[&str],
    )
    .fetch_all(executor)
    .await
}

fn saved_from_rows(rows: Vec<SavedRow>) -> SavedVariables {
    let mut saved = SavedVariables::default();
    for SavedRow { scope, name, value } in rows {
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
    saved
}

/// The warnings of each of `members` on the server, oldest first: a member without any
/// has an empty list.
async fn query_warnings(
    executor: impl PgExecutor<'_>,
    environment_id: Uuid,
    guild_id: Option<u64>,
    members: &[u64],
) -> Result<BTreeMap<u64, Vec<Warning>>, sqlx::Error> {
    // A number typed in a message may be too big to be an ID.
    let members: Vec<i64> = members
        .iter()
        .filter_map(|id| i64::try_from(*id).ok())
        .collect();
    let mut warnings: BTreeMap<u64, Vec<Warning>> = members
        .iter()
        .map(|id| (id.cast_unsigned(), Vec::new()))
        .collect();
    let (Some(guild_id), false) = (guild_id, members.is_empty()) else {
        return Ok(BTreeMap::new());
    };
    let rows = sqlx::query!(
        "SELECT member_id, number, moderator_id, reason, created_at
         FROM member_warnings
         WHERE environment_id = $1 AND guild_id = $2 AND member_id = ANY($3)
         ORDER BY member_id, number",
        environment_id,
        snowflake(guild_id)?,
        &members,
    )
    .fetch_all(executor)
    .await?;
    for row in rows {
        warnings
            .entry(row.member_id.cast_unsigned())
            .or_default()
            .push(Warning {
                number: row.number.cast_unsigned(),
                moderator_id: row.moderator_id.map(i64::cast_unsigned),
                reason: row.reason,
                created_at: row.created_at.unix_timestamp(),
            });
    }
    Ok(warnings)
}

/// Save what one run changed: a number it erased may be the one of a warning it added.
async fn save_warnings(
    transaction: &mut Transaction<'_, Postgres>,
    environment_id: Uuid,
    guild_id: u64,
    writes: &[WarningWrite],
) -> Result<(), sqlx::Error> {
    let guild_id = snowflake(guild_id)?;
    let mut removed_members = Vec::new();
    let mut removed_numbers = Vec::new();
    let mut members = Vec::new();
    let mut numbers = Vec::new();
    let mut moderators = Vec::new();
    let mut reasons = Vec::new();
    let mut dates = Vec::new();
    for write in writes {
        let member_id = snowflake(write.member_id)?;
        for number in &write.removed {
            removed_members.push(member_id);
            removed_numbers.push(number.cast_signed());
        }
        for warning in &write.added {
            members.push(member_id);
            numbers.push(warning.number.cast_signed());
            moderators.push(warning.moderator_id.map(snowflake).transpose()?);
            reasons.push(warning.reason.as_deref());
            dates.push(
                OffsetDateTime::from_unix_timestamp(warning.created_at)
                    .map_err(|error| sqlx::Error::Encode(Box::new(error)))?,
            );
        }
    }
    if !removed_numbers.is_empty() {
        sqlx::query!(
            "DELETE FROM member_warnings AS warning
             USING UNNEST($3::int8[], $4::int4[]) AS removed (member_id, number)
             WHERE warning.environment_id = $1 AND warning.guild_id = $2
               AND warning.member_id = removed.member_id AND warning.number = removed.number",
            environment_id,
            guild_id,
            &removed_members,
            &removed_numbers,
        )
        .execute(&mut **transaction)
        .await?;
    }
    if numbers.is_empty() {
        return Ok(());
    }
    sqlx::query!(
        "INSERT INTO member_warnings
             (environment_id, guild_id, member_id, number, moderator_id, reason, created_at)
         SELECT $1, $2, w.member_id, w.number, w.moderator_id, w.reason, w.created_at
         FROM UNNEST($3::int8[], $4::int4[], $5::int8[], $6::text[], $7::timestamptz[])
              AS w (member_id, number, moderator_id, reason, created_at)",
        environment_id,
        guild_id,
        &members,
        &numbers,
        &moderators as &[Option<i64>],
        &reasons as &[Option<&str>],
        &dates,
    )
    .execute(&mut **transaction)
    .await?;
    Ok(())
}

async fn save_tx(
    transaction: &mut Transaction<'_, Postgres>,
    environment_id: Uuid,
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
        sqlx::query!(
            "DELETE FROM bot_variables AS value
             USING UNNEST($2::int8[], $3::int8[], $4::text[], $5::text[])
                   AS deleted (guild_id, user_id, scope, name)
             WHERE value.environment_id = $1 AND value.guild_id = deleted.guild_id
               AND value.user_id = deleted.user_id AND value.scope = deleted.scope
               AND value.name = deleted.name",
            environment_id,
            &delete_guilds,
            &delete_owners,
            &delete_scopes as &[&str],
            &delete_names,
        )
        .execute(&mut **transaction)
        .await?;
    }
    if write_names.is_empty() {
        return Ok(());
    }
    sqlx::query!(
        "INSERT INTO bot_variables (environment_id, guild_id, user_id, scope, name, value, expires_at)
         SELECT $1, w.guild_id, w.user_id, w.scope, w.name, w.value, w.expires_at
         FROM UNNEST($2::int8[], $3::int8[], $4::text[], $5::text[], $6::jsonb[],
                     $7::timestamptz[])
              AS w (guild_id, user_id, scope, name, value, expires_at)
         ON CONFLICT (environment_id, guild_id, user_id, scope, name) DO UPDATE
         SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at, updated_at = now()",
        environment_id,
        &write_guilds,
        &write_owners,
        &write_scopes as &[&str],
        &write_names,
        &values,
        &expirations as &[Option<OffsetDateTime>],
    )
    .execute(&mut **transaction)
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use disblock_core::events::EventKind;
    use disblock_core::test_support::{
        bot_with_environments, outgoing_webhook, queued_events, subscribe,
    };

    async fn environment(db: &PgPool) -> Uuid {
        bot_with_environments(db).await.production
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
        let bot = environment(&db).await;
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
        let saved = read(&db, bot, context, &[]).await.expect("load");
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
        let bot = environment(&db).await;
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
        let saved = read(&db, bot, VariableContext::member(10, 20), &[])
            .await
            .expect("load");
        assert!(!saved.member.contains_key("remove"));
        assert_eq!(saved.member.get("keep_null"), Some(&Value::Null(())));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn saves_and_loads_bot_scope_without_guild_or_user(db: PgPool) {
        let bot = environment(&db).await;
        save_with_context(
            &db,
            bot,
            VariableContext::bot_only(),
            &[write(Scope::Bot, "webhook_count", Value::Number(7))],
        )
        .await
        .expect("save");
        let saved = read(&db, bot, VariableContext::bot_only(), &[])
            .await
            .expect("load");
        assert_eq!(saved.bot.get("webhook_count"), Some(&Value::Number(7)));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn hides_expired_values_when_loading(db: PgPool) {
        let bot = environment(&db).await;
        let mut expired = write(Scope::Member, "code", Value::Text("old".to_owned()));
        expired.expires_at = Some(OffsetDateTime::now_utc().unix_timestamp() - 1);
        let mut live = write(Scope::Member, "session", Value::Text("active".to_owned()));
        live.expires_at = Some(OffsetDateTime::now_utc().unix_timestamp() + 60);
        save(&db, bot, Some(10), Some(20), &[expired, live])
            .await
            .expect("save");

        let saved = read(&db, bot, VariableContext::member(10, 20), &[])
            .await
            .expect("load");
        assert!(!saved.member.contains_key("code"));
        assert_eq!(
            saved.member.get("session"),
            Some(&Value::Text("active".to_owned()))
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn keeps_each_environment_s_values_apart(db: PgPool) {
        let fixture = bot_with_environments(&db).await;
        let context = VariableContext::member(10, 20);
        save_with_context(
            &db,
            fixture.test,
            context,
            &[write(Scope::Member, "xp", Value::Number(99))],
        )
        .await
        .expect("test write");
        save_with_context(
            &db,
            fixture.production,
            context,
            &[write(Scope::Member, "xp", Value::Number(1))],
        )
        .await
        .expect("production write");

        let production = read(&db, fixture.production, context, &[])
            .await
            .expect("load");
        let test = read(&db, fixture.test, context, &[]).await.expect("load");
        assert_eq!(production.member.get("xp"), Some(&Value::Number(1)));
        assert_eq!(test.member.get("xp"), Some(&Value::Number(99)));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn plans_against_the_environment_and_charges_the_bot(db: PgPool) {
        let fixture = bot_with_environments(&db).await;
        let context = VariableContext::bot_only();
        save_with_context(
            &db,
            fixture.production,
            context,
            &[write(Scope::Bot, "mode", Value::Text("live".to_owned()))],
        )
        .await
        .expect("production write");

        let seen = plan_and_save(&db, fixture.bot, fixture.test, context, &[], |saved| {
            assert!(
                !saved.bot.contains_key("mode"),
                "a test run must not read production's values"
            );
            Vec::new()
        })
        .await
        .expect("plan");
        assert!(seen.is_ok());
    }

    /// A run refused still keeps that the bot's webhooks were told.
    #[sqlx::test(migrations = "../../migrations")]
    async fn tells_the_limit_reached_when_it_refuses(db: PgPool) {
        let fixture = bot_with_environments(&db).await;
        subscribe(&db, fixture.bot, Some("pro")).await;
        let webhook = outgoing_webhook(
            &db,
            fixture.bot,
            "https://example.com",
            &[EventKind::QuotaReached],
        )
        .await;
        sqlx::query!(
            "INSERT INTO bot_execution_usage (bot_id, period_start, executions)
             VALUES ($1, date_trunc('month', now() AT TIME ZONE 'UTC')::date, 25000)",
            fixture.bot,
        )
        .execute(&db)
        .await
        .expect("usage");
        for _ in 0..2 {
            let refused = plan_and_save(
                &db,
                fixture.bot,
                fixture.production,
                VariableContext::bot_only(),
                &[],
                |_| {
                    vec![Execution {
                        trigger: "/ping".to_owned(),
                        effects: Vec::new(),
                        writes: Vec::new(),
                        warnings: Vec::new(),
                        error: None,
                    }]
                },
            )
            .await
            .expect("plan");
            assert_eq!(refused.err(), Some(Refusal::Quota));
        }
        assert_eq!(queued_events(&db, webhook).await.len(), 1);
    }
}
