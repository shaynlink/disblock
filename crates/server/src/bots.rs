use std::collections::HashMap;

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::{Json, Router, routing};
use disblock_program::{
    Bilingual, CAPABILITY_REGISTRY_JSON, ErrorLocation, French, GatewayNeeds, PROGRAM_VERSION,
    Program, Trigger, WebhookSignatureAlgorithm,
};
use serde::{Deserialize, Serialize};
use sqlx::types::Json as DbJson;
use sqlx::{PgExecutor, PgPool, Postgres, Transaction};
use time::{
    Duration, OffsetDateTime, format_description::BorrowedFormatItem, macros::format_description,
};
use twilight_model::application::command::Command;
use twilight_model::id::Id;
use twilight_model::id::marker::GuildMarker;
use uuid::Uuid;

use crate::AppState;
use crate::auth::CurrentUser;
use disblock_core::crypto::Sealed;
use disblock_core::error::ApiError;
use disblock_core::events;
use disblock_core::guards;
use disblock_core::plans::{self, BotPlan, FREE_BOTS_PER_ACCOUNT, Plan};
use disblock_core::suspension::Suspension;
use disblock_runtime::commands::{self, CommandKey, GuildTargets, Installation};
use disblock_runtime::{
    BotIntents, BotPresence, BotResources, RuntimeError, bot_client, is_unauthorized,
    load_guild_targets, program_commands,
};

const MAX_EXECUTIONS: i64 = 100;

const DAY_FORMAT: &[BorrowedFormatItem<'_>] = format_description!("[year]-[month]-[day]");

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/bots", routing::get(list).post(create))
        .route("/bots/{id}", routing::get(get).patch(update).delete(remove))
        .route("/bots/{id}/presence", routing::put(update_presence))
        .route("/bots/{id}/resume", routing::post(resume))
        .route("/bots/{id}/token", routing::put(replace_token))
        .route("/bots/{id}/intents", routing::get(intents))
        .route("/bots/{id}/capabilities", routing::get(capabilities))
        .route("/bots/{id}/resources", routing::get(resources))
        .route("/bots/{id}/program", routing::put(save_program))
        .route("/bots/{id}/environments", routing::get(list_environments))
        .route(
            "/bots/{id}/environments/test",
            routing::delete(remove_test_environment),
        )
        .route(
            "/bots/{id}/environments/test/token",
            routing::put(configure_test_environment),
        )
        .route(
            "/bots/{id}/environments/{slug}/deploy",
            routing::post(deploy_version),
        )
        .route(
            "/bots/{id}/environments/{slug}/rollback",
            routing::post(rollback_deployment),
        )
        .route(
            "/bots/{id}/environments/test/promote",
            routing::post(promote_test),
        )
        .route(
            "/bots/{id}/environments/{slug}/deployments",
            routing::get(list_deployments),
        )
        .route(
            "/bots/{id}/environments/{slug}/commands",
            routing::get(list_environment_commands),
        )
        .route(
            "/bots/{id}/environments/{slug}/targets",
            routing::get(list_command_targets).put(set_command_targets),
        )
        .route(
            "/bots/{id}/environments/{slug}/installation",
            routing::get(get_installation).put(set_installation),
        )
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
        .route("/bots/{id}/stats", routing::get(usage_stats))
        .route("/bots/{id}/webhooks", routing::get(list_webhooks))
        .route(
            "/bots/{id}/webhooks/{name}/secret",
            routing::put(set_webhook_secret).delete(delete_webhook_secret),
        )
        .route("/bots/{id}/secrets", routing::get(list_secrets))
        .route(
            "/bots/{id}/secrets/{name}",
            routing::put(set_secret).delete(delete_secret),
        )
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
    status_detail_fr: Option<String>,
    /// Discord refuses the production token: the owner has to replace it.
    token_rejected: bool,
    presence: BotPresence,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    /// When Discord first reached the bot's Interactions Endpoint URL.
    #[serde(with = "time::serde::rfc3339::option")]
    interactions_verified_at: Option<OffsetDateTime>,
    /// Set while Disblock keeps the bot from running.
    suspension: Option<Suspension>,
}

struct BotSummaryRow {
    id: Uuid,
    application_id: String,
    name: String,
    avatar: Option<String>,
    enabled: bool,
    status: String,
    status_detail: Option<String>,
    status_detail_fr: Option<String>,
    token_rejected: bool,
    presence_status: String,
    presence_activity_type: String,
    presence_activity_text: String,
    created_at: OffsetDateTime,
    interactions_verified_at: Option<OffsetDateTime>,
    suspended_at: Option<OffsetDateTime>,
    suspension_reason: Option<String>,
    suspension_note: Option<String>,
}

impl From<BotSummaryRow> for BotSummary {
    fn from(row: BotSummaryRow) -> Self {
        Self {
            id: row.id,
            application_id: row.application_id,
            name: row.name,
            avatar: row.avatar,
            enabled: row.enabled,
            status: row.status,
            status_detail: row.status_detail,
            status_detail_fr: row.status_detail_fr,
            token_rejected: row.token_rejected,
            presence: BotPresence {
                status: row.presence_status,
                activity_type: row.presence_activity_type,
                activity_text: row.presence_activity_text,
            },
            created_at: row.created_at,
            interactions_verified_at: row.interactions_verified_at,
            suspension: Suspension::from_columns(
                row.suspended_at,
                row.suspension_reason.as_deref(),
                row.suspension_note,
            ),
        }
    }
}

#[derive(Serialize)]
struct BotDetail {
    #[serde(flatten)]
    summary: BotSummary,
    /// The blocks the editor saved last.
    workspace: serde_json::Value,
    program_version: u8,
    /// The program production runs.
    program: Program,
    /// The version a save starts from.
    latest_version: Option<i32>,
    /// The latest version when it has no blocks yet: `workspace` is then older
    /// than it.
    unopened_version: Option<UnopenedVersion>,
}

#[derive(Serialize)]
struct UnopenedVersion {
    program: Program,
    /// The environment the editor saves to runs it already.
    online: bool,
}

async fn list(
    State(state): State<AppState>,
    user: CurrentUser,
) -> Result<Json<Vec<BotSummary>>, ApiError> {
    let bots = sqlx::query_as!(
        BotSummaryRow,
        r#"SELECT b.id, b.application_id, b.name, b.avatar, b.enabled, e.status, e.status_detail,
                  e.status_detail_fr,
                e.token_rejected_at IS NOT NULL AS "token_rejected!",
                b.presence_status, b.presence_activity_type, b.presence_activity_text,
                b.created_at, b.interactions_verified_at, b.suspended_at,
                b.suspension_reason, b.suspension_note
         FROM bots b
         JOIN bot_environments e ON e.bot_id = b.id AND e.slug = 'production'
         WHERE b.owner_id = $1 ORDER BY b.created_at"#,
        user.id,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(bots.into_iter().map(BotSummary::from).collect()))
}

/// A bot as the dashboard lists it: the status is its production
/// environment's.
async fn bot_summary(
    db: impl PgExecutor<'_>,
    id: Uuid,
    owner_id: Uuid,
) -> Result<Option<BotSummaryRow>, sqlx::Error> {
    sqlx::query_as!(
        BotSummaryRow,
        r#"SELECT b.id, b.application_id, b.name, b.avatar, b.enabled, e.status, e.status_detail,
                  e.status_detail_fr,
                e.token_rejected_at IS NOT NULL AS "token_rejected!",
                b.presence_status, b.presence_activity_type, b.presence_activity_text,
                b.created_at, b.interactions_verified_at, b.suspended_at,
                b.suspension_reason, b.suspension_note
         FROM bots b
         JOIN bot_environments e ON e.bot_id = b.id AND e.slug = 'production'
         WHERE b.id = $1 AND b.owner_id = $2"#,
        id,
        owner_id,
    )
    .fetch_optional(db)
    .await
}

async fn get(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<Json<BotDetail>, ApiError> {
    let row = sqlx::query!(
        r#"SELECT b.id, b.application_id, b.name, b.avatar, b.enabled, e.status, e.status_detail,
                  e.status_detail_fr,
                  e.token_rejected_at IS NOT NULL AS "token_rejected!",
                  b.presence_status, b.presence_activity_type, b.presence_activity_text,
                  b.created_at, b.interactions_verified_at, b.suspended_at,
                  b.suspension_reason, b.suspension_note, b.workspace,
                  v.program AS "program?: DbJson<Program>",
                  latest.version AS "latest_version?",
                  CASE WHEN latest.workspace IS NULL THEN latest.program END
                    AS "unopened_program: DbJson<Program>",
                  CASE WHEN t.id IS NULL THEN e.deployed_version_id ELSE t.deployed_version_id END
                    = latest.id AS online
           FROM bots b
           JOIN bot_environments e ON e.bot_id = b.id AND e.slug = 'production'
           LEFT JOIN bot_environments t ON t.bot_id = b.id AND t.slug = 'test'
           LEFT JOIN bot_versions v ON v.id = e.deployed_version_id
           LEFT JOIN LATERAL (
             SELECT id, version, workspace, program FROM bot_versions
             WHERE bot_id = b.id ORDER BY version DESC LIMIT 1
           ) latest ON true
           WHERE b.id = $1 AND b.owner_id = $2"#,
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
            status_detail_fr: row.status_detail_fr,
            token_rejected: row.token_rejected,
            presence: BotPresence {
                status: row.presence_status,
                activity_type: row.presence_activity_type,
                activity_text: row.presence_activity_text,
            },
            created_at: row.created_at,
            interactions_verified_at: row.interactions_verified_at,
            suspension: Suspension::from_columns(
                row.suspended_at,
                row.suspension_reason.as_deref(),
                row.suspension_note,
            ),
        },
        workspace: row.workspace,
        program_version: PROGRAM_VERSION,
        program: row.program.map(|program| program.0).unwrap_or_default(),
        latest_version: row.latest_version,
        unopened_version: row.unopened_program.map(|program| UnopenedVersion {
            program: program.0,
            online: row.online.unwrap_or_default(),
        }),
    }))
}

#[derive(Deserialize)]
struct TokenBody {
    token: String,
}

struct VerifiedBotToken {
    token: String,
    application_id: String,
    interaction_public_key: String,
    name: String,
    avatar: Option<String>,
}

fn sanitize_token(raw: &str) -> Result<String, ApiError> {
    let token = raw.trim();
    let token = token
        .strip_prefix("Bot ")
        .unwrap_or(token)
        .trim()
        .to_owned();
    if token.is_empty() || token.contains(char::is_whitespace) {
        return Err(ApiError::BadRequest(Bilingual::new(
            "paste the bot token from the Discord developer portal",
            "collez le token du bot depuis le portail développeur Discord",
        )));
    }
    Ok(token)
}

