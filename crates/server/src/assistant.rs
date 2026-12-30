//! What the assistant of the user's browser needs to work on the open bot, for
//! the tools the editor offers it (`web/src/webmcp`). It saves nothing.

use axum::extract::{Path, Query, State};
use axum::{Json, Router, routing};
use disblock_program::{Bilingual, Program};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use uuid::Uuid;

use crate::AppState;
use crate::auth::CurrentUser;
use crate::mcp::format;
use crate::public_api::service::{self, ProgramIssue, PublicError, Validation};
use disblock_core::error::ApiError;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/program-format", routing::get(program_format))
        .route("/bots/{id}/program/check", routing::post(check_program))
}

#[derive(Deserialize)]
struct FormatQuery {
    /// Names to describe, separated by commas. Without them, what exists.
    #[serde(default)]
    names: String,
}

async fn program_format(
    _user: CurrentUser,
    Query(query): Query<FormatQuery>,
) -> Result<Json<Value>, ApiError> {
    let names: Vec<String> = query
        .names
        .split(',')
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map(str::to_owned)
        .collect();
    if names.is_empty() {
        return Ok(Json(json!({ "overview": format::overview() })));
    }
    format::describe(&names).map(Json).map_err(|unknown| {
        ApiError::BadRequest(Bilingual::new(
            format!(
                "nothing is named {unknown} in the program format; ask without names to list what exists"
            ),
            format!(
                "rien ne s'appelle {unknown} dans le format des programmes ; demandez sans nom pour voir ce qui existe"
            ),
        ))
    })
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
enum Checked {
    /// As it would be saved, its optional fields filled in.
    Program(Program),
    /// The first reason it could not be saved.
    Error(Box<ProgramIssue>),
}

async fn check_program(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(id): Path<Uuid>,
    Json(body): Json<Validation>,
) -> Result<Json<Checked>, PublicError> {
    match service::checked_program(&state, id, user.id, &body).await {
        Ok(program) => Ok(Json(Checked::Program(program))),
        Err(PublicError::Program(issue)) => Ok(Json(Checked::Error(issue))),
        Err(error) => Err(error),
    }
}

#[cfg(test)]
mod tests {
    use reqwest::{Method, StatusCode};
    use serde_json::json;
    use sqlx::PgPool;
    use uuid::Uuid;

    use crate::public_api::tests::Harness;

    #[sqlx::test(migrations = "../../migrations")]
    async fn the_format_is_described_to_signed_in_users(db: PgPool) {
        let api = Harness::new(db).await;
        let (status, all) = api.signed_in(Method::GET, "/program-format", None).await;
        assert_eq!(status, StatusCode::OK);
        assert!(
            all["overview"]
                .as_str()
                .is_some_and(|text| text.contains("- slash_command"))
        );

        let path = "/program-format?names=slash_command,reply";
        let (_, some) = api.signed_in(Method::GET, path, None).await;
        assert!(some["described"]["Trigger.slash_command"].is_object());
        assert!(some["described"]["Statement.reply"].is_object());

        let path = "/program-format?names=teleport";
        let (status, error) = api.signed_in(Method::GET, path, None).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert!(
            error["error"]
                .as_str()
                .is_some_and(|text| text.contains("teleport"))
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_checked_program_is_completed_and_not_saved(db: PgPool) {
        let api = Harness::new(db).await;
        let path = format!("/bots/{}/program/check", api.fixture.bot);
        let program = |name: &str| {
            json!({ "program": { "handlers": [{
                "trigger": { "type": "slash_command", "name": name, "description": "Say hi" },
                "actions": [{ "type": "reply", "content": "Hi" }]
            }] } })
        };
        let (status, checked) = api
            .signed_in(Method::POST, &path, Some(program("hi")))
            .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(
            checked["program"]["handlers"][0]["trigger"]["options"],
            json!([])
        );

        let (status, refused) = api
            .signed_in(Method::POST, &path, Some(program("Not Valid")))
            .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(refused["error"]["code"], "invalid_program");
        assert_eq!(refused["error"]["location"]["handler"], 0);

        let elsewhere = format!("/bots/{}/program/check", Uuid::new_v4());
        for body in [program("hi"), program("Not Valid")] {
            let (status, _) = api.signed_in(Method::POST, &elsewhere, Some(body)).await;
            assert_eq!(status, StatusCode::NOT_FOUND);
        }
        let saved = sqlx::query_scalar!(r#"SELECT count(*) AS "count!" FROM bot_versions"#)
            .fetch_one(&api.db)
            .await
            .expect("versions");
        assert_eq!(saved, 0);
    }
}
