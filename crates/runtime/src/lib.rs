//! Hosts the bots: one gateway connection set per enabled bot, all in this
//! process, with programs swapped in place when their owner saves them.

mod attribution;
mod canvas;
pub mod commands;
pub mod dispatch;
mod feeds;
mod gateway_events;
pub mod interaction_ack;
pub mod interaction_keys;
pub mod log;
mod metrics;
pub mod outbound;
pub mod pending;
mod permits;
mod pictures;
mod quota;
mod schedules;
pub mod servers;
pub mod sessions;
mod tasks;
#[cfg(test)]
mod test_support;
pub mod trace;
mod variables;
mod voice;

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock, PoisonError, RwLock, Weak};

use disblock_program::{
    AtTimeSpec, Bilingual, CompileError, CompiledProgram, French, GatewayNeeds, Program,
    RenderedEmbed, apply_watermark,
};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use thiserror::Error;
use time::OffsetDateTime;
use tokio::sync::{Mutex, mpsc, watch};
use tokio::task::{JoinHandle, JoinSet};
use tokio_util::sync::CancellationToken;

use twilight_gateway::queue::InMemoryQueue;
use twilight_gateway::{
    CloseFrame, ConfigBuilder, EventTypeFlags, Intents, Session, Shard, ShardState,
};
use twilight_http::error::ErrorType;
use twilight_http::request::Request;
use twilight_http::response::marker::ListBody;
use twilight_http::routing::Route;
use twilight_http::{Client, Response};
use twilight_model::application::command::Command;
use twilight_model::application::interaction::Interaction;
use twilight_model::channel::ChannelType;
use twilight_model::channel::message::{AllowedMentions, MentionType};
use twilight_model::gateway::event::Event;
use twilight_model::gateway::payload::outgoing::UpdatePresence;
use twilight_model::gateway::payload::outgoing::update_presence::UpdatePresencePayload;
use twilight_model::gateway::presence::{Activity, ActivityType, MinimalActivity, Status};
use twilight_model::http::interaction::InteractionResponse;
use twilight_model::id::Id;
use twilight_model::id::marker::{ApplicationMarker, ChannelMarker, GuildMarker, UserMarker};
use twilight_model::oauth::{Application, ApplicationFlags};
use uuid::Uuid;

use commands::{CommandKey, GuildTargets, Installation};
use disblock_core::crypto::{CryptoError, TokenCipher};
use disblock_core::events;
use disblock_core::guards::{self, Admission, RateDecision, RateWindow, RunBlock, Settings};
use disblock_core::plans::{BotPlan, Plan};
use disblock_core::storage::ObjectStorage;
use disblock_core::suspension::SuspensionReason;
use dispatch::temporary_voice;
use interaction_ack::AckReceiver;
use log::ExecutionLog;
use pictures::Pictures;
use schedules::Timer;
use voice::VoiceChange;

/// Events the runtime reacts to. Everything else is skipped before parsing.
const EVENTS: EventTypeFlags = EventTypeFlags::READY
    .union(EventTypeFlags::RESUMED)
    .union(EventTypeFlags::GATEWAY_INVALIDATE_SESSION)
    .union(EventTypeFlags::INTERACTION_CREATE)
    .union(EventTypeFlags::MEMBER_ADD)
    .union(EventTypeFlags::MEMBER_REMOVE)
    .union(EventTypeFlags::MEMBER_UPDATE)
    .union(EventTypeFlags::BAN_ADD)
    .union(EventTypeFlags::BAN_REMOVE)
    .union(EventTypeFlags::MESSAGE_CREATE)
    .union(EventTypeFlags::MESSAGE_UPDATE)
    .union(EventTypeFlags::MESSAGE_DELETE)
    .union(EventTypeFlags::REACTION_ADD)
    .union(EventTypeFlags::REACTION_REMOVE)
    .union(EventTypeFlags::THREAD_CREATE)
    .union(EventTypeFlags::CHANNEL_CREATE)
    .union(EventTypeFlags::CHANNEL_UPDATE)
    .union(EventTypeFlags::CHANNEL_DELETE)
    .union(EventTypeFlags::ROLE_CREATE)
    .union(EventTypeFlags::ROLE_UPDATE)
    .union(EventTypeFlags::ROLE_DELETE)
    .union(EventTypeFlags::INVITE_CREATE)
    .union(EventTypeFlags::INVITE_DELETE)
    .union(EventTypeFlags::GUILD_SCHEDULED_EVENTS)
    .union(EventTypeFlags::GUILD_AUDIT_LOG_ENTRY_CREATE)
    .union(EventTypeFlags::STAGE_INSTANCE_CREATE)
    .union(EventTypeFlags::STAGE_INSTANCE_UPDATE)
    .union(EventTypeFlags::STAGE_INSTANCE_DELETE)
    .union(EventTypeFlags::WEBHOOKS_UPDATE)
    .union(EventTypeFlags::GUILD_EMOJIS_UPDATE)
    .union(EventTypeFlags::GUILD_STICKERS_UPDATE)
    .union(EventTypeFlags::AUTO_MODERATION_ACTION_EXECUTION)
    .union(EventTypeFlags::MESSAGE_POLL_VOTE_ADD)
    .union(EventTypeFlags::MESSAGE_POLL_VOTE_REMOVE)
    .union(EventTypeFlags::VOICE_STATE_UPDATE);

/// The events a shard reads: a session that follows voice also needs who is in each channel
/// when it starts, which only the description of the servers tells.
fn events_of(session: &sessions::ShardSession) -> EventTypeFlags {
    if session.follows_voice() {
        EVENTS | EventTypeFlags::GUILD_CREATE | EventTypeFlags::GUILD_DELETE
    } else {
        EVENTS
    }
}

/// How often the temporary voice channels left without anyone are looked for.
const TEMPORARY_VOICE_SWEEP_INTERVAL: Duration = Duration::from_secs(60);
const MAX_RESOURCE_GUILDS: usize = 10;

