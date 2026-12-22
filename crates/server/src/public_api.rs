//! The public API, versioned under `/api/v1`: a stable contract for scripts and
//! applications, opened by a token (`access`) and never by the session cookie.
//! Its responses may gain fields; none is renamed or removed within `v1`.

#[cfg(test)]
mod cli_tests;
#[cfg(test)]
mod tests;

use axum::extract::rejection::{JsonRejection, PathRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::{Json, Router, routing};
use axum_extra::extract::WithRejection;
use disblock_program::{
    ErrorLocation, Handler, PROGRAM_VERSION, Program, Statement, StepRef, Subflow,
};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::types::Json as DbJson;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use crate::access::{Access, AccessError, Scope};
use crate::bots::{self, BotUsageStats};
use crate::error::ApiError;
use crate::plans::{BotPlan, Plan};

const DEFAULT_LOGS: i64 = 50;
const MAX_LOGS: i64 = 100;
const DEFAULT_STATS_DAYS: i32 = 14;
const MAX_STATS_DAYS: i32 = 30;
/// Serde lists every block it knows when it meets an unknown one.
const MAX_FORMAT_ERROR_CHARS: usize = 300;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/v1/me", routing::get(me))
        .route("/v1/bots", routing::get(list_bots))
        .route("/v1/bots/{id}", routing::get(get_bot))
        .route("/v1/bots/{id}/program", routing::get(deployed_program))
        .route("/v1/bots/{id}/versions", routing::get(list_versions))
        .route(
            "/v1/bots/{id}/versions/{version}",
            routing::get(get_version),
        )
        .route("/v1/bots/{id}/validate", routing::post(validate))
        .route("/v1/bots/{id}/logs", routing::get(logs))
        .route("/v1/bots/{id}/stats", routing::get(stats))
}

/// An error of the public API: always a JSON object with `error`, for people,
/// and `code`, for programs.
#[derive(Debug)]
enum PublicError {
    Access(AccessError),
    Api(ApiError),
    /// The path, query or body does not have the expected form.
    Malformed(String),
    /// The environment exists but runs no program.
    NotDeployed,
}

impl From<AccessError> for PublicError {
    fn from(error: AccessError) -> Self {
        Self::Access(error)
    }
}

impl From<ApiError> for PublicError {
    fn from(error: ApiError) -> Self {
        Self::Api(error)
    }
}

impl From<sqlx::Error> for PublicError {
    fn from(error: sqlx::Error) -> Self {
        Self::Api(error.into())
    }
}

impl From<PathRejection> for PublicError {
    fn from(rejection: PathRejection) -> Self {
        Self::Malformed(rejection.body_text())
    }
}

impl From<QueryRejection> for PublicError {
    fn from(rejection: QueryRejection) -> Self {
        Self::Malformed(rejection.body_text())
    }
}

impl From<JsonRejection> for PublicError {
    fn from(rejection: JsonRejection) -> Self {
        Self::Malformed(rejection.body_text())
    }
}

