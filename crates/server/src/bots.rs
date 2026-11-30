use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Json, Router, routing};
use disblock_program::{ErrorLocation, GatewayNeeds, Program, Trigger};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use sqlx::types::Json as DbJson;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use crate::auth::CurrentUser;
use crate::error::ApiError;
use crate::runtime::{BotIntents, BotResources, RuntimeError, bot_client, is_unauthorized};

/// Hosting is free during the beta, so accounts are capped.
const MAX_BOTS_PER_USER: i64 = 5;
const MAX_EXECUTIONS: i64 = 100;
const MAX_VERSIONS_PER_BOT: i64 = 50;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/bots", routing::get(list).post(create))
        .route("/bots/{id}", routing::get(get).patch(update).delete(remove))
        .route("/bots/{id}/intents", routing::get(intents))
        .route("/bots/{id}/resources", routing::get(resources))
        .route("/bots/{id}/program", routing::put(save_program))
        .route("/bots/{id}/versions", routing::get(list_versions))
        .route(
            "/bots/{id}/versions/{version_id}",
            routing::get(get_version),
        )
        .route(
            "/bots/{id}/versions/{version_id}/restore",
            routing::post(restore_version),
        )
        .route("/bots/{id}/executions", routing::get(executions))
}

#[derive(Serialize)]
struct BotSummary {
    id: Uuid,
    application_id: String,
    name: String,
    avatar: Option<String>,
    enabled: bool,
    status: String,
    status_detail: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

#[derive(Serialize)]
struct BotDetail {
    #[serde(flatten)]
    summary: BotSummary,
    workspace: serde_json::Value,
    program: Program,
}

async fn list(
    State(state): State<AppState>,
    user: CurrentUser,
) -> Result<Json<Vec<BotSummary>>, ApiError> {
    let bots = sqlx::query_as!(
        BotSummary,
        "SELECT id, application_id, name, avatar, enabled, status, status_detail, created_at
         FROM bots WHERE owner_id = $1 ORDER BY created_at",
        user.id,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(bots))
}

async fn get(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<Json<BotDetail>, ApiError> {
    let row = sqlx::query!(
        r#"SELECT id, application_id, name, avatar, enabled, status, status_detail, created_at,
                  workspace, program AS "program: DbJson<Program>"
           FROM bots WHERE id = $1 AND owner_id = $2"#,
        id,
        user.id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(ApiError::NotFound)?;

    Ok(Json(BotDetail {
        summary: BotSummary {
            id: row.id,
            application_id: row.application_id,
            name: row.name,
            avatar: row.avatar,
            enabled: row.enabled,
            status: row.status,
            status_detail: row.status_detail,
            created_at: row.created_at,
        },
        workspace: row.workspace,
        program: row.program.0,
    }))
}

#[derive(Deserialize)]
struct CreateBot {
    token: String,
}

async fn create(
    State(state): State<AppState>,
    user: CurrentUser,
    Json(body): Json<CreateBot>,
) -> Result<(StatusCode, Json<BotSummary>), ApiError> {
    let owned: i64 = sqlx::query_scalar!(
        r#"SELECT count(*) AS "count!" FROM bots WHERE owner_id = $1"#,
        user.id
    )
    .fetch_one(&state.db)
    .await?;
    if owned >= MAX_BOTS_PER_USER {
        return Err(ApiError::BadRequest(format!(
            "you can host up to {MAX_BOTS_PER_USER} bots during the beta"
        )));
    }

    let token = body.token.trim();
    let token = token
        .strip_prefix("Bot ")
        .unwrap_or(token)
        .trim()
        .to_owned();
    if token.is_empty() || token.contains(char::is_whitespace) {
        return Err(ApiError::BadRequest(
            "paste the bot token from the Discord developer portal".to_owned(),
        ));
    }

    let http = bot_client(&token);
    let (bot_user, application) =
        tokio::join!(http.current_user(), http.current_user_application());
    let invalid_token = |error: twilight_http::Error| {
        if is_unauthorized(&error) {
            ApiError::BadRequest(
                "Discord rejected this token. Reset it in the developer portal (Bot page) and paste the new one."
                    .to_owned(),
            )
        } else {
            ApiError::Discord(error.to_string())
        }
    };
    let bot_user = bot_user
        .map_err(invalid_token)?
        .model()
        .await
        .map_err(|error| ApiError::Discord(error.to_string()))?;
    let application = application
        .map_err(invalid_token)?
        .model()
        .await
        .map_err(|error| ApiError::Discord(error.to_string()))?;

    let id = Uuid::new_v4();
    let sealed = state.cipher.seal(id, &token)?;
    let inserted = sqlx::query_as!(
        BotSummary,
        "INSERT INTO bots (id, owner_id, application_id, name, avatar, token_nonce, token_ciphertext)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, application_id, name, avatar, enabled, status, status_detail, created_at",
        id,
        user.id,
        application.id.to_string(),
        bot_user.global_name.unwrap_or(bot_user.name),
        bot_user.avatar.map(|hash| hash.to_string()),
        sealed.nonce,
        sealed.ciphertext,
    )
    .fetch_one(&state.db)
    .await
    .map_err(|error| match &error {
        sqlx::Error::Database(db) if db.is_unique_violation() => {
            ApiError::Conflict("this bot is already hosted on Disblock".to_owned())
        }
        _ => ApiError::Database(error),
    })?;

    // Disblock owns the bot's slash commands from now on.
    state.runtime.start(id, true).await.map_err(runtime_error)?;
    Ok((StatusCode::CREATED, Json(inserted)))
}

#[derive(Deserialize)]
struct UpdateBot {
    enabled: bool,
}

async fn update(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Json(body): Json<UpdateBot>,
) -> Result<StatusCode, ApiError> {
    let updated = sqlx::query!(
        "UPDATE bots SET enabled = $3, updated_at = now() WHERE id = $1 AND owner_id = $2",
        id,
        user.id,
        body.enabled,
    )
    .execute(&state.db)
    .await?;
    if updated.rows_affected() == 0 {
        return Err(ApiError::NotFound);
    }

    if body.enabled {
        state.runtime.start(id, true).await.map_err(runtime_error)?;
    } else {
        state.runtime.stop(id).await;
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn remove(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let owned = sqlx::query_scalar!(
        "SELECT id FROM bots WHERE id = $1 AND owner_id = $2",
        id,
        user.id
    )
    .fetch_optional(&state.db)
    .await?;
    if owned.is_none() {
        return Err(ApiError::NotFound);
    }

    state.runtime.stop(id).await;
    if let Err(error) = state.runtime.clear_commands(id).await {
        tracing::warn!(bot = %id, %error, "could not remove slash commands of a deleted bot");
    }
    sqlx::query!("DELETE FROM bots WHERE id = $1", id)
        .execute(&state.db)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn intents(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<Json<BotIntents>, ApiError> {
    let owned = sqlx::query_scalar!(
        "SELECT id FROM bots WHERE id = $1 AND owner_id = $2",
        id,
        user.id,
    )
    .fetch_optional(&state.db)
    .await?;
    if owned.is_none() {
        return Err(ApiError::NotFound);
    }
    let intents = state
        .runtime
        .fetch_intents(id)
        .await
        .map_err(runtime_error)?;
    Ok(Json(intents))
}

async fn resources(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<Json<BotResources>, ApiError> {
    let owned = sqlx::query_scalar!(
        "SELECT id FROM bots WHERE id = $1 AND owner_id = $2",
        id,
        user.id,
    )
    .fetch_optional(&state.db)
    .await?;
    if owned.is_none() {
        return Err(ApiError::NotFound);
    }
    let resources = state
        .runtime
        .fetch_resources(id)
        .await
        .map_err(runtime_error)?;
    Ok(Json(resources))
}

#[derive(Deserialize)]
struct SaveProgram {
    workspace: serde_json::Value,
    program: Program,
}

#[derive(Serialize)]
struct BotVersionSummary {
    id: i64,
    version: i32,
    summary: String,
    handler_count: i32,
    subflow_count: i32,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

#[derive(Serialize)]
struct BotVersionDetail {
    #[serde(flatten)]
    summary: BotVersionSummary,
    workspace: serde_json::Value,
    program: Program,
}

#[derive(Serialize)]
struct RestoredProgram {
    workspace: serde_json::Value,
    program: Program,
    version: BotVersionSummary,
}

fn summarize_program(program: &Program) -> String {
    let handlers = program.handlers.len();
    let subflows = program.subflows.len();
    let trigger_part = format!(
        "{handlers} {}",
        if handlers == 1 { "trigger" } else { "triggers" }
    );
    let mut parts = vec![trigger_part];
    if subflows > 0 {
        parts.push(format!(
            "{subflows} {}",
            if subflows == 1 { "subflow" } else { "subflows" }
        ));
    }
    let names: Vec<String> = program
        .handlers
        .iter()
        .filter_map(|h| match &h.trigger {
            Trigger::SlashCommand { name, .. } => Some(format!("/{name}")),
            Trigger::SlashSubcommand {
                command,
                group,
                subcommand,
                ..
            } => Some(match group.as_deref().filter(|g| !g.is_empty()) {
                Some(grp) => format!("/{command} {grp} {subcommand}"),
                None => format!("/{command} {subcommand}"),
            }),
            _ => None,
        })
        .take(3)
        .collect();
    let mut text = parts.join(" · ");
    if !names.is_empty() {
        text.push_str(" (");
        text.push_str(&names.join(", "));
        if program
            .handlers
            .iter()
            .filter(|h| {
                matches!(
                    h.trigger,
                    Trigger::SlashCommand { .. } | Trigger::SlashSubcommand { .. }
                )
            })
            .count()
            > names.len()
        {
            text.push_str(", …");
        }
        text.push(')');
    }
    text.chars().take(120).collect()
}

async fn validate_program_for_bot(
    state: &AppState,
    bot_id: Uuid,
    owner_id: Uuid,
    program: &Program,
) -> Result<(), ApiError> {
    let compiled = program
        .compile_diagnosed()
        .map_err(|failure| ApiError::ProgramError {
            message: failure.error.to_string(),
            location: failure.location,
        })?;

    let owned = sqlx::query_scalar!(
        "SELECT id FROM bots WHERE id = $1 AND owner_id = $2",
        bot_id,
        owner_id,
    )
    .fetch_optional(&state.db)
    .await?;
    if owned.is_none() {
        return Err(ApiError::NotFound);
    }

    crate::billing::check_program_limits(&state.db, bot_id, &compiled).await?;

    let needs = compiled.gateway_needs();
    if needs.members || needs.messages {
        let intents = state
            .runtime
            .fetch_intents(bot_id)
            .await
            .map_err(runtime_error)?;
        check_intents(program, needs, intents)?;
    }
    Ok(())
}

async fn persist_program_version(
    db: &PgPool,
    bot_id: Uuid,
    owner_id: Uuid,
    workspace: &serde_json::Value,
    program: &Program,
    summary: &str,
    max_versions: i64,
) -> Result<(bool, BotVersionSummary), ApiError> {
    let mut tx = db.begin().await?;

    let enabled = sqlx::query_scalar!(
        "UPDATE bots SET workspace = $3, program = $4, updated_at = now()
         WHERE id = $1 AND owner_id = $2
         RETURNING enabled",
        bot_id,
        owner_id,
        workspace,
        DbJson(program) as _,
    )
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(ApiError::NotFound)?;

    let handler_count = i32::try_from(program.handlers.len()).unwrap_or(i32::MAX);
    let subflow_count = i32::try_from(program.subflows.len()).unwrap_or(i32::MAX);

    let version = sqlx::query_as!(
        BotVersionSummary,
        r#"INSERT INTO bot_versions (bot_id, version, summary, handler_count, subflow_count, workspace, program)
           SELECT $1, COALESCE(MAX(version), 0) + 1, $2, $3, $4, $5, $6
           FROM bot_versions
           WHERE bot_id = $1
           RETURNING id, version, summary, handler_count, subflow_count, created_at"#,
        bot_id,
        summary,
        handler_count,
        subflow_count,
        workspace,
        DbJson(program) as _,
    )
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query!(
        "DELETE FROM bot_versions
         WHERE bot_id = $1
           AND id NOT IN (
             SELECT id FROM bot_versions
             WHERE bot_id = $1
             ORDER BY version DESC
             LIMIT $2
           )",
        bot_id,
        max_versions,
    )
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok((enabled, version))
}

async fn save_program(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Json(body): Json<SaveProgram>,
) -> Result<StatusCode, ApiError> {
    validate_program_for_bot(&state, id, user.id, &body.program).await?;
    let summary = summarize_program(&body.program);
    let (enabled, _) = persist_program_version(
        &state.db,
        id,
        user.id,
        &body.workspace,
        &body.program,
        &summary,
        MAX_VERSIONS_PER_BOT,
    )
    .await?;

    state
        .runtime
        .apply_program(id, enabled)
        .await
        .map_err(runtime_error)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn list_versions(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<BotVersionSummary>>, ApiError> {
    let owned = sqlx::query_scalar!(
        "SELECT id FROM bots WHERE id = $1 AND owner_id = $2",
        id,
        user.id,
    )
    .fetch_optional(&state.db)
    .await?;
    if owned.is_none() {
        return Err(ApiError::NotFound);
    }

    let versions = sqlx::query_as!(
        BotVersionSummary,
        "SELECT id, version, summary, handler_count, subflow_count, created_at
         FROM bot_versions
         WHERE bot_id = $1
         ORDER BY version DESC
         LIMIT $2",
        id,
        MAX_VERSIONS_PER_BOT,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(versions))
}

async fn get_version(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((id, version_id)): Path<(Uuid, i64)>,
) -> Result<Json<BotVersionDetail>, ApiError> {
    let row = sqlx::query!(
        r#"SELECT v.id, v.version, v.summary, v.handler_count, v.subflow_count,
                  v.created_at, v.workspace, v.program AS "program: DbJson<Program>"
           FROM bot_versions v
           JOIN bots b ON b.id = v.bot_id
           WHERE v.bot_id = $1 AND v.id = $2 AND b.owner_id = $3"#,
        id,
        version_id,
        user.id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(ApiError::NotFound)?;

    Ok(Json(BotVersionDetail {
        summary: BotVersionSummary {
            id: row.id,
            version: row.version,
            summary: row.summary,
            handler_count: row.handler_count,
            subflow_count: row.subflow_count,
            created_at: row.created_at,
        },
        workspace: row.workspace,
        program: row.program.0,
    }))
}

async fn restore_version(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((id, version_id)): Path<(Uuid, i64)>,
) -> Result<Json<RestoredProgram>, ApiError> {
    let target = sqlx::query!(
        r#"SELECT v.version, v.workspace, v.program AS "program: DbJson<Program>"
           FROM bot_versions v
           JOIN bots b ON b.id = v.bot_id
           WHERE v.bot_id = $1 AND v.id = $2 AND b.owner_id = $3"#,
        id,
        version_id,
        user.id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(ApiError::NotFound)?;

    let program = target.program.0;
    validate_program_for_bot(&state, id, user.id, &program).await?;

    let summary = format!("Restored from v{}", target.version);
    let (enabled, version) = persist_program_version(
        &state.db,
        id,
        user.id,
        &target.workspace,
        &program,
        &summary,
        MAX_VERSIONS_PER_BOT,
    )
    .await?;

    state
        .runtime
        .apply_program(id, enabled)
        .await
        .map_err(runtime_error)?;

    Ok(Json(RestoredProgram {
        workspace: target.workspace,
        program,
        version,
    }))
}

fn check_intents(
    program: &Program,
    needs: GatewayNeeds,
    intents: BotIntents,
) -> Result<(), ApiError> {
    if needs.members && !intents.members {
        let handler = program
            .handlers
            .iter()
            .position(|h| {
                matches!(
                    h.trigger,
                    Trigger::MemberJoin {} | Trigger::MemberLeave {} | Trigger::MemberUpdate {}
                )
            })
            .unwrap_or(0);
        return Err(ApiError::ProgramError {
            message: "Server Members Intent is disabled in the Discord developer portal. Enable it under Bot before saving."
                .to_owned(),
            location: Box::new(ErrorLocation::handler(handler)),
        });
    }
    if needs.messages && !intents.message_content {
        let handler = program
            .handlers
            .iter()
            .position(|h| {
                matches!(
                    h.trigger,
                    Trigger::MessageContains { .. } | Trigger::MessageEdit {}
                )
            })
            .unwrap_or(0);
        return Err(ApiError::ProgramError {
            message: "Message Content Intent is disabled in the Discord developer portal. Enable it under Bot before saving."
                .to_owned(),
            location: Box::new(ErrorLocation::handler(handler)),
        });
    }
    Ok(())
}

#[derive(Serialize)]
struct ExecutionEntry {
    id: i64,
    trigger: String,
    success: bool,
    error: Option<String>,
    duration_ms: i32,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

async fn executions(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<ExecutionEntry>>, ApiError> {
    let entries = sqlx::query_as!(
        ExecutionEntry,
        "SELECT e.id, e.trigger, e.success, e.error, e.duration_ms, e.created_at
         FROM executions e JOIN bots b ON b.id = e.bot_id
         WHERE e.bot_id = $1 AND b.owner_id = $2
         ORDER BY e.created_at DESC
         LIMIT $3",
        id,
        user.id,
        MAX_EXECUTIONS,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(entries))
}

fn runtime_error(error: RuntimeError) -> ApiError {
    match error {
        RuntimeError::NotFound => ApiError::NotFound,
        RuntimeError::Database(error) => ApiError::Database(error),
        RuntimeError::Crypto(error) => ApiError::Crypto(error),
        RuntimeError::Program(error) => ApiError::BadRequest(error.to_string()),
        RuntimeError::Discord(message) => ApiError::BadRequest(message),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runtime::intents_from_flags;
    use twilight_model::oauth::ApplicationFlags;

    #[test]
    fn reads_privileged_intents_from_application_flags() {
        assert_eq!(
            intents_from_flags(None),
            BotIntents {
                members: false,
                message_content: false,
            }
        );
        assert_eq!(
            intents_from_flags(Some(
                ApplicationFlags::GATEWAY_GUILD_MEMBERS_LIMITED
                    | ApplicationFlags::GATEWAY_MESSAGE_CONTENT
            )),
            BotIntents {
                members: true,
                message_content: true,
            }
        );
    }

    #[test]
    fn locates_first_trigger_needing_missing_intent() {
        let program: Program = serde_json::from_str(
            r#"{"handlers":[
                {"trigger":{"type":"slash_command","name":"ping","description":"Ping"},"actions":[{"type":"reply","content":"Pong"}]},
                {"trigger":{"type":"message_contains","pattern":"hi"},"actions":[{"type":"react","emoji":"👋"}]}
            ]}"#,
        )
        .unwrap();
        let compiled = program.compile().unwrap();
        let error = check_intents(
            &program,
            compiled.gateway_needs(),
            BotIntents {
                members: true,
                message_content: false,
            },
        )
        .expect_err("message content intent missing");
        match error {
            ApiError::ProgramError { location, .. } => {
                assert_eq!(*location, ErrorLocation::handler(1));
            }
            other => panic!("unexpected error: {other:?}"),
        }
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn saves_prunes_and_restores_bot_versions(db: PgPool) {
        let owner = Uuid::new_v4();
        let bot = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, 'tester')",
            owner,
            owner.to_string(),
        )
        .execute(&db)
        .await
        .expect("user");
        sqlx::query!(
            "INSERT INTO bots (id, owner_id, application_id, name, token_nonce, token_ciphertext)
             VALUES ($1, $2, $3, 'bot', '\\x00'::bytea, '\\x00'::bytea)",
            bot,
            owner,
            bot.to_string(),
        )
        .execute(&db)
        .await
        .expect("bot");

        let p1: Program = serde_json::from_str(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"one","description":"One"},"actions":[{"type":"reply","content":"1"}]}]}"#,
        )
        .unwrap();
        let p2: Program = serde_json::from_str(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"two","description":"Two"},"actions":[{"type":"reply","content":"2"}]}]}"#,
        )
        .unwrap();
        let p3: Program = serde_json::from_str(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"three","description":"Three"},"actions":[{"type":"reply","content":"3"}]}]}"#,
        )
        .unwrap();

        let (_, v1) = persist_program_version(
            &db,
            bot,
            owner,
            &serde_json::json!({"v": 1}),
            &p1,
            &summarize_program(&p1),
            2,
        )
        .await
        .expect("v1");
        assert_eq!(v1.version, 1);

        let (_, v2) = persist_program_version(
            &db,
            bot,
            owner,
            &serde_json::json!({"v": 2}),
            &p2,
            &summarize_program(&p2),
            2,
        )
        .await
        .expect("v2");
        assert_eq!(v2.version, 2);

        // Saving v3 with retention limit 2 keeps only v2 and v3.
        let (_, v3) = persist_program_version(
            &db,
            bot,
            owner,
            &serde_json::json!({"v": 3}),
            &p3,
            &summarize_program(&p3),
            2,
        )
        .await
        .expect("v3");
        assert_eq!(v3.version, 3);

        let versions: Vec<i32> = sqlx::query_scalar!(
            "SELECT version FROM bot_versions WHERE bot_id = $1 ORDER BY version DESC",
            bot,
        )
        .fetch_all(&db)
        .await
        .expect("versions");
        assert_eq!(versions, vec![3, 2]);
    }
}
