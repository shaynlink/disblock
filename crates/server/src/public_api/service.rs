//! What the public API answers, whoever asks: its HTTP routes or the MCP server.

use disblock_program::{
    ErrorLocation, Handler, PROGRAM_VERSION, Program, Statement, StepRef, Subflow,
};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::types::Json as DbJson;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use crate::access::{Access, AccessError, Scope};
use crate::bots::{self, BotUsageStats};
use crate::outgoing_webhooks::{
    self, Delivery, NewWebhook, Webhook, WebhookChanges, WebhookRef, WebhookWithSecret,
};
use disblock_core::error::ApiError;
use disblock_core::events::EventKind;
use disblock_core::plans::{BotPlan, Plan};

const DEFAULT_LOGS: i64 = 50;
const MAX_LOGS: i64 = 100;
const DEFAULT_STATS_DAYS: i32 = 14;
const MAX_STATS_DAYS: i32 = 30;
/// Serde lists every block it knows when it meets an unknown one.
const MAX_FORMAT_ERROR_CHARS: usize = 300;
/// The largest whole number JavaScript holds exactly.
const MAX_EXACT_INTEGER: u64 = 9_007_199_254_740_991;

/// An error of the public API: always a JSON object with `error`, for people,
/// and `code`, for programs.
#[derive(Debug)]
pub enum PublicError {
    Access(AccessError),
    Api(ApiError),
    /// The path, query or body does not have the expected form.
    Malformed(String),
    /// The program cannot be saved on the bot, or not go online.
    Program(Box<ProgramIssue>),
    /// The environment exists but runs no program.
    NotDeployed,
    /// What a deployment names does not exist.
    Missing(String),
}

impl From<AccessError> for PublicError {
    fn from(error: AccessError) -> Self {
        Self::Access(error)
    }
}

impl From<ApiError> for PublicError {
    fn from(error: ApiError) -> Self {
        match error {
            ApiError::ProgramError { message, location } => Self::Program(Box::new(ProgramIssue {
                code: "invalid_program",
                message: message.en,
                location: Some(location),
                plan: None,
            })),
            ApiError::PlanRequired {
                message,
                plan,
                location,
            } => Self::Program(Box::new(ProgramIssue {
                code: "plan_required",
                message: message.en,
                location,
                plan: Some(plan),
            })),
            error => Self::Api(error),
        }
    }
}

impl From<sqlx::Error> for PublicError {
    fn from(error: sqlx::Error) -> Self {
        Self::Api(error.into())
    }
}

impl PublicError {
    /// The error's stable name and its sentence.
    pub fn describe(&self) -> (&'static str, String) {
        match self {
            Self::Access(error) => (error.code(), error.to_string()),
            Self::Malformed(message) => ("bad_request", message.clone()),
            Self::Missing(message) => ("not_found", message.clone()),
            Self::Program(issue) => (issue.code, issue.message.clone()),
            Self::NotDeployed => (
                "not_deployed",
                "no version is online in this environment".to_owned(),
            ),
            Self::Api(error) => {
                let code = match error {
                    ApiError::NotFound => "not_found",
                    ApiError::BadRequest(_) => "bad_request",
                    ApiError::VersionConflict { .. } => "version_conflict",
                    ApiError::Conflict(_) => "conflict",
                    ApiError::Discord(_) => "discord_unavailable",
                    _ => "internal_error",
                };
                (code, error.to_string())
            }
        }
    }

    /// Log the cause of the errors whose response does not tell it.
    pub fn log(&self) {
        match self {
            Self::Access(error) => error.log(),
            Self::Api(error) => error.log(),
            Self::Malformed(_) | Self::Program(_) | Self::NotDeployed | Self::Missing(_) => {}
        }
    }
}

/// Refuse a token without `scope`, and hide the bots it was not given.
fn check(access: &Access, scope: Scope, bot_id: Uuid) -> Result<(), PublicError> {
    access.require(scope)?;
    if access.reaches(bot_id) {
        Ok(())
    } else {
        Err(ApiError::NotFound.into())
    }
}

