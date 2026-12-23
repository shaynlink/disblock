//! The public API over HTTP, opened by personal tokens.

use reqwest::{Method, StatusCode};
use serde_json::{Value, json};
use sqlx::PgPool;
use std::net::SocketAddr;
use uuid::Uuid;

use crate::AppState;
use crate::access::{Scope, hash_token, scope_names};
use crate::plans::{Plan, best_plan};
use crate::test_support::{EnvironmentFixture, bot_with_environments};
use crate::tests::{spawn_public, test_state};

const PING: &str = r#"{"handlers":[{"trigger":{"type":"slash_command","name":"ping","description":"Ping"},"actions":[{"type":"reply","content":"Pong","ephemeral":false}]}]}"#;

pub struct Harness {
    pub db: PgPool,
    pub state: AppState,
    pub address: SocketAddr,
    pub fixture: EnvironmentFixture,
    pub owner: Uuid,
}

impl Harness {
    pub async fn new(db: PgPool) -> Self {
        let (state, _log_writer) = test_state(db.clone());
        let address = spawn_public(state.clone()).await;
        let fixture = bot_with_environments(&db).await;
        let owner = owner_of(&db, fixture.bot).await;
        Self {
            db,
            state,
            address,
            fixture,
            owner,
        }
    }

    pub async fn token(&self, owner: Uuid, scopes: &[Scope], bots: Option<&[Uuid]>) -> String {
        let id = Uuid::new_v4();
        let token = format!("disblock_pat_{id}");
        sqlx::query!(
            "INSERT INTO personal_access_tokens (id, user_id, name, token_hash, hint, scopes, bot_ids)
             VALUES ($1, $2, 'test', $3, 'hint', $4, $5)",
            id,
            owner,
            hash_token(&token),
            &scope_names(scopes),
            bots,
        )
        .execute(&self.db)
        .await
        .expect("token");
        token
    }

    async fn call(
        &self,
        method: Method,
        token: &str,
        path: &str,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let mut request = self
            .state
            .http
            .request(method, format!("http://{}/api/v1{path}", self.address))
            .bearer_auth(token);
        if let Some(body) = body {
            request = request.json(&body);
        }
        let response = request.send().await.expect("response");
        (response.status(), response.json().await.expect("JSON body"))
    }

    async fn get(&self, token: &str, path: &str) -> (StatusCode, Value) {
        self.call(Method::GET, token, path, None).await
    }

    async fn validate(&self, token: &str, body: Value) -> (StatusCode, Value) {
        let path = format!("/bots/{}/validate", self.fixture.bot);
        self.call(Method::POST, token, &path, Some(body)).await
    }

    pub async fn insert_version(&self, version: i32, environment: Option<Uuid>) {
        let id = sqlx::query_scalar!(
            "INSERT INTO bot_versions (bot_id, version, summary, workspace, program)
             VALUES ($1, $2, 'Ping', '{\"private\":true}', $3) RETURNING id",
            self.fixture.bot,
            version,
            program(),
        )
        .fetch_one(&self.db)
        .await
        .expect("version");
        if let Some(environment) = environment {
            sqlx::query!(
                "UPDATE bot_environments SET deployed_version_id = $2 WHERE id = $1",
                environment,
                id,
            )
            .execute(&self.db)
            .await
            .expect("deployment");
        }
    }

    async fn subscribe(&self, plan: &str) {
        sqlx::query!(
            "INSERT INTO bot_subscriptions
               (bot_id, stripe_subscription_id, stripe_customer_id, status, plan, source_event_created_at)
             VALUES ($1, 'sub_1', 'cus_1', 'active', $2, now())",
            self.fixture.bot,
            plan,
        )
        .execute(&self.db)
        .await
        .expect("subscription");
    }
}

pub fn program() -> Value {
    serde_json::from_str(PING).expect("program")
}

async fn owner_of(db: &PgPool, bot: Uuid) -> Uuid {
    sqlx::query_scalar!("SELECT owner_id FROM bots WHERE id = $1", bot)
        .fetch_one(db)
        .await
        .expect("owner")
}