#[derive(Debug, Error)]
pub enum RuntimeError {
    #[error("bot not found")]
    NotFound,
    #[error(transparent)]
    Database(#[from] sqlx::Error),
    #[error(transparent)]
    Crypto(#[from] CryptoError),
    #[error("the saved program is not valid anymore: {0}")]
    Program(#[from] CompileError),
    /// Discord answered 401: the owner reset the token or deleted the bot.
    #[error("Discord rejected the bot token: it was probably reset")]
    TokenRejected,
    #[error("{0}")]
    Discord(Bilingual),
}

impl French for RuntimeError {
    fn french(&self) -> String {
        match self {
            Self::NotFound => "bot introuvable".to_owned(),
            Self::Database(error) => format!("erreur de base de données : {error}"),
            Self::Crypto(error) => format!("erreur de chiffrement : {error}"),
            Self::Program(error) => format!(
                "le programme enregistré n'est plus valide : {}",
                error.french()
            ),
            Self::TokenRejected => {
                "Discord a refusé le token du bot : il a probablement été réinitialisé".to_owned()
            }
            Self::Discord(message) => message.fr.clone(),
        }
    }
}

impl RuntimeError {
    /// An answer of Discord this server could not read.
    fn unreadable(error: &impl std::fmt::Display) -> Self {
        Self::Discord(Bilingual::new(
            format!("could not read Discord's answer: {error}"),
            format!("la réponse de Discord est illisible : {error}"),
        ))
    }

    /// What a failed call to Discord means; `attempt` says what it was for.
    fn from_http(error: &twilight_http::Error, (attempt, attempt_fr): (&str, &str)) -> Self {
        if is_unauthorized(error) {
            Self::TokenRejected
        } else {
            Self::Discord(Bilingual::new(
                format!("{attempt}: {error}"),
                format!("{attempt_fr} : {error}"),
            ))
        }
    }
}

/// What a running bot shares with its event handlers.
pub struct BotContext {
    /// Stable owner for plans and quotas, which every environment of the bot
    /// shares.
    pub id: Uuid,
    /// The Discord application and gateway worker currently handling this run.
    /// It owns what the run stores: variables, secrets, tasks, debounces,
    /// metrics and execution history.
    pub environment_id: Uuid,
    pub application_id: Id<ApplicationMarker>,
    pub bot_user_id: OnceLock<Id<UserMarker>>,
    pub http: Arc<Client>,
    /// Sends the "HTTP request" blocks; shared by every bot.
    outbound: reqwest::Client,
    /// Loads the images it shows; shared by every bot.
    pictures: Arc<Pictures>,
    /// The bot is in more servers than its plan allows: it answers
    /// interactions with an upgrade notice and ignores gateway events.
    pub over_server_limit: AtomicBool,
    /// Disblock holds the bot (its owner is on the waiting list, or it is
    /// suspended): it answers interactions with a notice and runs nothing.
    pub held: AtomicBool,
    /// The bot has a paid plan: it gets the paid per-minute limit.
    paid: AtomicBool,
    /// The bot's plan adds "Made with Disblock" to the embeds it sends.
    watermark: AtomicBool,
    /// The Disblock icon shown next to the watermark, when Discord can fetch it.
    watermark_icon: Option<Arc<str>>,
    rate: RateWindow,
    /// Suggestions computed for command options, limited apart from the runs.
    suggestions: RateWindow,
    /// Failed suggestions written in the activity log: one a minute, not one a keystroke.
    suggestion_failures: RateWindow,
    /// Pages turned in lists, which run nothing: limited apart from the runs.
    page_turns: RateWindow,
    guards: Arc<GuardShared>,
    db: PgPool,
    /// The same AES key used for bot tokens, retained only by the runtime so it can
    /// interpolate encrypted HTTP secrets immediately before an outbound request.
    cipher: TokenCipher,
    log: ExecutionLog,
    feed_wakeups: Arc<tasks::Wakeups>,
    task_wakeups: Arc<tasks::Wakeups>,
}

impl BotContext {
    /// Whether one more run may start in `minute`, under the per-minute limit
    /// of the bot's plan. A bot over it for too many minutes in a row is held
    /// at once and its suspension requested.
    pub fn admit_run(&self, minute: i64) -> RateDecision {
        let settings = *self
            .guards
            .settings
            .read()
            .unwrap_or_else(PoisonError::into_inner);
        let decision = self.rate.admit(
            minute,
            settings.executions_per_minute(self.paid.load(Ordering::Relaxed)),
            settings.suspend_after(),
        );
        if decision == RateDecision::Suspend && !self.held.swap(true, Ordering::Relaxed) {
            // The receiver lives as long as the runtime.
            let _ = self.guards.suspensions.send(self.id);
        }
        decision
    }

    /// Count one computed suggestion list in `minute`, or refuse it over the per-minute
    /// limit of the bot's plan. Members type fast: going over never suspends the bot.
    pub fn admit_suggestions(&self, minute: i64) -> bool {
        admit_apart(&self.suggestions, minute, self.executions_per_minute())
    }

    /// Count one page turned in `minute`, or refuse it over the per-minute limit of the
    /// bot's plan, without ever suspending the bot.
    pub fn admit_page_turn(&self, minute: i64) -> bool {
        admit_apart(&self.page_turns, minute, self.executions_per_minute())
    }

    fn executions_per_minute(&self) -> u32 {
        self.guards
            .settings
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .executions_per_minute(self.paid.load(Ordering::Relaxed))
    }

    /// Whether a failed suggestion list goes to the activity log.
    pub fn admit_suggestion_failure(&self, minute: i64) -> bool {
        admit_apart(&self.suggestion_failures, minute, 1)
    }

    /// Whether the bot's plan adds the watermark to the embeds it sends.
    pub fn watermarks(&self) -> bool {
        self.watermark.load(Ordering::Relaxed)
    }

    /// Add the watermark to a message's embeds when the bot's plan has it.
    pub fn watermark(&self, embeds: &mut [RenderedEmbed]) {
        if self.watermarks() {
            apply_watermark(embeds, self.watermark_icon.as_deref());
        }
    }

    /// Count `executions` that started in `minute`.
    pub fn record_runs(&self, minute: i64, executions: usize) {
        self.rate
            .record(minute, u32::try_from(executions).unwrap_or(u32::MAX));
    }
}

/// Count one more in `window`, unless `limit` is reached in `minute`.
fn admit_apart(window: &RateWindow, minute: i64, limit: u32) -> bool {
    let admitted = window.admit(minute, limit, u32::MAX) == RateDecision::Allowed;
    if admitted {
        window.record(minute, 1);
    }
    admitted
}

/// What every bot reads of the cost guards: the settings in force, and where
/// to ask for a suspension.
struct GuardShared {
    settings: RwLock<Settings>,
    suspensions: mpsc::UnboundedSender<Uuid>,
}

/// Bot gateway status & activity displayed on Discord.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BotPresence {
    pub status: String,
    pub activity_type: String,
    pub activity_text: String,
}

impl Default for BotPresence {
    fn default() -> Self {
        Self {
            status: "online".to_owned(),
            activity_type: "none".to_owned(),
            activity_text: String::new(),
        }
    }
}

impl BotPresence {
    /// Normalizes and validates user-supplied Discord presence fields.
    pub fn validated(&self) -> Result<Self, Bilingual> {
        let status = self.status.trim().to_ascii_lowercase();
        if !matches!(status.as_str(), "online" | "idle" | "dnd" | "invisible") {
            return Err(Bilingual::new(
                "status must be one of online, idle, dnd, or invisible",
                "le statut doit être online, idle, dnd ou invisible",
            ));
        }

        let activity_type = self.activity_type.trim().to_ascii_lowercase();
        if !matches!(
            activity_type.as_str(),
            "none" | "playing" | "listening" | "watching" | "competing" | "custom"
        ) {
            return Err(Bilingual::new(
                "activity_type must be one of none, playing, listening, watching, competing, or custom",
                "le type d'activité doit être none, playing, listening, watching, competing ou custom",
            ));
        }

        let mut activity_text = self.activity_text.trim().to_owned();
        if activity_type == "none" {
            activity_text.clear();
        } else {
            if activity_text.is_empty() {
                return Err(Bilingual::new(
                    "enter activity text or choose None for activity type",
                    "écrivez le texte de l'activité ou choisissez Aucune comme type",
                ));
            }
            if activity_text.chars().count() > 128 {
                return Err(Bilingual::new(
                    "activity text must be 128 characters or fewer",
                    "le texte de l'activité doit faire au plus 128 caractères",
                ));
            }
        }

        Ok(Self {
            status,
            activity_type,
            activity_text,
        })
    }

    /// Converts the configured presence into Twilight's gateway payload.
    #[must_use]
    pub fn to_payload(&self) -> UpdatePresencePayload {
        let status = match self.status.as_str() {
            "idle" => Status::Idle,
            "dnd" => Status::DoNotDisturb,
            "invisible" => Status::Invisible,
            _ => Status::Online,
        };

        let text = self.activity_text.trim();
        let activities = if text.is_empty() || self.activity_type == "none" {
            Vec::new()
        } else if self.activity_type == "custom" {
            let mut activity = Activity::from(MinimalActivity {
                kind: ActivityType::Custom,
                name: "Custom Status".to_owned(),
                url: None,
            });
            activity.state = Some(text.to_owned());
            vec![activity]
        } else {
            let kind = match self.activity_type.as_str() {
                "listening" => ActivityType::Listening,
                "watching" => ActivityType::Watching,
                "competing" => ActivityType::Competing,
                _ => ActivityType::Playing,
            };
            vec![Activity::from(MinimalActivity {
                kind,
                name: text.to_owned(),
                url: None,
            })]
        };

        UpdatePresencePayload {
            activities,
            afk: false,
            since: None,
            status,
        }
    }

    /// Wraps [`Self::to_payload`] in a live Discord gateway presence command.
    #[must_use]
    pub fn to_command(&self) -> UpdatePresence {
        let mut command = UpdatePresence::new(
            vec![Activity::from(MinimalActivity {
                kind: ActivityType::Playing,
                name: "_".to_owned(),
                url: None,
            })],
            false,
            None,
            Status::Online,
        )
        .expect("non-empty activity makes UpdatePresence::new infallible");
        command.d = self.to_payload();
        command
    }
}

/// An enabled bot: what its interactions run with, and its gateway session.
/// A program with no gateway event and no scheduled task gets no session, unless
/// its owner chose a presence: its commands, components and modal submissions
/// arrive through Discord's outgoing-interaction webhook. It stays here all the
/// same, so its rate window, hold and server count persist between those requests.
struct RunningBot {
    context: Arc<BotContext>,
    program: watch::Sender<Arc<CompiledProgram>>,
    gateway: Option<GatewaySession>,
}

struct GatewaySession {
    presence: watch::Sender<BotPresence>,
    needs: GatewayNeeds,
    cancel: CancellationToken,
    task: JoinHandle<()>,
}

/// Whether the program uses what only a plan with gateway access runs:
/// gateway events or scheduled tasks. Commands, components and modal
/// submissions arrive through Discord's outgoing-interaction webhook.
fn uses_gateway_features(program: &CompiledProgram) -> bool {
    program.gateway_needs() != GatewayNeeds::default()
        || program.feeds().next().is_some()
        || !Timer::of(program).is_empty()
}

struct Inner {
    feeds: feeds::Subscriptions,
    db: PgPool,
    cipher: TokenCipher,
    log: ExecutionLog,
    bots: Mutex<HashMap<Uuid, RunningBot>>,
    /// Bounds the event and interaction handlers running at once.
    events: Arc<permits::EventPermits>,
    interaction_keys: interaction_keys::InteractionKeys,
    guards: Arc<GuardShared>,
    feed_wakeups: Arc<tasks::Wakeups>,
    task_wakeups: Arc<tasks::Wakeups>,
    watermark_icon: Option<Arc<str>>,
    outbound: reqwest::Client,
    pictures: Arc<Pictures>,
}

#[derive(Clone)]
pub struct Runtime {
    inner: Arc<Inner>,
}

/// Privileged gateway intents enabled on a Discord application.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct BotIntents {
    pub members: bool,
    pub message_content: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct BotResources {
    pub guilds: Vec<BotGuildResources>,
}

#[derive(Debug, Clone, Serialize)]
pub struct BotGuildResources {
    pub id: String,
    pub name: String,
    pub icon: Option<String>,
    pub channels: Vec<BotChannelResource>,
    pub roles: Vec<BotRoleResource>,
    pub members: Vec<BotMemberResource>,
}

#[derive(Debug, Clone, Serialize)]
pub struct BotChannelResource {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub parent_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct BotRoleResource {
    pub id: String,
    pub name: String,
    pub color: u32,
    pub managed: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct BotMemberResource {
    pub id: String,
    pub name: String,
    pub username: String,
}

/// How long the Developer Portal gets to save an application: Discord checks
/// the Interactions Endpoint URL first, and saves once Disblock has answered.
const PORTAL_SAVE_DELAY: Duration = Duration::from_secs(10);

/// The Disblock icon of the watermark, served with the web app. Discord only
/// fetches public HTTPS images, so a local app gets the text without icon.
fn watermark_icon(public_url: &str) -> Option<Arc<str>> {
    public_url
        .starts_with("https://")
        .then(|| Arc::from(format!("{public_url}/disblock-icon.png")))
}

#[must_use]
pub fn intents_from_flags(flags: Option<ApplicationFlags>) -> BotIntents {
    let flags = flags.unwrap_or_else(ApplicationFlags::empty);
    BotIntents {
        members: flags.intersects(
            ApplicationFlags::GATEWAY_GUILD_MEMBERS
                | ApplicationFlags::GATEWAY_GUILD_MEMBERS_LIMITED,
        ),
        message_content: flags.intersects(
            ApplicationFlags::GATEWAY_MESSAGE_CONTENT
                | ApplicationFlags::GATEWAY_MESSAGE_CONTENT_LIMITED,
        ),
    }
}

/// A bot's credentials and program, loaded from the database.
struct Loaded {
    environment_id: Uuid,
    bot_id: Uuid,
    application_id: Id<ApplicationMarker>,
    token: String,
    program: CompiledProgram,
    /// Servers the environment registers commands in instead of globally.
    guild_targets: GuildTargets,
    presence: BotPresence,
    /// The owner chose the presence, which Discord only shows during a gateway session.
    custom_presence: bool,
    over_server_limit: bool,
    paid: bool,
    watermark: bool,
    /// Why the bot may not run, if it may not (`guards::run_block`).
    held: Option<RunBlock>,
    /// Temporary voice channels are left: the bot follows voice until they are deleted,
    /// even if its program does not anymore.
    has_temporary_channels: bool,
}

impl Loaded {
    fn gateway_needs(&self) -> GatewayNeeds {
        let needs = self.program.gateway_needs();
        GatewayNeeds {
            voice_states: needs.voice_states || self.has_temporary_channels,
            ..needs
        }
    }

    /// Whether the bot needs the gateway worker: a gateway event to receive, a scheduled
    /// task for the worker's scheduler to run, or a presence to show.
    fn needs_gateway_worker(&self) -> bool {
        self.custom_presence
            || self.gateway_needs() != GatewayNeeds::default()
            || !Timer::of(&self.program).is_empty()
            || !self.program.at_times().is_empty()
            || self.program.feeds().next().is_some()
            || self.program.uses_dynamic_tasks()
    }
}

/// Live gateway/runtime summary for the private monitoring panel.
#[derive(Debug, Clone, Serialize)]
pub struct RuntimeSnapshot {
    pub gateway_sessions: usize,
    pub gateway_held: usize,
    pub gateway_over_server_limit: usize,
}

impl Runtime {
    /// `public_url` is where the web app, and so the Disblock icon of the
    /// watermark, is served.
    pub fn new(
        db: PgPool,
        cipher: TokenCipher,
        log: ExecutionLog,
        public_url: &str,
        storage: Option<ObjectStorage>,
    ) -> reqwest::Result<Self> {
        let outbound = outbound::client()?;
        let pictures = Arc::new(Pictures::new(outbound.clone(), db.clone(), storage));
        let (suspensions, requested) = mpsc::unbounded_channel();
        let runtime = Self {
            inner: Arc::new(Inner {
                db,
                cipher,
                log,
                bots: Mutex::new(HashMap::new()),
                interaction_keys: interaction_keys::InteractionKeys::default(),
                events: Arc::new(permits::EventPermits::new(
                    permits::GLOBAL_HANDLERS,
                    permits::HANDLERS_PER_BOT,
                )),
                guards: Arc::new(GuardShared {
                    settings: RwLock::new(Settings::DEFAULT),
                    suspensions,
                }),
                feeds: Default::default(),
                feed_wakeups: Arc::default(),
                task_wakeups: Arc::default(),
                watermark_icon: watermark_icon(public_url),
                outbound,
                pictures,
            }),
        };
        tokio::spawn(Self::suspend_requested(
            Arc::downgrade(&runtime.inner),
            requested,
        ));
        Ok(runtime)
    }

    /// The HTTP client for addresses users choose: it reaches public ones only.
    pub fn outbound(&self) -> &reqwest::Client {
        &self.inner.outbound
    }

    /// Read the cost guards again, after an admin changed them.
    pub async fn refresh_settings(&self) -> Result<(), sqlx::Error> {
        let settings = Settings::load(&self.inner.db).await?;
        *self
            .inner
            .guards
            .settings
            .write()
            .unwrap_or_else(PoisonError::into_inner) = settings;
        Ok(())
    }

    /// Suspend the bots that stayed over their per-minute limit, and stop them.
    /// The runtime itself holds the sending side: a strong reference here would
    /// keep both alive, and the execution log with them, after a shutdown.
    async fn suspend_requested(inner: Weak<Inner>, mut requested: mpsc::UnboundedReceiver<Uuid>) {
        while let Some(id) = requested.recv().await {
            let Some(inner) = inner.upgrade() else {
                return;
            };
            let runtime = Self { inner };
            match guards::suspend(&runtime.inner.db, id, SuspensionReason::RateLimit, None).await {
                Ok(true) => {
                    tracing::warn!(bot = %id, "suspended for running over the per-minute limit");
                    runtime.stop_bot(id).await;
                }
                Ok(false) => {}
                Err(error) => tracing::error!(bot = %id, %error, "could not suspend the bot"),
            }
        }
    }

    /// Start every enabled bot, after a deploy or a restart.
    pub async fn start_enabled(&self) -> Result<(), RuntimeError> {
        self.refresh_settings().await?;
        self.backfill_public_keys().await?;
        let ids = sqlx::query_scalar!(
            "SELECT e.id FROM bot_environments e JOIN bots b ON b.id = e.bot_id
             WHERE b.enabled AND e.deployed_version_id IS NOT NULL ORDER BY e.created_at",
        )
        .fetch_all(&self.inner.db)
        .await?;
        tracing::info!(count = ids.len(), "starting bots");
        for id in ids {
            if let Err(error) = self.start(id, false).await {
                tracing::warn!(bot = %id, %error, "bot failed to start");
                self.record_failure(id, &error).await;
            }
        }
        Ok(())
    }

    /// Store the interaction public key of environments connected before
    /// Disblock received HTTP interactions, so their endpoint can verify
    /// Discord's signatures without the owner replacing the token.
    async fn backfill_public_keys(&self) -> Result<(), RuntimeError> {
        let ids = sqlx::query_scalar!(
            "SELECT e.id FROM bot_environments e JOIN bots b ON b.id = e.bot_id
             WHERE b.enabled AND e.interaction_public_key = '' ORDER BY e.created_at"
        )
        .fetch_all(&self.inner.db)
        .await?;
        for id in ids {
            match self.fetch_public_key(id).await {
                Ok(key) => {
                    sqlx::query!(
                        "UPDATE bot_environments SET interaction_public_key = $2, updated_at = now()
                         WHERE id = $1 AND interaction_public_key = ''",
                        id,
                        key,
                    )
                    .execute(&self.inner.db)
                    .await?;
                    tracing::info!(bot = %id, "stored the interaction public key");
                }
                Err(error) => {
                    tracing::warn!(bot = %id, %error, "could not fetch the interaction public key");
                }
            }
        }
        Ok(())
    }

    async fn fetch_public_key(&self, id: Uuid) -> Result<String, RuntimeError> {
        let token = self.load_token(id).await?;
        let application = current_application(&bot_client(&token)).await?;
        Ok(application.verify_key)
    }

    /// Let waiting accounts in by order of arrival while the Free capacity has
    /// room, and start their bots. One pass only: the place it keeps for an
    /// account without bots yet is not counted by the next one.
    pub async fn admit_waiting(&self) -> Result<(), sqlx::Error> {
        let admitted = guards::admit_waiting(&self.inner.db, Admission::UpToCap).await?;
        if !admitted.is_empty() {
            tracing::info!(
                count = admitted.len(),
                "let accounts in from the waiting list"
            );
        }
        for owner_id in admitted {
            self.start_bots_of(owner_id).await;
        }
        Ok(())
    }

    /// Start the enabled bots of an account let in from the waiting list.
    pub async fn start_bots_of(&self, owner_id: Uuid) {
        let ids = match sqlx::query_scalar!(
            "SELECT e.id FROM bot_environments e JOIN bots b ON b.id = e.bot_id
             WHERE b.owner_id = $1 AND b.enabled AND e.deployed_version_id IS NOT NULL
             ORDER BY e.created_at",
            owner_id,
        )
        .fetch_all(&self.inner.db)
        .await
        {
            Ok(ids) => ids,
            Err(error) => {
                tracing::error!(user = %owner_id, %error, "could not list the bots to start");
                return;
            }
        };
        for id in ids {
            if let Err(error) = self.start(id, true).await {
                tracing::warn!(bot = %id, %error, "bot failed to start");
                self.record_failure(id, &error).await;
            }
        }
    }

    /// (Re)start a bot. With `register`, its slash commands are pushed to
    /// Discord first, which is needed when they may have changed. A bot
    /// Disblock holds (`guards::run_block`) is stopped instead.
    pub async fn start(&self, id: Uuid, register: bool) -> Result<(), RuntimeError> {
        // Enabling a bot or replacing its token comes through here.
        self.inner.interaction_keys.invalidate();
        let loaded = self.load(id, None).await?;
        self.start_loaded(id, loaded, register).await
    }

    async fn start_loaded(
        &self,
        id: Uuid,
        loaded: Loaded,
        register: bool,
    ) -> Result<(), RuntimeError> {
        if let Some(held) = loaded.held {
            tracing::info!(bot = %id, ?held, "bot held by the cost guards");
            self.stop(id).await;
            return Ok(());
        }
        let http = bot_client(&loaded.token);
        if register {
            self.sync_commands(&http, &loaded).await?;
        }

        let mut bots = self.inner.bots.lock().await;
        if let Some(gateway) = bots.remove(&id).and_then(|previous| previous.gateway) {
            stop_session(gateway).await;
        }

        let context = Arc::new(BotContext {
            id: loaded.bot_id,
            environment_id: loaded.environment_id,
            application_id: loaded.application_id,
            bot_user_id: OnceLock::new(),
            http: Arc::new(http),
            over_server_limit: AtomicBool::new(loaded.over_server_limit),
            held: AtomicBool::new(false),
            paid: AtomicBool::new(loaded.paid),
            watermark: AtomicBool::new(loaded.watermark),
            watermark_icon: self.inner.watermark_icon.clone(),
            rate: RateWindow::default(),
            suggestions: RateWindow::default(),
            suggestion_failures: RateWindow::default(),
            page_turns: RateWindow::default(),
            guards: Arc::clone(&self.inner.guards),
            outbound: self.inner.outbound.clone(),
            pictures: Arc::clone(&self.inner.pictures),
            db: self.inner.db.clone(),
            cipher: self.inner.cipher.clone(),
            log: self.inner.log.clone(),
            feed_wakeups: Arc::clone(&self.inner.feed_wakeups),
            task_wakeups: Arc::clone(&self.inner.task_wakeups),
        });
        if !loaded.needs_gateway_worker() {
            let (program, _) = watch::channel(Arc::new(loaded.program));
            bots.insert(
                id,
                RunningBot {
                    context,
                    program,
                    gateway: None,
                },
            );
            drop(bots);
            self.set_environment_status(id, "online", None).await;
            return Ok(());
        }
        let needs = loaded.gateway_needs();
        let (program_tx, program_rx) = watch::channel(Arc::new(loaded.program));
        let (presence_tx, presence_rx) = watch::channel(loaded.presence);
        let cancel = CancellationToken::new();
        let task = tokio::spawn(run_bot(
            self.clone(),
            Arc::clone(&context),
            loaded.token,
            needs,
            program_rx,
            presence_rx,
            cancel.clone(),
        ));
        let session = GatewaySession {
            presence: presence_tx,
            needs,
            cancel,
            task,
        };
        bots.insert(
            id,
            RunningBot {
                context,
                program: program_tx,
                gateway: Some(session),
            },
        );
        Ok(())
    }

    pub async fn stop(&self, id: Uuid) {
        // Disabling or deleting a bot comes through here.
        self.inner.interaction_keys.invalidate();
        let gateway = self
            .inner
            .bots
            .lock()
            .await
            .remove(&id)
            .and_then(|running| running.gateway);
        match gateway {
            Some(gateway) => stop_session(gateway).await,
            // Without a gateway task, nothing else records the stop.
            None => self.set_environment_status(id, "stopped", None).await,
        }
    }

    /// Start every environment of a bot that has a deployed version,
    /// production first. An environment that fails reports it in its status,
    /// and the first failure is returned.
    pub async fn start_bot(&self, bot_id: Uuid, register: bool) -> Result<(), RuntimeError> {
        let mut first_error = None;
        for id in self.deployed_environments_of(bot_id).await? {
            if let Err(error) = self.start(id, register).await {
                tracing::warn!(bot = %bot_id, environment = %id, %error, "environment failed to start");
                self.record_failure(id, &error).await;
                first_error.get_or_insert(error);
            }
        }
        first_error.map_or(Ok(()), Err)
    }

    /// Stop every environment of a bot, including a running one the database
    /// no longer lists.
    pub async fn stop_bot(&self, bot_id: Uuid) {
        let mut ids: Vec<Uuid> = self
            .inner
            .bots
            .lock()
            .await
            .iter()
            .filter(|(_, running)| running.context.id == bot_id)
            .map(|(id, _)| *id)
            .collect();
        match self.environments_of(bot_id).await {
            Ok(listed) => {
                for id in listed {
                    if !ids.contains(&id) {
                        ids.push(id);
                    }
                }
            }
            Err(error) => {
                tracing::error!(bot = %bot_id, %error, "could not list the bot's environments");
            }
        }
        for id in ids {
            self.stop(id).await;
        }
    }

    /// A bot's environments, production first.
    async fn environments_of(&self, bot_id: Uuid) -> Result<Vec<Uuid>, sqlx::Error> {
        sqlx::query_scalar!(
            "SELECT id FROM bot_environments WHERE bot_id = $1
             ORDER BY slug = 'production' DESC, slug",
            bot_id,
        )
        .fetch_all(&self.inner.db)
        .await
    }

    /// A bot's environments that have a version to run, production first.
    async fn deployed_environments_of(&self, bot_id: Uuid) -> Result<Vec<Uuid>, sqlx::Error> {
        sqlx::query_scalar!(
            "SELECT id FROM bot_environments
             WHERE bot_id = $1 AND deployed_version_id IS NOT NULL
             ORDER BY slug = 'production' DESC, slug",
            bot_id,
        )
        .fetch_all(&self.inner.db)
        .await
    }

    /// Show the bot's saved status and activity in every running environment:
    /// they share its presence. A bot that only answers interactions connects
    /// to the gateway to show one, and disconnects once it is cleared.
    pub async fn update_presence(&self, bot_id: Uuid) -> Result<(), RuntimeError> {
        let running: Vec<Uuid> = self
            .inner
            .bots
            .lock()
            .await
            .iter()
            .filter(|(_, running)| running.context.id == bot_id)
            .map(|(id, _)| *id)
            .collect();
        for id in running {
            let loaded = self.load(id, None).await?;
            let bots = self.inner.bots.lock().await;
            let Some(running) = bots.get(&id) else {
                continue;
            };
            if running.gateway.is_some() == loaded.needs_gateway_worker() {
                if let Some(gateway) = &running.gateway {
                    gateway.presence.send_replace(loaded.presence);
                }
                continue;
            }
            drop(bots);
            self.start_loaded(id, loaded, false).await?;
        }
        Ok(())
    }

    /// Apply the environment's deployed program again: register its commands,
    /// then swap it into the running bot, reconnecting only when it needs other
    /// gateway intents.
    pub async fn apply_program(&self, id: Uuid, enabled: bool) -> Result<(), RuntimeError> {
        let loaded = self.load(id, None).await?;
        self.apply_loaded(id, enabled, loaded).await
    }

    /// Apply a version the environment has not recorded as deployed yet. A
    /// deployment records it only once the runtime runs it, so a version Discord
    /// refuses is never marked deployed.
    pub async fn apply_version(
        &self,
        id: Uuid,
        enabled: bool,
        version_id: i64,
    ) -> Result<(), RuntimeError> {
        let loaded = self.load(id, Some(version_id)).await?;
        self.apply_loaded(id, enabled, loaded).await
    }

    /// Register the environment's deployed commands with guild targets it has
    /// not recorded yet. Like a deployment, the targets are stored only once
    /// Discord accepted them.
    pub async fn apply_guild_targets(
        &self,
        id: Uuid,
        enabled: bool,
        guild_targets: GuildTargets,
    ) -> Result<(), RuntimeError> {
        let mut loaded = self.load(id, None).await?;
        loaded.guild_targets = guild_targets;
        self.apply_loaded(id, enabled, loaded).await
    }

    async fn apply_loaded(
        &self,
        id: Uuid,
        enabled: bool,
        loaded: Loaded,
    ) -> Result<(), RuntimeError> {
        if !enabled {
            return self
                .sync_commands(&bot_client(&loaded.token), &loaded)
                .await;
        }
        if loaded.held.is_some() {
            self.stop(id).await;
            return Ok(());
        }
        let bots = self.inner.bots.lock().await;
        let swappable = bots.get(&id).is_some_and(|running| match &running.gateway {
            Some(gateway) => {
                loaded.needs_gateway_worker()
                    && gateway.needs == loaded.gateway_needs()
                    && !gateway.task.is_finished()
            }
            None => !loaded.needs_gateway_worker(),
        });
        if swappable {
            self.sync_commands(&bot_client(&loaded.token), &loaded)
                .await?;
            if let Some(running) = bots.get(&id) {
                running
                    .context
                    .over_server_limit
                    .store(loaded.over_server_limit, Ordering::Relaxed);
                running.context.paid.store(loaded.paid, Ordering::Relaxed);
                running
                    .context
                    .watermark
                    .store(loaded.watermark, Ordering::Relaxed);
                if let Some(gateway) = &running.gateway {
                    gateway.presence.send_if_modified(|presence| {
                        let changed = *presence != loaded.presence;
                        *presence = loaded.presence;
                        changed
                    });
                }
                running.program.send_replace(Arc::new(loaded.program));
            }
            return Ok(());
        }
        drop(bots);
        self.start_loaded(id, loaded, true).await
    }

    /// Push an environment's commands to Discord, globally and in each server
    /// they target, then keep the copy Discord returned. That copy tells the
    /// next synchronization which servers to clean up; failing to store it is
    /// logged, since the commands are live either way. The bio follows the
    /// bot's plan at the same time, without failing the synchronization.
    async fn sync_commands(&self, http: &Client, loaded: &Loaded) -> Result<(), RuntimeError> {
        let previous_guilds = registered_guilds(&self.inner.db, loaded.environment_id).await?;
        let synchronized = self
            .noting_rejection(
                loaded.environment_id,
                register_commands(
                    http,
                    loaded.application_id,
                    &loaded.program,
                    &loaded.guild_targets,
                    &previous_guilds,
                )
                .await,
            )
            .await?;
        if let Err(error) = record_commands(
            &self.inner.db,
            loaded.environment_id,
            &synchronized.registered,
            &synchronized.unchanged,
        )
        .await
        {
            tracing::error!(
                environment = %loaded.environment_id,
                %error,
                "could not record the registered commands"
            );
        }
        if let Err(error) = follow_plan_in_bio(http, loaded.watermark).await {
            tracing::warn!(
                environment = %loaded.environment_id,
                %error,
                "could not update the bot's bio"
            );
        }
        synchronized.error.map_or(Ok(()), Err)
    }

    /// Serialize the exact command bodies a deployment of `program` to the
    /// environment sends to Discord: the global list, then each targeted
    /// server's list.
    pub async fn command_payload(
        &self,
        environment_id: Uuid,
        program: &Program,
    ) -> Result<serde_json::Value, RuntimeError> {
        let guild_targets = load_guild_targets(&self.inner.db, environment_id).await?;
        let registration = commands::partition(program_commands(program)?, &guild_targets)
            .map_err(|error| RuntimeError::Discord(error.bilingual()))?;
        Ok(serde_json::json!({
            "global": registration.global,
            "guilds": registration.per_guild,
        }))
    }

    /// Remove the slash commands of every environment of a bot from Discord,
    /// and "Made by Disblock" from its bio, once it leaves Disblock. Every
    /// environment is tried; the first failure to remove commands is returned.
    pub async fn clear_commands(&self, bot_id: Uuid) -> Result<(), RuntimeError> {
        let environments = sqlx::query!(
            "SELECT id, application_id, token_nonce, token_ciphertext
             FROM bot_environments WHERE bot_id = $1",
            bot_id,
        )
        .fetch_all(&self.inner.db)
        .await?;
        let mut first_error = None;
        for environment in environments {
            let cleared = async {
                let token = self.inner.cipher.open(
                    environment.id,
                    &environment.token_nonce,
                    &environment.token_ciphertext,
                )?;
                let http = bot_client(&token);
                if let Err(error) = follow_plan_in_bio(&http, false).await {
                    tracing::warn!(environment = %environment.id, %error, "could not restore the bot's bio");
                }
                let interaction =
                    http.interaction(parse_application_id(&environment.application_id)?);
                interaction
                    .set_global_commands(&[])
                    .await
                    .map_err(|error| commands_refused(&error, None))?;
                let mut unchanged = Vec::new();
                for guild_id in registered_guilds(&self.inner.db, environment.id).await? {
                    if let Err(error) = interaction.set_guild_commands(guild_id, &[]).await
                        && !is_missing_access(&error)
                    {
                        tracing::warn!(guild = %guild_id, %error, "could not remove a server's commands");
                        unchanged.push(guild_id);
                    }
                }
                record_commands(&self.inner.db, environment.id, &[], &unchanged).await?;
                match unchanged.first() {
                    Some(guild_id) => Err(RuntimeError::Discord(Bilingual::new(format!("Discord kept the commands of server {guild_id}"), format!("Discord a gardé les commandes du serveur {guild_id}")))),
                    None => Ok::<(), RuntimeError>(()),
                }
            }
            .await;
            if let Err(error) = cleared {
                tracing::warn!(bot = %bot_id, environment = %environment.id, %error, "could not remove the environment's commands");
                first_error.get_or_insert(error);
            }
        }
        first_error.map_or(Ok(()), Err)
    }

    /// Return live in-memory gateway worker counters without exposing bot tokens.
    pub async fn monitoring_snapshot(&self) -> RuntimeSnapshot {
        let bots = self.inner.bots.lock().await;
        let mut gateway_sessions = 0;
        let mut gateway_held = 0;
        let mut gateway_over_server_limit = 0;
        for running in bots.values().filter(|running| running.gateway.is_some()) {
            gateway_sessions += 1;
            if running.context.held.load(Ordering::Relaxed) {
                gateway_held += 1;
            }
            if running.context.over_server_limit.load(Ordering::Relaxed) {
                gateway_over_server_limit += 1;
            }
        }
        RuntimeSnapshot {
            gateway_sessions,
            gateway_held,
            gateway_over_server_limit,
        }
    }

    pub async fn shutdown(&self) {
        let sessions: Vec<GatewaySession> = self
            .inner
            .bots
            .lock()
            .await
            .drain()
            .filter_map(|(_, bot)| bot.gateway)
            .collect();
        tracing::info!(count = sessions.len(), "stopping gateway sessions");
        for session in &sessions {
            session.cancel.cancel();
        }
        for session in sessions {
            if let Err(error) = session.task.await {
                tracing::warn!(%error, "bot task panicked");
            }
        }
    }

    /// The keys Discord's interaction requests are verified with.
    pub fn interaction_keys(&self) -> &interaction_keys::InteractionKeys {
        &self.inner.interaction_keys
    }

    /// Run a verified interaction delivered by Discord without requiring a
    /// gateway connection. Its first response comes back through the
    /// returned receiver, for the HTTP route to send in its body.
    pub async fn dispatch_http_interaction(
        &self,
        id: Uuid,
        interaction: Interaction,
    ) -> Result<AckReceiver, RuntimeError> {
        let (context, program) = self.interaction_target(id).await?;
        let (ack, receiver) = dispatch::http_ack(&interaction);
        let permits = Arc::clone(&self.inner.events);
        tokio::spawn(async move {
            let _permit = permits.acquire(context.id).await;
            dispatch::handle_http_interaction(context, program, interaction, ack).await;
        });
        Ok(receiver)
    }

    /// Build Discord's required immediate autocomplete response.
    pub async fn http_autocomplete(
        &self,
        id: Uuid,
        interaction: Interaction,
    ) -> Result<Option<InteractionResponse>, RuntimeError> {
        let (context, program) = self.interaction_target(id).await?;
        Ok(dispatch::autocomplete_response(&context, &program, &interaction).await)
    }

    /// The running bot's client and current program, so a webhook request
    /// neither decrypts the token nor compiles the program again, and its runs
    /// count against the bot's own rate window. A bot that failed to start is
    /// loaded from the database.
    async fn interaction_target(
        &self,
        id: Uuid,
    ) -> Result<(Arc<BotContext>, Arc<CompiledProgram>), RuntimeError> {
        let cached = self.inner.bots.lock().await.get(&id).map(|running| {
            (
                Arc::clone(&running.context),
                Arc::clone(&running.program.borrow()),
            )
        });
        if let Some(target) = cached {
            return Ok(target);
        }
        let loaded = self.load(id, None).await?;
        let context = Arc::new(BotContext {
            id: loaded.bot_id,
            environment_id: loaded.environment_id,
            application_id: loaded.application_id,
            bot_user_id: OnceLock::new(),
            http: Arc::new(bot_client(&loaded.token)),
            over_server_limit: AtomicBool::new(loaded.over_server_limit),
            held: AtomicBool::new(loaded.held.is_some()),
            paid: AtomicBool::new(loaded.paid),
            watermark: AtomicBool::new(loaded.watermark),
            watermark_icon: self.inner.watermark_icon.clone(),
            rate: RateWindow::default(),
            suggestions: RateWindow::default(),
            suggestion_failures: RateWindow::default(),
            page_turns: RateWindow::default(),
            guards: Arc::clone(&self.inner.guards),
            outbound: self.inner.outbound.clone(),
            pictures: Arc::clone(&self.inner.pictures),
            db: self.inner.db.clone(),
            cipher: self.inner.cipher.clone(),
            log: self.inner.log.clone(),
            feed_wakeups: Arc::clone(&self.inner.feed_wakeups),
            task_wakeups: Arc::clone(&self.inner.task_wakeups),
        });
        Ok((context, Arc::new(loaded.program)))
    }

    /// Record each running bot's server count from Discord, flag the bots over
    /// their plan's count, keep their bio in line with their plan, and report
    /// those whose token Discord refuses: a bot without a gateway session only
    /// learns it here.
    pub async fn refresh_server_counts(&self) {
        let contexts: Vec<Arc<BotContext>> = self
            .inner
            .bots
            .lock()
            .await
            .values()
            .map(|running| Arc::clone(&running.context))
            .collect();
        for context in contexts {
            if let Err(error) = self.refresh_server_count(&context).await {
                tracing::warn!(bot = %context.id, %error, "could not refresh the server count");
            }
        }
    }

    /// Check an environment again once the Developer Portal has saved its
    /// application. Saving the Interactions Endpoint URL also sends the
    /// description the page was opened with, which erases the "Made by
    /// Disblock" line written when the bot was added.
    pub fn recheck_after_portal_save(&self, id: Uuid) {
        // The wait must not hold the runtime, hence the execution log, during
        // a shutdown.
        let inner = Arc::downgrade(&self.inner);
        tokio::spawn(async move {
            tokio::time::sleep(PORTAL_SAVE_DELAY).await;
            if let Some(inner) = inner.upgrade() {
                Self { inner }.recheck(id).await;
            }
        });
    }

    async fn recheck(&self, id: Uuid) {
        let context = self
            .inner
            .bots
            .lock()
            .await
            .get(&id)
            .map(|running| Arc::clone(&running.context));
        if let Some(context) = context
            && let Err(error) = self.refresh_server_count(&context).await
        {
            tracing::warn!(environment = %id, %error, "could not check the bot after its endpoint was saved");
        }
    }

    async fn refresh_server_count(&self, context: &BotContext) -> Result<(), RuntimeError> {
        let application = self
            .noting_rejection(
                context.environment_id,
                current_application(&context.http).await,
            )
            .await?;
        if let Err(error) = attribution::sync_bio(
            &context.http,
            &application.description,
            context.watermarks(),
        )
        .await
        {
            tracing::warn!(bot = %context.id, %error, "could not update the bot's bio");
        }
        let Some(count) = application.approximate_guild_count else {
            return Ok(());
        };
        let count = i32::try_from(count).unwrap_or(i32::MAX);
        sqlx::query!(
            "UPDATE bots SET approximate_guild_count = $2, guild_count_checked_at = now()
             WHERE id = $1",
            context.id,
            count,
        )
        .execute(&self.inner.db)
        .await?;
        let bot_plan = BotPlan::load(&self.inner.db, context.id, None)
            .await?
            .ok_or(RuntimeError::NotFound)?;
        context
            .over_server_limit
            .store(bot_plan.plan.exceeds_guilds(Some(count)), Ordering::Relaxed);
        Ok(())
    }

    /// Reload the Free bots whose gateway grace period has ended, so their
    /// gateway triggers and scheduled tasks pause and their gateway session
    /// drops back to the base intents.
    pub async fn end_expired_grace(&self) {
        let with_gateway_features: Vec<(Uuid, Uuid)> = self
            .inner
            .bots
            .lock()
            .await
            .iter()
            .filter(|(_, running)| uses_gateway_features(&running.program.borrow()))
            .map(|(id, running)| (*id, running.context.id))
            .collect();
        let now = OffsetDateTime::now_utc();
        for (id, bot_id) in with_gateway_features {
            let expired = match BotPlan::load(&self.inner.db, bot_id, None).await {
                Ok(Some(bot_plan)) => !bot_plan.allows_gateway(now),
                Ok(None) => false,
                Err(error) => {
                    tracing::warn!(bot = %bot_id, %error, "could not read the bot's plan");
                    false
                }
            };
            if expired && let Err(error) = self.refresh_environment(id).await {
                tracing::warn!(bot = %bot_id, environment = %id, %error, "could not pause gateway triggers");
            }
        }
    }

    /// Load an environment's runtime context and compiled program when its bot
    /// is enabled, for incoming webhook verification and execution. Production
    /// shares the bot's id, so its webhook URLs predate environments.
    pub async fn load_for_webhook(
        &self,
        id: Uuid,
    ) -> Result<Option<(Arc<BotContext>, Arc<CompiledProgram>)>, RuntimeError> {
        let enabled = sqlx::query_scalar!(
            "SELECT b.enabled FROM bot_environments e JOIN bots b ON b.id = e.bot_id
             WHERE e.id = $1",
            id,
        )
        .fetch_optional(&self.inner.db)
        .await?;
        if enabled != Some(true) {
            return Ok(None);
        }
        Ok(Some(self.interaction_target(id).await?))
    }

    /// Load an environment with the program of `version_id`, or of its
    /// deployed version when `None`.
    async fn load(&self, id: Uuid, version_id: Option<i64>) -> Result<Loaded, RuntimeError> {
        let row = sqlx::query!(
            "SELECT e.id AS environment_id, e.bot_id, e.application_id, e.token_nonce,
                    e.token_ciphertext, b.presence_status, b.presence_activity_type,
                    b.presence_activity_text, b.approximate_guild_count, v.program,
                    EXISTS (SELECT 1 FROM temporary_channels t WHERE t.environment_id = e.id)
                        AS \"has_temporary_channels!\"
             FROM bot_environments e
             JOIN bots b ON b.id = e.bot_id
             JOIN bot_versions v
               ON v.id = COALESCE($2, e.deployed_version_id) AND v.bot_id = e.bot_id
             WHERE e.id = $1",
            id,
            version_id,
        )
        .fetch_optional(&self.inner.db)
        .await?
        .ok_or(RuntimeError::NotFound)?;

        let application_id = parse_application_id(&row.application_id)?;
        // A customer can cancel or lose payment while a bot is running. Keep the
        // saved program intact, but only run the triggers the current plan allows.
        let bot_id = row.bot_id;
        let bot_plan = BotPlan::load(&self.inner.db, bot_id, None)
            .await?
            .ok_or(RuntimeError::NotFound)?;
        let mut program: Program = serde_json::from_value(row.program).map_err(|error| {
            RuntimeError::Discord(Bilingual::new(
                format!("stored deployed program is invalid: {error}"),
                format!("le programme déployé n'est pas valide : {error}"),
            ))
        })?;
        bot_plan.retain_allowed(&mut program, OffsetDateTime::now_utc());
        let limits = bot_plan.plan.limits();
        let held = guards::run_block(&self.inner.db, bot_id).await?;
        let chosen_presence = BotPresence {
            status: row.presence_status,
            activity_type: row.presence_activity_type,
            activity_text: row.presence_activity_text,
        };

        Ok(Loaded {
            environment_id: row.environment_id,
            bot_id,
            application_id,
            token: self
                .inner
                .cipher
                .open(id, &row.token_nonce, &row.token_ciphertext)?,
            program: program.compile()?,
            guild_targets: load_guild_targets(&self.inner.db, id).await?,
            custom_presence: limits.presence && chosen_presence != BotPresence::default(),
            presence: attribution::presence(&limits, chosen_presence),
            over_server_limit: bot_plan.plan.exceeds_guilds(row.approximate_guild_count),
            paid: bot_plan.plan != Plan::Free,
            watermark: limits.watermark,
            held,
            has_temporary_channels: row.has_temporary_channels,
        })
    }

    /// Open an environment's token. A bot's production environment shares the
    /// bot's id, so a bot id opens the production token.
    async fn load_token(&self, id: Uuid) -> Result<String, RuntimeError> {
        let row = sqlx::query!(
            "SELECT token_nonce, token_ciphertext FROM bot_environments WHERE id = $1",
            id,
        )
        .fetch_optional(&self.inner.db)
        .await?
        .ok_or(RuntimeError::NotFound)?;

        Ok(self
            .inner
            .cipher
            .open(id, &row.token_nonce, &row.token_ciphertext)?)
    }

    /// Where the environment's Discord application can be installed.
    pub async fn fetch_installation(&self, id: Uuid) -> Result<Installation, RuntimeError> {
        let http = bot_client(&self.load_token(id).await?);
        let application = self
            .noting_rejection(id, current_application(&http).await)
            .await?;
        Ok(Installation::of(&application))
    }

    /// Make the environment's Discord application accept the installation
    /// contexts in `wanted`, keeping the install settings of the contexts it
    /// already accepts.
    pub async fn set_installation(
        &self,
        id: Uuid,
        wanted: Installation,
    ) -> Result<Installation, RuntimeError> {
        let http = bot_client(&self.load_token(id).await?);
        let application = self
            .noting_rejection(id, current_application(&http).await)
            .await?;
        let config = commands::installation_config(
            application.integration_types_config.as_ref(),
            application.custom_install_url.is_some(),
            wanted,
        );
        let request = Request::builder(&Route::UpdateCurrentUserApplication)
            .json(&serde_json::json!({ "integration_types_config": config }))
            .build()
            .map_err(|error| RuntimeError::unreadable(&error))?;
        let updated = http
            .request::<Application>(request)
            .await
            .map_err(|error| {
                RuntimeError::from_http(
                    &error,
                    (
                        "Discord refused the installation settings",
                        "Discord a refusé les réglages d'installation",
                    ),
                )
            })?
            .model()
            .await
            .map_err(|error| RuntimeError::unreadable(&error))?;
        Ok(Installation::of(&updated))
    }

    /// Ask Discord which privileged gateway intents are currently enabled on
    /// the bot's application.
    pub async fn fetch_intents(&self, id: Uuid) -> Result<BotIntents, RuntimeError> {
        let token = self.load_token(id).await?;
        let application = self
            .noting_rejection(id, current_application(&bot_client(&token)).await)
            .await?;
        Ok(intents_from_flags(application.flags))
    }

    /// Fetch the Discord servers, channels, roles, and (if allowed) members
    /// accessible by the bot, so the editor can offer native pickers instead of raw IDs.
    pub async fn fetch_resources(&self, id: Uuid) -> Result<BotResources, RuntimeError> {
        let token = self.load_token(id).await?;
        let http = bot_client(&token);

        let (guilds_resp, app_resp) = tokio::join!(
            http.current_user_guilds().limit(MAX_RESOURCE_GUILDS as u16),
            http.current_user_application()
        );
        let guilds_resp = guilds_resp.map_err(|error| {
            RuntimeError::from_http(
                &error,
                (
                    "Discord did not return the bot's servers",
                    "Discord n'a pas renvoyé les serveurs du bot",
                ),
            )
        });
        let guilds_list = self
            .noting_rejection(id, guilds_resp)
            .await?
            .model()
            .await
            .map_err(|error| RuntimeError::unreadable(&error))?;

        let include_members = match app_resp {
            Ok(resp) => resp
                .model()
                .await
                .map(|app| intents_from_flags(app.flags).members)
                .unwrap_or(false),
            Err(_) => false,
        };

        let mut guilds = Vec::with_capacity(guilds_list.len());
        for guild in guilds_list.into_iter().take(MAX_RESOURCE_GUILDS) {
            guilds.push(
                fetch_guild_resources(
                    &http,
                    guild.id,
                    guild.name,
                    guild.icon.map(|h| h.to_string()),
                    include_members,
                )
                .await,
            );
        }

        Ok(BotResources { guilds })
    }

    /// Re-evaluate the current plan in every environment of a bot, after a
    /// Stripe webhook changes access. Every environment is tried; the first
    /// failure is returned.
    pub async fn refresh_program(&self, bot_id: Uuid) -> Result<(), RuntimeError> {
        let mut first_error = None;
        for id in self.deployed_environments_of(bot_id).await? {
            if let Err(error) = self.refresh_environment(id).await {
                first_error.get_or_insert(error);
            }
        }
        first_error.map_or(Ok(()), Err)
    }

    async fn refresh_environment(&self, id: Uuid) -> Result<(), RuntimeError> {
        let enabled = sqlx::query_scalar!(
            "SELECT b.enabled FROM bot_environments e JOIN bots b ON b.id = e.bot_id
             WHERE e.id = $1",
            id,
        )
        .fetch_optional(&self.inner.db)
        .await?
        .ok_or(RuntimeError::NotFound)?;
        self.apply_program(id, enabled).await
    }

    async fn set_environment_status(&self, id: Uuid, status: &str, detail: Option<&Bilingual>) {
        let result = sqlx::query!(
            "UPDATE bot_environments
             SET status = $2, status_detail = $3, status_detail_fr = $4, updated_at = now(),
                 token_rejected_at = CASE WHEN $2 = 'online' THEN NULL ELSE token_rejected_at END
             WHERE id = $1",
            id,
            status,
            detail.map(|detail| &detail.en),
            detail.map(|detail| &detail.fr),
        )
        .execute(&self.inner.db)
        .await;
        if let Err(error) = result {
            tracing::error!(environment = %id, %error, "failed to save environment status");
        }
    }

    /// Report an environment that could not start or keep running.
    async fn record_failure(&self, id: Uuid, error: &RuntimeError) {
        self.set_environment_status(id, "error", Some(&error.bilingual()))
            .await;
        if matches!(error, RuntimeError::TokenRejected) {
            self.record_token_rejected(id).await;
        }
    }

    /// Pass a Discord answer through, remembering a refused token.
    async fn noting_rejection<T>(
        &self,
        id: Uuid,
        result: Result<T, RuntimeError>,
    ) -> Result<T, RuntimeError> {
        if matches!(result, Err(RuntimeError::TokenRejected)) {
            self.record_token_rejected(id).await;
        }
        result
    }

    /// Remember that Discord refuses the environment's token. A bot that looked
    /// alive is in error; a stopped one stays stopped.
    async fn record_token_rejected(&self, id: Uuid) {
        if let Err(error) = self.save_token_rejected(id).await {
            tracing::error!(environment = %id, %error, "failed to save the refused token");
        }
    }

    async fn save_token_rejected(&self, id: Uuid) -> Result<(), sqlx::Error> {
        let detail = RuntimeError::TokenRejected.bilingual();
        let mut tx = self.inner.db.begin().await?;
        let rejected = sqlx::query!(
            r#"WITH previous AS (
                 SELECT token_rejected_at FROM bot_environments WHERE id = $1 FOR UPDATE
               )
               UPDATE bot_environments e
               SET token_rejected_at = COALESCE(e.token_rejected_at, now()),
                   status_detail = CASE WHEN e.status = 'stopped' THEN e.status_detail ELSE $2 END,
                   status_detail_fr = CASE WHEN e.status = 'stopped' THEN e.status_detail_fr ELSE $3 END,
                   status = CASE WHEN e.status = 'stopped' THEN e.status ELSE 'error' END,
                   updated_at = now()
               FROM previous
               WHERE e.id = $1
               RETURNING e.bot_id, e.slug, previous.token_rejected_at IS NULL AS "is_new!""#,
            id,
            detail.en,
            detail.fr,
        )
        .fetch_optional(&mut *tx)
        .await?;
        if let Some(rejected) = rejected.filter(|rejected| rejected.is_new) {
            events::token_rejected(&mut tx, rejected.bot_id, &rejected.slug).await?;
        }
        tx.commit().await
    }

    /// Gateway workers report their state through their environment. This
    /// wrapper keeps call sites concise while preventing a test application's
    /// lifecycle from overwriting production state.
    async fn set_status(&self, environment_id: Uuid, status: &str, detail: Option<&Bilingual>) {
        self.set_environment_status(environment_id, status, detail)
            .await;
    }
}

async fn fetch_guild_resources(
    http: &Client,
    guild_id: Id<GuildMarker>,
    name: String,
    icon: Option<String>,
    include_members: bool,
) -> BotGuildResources {
    let channels_fut = http.guild_channels(guild_id);
    let roles_fut = http.roles(guild_id);

    let (channels_res, roles_res) = tokio::join!(channels_fut, roles_fut);

    let mut channels = match channels_res {
        Ok(resp) => resp
            .model()
            .await
            .unwrap_or_default()
            .into_iter()
            .filter(|ch| ch.kind != ChannelType::GuildCategory)
            .filter_map(|ch| {
                let name = ch.name?;
                let kind = channel_kind_label(ch.kind);
                Some((
                    ch.position.unwrap_or(0),
                    BotChannelResource {
                        id: ch.id.get().to_string(),
                        name,
                        kind: kind.to_owned(),
                        parent_id: ch.parent_id.map(|id| id.get().to_string()),
                    },
                ))
            })
            .collect::<Vec<_>>(),
        Err(_) => Vec::new(),
    };
    channels.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.name.cmp(&b.1.name)));

    let mut roles = match roles_res {
        Ok(resp) => resp
            .model()
            .await
            .unwrap_or_default()
            .into_iter()
            .filter(|role| role.id.get() != guild_id.get())
            .map(|role| {
                (
                    role.position,
                    BotRoleResource {
                        id: role.id.get().to_string(),
                        name: role.name,
                        color: role.colors.primary_color,
                        managed: role.managed,
                    },
                )
            })
            .collect::<Vec<_>>(),
        Err(_) => Vec::new(),
    };
    roles.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.name.cmp(&b.1.name)));

    let members = if include_members {
        match http.guild_members(guild_id).limit(100).await {
            Ok(resp) => resp
                .model()
                .await
                .unwrap_or_default()
                .into_iter()
                .filter(|member| !member.user.bot)
                .map(|member| {
                    let display = member
                        .nick
                        .or(member.user.global_name)
                        .unwrap_or_else(|| member.user.name.clone());
                    BotMemberResource {
                        id: member.user.id.get().to_string(),
                        name: display,
                        username: member.user.name,
                    }
                })
                .collect(),
            Err(_) => Vec::new(),
        }
    } else {
        Vec::new()
    };

    BotGuildResources {
        id: guild_id.get().to_string(),
        name,
        icon,
        channels: channels.into_iter().map(|(_, ch)| ch).collect(),
        roles: roles.into_iter().map(|(_, role)| role).collect(),
        members,
    }
}

