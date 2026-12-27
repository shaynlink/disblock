//! The `disblock` command against this API, from the browser sign-in on.

use std::fs;
use std::sync::Arc;

use clap::Parser as _;
use disblock_cli::{Cli, CliError, Environment};
use reqwest::Url;
use serde_json::{Value, json};
use sqlx::PgPool;
use tempfile::TempDir;
use tokio::net::TcpListener;
use uuid::Uuid;

use crate::AppState;
use crate::access::hash_token;
use crate::public_api::tests::{hold, program};
use crate::tests::{serve_public, test_state};
use disblock_core::test_support::{EnvironmentFixture, bot_with_environments, subscribe};

const SESSION: &str = "cli-session";

struct Terminal {
    db: PgPool,
    state: AppState,
    url: String,
    fixture: EnvironmentFixture,
    folder: TempDir,
    environment: Environment,
}

impl Terminal {
    /// A computer whose browser is signed in to Disblock and answers `approved`.
    async fn new(db: PgPool, approved: bool) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("listener");
        let url = format!("http://{}", listener.local_addr().expect("address"));
        let (mut state, _log_writer) = test_state(db.clone());
        Arc::get_mut(&mut state.config)
            .expect("only owner")
            .public_url
            .clone_from(&url);
        serve_public(listener, state.clone());
        let fixture = bot_with_environments(&db).await;
        sqlx::query!(
            "INSERT INTO sessions (token_hash, user_id, expires_at)
             SELECT $1, owner_id, now() + interval '1 day' FROM bots WHERE id = $2",
            hash_token(SESSION),
            fixture.bot,
        )
        .execute(&db)
        .await
        .expect("session");
        let folder = tempfile::tempdir().expect("folder");
        let http = state.http.clone();
        let environment = Environment {
            config_dir: folder.path().join("config"),
            token: None,
            open_browser: Box::new(move |address| {
                tokio::spawn(answer_consent(http.clone(), address.to_owned(), approved));
                Ok(())
            }),
            read_token: Box::new(|| Ok("  disblock_pat_mistyped\n".to_owned())),
        };
        Self {
            db,
            state,
            url,
            fixture,
            folder,
            environment,
        }
    }

    async fn run(&self, args: &[&str]) -> Result<(bool, String), CliError> {
        let command = ["disblock", "--url", &self.url];
        let cli = Cli::try_parse_from(command.iter().chain(args)).expect("arguments");
        let mut out = Vec::new();
        let success = disblock_cli::run(cli, &self.environment, &mut out).await?;
        Ok((success, String::from_utf8(out).expect("text")))
    }

    async fn text(&self, args: &[&str]) -> String {
        let (success, text) = self.run(args).await.expect("command");
        assert!(success, "{text}");
        text
    }

    fn credentials(&self) -> Value {
        let text = fs::read(self.environment.config_dir.join("credentials.json"));
        serde_json::from_slice(&text.expect("credentials")).expect("JSON")
    }

    /// Make the access token old enough to be renewed before the next call.
    fn expire(&self) {
        let mut credentials = self.credentials();
        credentials[&self.url]["expires_at"] = json!("2020-01-01T00:00:00Z");
        fs::write(
            self.environment.config_dir.join("credentials.json"),
            credentials.to_string(),
        )
        .expect("saved");
    }

    async fn insert_runs(&self, triggers: i32) {
        sqlx::query!(
            "INSERT INTO executions (bot_id, environment_id, trigger, success, error, duration_ms)
             SELECT $1, $1, 'run ' || n, n % 2 = 1,
                    CASE WHEN n % 2 = 0 THEN E'Missing\\n\\u001b[31mAccess' END, n
             FROM generate_series(1, $2::int) AS n",
            self.fixture.bot,
            triggers,
        )
        .execute(&self.db)
        .await
        .expect("executions");
    }
}

