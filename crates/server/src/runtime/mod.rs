//! Hosts the bots: one gateway connection set per enabled bot, all in this
//! process, with programs swapped in place when their owner saves them.

mod commands;
pub(crate) mod dispatch;
pub mod log;
mod metrics;
mod quota;
mod sessions;
mod tasks;
mod variables;

use std::collections::HashMap;
use std::sync::{Arc, OnceLock};

use disblock_program::{
    AtTimeSpec, CompileError, CompiledProgram, GatewayNeeds, Program, ScheduleSpec,
};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use sqlx::types::Json;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use thiserror::Error;
use tokio::sync::{Mutex, watch};
use tokio::task::{JoinHandle, JoinSet};
use tokio_util::sync::CancellationToken;

use twilight_gateway::queue::InMemoryQueue;
use twilight_gateway::{
    CloseFrame, ConfigBuilder, EventTypeFlags, Intents, Session, Shard, StreamExt as _,
};
use twilight_http::Client;
use twilight_http::error::ErrorType;
use twilight_model::application::interaction::Interaction;
use twilight_model::channel::ChannelType;
use twilight_model::channel::message::{AllowedMentions, MentionType};
use twilight_model::gateway::event::Event;
use twilight_model::gateway::payload::outgoing::UpdatePresence;
use twilight_model::gateway::payload::outgoing::update_presence::UpdatePresencePayload;
use twilight_model::gateway::presence::{Activity, ActivityType, MinimalActivity, Status};
use twilight_model::http::interaction::InteractionResponse;
use twilight_model::id::Id;
use twilight_model::id::marker::{ApplicationMarker, GuildMarker, UserMarker};
use twilight_model::oauth::ApplicationFlags;
use uuid::Uuid;

use crate::crypto::{CryptoError, TokenCipher};
use log::ExecutionLog;

/// Events the runtime reacts to. Everything else is skipped before parsing.
const EVENTS: EventTypeFlags = EventTypeFlags::READY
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
    .union(EventTypeFlags::CHANNEL_DELETE)
    .union(EventTypeFlags::ROLE_CREATE)
    .union(EventTypeFlags::ROLE_DELETE)
    .union(EventTypeFlags::INVITE_CREATE)
    .union(EventTypeFlags::INVITE_DELETE)
    .union(EventTypeFlags::GUILD_SCHEDULED_EVENTS)
    .union(EventTypeFlags::AUTO_MODERATION_ACTION_EXECUTION)
    .union(EventTypeFlags::MESSAGE_POLL_VOTE_ADD)
    .union(EventTypeFlags::MESSAGE_POLL_VOTE_REMOVE)
    .union(EventTypeFlags::VOICE_STATE_UPDATE);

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
    #[error("{0}")]
    Discord(String),
}