const fn channel_kind_label(kind: ChannelType) -> &'static str {
    match kind {
        ChannelType::GuildText => "text",
        ChannelType::GuildVoice => "voice",
        ChannelType::GuildAnnouncement => "announcement",
        ChannelType::GuildStageVoice => "stage",
        ChannelType::GuildForum => "forum",
        ChannelType::GuildMedia => "media",
        _ => "other",
    }
}

/// Whether Discord refused the bot token, either now (401) or earlier in the
/// client's life.
pub fn is_unauthorized(error: &twilight_http::Error) -> bool {
    match error.kind() {
        ErrorType::Unauthorized => true,
        ErrorType::Response { status, .. } => status.get() == 401,
        _ => false,
    }
}

/// HTTP client for a bot. User content can only ping users, never
/// `@everyone` or roles.
pub fn bot_client(token: &str) -> Client {
    Client::builder()
        .token(token.to_owned())
        .default_allowed_mentions(AllowedMentions {
            parse: vec![MentionType::Users],
            ..AllowedMentions::default()
        })
        .build()
}

/// The commands a program registers, as Discord receives them.
pub fn program_commands(program: &Program) -> Result<Vec<Command>, RuntimeError> {
    let compiled = program.compile()?;
    Ok(commands::build(
        compiled.commands(),
        compiled.context_commands(),
    ))
}

