//! A bot whose Discord is a local stand-in, for tests.

use std::net::SocketAddr;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError, RwLock};

use disblock_core::crypto::TokenCipher;
use disblock_core::guards::{RateWindow, Settings};
use disblock_core::test_support::bot_with_environments;
use disblock_program::CompiledProgram;
use sqlx::PgPool;
use tokio::io::{AsyncBufReadExt as _, AsyncReadExt as _, AsyncWriteExt as _, BufReader};
use tokio::net::{TcpListener, TcpStream};
use tokio::task::JoinHandle;
use twilight_model::id::Id;
use uuid::Uuid;

use crate::commands::GuildTargets;
use crate::log::ExecutionLog;
use crate::pictures::Pictures;
use crate::{BotContext, BotPresence, GuardShared, Loaded, outbound};

/// What the bot sent to Discord: `METHOD /path` and the JSON body.
pub(crate) type Requests = Arc<Mutex<Vec<(String, serde_json::Value)>>>;

pub(crate) fn sent(requests: &Requests) -> MutexGuard<'_, Vec<(String, serde_json::Value)>> {
    requests.lock().unwrap_or_else(PoisonError::into_inner)
}

/// What Discord answers to the requests that start with a text: a status and a JSON body.
type Answers = Arc<Mutex<Vec<(String, u16, serde_json::Value)>>>;

/// Answer one request: as the test asked, or else Discord refuses bans and accepts
/// everything else.
async fn answer(stream: TcpStream, requests: Requests, answers: Answers) -> std::io::Result<()> {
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
    let asked = answers
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .iter()
        .rev()
        .find(|(start, ..)| request.starts_with(start))
        .map(|(_, status, body)| (*status, body.to_string()));
    let (status, answer) = asked.unwrap_or_else(|| {
        if request.contains("/bans/") {
            let refusal = serde_json::json!({"code": 50013, "message": "Missing Permissions"});
            (403, refusal.to_string())
        } else {
            (200, "{}".to_owned())
        }
    });
    sent(&requests).push((request, serde_json::from_slice(&body).unwrap_or_default()));
    stream
        .write_all(
            format!(
                "HTTP/1.1 {status} \r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{answer}",
                answer.len()
            )
            .as_bytes(),
        )
        .await
}

/// A paid bot loaded with `program`, without temporary voice channels.
pub(crate) fn loaded(program: CompiledProgram) -> Loaded {
    Loaded {
        environment_id: Uuid::nil(),
        bot_id: Uuid::nil(),
        application_id: Id::new(1),
        token: String::new(),
        program,
        guild_targets: GuildTargets::default(),
        presence: BotPresence::default(),
        custom_presence: false,
        over_server_limit: false,
        paid: true,
        watermark: false,
        held: None,
        has_temporary_channels: false,
    }
}

pub(crate) struct Harness {
    pub(crate) db: PgPool,
    pub(crate) bot: BotContext,
    log: JoinHandle<()>,
    pub(crate) requests: Requests,
    answers: Answers,
    address: SocketAddr,
}

impl Harness {
    pub(crate) async fn new(db: PgPool) -> Self {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("listener");
        let address = listener.local_addr().expect("address");
        let requests = Requests::default();
        let received = Arc::clone(&requests);
        let answers = Answers::default();
        let given = Arc::clone(&answers);
        tokio::spawn(async move {
            while let Ok((stream, _)) = listener.accept().await {
                tokio::spawn(answer(stream, Arc::clone(&received), Arc::clone(&given)));
            }
        });

        let ids = bot_with_environments(&db).await;
        let (bot, log) = Self::start(&db, ids.bot, ids.production, address);
        Self {
            db,
            bot,
            log,
            requests,
            answers,
            address,
        }
    }

    /// Make Discord answer this to the requests that start with `METHOD /path`.
    pub(crate) fn discord_answers(&self, start: &str, status: u16, body: serde_json::Value) {
        self.answers
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push((start.to_owned(), status, body));
    }

    /// The same bot in a new process: only the database remains.
    pub(crate) async fn restarted(self) -> Self {
        let (id, environment) = (self.bot.id, self.bot.environment_id);
        drop(self.bot);
        self.log.await.expect("log writer");
        let (bot, log) = Self::start(&self.db, id, environment, self.address);
        Self { bot, log, ..self }
    }

    fn start(
        db: &PgPool,
        id: Uuid,
        environment_id: Uuid,
        address: SocketAddr,
    ) -> (BotContext, JoinHandle<()>) {
        let (log, writer) = ExecutionLog::spawn(db.clone());
        let (suspensions, _) = tokio::sync::mpsc::unbounded_channel();
        let bot = BotContext {
            id,
            environment_id,
            application_id: Id::new(1),
            bot_user_id: OnceLock::new(),
            http: Arc::new(
                twilight_http::Client::builder()
                    .token("token".to_owned())
                    .proxy(address.to_string(), true)
                    .build(),
            ),
            outbound: outbound::client().expect("client"),
            pictures: Arc::new(Pictures::new(reqwest::Client::new(), db.clone(), None)),
            over_server_limit: AtomicBool::new(false),
            held: AtomicBool::new(false),
            paid: AtomicBool::new(false),
            watermark: AtomicBool::new(false),
            watermark_icon: None,
            rate: RateWindow::default(),
            suggestions: RateWindow::default(),
            suggestion_failures: RateWindow::default(),
            page_turns: RateWindow::default(),
            guards: Arc::new(GuardShared {
                settings: RwLock::new(Settings::DEFAULT),
                suspensions,
            }),
            db: db.clone(),
            cipher: TokenCipher::new(&[7; 32]),
            log,
            feed_wakeups: Arc::default(),
            task_wakeups: Arc::default(),
        };
        (bot, writer)
    }

    /// Stop the bot and return the errors it recorded, by trigger, in order.
    pub(crate) async fn recorded(self) -> Vec<(String, Option<String>)> {
        let environment = self.bot.environment_id;
        drop(self.bot);
        self.log.await.expect("log writer");
        executions(&self.db, environment).await
    }
}

pub(crate) async fn executions(db: &PgPool, environment: Uuid) -> Vec<(String, Option<String>)> {
    sqlx::query_as("SELECT trigger, error FROM executions WHERE environment_id = $1 ORDER BY id")
        .bind(environment)
        .fetch_all(db)
        .await
        .expect("executions")
}
