//! The public API, versioned under `/api/v1`: a stable contract for scripts and
//! applications, opened by a token (`access`) and never by the session cookie.
//! Its responses may gain fields; none is renamed or removed within `v1`.

#[cfg(test)]
mod cli_tests;
pub mod service;
#[cfg(test)]
pub mod tests;

use axum::extract::rejection::{JsonRejection, PathRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::{Json, Router, routing};
use axum_extra::extract::WithRejection;
use serde::Deserialize;
use serde_json::json;
use uuid::Uuid;

use crate::AppState;
use crate::access::Access;
use crate::bots::BotUsageStats;
use crate::error::ApiError;
use service::{
    Bot, BotDetail, Environment, Logs, LogsQuery, Me, NewVersion, PublicError, StatsQuery,
    Validation, ValidationResult, Version, VersionProgram, production,
};

type PathOf<T> = WithRejection<Path<T>, PublicError>;
type QueryOf<T> = WithRejection<Query<T>, PublicError>;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/v1/me", routing::get(me))
        .route("/v1/bots", routing::get(list_bots))
        .route("/v1/bots/{id}", routing::get(get_bot))
        .route("/v1/bots/{id}/program", routing::get(deployed_program))
        .route(
            "/v1/bots/{id}/versions",
            routing::get(list_versions).post(save_version),
        )
        .route(
            "/v1/bots/{id}/versions/{version}",
            routing::get(get_version),
        )
        .route(
            "/v1/bots/{id}/environments/{environment}/deployments",
            routing::post(deploy),
        )
        .route("/v1/bots/{id}/validate", routing::post(validate))
        .route("/v1/bots/{id}/logs", routing::get(logs))
        .route("/v1/bots/{id}/stats", routing::get(stats))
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

/// Always a JSON object with `error`, for people, and `code`, for programs.
impl IntoResponse for PublicError {
    fn into_response(self) -> Response {
        let (code, message) = self.describe();
        let mut body = json!({ "error": message, "code": code });
        let status = match self {
            Self::Access(error) => return error.into_response(),
            Self::Malformed(_) => StatusCode::BAD_REQUEST,
            Self::NotDeployed | Self::Missing(_) => StatusCode::NOT_FOUND,
            Self::Program(issue) => {
                body["location"] = json!(issue.location);
                match issue.plan {
                    Some(plan) => {
                        body["plan"] = json!(plan);
                        StatusCode::PAYMENT_REQUIRED
                    }
                    None => StatusCode::UNPROCESSABLE_ENTITY,
                }
            }
            Self::Api(error) => {
                error.log();
                if let ApiError::VersionConflict { latest } = error {
                    body["version"] = json!(latest);
                }
                error.status()
            }
        };
        (status, Json(body)).into_response()
    }
}

async fn me(access: Access) -> Json<Me> {
    Json(service::me(access))
}

async fn list_bots(
    State(state): State<AppState>,
    access: Access,
) -> Result<Json<Vec<Bot>>, PublicError> {
    Ok(Json(service::list_bots(&state, &access).await?))
}

async fn get_bot(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path(id), _): PathOf<Uuid>,
) -> Result<Json<BotDetail>, PublicError> {
    Ok(Json(service::bot(&state, &access, id).await?))
}

/// Production unless the query names another environment.
#[derive(Debug, Deserialize)]
struct EnvironmentQuery {
    #[serde(default = "production")]
    environment: String,
}

async fn deployed_program(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path(id), _): PathOf<Uuid>,
    WithRejection(Query(query), _): QueryOf<EnvironmentQuery>,
) -> Result<Json<VersionProgram>, PublicError> {
    let program = service::online_program(&state, &access, id, &query.environment).await?;
    Ok(Json(program))
}

async fn list_versions(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path(id), _): PathOf<Uuid>,
) -> Result<Json<Vec<Version>>, PublicError> {
    Ok(Json(service::versions(&state, &access, id).await?))
}

async fn save_version(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path(id), _): PathOf<Uuid>,
    WithRejection(Json(body), _): WithRejection<Json<NewVersion>, PublicError>,
) -> Result<(StatusCode, Json<Version>), PublicError> {
    let version = service::save_version(&state, &access, id, body).await?;
    Ok((StatusCode::CREATED, Json(version)))
}

#[derive(Debug, Deserialize)]
struct Deployment {
    version: i32,
}

/// Answers with the environment as it is now.
async fn deploy(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path((id, environment)), _): PathOf<(Uuid, String)>,
    WithRejection(Json(body), _): WithRejection<Json<Deployment>, PublicError>,
) -> Result<Json<Environment>, PublicError> {
    let environment = service::deploy(&state, &access, id, &environment, body.version).await?;
    Ok(Json(environment))
}

async fn get_version(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path((id, version)), _): PathOf<(Uuid, i32)>,
) -> Result<Json<VersionProgram>, PublicError> {
    Ok(Json(service::version(&state, &access, id, version).await?))
}

async fn validate(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path(id), _): PathOf<Uuid>,
    WithRejection(Json(body), _): WithRejection<Json<Validation>, PublicError>,
) -> Result<Json<ValidationResult>, PublicError> {
    Ok(Json(service::validate(&state, &access, id, body).await?))
}

async fn logs(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path(id), _): PathOf<Uuid>,
    WithRejection(Query(query), _): QueryOf<LogsQuery>,
) -> Result<Json<Logs>, PublicError> {
    Ok(Json(service::logs(&state, &access, id, &query).await?))
}

async fn stats(
    State(state): State<AppState>,
    access: Access,
    WithRejection(Path(id), _): PathOf<Uuid>,
    WithRejection(Query(query), _): QueryOf<StatsQuery>,
) -> Result<Json<BotUsageStats>, PublicError> {
    Ok(Json(service::stats(&state, &access, id, &query).await?))
}