/// The bot's Discord application, as its owner configured it.
async fn current_application(http: &Client) -> Result<Application, RuntimeError> {
    http.current_user_application()
        .await
        .map_err(|error| {
            RuntimeError::from_http(
                &error,
                (
                    "Discord did not return the application",
                    "Discord n'a pas renvoyé l'application",
                ),
            )
        })?
        .model()
        .await
        .map_err(|error| RuntimeError::unreadable(&error))
}

/// Credit Disblock in the bot's bio when its plan has the watermark, and give
/// the owner's own bio back otherwise.
async fn follow_plan_in_bio(http: &Client, watermark: bool) -> Result<(), RuntimeError> {
    let application = current_application(http).await?;
    attribution::sync_bio(http, &application.description, watermark).await
}

/// What one synchronization left on Discord.
struct Synchronized {
    /// The commands Discord returned, global and per server.
    registered: Vec<Command>,
    /// Servers whose commands Discord did not replace: they keep what they had.
    unchanged: Vec<Id<GuildMarker>>,
    /// The first refusal of a targeted server's commands.
    error: Option<RuntimeError>,
}

/// Overwrite the global commands, then each targeted server's commands, then
/// empty the servers the environment no longer targets. A refused global list
/// changes nothing; a refused server keeps its previous commands while the
/// other servers still get theirs.
async fn register_commands(
    http: &Client,
    application_id: Id<ApplicationMarker>,
    program: &CompiledProgram,
    guild_targets: &GuildTargets,
    previous_guilds: &[Id<GuildMarker>],
) -> Result<Synchronized, RuntimeError> {
    let commands = commands::build(program.commands(), program.context_commands());
    if !commands.is_empty() {
        // Discord refuses the whole list for one command whose installation
        // type the application does not accept: say which one instead.
        let installation = Installation::of(&current_application(http).await?);
        commands::check_installation(&commands, installation)
            .map_err(|error| RuntimeError::Discord(error.bilingual()))?;
    }
    let registration = commands::partition(commands, guild_targets)
        .map_err(|error| RuntimeError::Discord(error.bilingual()))?;
    let interaction = http.interaction(application_id);
    let mut registered = read_registered(
        interaction.set_global_commands(&registration.global).await,
        None,
    )
    .await?;

    let mut unchanged = Vec::new();
    let mut error = None;
    for (guild_id, guild_commands) in &registration.per_guild {
        match read_registered(
            interaction
                .set_guild_commands(*guild_id, guild_commands)
                .await,
            Some(*guild_id),
        )
        .await
        {
            Ok(commands) => registered.extend(commands),
            Err(refusal) => {
                unchanged.push(*guild_id);
                error.get_or_insert(refusal);
            }
        }
    }
    for guild_id in previous_guilds
        .iter()
        .filter(|guild_id| !registration.per_guild.contains_key(guild_id))
    {
        // Without access to the server, Disblock cannot reach its commands
        // anymore: forget them rather than retrying on every deployment.
        if let Err(cleanup) = interaction.set_guild_commands(*guild_id, &[]).await
            && !is_missing_access(&cleanup)
        {
            tracing::warn!(guild = %guild_id, error = %cleanup, "could not remove the commands of a server no longer targeted");
            unchanged.push(*guild_id);
        }
    }
    Ok(Synchronized {
        registered,
        unchanged,
        error,
    })
}

