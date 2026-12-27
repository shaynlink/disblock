//! The MCP server over HTTP, called by the SDK's own client and by requests of
//! older clients.

use reqwest::{Method, StatusCode};
use rmcp::model::{CallToolRequestParams, ClientConfig, ContentBlock};
use rmcp::service::RunningService;
use rmcp::transport::StreamableHttpClientTransport;
use rmcp::transport::streamable_http_client::StreamableHttpClientTransportConfig;
use rmcp::{RoleClient, ServiceExt as _};
use serde_json::{Value, json};
use sqlx::PgPool;

use crate::access::Scope;
use crate::public_api::tests::{Harness, program};

type Client = RunningService<RoleClient, ClientConfig>;

async fn connect(api: &Harness, token: &str) -> Client {
    let config =
        StreamableHttpClientTransportConfig::with_uri(format!("http://{}/mcp", api.address))
            .auth_header(token);
    ClientConfig::default()
        .serve(StreamableHttpClientTransport::from_config(config))
        .await
        .expect("connection")
}

/// Whether the tool failed, and its text.
async fn call(client: &Client, tool: &'static str, arguments: Value) -> (bool, String) {
    let Value::Object(arguments) = arguments else {
        panic!("arguments are an object");
    };
    let result = client
        .call_tool(CallToolRequestParams::new(tool).with_arguments(arguments))
        .await
        .expect("tool answer");
    let text = match result.content.as_slice() {
        [ContentBlock::Text(text)] => text.text.clone(),
        other => panic!("one text expected, got {other:?}"),
    };
    (result.is_error == Some(true), text)
}

