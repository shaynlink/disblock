//! The Discord servers a bot is in: what Discord tells about them, and what the bot did there.

use std::collections::HashMap;

use axum::extract::{Path, Query, State};
use axum::{Json, Router, routing};
use disblock_core::error::ApiError;
use disblock_core::plans::BotPlan;
use disblock_runtime::servers::{BotServer, BotServerDetails};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use time::OffsetDateTime;
use twilight_model::id::Id;
use twilight_model::id::marker::GuildMarker;
use uuid::Uuid;

use crate::AppState;
use crate::auth::CurrentUser;
use crate::bots::{environment_id, runtime_error, server_id};

const TOP_TRIGGERS: i64 = 5;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/bots/{id}/servers", routing::get(list))
        .route("/bots/{id}/servers/{guild_id}", routing::get(get))
}

#[derive(Deserialize)]
struct ServersQuery {
    environment: Option<String>,
    /// The last server of the previous page.
    after: Option<String>,
}

impl ServersQuery {
    fn slug(&self) -> &str {
        self.environment.as_deref().unwrap_or("production")
    }
}

#[derive(Serialize)]
struct ServerPage {
    servers: Vec<ServerEntry>,
    next: Option<String>,
    /// How many days of runs the bot's plan keeps, which the counts cover.
    days: i32,
}

#[derive(Serialize)]
struct ServerEntry {
    #[serde(flatten)]
    server: BotServer,
    runs: i64,
}

#[derive(Serialize)]
struct Server {
    #[serde(flatten)]
    details: BotServerDetails,
    activity: ServerActivity,
}

/// What the bot ran in one server over the `days` its plan keeps.
#[derive(Debug, Serialize)]
struct ServerActivity {
    days: i32,
    runs: i64,
    failed_runs: i64,
    avg_duration_ms: i32,
    #[serde(with = "time::serde::rfc3339::option")]
    last_run_at: Option<OffsetDateTime>,
    top_triggers: Vec<TriggerRuns>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
struct TriggerRuns {
    trigger: String,
    runs: i64,
}

/// The servers the bot is in, a page at a time.
async fn list(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Query(query): Query<ServersQuery>,
) -> Result<Json<ServerPage>, ApiError> {
    let after = query.after.as_deref().map(server_id).transpose()?;
    let environment_id = environment_id(&state.db, id, user.id, query.slug()).await?;
    let days = history_days(&state.db, id).await?;
    let page = state
        .runtime
        .fetch_servers(environment_id, after)
        .await
        .map_err(runtime_error)?;
    let guild_ids: Vec<Id<GuildMarker>> = page.servers.iter().map(|server| server.id).collect();
    let runs = runs_by_server(&state.db, environment_id, &guild_ids, days).await?;
    Ok(Json(ServerPage {
        servers: page
            .servers
            .into_iter()
            .map(|server| ServerEntry {
                runs: runs.get(&server.id).copied().unwrap_or(0),
                server,
            })
            .collect(),
        next: page.next,
        days,
    }))
}

async fn get(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((id, guild_id)): Path<(Uuid, String)>,
    Query(query): Query<ServersQuery>,
) -> Result<Json<Server>, ApiError> {
    let guild_id = server_id(&guild_id)?;
    let environment_id = environment_id(&state.db, id, user.id, query.slug()).await?;
    let days = history_days(&state.db, id).await?;
    let (details, activity) = tokio::try_join!(
        async {
            state
                .runtime
                .fetch_server(environment_id, guild_id)
                .await
                .map_err(runtime_error)
        },
        server_activity(&state.db, environment_id, guild_id, days),
    )?;
    Ok(Json(Server { details, activity }))
}

async fn history_days(db: &PgPool, bot_id: Uuid) -> Result<i32, ApiError> {
    let bot_plan = BotPlan::load(db, bot_id, None)
        .await?
        .ok_or(ApiError::NotFound)?;
    Ok(bot_plan.plan.limits().history_days)
}

async fn runs_by_server(
    db: &PgPool,
    environment_id: Uuid,
    guild_ids: &[Id<GuildMarker>],
    days: i32,
) -> Result<HashMap<Id<GuildMarker>, i64>, ApiError> {
    let guild_ids: Vec<i64> = guild_ids.iter().map(|id| id.get().cast_signed()).collect();
    let rows = sqlx::query!(
        r#"SELECT guild_id AS "guild_id!", count(*) AS "runs!"
           FROM executions
           WHERE environment_id = $1 AND guild_id = ANY($2)
             AND created_at >= now() - make_interval(days => $3)
           GROUP BY guild_id"#,
        environment_id,
        &guild_ids,
        days,
    )
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|row| Some((Id::new_checked(row.guild_id.cast_unsigned())?, row.runs)))
        .collect())
}