async fn read_registered(
    response: Result<Response<ListBody<Command>>, twilight_http::Error>,
    guild_id: Option<Id<GuildMarker>>,
) -> Result<Vec<Command>, RuntimeError> {
    response
        .map_err(|error| commands_refused(&error, guild_id))?
        .models()
        .await
        .map_err(|error| {
            RuntimeError::Discord(Bilingual::new(
                format!("read the registered commands: {error}"),
                format!("lecture des commandes enregistrées impossible : {error}"),
            ))
        })
}

fn commands_refused(
    error: &twilight_http::Error,
    guild_id: Option<Id<GuildMarker>>,
) -> RuntimeError {
    match guild_id {
        Some(guild_id) if is_missing_access(error) => RuntimeError::Discord(Bilingual::new(
            format!(
                "Discord refused the commands of server {guild_id}: the bot is not in that server, \
                 or was added without the applications.commands scope"
            ),
            format!(
                "Discord a refusé les commandes du serveur {guild_id} : le bot n'est pas dans ce serveur, \
                 ou a été ajouté sans le scope applications.commands"
            ),
        )),
        Some(guild_id) => RuntimeError::from_http(
            error,
            (
                &format!("Discord refused the commands of server {guild_id}"),
                &format!("Discord a refusé les commandes du serveur {guild_id}"),
            ),
        ),
        None => RuntimeError::from_http(
            error,
            (
                "Discord refused the slash commands",
                "Discord a refusé les commandes slash",
            ),
        ),
    }
}

/// Whether Discord refused because the application cannot reach the server.
fn is_missing_access(error: &twilight_http::Error) -> bool {
    matches!(error.kind(), ErrorType::Response { status, .. } if matches!(status.get(), 403 | 404))
}

/// The servers an environment's recorded commands were registered in.
async fn registered_guilds(
    db: &PgPool,
    environment_id: Uuid,
) -> Result<Vec<Id<GuildMarker>>, sqlx::Error> {
    let rows = sqlx::query_scalar!(
        r#"SELECT DISTINCT guild_id AS "guild_id!" FROM environment_commands
           WHERE environment_id = $1 AND guild_id IS NOT NULL
           ORDER BY 1"#,
        environment_id,
    )
    .fetch_all(db)
    .await?;
    Ok(rows.iter().filter_map(|raw| parse_guild_id(raw)).collect())
}

/// The servers each command of the environment targets.
pub async fn load_guild_targets(
    db: &PgPool,
    environment_id: Uuid,
) -> Result<GuildTargets, sqlx::Error> {
    let rows = sqlx::query!(
        "SELECT command_kind, command_name, guild_id FROM environment_command_guild_targets
         WHERE environment_id = $1 ORDER BY command_kind, command_name, guild_id",
        environment_id,
    )
    .fetch_all(db)
    .await?;
    let mut targets = GuildTargets::new();
    for row in rows {
        // The table only admits kinds Disblock registers and Discord ids.
        let (Some(kind), Some(guild_id)) = (
            commands::parse_kind(&row.command_kind),
            parse_guild_id(&row.guild_id),
        ) else {
            continue;
        };
        targets
            .entry(CommandKey {
                kind,
                name: row.command_name,
            })
            .or_default()
            .push(guild_id);
    }
    Ok(targets)
}

fn parse_guild_id(raw: &str) -> Option<Id<GuildMarker>> {
    raw.parse().ok().and_then(Id::new_checked)
}