async fn verify_bot_token(raw: &str) -> Result<VerifiedBotToken, ApiError> {
    let token = sanitize_token(raw)?;
    let http = bot_client(&token);
    let (bot_user, application) =
        tokio::join!(http.current_user(), http.current_user_application());
    let invalid_token = |error: twilight_http::Error| {
        if is_unauthorized(&error) {
            ApiError::BadRequest(Bilingual::new(
                "Discord rejected this token. Reset it in the developer portal (Bot page) and paste the new one.",
                "Discord a refusé ce token. Réinitialisez-le dans le portail développeur (page Bot) et collez le nouveau.",
            ))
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

    Ok(VerifiedBotToken {
        token,
        application_id: application.id.to_string(),
        interaction_public_key: application.verify_key,
        name: bot_user.global_name.unwrap_or(bot_user.name),
        avatar: bot_user.avatar.map(|hash| hash.to_string()),
    })
}

async fn create(
    State(state): State<AppState>,
    user: CurrentUser,
    Json(body): Json<TokenBody>,
) -> Result<(StatusCode, Json<BotSummary>), ApiError> {
    // New bots start on Free; paid bots do not count against the Free bots.
    if plans::free_bot_count(&state.db, user.id).await? >= FREE_BOTS_PER_ACCOUNT {
        return Err(ApiError::PlanRequired {
            message: Bilingual::new(
                format!(
                    "an account hosts up to {FREE_BOTS_PER_ACCOUNT} Free bots: upgrade one of them to add another"
                ),
                format!(
                    "un compte héberge jusqu'à {FREE_BOTS_PER_ACCOUNT} bots Free : passez l'un d'eux à une offre payante pour en ajouter un autre"
                ),
            ),
            plan: Plan::Nano,
            location: None,
        });
    }

    let verified = verify_bot_token(&body.token).await?;
    let id = Uuid::new_v4();
    let sealed = state.cipher.seal(id, &verified.token)?;
    let inserted = insert_bot(&state.db, id, user.id, &verified, &sealed).await?;

    // Disblock owns the bot's slash commands from now on.
    state.runtime.start(id, true).await.map_err(runtime_error)?;
    state.posthog.capture(
        "bot_created",
        user.id,
        serde_json::json!({
            "bot_id": id,
            "application_id": verified.application_id,
        }),
    );
    Ok((StatusCode::CREATED, Json(BotSummary::from(inserted))))
}

/// Store a new bot, its initial version and its production environment in one
/// transaction: the runtime runs environments, which hold the token, the
/// interaction key and the status, so a bot without one could never go live.
///
/// The environment reuses the bot's id, so the token sealed for the bot opens
/// for the environment too.
async fn insert_bot(
    db: &PgPool,
    id: Uuid,
    owner_id: Uuid,
    verified: &VerifiedBotToken,
    sealed: &Sealed,
) -> Result<BotSummaryRow, ApiError> {
    let mut tx = db.begin().await?;
    sqlx::query!(
        "INSERT INTO bots (id, owner_id, application_id, name, avatar)
         VALUES ($1, $2, $3, $4, $5)",
        id,
        owner_id,
        verified.application_id,
        verified.name,
        verified.avatar,
    )
    .execute(&mut *tx)
    .await
    .map_err(|error| match &error {
        sqlx::Error::Database(db) if db.is_unique_violation() => {
            ApiError::Conflict(Bilingual::new(
                "this bot is already hosted on Disblock",
                "ce bot est déjà hébergé sur Disblock",
            ))
        }
        _ => ApiError::Database(error),
    })?;
    // Environments are the runtime unit. New bots therefore receive the same
    // production snapshot the migration creates for existing bots.
    let version_id = sqlx::query_scalar!(
        "INSERT INTO bot_versions (bot_id, version, summary, handler_count, subflow_count, workspace, program)
         SELECT id, 1, 'Initial production snapshot', 0, 0, workspace, $2
         FROM bots WHERE id = $1
         RETURNING id",
        id,
        DbJson(Program::default()) as _,
    )
    .fetch_one(&mut *tx)
    .await?;
    sqlx::query!(
        "INSERT INTO bot_environments
            (id, bot_id, slug, application_id, token_nonce, token_ciphertext,
             interaction_public_key, deployed_version_id, status, status_detail)
         VALUES ($1, $1, 'production', $2, $3, $4, $5, $6, 'stopped', NULL)",
        id,
        verified.application_id,
        sealed.nonce,
        sealed.ciphertext,
        verified.interaction_public_key,
        version_id,
    )
    .execute(&mut *tx)
    .await?;
    let inserted = bot_summary(&mut *tx, id, owner_id)
        .await?
        .expect("the bot was inserted in this transaction");
    tx.commit().await?;
    Ok(inserted)
}

async fn replace_token(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Json(body): Json<TokenBody>,
) -> Result<Json<BotSummary>, ApiError> {
    let existing = sqlx::query!(
        "SELECT application_id, enabled FROM bots WHERE id = $1 AND owner_id = $2",
        id,
        user.id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(ApiError::NotFound)?;

    let verified = verify_bot_token(&body.token).await?;
    if verified.application_id != existing.application_id {
        return Err(ApiError::BadRequest(Bilingual::new(
            "This token belongs to a different Discord application. Paste a reset token for this bot, or add the other bot from the dashboard.",
            "Ce token appartient à une autre application Discord. Collez un token réinitialisé pour ce bot, ou ajoutez l'autre bot depuis le tableau de bord.",
        )));
    }

    // The production environment shares the bot's id, so the token is sealed
    // for both.
    let sealed = state.cipher.seal(id, &verified.token)?;
    let mut tx = state.db.begin().await?;
    sqlx::query!(
        "UPDATE bots SET name = $3, avatar = $4, updated_at = now()
         WHERE id = $1 AND owner_id = $2",
        id,
        user.id,
        verified.name,
        verified.avatar,
    )
    .execute(&mut *tx)
    .await?;
    sqlx::query!(
        "UPDATE bot_environments
         SET token_nonce = $2, token_ciphertext = $3, interaction_public_key = $4,
             token_rejected_at = NULL, updated_at = now()
         WHERE id = $1 AND slug = 'production'",
        id,
        sealed.nonce,
        sealed.ciphertext,
        verified.interaction_public_key,
    )
    .execute(&mut *tx)
    .await?;
    let updated = bot_summary(&mut *tx, id, user.id)
        .await?
        .ok_or(ApiError::NotFound)?;
    tx.commit().await?;

    if existing.enabled {
        state.runtime.start(id, true).await.map_err(runtime_error)?;
    }

    Ok(Json(BotSummary::from(updated)))
}

async fn update_presence(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Json(body): Json<BotPresence>,
) -> Result<Json<BotSummary>, ApiError> {
    let presence = body.validated().map_err(ApiError::BadRequest)?;
    BotPlan::load(&state.db, id, Some(user.id))
        .await?
        .ok_or(ApiError::NotFound)?
        .check_presence()?;
    sqlx::query!(
        "UPDATE bots
         SET presence_status = $3,
             presence_activity_type = $4,
             presence_activity_text = $5,
             updated_at = now()
         WHERE id = $1 AND owner_id = $2",
        id,
        user.id,
        presence.status,
        presence.activity_type,
        presence.activity_text,
    )
    .execute(&state.db)
    .await?;
    let updated = bot_summary(&state.db, id, user.id)
        .await?
        .ok_or(ApiError::NotFound)?;

    state
        .runtime
        .update_presence(id)
        .await
        .map_err(runtime_error)?;
    Ok(Json(BotSummary::from(updated)))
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
    let suspended = sqlx::query_scalar!(
        r#"SELECT suspended_at IS NOT NULL AS "suspended!" FROM bots
           WHERE id = $1 AND owner_id = $2"#,
        id,
        user.id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(ApiError::NotFound)?;
    if body.enabled && suspended {
        return Err(ApiError::Conflict(Bilingual::new(
            "this bot is suspended: resume it before turning it on",
            "ce bot est suspendu : réactivez-le avant de l'allumer",
        )));
    }
    sqlx::query!(
        "UPDATE bots SET enabled = $3, updated_at = now() WHERE id = $1 AND owner_id = $2",
        id,
        user.id,
        body.enabled,
    )
    .execute(&state.db)
    .await?;

    if body.enabled {
        state
            .runtime
            .start_bot(id, true)
            .await
            .map_err(runtime_error)?;
    } else {
        state.runtime.stop_bot(id).await;
    }
    Ok(StatusCode::NO_CONTENT)
}

/// Lift a suspension for running over the per-minute limit, once the owner
/// has fixed the loop. Only an admin lifts an admin's suspension.
async fn resume(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let row = sqlx::query!(
        "SELECT enabled, suspension_reason FROM bots WHERE id = $1 AND owner_id = $2",
        id,
        user.id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(ApiError::NotFound)?;
    owner_may_resume(row.suspension_reason.as_deref())?;
    guards::resume(&state.db, id).await?;
    if row.enabled {
        state
            .runtime
            .start_bot(id, true)
            .await
            .map_err(runtime_error)?;
    }
    Ok(StatusCode::NO_CONTENT)
}

/// An owner lifts a suspension for running over the per-minute limit, not an
/// admin's.
fn owner_may_resume(reason: Option<&str>) -> Result<(), ApiError> {
    match reason {
        None => Err(ApiError::Conflict(Bilingual::new(
            "this bot is not suspended",
            "ce bot n'est pas suspendu",
        ))),
        Some("rate_limit") => Ok(()),
        Some(_) => Err(ApiError::Conflict(Bilingual::new(
            "Disblock suspended this bot: contact support to resume it",
            "Disblock a suspendu ce bot : contactez le support pour le réactiver",
        ))),
    }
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

    state.runtime.stop_bot(id).await;
    if let Err(error) = state.runtime.clear_commands(id).await {
        tracing::warn!(bot = %id, %error, "could not remove slash commands of a deleted bot");
    }
    sqlx::query!("DELETE FROM bots WHERE id = $1", id)
        .execute(&state.db)
        .await?;
    state.runtime.interaction_keys().invalidate();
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
    Query(query): Query<EnvironmentQuery>,
) -> Result<Json<BotResources>, ApiError> {
    let environment_id = environment_id(&state.db, id, user.id, query.slug()).await?;
    let resources = state
        .runtime
        .fetch_resources(environment_id)
        .await
        .map_err(runtime_error)?;
    Ok(Json(resources))
}

/// Capability registry and the bot's currently available privileged intents.
async fn capabilities(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<Json<BotCapabilities>, ApiError> {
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
    let registry = serde_json::from_str(CAPABILITY_REGISTRY_JSON)
        .expect("checked-in Discord capability registry is valid JSON");
    Ok(Json(BotCapabilities {
        program_version: PROGRAM_VERSION,
        registry,
        intents,
    }))
}

#[derive(Serialize)]
struct BotCapabilities {
    program_version: u8,
    registry: serde_json::Value,
    intents: BotIntents,
}

#[derive(Deserialize)]
struct SaveProgram {
    version: u8,
    workspace: serde_json::Value,
    program: Program,
    #[serde(default)]
    source_template: Option<String>,
    /// The version the blocks were opened from; saving over a later one fails.
    #[serde(default)]
    base_version: Option<i32>,
}

fn sanitize_template_slug(raw: Option<&str>) -> Option<String> {
    let trimmed = raw?.trim().to_ascii_lowercase();
    if trimmed.is_empty()
        || trimmed.len() > 64
        || !trimmed.bytes().all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_' || byte == b'-'
        })
    {
        return None;
    }
    Some(trimmed)
}

#[derive(Debug, Serialize)]
pub struct BotVersionSummary {
    id: i64,
    pub version: i32,
    pub summary: String,
    handler_count: i32,
    subflow_count: i32,
    /// Not when it was saved through the public API.
    has_blocks: bool,
    #[serde(with = "time::serde::rfc3339")]
    pub created_at: OffsetDateTime,
}

#[derive(Serialize)]
struct BotVersionDetail {
    #[serde(flatten)]
    summary: BotVersionSummary,
    workspace: Option<serde_json::Value>,
    program: Program,
}

/// The blocks the editor made for a version that has none.
#[derive(Deserialize)]
struct RestoreVersion {
    workspace: serde_json::Map<String, serde_json::Value>,
}

#[derive(Serialize)]
struct RestoredProgram {
    workspace: Option<serde_json::Value>,
    program: Program,
    version: BotVersionSummary,
    /// The environment the restored version was deployed to.
    environment: &'static str,
}

#[derive(Serialize)]
struct SavedProgram {
    /// The environment the saved version was deployed to.
    environment: &'static str,
    version: i32,
}

#[derive(Deserialize)]
struct DeployVersion {
    version_id: i64,
}

#[derive(Deserialize)]
struct RollbackDeployment {
    deployment_id: i64,
}

#[derive(Serialize)]
struct EnvironmentSummary {
    id: Uuid,
    slug: String,
    application_id: String,
    deployed_version_id: Option<i64>,
    /// The number the owner sees for `deployed_version_id`.
    deployed_version: Option<i32>,
    status: String,
    status_detail: Option<String>,
    status_detail_fr: Option<String>,
    /// Discord refuses the environment's token: the owner has to replace it.
    token_rejected: bool,
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
}

async fn configure_test_environment(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(bot_id): Path<Uuid>,
    Json(body): Json<TokenBody>,
) -> Result<Json<EnvironmentSummary>, ApiError> {
    let production_application_id = sqlx::query_scalar!(
        "SELECT application_id FROM bots WHERE id = $1 AND owner_id = $2",
        bot_id,
        user.id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(ApiError::NotFound)?;
    let verified = verify_bot_token(&body.token).await?;
    if verified.application_id == production_application_id {
        return Err(ApiError::BadRequest(Bilingual::new(
            "Use a dedicated Discord application for test. The production application cannot also be the isolated test environment.",
            "Utilisez une application Discord dédiée aux tests. L'application de production ne peut pas servir aussi d'environnement de test isolé.",
        )));
    }

    let environment_id = sqlx::query_scalar!(
        "SELECT id FROM bot_environments WHERE bot_id = $1 AND slug = 'test'",
        bot_id,
    )
    .fetch_optional(&state.db)
    .await?
    .unwrap_or_else(Uuid::new_v4);
    let sealed = state.cipher.seal(environment_id, &verified.token)?;
    let environment = sqlx::query_as!(
        EnvironmentSummary,
        r#"WITH upserted AS (
             INSERT INTO bot_environments
                 (id, bot_id, slug, application_id, token_nonce, token_ciphertext,
                  interaction_public_key)
             VALUES ($1, $2, 'test', $3, $4, $5, $6)
             ON CONFLICT (bot_id, slug) DO UPDATE
             SET application_id = EXCLUDED.application_id,
                 token_nonce = EXCLUDED.token_nonce,
                 token_ciphertext = EXCLUDED.token_ciphertext,
                 interaction_public_key = EXCLUDED.interaction_public_key,
                 status = 'stopped', status_detail = NULL, status_detail_fr = NULL,
                 token_rejected_at = NULL,
                 updated_at = now()
             RETURNING id, slug, application_id, deployed_version_id, status, status_detail,
                       status_detail_fr,
                       token_rejected_at, updated_at
           )
           SELECT u.id AS "id!", u.slug AS "slug!", u.application_id AS "application_id!",
                  u.deployed_version_id, v.version AS "deployed_version?",
                  u.status AS "status!", u.status_detail, u.status_detail_fr,
                  u.token_rejected_at IS NOT NULL AS "token_rejected!",
                  u.updated_at AS "updated_at!"
           FROM upserted u LEFT JOIN bot_versions v ON v.id = u.deployed_version_id"#,
        environment_id,
        bot_id,
        verified.application_id,
        sealed.nonce,
        sealed.ciphertext,
        verified.interaction_public_key,
    )
    .fetch_one(&state.db)
    .await?;
    // A running test environment still holds the previous application's
    // token: run the new one, or stop it.
    let runs = environment.deployed_version_id.is_some()
        && sqlx::query_scalar!("SELECT enabled FROM bots WHERE id = $1", bot_id)
            .fetch_one(&state.db)
            .await?;
    if runs {
        state
            .runtime
            .start(environment.id, true)
            .await
            .map_err(runtime_error)?;
    } else {
        state.runtime.stop(environment.id).await;
    }
    Ok(Json(environment))
}

/// Disconnect the test application and delete what the environment held. Saves
/// go to production from then on.
async fn remove_test_environment(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(bot_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    remove_test(&state, user.id, bot_id).await
}

async fn remove_test(
    state: &AppState,
    owner_id: Uuid,
    bot_id: Uuid,
) -> Result<StatusCode, ApiError> {
    let environment_id = environment_id(&state.db, bot_id, owner_id, "test").await?;
    // A deployment under way ends first: it would start the bot again.
    let mut locked = state.environments.lock(&state.db, environment_id).await?;
    state.runtime.stop(environment_id).await;
    // A token Discord refuses, or an application deleted there, must not keep
    // the environment here.
    if let Err(error) = state
        .runtime
        .clear_environment_commands(environment_id)
        .await
    {
        tracing::warn!(bot = %bot_id, environment = %environment_id, %error, "could not remove the commands of a removed test environment");
    }
    let removed = sqlx::query!("DELETE FROM bot_environments WHERE id = $1", environment_id)
        .execute(&mut *locked.tx)
        .await?
        .rows_affected();
    locked.tx.commit().await?;
    state.runtime.interaction_keys().invalidate();
    if removed == 0 {
        return Err(ApiError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize)]
struct DeploymentSummary {
    id: i64,
    /// `None` once history retention pruned the version this deployment shipped.
    version_id: Option<i64>,
    /// The number the owner sees for `version_id`.
    version: Option<i32>,
    deployed_by: Option<Uuid>,
    outcome: String,
    detail: Option<String>,
    detail_fr: Option<String>,
    discord_payload: serde_json::Value,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

#[derive(Serialize)]
struct EnvironmentCommand {
    discord_command_id: String,
    guild_id: Option<String>,
    name: String,
    kind: String,
    scope: String,
    command_payload: serde_json::Value,
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
}

async fn list_environments(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<EnvironmentSummary>>, ApiError> {
    let environments = sqlx::query_as!(
        EnvironmentSummary,
        r#"SELECT e.id, e.slug, e.application_id, e.deployed_version_id,
                  v.version AS "deployed_version?", e.status, e.status_detail,
                  e.status_detail_fr,
                  e.token_rejected_at IS NOT NULL AS "token_rejected!", e.updated_at
           FROM bot_environments e
           JOIN bots b ON b.id = e.bot_id
           LEFT JOIN bot_versions v ON v.id = e.deployed_version_id
           WHERE e.bot_id = $1 AND b.owner_id = $2 ORDER BY e.slug"#,
        id,
        user.id,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(environments))
}

/// The environment whose data a request reads or changes: production unless
/// the query names another.
#[derive(Deserialize)]
struct EnvironmentQuery {
    environment: Option<String>,
}

impl EnvironmentQuery {
    fn slug(&self) -> &str {
        self.environment.as_deref().unwrap_or("production")
    }
}

pub async fn environment_id(
    db: &PgPool,
    bot_id: Uuid,
    owner_id: Uuid,
    slug: &str,
) -> Result<Uuid, ApiError> {
    sqlx::query_scalar!(
        "SELECT e.id FROM bot_environments e JOIN bots b ON b.id = e.bot_id
         WHERE e.bot_id = $1 AND b.owner_id = $2 AND e.slug = $3",
        bot_id,
        owner_id,
        slug,
    )
    .fetch_optional(db)
    .await?
    .ok_or(ApiError::NotFound)
}

async fn list_deployments(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((id, slug)): Path<(Uuid, String)>,
) -> Result<Json<Vec<DeploymentSummary>>, ApiError> {
    let environment_id = environment_id(&state.db, id, user.id, &slug).await?;
    let deployments = sqlx::query_as!(
        DeploymentSummary,
        r#"SELECT d.id, d.version_id, v.version AS "version?", d.deployed_by, d.outcome,
                  d.detail, d.detail_fr, d.discord_payload, d.created_at
           FROM bot_deployments d LEFT JOIN bot_versions v ON v.id = d.version_id
           WHERE d.environment_id = $1 ORDER BY d.created_at DESC"#,
        environment_id,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(deployments))
}

async fn list_environment_commands(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((id, slug)): Path<(Uuid, String)>,
) -> Result<Json<Vec<EnvironmentCommand>>, ApiError> {
    let environment_id = environment_id(&state.db, id, user.id, &slug).await?;
    let commands = sqlx::query_as!(
        EnvironmentCommand,
        "SELECT discord_command_id, guild_id, name, kind, scope, command_payload, updated_at
         FROM environment_commands WHERE environment_id = $1 ORDER BY scope, guild_id, name",
        environment_id,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(commands))
}

async fn deploy_version(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((bot_id, slug)): Path<(Uuid, String)>,
    Json(body): Json<DeployVersion>,
) -> Result<StatusCode, ApiError> {
    deploy_version_id(&state, user.id, bot_id, &slug, body.version_id).await
}

async fn rollback_deployment(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((bot_id, slug)): Path<(Uuid, String)>,
    Json(body): Json<RollbackDeployment>,
) -> Result<StatusCode, ApiError> {
    let environment_id = environment_id(&state.db, bot_id, user.id, &slug).await?;
    let version_id = sqlx::query_scalar!(
        r#"SELECT version_id AS "version_id!" FROM bot_deployments
           WHERE id = $1 AND environment_id = $2 AND outcome = 'succeeded'
             AND version_id IS NOT NULL"#,
        body.deployment_id,
        environment_id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(ApiError::NotFound)?;
    deploy_version_id(&state, user.id, bot_id, &slug, version_id).await
}

async fn promote_test(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(bot_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let test_id = environment_id(&state.db, bot_id, user.id, "test").await?;
    let version_id = sqlx::query_scalar!(
        "SELECT deployed_version_id FROM bot_environments WHERE id = $1",
        test_id,
    )
    .fetch_one(&state.db)
    .await?
    .ok_or_else(|| {
        ApiError::Conflict(Bilingual::new(
            "test has no deployed version to promote",
            "l'environnement de test n'a pas de version déployée à promouvoir",
        ))
    })?;
    deploy_version_id(&state, user.id, bot_id, "production", version_id).await
}

/// Deploy a version to one environment.
///
/// The environment's advisory lock queues deployments instead of letting
/// them interleave. The runtime applies the version first; only then does one
/// transaction record it as deployed together with its deployment, so the
/// recorded version is always the one that runs. A version the runtime refuses
/// leaves the environment as it was and records a failed deployment. A row
/// lock would deadlock here: the runtime writes the environment's status while
/// it applies the version.
pub async fn deploy_version_id(
    state: &AppState,
    owner_id: Uuid,
    bot_id: Uuid,
    slug: &str,
    version_id: i64,
) -> Result<StatusCode, ApiError> {
    let environment_id = environment_id(&state.db, bot_id, owner_id, slug).await?;
    let mut locked = state.environments.lock(&state.db, environment_id).await?;
    // Holding the version keeps history retention from pruning it mid-deploy.
    let program = sqlx::query_scalar!(
        r#"SELECT program AS "program: DbJson<Program>" FROM bot_versions
           WHERE id = $1 AND bot_id = $2 FOR SHARE"#,
        version_id,
        bot_id,
    )
    .fetch_optional(&mut *locked.tx)
    .await?
    .ok_or(ApiError::NotFound)?
    .0;
    validate_program_for_bot(state, bot_id, owner_id, &program).await?;
    let payload = match state
        .runtime
        .command_payload(environment_id, &program)
        .await
    {
        Ok(payload) => payload,
        // Commands the version cannot register where they are targeted.
        Err(error) => {
            record_deployment(
                &mut locked.tx,
                environment_id,
                version_id,
                owner_id,
                Err(&error.bilingual()),
                &serde_json::json!({}),
            )
            .await?;
            locked.tx.commit().await?;
            return Err(runtime_error(error));
        }
    };
    let enabled = sqlx::query_scalar!("SELECT enabled FROM bots WHERE id = $1", bot_id)
        .fetch_one(&mut *locked.tx)
        .await?;

    if let Err(error) = state
        .runtime
        .apply_version(environment_id, enabled, version_id)
        .await
    {
        record_deployment(
            &mut locked.tx,
            environment_id,
            version_id,
            owner_id,
            Err(&error.bilingual()),
            &payload,
        )
        .await?;
        locked.tx.commit().await?;
        return Err(runtime_error(error));
    }

    let recorded = async {
        sqlx::query!(
            "UPDATE bot_environments SET deployed_version_id = $2, updated_at = now()
             WHERE id = $1",
            environment_id,
            version_id,
        )
        .execute(&mut *locked.tx)
        .await?;
        record_deployment(
            &mut locked.tx,
            environment_id,
            version_id,
            owner_id,
            Ok(()),
            &payload,
        )
        .await?;
        locked.tx.commit().await
    }
    .await;
    if let Err(error) = recorded {
        // The runtime runs a version the database does not record: put the
        // recorded one back.
        if let Err(restore) = state.runtime.apply_program(environment_id, enabled).await {
            tracing::error!(
                environment = %environment_id,
                error = %restore,
                "could not restore the deployed version after a failed deployment record"
            );
        }
        return Err(error.into());
    }
    Ok(StatusCode::NO_CONTENT)
}

/// Where one command of the deployed version is registered.
#[derive(Debug, Serialize, PartialEq, Eq)]
struct CommandTargets {
    kind: &'static str,
    name: String,
    /// Whether Discord accepts the command as a server command: only commands
    /// limited to servers and to server installations can target servers.
    targetable: bool,
    /// Servers the command is registered in; empty when it is global.
    guild_ids: Vec<String>,
}

#[derive(Deserialize)]
struct CommandTargetsBody {
    targets: Vec<CommandTargetsInput>,
}

#[derive(Deserialize)]
struct CommandTargetsInput {
    kind: String,
    name: String,
    guild_ids: Vec<String>,
}

/// The program an environment runs, if it has deployed one.
async fn deployed_program(
    executor: impl PgExecutor<'_>,
    environment_id: Uuid,
) -> Result<Option<Program>, sqlx::Error> {
    sqlx::query_scalar!(
        r#"SELECT v.program AS "program: DbJson<Program>"
           FROM bot_environments e JOIN bot_versions v ON v.id = e.deployed_version_id
           WHERE e.id = $1"#,
        environment_id,
    )
    .fetch_optional(executor)
    .await
    .map(|program| program.map(|program| program.0))
}

/// Each command of the deployed version with the servers it targets.
fn describe_targets(registered: &[Command], targets: &GuildTargets) -> Vec<CommandTargets> {
    registered
        .iter()
        .map(|command| CommandTargets {
            kind: commands::kind_slug(command.kind),
            name: command.name.clone(),
            targetable: commands::is_guild_only(command),
            guild_ids: targets
                .get(&CommandKey::from_command(command))
                .map(|guilds| guilds.iter().map(ToString::to_string).collect())
                .unwrap_or_default(),
        })
        .collect()
}

/// A Discord server id, as the targets table admits it.
fn parse_snowflake(raw: &str) -> Option<Id<GuildMarker>> {
    let raw = raw.trim();
    if !(17..=20).contains(&raw.len())
        || raw.starts_with('0')
        || !raw.bytes().all(|byte| byte.is_ascii_digit())
    {
        return None;
    }
    raw.parse().ok().and_then(Id::new_checked)
}

pub fn server_id(raw: &str) -> Result<Id<GuildMarker>, ApiError> {
    parse_snowflake(raw).ok_or_else(|| {
        ApiError::BadRequest(Bilingual::new(
            format!("`{raw}` is not a Discord server id"),
            format!("`{raw}` n'est pas un ID de serveur Discord"),
        ))
    })
}

/// Check requested targets against the deployed commands: every command must
/// exist, be listed once, and be one Discord accepts as a server command.
fn parse_targets(
    inputs: &[CommandTargetsInput],
    registered: &[Command],
) -> Result<GuildTargets, ApiError> {
    let mut targets = GuildTargets::new();
    for input in inputs {
        let kind = commands::parse_kind(&input.kind).ok_or_else(|| {
            ApiError::BadRequest(Bilingual::new(
                format!("`{}` is not a command type", input.kind),
                format!("`{}` n'est pas un type de commande", input.kind),
            ))
        })?;
        let key = CommandKey {
            kind,
            name: input.name.clone(),
        };
        if !registered
            .iter()
            .any(|command| CommandKey::from_command(command) == key)
        {
            return Err(ApiError::BadRequest(Bilingual::new(
                format!("`{}` is not a command of the deployed version", input.name),
                format!(
                    "`{}` n'est pas une commande de la version déployée",
                    input.name
                ),
            )));
        }
        let mut guilds = input
            .guild_ids
            .iter()
            .map(|raw| server_id(raw))
            .collect::<Result<Vec<_>, _>>()?;
        guilds.sort_unstable();
        guilds.dedup();
        if targets.insert(key, guilds).is_some() {
            return Err(ApiError::BadRequest(Bilingual::new(
                format!("`{}` is listed more than once", input.name),
                format!("`{}` apparaît plusieurs fois", input.name),
            )));
        }
    }
    targets.retain(|_, guilds| !guilds.is_empty());
    commands::partition(registered.to_vec(), &targets)
        .map_err(|error| ApiError::BadRequest(error.bilingual()))?;
    Ok(targets)
}

async fn list_command_targets(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((id, slug)): Path<(Uuid, String)>,
) -> Result<Json<Vec<CommandTargets>>, ApiError> {
    let environment_id = environment_id(&state.db, id, user.id, &slug).await?;
    let Some(program) = deployed_program(&state.db, environment_id).await? else {
        return Ok(Json(Vec::new()));
    };
    let registered = program_commands(&program).map_err(runtime_error)?;
    let targets = load_guild_targets(&state.db, environment_id).await?;
    Ok(Json(describe_targets(&registered, &targets)))
}

/// Replace the servers the deployed commands target, then register them.
///
/// Like a deployment, the runtime registers the commands first and the
/// targets are stored only once Discord accepted them, under the
/// environment's lock. Targets of commands the deployed version does not have
/// are kept, so they apply again if a later version brings the command back.
async fn set_command_targets(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((bot_id, slug)): Path<(Uuid, String)>,
    Json(body): Json<CommandTargetsBody>,
) -> Result<Json<Vec<CommandTargets>>, ApiError> {
    let environment_id = environment_id(&state.db, bot_id, user.id, &slug).await?;
    let mut locked = state.environments.lock(&state.db, environment_id).await?;
    let program = deployed_program(&mut *locked.tx, environment_id)
        .await?
        .ok_or_else(|| {
            ApiError::Conflict(Bilingual::new(
                "deploy a version to this environment before targeting servers",
                "déployez une version dans cet environnement avant de choisir des serveurs",
            ))
        })?;
    let registered = program_commands(&program).map_err(runtime_error)?;
    let targets = parse_targets(&body.targets, &registered)?;
    let enabled = sqlx::query_scalar!("SELECT enabled FROM bots WHERE id = $1", bot_id)
        .fetch_one(&mut *locked.tx)
        .await?;

    state
        .runtime
        .apply_guild_targets(environment_id, enabled, targets.clone())
        .await
        .map_err(runtime_error)?;

    let stored = async {
        let (kinds, names): (Vec<&str>, Vec<String>) = registered
            .iter()
            .map(|command| (commands::kind_slug(command.kind), command.name.clone()))
            .unzip();
        sqlx::query!(
            "DELETE FROM environment_command_guild_targets
             WHERE environment_id = $1
               AND (command_kind, command_name) IN (
                 SELECT * FROM unnest($2::text[], $3::text[])
               )",
            environment_id,
            &kinds as &[&str],
            &names,
        )
        .execute(&mut *locked.tx)
        .await?;
        for (key, guilds) in &targets {
            let guild_ids: Vec<String> = guilds.iter().map(ToString::to_string).collect();
            sqlx::query!(
                "INSERT INTO environment_command_guild_targets
                    (environment_id, command_kind, command_name, guild_id)
                 SELECT $1, $2, $3, unnest($4::text[])",
                environment_id,
                commands::kind_slug(key.kind),
                key.name,
                &guild_ids,
            )
            .execute(&mut *locked.tx)
            .await?;
        }
        locked.tx.commit().await
    }
    .await;
    if let Err(error) = stored {
        // Discord has targets the database does not record: put the recorded
        // ones back.
        if let Err(restore) = state.runtime.apply_program(environment_id, enabled).await {
            tracing::error!(
                environment = %environment_id,
                error = %restore,
                "could not restore the recorded command targets"
            );
        }
        return Err(error.into());
    }
    Ok(Json(describe_targets(&registered, &targets)))
}

/// Where an environment's Discord application can be installed, next to what
/// its deployed commands need.
#[derive(Debug, Serialize, PartialEq, Eq)]
struct EnvironmentInstallation {
    application: Installation,
    required: Installation,
}

/// What the environment's deployed commands need the application to accept.
async fn required_installation(
    executor: impl PgExecutor<'_>,
    environment_id: Uuid,
) -> Result<Installation, ApiError> {
    Ok(match deployed_program(executor, environment_id).await? {
        Some(program) => {
            Installation::required_by(&program_commands(&program).map_err(runtime_error)?)
        }
        None => Installation::default(),
    })
}

/// Refuse settings that Discord would reject or that would stop the deployed
/// commands from registering.
fn check_wanted_installation(wanted: Installation, required: Installation) -> Result<(), ApiError> {
    if !wanted.guild_install && !wanted.user_install {
        return Err(ApiError::BadRequest(Bilingual::new(
            "a Discord application must allow at least one installation context",
            "une application Discord doit autoriser au moins un contexte d'installation",
        )));
    }
    if required.user_install && !wanted.user_install {
        return Err(ApiError::Conflict(Bilingual::new(
            "the live version has commands installed by users: deploy a version without them before turning user installation off",
            "la version en ligne a des commandes installées par des utilisateurs : déployez une version sans elles avant de désactiver l'installation par utilisateur",
        )));
    }
    if required.guild_install && !wanted.guild_install {
        return Err(ApiError::Conflict(Bilingual::new(
            "the live version has commands installed in servers: deploy a version without them before turning server installation off",
            "la version en ligne a des commandes installées dans des serveurs : déployez une version sans elles avant de désactiver l'installation par serveur",
        )));
    }
    Ok(())
}

async fn get_installation(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((id, slug)): Path<(Uuid, String)>,
) -> Result<Json<EnvironmentInstallation>, ApiError> {
    let environment_id = environment_id(&state.db, id, user.id, &slug).await?;
    let required = required_installation(&state.db, environment_id).await?;
    let application = state
        .runtime
        .fetch_installation(environment_id)
        .await
        .map_err(runtime_error)?;
    Ok(Json(EnvironmentInstallation {
        application,
        required,
    }))
}

/// Change where the environment's Discord application can be installed.
/// The environment's lock keeps a deployment from checking the settings
/// while they change.
async fn set_installation(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((id, slug)): Path<(Uuid, String)>,
    Json(wanted): Json<Installation>,
) -> Result<Json<EnvironmentInstallation>, ApiError> {
    let environment_id = environment_id(&state.db, id, user.id, &slug).await?;
    let mut locked = state.environments.lock(&state.db, environment_id).await?;
    let required = required_installation(&mut *locked.tx, environment_id).await?;
    check_wanted_installation(wanted, required)?;
    let application = state
        .runtime
        .set_installation(environment_id, wanted)
        .await
        .map_err(runtime_error)?;
    locked.tx.commit().await?;
    Ok(Json(EnvironmentInstallation {
        application,
        required,
    }))
}

async fn record_deployment(
    tx: &mut Transaction<'_, Postgres>,
    environment_id: Uuid,
    version_id: i64,
    deployed_by: Uuid,
    result: Result<(), &Bilingual>,
    payload: &serde_json::Value,
) -> Result<(), sqlx::Error> {
    let (outcome, detail) = match result {
        Ok(()) => ("succeeded", None),
        Err(detail) => ("failed", Some(detail)),
    };
    sqlx::query!(
        "INSERT INTO bot_deployments
            (environment_id, version_id, deployed_by, outcome, detail, detail_fr, discord_payload)
         VALUES ($1, $2, $3, $4, $5, $6, $7)",
        environment_id,
        version_id,
        deployed_by,
        outcome,
        detail.map(|detail| &detail.en),
        detail.map(|detail| &detail.fr),
        payload,
    )
    .execute(&mut **tx)
    .await?;
    events::deployment(
        tx,
        environment_id,
        version_id,
        result.map_err(|detail| detail.en.as_str()),
    )
    .await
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

/// Check a program before it is saved, and return the bot's plan.
pub async fn validate_program_for_bot(
    state: &AppState,
    bot_id: Uuid,
    owner_id: Uuid,
    program: &Program,
) -> Result<BotPlan, ApiError> {
    let compiled = program
        .compile_diagnosed()
        .map_err(|failure| ApiError::ProgramError {
            message: failure.error.bilingual(),
            location: failure.location,
        })?;

    let bot_plan = BotPlan::load(&state.db, bot_id, Some(owner_id))
        .await?
        .ok_or(ApiError::NotFound)?;
    bot_plan.check_program(program, &compiled, OffsetDateTime::now_utc())?;

    let needs = compiled.gateway_needs();
    if needs.members || needs.messages {
        let intents = state
            .runtime
            .fetch_intents(bot_id)
            .await
            .map_err(runtime_error)?;
        check_intents(program, needs, intents)?;
    }
    Ok(bot_plan)
}

struct ProgramSnapshot<'a> {
    /// Without blocks, the bot keeps its last ones and its draft.
    workspace: Option<&'a serde_json::Value>,
    program: &'a Program,
    summary: &'a str,
    max_versions: Option<i64>,
    source_template: Option<&'a str>,
    /// The version the program was made from, 0 for none. Saving fails when a
    /// later one exists; `None` skips the check.
    base_version: Option<i32>,
}

/// Save a program made outside the editor, and put it online nowhere.
pub async fn save_without_blocks(
    state: &AppState,
    bot_id: Uuid,
    owner_id: Uuid,
    program: &Program,
    base_version: i32,
) -> Result<BotVersionSummary, ApiError> {
    let bot_plan = validate_program_for_bot(state, bot_id, owner_id, program).await?;
    let (_, version) = persist_program_version(
        &state.db,
        bot_id,
        owner_id,
        ProgramSnapshot {
            workspace: None,
            program,
            summary: &summarize_program(program),
            max_versions: bot_plan.plan.limits().versions,
            source_template: None,
            base_version: Some(base_version),
        },
    )
    .await?;
    state.posthog.capture(
        "program_saved",
        owner_id,
        serde_json::json!({
            "bot_id": bot_id,
            "version": version.version,
            "handler_count": version.handler_count,
            "source": "api",
        }),
    );
    Ok(version)
}

async fn persist_program_version(
    db: &PgPool,
    bot_id: Uuid,
    owner_id: Uuid,
    snapshot: ProgramSnapshot<'_>,
) -> Result<(bool, BotVersionSummary), ApiError> {
    let mut tx = db.begin().await?;

    let enabled = sqlx::query_scalar!(
        "UPDATE bots
         SET workspace = COALESCE($3, workspace),
             source_template = COALESCE($4, source_template),
             updated_at = now()
         WHERE id = $1 AND owner_id = $2
         RETURNING enabled",
        bot_id,
        owner_id,
        snapshot.workspace,
        snapshot.source_template,
    )
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(ApiError::NotFound)?;

    // The bot's row, locked above, makes the saves of a bot follow each other.
    if let Some(base) = snapshot.base_version {
        let latest = sqlx::query_scalar!(
            r#"SELECT COALESCE(MAX(version), 0) AS "latest!" FROM bot_versions WHERE bot_id = $1"#,
            bot_id,
        )
        .fetch_one(&mut *tx)
        .await?;
        if latest != base {
            return Err(ApiError::VersionConflict { latest });
        }
    }

    // The saved blocks replace whatever was drafted before them.
    if snapshot.workspace.is_some() {
        sqlx::query!("DELETE FROM bot_drafts WHERE bot_id = $1", bot_id)
            .execute(&mut *tx)
            .await?;
    }

    let handler_count = i32::try_from(snapshot.program.handlers.len()).unwrap_or(i32::MAX);
    let subflow_count = i32::try_from(snapshot.program.subflows.len()).unwrap_or(i32::MAX);

    let version = sqlx::query_as!(
        BotVersionSummary,
        r#"INSERT INTO bot_versions (bot_id, version, summary, handler_count, subflow_count, workspace, program)
           SELECT $1, COALESCE(MAX(version), 0) + 1, $2, $3, $4, $5, $6
           FROM bot_versions
           WHERE bot_id = $1
           RETURNING id, version, summary, handler_count, subflow_count,
                     workspace IS NOT NULL AS "has_blocks!", created_at"#,
        bot_id,
        snapshot.summary,
        handler_count,
        subflow_count,
        snapshot.workspace,
        DbJson(snapshot.program) as _,
    )
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query!(
        "DELETE FROM bot_versions
         WHERE bot_id = $1
           AND NOT EXISTS (
             SELECT 1 FROM bot_environments
             WHERE deployed_version_id = bot_versions.id
           )
           AND id NOT IN (
             SELECT id FROM bot_versions
             WHERE bot_id = $1
             ORDER BY version DESC
             LIMIT $2
           )",
        bot_id,
        snapshot.max_versions,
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
) -> Result<Json<SavedProgram>, ApiError> {
    if body.version != PROGRAM_VERSION {
        return Err(ApiError::BadRequest(Bilingual::new(
            format!(
                "this editor requires program version {PROGRAM_VERSION}; reset the workspace before saving"
            ),
            format!(
                "cet éditeur demande la version {PROGRAM_VERSION} du programme ; réinitialisez l'espace de travail avant d'enregistrer"
            ),
        )));
    }
    let bot_plan = validate_program_for_bot(&state, id, user.id, &body.program).await?;
    let summary = summarize_program(&body.program);
    let source_template = sanitize_template_slug(body.source_template.as_deref());
    let (_, version) = persist_program_version(
        &state.db,
        id,
        user.id,
        ProgramSnapshot {
            workspace: Some(&body.workspace),
            program: &body.program,
            summary: &summary,
            max_versions: bot_plan.plan.limits().versions,
            source_template: source_template.as_deref(),
            base_version: body.base_version,
        },
    )
    .await?;

    state.posthog.capture(
        "program_saved",
        user.id,
        serde_json::json!({
            "bot_id": id,
            "version": version.version,
            "handler_count": version.handler_count,
            "source_template": source_template,
        }),
    );
    let environment = put_online(&state, user.id, id, &version).await?;
    Ok(Json(SavedProgram {
        environment,
        version: version.version,
    }))
}

/// Deploy the version the editor just saved, and say where.
async fn put_online(
    state: &AppState,
    owner_id: Uuid,
    bot_id: Uuid,
    version: &BotVersionSummary,
) -> Result<&'static str, ApiError> {
    let environment = save_target(&state.db, bot_id).await?;
    deploy_version_id(state, owner_id, bot_id, environment, version.id)
        .await
        .map_err(|reason| ApiError::NotOnline {
            version: version.version,
            reason: Box::new(reason),
        })?;
    Ok(environment)
}

/// Where the editor's saves go: the test environment once the owner set one
/// up, so production changes only through a deliberate promotion.
async fn save_target(db: &PgPool, bot_id: Uuid) -> Result<&'static str, sqlx::Error> {
    let has_test = sqlx::query_scalar!(
        r#"SELECT EXISTS (
             SELECT 1 FROM bot_environments WHERE bot_id = $1 AND slug = 'test'
           ) AS "exists!""#,
        bot_id,
    )
    .fetch_one(db)
    .await?;
    Ok(if has_test { "test" } else { "production" })
}

async fn list_versions(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<BotVersionSummary>>, ApiError> {
    let bot_plan = BotPlan::load(&state.db, id, Some(user.id))
        .await?
        .ok_or(ApiError::NotFound)?;

    let versions = sqlx::query_as!(
        BotVersionSummary,
        r#"SELECT id, version, summary, handler_count, subflow_count,
                  workspace IS NOT NULL AS "has_blocks!", created_at
           FROM bot_versions
           WHERE bot_id = $1
           ORDER BY version DESC
           LIMIT $2"#,
        id,
        bot_plan.plan.limits().versions,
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
            has_blocks: row.workspace.is_some(),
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
    made: Option<Json<RestoreVersion>>,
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
    let workspace = target
        .workspace
        .or_else(|| made.map(|Json(made)| serde_json::Value::Object(made.workspace)));
    let bot_plan = validate_program_for_bot(&state, id, user.id, &program).await?;

    let summary = format!("Restored from v{}", target.version);
    let (_, version) = persist_program_version(
        &state.db,
        id,
        user.id,
        ProgramSnapshot {
            workspace: workspace.as_ref(),
            program: &program,
            summary: &summary,
            max_versions: bot_plan.plan.limits().versions,
            source_template: None,
            base_version: None,
        },
    )
    .await?;
    // A restore is a save of an older version: it goes live the same way.
    let environment = put_online(&state, user.id, id, &version).await?;

    Ok(Json(RestoredProgram {
        workspace,
        program,
        version,
        environment,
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
            message: Bilingual::new(
                "Server Members Intent is disabled in the Discord developer portal. Enable it under Bot before saving.",
                "« Server Members Intent » est désactivé dans le portail développeur Discord. Activez-le dans la page Bot avant d'enregistrer.",
            ),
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
                    Trigger::MessageContains { .. }
                        | Trigger::MessageCreate {}
                        | Trigger::MessageEdit {}
                )
            })
            .unwrap_or(0);
        return Err(ApiError::ProgramError {
            message: Bilingual::new(
                "Message Content Intent is disabled in the Discord developer portal. Enable it under Bot before saving.",
                "« Message Content Intent » est désactivé dans le portail développeur Discord. Activez-le dans la page Bot avant d'enregistrer.",
            ),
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
    error_fr: Option<String>,
    duration_ms: i32,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

async fn executions(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Query(query): Query<EnvironmentQuery>,
) -> Result<Json<Vec<ExecutionEntry>>, ApiError> {
    let environment_id = environment_id(&state.db, id, user.id, query.slug()).await?;
    let entries = sqlx::query_as!(
        ExecutionEntry,
        "SELECT id, trigger, success, error, error_fr, duration_ms, created_at
         FROM executions
         WHERE environment_id = $1
         ORDER BY created_at DESC
         LIMIT $2",
        environment_id,
        MAX_EXECUTIONS,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(entries))
}

#[derive(Deserialize)]
struct StatsQuery {
    days: Option<i32>,
    environment: Option<String>,
}

#[derive(Debug, Serialize)]
struct DailyUsagePoint {
    day: String,
    total_runs: i64,
    success_runs: i64,
    failed_runs: i64,
    avg_duration_ms: i32,
}

#[derive(Debug, Serialize)]
struct TriggerUsageStat {
    trigger: String,
    total_runs: i64,
    failed_runs: i64,
    error_rate: i32,
    avg_duration_ms: i32,
}

/// Also part of the public API (`public_api`): fields may be added, not changed.
#[derive(Debug, Serialize)]
pub struct BotUsageStats {
    days: i32,
    total_runs: i64,
    success_runs: i64,
    failed_runs: i64,
    error_rate: i32,
    avg_duration_ms: i32,
    daily: Vec<DailyUsagePoint>,
    by_trigger: Vec<TriggerUsageStat>,
}

async fn usage_stats(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Query(query): Query<StatsQuery>,
) -> Result<Json<BotUsageStats>, ApiError> {
    let slug = query.environment.as_deref().unwrap_or("production");
    let environment_id = environment_id(&state.db, id, user.id, slug).await?;

    let days = query.days.unwrap_or(14).clamp(7, 30);
    let stats = compute_bot_usage_stats(&state.db, environment_id, days).await?;
    Ok(Json(stats))
}

#[derive(Serialize)]
struct BotWebhookSummary {
    name: String,
    /// The endpoint to give the sender, on the webhook origin.
    url: String,
    signature_algorithm: WebhookSignatureAlgorithm,
    signature_header: String,
    timestamp_header: String,
    has_secret: bool,
    configured_in_program: bool,
}

#[derive(Deserialize)]
struct SetWebhookSecretRequest {
    #[serde(default)]
    secret: Option<String>,
    #[serde(default)]
    generate: bool,
}

#[derive(Serialize)]
struct SetWebhookSecretResponse {
    name: String,
    has_secret: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    secret: Option<String>,
}

fn is_valid_webhook_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 32
        && name.bytes().all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-' || byte == b'_'
        })
}

/// Reusable secret names deliberately follow variable names, so `{secret:weather_api}` is
/// predictable and never has to be URL-escaped in a program template.
fn is_valid_secret_name(name: &str) -> bool {
    let mut bytes = name.bytes();
    matches!(bytes.next(), Some(first) if first.is_ascii_lowercase())
        && name.len() <= 64
        && bytes.all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_')
}

#[derive(Serialize)]
struct BotSecretSummary {
    name: String,
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
}

#[derive(Deserialize)]
struct SetSecretRequest {
    secret: String,
}

async fn list_secrets(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Query(query): Query<EnvironmentQuery>,
) -> Result<Json<Vec<BotSecretSummary>>, ApiError> {
    let environment_id = environment_id(&state.db, id, user.id, query.slug()).await?;
    let secrets = sqlx::query_as!(
        BotSecretSummary,
        "SELECT name, updated_at FROM bot_secrets WHERE environment_id = $1 ORDER BY name ASC",
        environment_id,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(secrets))
}

async fn set_secret(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((id, name)): Path<(Uuid, String)>,
    Query(query): Query<EnvironmentQuery>,
    Json(body): Json<SetSecretRequest>,
) -> Result<Json<BotSecretSummary>, ApiError> {
    if !is_valid_secret_name(&name) {
        return Err(ApiError::BadRequest(Bilingual::new(
            "secret name must start with a lowercase letter and use up to 64 lowercase letters, digits, or _",
            "le nom d'un secret doit commencer par une minuscule et compter au plus 64 minuscules, chiffres ou _",
        )));
    }
    if body.secret.is_empty() || body.secret.chars().count() > 4_096 {
        return Err(ApiError::BadRequest(Bilingual::new(
            "secret must be between 1 and 4096 characters",
            "un secret doit faire 1 à 4096 caractères",
        )));
    }
    let environment_id = environment_id(&state.db, id, user.id, query.slug()).await?;

    let sealed = state
        .cipher
        .seal_bot_secret(environment_id, &name, &body.secret)?;
    let updated_at = sqlx::query_scalar!(
        "INSERT INTO bot_secrets (environment_id, name, secret_nonce, secret_ciphertext)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (environment_id, name) DO UPDATE
         SET secret_nonce = EXCLUDED.secret_nonce,
             secret_ciphertext = EXCLUDED.secret_ciphertext,
             updated_at = now()
         RETURNING updated_at",
        environment_id,
        name,
        sealed.nonce,
        sealed.ciphertext,
    )
    .fetch_one(&state.db)
    .await?;
    Ok(Json(BotSecretSummary { name, updated_at }))
}

async fn delete_secret(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((id, name)): Path<(Uuid, String)>,
    Query(query): Query<EnvironmentQuery>,
) -> Result<StatusCode, ApiError> {
    let environment_id = environment_id(&state.db, id, user.id, query.slug()).await?;
    sqlx::query!(
        "DELETE FROM bot_secrets WHERE environment_id = $1 AND name = $2",
        environment_id,
        name,
    )
    .execute(&state.db)
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn list_webhooks(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Query(query): Query<EnvironmentQuery>,
) -> Result<Json<Vec<BotWebhookSummary>>, ApiError> {
    // Each environment receives the webhooks its deployed program declares,
    // on its own URL.
    let environment = sqlx::query!(
        r#"SELECT e.id, v.program AS "program?: DbJson<Program>"
           FROM bots b
           JOIN bot_environments e ON e.bot_id = b.id AND e.slug = $3
           LEFT JOIN bot_versions v ON v.id = e.deployed_version_id
           WHERE b.id = $1 AND b.owner_id = $2"#,
        id,
        user.id,
        query.slug(),
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(ApiError::NotFound)?;
    let environment_id = environment.id;
    let program = environment
        .program
        .map(|program| program.0)
        .unwrap_or_default();

    let secret_names: std::collections::HashSet<String> = sqlx::query_scalar!(
        "SELECT webhook_name FROM bot_webhook_secrets WHERE environment_id = $1",
        environment_id,
    )
    .fetch_all(&state.db)
    .await?
    .into_iter()
    .collect();

    let url = |name: &str| {
        format!(
            "{}/webhooks/{environment_id}/{name}",
            state.config.webhook.url
        )
    };
    let mut webhooks = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for handler in &program.handlers {
        if let Trigger::WebhookReceived {
            name,
            signature_algorithm,
            signature_header,
            timestamp_header,
        } = &handler.trigger
        {
            seen.insert(name.clone());
            webhooks.push(BotWebhookSummary {
                url: url(name),
                name: name.clone(),
                signature_algorithm: *signature_algorithm,
                signature_header: signature_header.clone(),
                timestamp_header: timestamp_header.clone(),
                has_secret: secret_names.contains(name),
                configured_in_program: true,
            });
        }
    }
    let mut orphaned: Vec<String> = secret_names
        .into_iter()
        .filter(|name| !seen.contains(name))
        .collect();
    orphaned.sort();
    for name in orphaned {
        webhooks.push(BotWebhookSummary {
            url: url(&name),
            name,
            signature_algorithm: WebhookSignatureAlgorithm::None,
            signature_header: String::new(),
            timestamp_header: String::new(),
            has_secret: true,
            configured_in_program: false,
        });
    }

    Ok(Json(webhooks))
}

async fn set_webhook_secret(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((id, name)): Path<(Uuid, String)>,
    Query(query): Query<EnvironmentQuery>,
    Json(body): Json<SetWebhookSecretRequest>,
) -> Result<Json<SetWebhookSecretResponse>, ApiError> {
    if !is_valid_webhook_name(&name) {
        return Err(ApiError::BadRequest(Bilingual::new(
            "webhook name must use 1-32 lowercase letters, digits, `-`, or `_`",
            "le nom d'un webhook doit compter 1 à 32 minuscules, chiffres, `-` ou `_`",
        )));
    }
    let environment_id = environment_id(&state.db, id, user.id, query.slug()).await?;

    let (secret, generated_secret) = if body.generate || body.secret.is_none() {
        let random_bytes: [u8; 32] = rand::random();
        let generated = format!("whsec_{}", hex::encode(random_bytes));
        (generated.clone(), Some(generated))
    } else {
        let raw = body.secret.as_deref().unwrap_or_default().trim();
        if raw.is_empty() || raw.chars().count() > 512 {
            return Err(ApiError::BadRequest(Bilingual::new(
                "webhook signing secret must be between 1 and 512 characters",
                "le secret de signature du webhook doit faire 1 à 512 caractères",
            )));
        }
        (raw.to_owned(), None)
    };

    let sealed = state
        .cipher
        .seal_webhook_secret(environment_id, &name, &secret)?;
    sqlx::query!(
        "INSERT INTO bot_webhook_secrets (environment_id, webhook_name, secret_nonce, secret_ciphertext)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (environment_id, webhook_name) DO UPDATE
         SET secret_nonce = EXCLUDED.secret_nonce,
             secret_ciphertext = EXCLUDED.secret_ciphertext,
             updated_at = now()",
        environment_id,
        name,
        sealed.nonce,
        sealed.ciphertext,
    )
    .execute(&state.db)
    .await?;

    Ok(Json(SetWebhookSecretResponse {
        name,
        has_secret: true,
        secret: generated_secret,
    }))
}

async fn delete_webhook_secret(
    State(state): State<AppState>,
    user: CurrentUser,
    Path((id, name)): Path<(Uuid, String)>,
    Query(query): Query<EnvironmentQuery>,
) -> Result<StatusCode, ApiError> {
    let environment_id = environment_id(&state.db, id, user.id, query.slug()).await?;
    sqlx::query!(
        "DELETE FROM bot_webhook_secrets WHERE environment_id = $1 AND webhook_name = $2",
        environment_id,
        name,
    )
    .execute(&state.db)
    .await?;

    Ok(StatusCode::NO_CONTENT)
}

pub async fn compute_bot_usage_stats(
    db: &PgPool,
    environment_id: Uuid,
    days: i32,
) -> Result<BotUsageStats, ApiError> {
    let today = OffsetDateTime::now_utc().date();
    let start_date = today - Duration::days(i64::from(days - 1));
    let since = start_date.midnight().assume_utc();

    let daily_rows = sqlx::query!(
        r#"SELECT to_char((created_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS "day!",
                  count(*)::bigint AS "total_runs!",
                  count(*) FILTER (WHERE success)::bigint AS "success_runs!",
                  count(*) FILTER (WHERE NOT success)::bigint AS "failed_runs!",
                  COALESCE(round(avg(duration_ms))::int4, 0) AS "avg_duration_ms!"
           FROM executions
           WHERE environment_id = $1 AND created_at >= $2
           GROUP BY 1
           ORDER BY 1 ASC"#,
        environment_id,
        since,
    )
    .fetch_all(db)
    .await?;

    let mut by_day: HashMap<String, (i64, i64, i64, i32)> =
        HashMap::with_capacity(daily_rows.len());
    let mut total_runs = 0_i64;
    let mut success_runs = 0_i64;
    let mut failed_runs = 0_i64;
    let mut weighted_duration = 0_i64;
    for row in daily_rows {
        total_runs += row.total_runs;
        success_runs += row.success_runs;
        failed_runs += row.failed_runs;
        weighted_duration += row.total_runs * i64::from(row.avg_duration_ms);
        by_day.insert(
            row.day,
            (
                row.total_runs,
                row.success_runs,
                row.failed_runs,
                row.avg_duration_ms,
            ),
        );
    }

    let mut daily = Vec::with_capacity(days as usize);
    for offset in 0..days {
        let day_date = start_date + Duration::days(i64::from(offset));
        let day_key = day_date
            .format(DAY_FORMAT)
            .unwrap_or_else(|_| day_date.to_string());
        let (runs, ok, err, avg_ms) = by_day.get(&day_key).copied().unwrap_or((0, 0, 0, 0));
        daily.push(DailyUsagePoint {
            day: day_key,
            total_runs: runs,
            success_runs: ok,
            failed_runs: err,
            avg_duration_ms: avg_ms,
        });
    }

    let trigger_rows = sqlx::query!(
        r#"SELECT trigger,
                  count(*)::bigint AS "total_runs!",
                  count(*) FILTER (WHERE NOT success)::bigint AS "failed_runs!",
                  COALESCE(round(avg(duration_ms))::int4, 0) AS "avg_duration_ms!"
           FROM executions
           WHERE environment_id = $1 AND created_at >= $2
           GROUP BY trigger
           ORDER BY 2 DESC, trigger ASC
           LIMIT 12"#,
        environment_id,
        since,
    )
    .fetch_all(db)
    .await?;

    let by_trigger = trigger_rows
        .into_iter()
        .map(|row| TriggerUsageStat {
            trigger: row.trigger,
            total_runs: row.total_runs,
            failed_runs: row.failed_runs,
            error_rate: percent_rate(row.failed_runs, row.total_runs),
            avg_duration_ms: row.avg_duration_ms,
        })
        .collect();

    let avg_duration_ms = if total_runs > 0 {
        i32::try_from((weighted_duration + total_runs / 2) / total_runs).unwrap_or(i32::MAX)
    } else {
        0
    };

    Ok(BotUsageStats {
        days,
        total_runs,
        success_runs,
        failed_runs,
        error_rate: percent_rate(failed_runs, total_runs),
        avg_duration_ms,
        daily,
        by_trigger,
    })
}

fn percent_rate(part: i64, total: i64) -> i32 {
    if total <= 0 {
        return 0;
    }
    i32::try_from((part * 100 + total / 2) / total).unwrap_or(100)
}

pub fn runtime_error(error: RuntimeError) -> ApiError {
    match error {
        RuntimeError::NotFound => ApiError::NotFound,
        RuntimeError::Database(error) => ApiError::Database(error),
        RuntimeError::Crypto(error) => ApiError::Crypto(error),
        RuntimeError::Program(error) => ApiError::BadRequest(error.bilingual()),
        error @ RuntimeError::TokenRejected => ApiError::BadRequest(error.bilingual()),
        RuntimeError::Discord(message) => ApiError::BadRequest(message),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use disblock_runtime::intents_from_flags;
    use twilight_model::oauth::ApplicationFlags;

    fn deployed_commands() -> Vec<Command> {
        serde_json::from_value(serde_json::json!([
            {
                "application_id": "200000000000000001",
                "type": 1,
                "name": "admin",
                "description": "Admin tools",
                "contexts": [0],
                "integration_types": [0],
                "version": "1"
            },
            {
                "application_id": "200000000000000001",
                "type": 1,
                "name": "help",
                "description": "Help anywhere",
                "contexts": [0, 1],
                "integration_types": [0],
                "version": "1"
            },
            {
                "application_id": "200000000000000001",
                "type": 2,
                "name": "Report",
                "description": "",
                "contexts": [0],
                "integration_types": [0],
                "version": "1"
            }
        ]))
        .expect("commands")
    }

    fn target(kind: &str, name: &str, guild_ids: &[&str]) -> CommandTargetsInput {
        CommandTargetsInput {
            kind: kind.to_owned(),
            name: name.to_owned(),
            guild_ids: guild_ids.iter().map(|&id| id.to_owned()).collect(),
        }
    }

    fn refusal(inputs: &[CommandTargetsInput]) -> String {
        match parse_targets(inputs, &deployed_commands()) {
            Err(ApiError::BadRequest(message)) => message.en,
            other => panic!("expected a refusal, got {other:?}"),
        }
    }

    #[test]
    fn refuses_installation_settings_the_live_version_cannot_run_with() {
        let installation = |guild_install, user_install| Installation {
            guild_install,
            user_install,
        };
        assert!(matches!(
            check_wanted_installation(installation(false, false), Installation::default()),
            Err(ApiError::BadRequest(_))
        ));
        assert!(matches!(
            check_wanted_installation(installation(true, false), installation(true, true)),
            Err(ApiError::Conflict(message)) if message.en.contains("installed by users")
        ));
        assert!(matches!(
            check_wanted_installation(installation(false, true), installation(true, false)),
            Err(ApiError::Conflict(message)) if message.en.contains("installed in servers")
        ));
        assert!(
            check_wanted_installation(installation(true, true), installation(true, false)).is_ok()
        );
        assert!(
            check_wanted_installation(installation(false, true), Installation::default()).is_ok()
        );
    }

    #[test]
    fn accepts_server_targets_of_server_only_commands() {
        let targets = parse_targets(
            &[
                target(
                    "chat_input",
                    "admin",
                    &[
                        "400000000000000002",
                        " 400000000000000001",
                        "400000000000000002",
                    ],
                ),
                target("user", "Report", &[]),
            ],
            &deployed_commands(),
        )
        .expect("targets");
        assert_eq!(targets.len(), 1, "a command without servers stays global");
        assert_eq!(
            targets[&CommandKey {
                kind: twilight_model::application::command::CommandType::ChatInput,
                name: "admin".to_owned(),
            }],
            vec![
                Id::new(400_000_000_000_000_001),
                Id::new(400_000_000_000_000_002)
            ]
        );

        let commands = deployed_commands();
        let described = describe_targets(&commands, &targets);
        assert_eq!(
            described,
            vec![
                CommandTargets {
                    kind: "chat_input",
                    name: "admin".to_owned(),
                    targetable: true,
                    guild_ids: vec![
                        "400000000000000001".to_owned(),
                        "400000000000000002".to_owned()
                    ],
                },
                CommandTargets {
                    kind: "chat_input",
                    name: "help".to_owned(),
                    targetable: false,
                    guild_ids: Vec::new(),
                },
                CommandTargets {
                    kind: "user",
                    name: "Report".to_owned(),
                    targetable: true,
                    guild_ids: Vec::new(),
                },
            ]
        );
    }

    #[test]
    fn refuses_targets_discord_would_not_register() {
        assert!(
            refusal(&[target("chat_input", "help", &["400000000000000001"])])
                .contains("server commands only run inside those servers")
        );
        assert!(
            refusal(&[target("chat_input", "missing", &["400000000000000001"])])
                .contains("not a command of the deployed version")
        );
        // A user command named like a slash command is another command.
        assert!(
            refusal(&[target("user", "admin", &["400000000000000001"])])
                .contains("not a command of the deployed version")
        );
        assert!(refusal(&[target("autocomplete", "admin", &[])]).contains("not a command type"));
        for invalid in [
            "12345",
            "040000000000000001",
            "4000000000000000a1",
            "999999999999999999999",
        ] {
            assert!(
                refusal(&[target("chat_input", "admin", &[invalid])])
                    .contains("is not a Discord server id"),
                "{invalid}"
            );
        }
        assert!(
            refusal(&[
                target("chat_input", "admin", &["400000000000000001"]),
                target("chat_input", "admin", &[]),
            ])
            .contains("listed more than once")
        );
        let too_many: Vec<String> = (1..=commands::MAX_TARGET_GUILDS as u64 + 1)
            .map(|index| (400_000_000_000_000_000 + index).to_string())
            .collect();
        let too_many: Vec<&str> = too_many.iter().map(String::as_str).collect();
        assert!(
            refusal(&[target("chat_input", "admin", &too_many)]).contains("at most 25 servers")
        );
    }

    #[test]
    fn an_owner_resumes_only_a_rate_limit_suspension() {
        assert!(owner_may_resume(Some("rate_limit")).is_ok());
        assert!(matches!(
            owner_may_resume(Some("admin")),
            Err(ApiError::Conflict(_))
        ));
        assert!(matches!(owner_may_resume(None), Err(ApiError::Conflict(_))));
    }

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
                {"trigger":{"type":"message_create"},"actions":[{"type":"react","emoji":"👋"}]}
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

    #[test]
    fn save_payload_requires_the_current_program_version() {
        let program = r#"{"handlers":[]}"#;
        assert!(
            serde_json::from_str::<SaveProgram>(&format!(
                r#"{{"workspace":{{}},"program":{program}}}"#
            ))
            .is_err()
        );

        let payload: SaveProgram = serde_json::from_str(&format!(
            r#"{{"version":{PROGRAM_VERSION},"workspace":{{"schema_version":2}},"program":{program}}}"#
        ))
        .expect("v2 payload");
        assert_eq!(payload.version, PROGRAM_VERSION);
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
            "INSERT INTO bots (id, owner_id, application_id, name)
             VALUES ($1, $2, $3, 'bot')",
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
            ProgramSnapshot {
                workspace: Some(&serde_json::json!({"v": 1})),
                program: &p1,
                summary: &summarize_program(&p1),
                max_versions: Some(2),
                source_template: None,
                base_version: None,
            },
        )
        .await
        .expect("v1");
        assert_eq!(v1.version, 1);

        // A deployed version is never evicted by normal history retention.
        sqlx::query!("INSERT INTO bot_environments
                (id, bot_id, slug, application_id, token_nonce, token_ciphertext, deployed_version_id)
             VALUES ($1, $2, 'production', $3, '\\x00'::bytea, '\\x00'::bytea, $4)", Uuid::new_v4(), bot, bot.to_string(), v1.id)
        .execute(&db)
        .await
        .expect("production environment");

        let (_, v2) = persist_program_version(
            &db,
            bot,
            owner,
            ProgramSnapshot {
                workspace: Some(&serde_json::json!({"v": 2})),
                program: &p2,
                summary: &summarize_program(&p2),
                max_versions: Some(2),
                source_template: None,
                base_version: None,
            },
        )
        .await
        .expect("v2");
        assert_eq!(v2.version, 2);

        sqlx::query!(
            "INSERT INTO bot_drafts (bot_id, workspace) VALUES ($1, '{}')",
            bot,
        )
        .execute(&db)
        .await
        .expect("draft");

        // Saving v3 with retention limit 2 keeps deployed v1 as well as v2 and v3.
        let (_, v3) = persist_program_version(
            &db,
            bot,
            owner,
            ProgramSnapshot {
                workspace: Some(&serde_json::json!({"v": 3})),
                program: &p3,
                summary: &summarize_program(&p3),
                max_versions: Some(2),
                source_template: None,
                base_version: None,
            },
        )
        .await
        .expect("v3");
        assert_eq!(v3.version, 3);
        let drafts = sqlx::query_scalar!(
            r#"SELECT count(*) AS "count!" FROM bot_drafts WHERE bot_id = $1"#,
            bot,
        )
        .fetch_one(&db)
        .await
        .expect("drafts");
        assert_eq!(drafts, 0, "saving a program removes its draft");

        let versions: Vec<i32> = sqlx::query_scalar!(
            "SELECT version FROM bot_versions WHERE bot_id = $1 ORDER BY version DESC",
            bot,
        )
        .fetch_all(&db)
        .await
        .expect("versions");
        assert_eq!(versions, vec![3, 2, 1]);

        // Ultra and Max keep every version.
        persist_program_version(
            &db,
            bot,
            owner,
            ProgramSnapshot {
                workspace: Some(&serde_json::json!({"v": 4})),
                program: &p1,
                summary: &summarize_program(&p1),
                max_versions: None,
                source_template: None,
                base_version: None,
            },
        )
        .await
        .expect("v4");
        let kept: Option<i64> =
            sqlx::query_scalar!("SELECT count(*) FROM bot_versions WHERE bot_id = $1", bot,)
                .fetch_one(&db)
                .await
                .expect("count");
        assert_eq!(kept, Some(4));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn deployed_versions_are_retained_for_production_and_test(db: PgPool) {
        let owner = Uuid::new_v4();
        let bot = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, 'environment_owner')",
            owner,
            owner.to_string()
        )
        .execute(&db)
        .await
        .expect("user");
        sqlx::query!(
            "INSERT INTO bots (id, owner_id, application_id, name)
             VALUES ($1, $2, $3, 'environment_bot')",
            bot,
            owner,
            bot.to_string()
        )
        .execute(&db)
        .await
        .expect("bot");
        let program: Program = serde_json::from_str(r#"{"handlers":[]}"#).expect("program");
        let (_, production_version) = persist_program_version(
            &db,
            bot,
            owner,
            ProgramSnapshot {
                workspace: Some(&serde_json::json!({})),
                program: &program,
                summary: "production",
                max_versions: Some(1),
                source_template: None,
                base_version: None,
            },
        )
        .await
        .expect("production version");
        sqlx::query!("INSERT INTO bot_environments
                (id, bot_id, slug, application_id, token_nonce, token_ciphertext, deployed_version_id)
             VALUES ($1, $2, 'production', $3, '\\x00'::bytea, '\\x00'::bytea, $4)", Uuid::new_v4(), bot, bot.to_string(), production_version.id)
        .execute(&db)
        .await
        .expect("production environment");
        let (_, test_version) = persist_program_version(
            &db,
            bot,
            owner,
            ProgramSnapshot {
                workspace: Some(&serde_json::json!({"test": true})),
                program: &program,
                summary: "test",
                max_versions: Some(1),
                source_template: None,
                base_version: None,
            },
        )
        .await
        .expect("test version");
        sqlx::query!("INSERT INTO bot_environments
                (id, bot_id, slug, application_id, token_nonce, token_ciphertext, deployed_version_id)
             VALUES ($1, $2, 'test', $3, '\\x00'::bytea, '\\x00'::bytea, $4)", Uuid::new_v4(), bot, bot.to_string(), test_version.id)
        .execute(&db)
        .await
        .expect("test environment");
        let (_, newest) = persist_program_version(
            &db,
            bot,
            owner,
            ProgramSnapshot {
                workspace: Some(&serde_json::json!({"next": true})),
                program: &program,
                summary: "next",
                max_versions: Some(1),
                source_template: None,
                base_version: None,
            },
        )
        .await
        .expect("newest version");
        let versions: Vec<i32> = sqlx::query_scalar!(
            "SELECT version FROM bot_versions WHERE bot_id = $1 ORDER BY version",
            bot
        )
        .fetch_all(&db)
        .await
        .expect("versions");
        assert_eq!(
            versions,
            vec![
                production_version.version,
                test_version.version,
                newest.version
            ]
        );
    }

    /// Save a version of an empty program, keeping at most one besides the deployed ones.
    async fn save_version(db: &PgPool, bot: Uuid, owner: Uuid, n: i32) -> BotVersionSummary {
        let program: Program = serde_json::from_str(r#"{"handlers":[]}"#).expect("program");
        let (_, version) = persist_program_version(
            db,
            bot,
            owner,
            ProgramSnapshot {
                workspace: Some(&serde_json::json!({ "v": n })),
                program: &program,
                summary: "save",
                max_versions: Some(1),
                source_template: None,
                base_version: None,
            },
        )
        .await
        .expect("save");
        version
    }

    /// Record a successful deployment the way `deploy_version_id` does.
    async fn record_deployed(db: &PgPool, environment: Uuid, version: i64) {
        sqlx::query!(
            "UPDATE bot_environments SET deployed_version_id = $2 WHERE id = $1",
            environment,
            version,
        )
        .execute(db)
        .await
        .expect("deployed version");
        sqlx::query!(
            "INSERT INTO bot_deployments (environment_id, version_id, outcome)
             VALUES ($1, $2, 'succeeded')",
            environment,
            version,
        )
        .execute(db)
        .await
        .expect("deployment");
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn new_bots_deploy_prune_history_and_delete(db: PgPool) {
        let owner = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, 'tester')",
            owner,
            owner.to_string(),
        )
        .execute(&db)
        .await
        .expect("user");

        let bot = Uuid::new_v4();
        let cipher = disblock_core::crypto::TokenCipher::new(&[7; 32]);
        let verified = VerifiedBotToken {
            token: "bot-token".to_owned(),
            application_id: "200000000000000001".to_owned(),
            interaction_public_key: "ab".repeat(32),
            name: "bot".to_owned(),
            avatar: None,
        };
        let sealed = cipher.seal(bot, &verified.token).expect("seal");
        insert_bot(&db, bot, owner, &verified, &sealed)
            .await
            .expect("bot");

        // A new bot is deployable at once: its production environment runs the
        // initial snapshot, and the token opens under the environment's id.
        let initial: i64 = sqlx::query_scalar!(
            "SELECT id FROM bot_versions WHERE bot_id = $1 AND version = 1",
            bot,
        )
        .fetch_one(&db)
        .await
        .expect("initial snapshot");
        let environment = sqlx::query!(
            "SELECT id, application_id, token_nonce, token_ciphertext, deployed_version_id
             FROM bot_environments WHERE bot_id = $1 AND slug = 'production'",
            bot,
        )
        .fetch_one(&db)
        .await
        .expect("production environment");
        assert_eq!(environment.application_id, verified.application_id);
        assert_eq!(environment.deployed_version_id, Some(initial));
        assert_eq!(
            cipher
                .open(
                    environment.id,
                    &environment.token_nonce,
                    &environment.token_ciphertext
                )
                .expect("token opens"),
            "bot-token"
        );

        let v2 = save_version(&db, bot, owner, 2).await;
        record_deployed(&db, environment.id, v2.id).await;
        let v3 = save_version(&db, bot, owner, 3).await;
        record_deployed(&db, environment.id, v3.id).await;

        // v1 and v2 are neither live nor within retention: saving prunes them,
        // and v2's deployment record stays without a version to roll back to.
        let v4 = save_version(&db, bot, owner, 4).await;
        let kept: Vec<i64> = sqlx::query_scalar!(
            "SELECT id FROM bot_versions WHERE bot_id = $1 ORDER BY version",
            bot,
        )
        .fetch_all(&db)
        .await
        .expect("versions");
        assert_eq!(kept, vec![v3.id, v4.id]);
        let shipped: Vec<Option<i64>> = sqlx::query_scalar!(
            "SELECT version_id FROM bot_deployments WHERE environment_id = $1 ORDER BY id",
            environment.id,
        )
        .fetch_all(&db)
        .await
        .expect("deployments");
        assert_eq!(shipped, vec![None, Some(v3.id)]);

        // Deleting the owner deletes the bot with its deployment history.
        sqlx::query!("DELETE FROM users WHERE id = $1", owner)
            .execute(&db)
            .await
            .expect("account deletion");
        let left: Option<i64> = sqlx::query_scalar!(
            "SELECT (SELECT count(*) FROM bots) + (SELECT count(*) FROM bot_versions)
                  + (SELECT count(*) FROM bot_environments) + (SELECT count(*) FROM bot_deployments)"
        )
        .fetch_one(&db)
        .await
        .expect("count");
        assert_eq!(left, Some(0));
    }

    /// An owner with a bot added the way `create` adds one, its token sealed
    /// with `cipher`.
    async fn insert_owned_bot(
        db: &PgPool,
        cipher: &disblock_core::crypto::TokenCipher,
    ) -> (Uuid, Uuid) {
        let owner = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, 'tester')",
            owner,
            owner.to_string(),
        )
        .execute(db)
        .await
        .expect("user");
        let bot = Uuid::new_v4();
        let verified = VerifiedBotToken {
            token: "bot-token".to_owned(),
            application_id: "200000000000000002".to_owned(),
            interaction_public_key: "cd".repeat(32),
            name: "bot".to_owned(),
            avatar: None,
        };
        let sealed = cipher.seal(bot, &verified.token).expect("seal");
        insert_bot(db, bot, owner, &verified, &sealed)
            .await
            .expect("bot");
        (owner, bot)
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn bots_report_their_production_status(db: PgPool) {
        let cipher = disblock_core::crypto::TokenCipher::new(&[7; 32]);
        let (owner, bot) = insert_owned_bot(&db, &cipher).await;
        let summary = bot_summary(&db, bot, owner)
            .await
            .expect("summary")
            .expect("owned bot");
        assert_eq!(summary.status, "stopped");
        assert!(!summary.token_rejected);

        // The runtime writes the environment only: the dashboard follows it.
        sqlx::query!(
            "UPDATE bot_environments
             SET status = 'error', status_detail = 'token reset', token_rejected_at = now()
             WHERE bot_id = $1 AND slug = 'production'",
            bot,
        )
        .execute(&db)
        .await
        .expect("status");
        let summary = bot_summary(&db, bot, owner)
            .await
            .expect("summary")
            .expect("owned bot");
        assert_eq!(summary.status, "error");
        assert_eq!(summary.status_detail.as_deref(), Some("token reset"));
        assert!(summary.token_rejected);
        assert!(
            bot_summary(&db, bot, Uuid::new_v4())
                .await
                .expect("summary")
                .is_none(),
            "another account does not see the bot"
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_refused_deployment_keeps_the_deployed_version(db: PgPool) {
        let (state, _log_writer) = crate::tests::test_state(db.clone());
        let (owner, bot) = insert_owned_bot(&db, &state.cipher).await;
        let initial = sqlx::query_scalar!(
            "SELECT deployed_version_id FROM bot_environments WHERE id = $1",
            bot,
        )
        .fetch_one(&db)
        .await
        .expect("initial deployment");
        let next = save_version(&db, bot, owner, 2).await;
        // A token that no longer opens makes the runtime refuse the version
        // before Discord is reached.
        sqlx::query!(
            "UPDATE bot_environments SET token_ciphertext = '\\x00' WHERE id = $1",
            bot,
        )
        .execute(&db)
        .await
        .expect("broken token");

        let refused = deploy_version_id(&state, owner, bot, "production", next.id).await;
        assert!(refused.is_err());

        let deployed = sqlx::query_scalar!(
            "SELECT deployed_version_id FROM bot_environments WHERE id = $1",
            bot,
        )
        .fetch_one(&db)
        .await
        .expect("deployed version");
        assert_eq!(deployed, initial);
        let deployments = sqlx::query!(
            "SELECT version_id, outcome, detail FROM bot_deployments WHERE environment_id = $1",
            bot,
        )
        .fetch_all(&db)
        .await
        .expect("deployments");
        assert_eq!(deployments.len(), 1);
        assert_eq!(deployments[0].version_id, Some(next.id));
        assert_eq!(deployments[0].outcome, "failed");
        assert!(deployments[0].detail.is_some());
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn removes_the_test_environment_and_what_it_held(db: PgPool) {
        let (state, _log_writer) = crate::tests::test_state(db.clone());
        let fixture = disblock_core::test_support::bot_with_environments(&db).await;
        let owner = sqlx::query_scalar!("SELECT owner_id FROM bots WHERE id = $1", fixture.bot)
            .fetch_one(&db)
            .await
            .expect("owner");
        for environment in [fixture.production, fixture.test] {
            sqlx::query!(
                "INSERT INTO bot_variables (environment_id, guild_id, user_id, scope, name, value)
                 VALUES ($1, 0, 0, 'bot', 'coins', '1')",
                environment,
            )
            .execute(&db)
            .await
            .expect("variable");
            sqlx::query!(
                "INSERT INTO executions (bot_id, environment_id, trigger, success, duration_ms)
                 VALUES ($1, $2, '/top', true, 1)",
                fixture.bot,
                environment,
            )
            .execute(&db)
            .await
            .expect("run");
        }
        assert_eq!(save_target(&db, fixture.bot).await.expect("target"), "test");

        assert!(matches!(
            remove_test(&state, Uuid::new_v4(), fixture.bot).await,
            Err(ApiError::NotFound)
        ));
        // Its token opens nothing: the environment leaves all the same.
        remove_test(&state, owner, fixture.bot)
            .await
            .expect("removed");

        let left = sqlx::query_scalar!("SELECT id FROM bot_environments")
            .fetch_all(&db)
            .await
            .expect("environments");
        assert_eq!(left, vec![fixture.production]);
        let variables = sqlx::query_scalar!("SELECT environment_id FROM bot_variables")
            .fetch_all(&db)
            .await
            .expect("variables");
        assert_eq!(variables, vec![fixture.production]);
        let runs = sqlx::query_scalar!("SELECT environment_id FROM executions")
            .fetch_all(&db)
            .await
            .expect("runs");
        assert_eq!(runs, vec![fixture.production]);
        assert_eq!(
            save_target(&db, fixture.bot).await.expect("target"),
            "production"
        );
        assert!(matches!(
            remove_test(&state, owner, fixture.bot).await,
            Err(ApiError::NotFound)
        ));
    }

    #[test]
    fn sanitizes_bot_tokens_cleanly() {
        assert_eq!(
            sanitize_token("  Bot abc.def.ghi  ").unwrap(),
            "abc.def.ghi"
        );
        assert_eq!(sanitize_token("xyz.123").unwrap(), "xyz.123");
        assert!(sanitize_token("   ").is_err());
        assert!(sanitize_token("bad token with space").is_err());
    }

    #[test]
    fn validates_reusable_secret_names() {
        assert!(is_valid_secret_name("weather_api"));
        assert!(is_valid_secret_name("a1"));
        assert!(!is_valid_secret_name(""));
        assert!(!is_valid_secret_name("1password"));
        assert!(!is_valid_secret_name("UPPER"));
        assert!(!is_valid_secret_name("has-dash"));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn stores_secrets_encrypted_per_environment_and_cascades_on_bot_delete(db: PgPool) {
        let fixture = disblock_core::test_support::bot_with_environments(&db).await;

        let plaintext = "never-store-this-plaintext";
        let cipher = disblock_core::crypto::TokenCipher::new(&[9; 32]);
        let sealed = cipher
            .seal_bot_secret(fixture.test, "weather_api", plaintext)
            .expect("seal secret");
        sqlx::query!(
            "INSERT INTO bot_secrets (environment_id, name, secret_nonce, secret_ciphertext)
             VALUES ($1, 'weather_api', $2, $3)",
            fixture.test,
            sealed.nonce,
            sealed.ciphertext
        )
        .execute(&db)
        .await
        .expect("stored secret");

        let production: i64 = sqlx::query_scalar!(
            r#"SELECT count(*) AS "count!" FROM bot_secrets WHERE environment_id = $1"#,
            fixture.production
        )
        .fetch_one(&db)
        .await
        .expect("production secrets");
        assert_eq!(production, 0, "a test secret must not reach production");

        let stored = sqlx::query!(
            "SELECT secret_nonce, secret_ciphertext FROM bot_secrets
             WHERE environment_id = $1 AND name = ANY($2)",
            fixture.test,
            &["weather_api".to_owned()],
        )
        .fetch_one(&db)
        .await
        .expect("stored encrypted row");
        assert_ne!(stored.secret_ciphertext.as_slice(), plaintext.as_bytes());
        assert_eq!(
            cipher
                .open_bot_secret(
                    fixture.test,
                    "weather_api",
                    &stored.secret_nonce,
                    &stored.secret_ciphertext
                )
                .expect("decrypt stored secret"),
            plaintext
        );
        assert!(
            cipher
                .open_bot_secret(
                    fixture.production,
                    "weather_api",
                    &stored.secret_nonce,
                    &stored.secret_ciphertext
                )
                .is_err(),
            "a test ciphertext copied to production must not open"
        );

        sqlx::query!("DELETE FROM bots WHERE id = $1", fixture.bot)
            .execute(&db)
            .await
            .expect("delete bot");
        let remaining: i64 = sqlx::query_scalar!(
            r#"SELECT count(*) AS "count!" FROM bot_secrets WHERE environment_id = $1"#,
            fixture.test
        )
        .fetch_one(&db)
        .await
        .expect("remaining secrets");
        assert_eq!(remaining, 0);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn aggregates_usage_stats_by_day_and_trigger(db: PgPool) {
        let fixture = disblock_core::test_support::bot_with_environments(&db).await;

        sqlx::query!(
            "INSERT INTO executions (bot_id, environment_id, trigger, success, error, duration_ms, created_at)
             VALUES
                ($1, $2, '/ping', true, NULL, 20, now()),
                ($1, $2, '/ping', false, 'Missing permission', 40, now()),
                ($1, $2, '/daily', true, NULL, 60, now() - interval '2 days'),
                ($1, $3, '/ping', false, 'test run', 500, now())",
            fixture.bot,
            fixture.production,
            fixture.test,
        )
        .execute(&db)
        .await
        .expect("executions");

        let stats = compute_bot_usage_stats(&db, fixture.production, 7)
            .await
            .expect("stats");
        assert_eq!(stats.days, 7);
        assert_eq!(stats.total_runs, 3);
        assert_eq!(stats.success_runs, 2);
        assert_eq!(stats.failed_runs, 1);
        assert_eq!(stats.error_rate, 33);
        assert_eq!(stats.avg_duration_ms, 40);
        assert_eq!(stats.daily.len(), 7);
        assert_eq!(stats.by_trigger.len(), 2);
        assert_eq!(stats.by_trigger[0].trigger, "/ping");
        assert_eq!(stats.by_trigger[0].total_runs, 2);
        assert_eq!(stats.by_trigger[0].failed_runs, 1);
        assert_eq!(stats.by_trigger[0].error_rate, 50);

        let test = compute_bot_usage_stats(&db, fixture.test, 7)
            .await
            .expect("test stats");
        assert_eq!(test.total_runs, 1);
        assert_eq!(test.failed_runs, 1);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn refuses_an_execution_filed_under_another_bot_s_environment(db: PgPool) {
        let first = disblock_core::test_support::bot_with_environments(&db).await;
        let second = disblock_core::test_support::bot_with_environments(&db).await;

        let refused = sqlx::query!(
            "INSERT INTO executions (bot_id, environment_id, trigger, success, duration_ms)
             VALUES ($1, $2, '/ping', true, 1)",
            first.bot,
            second.test,
        )
        .execute(&db)
        .await;
        assert!(refused.is_err());
    }
}