async fn server_activity(
    db: &PgPool,
    environment_id: Uuid,
    guild_id: Id<GuildMarker>,
    days: i32,
) -> Result<ServerActivity, ApiError> {
    let guild_id = guild_id.get().cast_signed();
    let totals = sqlx::query!(
        r#"SELECT count(*) AS "runs!",
                  count(*) FILTER (WHERE NOT success) AS "failed_runs!",
                  COALESCE(round(avg(duration_ms))::int4, 0) AS "avg_duration_ms!",
                  max(created_at) AS last_run_at
           FROM executions
           WHERE environment_id = $1 AND guild_id = $2
             AND created_at >= now() - make_interval(days => $3)"#,
        environment_id,
        guild_id,
        days,
    )
    .fetch_one(db)
    .await?;
    let top_triggers = sqlx::query_as!(
        TriggerRuns,
        r#"SELECT trigger, count(*) AS "runs!"
           FROM executions
           WHERE environment_id = $1 AND guild_id = $2
             AND created_at >= now() - make_interval(days => $3)
           GROUP BY trigger
           ORDER BY 2 DESC, trigger
           LIMIT $4"#,
        environment_id,
        guild_id,
        days,
        TOP_TRIGGERS,
    )
    .fetch_all(db)
    .await?;
    Ok(ServerActivity {
        days,
        runs: totals.runs,
        failed_runs: totals.failed_runs,
        avg_duration_ms: totals.avg_duration_ms,
        last_run_at: totals.last_run_at,
        top_triggers,
    })
}

#[cfg(test)]
mod tests {
    use disblock_core::test_support::bot_with_environments;

    use super::*;

    #[sqlx::test(migrations = "../../migrations")]
    async fn counts_the_runs_of_each_server_apart(db: PgPool) {
        let ids = bot_with_environments(&db).await;
        for (environment, guild, trigger, success, age) in [
            (ids.production, Some(5_i64), "/ping", true, 0),
            (ids.production, Some(5), "/ping", false, 1),
            (ids.production, Some(5), "member join", true, 2),
            (ids.production, Some(5), "/ping", true, 8),
            (ids.production, Some(6), "/ping", true, 0),
            (ids.production, None, "every hour", true, 0),
            (ids.test, Some(5), "/ping", true, 0),
        ] {
            sqlx::query(
                "INSERT INTO executions
                     (bot_id, environment_id, guild_id, trigger, success, duration_ms, created_at)
                 VALUES ($1, $2, $3, $4, $5, 30, now() - make_interval(days => $6))",
            )
            .bind(ids.bot)
            .bind(environment)
            .bind(guild)
            .bind(trigger)
            .bind(success)
            .bind(age)
            .execute(&db)
            .await
            .expect("run");
        }

        let (busy, quiet, silent) = (Id::new(5), Id::new(6), Id::new(7));
        let runs = runs_by_server(&db, ids.production, &[busy, quiet, silent], 7)
            .await
            .expect("runs");
        assert_eq!(runs, HashMap::from([(busy, 3), (quiet, 1)]));

        let activity = server_activity(&db, ids.production, busy, 7)
            .await
            .expect("activity");
        assert_eq!((activity.runs, activity.failed_runs), (3, 1));
        assert_eq!(activity.avg_duration_ms, 30);
        assert!(activity.last_run_at.is_some());
        assert_eq!(
            activity.top_triggers,
            [("/ping", 2), ("member join", 1)].map(|(trigger, runs)| TriggerRuns {
                trigger: trigger.to_owned(),
                runs,
            })
        );

        let none = server_activity(&db, ids.production, silent, 7)
            .await
            .expect("activity");
        assert_eq!((none.runs, none.last_run_at), (0, None));
    }
}