/// Replace an environment's copy of its registered commands with what Discord
/// returned at the last synchronization. The commands of `unchanged` servers
/// were not replaced on Discord, so their copy stays.
async fn record_commands(
    db: &PgPool,
    environment_id: Uuid,
    registered: &[Command],
    unchanged: &[Id<GuildMarker>],
) -> Result<(), sqlx::Error> {
    let unchanged: Vec<String> = unchanged.iter().map(ToString::to_string).collect();
    let mut tx = db.begin().await?;
    sqlx::query!(
        "DELETE FROM environment_commands
         WHERE environment_id = $1 AND (guild_id IS NULL OR guild_id <> ALL($2))",
        environment_id,
        &unchanged,
    )
    .execute(&mut *tx)
    .await?;
    for command in registered {
        let Some(command_id) = command.id else {
            continue;
        };
        let payload = serde_json::to_value(command)
            .expect("a command Discord returned serializes back to JSON");
        sqlx::query!(
            "INSERT INTO environment_commands
                (environment_id, discord_command_id, guild_id, name, kind, scope, command_payload)
             VALUES ($1, $2, $3, $4, $5, $6, $7)",
            environment_id,
            command_id.to_string(),
            command.guild_id.map(|guild_id| guild_id.to_string()),
            command.name,
            commands::kind_slug(command.kind),
            if command.guild_id.is_some() {
                "guild"
            } else {
                "global"
            },
            payload,
        )
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await
}

fn parse_application_id(raw: &str) -> Result<Id<ApplicationMarker>, RuntimeError> {
    raw.parse().ok().and_then(Id::new_checked).ok_or_else(|| {
        RuntimeError::Discord(Bilingual::new(
            "stored application id is invalid",
            "l'ID d'application enregistré n'est pas valide",
        ))
    })
}

async fn stop_session(session: GatewaySession) {
    session.cancel.cancel();
    if let Err(error) = session.task.await {
        tracing::warn!(%error, "bot task panicked");
    }
}

fn intents(needs: GatewayNeeds) -> Intents {
    let mut intents = Intents::GUILDS;
    if needs.members {
        intents |= Intents::GUILD_MEMBERS;
    }
    if needs.messages {
        intents |= Intents::GUILD_MESSAGES | Intents::MESSAGE_CONTENT;
    } else if needs.message_events {
        intents |= Intents::GUILD_MESSAGES;
    }
    if needs.reactions {
        intents |= Intents::GUILD_MESSAGE_REACTIONS;
    }
    if needs.moderation {
        intents |= Intents::GUILD_MODERATION;
    }
    if needs.invites {
        intents |= Intents::GUILD_INVITES;
    }
    if needs.voice_states {
        intents |= Intents::GUILD_VOICE_STATES;
    }
    if needs.automod {
        intents |= Intents::AUTO_MODERATION_EXECUTION;
    }
    if needs.polls {
        intents |= Intents::GUILD_MESSAGE_POLLS;
    }
    if needs.scheduled_events {
        intents |= Intents::GUILD_SCHEDULED_EVENTS;
    }
    if needs.webhooks {
        intents |= Intents::GUILD_WEBHOOKS;
    }
    if needs.expressions {
        intents |= Intents::GUILD_EMOJIS_AND_STICKERS;
    }
    intents
}

async fn run_bot(
    runtime: Runtime,
    bot: Arc<BotContext>,
    token: String,
    needs: GatewayNeeds,
    program: watch::Receiver<Arc<CompiledProgram>>,
    presence: watch::Receiver<BotPresence>,
    cancel: CancellationToken,
) {
    runtime
        .set_status(bot.environment_id, "starting", None)
        .await;

    let info = match bot.http.gateway().authed().await {
        Ok(response) => response
            .model()
            .await
            .map_err(|error| RuntimeError::unreadable(&error)),
        Err(error) => Err(RuntimeError::from_http(
            &error,
            (
                "Discord did not open a gateway connection, restart the bot to try again",
                "Discord n'a pas ouvert de connexion à la passerelle, relancez le bot pour réessayer",
            ),
        )),
    };
    let info = match info {
        Ok(info) => info,
        Err(error) => {
            tracing::warn!(bot = %bot.id, %error, "could not fetch gateway information");
            runtime.record_failure(bot.environment_id, &error).await;
            return;
        }
    };

    // Shards share one queue so identifies respect the bot's session limits.
    let limit = info.session_start_limit;
    let queue = InMemoryQueue::new(
        limit.max_concurrency,
        limit.remaining.min(limit.total),
        Duration::from_millis(limit.reset_after),
        limit.total,
    );
    let mut saved_sessions = match sessions::load(&bot.db, bot.environment_id).await {
        Ok(sessions) => sessions,
        Err(error) => {
            tracing::warn!(bot = %bot.id, %error, "could not load gateway resume sessions");
            HashMap::new()
        }
    };

    let initial_presence = presence.borrow().to_payload();
    let mut shard_tasks = JoinSet::new();
    for shard_id in twilight_gateway::bucket(0, 1, info.shards) {
        let builder = ConfigBuilder::new(token.clone(), intents(needs))
            .queue(queue.clone())
            .presence(initial_presence.clone());
        // A session stored without the members in voice could trigger nothing: start a new one,
        // where Discord tells who is there.
        let saved = saved_sessions
            .remove(&shard_id.number())
            .filter(|saved| !needs.voice_states || saved.voice.is_some());
        let config = if let Some(sessions::StoredShard { session: saved, .. }) = &saved {
            builder
                .session(Session::new(saved.sequence, saved.session_id.clone()))
                .resume_url(saved.resume_url.clone())
                .build()
        } else {
            builder.build()
        };
        let shard = Shard::with_config(shard_id, config);
        let stored = sessions::ShardSession::new(
            bot.environment_id,
            shard_id.number(),
            saved,
            needs.voice_states,
        );
        shard_tasks.spawn(run_shard(
            runtime.clone(),
            bot.clone(),
            shard,
            stored,
            program.clone(),
            presence.clone(),
            cancel.clone(),
        ));
    }

    let feeds = tokio::spawn(feeds::manage(
        runtime.clone(),
        bot.clone(),
        program.clone(),
        cancel.clone(),
    ));
    let scheduler = tokio::spawn(run_scheduler(bot.clone(), program, cancel.clone()));

    let mut failure = None;
    while let Some(result) = shard_tasks.join_next().await {
        let reason = match result {
            Ok(reason) => reason,
            Err(error) => Some(RuntimeError::Discord(Bilingual::new(
                format!("internal error: {error}"),
                format!("erreur interne : {error}"),
            ))),
        };
        if let Some(reason) = reason {
            failure.get_or_insert(reason);
            cancel.cancel();
        }
    }

    cancel.cancel();
    let _ = feeds.await;
    let _ = scheduler.await;

    match failure {
        Some(reason) => runtime.record_failure(bot.environment_id, &reason).await,
        None => {
            runtime
                .set_status(bot.environment_id, "stopped", None)
                .await
        }
    }
}

async fn run_scheduler(
    bot: Arc<BotContext>,
    mut program: watch::Receiver<Arc<CompiledProgram>>,
    cancel: CancellationToken,
) {
    let mut timers: HashMap<Timer, CancellationToken> = HashMap::new();
    let mut at_time_timers: HashMap<AtTimeSpec, CancellationToken> = HashMap::new();
    let task_wakeup = bot.task_wakeups.of(bot.environment_id);
    // When to look for due tasks: now, for those stored before this start,
    // then when the next one is due. `None` while no task is pending.
    let mut next_tasks = Some(tokio::time::Instant::now());
    sync_timers(&bot, &program, &cancel, &mut timers).await;
    sync_at_time_timers(&bot, &program, &cancel, &mut at_time_timers);

    loop {
        tokio::select! {
            () = cancel.cancelled() => break,
            changed = program.changed() => {
                if changed.is_err() {
                    break;
                }
                sync_timers(&bot, &program, &cancel, &mut timers).await;
                sync_at_time_timers(&bot, &program, &cancel, &mut at_time_timers);
                next_tasks = Some(tokio::time::Instant::now());
            }
            () = task_wakeup.notified() => next_tasks = Some(tokio::time::Instant::now()),
            () = sleep_until_tasks(next_tasks), if program.borrow().uses_dynamic_tasks() => {
                let current = program.borrow().clone();
                let delay = match run_due_tasks(&bot, &current).await {
                    Ok(delay) => delay,
                    Err(error) => {
                        tracing::error!(bot = %bot.id, %error, "failed to claim dynamic tasks");
                        Some(tasks::RETRY_DELAY)
                    }
                };
                next_tasks = delay.map(|delay| tokio::time::Instant::now() + delay);
            }
        }
    }

    for (_, token) in timers {
        token.cancel();
    }
    for (_, token) in at_time_timers {
        token.cancel();
    }
}

/// Wait until `at`, or forever when no task is pending.
async fn sleep_until_tasks(at: Option<tokio::time::Instant>) {
    match at {
        Some(at) => tokio::time::sleep_until(at).await,
        None => std::future::pending().await,
    }
}

/// Run the tasks that are due, and tell how long until the next one.
async fn run_due_tasks(
    bot: &Arc<BotContext>,
    program: &Arc<CompiledProgram>,
) -> Result<Option<Duration>, sqlx::Error> {
    for task in tasks::claim_due(&bot.db, bot.environment_id, 25).await? {
        let bot = Arc::clone(bot);
        let program = Arc::clone(program);
        tokio::spawn(async move {
            dispatch::on_dynamic_task(&bot, &program, task.event_name, task.payload.0).await;
        });
    }
    tasks::next_delay(&bot.db, bot.environment_id).await
}

/// Start the timers the program gained and stop those it lost.
async fn sync_timers(
    bot: &Arc<BotContext>,
    program: &watch::Receiver<Arc<CompiledProgram>>,
    parent_cancel: &CancellationToken,
    timers: &mut HashMap<Timer, CancellationToken>,
) {
    let wanted = Timer::of(&program.borrow());
    timers.retain(|timer, token| {
        if wanted.contains(timer) {
            true
        } else {
            token.cancel();
            false
        }
    });
    let names: Vec<_> = wanted.iter().map(Timer::name).collect();
    if let Err(error) = schedules::keep_only(&bot.db, bot.environment_id, &names).await {
        tracing::error!(bot = %bot.id, %error, "failed to forget removed schedules");
    }
    for timer in wanted {
        timers.entry(timer.clone()).or_insert_with(|| {
            let token = parent_cancel.child_token();
            tokio::spawn(run_timer(
                bot.clone(),
                program.clone(),
                timer,
                token.clone(),
            ));
            token
        });
    }
}

async fn run_timer(
    bot: Arc<BotContext>,
    program: watch::Receiver<Arc<CompiledProgram>>,
    timer: Timer,
    cancel: CancellationToken,
) {
    let name = timer.name();
    loop {
        let pause = match run_if_due(&bot, &program, &timer, &name).await {
            Ok(Some(pause)) => pause,
            Ok(None) => break,
            Err(error) => {
                tracing::error!(bot = %bot.id, %error, "failed to read a schedule");
                tasks::RETRY_DELAY
            }
        };
        tokio::select! {
            () = cancel.cancelled() => break,
            () = tokio::time::sleep(pause) => {}
        }
    }
}

/// Run the timer's trigger if it is due, and tell how long to wait before
/// looking again; `None` when it never runs again.
async fn run_if_due(
    bot: &Arc<BotContext>,
    program: &watch::Receiver<Arc<CompiledProgram>>,
    timer: &Timer,
    name: &str,
) -> Result<Option<Duration>, sqlx::Error> {
    let now = OffsetDateTime::now_utc();
    let last_due = schedules::last_due(&bot.db, bot.environment_id, name, now).await?;
    let Some(due) = timer.next_due(last_due, now.unix_timestamp()) else {
        return Ok(None);
    };
    let pause = schedules::wait(due, now);
    if pause.is_zero() && schedules::claim(&bot.db, bot.environment_id, name, due).await? {
        let bot = Arc::clone(bot);
        let current = program.borrow().clone();
        let timer = timer.clone();
        tokio::spawn(async move { dispatch::on_timer(&bot, &current, &timer).await });
    }
    Ok(Some(pause))
}

fn sync_at_time_timers(
    bot: &Arc<BotContext>,
    program: &watch::Receiver<Arc<CompiledProgram>>,
    parent_cancel: &CancellationToken,
    timers: &mut HashMap<AtTimeSpec, CancellationToken>,
) {
    let wanted = program.borrow().at_times();
    timers.retain(|spec, token| {
        if wanted.contains(spec) {
            true
        } else {
            token.cancel();
            false
        }
    });
    for spec in wanted {
        timers.entry(spec).or_insert_with(|| {
            let token = parent_cancel.child_token();
            tokio::spawn(tick_at_time(
                bot.clone(),
                program.clone(),
                spec,
                token.clone(),
            ));
            token
        });
    }
}

async fn tick_at_time(
    bot: Arc<BotContext>,
    program: watch::Receiver<Arc<CompiledProgram>>,
    spec: AtTimeSpec,
    cancel: CancellationToken,
) {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(i64::MAX, |duration| {
            duration.as_secs().min(i64::MAX as u64) as i64
        });
    let Some(seconds) = spec
        .timestamp
        .checked_sub(now)
        .filter(|seconds| *seconds >= 0)
    else {
        return;
    };
    tokio::select! {
        () = cancel.cancelled() => {}
        () = tokio::time::sleep(Duration::from_secs(seconds as u64)) => {
            let current = program.borrow().clone();
            dispatch::on_at_time(&bot, &current, spec).await;
        }
    }
}

/// Runs one shard until it is cancelled (`None`) or closed by Discord for
/// good (`Some(reason)`).
async fn run_shard(
    runtime: Runtime,
    bot: Arc<BotContext>,
    mut shard: Shard,
    mut stored: sessions::ShardSession,
    program: watch::Receiver<Arc<CompiledProgram>>,
    mut presence: watch::Receiver<BotPresence>,
    cancel: CancellationToken,
) -> Option<RuntimeError> {
    let mut last_close = None;
    let events = events_of(&stored);
    let _ = presence.borrow_and_update();
    let mut flush = tokio::time::interval(sessions::FLUSH_INTERVAL);
    flush.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    let mut sweep = tokio::time::interval(TEMPORARY_VOICE_SWEEP_INTERVAL);
    sweep.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    loop {
        let item = tokio::select! {
            () = cancel.cancelled() => {
                flush_session(&bot, &shard, &mut stored).await;
                shard.close(CloseFrame::NORMAL);
                return None;
            }
            _ = flush.tick() => {
                flush_session(&bot, &shard, &mut stored).await;
                continue;
            }
            // While a session resumes, the members in voice are those of an earlier time.
            _ = sweep.tick(), if stored.follows_voice() && shard.state() == ShardState::Active => {
                sweep_temporary_voice(&bot, &stored).await;
                continue;
            }
            changed = presence.changed() => {
                if changed.is_ok() {
                    let cmd = presence.borrow_and_update().to_command();
                    shard.command(&cmd);
                }
                continue;
            }
            item = gateway_events::next_event(&mut shard, events) => item,
        };

        match item {
            None => {
                flush_session(&bot, &shard, &mut stored).await;
                return Some(close_reason(last_close));
            }
            Some(Ok(event)) => {
                // Before anything else reads the shard: what is stored matches its sequence.
                let voice_change = stored.follow(&event);
                if shard.state() == ShardState::Active
                    && let Some(channel_id) = emptied_channel(&stored, &event, voice_change)
                {
                    let bot = Arc::clone(&bot);
                    tokio::spawn(async move { temporary_voice::emptied(&bot, channel_id).await });
                }
                match event {
                    Event::GatewayInvalidateSession(false) => {
                        if let Err(error) = stored.invalidate(&bot.db).await {
                            tracing::warn!(bot = %bot.id, shard = %shard.id(), %error, "could not forget the gateway resume session");
                        }
                    }
                    Event::Ready(ready) => {
                        let _ = bot.bot_user_id.set(ready.user.id);
                        tracing::info!(bot = %bot.id, shard = %shard.id(), "shard ready");
                        // A new session shows the presence the shard was configured with, which
                        // the owner may have changed since.
                        let current = presence.borrow_and_update().to_command();
                        if shard.config().presence() != Some(&current.d) {
                            shard.command(&current);
                        }
                        flush_session(&bot, &shard, &mut stored).await;
                        runtime.set_status(bot.environment_id, "online", None).await;
                    }
                    Event::Resumed => {
                        tracing::info!(bot = %bot.id, shard = %shard.id(), "shard session resumed");
                        // A resumed session keeps its earlier presence, even one from before a restart.
                        let current = presence.borrow_and_update().to_command();
                        shard.command(&current);
                        flush_session(&bot, &shard, &mut stored).await;
                        runtime.set_status(bot.environment_id, "online", None).await;
                    }
                    Event::GatewayClose(frame) => last_close = frame.map(|frame| frame.code),
                    Event::GuildDelete(guild) if guild.unavailable != Some(true) => {
                        let bot = Arc::clone(&bot);
                        tokio::spawn(
                            async move { temporary_voice::left_guild(&bot, guild.id).await },
                        );
                    }
                    Event::GuildCreate(_) | Event::GuildDelete(_) => {}
                    event => {
                        let program = program.borrow().clone();
                        let permits = Arc::clone(&runtime.inner.events);
                        let bot = bot.clone();
                        tokio::spawn(async move {
                            let _permit = permits.acquire(bot.id).await;
                            dispatch::handle(bot, program, event, voice_change).await;
                        });
                    }
                }
            }
            Some(Err(error)) => tracing::warn!(bot = %bot.id, %error, "gateway error"),
        }
    }
}

/// The channel that this event left without anyone.
fn emptied_channel(
    stored: &sessions::ShardSession,
    event: &Event,
    change: Option<VoiceChange>,
) -> Option<Id<ChannelMarker>> {
    let Event::VoiceStateUpdate(state) = event else {
        return None;
    };
    stored.voice()?.emptied(state.guild_id?.get(), change?)
}

/// Delete the temporary voice channels left without anyone: after a stop, a lost event or a
/// deletion that failed. Those of the servers of other shards are theirs to check.
async fn sweep_temporary_voice(bot: &Arc<BotContext>, stored: &sessions::ShardSession) {
    let Some(voice) = stored.voice() else {
        return;
    };
    let due = match temporary_voice::due(&bot.db, bot.environment_id).await {
        Ok(due) => due,
        Err(error) => {
            tracing::warn!(bot = %bot.id, %error, "could not list the temporary voice channels");
            return;
        }
    };
    let unused: Vec<_> = due
        .into_iter()
        .filter_map(|channel| {
            let occupied = voice.occupied(channel.guild_id)?;
            channel.is_unused(&occupied).then_some((channel, occupied))
        })
        .collect();
    if !unused.is_empty() {
        let bot = Arc::clone(bot);
        tokio::spawn(async move { temporary_voice::sweep(&bot, unused).await });
    }
}

/// Write the shard's resume state if it moved; a failure only costs a replay
/// from an older sequence after a restart.
fn flush_session<'a>(
    bot: &'a BotContext,
    shard: &Shard,
    stored: &'a mut sessions::ShardSession,
) -> impl Future<Output = ()> + Send + 'a {
    // Read the shard before awaiting: a shard is not shared across threads.
    let current = sessions::snapshot(shard.session(), shard.resume_url());
    let shard_id = shard.id();
    async move {
        if let Err(error) = stored.flush(&bot.db, current).await {
            tracing::warn!(bot = %bot.id, shard = %shard_id, %error, "could not persist gateway resume session");
        }
    }
}