#[sqlx::test(migrations = "../../migrations")]
async fn reads_a_bot_and_its_versions(db: PgPool) {
    let api = Harness::new(db).await;
    let token = api.token(api.owner, &[Scope::BotsRead], None).await;
    let bot = format!("/bots/{}", api.fixture.bot);
    api.insert_version(1, Some(api.fixture.production)).await;
    api.insert_version(2, None).await;

    let (status, detail) = api.get(&token, &bot).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(detail["plan"], "free");
    assert_eq!(detail["environments"][0]["name"], "production");
    assert_eq!(detail["environments"][0]["version"], 1);
    assert_eq!(detail["environments"][1]["name"], "test");
    assert_eq!(detail["environments"][1]["version"], Value::Null);

    let (_, versions) = api.get(&token, &format!("{bot}/versions")).await;
    assert_eq!(versions[0]["version"], 2);
    assert_eq!(versions[1]["version"], 1);

    let (status, online) = api.get(&token, &format!("{bot}/program")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(online["version"], 1);
    assert_eq!(online["program"]["handlers"][0]["trigger"]["name"], "ping");
    assert_eq!(online.get("workspace"), None);
    let (_, second) = api.get(&token, &format!("{bot}/versions/2")).await;
    assert_eq!(second["program"], online["program"]);
    // What is read back is accepted as it is.
    let (_, checked) = api.validate(&token, second).await;
    assert_eq!(checked, json!({ "valid": true, "errors": [] }));

    let (status, body) = api
        .get(&token, &format!("{bot}/program?environment=test"))
        .await;
    assert_eq!(
        (status, &body["code"]),
        (StatusCode::NOT_FOUND, &json!("not_deployed"))
    );
    let (status, body) = api
        .get(&token, &format!("{bot}/program?environment=staging"))
        .await;
    assert_eq!(
        (status, &body["code"]),
        (StatusCode::NOT_FOUND, &json!("not_found"))
    );
    let (status, _) = api.get(&token, &format!("{bot}/versions/3")).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_token_reaches_only_its_bots_and_scopes(db: PgPool) {
    let api = Harness::new(db).await;
    let other = bot_with_environments(&api.db).await.bot;
    let stranger = owner_of(&api.db, other).await;
    let id = api.fixture.bot;
    let routes = [
        (Scope::BotsRead, format!("/bots/{id}")),
        (Scope::BotsRead, format!("/bots/{id}/program")),
        (Scope::BotsRead, format!("/bots/{id}/versions")),
        (Scope::BotsRead, format!("/bots/{id}/versions/1")),
        (Scope::LogsRead, format!("/bots/{id}/logs")),
        (Scope::LogsRead, format!("/bots/{id}/stats")),
    ];
    api.insert_version(1, Some(api.fixture.production)).await;
    let every = [Scope::BotsRead, Scope::LogsRead];
    let full = api.token(api.owner, &every, None).await;
    let foreign = api.token(stranger, &every, None).await;
    // Limited to a bot that is not the one asked for.
    let limited = api.token(api.owner, &every, Some(&[other])).await;
    let reader = api.token(api.owner, &[Scope::BotsRead], None).await;
    let logger = api.token(api.owner, &[Scope::LogsRead], None).await;
    for (scope, path) in &routes {
        let denied = match scope {
            Scope::BotsRead => &logger,
            _ => &reader,
        };
        assert_eq!(api.get(&full, path).await.0, StatusCode::OK, "{path}");
        assert_eq!(
            api.get(&foreign, path).await.0,
            StatusCode::NOT_FOUND,
            "{path}"
        );
        assert_eq!(
            api.get(&limited, path).await.0,
            StatusCode::NOT_FOUND,
            "{path}"
        );
        assert_eq!(
            api.get(denied, path).await.0,
            StatusCode::FORBIDDEN,
            "{path}"
        );
    }
    let check = json!({ "program": program() });
    assert_eq!(
        api.validate(&foreign, check.clone()).await.0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        api.validate(&limited, check.clone()).await.0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(api.validate(&logger, check).await.0, StatusCode::FORBIDDEN);
}

#[sqlx::test(migrations = "../../migrations")]
async fn validation_says_what_to_fix_and_saves_nothing(db: PgPool) {
    let api = Harness::new(db).await;
    let token = api.token(api.owner, &[Scope::BotsRead], None).await;
    let first_error = async |program: Value| {
        let (status, result) = api.validate(&token, json!({ "program": program })).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(result["valid"], false);
        result["errors"][0].clone()
    };

    let mut invalid = program();
    invalid["handlers"][0]["trigger"]["name"] = json!("Not Valid");
    let error = first_error(invalid).await;
    assert_eq!(error["code"], "invalid_program");
    assert_eq!(error["location"]["handler"], 0);

    let mut unknown = program();
    unknown["handlers"][0]["actions"]
        .as_array_mut()
        .expect("actions")
        .push(json!({ "type": "teleport" }));
    let error = first_error(unknown).await;
    assert_eq!(error["code"], "invalid_format");
    assert_eq!(
        error["message"],
        "trigger #1, action #2: unknown variant `teleport`"
    );
    assert_eq!(
        error["location"],
        json!({ "handler": 0, "steps": [{ "index": 1 }] })
    );

    let error = first_error(json!({ "handlers": [], "extra": 1 })).await;
    assert_eq!(error["code"], "invalid_format");
    assert_eq!(error["location"], Value::Null);

    let hourly = json!({ "handlers": [{
        "trigger": { "type": "schedule", "interval": 1, "unit": "hours" },
        "actions": [{ "type": "send_message", "channel_id": "123456789012345678", "content": "Hi" }]
    }] });
    let error = first_error(hourly).await;
    assert_eq!(error["code"], "plan_required");
    assert_eq!(error["plan"], "pro");

    let (_, result) = api
        .validate(
            &token,
            json!({ "program_version": 1, "program": program() }),
        )
        .await;
    assert_eq!(result["errors"][0]["code"], "invalid_format");

    for body in [json!({}), json!([])] {
        let (status, error) = api.validate(&token, body).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(error["code"], "bad_request");
    }
    let saved = sqlx::query_scalar!(r#"SELECT count(*) AS "count!" FROM bot_versions"#)
        .fetch_one(&api.db)
        .await
        .expect("versions");
    assert_eq!(saved, 0);
}

#[sqlx::test(migrations = "../../migrations")]
async fn pages_through_the_runs_of_an_environment(db: PgPool) {
    let api = Harness::new(db).await;
    let token = api.token(api.owner, &[Scope::LogsRead], None).await;
    // Several runs share a timestamp, as the batched history writes them.
    sqlx::query!(
        "INSERT INTO executions (bot_id, environment_id, trigger, success, duration_ms, created_at)
         SELECT $1, CASE WHEN n = 8 THEN $2::uuid ELSE $1::uuid END, 'run ' || n, n % 2 = 0, n,
                now() - interval '1 hour' + (n / 3) * interval '1 second'
         FROM generate_series(1, 8) AS n",
        api.fixture.bot,
        api.fixture.test,
    )
    .execute(&api.db)
    .await
    .expect("executions");
    let logs = format!("/bots/{}/logs", api.fixture.bot);

    let mut seen = Vec::new();
    let mut path = format!("{logs}?limit=3");
    loop {
        let (status, page) = api.get(&token, &path).await;
        assert_eq!(status, StatusCode::OK);
        for run in page["runs"].as_array().expect("runs") {
            seen.push(run["trigger"].as_str().expect("trigger").to_owned());
        }
        let Some(next) = page["next"].as_i64() else {
            break;
        };
        path = format!("{logs}?limit=3&before={next}");
    }
    let expected: Vec<String> = (1..=7).rev().map(|n| format!("run {n}")).collect();
    assert_eq!(seen, expected);

    let (_, failed) = api.get(&token, &format!("{logs}?success=false")).await;
    assert_eq!(failed["runs"].as_array().map(Vec::len), Some(4));
    assert_eq!(failed["next"], Value::Null);
    let (_, test) = api.get(&token, &format!("{logs}?environment=test")).await;
    assert_eq!(test["runs"][0]["trigger"], "run 8");
    let (_, stats) = api
        .get(&token, &format!("/bots/{}/stats?days=7", api.fixture.bot))
        .await;
    assert_eq!(stats["total_runs"], 7);
    assert_eq!(stats["failed_runs"], 4);

    for query in ["limit=0", "limit=101", "limit=x", "success=maybe"] {
        let (status, error) = api.get(&token, &format!("{logs}?{query}")).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{query}");
        assert_eq!(error["code"], "bad_request");
    }
    let (status, error) = api.get(&token, "/bots/not-an-id/logs").await;
    assert_eq!(
        (status, &error["code"]),
        (StatusCode::BAD_REQUEST, &json!("bad_request"))
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_paid_bot_raises_the_limit_of_its_account(db: PgPool) {
    let api = Harness::new(db).await;
    let token = api.token(api.owner, &[Scope::BotsRead], None).await;
    while api
        .state
        .limits
        .check_account(api.owner, Plan::Free)
        .is_ok()
    {}
    assert_eq!(
        api.get(&token, "/me").await.0,
        StatusCode::TOO_MANY_REQUESTS
    );

    api.subscribe("pro").await;
    assert_eq!(
        best_plan(&api.db, api.owner).await.expect("plan"),
        Plan::Pro
    );
    assert_eq!(api.get(&token, "/me").await.0, StatusCode::OK);
}