async fn read(client: &Client, tool: &'static str, arguments: Value) -> Value {
    let (failed, text) = call(client, tool, arguments).await;
    assert!(!failed, "{tool}: {text}");
    serde_json::from_str(&text).expect("JSON answer")
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_assistant_reads_and_checks_a_bot(db: PgPool) {
    let api = Harness::new(db).await;
    api.insert_version(1, Some(api.fixture.production)).await;
    sqlx::query!("UPDATE bots SET name = 'My Bot'")
        .execute(&api.db)
        .await
        .expect("name");
    sqlx::query!(
        "INSERT INTO executions (bot_id, environment_id, trigger, success, error, duration_ms)
         VALUES ($1, $1, '/ping', true, NULL, 5), ($1, $1, '/ping', false, 'Missing Access', 7)",
        api.fixture.bot,
    )
    .execute(&api.db)
    .await
    .expect("executions");
    let token = api
        .token(api.owner, &[Scope::BotsRead, Scope::LogsRead], None)
        .await;
    let client = connect(&api, &token).await;

    let tools = client.list_all_tools().await.expect("tools");
    assert_eq!(tools.len(), 14);
    for tool in &tools {
        let annotations = tool.annotations.as_ref().expect("annotations");
        let writes = [
            "save_version",
            "deploy_to_test",
            "deploy_to_production",
            "replay_webhook_delivery",
        ];
        assert_eq!(
            annotations.read_only_hint,
            Some(!writes.contains(&tool.name.as_ref())),
            "{}",
            tool.name
        );
        assert_eq!(
            annotations.destructive_hint.unwrap_or_default(),
            tool.name == "deploy_to_production",
            "{}",
            tool.name
        );
        assert!(annotations.title.is_some(), "{}", tool.name);
        assert!(tool.description.is_some(), "{}", tool.name);
    }

    let bots = read(&client, "list_bots", json!({})).await;
    assert_eq!(bots[0]["name"], "My Bot");
    let bot = json!({ "bot": "my bot" });
    let detail = read(&client, "get_bot", bot.clone()).await;
    assert_eq!(detail["environments"][0]["version"], 1);
    let versions = read(&client, "list_versions", bot.clone()).await;
    assert_eq!(versions[0]["version"], 1);
    let online = read(&client, "get_program", bot.clone()).await;
    let saved = read(
        &client,
        "get_program",
        json!({ "bot": api.fixture.bot, "version": 1 }),
    )
    .await;
    assert_eq!(online, saved);
    let checked = read(
        &client,
        "validate_program",
        json!({ "bot": "My Bot", "program": online["program"] }),
    )
    .await;
    assert_eq!(checked["valid"], true);
    let logs = read(
        &client,
        "get_logs",
        json!({ "bot": "My Bot", "failed_only": true }),
    )
    .await;
    assert_eq!(logs["runs"].as_array().map(Vec::len), Some(1));
    assert_eq!(logs["runs"][0]["error"], "Missing Access");
    let stats = read(&client, "get_stats", json!({ "bot": "My Bot", "days": 7 })).await;
    assert_eq!(stats["total_runs"], 2);

    let (_, overview) = call(&client, "describe_program_format", json!({})).await;
    assert!(overview.contains("- slash_command:"));
    let reply = read(
        &client,
        "describe_program_format",
        json!({ "names": ["reply"] }),
    )
    .await;
    assert!(reply["described"]["Statement.reply"].is_object());
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_tool_that_fails_says_why(db: PgPool) {
    let api = Harness::new(db).await;
    let token = api.token(api.owner, &[Scope::BotsRead], None).await;
    let client = connect(&api, &token).await;
    let id = api.fixture.bot;
    for (tool, arguments, expected) in [
        ("get_bot", json!({ "bot": "unknown" }), "(not_found)"),
        ("get_program", json!({ "bot": id }), "(not_deployed)"),
        ("get_logs", json!({ "bot": id }), "(insufficient_scope)"),
        (
            "describe_program_format",
            json!({ "names": ["teleport"] }),
            "`teleport`",
        ),
    ] {
        let (failed, text) = call(&client, tool, arguments).await;
        assert!(failed, "{tool}: {text}");
        assert!(text.contains(expected), "{tool}: {text}");
    }

    let mut invalid = program();
    invalid["handlers"][0]["trigger"]["name"] = json!("Not Valid");
    let checked = read(
        &client,
        "validate_program",
        json!({ "bot": id, "program": invalid }),
    )
    .await;
    assert_eq!(checked["errors"][0]["code"], "invalid_program");
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_assistant_saves_and_deploys(db: PgPool) {
    let api = Harness::new(db).await;
    api.insert_version(1, Some(api.fixture.production)).await;
    api.hold().await;
    let bot = api.fixture.bot;
    let token = api
        .token(
            api.owner,
            &[Scope::BotsRead, Scope::ProgramsWrite, Scope::DeployTest],
            None,
        )
        .await;
    let client = connect(&api, &token).await;

    let mut changed = program();
    changed["handlers"][0]["actions"][0]["content"] = json!("Pong!");
    let save = json!({ "bot": "bot", "program": changed, "base_version": 1 });
    let saved = read(&client, "save_version", save.clone()).await;
    assert_eq!(saved["version"], 2);
    let (failed, text) = call(&client, "save_version", save).await;
    assert!(failed && text.contains("(version_conflict)"), "{text}");

    let deploy = json!({ "bot": bot, "version": 2 });
    let test = read(&client, "deploy_to_test", deploy.clone()).await;
    assert_eq!(
        (&test["name"], &test["version"]),
        (&json!("test"), &json!(2))
    );
    let (failed, text) = call(&client, "deploy_to_production", deploy).await;
    assert!(failed && text.contains("(insufficient_scope)"), "{text}");

    changed["handlers"][0]["trigger"]["name"] = json!("Not Valid");
    let (failed, text) = call(
        &client,
        "save_version",
        json!({ "bot": bot, "program": changed, "base_version": 2 }),
    )
    .await;
    assert!(failed);
    let issue: Value = serde_json::from_str(&text).expect("issue");
    assert_eq!(issue["code"], "invalid_program");
    assert_eq!(issue["location"]["handler"], 0);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_client_without_a_token_learns_how_to_get_one(db: PgPool) {
    let api = Harness::new(db).await;
    let public_url = &api.state.config.public_url;
    let url = format!("http://{}/mcp", api.address);
    let response = api
        .state
        .http
        .post(&url)
        .json(&json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list" }))
        .send()
        .await
        .expect("response");
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    let metadata = format!("{public_url}/.well-known/oauth-protected-resource/mcp");
    assert_eq!(
        response.headers()["www-authenticate"],
        format!(
            "Bearer resource_metadata=\"{metadata}\", \
             scope=\"bots:read logs:read programs:write webhooks:manage deploy:test deploy:production\""
        )
    );
    let document: Value = api
        .state
        .http
        .get(format!(
            "http://{}/.well-known/oauth-protected-resource/mcp",
            api.address
        ))
        .send()
        .await
        .expect("metadata")
        .json()
        .await
        .expect("metadata body");
    assert_eq!(document["resource"], format!("{public_url}/mcp"));
    assert_eq!(
        document["scopes_supported"],
        json!([
            "bots:read",
            "logs:read",
            "programs:write",
            "webhooks:manage",
            "deploy:test",
            "deploy:production"
        ])
    );

    // A web application asks first whether it may call.
    let preflight = api
        .state
        .http
        .request(Method::OPTIONS, &url)
        .header("origin", "https://example.com")
        .header("access-control-request-method", "POST")
        .header(
            "access-control-request-headers",
            "authorization,mcp-method,mcp-param-bot",
        )
        .send()
        .await
        .expect("preflight");
    assert_eq!(preflight.status(), StatusCode::OK);
    assert_eq!(
        preflight.headers()["access-control-allow-headers"],
        "authorization,mcp-method,mcp-param-bot"
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_server_card_is_public(db: PgPool) {
    let api = Harness::new(db).await;
    let response = api
        .state
        .http
        .get(format!("http://{}/mcp/server-card", api.address))
        .send()
        .await
        .expect("card");
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()["content-type"],
        "application/mcp-server-card+json"
    );
    assert_eq!(response.headers()["access-control-allow-origin"], "*");
    let card: Value = response.json().await.expect("card body");
    assert_eq!(card["name"], "org.disblock/disblock");
    // The format allows 100 characters.
    assert!(card["description"].as_str().expect("description").len() <= 100);
    assert_eq!(
        card["remotes"],
        json!([{
            "type": "streamable-http",
            "url": format!("{}/mcp", api.state.config.public_url),
        }])
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn older_clients_need_no_session(db: PgPool) {
    let api = Harness::new(db).await;
    let token = api.token(api.owner, &[Scope::BotsRead], None).await;
    let send = async |body: Value| {
        api.state
            .http
            .post(format!("http://{}/mcp", api.address))
            .bearer_auth(&token)
            // The proxy in front of the server names the public host.
            .header("host", "disblock.org")
            .header("accept", "application/json, text/event-stream")
            .header("mcp-protocol-version", "2025-11-25")
            .json(&body)
            .send()
            .await
            .expect("response")
    };
    let response = send(json!({
        "jsonrpc": "2.0", "id": 1, "method": "initialize",
        "params": {
            "protocolVersion": "2025-11-25", "capabilities": {},
            "clientInfo": { "name": "old", "version": "1" },
        },
    }))
    .await;
    assert!(response.headers().get("mcp-session-id").is_none());
    let answer: Value = response.json().await.expect("initialized");
    assert_eq!(answer["result"]["protocolVersion"], "2025-11-25");
    assert_eq!(answer["result"]["serverInfo"]["name"], "disblock");

    let answer: Value = send(json!({
        "jsonrpc": "2.0", "id": 2, "method": "tools/call",
        "params": { "name": "list_bots", "arguments": {} },
    }))
    .await
    .json()
    .await
    .expect("tool answer");
    assert_eq!(answer["result"]["isError"], false);
}