fn close_reason(code: Option<u16>) -> RuntimeError {
    RuntimeError::Discord(match code {
        Some(4004) => return RuntimeError::TokenRejected,
        Some(4014) => Bilingual::new(
            "A privileged intent is disabled. In the Discord developer portal, open Bot and enable \
             \"Server Members Intent\" (member join/leave/update) and \"Message Content Intent\" (message triggers).",
            "Un intent privilégié est désactivé. Dans le portail développeur Discord, ouvrez Bot et activez \
             « Server Members Intent » (arrivée, départ et modification d'un membre) et « Message Content Intent » (déclencheurs de message).",
        ),
        Some(code) => Bilingual::new(
            format!("Discord closed the connection (code {code})."),
            format!("Discord a fermé la connexion (code {code})."),
        ),
        None => Bilingual::new(
            "Discord closed the connection.",
            "Discord a fermé la connexion.",
        ),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use twilight_model::application::command::CommandType;

    #[tokio::test]
    async fn a_dropped_runtime_lets_the_execution_log_finish() {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let db = PgPool::connect_lazy("postgres://localhost/unused").expect("pool");
        let (log, writer) = ExecutionLog::spawn(db.clone());
        let runtime = Runtime::new(
            db,
            TokenCipher::new(&[7; 32]),
            log,
            "http://localhost",
            None,
        )
        .expect("runtime");
        runtime.recheck_after_portal_save(Uuid::nil());
        runtime.shutdown().await;
        drop(runtime);
        tokio::time::timeout(Duration::from_secs(1), writer)
            .await
            .expect("something still holds the execution log")
            .expect("writer");
    }

    #[test]
    fn follows_voice_until_the_temporary_channels_are_deleted() {
        let program: Program = serde_json::from_value(serde_json::json!({"handlers": [{
            "trigger": {"type": "slash_command", "name": "ping", "description": "Ping"},
            "actions": [{"type": "reply", "content": "pong"}],
        }]}))
        .expect("program");
        let mut loaded = test_support::loaded(program.compile().expect("compiles"));
        assert!(!loaded.needs_gateway_worker());
        loaded.has_temporary_channels = true;
        assert!(loaded.needs_gateway_worker());
        assert!(loaded.gateway_needs().voice_states);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn keeps_the_commands_discord_registered(db: PgPool) {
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
            "INSERT INTO bots (id, owner_id, application_id, name) VALUES ($1, $2, $3, 'bot')",
            bot,
            owner,
            bot.to_string(),
        )
        .execute(&db)
        .await
        .expect("bot");
        sqlx::query!(
            "INSERT INTO bot_environments (id, bot_id, slug, application_id, token_nonce, token_ciphertext)
             VALUES ($1, $1, 'production', $2, '\\x00', '\\x00')",
            bot,
            bot.to_string(),
        )
        .execute(&db)
        .await
        .expect("environment");
        let registered: Vec<Command> = serde_json::from_value(serde_json::json!([
            {
                "id": "300000000000000001",
                "application_id": "200000000000000001",
                "type": 1,
                "name": "ping",
                "description": "Ping the bot",
                "version": "1"
            },
            {
                "id": "300000000000000002",
                "application_id": "200000000000000001",
                "type": 2,
                "name": "Report",
                "description": "",
                "version": "1"
            }
        ]))
        .expect("commands");

        record_commands(&db, bot, &registered, &[])
            .await
            .expect("record");
        let rows = sqlx::query!(
            "SELECT discord_command_id, name, kind, scope, command_payload->>'name' AS payload_name
             FROM environment_commands WHERE environment_id = $1 ORDER BY name",
            bot,
        )
        .fetch_all(&db)
        .await
        .expect("commands");
        let rows: Vec<_> = rows
            .iter()
            .map(|row| {
                (
                    row.discord_command_id.as_str(),
                    row.name.as_str(),
                    row.kind.as_str(),
                    row.scope.as_str(),
                    row.payload_name.as_deref(),
                )
            })
            .collect();
        assert_eq!(
            rows,
            vec![
                (
                    "300000000000000002",
                    "Report",
                    "user",
                    "global",
                    Some("Report")
                ),
                (
                    "300000000000000001",
                    "ping",
                    "chat_input",
                    "global",
                    Some("ping")
                ),
            ]
        );

        // A server whose commands Discord did not replace keeps its copy, while
        // the rest is replaced.
        let in_server: Vec<Command> = serde_json::from_value(serde_json::json!([
            {
                "id": "300000000000000003",
                "application_id": "200000000000000001",
                "guild_id": "400000000000000001",
                "type": 1,
                "name": "ping",
                "description": "Ping the bot",
                "version": "1"
            }
        ]))
        .expect("server commands");
        record_commands(&db, bot, &in_server, &[])
            .await
            .expect("record a server");
        let server = Id::new(400_000_000_000_000_001);
        record_commands(&db, bot, &registered[1..], &[server])
            .await
            .expect("record again");
        assert_eq!(
            registered_guilds(&db, bot).await.expect("servers"),
            vec![server]
        );
        let scopes = sqlx::query_scalar!(
            r#"SELECT scope AS "scope!" FROM environment_commands
               WHERE environment_id = $1 ORDER BY scope"#,
            bot,
        )
        .fetch_all(&db)
        .await
        .expect("scopes");
        assert_eq!(scopes, vec!["global", "guild"]);

        // Clearing empties it once every server was emptied too.
        record_commands(&db, bot, &[], &[]).await.expect("clear");
        let left = sqlx::query_scalar!(
            r#"SELECT count(*) AS "count!" FROM environment_commands WHERE environment_id = $1"#,
            bot,
        )
        .fetch_one(&db)
        .await
        .expect("count");
        assert_eq!(left, 0);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn reads_the_servers_each_command_targets(db: PgPool) {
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
            "INSERT INTO bots (id, owner_id, application_id, name) VALUES ($1, $2, $3, 'bot')",
            bot,
            owner,
            bot.to_string(),
        )
        .execute(&db)
        .await
        .expect("bot");
        sqlx::query!(
            "INSERT INTO bot_environments (id, bot_id, slug, application_id, token_nonce, token_ciphertext)
             VALUES ($1, $1, 'production', $2, '\\x00', '\\x00')",
            bot,
            bot.to_string(),
        )
        .execute(&db)
        .await
        .expect("environment");
        sqlx::query!(
            "INSERT INTO environment_command_guild_targets
                (environment_id, command_kind, command_name, guild_id)
             VALUES ($1, 'chat_input', 'admin', '400000000000000002'),
                    ($1, 'chat_input', 'admin', '400000000000000001'),
                    ($1, 'user', 'Report', '400000000000000001')",
            bot,
        )
        .execute(&db)
        .await
        .expect("targets");

        let targets = load_guild_targets(&db, bot).await.expect("load");
        assert_eq!(
            targets[&CommandKey {
                kind: CommandType::ChatInput,
                name: "admin".to_owned(),
            }],
            vec![
                Id::new(400_000_000_000_000_001),
                Id::new(400_000_000_000_000_002)
            ]
        );
        assert_eq!(
            targets[&CommandKey {
                kind: CommandType::User,
                name: "Report".to_owned(),
            }],
            vec![Id::new(400_000_000_000_000_001)]
        );

        // The table only admits Discord ids and the kinds Disblock registers.
        for (kind, guild_id) in [("chat_input", "12"), ("other", "400000000000000001")] {
            assert!(
                sqlx::query!(
                    "INSERT INTO environment_command_guild_targets
                        (environment_id, command_kind, command_name, guild_id)
                     VALUES ($1, $2, 'admin', $3)",
                    bot,
                    kind,
                    guild_id,
                )
                .execute(&db)
                .await
                .is_err()
            );
        }
    }

    /// The Developer Portal saves the description it was opened with, so the
    /// line written when the bot was added is gone.
    #[sqlx::test(migrations = "../../migrations")]
    async fn credits_a_free_bot_again_after_the_portal_erased_its_bio(db: PgPool) {
        let harness = test_support::Harness::new(db.clone()).await;
        harness.discord_answers(
            "GET /applications/@me",
            200,
            serde_json::json!({
                "id": "1", "name": "bot", "description": "", "icon": null,
                "bot_public": true, "bot_require_code_grant": false, "verify_key": "key",
            }),
        );
        harness.bot.watermark.store(true, Ordering::Relaxed);
        let id = harness.bot.environment_id;
        let program: Program =
            serde_json::from_value(serde_json::json!({"handlers": []})).expect("program");
        let (program, _) = watch::channel(Arc::new(program.compile().expect("compiles")));
        let (log, _writer) = ExecutionLog::spawn(db.clone());
        let runtime = Runtime::new(
            db,
            TokenCipher::new(&[7; 32]),
            log,
            "http://localhost",
            None,
        )
        .expect("runtime");
        runtime.inner.bots.lock().await.insert(
            id,
            RunningBot {
                context: Arc::new(harness.bot),
                program,
                gateway: None,
            },
        );

        runtime.recheck(id).await;

        let written: Vec<_> = test_support::sent(&harness.requests)
            .iter()
            .filter(|(request, _)| request.starts_with("PATCH /applications/@me"))
            .map(|(_, body)| body.clone())
            .collect();
        assert_eq!(
            written,
            [serde_json::json!({
                "description": "Made by Disblock · https://disblock.org/"
            })]
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn starts_and_stops_every_environment_of_a_bot(db: PgPool) {
        let owner = Uuid::new_v4();
        let bot = Uuid::new_v4();
        let test = Uuid::new_v4();
        let unconfigured = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username, admitted_at) VALUES ($1, $2, 'tester', now())",
            owner,
            owner.to_string(),
        )
        .execute(&db)
        .await
        .expect("user");
        for (id, application) in [(bot, "1"), (unconfigured, "3")] {
            sqlx::query!(
                "INSERT INTO bots (id, owner_id, application_id, name) VALUES ($1, $2, $3, 'bot')",
                id,
                owner,
                application,
            )
            .execute(&db)
            .await
            .expect("bot");
        }
        let version = sqlx::query_scalar!(
            "INSERT INTO bot_versions (bot_id, version, summary, handler_count, subflow_count, workspace, program)
             VALUES ($1, 1, 'v1', 0, 0, '{}', '{\"handlers\": []}') RETURNING id",
            bot,
        )
        .fetch_one(&db)
        .await
        .expect("version");
        // Tokens that do not open fail every start before Discord is reached.
        for (id, bot_id, slug, application, deployed) in [
            (bot, bot, "production", "1", Some(version)),
            (test, bot, "test", "2", Some(version)),
            (unconfigured, unconfigured, "production", "3", None),
        ] {
            sqlx::query!(
                "INSERT INTO bot_environments
                    (id, bot_id, slug, application_id, token_nonce, token_ciphertext, deployed_version_id, status)
                 VALUES ($1, $2, $3, $4, '\\x00', '\\x00', $5, 'online')",
                id,
                bot_id,
                slug,
                application,
                deployed,
            )
            .execute(&db)
            .await
            .expect("environment");
        }
        let _ = rustls::crypto::ring::default_provider().install_default();
        let (log, _writer) = ExecutionLog::spawn(db.clone());
        let runtime = Runtime::new(
            db.clone(),
            TokenCipher::new(&[7; 32]),
            log,
            "http://localhost",
            None,
        )
        .expect("runtime");
        let statuses = || async {
            sqlx::query!("SELECT id, status FROM bot_environments ORDER BY slug, application_id")
                .fetch_all(&db)
                .await
                .expect("statuses")
                .into_iter()
                .map(|row| (row.id, row.status))
                .collect::<Vec<_>>()
        };

        assert!(runtime.start_bot(bot, true).await.is_err());
        assert_eq!(
            statuses().await,
            vec![
                (bot, "error".to_owned()),
                (unconfigured, "online".to_owned()),
                (test, "error".to_owned()),
            ],
            "both environments of the bot were started, and no other bot's"
        );

        runtime.stop_bot(bot).await;
        assert_eq!(
            statuses().await,
            vec![
                (bot, "stopped".to_owned()),
                (unconfigured, "online".to_owned()),
                (test, "stopped".to_owned()),
            ]
        );
        assert!(runtime.clear_commands(bot).await.is_err());
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn wakes_the_scheduler_for_a_task_stored_while_it_sleeps(db: PgPool) {
        let fixture = disblock_core::test_support::bot_with_environments(&db).await;
        let program: Program = serde_json::from_value(serde_json::json!({"handlers": [{
            "trigger": {"type": "member_join"},
            "actions": [{
                "type": "debounce", "scope": "member", "key": "k",
                "seconds": {"type": "number", "value": 5},
                "event_name": "later", "payload": {"type": "empty_object"}
            }]
        }, {
            "trigger": {"type": "custom_event", "name": "later"},
            "actions": [{"type": "debug_log", "message": "late"}]
        }]}))
        .expect("program");
        let version = sqlx::query_scalar!(
            "INSERT INTO bot_versions (bot_id, version, summary, handler_count, subflow_count, workspace, program)
             VALUES ($1, 1, 'v1', 0, 0, '{}', '{\"handlers\": []}') RETURNING id",
            fixture.bot,
        )
        .fetch_one(&db)
        .await
        .expect("version");
        let cipher = TokenCipher::new(&[7; 32]);
        let token = cipher.seal(fixture.production, "token").expect("seal");
        sqlx::query!(
            "UPDATE bot_environments
             SET application_id = '1', token_nonce = $2, token_ciphertext = $3, deployed_version_id = $4
             WHERE id = $1",
            fixture.production,
            token.nonce,
            token.ciphertext,
            version,
        )
        .execute(&db)
        .await
        .expect("environment");
        let _ = rustls::crypto::ring::default_provider().install_default();
        let (log, _writer) = ExecutionLog::spawn(db.clone());
        let runtime =
            Runtime::new(db.clone(), cipher, log, "http://localhost", None).expect("runtime");
        let (bot, _) = runtime
            .interaction_target(fixture.production)
            .await
            .expect("target");
        let program = program.compile().expect("valid program");
        assert!(program.uses_dynamic_tasks());
        let (_program, programs) = watch::channel(Arc::new(program));
        let cancel = CancellationToken::new();
        let scheduler = tokio::spawn(run_scheduler(Arc::clone(&bot), programs, cancel.clone()));
        let executed = async |task: Uuid| {
            for _ in 0..100 {
                let done = sqlx::query_scalar!(
                    r#"SELECT executed_at IS NOT NULL AS "done!" FROM bot_scheduled_tasks
                       WHERE id = $1"#,
                    task,
                )
                .fetch_one(&db)
                .await
                .expect("task");
                if done {
                    return true;
                }
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
            false
        };

        // Let the first look, which finds nothing, put the scheduler to sleep.
        tokio::time::sleep(Duration::from_millis(300)).await;
        let due = OffsetDateTime::now_utc().unix_timestamp() + 1;
        let task = tasks::schedule(
            &db,
            fixture.production,
            due,
            "later",
            disblock_program::Value::Null(()),
        )
        .await
        .expect("schedule");
        tokio::time::sleep(Duration::from_millis(1_500)).await;
        let asleep = tasks::next_delay(&db, fixture.production)
            .await
            .expect("pending");
        assert!(
            asleep.is_some(),
            "without a wake-up nothing reads the database"
        );
        bot.task_wakeups.of(fixture.production).notify_one();
        assert!(executed(task).await, "a wake-up runs the task that is due");

        // A wake-up before the due time makes the scheduler wait for it.
        let due = OffsetDateTime::now_utc().unix_timestamp() + 2;
        let task = tasks::schedule(
            &db,
            fixture.production,
            due,
            "later",
            disblock_program::Value::Null(()),
        )
        .await
        .expect("schedule");
        bot.task_wakeups.of(fixture.production).notify_one();
        assert!(
            executed(task).await,
            "the scheduler wakes when the task is due"
        );

        cancel.cancel();
        scheduler.await.expect("scheduler");
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn keeps_a_bot_without_gateway_triggers_between_interactions(db: PgPool) {
        let owner = Uuid::new_v4();
        let bot = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username, admitted_at) VALUES ($1, $2, 'tester', now())",
            owner,
            owner.to_string(),
        )
        .execute(&db)
        .await
        .expect("user");
        sqlx::query!(
            "INSERT INTO bots (id, owner_id, application_id, name) VALUES ($1, $2, '1', 'bot')",
            bot,
            owner,
        )
        .execute(&db)
        .await
        .expect("bot");
        let version = sqlx::query_scalar!(
            "INSERT INTO bot_versions (bot_id, version, summary, handler_count, subflow_count, workspace, program)
             VALUES ($1, 1, 'v1', 0, 0, '{}', '{\"handlers\": []}') RETURNING id",
            bot,
        )
        .fetch_one(&db)
        .await
        .expect("version");
        let cipher = TokenCipher::new(&[7; 32]);
        let token = cipher.seal(bot, "token").expect("seal");
        sqlx::query!(
            "INSERT INTO bot_environments
                (id, bot_id, slug, application_id, token_nonce, token_ciphertext, deployed_version_id)
             VALUES ($1, $1, 'production', '1', $2, $3, $4)",
            bot,
            token.nonce,
            token.ciphertext,
            version,
        )
        .execute(&db)
        .await
        .expect("environment");
        let _ = rustls::crypto::ring::default_provider().install_default();
        let (log, _writer) = ExecutionLog::spawn(db.clone());
        let runtime =
            Runtime::new(db.clone(), cipher, log, "http://localhost", None).expect("runtime");
        let status = || async {
            sqlx::query_scalar!("SELECT status FROM bot_environments WHERE id = $1", bot)
                .fetch_one(&db)
                .await
                .expect("status")
        };

        runtime.start(bot, false).await.expect("start");
        assert_eq!(status().await, "online");

        // Discord refuses the token of a bot that looked alive, then of a stopped one.
        let rejected = || async {
            sqlx::query_scalar!(
                r#"SELECT token_rejected_at IS NOT NULL AS "rejected!" FROM bot_environments
                   WHERE id = $1"#,
                bot,
            )
            .fetch_one(&db)
            .await
            .expect("rejected")
        };
        disblock_core::test_support::subscribe(&db, bot, Some("pro")).await;
        let webhook = disblock_core::test_support::outgoing_webhook(
            &db,
            bot,
            "https://example.com",
            &[events::EventKind::TokenRejected],
        )
        .await;
        for _ in 0..2 {
            let refused = runtime
                .noting_rejection::<()>(bot, Err(RuntimeError::TokenRejected))
                .await;
            assert!(refused.is_err());
        }
        let told = disblock_core::test_support::queued_events(&db, webhook).await;
        assert_eq!(told.len(), 1, "told once, however many calls fail");
        assert_eq!(told[0].1["environment"], "production");
        assert_eq!(status().await, "error");
        assert!(rejected().await);
        runtime.start(bot, false).await.expect("start");
        assert_eq!(status().await, "online");
        assert!(!rejected().await, "a bot back online has a valid token");
        assert_eq!(runtime.monitoring_snapshot().await.gateway_sessions, 0);
        let (first, _) = runtime.interaction_target(bot).await.expect("target");
        let (second, _) = runtime.interaction_target(bot).await.expect("target");
        assert!(
            Arc::ptr_eq(&first, &second),
            "every interaction runs against the same context, and so the same rate window"
        );

        runtime.stop(bot).await;
        assert_eq!(status().await, "stopped");
        runtime.record_token_rejected(bot).await;
        assert_eq!(status().await, "stopped", "a stopped bot stays stopped");
        assert!(rejected().await);
        let (after, _) = runtime.interaction_target(bot).await.expect("target");
        assert!(
            !Arc::ptr_eq(&first, &after),
            "a stopped bot is no longer held"
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn connects_a_bot_without_gateway_triggers_to_show_its_presence(db: PgPool) {
        let fixture = disblock_core::test_support::bot_with_environments(&db).await;
        let id = fixture.production;
        let version = sqlx::query_scalar!(
            "INSERT INTO bot_versions (bot_id, version, summary, handler_count, subflow_count, workspace, program)
             VALUES ($1, 1, 'v1', 0, 0, '{}', '{\"handlers\": []}') RETURNING id",
            fixture.bot,
        )
        .fetch_one(&db)
        .await
        .expect("version");
        let cipher = TokenCipher::new(&[7; 32]);
        let token = cipher.seal(id, "token").expect("seal");
        sqlx::query!(
            "UPDATE bot_environments
             SET application_id = '1', token_nonce = $2, token_ciphertext = $3, deployed_version_id = $4
             WHERE id = $1",
            id,
            token.nonce,
            token.ciphertext,
            version,
        )
        .execute(&db)
        .await
        .expect("environment");
        let _ = rustls::crypto::ring::default_provider().install_default();
        let (log, _writer) = ExecutionLog::spawn(db.clone());
        let runtime =
            Runtime::new(db.clone(), cipher, log, "http://localhost", None).expect("runtime");
        let choose = async |activity_type: &str, activity_text: &str| {
            sqlx::query(
                "UPDATE bots SET presence_activity_type = $2, presence_activity_text = $3
                 WHERE id = $1",
            )
            .bind(fixture.bot)
            .bind(activity_type)
            .bind(activity_text)
            .execute(&db)
            .await
            .expect("presence");
        };
        let needs_gateway = async || {
            let loaded = runtime.load(id, None).await.expect("load");
            loaded.needs_gateway_worker()
        };

        choose("playing", "chess").await;
        assert!(
            !needs_gateway().await,
            "a Free bot does not choose its presence"
        );

        disblock_core::test_support::subscribe(&db, fixture.bot, Some("pro")).await;
        assert!(
            needs_gateway().await,
            "the presence is shown again after a restart"
        );
        choose("none", "").await;
        assert!(!needs_gateway().await);
    }

    #[test]
    fn serves_the_watermark_icon_only_over_https() {
        assert_eq!(
            watermark_icon("https://disblock.org").as_deref(),
            Some("https://disblock.org/disblock-icon.png")
        );
        assert_eq!(watermark_icon("http://localhost:5173"), None);
    }

    #[test]
    fn only_a_session_that_follows_voice_reads_whole_servers() {
        let session = |voice| sessions::ShardSession::new(Uuid::nil(), 0, None, voice);
        let servers = EventTypeFlags::GUILD_CREATE | EventTypeFlags::GUILD_DELETE;
        assert!(events_of(&session(true)).contains(servers | EVENTS));
        assert!(!events_of(&session(false)).intersects(servers));
    }

    #[test]
    fn maps_gateway_needs_to_intents() {
        assert_eq!(intents(GatewayNeeds::default()), Intents::GUILDS);
        assert_eq!(
            intents(GatewayNeeds {
                members: true,
                messages: true,
                reactions: true,
                moderation: true,
                automod: true,
                scheduled_events: true,
                webhooks: true,
                expressions: true,
                ..GatewayNeeds::default()
            }),
            Intents::GUILDS
                | Intents::GUILD_MEMBERS
                | Intents::GUILD_MESSAGES
                | Intents::MESSAGE_CONTENT
                | Intents::GUILD_MESSAGE_REACTIONS
                | Intents::GUILD_MODERATION
                | Intents::AUTO_MODERATION_EXECUTION
                | Intents::GUILD_SCHEDULED_EVENTS
                | Intents::GUILD_WEBHOOKS
                | Intents::GUILD_EMOJIS_AND_STICKERS
        );
        assert_eq!(
            intents(GatewayNeeds {
                message_events: true,
                ..GatewayNeeds::default()
            }),
            Intents::GUILDS | Intents::GUILD_MESSAGES
        );
    }

    #[test]
    fn validates_and_builds_bot_presence_payloads() {
        let cleared = BotPresence {
            status: "  DND ".to_owned(),
            activity_type: "none".to_owned(),
            activity_text: "ignored".to_owned(),
        }
        .validated()
        .expect("valid dnd");
        assert_eq!(cleared.status, "dnd");
        assert!(cleared.activity_text.is_empty());
        let cleared_payload = cleared.to_payload();
        assert_eq!(cleared_payload.status, Status::DoNotDisturb);
        assert!(cleared_payload.activities.is_empty());

        let custom = BotPresence {
            status: "idle".to_owned(),
            activity_type: "custom".to_owned(),
            activity_text: "  Watching tickets  ".to_owned(),
        }
        .validated()
        .expect("valid custom");
        let custom_payload = custom.to_payload();
        assert_eq!(custom_payload.status, Status::Idle);
        assert_eq!(custom_payload.activities.len(), 1);
        assert_eq!(custom_payload.activities[0].kind, ActivityType::Custom);
        assert_eq!(
            custom_payload.activities[0].state.as_deref(),
            Some("Watching tickets")
        );

        let playing = BotPresence {
            status: "online".to_owned(),
            activity_type: "watching".to_owned(),
            activity_text: "/help".to_owned(),
        }
        .validated()
        .expect("valid watching");
        let playing_payload = playing.to_payload();
        assert_eq!(playing_payload.activities[0].kind, ActivityType::Watching);
        assert_eq!(playing_payload.activities[0].name, "/help");

        assert!(
            BotPresence {
                status: "invalid".to_owned(),
                ..BotPresence::default()
            }
            .validated()
            .is_err()
        );
        assert!(
            BotPresence {
                status: "online".to_owned(),
                activity_type: "playing".to_owned(),
                activity_text: "   ".to_owned(),
            }
            .validated()
            .is_err()
        );
        assert!(
            BotPresence {
                status: "online".to_owned(),
                activity_type: "playing".to_owned(),
                activity_text: "x".repeat(129),
            }
            .validated()
            .is_err()
        );
    }
}
