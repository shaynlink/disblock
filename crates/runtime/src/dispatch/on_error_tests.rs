//! The handler for failed runs, against a local stand-in for Discord.

use std::sync::atomic::AtomicBool;
use std::sync::{Mutex, MutexGuard, OnceLock, PoisonError, RwLock};

use disblock_core::crypto::TokenCipher;
use disblock_core::guards::{RateWindow, Settings};
use disblock_core::test_support::bot_with_environments;
use disblock_program::Program;
use serde_json::json;
use sqlx::PgPool;
use tokio::io::{AsyncBufReadExt as _, AsyncReadExt as _, AsyncWriteExt as _, BufReader};
use tokio::net::{TcpListener, TcpStream};
use tokio::task::JoinHandle;
use uuid::Uuid;

use super::reply::{InteractionReply, ReplyState};
use super::*;
use crate::log::ExecutionLog;
use crate::{GuardShared, outbound};

/// What the bot sent to Discord: `METHOD /path` and the JSON body.
pub(super) type Requests = Arc<Mutex<Vec<(String, serde_json::Value)>>>;

pub(super) fn sent(requests: &Requests) -> MutexGuard<'_, Vec<(String, serde_json::Value)>> {
    requests.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Answer one request: Discord refuses bans, and accepts everything else.
async fn answer(stream: TcpStream, requests: Requests) -> std::io::Result<()> {
    let mut stream = BufReader::new(stream);
    let mut first = String::new();
    stream.read_line(&mut first).await?;
    let mut length = 0;
    loop {
        let mut header = String::new();
        if stream.read_line(&mut header).await? == 0 || header == "\r\n" {
            break;
        }
        if let Some((name, value)) = header.split_once(':')
            && name.eq_ignore_ascii_case("content-length")
        {
            length = value.trim().parse().expect("content length");
        }
    }
    let mut body = vec![0; length];
    stream.read_exact(&mut body).await?;
    let request = first
        .trim_end()
        .trim_end_matches(" HTTP/1.1")
        .replace("/api/v10", "");
    let (status, answer) = if request.contains("/bans/") {
        (
            "403 Forbidden",
            r#"{"code":50013,"message":"Missing Permissions"}"#,
        )
    } else {
        ("200 OK", "{}")
    };
    sent(&requests).push((request, serde_json::from_slice(&body).unwrap_or_default()));
    stream
        .write_all(
            format!(
                "HTTP/1.1 {status}\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{answer}",
                answer.len()
            )
            .as_bytes(),
        )
        .await
}

pub(super) struct Harness {
    pub db: PgPool,
    pub bot: BotContext,
    log: JoinHandle<()>,
    pub requests: Requests,
}

impl Harness {
    pub async fn new(db: PgPool) -> Self {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("listener");
        let address = listener.local_addr().expect("address");
        let requests = Requests::default();
        let received = Arc::clone(&requests);
        tokio::spawn(async move {
            while let Ok((stream, _)) = listener.accept().await {
                tokio::spawn(answer(stream, Arc::clone(&received)));
            }
        });

        let ids = bot_with_environments(&db).await;
        let (log, writer) = ExecutionLog::spawn(db.clone());
        let (suspensions, _) = tokio::sync::mpsc::unbounded_channel();
        let bot = BotContext {
            id: ids.bot,
            environment_id: ids.production,
            application_id: Id::new(1),
            bot_user_id: OnceLock::new(),
            http: Arc::new(
                twilight_http::Client::builder()
                    .token("token".to_owned())
                    .proxy(address.to_string(), true)
                    .build(),
            ),
            outbound: outbound::client().expect("client"),
            over_server_limit: AtomicBool::new(false),
            held: AtomicBool::new(false),
            paid: AtomicBool::new(false),
            watermark: AtomicBool::new(false),
            watermark_icon: None,
            rate: RateWindow::default(),
            suggestions: RateWindow::default(),
            suggestion_failures: RateWindow::default(),
            guards: Arc::new(GuardShared {
                settings: RwLock::new(Settings::DEFAULT),
                suspensions,
            }),
            db: db.clone(),
            cipher: TokenCipher::new(&[7; 32]),
            log,
            task_wakeups: Arc::default(),
        };
        Self {
            db,
            bot,
            log: writer,
            requests,
        }
    }

    /// Stop the bot and return the errors it recorded, by trigger, in order.
    pub async fn recorded(self) -> Vec<(String, Option<String>)> {
        let environment = self.bot.environment_id;
        drop(self.bot);
        self.log.await.expect("log writer");
        executions(&self.db, environment).await
    }
}

async fn executions(db: &PgPool, environment: Uuid) -> Vec<(String, Option<String>)> {
    sqlx::query_as("SELECT trigger, error FROM executions WHERE environment_id = $1 ORDER BY id")
        .bind(environment)
        .fetch_all(db)
        .await
        .expect("executions")
}

const TARGET: Target = Target {
    guild_id: Some(Id::new(10)),
    user_id: Some(Id::new(42)),
};