/// What a running bot shares with its event handlers.
pub struct BotContext {
    pub id: Uuid,
    pub application_id: Id<ApplicationMarker>,
    pub bot_user_id: OnceLock<Id<UserMarker>>,
    pub http: Arc<Client>,
    db: PgPool,
    log: ExecutionLog,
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
    pub fn validated(&self) -> Result<Self, String> {
        let status = self.status.trim().to_ascii_lowercase();
        if !matches!(status.as_str(), "online" | "idle" | "dnd" | "invisible") {
            return Err("status must be one of online, idle, dnd, or invisible".to_owned());
        }

        let activity_type = self.activity_type.trim().to_ascii_lowercase();
        if !matches!(
            activity_type.as_str(),
            "none" | "playing" | "listening" | "watching" | "competing" | "custom"
        ) {
            return Err(
                "activity_type must be one of none, playing, listening, watching, competing, or custom"
                    .to_owned(),
            );
        }

        let mut activity_text = self.activity_text.trim().to_owned();
        if activity_type == "none" {
            activity_text.clear();
        } else {
            if activity_text.is_empty() {
                return Err("enter activity text or choose None for activity type".to_owned());
            }
            if activity_text.chars().count() > 128 {
                return Err("activity text must be 128 characters or fewer".to_owned());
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

struct RunningBot {
    program: watch::Sender<Arc<CompiledProgram>>,
    presence: watch::Sender<BotPresence>,
    needs: GatewayNeeds,
    cancel: CancellationToken,
    task: JoinHandle<()>,
}

struct Inner {
    db: PgPool,
    cipher: TokenCipher,
    log: ExecutionLog,
    bots: Mutex<HashMap<Uuid, RunningBot>>,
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
    application_id: Id<ApplicationMarker>,
    token: String,
    program: CompiledProgram,
    presence: BotPresence,
}

impl Runtime {
    pub fn new(db: PgPool, cipher: TokenCipher, log: ExecutionLog) -> Self {
        Self {
            inner: Arc::new(Inner {
                db,
                cipher,
                log,
                bots: Mutex::new(HashMap::new()),
            }),
        }
    }

    /// Start every enabled bot, after a deploy or a restart.
    pub async fn start_enabled(&self) -> Result<(), RuntimeError> {
        let ids = sqlx::query_scalar!("SELECT id FROM bots WHERE enabled ORDER BY created_at")
            .fetch_all(&self.inner.db)
            .await?;
        tracing::info!(count = ids.len(), "starting bots");
        for id in ids {
            if let Err(error) = self.start(id, false).await {
                tracing::warn!(bot = %id, %error, "bot failed to start");
                self.set_status(id, "error", Some(&error.to_string())).await;
            }
        }
        Ok(())
    }

    /// (Re)start a bot. With `register`, its slash commands are pushed to
    /// Discord first, which is needed when they may have changed.
    pub async fn start(&self, id: Uuid, register: bool) -> Result<(), RuntimeError> {
        let loaded = self.load(id).await?;
        let http = bot_client(&loaded.token);
        if register {
            register_commands(&http, loaded.application_id, &loaded.program).await?;
        }

        let mut bots = self.inner.bots.lock().await;
        if let Some(previous) = bots.remove(&id) {
            stop_bot(previous).await;
        }

        let needs = loaded.program.gateway_needs();
        // Commands, components, and modal submissions arrive through Discord's
        // outgoing-interaction webhook. Keep the old gateway worker only for
        // programs that actually subscribe to a gateway event.
        if needs == GatewayNeeds::default()
            && loaded.program.schedules().is_empty()
            && loaded.program.at_times().is_empty()
            && !loaded.program.uses_dynamic_tasks()
        {
            drop(bots);
            self.set_status(id, "online", None).await;
            return Ok(());
        }
        let (program_tx, program_rx) = watch::channel(Arc::new(loaded.program));
        let (presence_tx, presence_rx) = watch::channel(loaded.presence);
        let cancel = CancellationToken::new();
        let context = Arc::new(BotContext {
            id,
            application_id: loaded.application_id,
            bot_user_id: OnceLock::new(),
            http: Arc::new(http),
            db: self.inner.db.clone(),
            log: self.inner.log.clone(),
        });
        let task = tokio::spawn(run_bot(
            self.clone(),
            context,
            loaded.token,
            needs,
            program_rx,
            presence_rx,
            cancel.clone(),
        ));
        bots.insert(
            id,
            RunningBot {
                program: program_tx,
                presence: presence_tx,
                needs,
                cancel,
                task,
            },
        );
        Ok(())
    }

    pub async fn stop(&self, id: Uuid) {
        let running = self.inner.bots.lock().await.remove(&id);
        if let Some(running) = running {
            stop_bot(running).await;
        } else {
            // HTTP-only bots have no gateway task to transition their status.
            self.set_status(id, "stopped", None).await;
        }
    }

    /// Push a new gateway status/activity immediately if the bot is running.
    pub async fn update_presence(&self, id: Uuid, presence: BotPresence) {
        let bots = self.inner.bots.lock().await;
        if let Some(running) = bots.get(&id) {
            running.presence.send_replace(presence);
        }
    }

    /// Apply a freshly saved program: register its commands, then swap it into
    /// the running bot, reconnecting only when it needs other gateway intents.
    pub async fn apply_program(&self, id: Uuid, enabled: bool) -> Result<(), RuntimeError> {
        if !enabled {
            let loaded = self.load(id).await?;
            return register_commands(
                &bot_client(&loaded.token),
                loaded.application_id,
                &loaded.program,
            )
            .await;
        }

        let loaded = self.load(id).await?;
        let bots = self.inner.bots.lock().await;
        let swappable = bots.get(&id).is_some_and(|running| {
            running.needs == loaded.program.gateway_needs() && !running.task.is_finished()
        });
        if swappable {
            register_commands(
                &bot_client(&loaded.token),
                loaded.application_id,
                &loaded.program,
            )
            .await?;
            if let Some(running) = bots.get(&id) {
                running.program.send_replace(Arc::new(loaded.program));
            }
            return Ok(());
        }
        drop(bots);
        self.start(id, true).await
    }

    /// Remove the bot's slash commands from Discord, once it leaves Disblock.
    pub async fn clear_commands(&self, id: Uuid) -> Result<(), RuntimeError> {
        let loaded = self.load(id).await?;
        bot_client(&loaded.token)
            .interaction(loaded.application_id)
            .set_global_commands(&[])
            .await
            .map(drop)
            .map_err(|error| RuntimeError::Discord(error.to_string()))
    }

    pub async fn shutdown(&self) {
        let running: Vec<RunningBot> = self
            .inner
            .bots
            .lock()
            .await
            .drain()
            .map(|(_, bot)| bot)
            .collect();
        tracing::info!(count = running.len(), "stopping bots");
        for bot in &running {
            bot.cancel.cancel();
        }
        for bot in running {
            if let Err(error) = bot.task.await {
                tracing::warn!(%error, "bot task panicked");
            }
        }
    }

    /// Run a verified interaction delivered by Discord without requiring a
    /// gateway connection. The route has already sent Discord the defer ACK.
    pub async fn dispatch_http_interaction(
        &self,
        id: Uuid,
        interaction: Interaction,
    ) -> Result<(), RuntimeError> {
        let loaded = self.load(id).await?;
        let context = Arc::new(BotContext {
            id,
            application_id: loaded.application_id,
            bot_user_id: OnceLock::new(),
            http: Arc::new(bot_client(&loaded.token)),
            db: self.inner.db.clone(),
            log: self.inner.log.clone(),
        });
        tokio::spawn(async move {
            dispatch::handle_http_interaction(context, Arc::new(loaded.program), interaction).await;
        });
        Ok(())
    }

    /// Build Discord's required immediate autocomplete response.
    pub async fn http_autocomplete(
        &self,
        id: Uuid,
        interaction: Interaction,
    ) -> Result<Option<InteractionResponse>, RuntimeError> {
        let loaded = self.load(id).await?;
        Ok(dispatch::http_autocomplete_response(
            &loaded.program,
            &interaction,
        ))
    }

    /// Load a bot's runtime context and compiled program when it is enabled,
    /// for incoming webhook verification and execution.
    pub async fn load_for_webhook(
        &self,
        id: Uuid,
    ) -> Result<Option<(Arc<BotContext>, Arc<CompiledProgram>)>, RuntimeError> {
        let enabled = sqlx::query_scalar!("SELECT enabled FROM bots WHERE id = $1", id)
            .fetch_optional(&self.inner.db)
            .await?;
        if enabled != Some(true) {
            return Ok(None);
        }
        let loaded = self.load(id).await?;
        let context = Arc::new(BotContext {
            id,
            application_id: loaded.application_id,
            bot_user_id: OnceLock::new(),
            http: Arc::new(bot_client(&loaded.token)),
            db: self.inner.db.clone(),
            log: self.inner.log.clone(),
        });
        Ok(Some((context, Arc::new(loaded.program))))
    }

    async fn load(&self, id: Uuid) -> Result<Loaded, RuntimeError> {
        let row = sqlx::query!(
            r#"SELECT application_id, token_nonce, token_ciphertext,
                      presence_status, presence_activity_type, presence_activity_text,
                      program AS "program: Json<Program>"
               FROM bots WHERE id = $1"#,
            id,
        )
        .fetch_optional(&self.inner.db)
        .await?
        .ok_or(RuntimeError::NotFound)?;

        let application_id = row
            .application_id
            .parse()
            .ok()
            .and_then(Id::new_checked)
            .ok_or_else(|| RuntimeError::Discord("stored application id is invalid".to_owned()))?;
        let mut program = row.program.0;
        // A customer can cancel or lose payment while a bot is running. Keep the
        // saved workspace intact, but never load paid scheduled work without a
        // current Pro entitlement.
        if program.handlers.iter().any(|handler| {
            matches!(
                handler.trigger,
                disblock_program::Trigger::Schedule { .. }
                    | disblock_program::Trigger::AtTime { .. }
            )
        }) && !crate::billing::has_pro_access(&self.inner.db, id).await?
        {
            program.handlers.retain(|handler| {
                !matches!(
                    handler.trigger,
                    disblock_program::Trigger::Schedule { .. }
                        | disblock_program::Trigger::AtTime { .. }
                )
            });
        }

        Ok(Loaded {
            application_id,
            token: self
                .inner
                .cipher
                .open(id, &row.token_nonce, &row.token_ciphertext)?,
            program: program.compile()?,
            presence: BotPresence {
                status: row.presence_status,
                activity_type: row.presence_activity_type,
                activity_text: row.presence_activity_text,
            },
        })
    }

    async fn load_token(&self, id: Uuid) -> Result<String, RuntimeError> {
        let row = sqlx::query!(
            "SELECT token_nonce, token_ciphertext FROM bots WHERE id = $1",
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

    /// Ask Discord which privileged gateway intents are currently enabled on
    /// the bot's application.
    pub async fn fetch_intents(&self, id: Uuid) -> Result<BotIntents, RuntimeError> {
        let token = self.load_token(id).await?;
        let http = bot_client(&token);
        let response = http.current_user_application().await.map_err(|error| {
            RuntimeError::Discord(if is_unauthorized(&error) {
                "Discord rejected the bot token: it was probably reset".to_owned()
            } else {
                format!("Discord did not answer when checking intents: {error}")
            })
        })?;
        let application = response
            .model()
            .await
            .map_err(|error| RuntimeError::Discord(error.to_string()))?;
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
        let guilds_list = guilds_resp
            .map_err(|error| {
                RuntimeError::Discord(if is_unauthorized(&error) {
                    "Discord rejected the bot token: it was probably reset".to_owned()
                } else {
                    format!("Discord did not return the bot's servers: {error}")
                })
            })?
            .model()
            .await
            .map_err(|error| RuntimeError::Discord(error.to_string()))?;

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

    /// Re-evaluate the current plan after a Stripe webhook changes access.
    pub async fn refresh_program(&self, id: Uuid) -> Result<(), RuntimeError> {
        let enabled = sqlx::query_scalar!("SELECT enabled FROM bots WHERE id = $1", id)
            .fetch_optional(&self.inner.db)
            .await?
            .ok_or(RuntimeError::NotFound)?;
        self.apply_program(id, enabled).await
    }

    async fn set_status(&self, id: Uuid, status: &str, detail: Option<&str>) {
        let result = sqlx::query!(
            "UPDATE bots SET status = $2, status_detail = $3 WHERE id = $1",
            id,
            status,
            detail,
        )
        .execute(&self.inner.db)
        .await;
        if let Err(error) = result {
            tracing::error!(bot = %id, %error, "failed to save bot status");
        }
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

async fn register_commands(
    http: &Client,
    application_id: Id<ApplicationMarker>,
    program: &CompiledProgram,
) -> Result<(), RuntimeError> {
    let commands = commands::build(program.commands(), program.context_commands());
    http.interaction(application_id)
        .set_global_commands(&commands)
        .await
        .map(drop)
        .map_err(|error| {
            RuntimeError::Discord(if is_unauthorized(&error) {
                "Discord rejected the bot token: it was probably reset".to_owned()
            } else {
                format!("Discord refused the slash commands: {error}")
            })
        })
}

async fn stop_bot(running: RunningBot) {
    running.cancel.cancel();
    if let Err(error) = running.task.await {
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
    runtime.set_status(bot.id, "starting", None).await;

    let info = match bot.http.gateway().authed().await {
        Ok(response) => response.model().await.map_err(|error| error.to_string()),
        Err(error) => Err(error.to_string()),
    };
    let info = match info {
        Ok(info) => info,
        Err(error) => {
            tracing::warn!(bot = %bot.id, %error, "could not fetch gateway information");
            let detail = "Discord rejected the bot token, or is unreachable. Check the token and restart the bot.";
            runtime.set_status(bot.id, "error", Some(detail)).await;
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
    let saved_sessions = match sessions::load(&bot.db, bot.id).await {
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
        let config = if let Some(saved) = saved_sessions.get(&shard_id.number()) {
            builder
                .session(Session::new(saved.sequence, saved.session_id.clone()))
                .resume_url(saved.resume_url.clone())
                .build()
        } else {
            builder.build()
        };
        let shard = Shard::with_config(shard_id, config);
        shard_tasks.spawn(run_shard(
            runtime.clone(),
            bot.clone(),
            shard,
            program.clone(),
            presence.clone(),
            cancel.clone(),
        ));
    }

    let scheduler = tokio::spawn(run_scheduler(bot.clone(), program, cancel.clone()));

    let mut failure = None;
    while let Some(result) = shard_tasks.join_next().await {
        let reason = match result {
            Ok(reason) => reason,
            Err(error) => Some(format!("internal error: {error}")),
        };
        if let Some(reason) = reason {
            failure.get_or_insert(reason);
            cancel.cancel();
        }
    }

    cancel.cancel();
    let _ = scheduler.await;

    match failure {
        Some(reason) => runtime.set_status(bot.id, "error", Some(&reason)).await,
        None => runtime.set_status(bot.id, "stopped", None).await,
    }
}

async fn run_scheduler(
    bot: Arc<BotContext>,
    mut program: watch::Receiver<Arc<CompiledProgram>>,
    cancel: CancellationToken,
) {
    let mut timers: HashMap<ScheduleSpec, CancellationToken> = HashMap::new();
    let mut at_time_timers: HashMap<AtTimeSpec, CancellationToken> = HashMap::new();
    let mut due_tasks = tokio::time::interval(Duration::from_secs(1));
    due_tasks.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    sync_schedule_timers(&bot, &program, &cancel, &mut timers);
    sync_at_time_timers(&bot, &program, &cancel, &mut at_time_timers);

    loop {
        tokio::select! {
            () = cancel.cancelled() => break,
            changed = program.changed() => {
                if changed.is_err() {
                    break;
                }
                sync_schedule_timers(&bot, &program, &cancel, &mut timers);
                sync_at_time_timers(&bot, &program, &cancel, &mut at_time_timers);
            }
            _ = due_tasks.tick(), if program.borrow().uses_dynamic_tasks() => {
                match tasks::claim_due(&bot.db, bot.id, 25).await {
                    Ok(tasks) => {
                        let current = program.borrow().clone();
                        for task in tasks {
                            let bot = bot.clone();
                            let program = current.clone();
                            tokio::spawn(async move {
                                dispatch::on_dynamic_task(&bot, &program, task.event_name, task.payload.0).await;
                            });
                        }
                    }
                    Err(error) => tracing::error!(bot = %bot.id, %error, "failed to claim dynamic tasks"),
                }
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

fn sync_schedule_timers(
    bot: &Arc<BotContext>,
    program: &watch::Receiver<Arc<CompiledProgram>>,
    parent_cancel: &CancellationToken,
    timers: &mut HashMap<ScheduleSpec, CancellationToken>,
) {
    let wanted = program.borrow().schedules();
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
            tokio::spawn(tick_schedule(
                bot.clone(),
                program.clone(),
                spec,
                token.clone(),
            ));
            token
        });
    }
}

async fn tick_schedule(
    bot: Arc<BotContext>,
    program: watch::Receiver<Arc<CompiledProgram>>,
    spec: ScheduleSpec,
    cancel: CancellationToken,
) {
    let period = Duration::from_secs(spec.seconds());
    let mut interval = tokio::time::interval_at(tokio::time::Instant::now() + period, period);
    interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

    loop {
        tokio::select! {
            () = cancel.cancelled() => break,
            _ = interval.tick() => {
                let bot = bot.clone();
                let current = program.borrow().clone();
                tokio::spawn(async move {
                    dispatch::on_schedule(&bot, &current, spec).await;
                });
            }
        }
    }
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
    program: watch::Receiver<Arc<CompiledProgram>>,
    mut presence: watch::Receiver<BotPresence>,
    cancel: CancellationToken,
) -> Option<String> {
    let mut last_close = None;
    let _ = presence.borrow_and_update();
    loop {
        let item = tokio::select! {
            () = cancel.cancelled() => {
                shard.close(CloseFrame::NORMAL);
                return None;
            }
            changed = presence.changed() => {
                if changed.is_ok() {
                    let cmd = presence.borrow_and_update().to_command();
                    shard.command(&cmd);
                }
                continue;
            }
            item = shard.next_event(EVENTS) => item,
        };

        match item {
            None => return Some(close_reason(last_close)),
            Some(Ok(event)) => {
                let invalidate = matches!(&event, Event::GatewayInvalidateSession(false));
                let persisted = if invalidate {
                    sessions::clear(&bot.db, bot.id, shard.id().number()).await
                } else {
                    sessions::save(
                        &bot.db,
                        bot.id,
                        shard.id().number(),
                        shard.session(),
                        shard.resume_url(),
                    )
                    .await
                };
                if let Err(error) = persisted {
                    tracing::warn!(bot = %bot.id, shard = %shard.id(), %error, "could not persist gateway resume session");
                }

                match event {
                    Event::Ready(ready) => {
                        let _ = bot.bot_user_id.set(ready.user.id);
                        tracing::info!(bot = %bot.id, shard = %shard.id(), "shard ready");
                        runtime.set_status(bot.id, "online", None).await;
                    }
                    Event::Resumed => {
                        tracing::info!(bot = %bot.id, shard = %shard.id(), "shard session resumed");
                        runtime.set_status(bot.id, "online", None).await;
                    }
                    Event::GatewayClose(frame) => last_close = frame.map(|frame| frame.code),
                    event => {
                        let program = program.borrow().clone();
                        tokio::spawn(dispatch::handle(bot.clone(), program, event));
                    }
                }
            }
            Some(Err(error)) => tracing::warn!(bot = %bot.id, %error, "gateway error"),
        }
    }
}

fn close_reason(code: Option<u16>) -> String {
    match code {
        Some(4004) => "Discord rejected the bot token: it was probably reset. Replace it in Settings or add the bot again.".to_owned(),
        Some(4014) => "A privileged intent is disabled. In the Discord developer portal, open Bot and enable \
                       \"Server Members Intent\" (member join/leave/update) and \"Message Content Intent\" (message triggers)."
            .to_owned(),
        Some(code) => format!("Discord closed the connection (code {code})."),
        None => "Discord closed the connection.".to_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