/// What the consent page does, then the redirect the browser follows.
async fn answer_consent(http: reqwest::Client, address: String, approved: bool) {
    let page = Url::parse(&address).expect("address");
    let mut api = page.clone();
    api.set_path("/api/oauth/authorization");
    let answer: Value = http
        .post(api)
        .header("cookie", format!("disblock_session={SESSION}"))
        .json(&json!({
            "approved": approved,
            "scopes": ["bots:read", "logs:read", "programs:write", "deploy:test"],
            "bot_ids": null,
        }))
        .send()
        .await
        .expect("consent")
        .json()
        .await
        .expect("consent body");
    let redirect = Url::parse(answer["redirect_to"].as_str().expect("redirect")).expect("url");
    // Browsers ask for an icon too, which must not end the sign-in.
    let mut icon = redirect.clone();
    icon.set_path("/favicon.ico");
    let icon = http.get(icon).send().await.expect("icon");
    assert_eq!(icon.status(), 404);
    let page = http.get(redirect).send().await.expect("callback");
    assert_eq!(page.status(), 200);
}

#[sqlx::test(migrations = "../../migrations")]
async fn signs_in_renews_and_signs_out(db: PgPool) {
    let terminal = Terminal::new(db, true).await;
    assert!(matches!(
        terminal.run(&["bots"]).await,
        Err(CliError::SignedOut)
    ));
    assert!(terminal.text(&["login"]).await.starts_with("Signed in to"));
    let whoami = terminal.text(&["whoami"]).await;
    assert!(
        whoami.contains("bots:read, logs:read, programs:write, deploy:test"),
        "{whoami}"
    );

    let before = terminal.credentials();
    terminal.expire();
    terminal.text(&["whoami"]).await;
    let after = terminal.credentials();
    let refresh = |credentials: &Value| credentials[&terminal.url]["refresh_token"].clone();
    assert_ne!(refresh(&before), refresh(&after));

    let access_token = after[&terminal.url]["access_token"]
        .as_str()
        .expect("access token")
        .to_owned();
    terminal.text(&["logout"]).await;
    assert_eq!(terminal.credentials(), json!({}));
    let response = terminal
        .state
        .http
        .get(format!("{}/api/v1/me", terminal.url))
        .bearer_auth(access_token)
        .send()
        .await
        .expect("response");
    assert_eq!(response.status(), 401);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_sign_in_ended_elsewhere_is_forgotten(db: PgPool) {
    let terminal = Terminal::new(db, true).await;
    terminal.text(&["login"]).await;
    sqlx::query!("DELETE FROM oauth_grants")
        .execute(&terminal.db)
        .await
        .expect("revoked");
    assert!(matches!(
        terminal.run(&["bots"]).await,
        Err(CliError::SignInExpired)
    ));
    assert!(matches!(
        terminal.run(&["bots"]).await,
        Err(CliError::SignedOut)
    ));
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_refused_sign_in_keeps_nothing(db: PgPool) {
    let terminal = Terminal::new(db, false).await;
    assert!(matches!(
        terminal.run(&["login"]).await,
        Err(CliError::Login(_))
    ));
    assert!(matches!(
        terminal.run(&["login", "--with-token"]).await,
        Err(CliError::Api { status: 401, .. })
    ));
    assert!(!terminal.environment.config_dir.exists());
}

#[sqlx::test(migrations = "../../migrations")]
async fn reads_and_checks_bots(db: PgPool) {
    let terminal = Terminal::new(db, true).await;
    terminal.text(&["login"]).await;
    let bot = terminal.fixture.bot;
    let id = bot.to_string();
    let program = json!({ "handlers": [{
        "trigger": { "type": "slash_command", "name": "ping", "description": "Ping" },
        "actions": [{ "type": "reply", "content": "Pong", "ephemeral": false }],
    }] });
    let version = sqlx::query_scalar!(
        "INSERT INTO bot_versions (bot_id, version, summary, workspace, program)
         VALUES ($1, 1, 'First', '{}', $2) RETURNING id",
        bot,
        program,
    )
    .fetch_one(&terminal.db)
    .await
    .expect("version");
    sqlx::query!(
        "UPDATE bot_environments SET deployed_version_id = $2 WHERE id = $1",
        terminal.fixture.production,
        version,
    )
    .execute(&terminal.db)
    .await
    .expect("deployment");
    sqlx::query!("UPDATE bots SET name = 'My Bot' WHERE id = $1", bot)
        .execute(&terminal.db)
        .await
        .expect("name");

    assert!(terminal.text(&["bots"]).await.contains("My Bot"));
    assert!(terminal.text(&["status", "my bot"]).await.contains("v1"));
    assert!(terminal.text(&["versions", &id]).await.contains("First"));
    assert!(matches!(
        terminal.run(&["status", "other"]).await,
        Err(CliError::UnknownBot(_))
    ));
    let missing = Uuid::new_v4().to_string();
    assert!(matches!(
        terminal.run(&["status", &missing]).await,
        Err(CliError::Api { status: 404, .. })
    ));

    let file = terminal.folder.path().join("bot.json");
    let path = file.to_str().expect("path");
    terminal.text(&["pull", "My Bot", "-o", path]).await;
    let pulled: Value =
        serde_json::from_slice(&fs::read(&file).expect("file")).expect("pulled JSON");
    assert_eq!(pulled["version"], 1);
    let printed = terminal.text(&["pull", &id, "--version", "1"]).await;
    assert_eq!(
        serde_json::from_str::<Value>(&printed).expect("printed JSON"),
        pulled
    );
    terminal.text(&["validate", &id, path]).await;

    // A program alone is accepted as well as a pulled version.
    let mut invalid = program;
    invalid["handlers"][0]["trigger"]["name"] = json!("Not Valid");
    fs::write(&file, invalid.to_string()).expect("file");
    let (valid, message) = terminal
        .run(&["validate", &id, path])
        .await
        .expect("answer");
    assert!(!valid);
    assert!(message.contains("Not Valid"), "{message}");
}

#[sqlx::test(migrations = "../../migrations")]
async fn pushes_and_deploys_a_program(db: PgPool) {
    let terminal = Terminal::new(db, true).await;
    hold(&terminal.db, &terminal.state, &terminal.fixture).await;
    terminal.text(&["login"]).await;
    let id = terminal.fixture.bot.to_string();
    let file = terminal.folder.path().join("bot.json");
    let path = file.to_str().expect("path");

    // A program alone does not say which version it was made from.
    fs::write(&file, program().to_string()).expect("file");
    assert!(matches!(
        terminal.run(&["push", &id, path]).await,
        Err(CliError::NoBase(_))
    ));
    let saved = terminal.text(&["push", &id, path, "--base", "0"]).await;
    assert_eq!(saved, "Saved v1, not online yet\n");
    let written: Value = serde_json::from_slice(&fs::read(&file).expect("file")).expect("JSON");
    assert_eq!(written, program(), "the file stays as it was");

    // A pulled file can be pushed again and again.
    terminal
        .text(&["pull", &id, "--version", "1", "-o", path])
        .await;
    terminal.text(&["push", &id, path]).await;
    let saved = terminal.text(&["push", &id, path]).await;
    assert_eq!(saved, "Saved v3, not online yet\n");
    let written: Value = serde_json::from_slice(&fs::read(&file).expect("file")).expect("JSON");
    assert_eq!(written["version"], 3);
    assert_eq!(written.get("base_version"), None);
    assert!(matches!(
        terminal.run(&["push", &id, path, "--base", "2"]).await,
        Err(CliError::Outdated(_))
    ));

    assert!(matches!(
        terminal.run(&["promote", &id]).await,
        Err(CliError::NothingToPromote)
    ));
    let deployed = terminal.text(&["deploy", &id, "3"]).await;
    assert!(deployed.starts_with("v3 is deployed in test"), "{deployed}");
    // Production was not ticked when signing in.
    assert!(matches!(
        terminal.run(&["promote", &id]).await,
        Err(CliError::Api { status: 403, .. })
    ));
    sqlx::query!("UPDATE oauth_grants SET scopes = array_append(scopes, 'deploy:production')")
        .execute(&terminal.db)
        .await
        .expect("permission");
    let promoted = terminal.text(&["promote", &id]).await;
    assert!(
        promoted.starts_with("v3 is deployed in production"),
        "{promoted}"
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn shows_runs_oldest_first_without_terminal_codes(db: PgPool) {
    let terminal = Terminal::new(db, true).await;
    terminal.text(&["login"]).await;
    let id = terminal.fixture.bot.to_string();
    assert_eq!(terminal.text(&["logs", &id]).await, "No run\n");
    terminal.insert_runs(150).await;

    // More than one page of the API.
    let logs = terminal.text(&["logs", &id, "-n", "120"]).await;
    let lines: Vec<&str> = logs.lines().collect();
    assert_eq!(lines.len(), 120);
    assert!(
        lines[0].ends_with("ok          31 ms  run 31"),
        "{}",
        lines[0]
    );
    assert!(
        lines[119].ends_with("run 150: Missing [31mAccess"),
        "{}",
        lines[119]
    );

    let failed = terminal
        .text(&["--json", "logs", &id, "--failed", "-n", "2"])
        .await;
    let runs: Vec<Value> = failed
        .lines()
        .map(|line| serde_json::from_str(line).expect("one JSON object per line"))
        .collect();
    assert_eq!(runs.len(), 2);
    assert_eq!(runs[1]["trigger"], "run 150");

    let stats = terminal.text(&["stats", &id]).await;
    assert!(
        stats.starts_with("150 runs in 14 days, 75 failed (50 %)"),
        "{stats}"
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn manages_webhooks(db: PgPool) {
    let mut terminal = Terminal::new(db, true).await;
    let owner = sqlx::query_scalar!(
        "SELECT owner_id FROM bots WHERE id = $1",
        terminal.fixture.bot
    )
    .fetch_one(&terminal.db)
    .await
    .expect("owner");
    let token = "disblock_pat_webhooks";
    sqlx::query!(
        "INSERT INTO personal_access_tokens (id, user_id, name, token_hash, hint, scopes)
         VALUES ($1, $2, 'test', $3, 'hint', '{bots:read,logs:read,webhooks:manage}')",
        Uuid::new_v4(),
        owner,
        hash_token(token),
    )
    .execute(&terminal.db)
    .await
    .expect("token");
    terminal.environment.token = Some(token.to_owned());
    subscribe(&terminal.db, terminal.fixture.bot, Some("pro")).await;
    let bot = terminal.fixture.bot.to_string();

    let none = terminal.text(&["webhooks", "list", "bot"]).await;
    assert_eq!(none, "No webhook\n");
    let created = terminal
        .text(&[
            "--json",
            "webhooks",
            "create",
            "bot",
            "https://example.com/hook",
            "--events",
            "bot.suspended,runs.failed",
        ])
        .await;
    let created: Value = serde_json::from_str(&created).expect("JSON");
    assert_eq!(created["events"], json!(["runs.failed", "bot.suspended"]));
    let id = created["id"].as_str().expect("id");
    let listed = terminal.text(&["webhooks", "list", &bot]).await;
    assert!(listed.contains("https://example.com/hook"), "{listed}");

    let renewed = terminal
        .text(&["webhooks", "renew-secret", "bot", id])
        .await;
    assert!(renewed.contains("Signing secret: whsec_"), "{renewed}");
    terminal.text(&["webhooks", "test", "bot", id]).await;
    let off = terminal
        .text(&[
            "webhooks",
            "update",
            "bot",
            id,
            "--off",
            "--events",
            "token.rejected",
            "--address",
            "https://example.com/new",
        ])
        .await;
    assert!(
        off.contains("is off: token.rejected to https://example.com/new"),
        "{off}"
    );
    let deliveries = terminal.text(&["webhooks", "deliveries", "bot", id]).await;
    assert!(
        deliveries.contains("the webhook was turned off"),
        "{deliveries}"
    );
    let delivery = deliveries
        .lines()
        .nth(1)
        .and_then(|line| line.split_whitespace().next())
        .expect("delivery");
    terminal
        .text(&["webhooks", "update", "bot", id, "--on"])
        .await;
    let replayed = terminal
        .text(&["webhooks", "replay", "bot", id, delivery])
        .await;
    assert!(replayed.contains(delivery), "{replayed}");
    terminal.text(&["webhooks", "delete", "bot", id]).await;
    assert!(matches!(
        terminal.run(&["webhooks", "test", "bot", id]).await,
        Err(CliError::Api { status: 404, .. })
    ));
}