/// `/ban` tries to ban the member, and `on_error` runs `actions`.
fn program(actions: &serde_json::Value) -> CompiledProgram {
    serde_json::from_value::<Program>(json!({"handlers": [
        {"trigger": {"type": "slash_command", "name": "ban", "description": "Ban"},
         "actions": [{"type": "ban", "member_id": "222222222222222222"}]},
        {"trigger": {"type": "on_error"}, "actions": actions},
    ]}))
    .expect("program")
    .compile()
    .expect("compiles")
}

async fn slash_ban(bot: &BotContext, program: &CompiledProgram) {
    let event = Event {
        kind: EventKind::SlashCommand { name: "ban" },
        context: Context {
            user_id: Some(42),
            guild_id: Some(10),
            channel_id: Some(20),
            ..Context::default()
        },
    };
    let reply = Reply::Interaction(InteractionReply {
        id: Id::new(5),
        token: "interaction",
        is_component: false,
        source_message: None,
        original_is_source: false,
        state: ReplyState::Pending,
        answered: false,
        ack: None,
    });
    interactions::run_interaction(bot, program, &event, TARGET, reply, "/ban", "missing").await;
}

fn contents(requests: &Requests) -> Vec<(String, String)> {
    sent(requests)
        .iter()
        .filter_map(|(request, body)| {
            let content = body["content"].as_str()?;
            Some((request.clone(), content.to_owned()))
        })
        .collect()
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_ban_discord_refuses_runs_the_handler_once(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = program(&json!([
        {"type": "send_message", "channel_id": "333333333333333333",
         "content": "{error.trigger} by {user.id} in {channel.id}: {error.message}"},
        {"type": "reply", "content": "I could not ban them.", "ephemeral": true},
        {"type": "ban", "member_id": "222222222222222222"},
    ]));
    slash_ban(&harness.bot, &program).await;

    let bans = sent(&harness.requests)
        .iter()
        .filter(|(request, _)| request.contains("/bans/"))
        .count();
    assert_eq!(bans, 2, "one for the command, one for its handler");
    let messages = contents(&harness.requests);
    assert_eq!(messages.len(), 2, "{messages:?}");
    assert_eq!(messages[0].0, "POST /channels/333333333333333333/messages");
    assert!(
        messages[0]
            .1
            .starts_with("/ban by 42 in 20: could not ban the member"),
        "{}",
        messages[0].1
    );
    // The handler's reply stands in for the usual notice.
    assert_eq!(messages[1].1, "I could not ban them.");

    let recorded = harness.recorded().await;
    let triggers: Vec<_> = recorded
        .iter()
        .map(|(trigger, error)| (trigger.as_str(), error.is_some()))
        .collect();
    assert_eq!(triggers, [("/ban", true), ("failed run", true)]);
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_usual_notice_stays_when_the_handler_does_not_reply(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = program(&json!([
        {"type": "send_message", "channel_id": "333333333333333333", "content": "{error.trigger}"},
    ]));
    slash_ban(&harness.bot, &program).await;

    let contents: Vec<_> = contents(&harness.requests)
        .into_iter()
        .map(|(_, content)| content)
        .collect();
    assert_eq!(contents, ["/ban", FAILURE_NOTICE]);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_reply_with_nobody_to_answer_is_skipped(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = serde_json::from_value::<Program>(json!({"handlers": [
        {"trigger": {"type": "schedule", "interval": 1, "unit": "hours"},
         "actions": [{"type": "throw", "message": {"type": "text", "value": "no luck"}}]},
        {"trigger": {"type": "on_error"}, "actions": [
            {"type": "reply", "content": "Sorry!"},
            {"type": "send_message", "channel_id": "333333333333333333", "content": "{error.message}"},
        ]},
    ]}))
    .expect("program")
    .compile()
    .expect("compiles");
    on_schedule(&harness.bot, &program, program.schedules()[0]).await;

    let messages = contents(&harness.requests);
    assert_eq!(messages.len(), 1, "{messages:?}");
    assert!(messages[0].1.contains("no luck"), "{}", messages[0].1);
    let recorded = harness.recorded().await;
    assert_eq!(recorded.len(), 2);
    assert_eq!(recorded[1], ("failed run".to_owned(), None));
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_handler_counts_as_an_execution_and_stops_with_the_quota(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = program(&json!([
        {"type": "send_message", "channel_id": "333333333333333333", "content": "{error.trigger}"},
    ]));
    slash_ban(&harness.bot, &program).await;
    let used: i32 =
        sqlx::query_scalar("SELECT executions FROM bot_execution_usage WHERE bot_id = $1")
            .bind(harness.bot.id)
            .fetch_one(&harness.db)
            .await
            .expect("usage");
    assert_eq!(used, 2);

    // One execution left: the command takes it.
    sqlx::query("UPDATE bot_execution_usage SET executions = $2 WHERE bot_id = $1")
        .bind(harness.bot.id)
        .bind(disblock_core::plans::Plan::Free.limits().monthly_executions - 1)
        .execute(&harness.db)
        .await
        .expect("usage");
    sent(&harness.requests).clear();
    slash_ban(&harness.bot, &program).await;
    let contents = contents(&harness.requests);
    assert_eq!(contents.len(), 1, "{contents:?}");
    assert_eq!(contents[0].1, FAILURE_NOTICE);
}