impl IntoResponse for PublicError {
    fn into_response(self) -> Response {
        let (status, code, message) = match self {
            Self::Access(error) => return error.into_response(),
            Self::Malformed(message) => (StatusCode::BAD_REQUEST, "bad_request", message),
            Self::NotDeployed => (
                StatusCode::NOT_FOUND,
                "not_deployed",
                "no version is online in this environment".to_owned(),
            ),
            Self::Api(error) => {
                error.log();
                let code = match &error {
                    ApiError::NotFound => "not_found",
                    ApiError::BadRequest(_) => "bad_request",
                    ApiError::Discord(_) => "discord_unavailable",
                    _ => "internal_error",
                };
                (error.status(), code, error.to_string())
            }
        };
        (status, Json(json!({ "error": message, "code": code }))).into_response()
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
struct Me {
    id: Uuid,
    username: String,
    scopes: Vec<Scope>,
    /// The only bots the token reaches; `null` for all of them.
    bot_ids: Option<Vec<Uuid>>,
}

async fn me(access: Access) -> Json<Me> {
    Json(Me {
        id: access.user_id,
        username: access.username,
        scopes: access.scopes,
        bot_ids: access.bot_ids,
    })
}

#[derive(Debug, Serialize)]
struct Bot {
    id: Uuid,
    application_id: String,
    name: String,
    enabled: bool,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

async fn list_bots(
    State(state): State<AppState>,
    access: Access,
) -> Result<Json<Vec<Bot>>, AccessError> {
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
    Ok(Json(bots))
}

#[derive(Debug, Serialize)]
struct Environment {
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
struct BotDetail {
    #[serde(flatten)]
    bot: Bot,
    plan: Plan,
    environments: Vec<Environment>,
}

async fn get_bot(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path(id), _): WithRejection<Path<Uuid>, PublicError>,
) -> Result<Json<BotDetail>, PublicError> {
    check(&access, Scope::BotsRead, id)?;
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
    let environments = sqlx::query_as!(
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
    .await?;
    Ok(Json(BotDetail {
        bot,
        plan: bot_plan(&state, &access, id).await?,
        environments,
    }))
}

async fn bot_plan(state: &AppState, access: &Access, id: Uuid) -> Result<Plan, PublicError> {
    let bot_plan = BotPlan::load(&state.db, id, Some(access.user_id))
        .await?
        .ok_or(ApiError::NotFound)?;
    Ok(bot_plan.plan)
}

#[derive(Debug, Serialize)]
struct Version {
    version: i32,
    summary: String,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

/// A version with its program, in the form `validate` accepts.
#[derive(Debug, Serialize)]
struct VersionProgram {
    #[serde(flatten)]
    version: Version,
    /// The version of the program format, not of the bot.
    program_version: u8,
    program: Program,
}

/// Production unless the query names another environment.
#[derive(Debug, Deserialize)]
struct EnvironmentQuery {
    #[serde(default = "production")]
    environment: String,
}

fn production() -> String {
    "production".to_owned()
}

/// The program online in an environment.
async fn deployed_program(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path(id), _): WithRejection<Path<Uuid>, PublicError>,
    WithRejection(Query(query), _): WithRejection<Query<EnvironmentQuery>, PublicError>,
) -> Result<Json<VersionProgram>, PublicError> {
    check(&access, Scope::BotsRead, id)?;
    let environment_id =
        bots::environment_id(&state.db, id, access.user_id, &query.environment).await?;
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
    Ok(Json(VersionProgram {
        version: Version {
            version: row.version,
            summary: row.summary,
            created_at: row.created_at,
        },
        program_version: PROGRAM_VERSION,
        program: row.program.0,
    }))
}

/// The versions the bot's plan keeps, latest first.
async fn list_versions(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path(id), _): WithRejection<Path<Uuid>, PublicError>,
) -> Result<Json<Vec<Version>>, PublicError> {
    check(&access, Scope::BotsRead, id)?;
    let plan = bot_plan(&state, &access, id).await?;
    let versions = sqlx::query_as!(
        Version,
        "SELECT version, summary, created_at FROM bot_versions
         WHERE bot_id = $1 ORDER BY version DESC LIMIT $2",
        id,
        plan.limits().versions,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(versions))
}

async fn get_version(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path((id, version)), _): WithRejection<Path<(Uuid, i32)>, PublicError>,
) -> Result<Json<VersionProgram>, PublicError> {
    check(&access, Scope::BotsRead, id)?;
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
    Ok(Json(VersionProgram {
        version: Version {
            version: row.version,
            summary: row.summary,
            created_at: row.created_at,
        },
        program_version: PROGRAM_VERSION,
        program: row.program.0,
    }))
}

/// A program to check. The other fields of a downloaded version are ignored.
#[derive(Debug, Deserialize)]
struct Validation {
    #[serde(default = "current_program_version")]
    program_version: u8,
    program: Value,
}

const fn current_program_version() -> u8 {
    PROGRAM_VERSION
}

#[derive(Debug, Serialize)]
struct ValidationResult {
    valid: bool,
    errors: Vec<ProgramIssue>,
}

/// Why a program cannot be saved on the bot.
#[derive(Debug, Serialize)]
struct ProgramIssue {
    code: &'static str,
    message: String,
    /// Where in the program, counted from 0; `null` when it is as a whole.
    location: Option<Box<ErrorLocation>>,
    /// The first plan that allows the program, with `plan_required`.
    #[serde(skip_serializing_if = "Option::is_none")]
    plan: Option<Plan>,
}

/// Check a program as saving it on the bot would, and save nothing. The check
/// stops at the first error.
async fn validate(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path(id), _): WithRejection<Path<Uuid>, PublicError>,
    WithRejection(Json(body), _): WithRejection<Json<Validation>, PublicError>,
) -> Result<Json<ValidationResult>, PublicError> {
    check(&access, Scope::BotsRead, id)?;
    // A bot of another account is not found, whatever the program.
    bot_plan(&state, &access, id).await?;
    let issue = match read_program(body) {
        Ok(program) => {
            match bots::validate_program_for_bot(&state, id, access.user_id, &program).await {
                Ok(_) => None,
                Err(ApiError::ProgramError { message, location }) => Some(ProgramIssue {
                    code: "invalid_program",
                    message,
                    location: Some(location),
                    plan: None,
                }),
                Err(ApiError::PlanRequired {
                    message,
                    plan,
                    location,
                }) => Some(ProgramIssue {
                    code: "plan_required",
                    message,
                    location,
                    plan: Some(plan),
                }),
                Err(error) => return Err(error.into()),
            }
        }
        Err(issue) => Some(*issue),
    };
    Ok(Json(ValidationResult {
        valid: issue.is_none(),
        errors: issue.into_iter().collect(),
    }))
}

fn read_program(body: Validation) -> Result<Program, Box<ProgramIssue>> {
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
    Program::deserialize(&body.program).map_err(|error| {
        let (place, location, error) = faulty_part(&body.program)
            .map_or((String::new(), None, error), |part| {
                (format!("{}: ", part.place), Some(part.location), part.error)
            });
        malformed(format!("{place}{}", format_error(&error)), location)
    })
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
struct LogsQuery {
    #[serde(default = "production")]
    environment: String,
    /// Only the runs that succeeded, or only those that failed.
    success: Option<bool>,
    limit: Option<i64>,
    /// The `next` of the previous page.
    before: Option<i64>,
}

#[derive(Debug, Serialize)]
struct Run {
    id: i64,
    trigger: String,
    success: bool,
    error: Option<String>,
    duration_ms: i32,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

#[derive(Debug, Serialize)]
struct Logs {
    runs: Vec<Run>,
    /// What to send as `before` for older runs; `null` on the last page.
    next: Option<i64>,
}

/// The runs of an environment, latest first.
async fn logs(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path(id), _): WithRejection<Path<Uuid>, PublicError>,
    WithRejection(Query(query), _): WithRejection<Query<LogsQuery>, PublicError>,
) -> Result<Json<Logs>, PublicError> {
    check(&access, Scope::LogsRead, id)?;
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
    Ok(Json(Logs {
        next: runs.last().filter(|_| more).map(|run| run.id),
        runs,
    }))
}

#[derive(Debug, Deserialize)]
struct StatsQuery {
    #[serde(default = "production")]
    environment: String,
    days: Option<i32>,
}

async fn stats(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path(id), _): WithRejection<Path<Uuid>, PublicError>,
    WithRejection(Query(query), _): WithRejection<Query<StatsQuery>, PublicError>,
) -> Result<Json<BotUsageStats>, PublicError> {
    check(&access, Scope::LogsRead, id)?;
    let days = query.days.unwrap_or(DEFAULT_STATS_DAYS);
    if !(1..=MAX_STATS_DAYS).contains(&days) {
        return Err(PublicError::Malformed(format!(
            "days goes from 1 to {MAX_STATS_DAYS}"
        )));
    }
    let environment_id =
        bots::environment_id(&state.db, id, access.user_id, &query.environment).await?;
    Ok(Json(
        bots::compute_bot_usage_stats(&state.db, environment_id, days).await?,
    ))
}