/// Who a token stands for and what it may do.
#[derive(Debug, Serialize)]
pub struct Me {
    id: Uuid,
    username: String,
    scopes: Vec<Scope>,
    /// The only bots the token reaches; `null` for all of them.
    bot_ids: Option<Vec<Uuid>>,
}

pub fn me(access: Access) -> Me {
    Me {
        id: access.user_id,
        username: access.username,
        scopes: access.scopes,
        bot_ids: access.bot_ids,
    }
}

#[derive(Debug, Serialize)]
pub struct Bot {
    pub id: Uuid,
    application_id: String,
    pub name: String,
    enabled: bool,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

/// The bots the token reaches, oldest first.
pub async fn list_bots(state: &AppState, access: &Access) -> Result<Vec<Bot>, PublicError> {
    access.require(Scope::BotsRead)?;
    let bots = sqlx::query_as!(
        Bot,
        "SELECT id, application_id, name, enabled, created_at
         FROM bots
         WHERE owner_id = $1 AND ($2::uuid[] IS NULL OR id = ANY($2))
         ORDER BY created_at, id",
        access.user_id,
        access.bot_ids.as_deref(),
    )
    .fetch_all(&state.db)
    .await?;
    Ok(bots)
}

#[derive(Debug, Serialize)]
pub struct Environment {
    name: String,
    application_id: String,
    /// The version online there; `null` when none is.
    version: Option<i32>,
    status: String,
    status_detail: Option<String>,
    /// Discord refuses the bot token: the owner has to replace it.
    token_rejected: bool,
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
}

#[derive(Debug, Serialize)]
pub struct BotDetail {
    #[serde(flatten)]
    bot: Bot,
    plan: Plan,
    environments: Vec<Environment>,
}

pub async fn bot(state: &AppState, access: &Access, id: Uuid) -> Result<BotDetail, PublicError> {
    check(access, Scope::BotsRead, id)?;
    let bot = sqlx::query_as!(
        Bot,
        "SELECT id, application_id, name, enabled, created_at
         FROM bots WHERE id = $1 AND owner_id = $2",
        id,
        access.user_id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(ApiError::NotFound)?;
    Ok(BotDetail {
        bot,
        plan: bot_plan(state, access, id).await?,
        environments: environments(state, id).await?,
    })
}

async fn environments(state: &AppState, id: Uuid) -> Result<Vec<Environment>, sqlx::Error> {
    sqlx::query_as!(
        Environment,
        r#"SELECT e.slug AS name, e.application_id, v.version AS "version?", e.status,
                  e.status_detail, e.token_rejected_at IS NOT NULL AS "token_rejected!",
                  e.updated_at
           FROM bot_environments e
           LEFT JOIN bot_versions v ON v.id = e.deployed_version_id
           WHERE e.bot_id = $1
           ORDER BY e.slug"#,
        id,
    )
    .fetch_all(&state.db)
    .await
}

async fn bot_plan(state: &AppState, access: &Access, id: Uuid) -> Result<Plan, PublicError> {
    let bot_plan = BotPlan::load(&state.db, id, Some(access.user_id))
        .await?
        .ok_or(ApiError::NotFound)?;
    Ok(bot_plan.plan)
}

#[derive(Debug, Serialize)]
pub struct Version {
    version: i32,
    summary: String,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

/// A version with its program, in the form `validate` accepts.
#[derive(Debug, Serialize)]
pub struct VersionProgram {
    #[serde(flatten)]
    version: Version,
    /// The version of the program format, not of the bot.
    program_version: u8,
    program: Program,
}

pub fn production() -> String {
    "production".to_owned()
}

/// The program online in an environment.
pub async fn online_program(
    state: &AppState,
    access: &Access,
    id: Uuid,
    environment: &str,
) -> Result<VersionProgram, PublicError> {
    check(access, Scope::BotsRead, id)?;
    let environment_id = bots::environment_id(&state.db, id, access.user_id, environment).await?;
    let row = sqlx::query!(
        r#"SELECT v.version, v.summary, v.created_at, v.program AS "program: DbJson<Program>"
           FROM bot_environments e
           JOIN bot_versions v ON v.id = e.deployed_version_id
           WHERE e.id = $1"#,
        environment_id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(PublicError::NotDeployed)?;
    Ok(VersionProgram {
        version: Version {
            version: row.version,
            summary: row.summary,
            created_at: row.created_at,
        },
        program_version: PROGRAM_VERSION,
        program: row.program.0,
    })
}

/// The versions the bot's plan keeps, latest first.
pub async fn versions(
    state: &AppState,
    access: &Access,
    id: Uuid,
) -> Result<Vec<Version>, PublicError> {
    check(access, Scope::BotsRead, id)?;
    let plan = bot_plan(state, access, id).await?;
    let versions = sqlx::query_as!(
        Version,
        "SELECT version, summary, created_at FROM bot_versions
         WHERE bot_id = $1 ORDER BY version DESC LIMIT $2",
        id,
        plan.limits().versions,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(versions)
}

pub async fn version(
    state: &AppState,
    access: &Access,
    id: Uuid,
    version: i32,
) -> Result<VersionProgram, PublicError> {
    check(access, Scope::BotsRead, id)?;
    let row = sqlx::query!(
        r#"SELECT v.version, v.summary, v.created_at, v.program AS "program: DbJson<Program>"
           FROM bot_versions v
           JOIN bots b ON b.id = v.bot_id
           WHERE v.bot_id = $1 AND v.version = $2 AND b.owner_id = $3"#,
        id,
        version,
        access.user_id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(ApiError::NotFound)?;
    Ok(VersionProgram {
        version: Version {
            version: row.version,
            summary: row.summary,
            created_at: row.created_at,
        },
        program_version: PROGRAM_VERSION,
        program: row.program.0,
    })
}

/// A program to check. The other fields of a downloaded version are ignored.
#[derive(Debug, Deserialize)]
pub struct Validation {
    #[serde(default = "current_program_version")]
    pub program_version: u8,
    pub program: Value,
}

pub const fn current_program_version() -> u8 {
    PROGRAM_VERSION
}

#[derive(Debug, Serialize)]
pub struct ValidationResult {
    valid: bool,
    errors: Vec<ProgramIssue>,
}

/// Why a program cannot be saved on the bot.
#[derive(Debug, Serialize)]
pub struct ProgramIssue {
    pub code: &'static str,
    pub message: String,
    /// Where in the program, counted from 0; `null` when it is as a whole.
    pub location: Option<Box<ErrorLocation>>,
    /// The first plan that allows the program, with `plan_required`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub plan: Option<Plan>,
}

/// Check a program as saving it on the bot would, and save nothing. The check
/// stops at the first error.
pub async fn validate(
    state: &AppState,
    access: &Access,
    id: Uuid,
    body: Validation,
) -> Result<ValidationResult, PublicError> {
    check(access, Scope::BotsRead, id)?;
    let errors = match checked_program(state, id, access.user_id, &body).await {
        Ok(_) => Vec::new(),
        Err(PublicError::Program(issue)) => vec![*issue],
        Err(error) => return Err(error),
    };
    Ok(ValidationResult {
        valid: errors.is_empty(),
        errors,
    })
}

/// The program of `body`, if saving it on the bot is allowed.
pub async fn checked_program(
    state: &AppState,
    id: Uuid,
    owner_id: Uuid,
    body: &Validation,
) -> Result<Program, PublicError> {
    // A bot of another account is not found, whatever the program.
    BotPlan::load(&state.db, id, Some(owner_id))
        .await?
        .ok_or(ApiError::NotFound)?;
    let program = read_program(body).map_err(PublicError::Program)?;
    bots::validate_program_for_bot(state, id, owner_id, &program).await?;
    Ok(program)
}

/// A program to save, with the version it was made from.
#[derive(Debug, Deserialize)]
pub struct NewVersion {
    #[serde(flatten)]
    pub program: Validation,
    /// 0 for a bot without versions. Saving fails when a later one exists.
    pub base_version: i32,
}

/// Save a program as the bot's latest version. It goes online nowhere.
pub async fn save_version(
    state: &AppState,
    access: &Access,
    id: Uuid,
    body: NewVersion,
) -> Result<Version, PublicError> {
    check(access, Scope::ProgramsWrite, id)?;
    // A bot of another account is not found, whatever the program.
    bot_plan(state, access, id).await?;
    let program = read_program(&body.program).map_err(PublicError::Program)?;
    let saved =
        bots::save_without_blocks(state, id, access.user_id, &program, body.base_version).await?;
    Ok(Version {
        version: saved.version,
        summary: saved.summary,
        created_at: saved.created_at,
    })
}

/// Put a saved version online in an environment, in place of the one there.
pub async fn deploy(
    state: &AppState,
    access: &Access,
    id: Uuid,
    environment: &str,
    version: i32,
) -> Result<Environment, PublicError> {
    let scope = match environment {
        "production" => Scope::DeployProduction,
        "test" => Scope::DeployTest,
        _ => {
            return Err(PublicError::Missing(
                "versions go online in `test` or `production`".to_owned(),
            ));
        }
    };
    check(access, scope, id)?;
    // A bot of another account is not found, whatever the rest.
    bot_plan(state, access, id).await?;
    let version_id = sqlx::query_scalar!(
        "SELECT v.id FROM bot_versions v JOIN bots b ON b.id = v.bot_id
         WHERE v.bot_id = $1 AND v.version = $2 AND b.owner_id = $3",
        id,
        version,
        access.user_id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| PublicError::Missing(format!("this bot has no version {version}")))?;
    let find = async || -> Result<Environment, PublicError> {
        let found = environments(state, id).await?;
        found
            .into_iter()
            .find(|found| found.name == environment)
            .ok_or_else(|| {
                PublicError::Missing(format!(
                    "this bot has no {environment} environment: add it on Disblock first"
                ))
            })
    };
    find().await?;
    bots::deploy_version_id(state, access.user_id, id, environment, version_id).await?;
    find().await
}

fn read_program(body: &Validation) -> Result<Program, Box<ProgramIssue>> {
    let malformed = |message: String, location: Option<ErrorLocation>| {
        Box::new(ProgramIssue {
            code: "invalid_format",
            message,
            location: location.map(Box::new),
            plan: None,
        })
    };
    if body.program_version != PROGRAM_VERSION {
        return Err(malformed(
            format!(
                "program version {} is not supported, only {PROGRAM_VERSION} is",
                body.program_version
            ),
            None,
        ));
    }
    if let Some(number) = inexact_integer(&body.program) {
        return Err(malformed(
            format!("{number} is too large: whole numbers go up to {MAX_EXACT_INTEGER}"),
            None,
        ));
    }
    Program::deserialize(&body.program).map_err(|error| {
        let (place, location, error) = faulty_part(&body.program)
            .map_or((String::new(), None, error), |part| {
                (format!("{}: ", part.place), Some(part.location), part.error)
            });
        malformed(format!("{place}{}", format_error(&error)), location)
    })
}

/// A whole number the editor could not open: browsers would round it.
fn inexact_integer(value: &Value) -> Option<&serde_json::Number> {
    match value {
        Value::Number(number) => {
            let exact = number.is_f64()
                || number
                    .as_i64()
                    .is_some_and(|number| number.unsigned_abs() <= MAX_EXACT_INTEGER);
            (!exact).then_some(number)
        }
        Value::Array(items) => items.iter().find_map(inexact_integer),
        Value::Object(entries) => entries.values().find_map(inexact_integer),
        _ => None,
    }
}

/// The first trigger or subflow that cannot be read, since serde only says what
/// is wrong and not where.
struct FaultyPart {
    place: String,
    location: ErrorLocation,
    error: serde_json::Error,
}

fn faulty_part(program: &Value) -> Option<FaultyPart> {
    find_faulty::<Handler>(program, "handlers")
        .map(|(handler, action, error)| FaultyPart {
            place: place("trigger", handler, action),
            location: ErrorLocation {
                handler,
                steps: steps(action),
                ..ErrorLocation::default()
            },
            error,
        })
        .or_else(|| {
            find_faulty::<Subflow>(program, "subflows").map(|(subflow, action, error)| FaultyPart {
                place: place("subflow", subflow, action),
                location: ErrorLocation {
                    subflow: Some(subflow),
                    steps: steps(action),
                    ..ErrorLocation::default()
                },
                error,
            })
        })
}

fn steps(action: Option<usize>) -> Vec<StepRef> {
    action
        .map(|index| StepRef {
            index,
            branch: None,
            case: None,
        })
        .into_iter()
        .collect()
}

fn place(kind: &str, index: usize, action: Option<usize>) -> String {
    let action = action.map_or(String::new(), |action| format!(", action #{}", action + 1));
    format!("{kind} #{}{action}", index + 1)
}

/// The first item of `list` that is not a `T`, and which of its actions is
/// faulty if one is.
fn find_faulty<T: DeserializeOwned>(
    program: &Value,
    list: &str,
) -> Option<(usize, Option<usize>, serde_json::Error)> {
    let items = program.get(list)?.as_array()?;
    items.iter().enumerate().find_map(|(index, item)| {
        let error = T::deserialize(item).err()?;
        let action = item
            .get("actions")
            .and_then(Value::as_array)
            .and_then(|actions| {
                actions.iter().enumerate().find_map(|(action, statement)| {
                    Some((action, Statement::deserialize(statement).err()?))
                })
            });
        Some(match action {
            Some((action, error)) => (index, Some(action), error),
            None => (index, None, error),
        })
    })
}

fn format_error(error: &serde_json::Error) -> String {
    let message = error.to_string();
    if message.chars().count() <= MAX_FORMAT_ERROR_CHARS {
        return message;
    }
    match message.split_once(", expected one of") {
        Some((problem, _)) => problem.to_owned(),
        None => message.chars().take(MAX_FORMAT_ERROR_CHARS).collect(),
    }
}

#[derive(Debug, Deserialize)]
pub struct LogsQuery {
    #[serde(default = "production")]
    pub environment: String,
    /// Only the runs that succeeded, or only those that failed.
    pub success: Option<bool>,
    pub limit: Option<i64>,
    /// The `next` of the previous page.
    pub before: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct Run {
    id: i64,
    trigger: String,
    success: bool,
    error: Option<String>,
    duration_ms: i32,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

#[derive(Debug, Serialize)]
pub struct Logs {
    runs: Vec<Run>,
    /// What to send as `before` for older runs; `null` on the last page.
    next: Option<i64>,
}

/// The runs of an environment, latest first.
pub async fn logs(
    state: &AppState,
    access: &Access,
    id: Uuid,
    query: &LogsQuery,
) -> Result<Logs, PublicError> {
    check(access, Scope::LogsRead, id)?;
    let limit = query.limit.unwrap_or(DEFAULT_LOGS);
    if !(1..=MAX_LOGS).contains(&limit) {
        return Err(PublicError::Malformed(format!(
            "limit goes from 1 to {MAX_LOGS}"
        )));
    }
    let environment_id =
        bots::environment_id(&state.db, id, access.user_id, &query.environment).await?;
    // One more than asked, to know whether an older page exists. A cursor whose
    // run expired has nothing older left: comparing with NULL matches no row.
    let mut runs = sqlx::query_as!(
        Run,
        "SELECT id, trigger, success, error, duration_ms, created_at
         FROM executions
         WHERE environment_id = $1
           AND ($2::bool IS NULL OR success = $2)
           AND ($3::bigint IS NULL OR (created_at, id) < (
             SELECT c.created_at, c.id FROM executions c WHERE c.id = $3 AND c.environment_id = $1
           ))
         ORDER BY created_at DESC, id DESC
         LIMIT $4",
        environment_id,
        query.success,
        query.before,
        limit + 1,
    )
    .fetch_all(&state.db)
    .await?;
    let limit = usize::try_from(limit).unwrap_or(usize::MAX);
    let more = runs.len() > limit;
    runs.truncate(limit);
    Ok(Logs {
        next: runs.last().filter(|_| more).map(|run| run.id),
        runs,
    })
}

#[derive(Debug, Deserialize)]
pub struct StatsQuery {
    #[serde(default = "production")]
    pub environment: String,
    pub days: Option<i32>,
}

pub async fn stats(
    state: &AppState,
    access: &Access,
    id: Uuid,
    query: &StatsQuery,
) -> Result<BotUsageStats, PublicError> {
    check(access, Scope::LogsRead, id)?;
    let days = query.days.unwrap_or(DEFAULT_STATS_DAYS);
    if !(1..=MAX_STATS_DAYS).contains(&days) {
        return Err(PublicError::Malformed(format!(
            "days goes from 1 to {MAX_STATS_DAYS}"
        )));
    }
    let environment_id =
        bots::environment_id(&state.db, id, access.user_id, &query.environment).await?;
    Ok(bots::compute_bot_usage_stats(&state.db, environment_id, days).await?)
}

/// Failed runs carry what `logs:read` protects: a token without it cannot have
/// them sent to an address it chooses.
fn check_events(access: &Access, events: &[EventKind]) -> Result<(), AccessError> {
    if events.contains(&EventKind::RunsFailed) {
        access.require(Scope::LogsRead)?;
    }
    Ok(())
}

/// The webhook a token names on a bot it reaches.
fn webhook_ref(access: &Access, bot_id: Uuid, id: Uuid) -> Result<WebhookRef, PublicError> {
    check(access, Scope::WebhooksManage, bot_id)?;
    Ok(WebhookRef {
        owner_id: access.user_id,
        bot_id,
        id,
    })
}

pub async fn webhooks(
    state: &AppState,
    access: &Access,
    bot_id: Uuid,
) -> Result<Vec<Webhook>, PublicError> {
    check(access, Scope::WebhooksManage, bot_id)?;
    Ok(outgoing_webhooks::list(state, access.user_id, bot_id).await?)
}

pub async fn create_webhook(
    state: &AppState,
    access: &Access,
    bot_id: Uuid,
    new: NewWebhook,
) -> Result<WebhookWithSecret, PublicError> {
    check(access, Scope::WebhooksManage, bot_id)?;
    check_events(access, &new.events)?;
    Ok(outgoing_webhooks::create(state, access.user_id, bot_id, new).await?)
}

pub async fn update_webhook(
    state: &AppState,
    access: &Access,
    bot_id: Uuid,
    id: Uuid,
    changes: WebhookChanges,
) -> Result<Webhook, PublicError> {
    let webhook = webhook_ref(access, bot_id, id)?;
    match &changes.events {
        Some(events) => check_events(access, events)?,
        None if changes.url.is_some() || changes.enabled == Some(true) => {
            let events = outgoing_webhooks::find(state, webhook).await?.events;
            check_events(access, &events)?;
        }
        None => {}
    }
    Ok(outgoing_webhooks::update(state, webhook, changes).await?)
}

pub async fn delete_webhook(
    state: &AppState,
    access: &Access,
    bot_id: Uuid,
    id: Uuid,
) -> Result<(), PublicError> {
    let webhook = webhook_ref(access, bot_id, id)?;
    Ok(outgoing_webhooks::delete(state, webhook).await?)
}

pub async fn renew_webhook_secret(
    state: &AppState,
    access: &Access,
    bot_id: Uuid,
    id: Uuid,
) -> Result<WebhookWithSecret, PublicError> {
    let webhook = webhook_ref(access, bot_id, id)?;
    Ok(outgoing_webhooks::renew_secret(state, webhook).await?)
}

pub async fn test_webhook(
    state: &AppState,
    access: &Access,
    bot_id: Uuid,
    id: Uuid,
) -> Result<Delivery, PublicError> {
    let webhook = webhook_ref(access, bot_id, id)?;
    Ok(outgoing_webhooks::test(state, webhook).await?)
}

pub async fn webhook_deliveries(
    state: &AppState,
    access: &Access,
    bot_id: Uuid,
    id: Uuid,
) -> Result<Vec<Delivery>, PublicError> {
    let webhook = webhook_ref(access, bot_id, id)?;
    Ok(outgoing_webhooks::deliveries(state, webhook).await?)
}

pub async fn replay_webhook_delivery(
    state: &AppState,
    access: &Access,
    bot_id: Uuid,
    id: Uuid,
    delivery_id: Uuid,
) -> Result<Delivery, PublicError> {
    let webhook = webhook_ref(access, bot_id, id)?;
    Ok(outgoing_webhooks::replay(state, webhook, delivery_id).await?)
}
