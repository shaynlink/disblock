//! Turns gateway events into program executions and performs their effects.

use std::borrow::Cow;
use std::collections::BTreeMap;
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use crate::quota::Refusal;
use disblock_program::{
    AtTimeSpec, Bilingual, ChannelTarget, CompiledProgram, Context, Effect, EmojiTarget, Event,
    EventEmoji, EventKind, Execution, ExpressionEventKind, French, InviteTarget, MessagePayload,
    PausedRun, Random, RoleTarget, RunError, SavedVariables, ScheduledEventKind,
    ScheduledEventTarget, StageEventKind, StickerTarget, TaskTarget, Value, VariableWrite,
};
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use twilight_http::api_error::ApiError as DiscordApiError;
use twilight_http::error::ErrorType;
use twilight_http::request::AuditLogReason;
use twilight_model::application::interaction::application_command::CommandOptionValue;
use twilight_model::application::interaction::{
    Interaction, InteractionDataResolved, InteractionType,
};
use twilight_model::channel::message::{Embed, EmojiReactionType, MessageFlags};
use twilight_model::channel::stage_instance::PrivacyLevel as StagePrivacyLevel;
use twilight_model::channel::thread::AutoArchiveDuration;
use twilight_model::channel::{Channel, ChannelType};
use twilight_model::gateway::event::Event as GatewayEvent;
use twilight_model::id::marker::{
    ChannelMarker, EmojiMarker, GuildMarker, MessageMarker, RoleMarker, ScheduledEventMarker,
    StickerMarker, UserMarker, WebhookMarker,
};
use twilight_model::id::{AnonymizableId, Id};
use twilight_model::user::User;
use twilight_util::builder::interaction_response::ChannelMessageBuilder;

use disblock_core::guards::RateDecision;

use self::notices::Notice;
use super::interaction_ack::{self, AckReceiver, DeferKind, InteractionAck};
use super::log::Record;
use super::schedules::Timer;
use super::trace::{Trace, Tracer};
use super::voice::VoiceChange;
use super::{BotContext, metrics, tasks, variables};

use self::actions::{
    RoleUpdate, WebhookExecution, finish_message, perform_clear_reactions,
    perform_create_automod_rule, perform_create_channel, perform_create_invite,
    perform_create_role, perform_create_scheduled_event, perform_create_webhook,
    perform_delete_webhook, perform_dm, perform_edit_message, perform_execute_webhook,
    perform_moderate_voice, perform_react, perform_remove_user_reaction,
    perform_set_channel_permission, perform_set_member_role, perform_set_role_position,
    perform_timeout, perform_update_automod_rule, perform_update_channel, perform_update_role,
    perform_update_scheduled_event, perform_update_thread, perform_update_webhook,
    send_channel_message, send_temporary_channel_message, transfer_message,
};
pub use self::autocomplete::autocomplete_response;
use self::clicks::{Pages, Question};
use self::discord_read::perform_discord_read;
use self::events::{
    on_audit_log_entry_create, on_automod_execution, on_ban, on_channel_event,
    on_guild_expressions_update, on_invite_create, on_invite_delete, on_member_add,
    on_member_remove, on_member_update, on_message, on_message_delete, on_message_update,
    on_poll_vote, on_reaction, on_role_event, on_scheduled_event, on_scheduled_event_subscription,
    on_stage_instance_event, on_thread_create, on_voice_state_update, on_webhooks_update,
};
use self::http_request::{
    OutgoingHttpRequest, perform_http_request_with_policy, replace_created_placeholders,
    truncate_str_chars,
};
use self::interactions::on_interaction;
use self::payloads::{MessageFiles, build_embeds};
use self::reply::Reply;
use self::secrets::SecretResolver;

mod actions;
mod autocomplete;
mod clicks;
mod discord_read;
mod events;
mod http_request;
mod interactions;
mod notices;
mod payloads;
mod reply;
mod secrets;
pub(crate) mod temporary_voice;

/// The most characters a step's detail keeps: as long as a log line may be.
const MAX_STEP_DETAIL_LEN: usize = 1_000;

/// Randomness for the `random` block.
struct ThreadRandom;

impl Random for ThreadRandom {
    fn between(&mut self, min: i64, max: i64) -> i64 {
        rand::random_range(min..=max)
    }
}

/// Check the bot's per-minute limit before a run; returns the minute the run
/// counts in.
fn admit_run(bot: &BotContext) -> Result<i64, Bilingual> {
    let minute = OffsetDateTime::now_utc().unix_timestamp().div_euclid(60);
    match bot.admit_run(minute) {
        RateDecision::Allowed => Ok(minute),
        RateDecision::Refused => Err(Bilingual::new(
            "per-minute execution limit reached",
            "limite d'exécutions par minute atteinte",
        )),
        RateDecision::Suspend => Err(Bilingual::new(
            "per-minute execution limit reached for too long: Disblock suspended this bot",
            "limite d'exécutions par minute dépassée trop longtemps : Disblock a suspendu ce bot",
        )),
    }
}

/// Load the variables the event's member and server saved, when the program
/// uses any, then plan every handler the event matches, and count the runs
/// against the bot's per-minute limit in `minute`.
async fn plan(
    bot: &BotContext,
    program: &CompiledProgram,
    event: &Event<'_>,
    minute: i64,
) -> Result<Vec<Execution>, Bilingual> {
    let members = program.members_to_load(&event.context, event.payload());
    plan_with(
        bot,
        program,
        &event.context,
        &members,
        minute,
        |saved, random| program.handle(event, saved, random),
    )
    .await
}

/// [`plan`], for the executions that `planner` returns, which may use the warnings of
/// `members`.
async fn plan_with(
    bot: &BotContext,
    program: &CompiledProgram,
    context: &Context<'_>,
    members: &[u64],
    minute: i64,
    planner: impl FnOnce(&SavedVariables, &mut ThreadRandom) -> Vec<Execution>,
) -> Result<Vec<Execution>, Bilingual> {
    let planned = plan_executions(bot, program, context, members, planner).await?;
    bot.record_runs(minute, planned.len());
    Ok(planned)
}

async fn plan_executions(
    bot: &BotContext,
    program: &CompiledProgram,
    context: &Context<'_>,
    members: &[u64],
    planner: impl FnOnce(&SavedVariables, &mut ThreadRandom) -> Vec<Execution>,
) -> Result<Vec<Execution>, Bilingual> {
    if program.uses_saved_variables() || program.uses_warnings() {
        variables::plan_and_save(
            &bot.db,
            bot.id,
            bot.environment_id,
            variables::VariableContext {
                guild_id: context.guild_id,
                user_id: context.user_id,
                channel_id: context.channel_id,
                message_id: context.message_id,
            },
            members,
            |saved| planner(saved, &mut ThreadRandom),
        )
        .await
        .map_err(|error| {
            tracing::error!(bot = %bot.id, %error, "failed to load variables");
            Bilingual::new(
                "could not load saved variables",
                "impossible de charger les variables enregistrées",
            )
        })?
        .map_err(|refusal| refusal.bilingual())
    } else {
        let executions = planner(&SavedVariables::default(), &mut ThreadRandom);
        let count = i32::try_from(executions.len())
            .map_err(|_| Bilingual::new("too many executions", "trop d'exécutions"))?;
        super::quota::reserve_many(&bot.db, bot.id, count)
            .await
            .map_err(|error| {
                tracing::error!(bot = %bot.id, %error, "failed to reserve execution quota");
                Bilingual::new(
                    "could not reserve the execution quota",
                    "impossible de réserver le quota d'exécutions",
                )
            })?
            .map(|()| executions)
            .map_err(|refusal| refusal.bilingual())
    }
}

/// Record a run that could not even start.
fn record_failure(bot: &BotContext, guild_id: Option<u64>, trigger: &str, error: Bilingual) {
    bot.log.record(Record {
        bot_id: bot.id,
        environment_id: bot.environment_id,
        guild_id,
        trigger: trigger.to_owned(),
        error: Some(error),
        duration: Duration::ZERO,
        steps: Vec::new(),
    });
}

fn role_ids(roles: &[Id<RoleMarker>]) -> Vec<u64> {
    roles.iter().map(|role| role.get()).collect()
}

fn message_embed_values(embeds: &[Embed]) -> Vec<BTreeMap<String, Value>> {
    embeds
        .iter()
        .map(|embed| {
            let mut value = BTreeMap::from([
                ("type".to_owned(), Value::Text(embed.kind.clone())),
                (
                    "fields".to_owned(),
                    Value::List(
                        embed
                            .fields
                            .iter()
                            .map(|field| {
                                Value::Object(BTreeMap::from([
                                    ("name".to_owned(), Value::Text(field.name.clone())),
                                    ("value".to_owned(), Value::Text(field.value.clone())),
                                    ("inline".to_owned(), Value::Bool(field.inline)),
                                ]))
                            })
                            .collect(),
                    ),
                ),
            ]);
            if let Some(title) = &embed.title {
                value.insert("title".to_owned(), Value::Text(title.clone()));
            }
            if let Some(description) = &embed.description {
                value.insert("description".to_owned(), Value::Text(description.clone()));
            }
            if let Some(url) = &embed.url {
                value.insert("url".to_owned(), Value::Text(url.clone()));
            }
            if let Some(color) = embed.color {
                value.insert("color".to_owned(), Value::Number(i64::from(color)));
            }
            if let Some(timestamp) = &embed.timestamp {
                value.insert("timestamp".to_owned(), Value::Number(timestamp.as_secs()));
            }
            if let Some(author) = &embed.author {
                let mut author_value =
                    BTreeMap::from([("name".to_owned(), Value::Text(author.name.clone()))]);
                if let Some(url) = &author.url {
                    author_value.insert("url".to_owned(), Value::Text(url.clone()));
                }
                if let Some(icon_url) = &author.icon_url {
                    author_value.insert("icon_url".to_owned(), Value::Text(icon_url.clone()));
                }
                value.insert("author".to_owned(), Value::Object(author_value));
            }
            if let Some(footer) = &embed.footer {
                let mut footer_value =
                    BTreeMap::from([("text".to_owned(), Value::Text(footer.text.clone()))]);
                if let Some(icon_url) = &footer.icon_url {
                    footer_value.insert("icon_url".to_owned(), Value::Text(icon_url.clone()));
                }
                value.insert("footer".to_owned(), Value::Object(footer_value));
            }
            if let Some(image) = &embed.image {
                value.insert("image_url".to_owned(), Value::Text(image.url.clone()));
            }
            if let Some(thumbnail) = &embed.thumbnail {
                value.insert(
                    "thumbnail_url".to_owned(),
                    Value::Text(thumbnail.url.clone()),
                );
            }
            value
        })
        .collect()
}

fn apply_interaction_channel_context<'a>(context: &mut Context<'a>, channel: Option<&'a Channel>) {
    let Some(channel) = channel else {
        return;
    };
    context.channel_name = channel.name.as_deref();
    context.channel_kind = Some(channel.kind.name());
    context.channel_topic = channel.topic.as_deref();
    context.channel_parent_id = channel.parent_id.map(Id::get);
    context.channel_nsfw = channel.nsfw;
}

/// The member behind an interaction, beyond their roles.
fn apply_interaction_member_context(context: &mut Context<'_>, interaction: &Interaction) {
    let Some(member) = &interaction.member else {
        return;
    };
    context.permissions = member
        .permissions
        .map_or(0, |permissions| permissions.bits());
    context.member_timeout_until = member
        .communication_disabled_until
        .as_ref()
        .map(|timestamp| timestamp.as_secs());
    context.member_joined_at = member
        .joined_at
        .as_ref()
        .map(|timestamp| timestamp.as_secs());
}

fn apply_interaction_install_context(context: &mut Context<'_>, interaction: &Interaction) {
    context.interaction_context = interaction.context.map(|value| match value {
        twilight_model::application::interaction::InteractionContextType::Guild => "guild",
        twilight_model::application::interaction::InteractionContextType::BotDm => "bot_dm",
        twilight_model::application::interaction::InteractionContextType::PrivateChannel => {
            "private_channel"
        }
        twilight_model::application::interaction::InteractionContextType::Unknown(_) | _ => {
            "unknown"
        }
    });
    context.authorizing_guild_id = match interaction.authorizing_integration_owners.guild {
        Some(AnonymizableId::Id(id)) => Some(id.get()),
        Some(AnonymizableId::Anonymized) | None => None,
    };
    context.authorizing_user_id = interaction.authorizing_integration_owners.user.map(Id::get);
    context.bot_in_guild = Some(context.authorizing_guild_id.is_some());
    context.interaction_install = match (
        context.authorizing_guild_id.is_some(),
        context.authorizing_user_id.is_some(),
    ) {
        (true, false) => Some("guild_install"),
        (false, true) => Some("user_install"),
        (true, true) => Some("guild_and_user_install"),
        (false, false) => None,
    };
}

fn apply_message_author_context<'a>(context: &mut Context<'a>, author: &'a User) {
    context.message_author_id = Some(author.id.get());
    context.message_author_name = Some(display_name(author));
    context.message_author_tag = Some(Cow::Owned(user_tag(author)));
    context.message_author_avatar = Some(Cow::Owned(user_avatar_url(author)));
}

/// Run what a gateway event triggers. `voice_change` is the change of channel that a voice
/// event is, if any.
pub async fn handle(
    bot: Arc<BotContext>,
    program: Arc<CompiledProgram>,
    event: GatewayEvent,
    voice_change: Option<VoiceChange>,
) {
    if (bot.over_server_limit.load(Ordering::Relaxed) || bot.held.load(Ordering::Relaxed))
        && !matches!(event, GatewayEvent::InteractionCreate(_))
    {
        return;
    }
    match event {
        GatewayEvent::InteractionCreate(interaction) => {
            // Boxed: this future is large and would bloat every event task.
            Box::pin(on_interaction(&bot, &program, interaction.0, None)).await;
        }
        GatewayEvent::MemberAdd(member) => {
            on_member_add(&bot, &program, member.guild_id, &member.member).await;
        }
        GatewayEvent::MemberRemove(member) => {
            on_member_remove(&bot, &program, member.guild_id, &member.user).await;
        }
        GatewayEvent::MemberUpdate(member) => {
            on_member_update(&bot, &program, &member).await;
        }
        GatewayEvent::BanAdd(ban) => {
            on_ban(&bot, &program, ban.guild_id, &ban.user, true).await;
        }
        GatewayEvent::BanRemove(ban) => {
            on_ban(&bot, &program, ban.guild_id, &ban.user, false).await;
        }
        GatewayEvent::MessageCreate(message) => on_message(&bot, &program, &message).await,
        GatewayEvent::MessageUpdate(message) => on_message_update(&bot, &program, &message.0).await,
        GatewayEvent::MessageDelete(deleted) => {
            on_message_delete(
                &bot,
                &program,
                deleted.guild_id,
                deleted.channel_id,
                deleted.id,
            )
            .await;
        }
        GatewayEvent::ReactionAdd(reaction) => {
            on_reaction(&bot, &program, &reaction.0, true).await;
        }
        GatewayEvent::ReactionRemove(reaction) => {
            on_reaction(&bot, &program, &reaction.0, false).await;
        }
        GatewayEvent::ThreadCreate(thread) => {
            on_thread_create(&bot, &program, &thread.0).await;
        }
        GatewayEvent::ChannelCreate(channel) => {
            on_channel_event(
                &bot,
                &program,
                &channel.0,
                EventKind::ChannelCreate,
                "channel created",
            )
            .await;
        }
        GatewayEvent::ChannelUpdate(channel) => {
            on_channel_event(
                &bot,
                &program,
                &channel.0,
                EventKind::ChannelUpdate,
                "channel updated",
            )
            .await;
        }
        GatewayEvent::ChannelDelete(channel) => {
            on_channel_event(
                &bot,
                &program,
                &channel.0,
                EventKind::ChannelDelete,
                "channel deleted",
            )
            .await;
        }
        GatewayEvent::RoleCreate(event) => {
            on_role_event(
                &bot,
                &program,
                event.guild_id,
                event.role.id,
                Some(event.role.name.as_str()),
                EventKind::RoleCreate,
                "role created",
            )
            .await;
        }
        GatewayEvent::RoleUpdate(event) => {
            on_role_event(
                &bot,
                &program,
                event.guild_id,
                event.role.id,
                Some(event.role.name.as_str()),
                EventKind::RoleUpdate,
                "role updated",
            )
            .await;
        }
        GatewayEvent::RoleDelete(event) => {
            on_role_event(
                &bot,
                &program,
                event.guild_id,
                event.role_id,
                None,
                EventKind::RoleDelete,
                "role deleted",
            )
            .await;
        }
        GatewayEvent::InviteCreate(invite) => {
            on_invite_create(&bot, &program, &invite).await;
        }
        GatewayEvent::InviteDelete(invite) => {
            on_invite_delete(&bot, &program, &invite).await;
        }
        GatewayEvent::GuildScheduledEventCreate(event) => {
            on_scheduled_event(&bot, &program, &event.0, ScheduledEventKind::Create).await;
        }
        GatewayEvent::GuildScheduledEventUpdate(event) => {
            on_scheduled_event(&bot, &program, &event.0, ScheduledEventKind::Update).await;
        }
        GatewayEvent::GuildScheduledEventDelete(event) => {
            on_scheduled_event(&bot, &program, &event.0, ScheduledEventKind::Delete).await;
        }
        GatewayEvent::GuildScheduledEventUserAdd(event) => {
            on_scheduled_event_subscription(
                &bot,
                &program,
                event.guild_id,
                event.guild_scheduled_event_id,
                event.user_id,
                ScheduledEventKind::UserAdd,
            )
            .await;
        }
        GatewayEvent::GuildScheduledEventUserRemove(event) => {
            on_scheduled_event_subscription(
                &bot,
                &program,
                event.guild_id,
                event.guild_scheduled_event_id,
                event.user_id,
                ScheduledEventKind::UserRemove,
            )
            .await;
        }
        GatewayEvent::AutoModerationActionExecution(exec) => {
            on_automod_execution(&bot, &program, &exec).await;
        }
        GatewayEvent::MessagePollVoteAdd(vote) => {
            on_poll_vote(
                &bot,
                &program,
                vote.guild_id,
                vote.channel_id,
                vote.message_id,
                vote.user_id,
                vote.answer_id,
                true,
            )
            .await;
        }
        GatewayEvent::MessagePollVoteRemove(vote) => {
            on_poll_vote(
                &bot,
                &program,
                vote.guild_id,
                vote.channel_id,
                vote.message_id,
                vote.user_id,
                vote.answer_id,
                false,
            )
            .await;
        }
        GatewayEvent::VoiceStateUpdate(voice) => {
            on_voice_state_update(&bot, &program, &voice.0, voice_change).await;
        }
        GatewayEvent::GuildAuditLogEntryCreate(entry) => {
            on_audit_log_entry_create(&bot, &program, &entry.0).await;
        }
        GatewayEvent::StageInstanceCreate(stage) => {
            on_stage_instance_event(&bot, &program, &stage.0, StageEventKind::Create).await;
        }
        GatewayEvent::StageInstanceUpdate(stage) => {
            on_stage_instance_event(&bot, &program, &stage.0, StageEventKind::Update).await;
        }
        GatewayEvent::StageInstanceDelete(stage) => {
            on_stage_instance_event(&bot, &program, &stage.0, StageEventKind::Delete).await;
        }
        GatewayEvent::WebhooksUpdate(update) => {
            on_webhooks_update(&bot, &program, update.guild_id, update.channel_id).await;
        }
        GatewayEvent::GuildEmojisUpdate(update) => {
            on_guild_expressions_update(
                &bot,
                &program,
                update.guild_id,
                ExpressionEventKind::Emojis,
                update.emojis.len(),
            )
            .await;
        }
        GatewayEvent::GuildStickersUpdate(update) => {
            on_guild_expressions_update(
                &bot,
                &program,
                update.guild_id,
                ExpressionEventKind::Stickers,
                update.stickers.len(),
            )
            .await;
        }
        _ => {}
    }
}

/// Open the channel that carries a webhook interaction's first response back
/// to the HTTP route.
#[must_use]
pub fn http_ack(interaction: &Interaction) -> (InteractionAck, AckReceiver) {
    let is_component = interaction.kind == InteractionType::MessageComponent;
    let fallback = if is_component {
        DeferKind::Update
    } else {
        DeferKind::Message { ephemeral: true }
    };
    let unanswered = if is_component {
        DeferKind::Update.response()
    } else {
        ChannelMessageBuilder::new()
            .content(Notice::Failure.text(interaction.locale.as_deref()))
            .flags(MessageFlags::EPHEMERAL)
            .build()
    };
    interaction_ack::channel(fallback, unanswered)
}

/// Run a webhook interaction; its first response goes back through `ack`.
pub async fn handle_http_interaction(
    bot: Arc<BotContext>,
    program: Arc<CompiledProgram>,
    interaction: Interaction,
    ack: InteractionAck,
) {
    Box::pin(on_interaction(&bot, &program, interaction, Some(ack))).await;
}

/// Run a repeating trigger that is due.
pub(crate) async fn on_timer(bot: &BotContext, program: &CompiledProgram, timer: &Timer) {
    let event = Event {
        kind: match timer {
            Timer::Interval(spec) => EventKind::Schedule {
                interval: spec.interval,
                unit: spec.unit,
            },
            Timer::Calendar(spec) => EventKind::Calendar(spec),
        },
        context: Context::default(),
    };
    let target = Target {
        guild_id: None,
        user_id: None,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "scheduled task",
    )
    .await;
}

pub async fn on_at_time(bot: &BotContext, program: &CompiledProgram, spec: AtTimeSpec) {
    let event = Event {
        kind: EventKind::AtTime {
            timestamp: spec.timestamp,
        },
        context: Context::default(),
    };
    let target = Target {
        guild_id: None,
        user_id: None,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "scheduled task",
    )
    .await;
}

pub(crate) async fn on_rss_item(
    bot: &BotContext,
    program: &CompiledProgram,
    url: &str,
    payload: &Value,
) {
    let event = Event {
        kind: EventKind::RssItem { url, payload },
        context: Context::default(),
    };
    run_many(
        bot,
        program,
        &event,
        Target {
            guild_id: None,
            user_id: None,
        },
        || Reply::Unavailable,
        "RSS item",
    )
    .await;
}

/// Execute a persistent dynamic task as a named custom event.
pub async fn on_dynamic_task(
    bot: &BotContext,
    program: &CompiledProgram,
    name: String,
    payload: Value,
) {
    let event = Event {
        kind: EventKind::CustomEvent {
            name: &name,
            payload: &payload,
        },
        context: Context::default(),
    };
    let target = Target {
        guild_id: None,
        user_id: None,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "dynamic task",
    )
    .await;
}

/// Incoming HTTP webhook request received at `{WEBHOOK_URL}/webhooks/{bot_id}/{name}`.
#[derive(Debug, Clone)]
pub struct IncomingWebhookRequest {
    pub name: String,
    pub method: String,
    pub body: String,
    pub json: Option<Value>,
    pub headers: Vec<(String, String)>,
    pub query: Vec<(String, String)>,
}

impl IncomingWebhookRequest {
    fn context(&self) -> Context<'_> {
        Context {
            webhook_name: Some(&self.name),
            webhook_method: Some(&self.method),
            webhook_body: Some(&self.body),
            webhook_json: self.json.as_ref(),
            webhook_headers: &self.headers,
            webhook_query: &self.query,
            ..Context::default()
        }
    }
}

/// Custom HTTP response produced by a `webhook_response` block.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WebhookHttpResponse {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Option<String>,
}

/// Result returned to the incoming webhook HTTP endpoint.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WebhookExecutionOutcome {
    Response(WebhookHttpResponse),
    CompletedDefault,
    AcceptedAsync,
    /// Disblock holds the bot (waiting list or suspension): nothing runs.
    Held,
    /// The bot is over its per-minute run limit.
    RateLimited(Bilingual),
    QuotaExceeded(Bilingual),
    Failed(Bilingual),
}

const WEBHOOK_RESPONSE_WAIT: Duration = Duration::from_secs(10);

/// Execute a verified incoming webhook handler and wait for an explicit HTTP
/// response (up to [`WEBHOOK_RESPONSE_WAIT`]) before returning to the caller.
pub async fn handle_incoming_webhook(
    bot: Arc<BotContext>,
    program: Arc<CompiledProgram>,
    request: IncomingWebhookRequest,
) -> WebhookExecutionOutcome {
    let event = Event {
        kind: EventKind::Webhook {
            name: &request.name,
        },
        context: request.context(),
    };
    let label = format!("webhook \"{}\"", request.name);
    if bot.held.load(Ordering::Relaxed) {
        return WebhookExecutionOutcome::Held;
    }
    let minute = match admit_run(&bot) {
        Ok(minute) => minute,
        Err(error) => {
            record_failure(&bot, event.context.guild_id, &label, error.clone());
            return WebhookExecutionOutcome::RateLimited(error);
        }
    };
    let executions = match plan(&bot, &program, &event, minute).await {
        Ok(executions) => executions,
        Err(error) => {
            record_failure(&bot, event.context.guild_id, &label, error.clone());
            if [Refusal::Quota, Refusal::CreditCap]
                .iter()
                .any(|refusal| refusal.bilingual() == error)
            {
                return WebhookExecutionOutcome::QuotaExceeded(error);
            }
            return WebhookExecutionOutcome::Failed(error);
        }
    };
    let Some(execution) = executions.into_iter().next() else {
        return WebhookExecutionOutcome::CompletedDefault;
    };

    let (tx, rx) = tokio::sync::oneshot::channel();
    let bot_id = bot.id;
    let trigger_name = execution.trigger.clone();
    tokio::spawn(async move {
        let outcome = run_with_webhook(
            &bot,
            &program,
            execution,
            &request.context(),
            Target {
                guild_id: None,
                user_id: None,
            },
            Reply::Unavailable,
            RunStart {
                webhook: Some(tx),
                ..RunStart::default()
            },
        )
        .await;
        if let Some(error) = outcome {
            tracing::debug!(bot = %bot_id, trigger = %trigger_name, %error, "incoming webhook execution finished with error");
        }
    });

    match tokio::time::timeout(WEBHOOK_RESPONSE_WAIT, rx).await {
        Ok(Ok(Ok(response))) => WebhookExecutionOutcome::Response(response),
        Ok(Ok(Err(None))) => WebhookExecutionOutcome::CompletedDefault,
        Ok(Ok(Err(Some(error)))) => WebhookExecutionOutcome::Failed(error),
        Ok(Err(_)) => WebhookExecutionOutcome::CompletedDefault,
        Err(_) => WebhookExecutionOutcome::AcceptedAsync,
    }
}

async fn run_many(
    bot: &BotContext,
    program: &CompiledProgram,
    event: &Event<'_>,
    target: Target,
    make_reply: impl Fn() -> Reply<'static>,
    failure_label: &str,
) {
    let minute = match admit_run(bot) {
        Ok(minute) => minute,
        Err(error) => {
            record_failure(bot, event.context.guild_id, failure_label, error);
            return;
        }
    };
    match plan(bot, program, event, minute).await {
        Ok(executions) => {
            for execution in executions {
                run(
                    bot,
                    program,
                    execution,
                    &event.context,
                    target,
                    make_reply(),
                    RunStart::default(),
                )
                .await;
            }
        }
        Err(error) => record_failure(bot, event.context.guild_id, failure_label, error),
    }
}

fn reaction_emoji(
    emoji: &EmojiReactionType,
) -> (EventEmoji<'_>, String, Option<&str>, Option<u64>) {
    match emoji {
        EmojiReactionType::Unicode { name } => {
            (EventEmoji::Unicode(name), name.clone(), Some(name), None)
        }
        EmojiReactionType::Custom { animated, id, name } => {
            let text = match name.as_deref() {
                Some(name) if *animated => format!("<a:{name}:{id}>"),
                Some(name) => format!("<:{name}:{id}>"),
                None => id.to_string(),
            };
            (
                EventEmoji::Custom { id: id.get() },
                text,
                name.as_deref(),
                Some(id.get()),
            )
        }
    }
}

fn display_name(user: &User) -> &str {
    user.global_name.as_deref().unwrap_or(&user.name)
}

fn user_tag(user: &User) -> String {
    if user.discriminator == 0 {
        user.name.clone()
    } else {
        format!("{}#{:04}", user.name, user.discriminator)
    }
}

fn user_avatar_url(user: &User) -> String {
    match user.avatar {
        Some(avatar) => {
            let extension = if avatar.is_animated() { "gif" } else { "png" };
            format!(
                "https://cdn.discordapp.com/avatars/{}/{}.{}?size=1024",
                user.id, avatar, extension
            )
        }
        None => format!(
            "https://cdn.discordapp.com/embed/avatars/{}.png",
            (user.id.get() >> 22) % 6
        ),
    }
}

fn context_for<'a>(
    user: &'a User,
    roles: &'a [u64],
    guild_id: Option<Id<GuildMarker>>,
    channel_id: Option<Id<ChannelMarker>>,
    message_id: Option<Id<MessageMarker>>,
    options: &'a [(String, String)],
    selected: Option<&'a str>,
) -> Context<'a> {
    Context {
        user_id: Some(user.id.get()),
        user_name: Some(display_name(user)),
        user_tag: Some(Cow::Owned(user_tag(user))),
        user_avatar: Some(Cow::Owned(user_avatar_url(user))),
        user_is_bot: Some(user.bot),
        roles,
        guild_id: guild_id.map(Id::get),
        channel_id: channel_id.map(Id::get),
        message_id: message_id.map(Id::get),
        options,
        selected,
        ..Context::default()
    }
}

fn render_option(
    value: &CommandOptionValue,
    resolved: Option<&InteractionDataResolved>,
) -> Option<String> {
    Some(match value {
        CommandOptionValue::Attachment(id) => resolved
            .and_then(|data| data.attachments.get(id))
            .map_or_else(|| id.get().to_string(), |attachment| attachment.url.clone()),
        CommandOptionValue::String(value) => value.clone(),
        CommandOptionValue::Integer(value) => value.to_string(),
        CommandOptionValue::Number(value) => value.to_string(),
        CommandOptionValue::Boolean(value) => if *value { "yes" } else { "no" }.to_owned(),
        CommandOptionValue::User(id) => format!("<@{id}>"),
        CommandOptionValue::Channel(id) => format!("<#{id}>"),
        CommandOptionValue::Role(id) => format!("<@&{id}>"),
        CommandOptionValue::Mentionable(id) => id.get().to_string(),
        _ => return None,
    })
}

/// The member an execution acts on.
#[derive(Clone, Copy)]
struct Target {
    guild_id: Option<Id<GuildMarker>>,
    user_id: Option<Id<UserMarker>>,
}

const MAX_HTTP_RESPONSE_HEADERS: usize = 50;
const MAX_HTTP_RESPONSE_HEADER_LEN: usize = 1_000;
const MAX_HTTP_REQUEST_URL_LEN: usize = 8_192;
const MAX_BUTTON_LABEL_LEN: usize = 80;
const MAX_EMBED_TITLE_LEN: usize = 256;
// Keep this in sync with the program planner's `MAX_HTTP_BODY_LEN`: templates are bounded when
// planned, but `{secret:name}` expands only immediately before the request is sent.
const MAX_HTTP_REQUEST_BODY_LEN: usize = 4_000;

type WebhookAnswer = tokio::sync::oneshot::Sender<Result<WebhookHttpResponse, Option<Bilingual>>>;

/// What a run has before its first effect.
#[derive(Default)]
struct RunStart {
    /// What the first part of the run created and read, when it goes on from a click.
    created: RunCreatedState,
    /// Where the answer to an incoming webhook goes.
    webhook: Option<WebhookAnswer>,
}

async fn run(
    bot: &BotContext,
    program: &CompiledProgram,
    execution: Execution,
    context: &Context<'_>,
    target: Target,
    reply: Reply<'_>,
    start: RunStart,
) {
    let _ = run_with_webhook(bot, program, execution, context, target, reply, start).await;
}

/// Run an execution, then the program's handler for failed runs when it
/// failed, and answer the interaction that still waits. `context` is the one
/// of the event that started the execution. Returns why the execution failed.
async fn run_with_webhook(
    bot: &BotContext,
    program: &CompiledProgram,
    execution: Execution,
    context: &Context<'_>,
    target: Target,
    mut reply: Reply<'_>,
    start: RunStart,
) -> Option<Bilingual> {
    let trigger = execution.trigger.clone();
    let error = execute(bot, execution, target, &mut reply, start).await;
    let notice = match &error {
        Some(error)
            if !run_on_error(bot, program, context, target, &mut reply, &trigger, error).await =>
        {
            Some(Notice::Failure)
        }
        _ => None,
    };
    reply.finish(bot, notice).await;
    error
}

/// Run the program's handler for failed runs, if it has one: it counts as an
/// execution, and its own failure is only recorded. Returns whether it
/// answered the interaction of the failed run.
async fn run_on_error(
    bot: &BotContext,
    program: &CompiledProgram,
    context: &Context<'_>,
    target: Target,
    reply: &mut Reply<'_>,
    trigger: &str,
    error: &Bilingual,
) -> bool {
    if !program.handles_errors() {
        return false;
    }
    let event = Event {
        kind: EventKind::OnError,
        context: Context {
            error_message: Some(&error.en),
            error_trigger: Some(trigger),
            ..context.clone()
        },
    };
    let planned = match admit_run(bot) {
        Ok(minute) => plan(bot, program, &event, minute).await,
        Err(error) => Err(error),
    };
    match planned {
        Ok(executions) => {
            reply.follow_failed_run();
            for execution in executions {
                execute(bot, execution, target, reply, RunStart::default()).await;
            }
            reply.answered()
        }
        Err(error) => {
            record_failure(bot, event.context.guild_id, "failed run", error);
            false
        }
    }
}

/// Save an execution's writes, perform its effects and record it. Returns why
/// it failed.
async fn execute(
    bot: &BotContext,
    execution: Execution,
    target: Target,
    reply: &mut Reply<'_>,
    RunStart {
        mut created,
        webhook: mut webhook_tx,
    }: RunStart,
) -> Option<Bilingual> {
    let started = Instant::now();
    let trace = Trace::new(started);
    let mut error = save_writes(bot, &execution, target).await.err();
    let secrets = if error.is_none() {
        match SecretResolver::for_effects(bot, &execution.effects).await {
            Ok(secrets) => secrets,
            Err(message) => {
                error = Some(message);
                SecretResolver::default()
            }
        }
    } else {
        SecretResolver::default()
    };

    if error.is_none() {
        reply.prepare(bot, &execution.effects).await;
        let (tx, mut rx_slot) = if let Some(sender) = webhook_tx.take() {
            let (inner_tx, inner_rx) = tokio::sync::oneshot::channel();
            (Some(inner_tx), Some((sender, inner_rx)))
        } else {
            (None, None)
        };
        created.webhook_tx = tx;
        for effect in &execution.effects {
            if let Err(message) = perform(
                bot,
                effect,
                target,
                reply,
                &mut created,
                &secrets,
                trace.root(),
            )
            .await
            {
                error = Some(secrets.redact(&message));
                break;
            }
            if let Some((outer_tx, mut inner_rx)) = rx_slot.take() {
                if let Ok(response) = inner_rx.try_recv() {
                    let _ = outer_tx.send(Ok(response));
                } else {
                    rx_slot = Some((outer_tx, inner_rx));
                }
            }
        }
        // The plan stopped early: its effects ran, then report why it stopped.
        if error.is_none() {
            error = execution
                .error
                .as_ref()
                .map(|reason| secrets.redact(&stopped(reason)));
        }
        if let Some((outer_tx, _)) = rx_slot {
            let _ = outer_tx.send(Err(error.clone()));
        }
    } else {
        if let Some(outer_tx) = webhook_tx.take() {
            let _ = outer_tx.send(Err(error.clone()));
        }
        if error.is_none() {
            error = execution
                .error
                .as_ref()
                .map(|reason| secrets.redact(&stopped(reason)));
        }
    }

    bot.log.record(Record {
        bot_id: bot.id,
        environment_id: bot.environment_id,
        guild_id: target.guild_id.map(Id::get),
        trigger: execution.trigger,
        error: error.clone(),
        duration: started.elapsed(),
        steps: trace.into_steps(),
    });
    error
}

/// Saved before the effects run, so a slow effect cannot hold stale values.
async fn save_writes(
    bot: &BotContext,
    execution: &Execution,
    target: Target,
) -> Result<(), Bilingual> {
    if execution.writes.is_empty() {
        return Ok(());
    }
    variables::save(
        &bot.db,
        bot.environment_id,
        target.guild_id.map(Id::get),
        target.user_id.map(Id::get),
        &execution.writes,
    )
    .await
    .map_err(|error| {
        tracing::error!(bot = %bot.id, %error, "failed to save variables");
        Bilingual::new(
            "could not save variables",
            "impossible d'enregistrer les variables",
        )
    })
}

#[derive(Clone, Default, Serialize, Deserialize)]
struct HttpResponseState {
    status: u16,
    ok: bool,
    body: String,
    json: Option<serde_json::Value>,
    headers: Vec<(String, String)>,
}

/// What a run made and read so far, for the placeholders of its next effects. A run
/// that waits for a click keeps it.
#[derive(Default, Serialize, Deserialize)]
struct RunCreatedState {
    channel: Option<Id<ChannelMarker>>,
    role: Option<Id<RoleMarker>>,
    emoji: Option<Id<EmojiMarker>>,
    sticker: Option<Id<StickerMarker>>,
    invite_code: Option<String>,
    scheduled_event: Option<Id<ScheduledEventMarker>>,
    /// The webhook's token lets anyone post with it: it is not kept.
    #[serde(serialize_with = "without_token")]
    webhook: Option<(Id<WebhookMarker>, Option<String>)>,
    task: Option<uuid::Uuid>,
    http_response: Option<HttpResponseState>,
    discord_read: Option<serde_json::Value>,
    #[serde(skip)]
    webhook_tx: Option<tokio::sync::oneshot::Sender<WebhookHttpResponse>>,
}

fn without_token<S: serde::Serializer>(
    webhook: &Option<(Id<WebhookMarker>, Option<String>)>,
    serializer: S,
) -> Result<S::Ok, S::Error> {
    webhook
        .as_ref()
        .map(|(id, _)| (id, None::<&str>))
        .serialize(serializer)
}

/// What an action's step shows besides its name: the line it writes for the owner, or whom it
/// calls. Only the host of an address, whose path and query may hold what members typed.
fn step_detail(
    effect: &Effect,
    created: &RunCreatedState,
    secrets: &SecretResolver,
) -> Option<String> {
    let line = |text: &str| {
        truncate_str_chars(
            &secrets.redact_text(&replace_created_placeholders(text, created)),
            MAX_STEP_DETAIL_LEN,
        )
    };
    let host = |url: &str| {
        reqwest::Url::parse(url)
            .ok()
            .and_then(|url| url.host_str().map(str::to_owned))
    };
    match effect {
        Effect::DebugLog { message } => Some(line(message)),
        Effect::TraceBranch { label } | Effect::MeasureDuration { label, .. } => Some(line(label)),
        Effect::IncrementMetric { name, by } => Some(format!("{name} +{by}")),
        Effect::HttpRequest { url, .. }
        | Effect::RssRead { url, .. }
        | Effect::RssSubscription { url, .. }
        | Effect::WebsubPublish { hub: url, .. } => host(url),
        _ => None,
    }
}

/// Perform an action, and write it in the run's trace.
async fn perform(
    bot: &BotContext,
    effect: &Effect,
    target: Target,
    reply: &mut Reply<'_>,
    created_state: &mut RunCreatedState,
    secrets: &SecretResolver,
    tracer: Tracer<'_>,
) -> Result<(), Bilingual> {
    let step = tracer.start(effect.name(), step_detail(effect, created_state, secrets));
    let result = perform_effect(
        bot,
        effect,
        target,
        reply,
        created_state,
        secrets,
        step.inside(),
    )
    .await;
    step.finish(result.is_ok());
    result
}

async fn perform_effect(
    bot: &BotContext,
    effect: &Effect,
    target: Target,
    reply: &mut Reply<'_>,
    created_state: &mut RunCreatedState,
    secrets: &SecretResolver,
    tracer: Tracer<'_>,
) -> Result<(), Bilingual> {
    let http = &bot.http;
    let guild_id = || {
        target.guild_id.ok_or_else(|| {
            Bilingual::new(
                "this action can only be used inside a server",
                "cette action ne s'utilise que dans un serveur",
            )
        })
    };
    let member_target = || {
        target.user_id.ok_or_else(|| {
            Bilingual::new(
                "roles can only be changed for a member",
                "les rôles ne se changent que pour un membre",
            )
        })
    };
    let created_channel = created_state.channel;
    let created_role = created_state.role;

    match effect {
        Effect::DeferInteraction { .. } => {
            if matches!(reply, Reply::Interaction(_)) {
                Ok(())
            } else {
                Err(Bilingual::new(
                    "deferring needs an interaction trigger",
                    "différer la réponse demande un déclencheur d'interaction",
                ))
            }
        }
        Effect::Reply { message, ephemeral } => {
            let message = finish_message(bot, message, created_state);
            reply.send(bot, &message, *ephemeral).await
        }
        Effect::Confirm {
            message,
            ephemeral,
            yes_label,
            no_label,
            style,
            run,
        } => {
            let message = finish_message(bot, message, created_state).into_owned();
            let label = |text: &str| {
                truncate_str_chars(
                    &replace_created_placeholders(text, created_state),
                    MAX_BUTTON_LABEL_LEN,
                )
            };
            let question = Question {
                yes_label: label(yes_label),
                no_label: label(no_label),
                style: *style,
                run: PausedRun::clone(run),
                // The run ends here: what it holds goes on with the other part.
                created: std::mem::take(created_state),
            };
            clicks::ask(bot, reply, target.user_id, message, *ephemeral, &question).await
        }
        Effect::Paginate {
            title,
            items,
            per_page,
            ephemeral,
        } => {
            let pages = Pages {
                title: truncate_str_chars(
                    &replace_created_placeholders(title, created_state),
                    MAX_EMBED_TITLE_LEN,
                ),
                items: items
                    .iter()
                    .map(|item| replace_created_placeholders(item, created_state))
                    .collect(),
                per_page: *per_page,
            };
            clicks::show_pages(bot, reply, target.user_id, *ephemeral, &pages).await
        }
        Effect::FollowupInteraction { message, ephemeral } => {
            let message = finish_message(bot, message, created_state);
            reply.followup(bot, &message, *ephemeral).await
        }
        Effect::ScheduleTask {
            timestamp,
            event_name,
            payload,
            result_scope,
            result_name,
        } => {
            let task_id = tasks::schedule(
                &bot.db,
                bot.environment_id,
                *timestamp,
                event_name,
                payload.clone(),
            )
            .await
            .map_err(|error| {
                Bilingual::new(
                    format!("could not schedule task: {error}"),
                    format!("impossible de programmer la tâche : {error}"),
                )
            })?;
            bot.task_wakeups.of(bot.environment_id).notify_one();
            let write = VariableWrite {
                scope: *result_scope,
                name: result_name.clone(),
                value: Some(Value::Text(task_id.to_string())),
                expires_at: None,
            };
            if let Err(error) = variables::save(
                &bot.db,
                bot.environment_id,
                target.guild_id.map(Id::get),
                target.user_id.map(Id::get),
                &[write],
            )
            .await
            {
                let _ = tasks::cancel(&bot.db, bot.environment_id, task_id).await;
                return Err(Bilingual::new(
                    format!("could not save task ID: {error}"),
                    format!("impossible d'enregistrer l'ID de la tâche : {error}"),
                ));
            }
            created_state.task = Some(task_id);
            Ok(())
        }
        Effect::CancelTask { task_id } => {
            let task_id = match task_id {
                TaskTarget::Id(id) => uuid::Uuid::parse_str(id).map_err(|_| {
                    Bilingual::new(
                        "task ID must be a UUID",
                        "l'ID de la tâche doit être un UUID",
                    )
                })?,
                TaskTarget::LastCreated => created_state.task.ok_or_else(|| {
                    Bilingual::new(
                        "no dynamic task was created earlier in this run",
                        "aucune tâche n'a été programmée plus tôt dans cette exécution",
                    )
                })?,
            };
            tasks::cancel(&bot.db, bot.environment_id, task_id)
                .await
                .map_err(|error| {
                    Bilingual::new(
                        format!("could not cancel task: {error}"),
                        format!("impossible d'annuler la tâche : {error}"),
                    )
                })
        }
        Effect::Wait { seconds } => {
            tokio::time::sleep(Duration::from_secs(u64::from(*seconds))).await;
            Ok(())
        }
        Effect::WaitUntil { timestamp } => {
            let now = OffsetDateTime::now_utc().unix_timestamp();
            if let Some(seconds) = timestamp.checked_sub(now).filter(|seconds| *seconds > 0) {
                tokio::time::sleep(Duration::from_secs(seconds as u64)).await;
            }
            Ok(())
        }
        Effect::Debounce {
            scope,
            scope_id,
            key,
            seconds,
            event_name,
            payload,
        } => tasks::debounce(
            &bot.db,
            tasks::DebounceRequest {
                environment_id: bot.environment_id,
                scope: *scope,
                scope_id,
                key,
                seconds: *seconds,
                event_name,
                payload: payload.clone(),
            },
        )
        .await
        .map_err(|error| {
            Bilingual::new(
                format!("could not debounce task: {error}"),
                format!("impossible d'appliquer l'anti-rebond : {error}"),
            )
        })
        .inspect(|()| bot.task_wakeups.of(bot.environment_id).notify_one()),
        Effect::DebugLog { message } => {
            tracing::debug!(bot = %bot.id, message, "flow debug log");
            Ok(())
        }
        Effect::TraceBranch { label } => {
            tracing::trace!(bot = %bot.id, label, "flow branch trace");
            Ok(())
        }
        Effect::MeasureDuration { label, effects } => {
            let started = Instant::now();
            let mut result = Ok(());
            for nested in effects {
                if let Err(error) = Box::pin(perform(
                    bot,
                    nested,
                    target,
                    reply,
                    created_state,
                    secrets,
                    tracer,
                ))
                .await
                {
                    result = Err(error);
                    break;
                }
            }
            let duration_ms = started.elapsed().as_millis().min(u128::from(u64::MAX)) as u64;
            tracing::info!(
                bot = %bot.id,
                label,
                duration_ms,
                outcome = if result.is_ok() { "success" } else { "error" },
                "flow duration measurement"
            );
            result
        }
        Effect::Parallel { effects } => {
            perform_parallel(bot, effects, target, secrets, tracer).await
        }
        Effect::Retry {
            attempts,
            backoff_seconds,
            effect,
        } => {
            let mut last_error = None;
            for attempt in 0..*attempts {
                match Box::pin(perform(
                    bot,
                    effect,
                    target,
                    reply,
                    created_state,
                    secrets,
                    tracer,
                ))
                .await
                {
                    Ok(()) => return Ok(()),
                    Err(error) => last_error = Some(error),
                }
                if attempt + 1 < *attempts {
                    let multiplier = 1_u64 << u32::from(attempt).min(6);
                    let delay = u64::from(*backoff_seconds)
                        .saturating_mul(multiplier)
                        .min(60);
                    tokio::time::sleep(Duration::from_secs(delay)).await;
                }
            }
            Err(last_error.unwrap_or_else(|| {
                Bilingual::new("retry did not run", "aucune tentative n'a été faite")
            }))
        }
        Effect::ActionTimeout { seconds, effect } => {
            match tokio::time::timeout(
                Duration::from_secs(u64::from(*seconds)),
                Box::pin(perform(
                    bot,
                    effect,
                    target,
                    reply,
                    created_state,
                    secrets,
                    tracer,
                )),
            )
            .await
            {
                Ok(result) => result,
                Err(_) => Err(Bilingual::new(
                    format!("action timed out after {seconds} seconds"),
                    format!("l'action a dépassé {seconds} secondes"),
                )),
            }
        }
        Effect::IncrementMetric { name, by } => {
            metrics::increment(&bot.db, bot.environment_id, name, *by)
                .await
                .map_err(|error| {
                    Bilingual::new(
                        format!("could not increment metric: {error}"),
                        format!("impossible d'augmenter le compteur : {error}"),
                    )
                })
        }
        Effect::NotifyOwner { message } => {
            let owner_id = sqlx::query_scalar!(
                "SELECT u.discord_id FROM users u JOIN bots b ON b.owner_id = u.id WHERE b.id = $1",
                bot.id,
            )
            .fetch_optional(&bot.db)
            .await
            .map_err(|error| {
                Bilingual::new(
                    format!("could not find bot owner: {error}"),
                    format!("impossible de trouver le propriétaire du bot : {error}"),
                )
            })?;
            match owner_id.and_then(|id| id.parse::<u64>().ok()) {
                Some(owner_id) => {
                    if let Err(error) = perform_dm(http, owner_id, message).await {
                        tracing::warn!(bot = %bot.id, %error, "could not notify bot owner");
                    }
                }
                None => tracing::warn!(bot = %bot.id, "bot owner has no valid Discord ID"),
            }
            Ok(())
        }
        Effect::SendMessage {
            channel_id,
            message,
            reply_to_message_id,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message = finish_message(bot, message, created_state);
            let files = MessageFiles::of(bot, &message).await?;
            send_channel_message(http, channel_id, &message, &files, *reply_to_message_id).await
        }
        Effect::SendTemporaryMessage {
            channel_id,
            message,
            delete_after_seconds,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message = finish_message(bot, message, created_state);
            let files = MessageFiles::of(bot, &message).await?;
            send_temporary_channel_message(
                &bot.http,
                channel_id,
                &message,
                &files,
                *delete_after_seconds,
            )
            .await
        }
        Effect::TransferMessage {
            kind,
            source_channel_id,
            message_id,
            destination_channel_id,
        } => {
            let source_channel_id = resolve_channel_target(*source_channel_id, created_channel)?;
            let destination_channel_id =
                resolve_channel_target(*destination_channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id)
                .ok_or_else(|| Bilingual::new("invalid message ID", "ID de message non valide"))?;
            transfer_message(
                http,
                target.guild_id,
                *kind,
                source_channel_id,
                message_id,
                destination_channel_id,
            )
            .await
        }
        Effect::UpdateMessage { message } => {
            let message = finish_message(bot, message, created_state);
            reply.update(bot, &message).await
        }
        Effect::EditOriginalInteractionResponse { message } => {
            let message = finish_message(bot, message, created_state);
            reply.edit_original(bot, &message).await
        }
        Effect::DeleteOriginalInteractionResponse => reply.delete_original(bot).await,
        Effect::ShowModal { id, title, inputs } => reply.show_modal(bot, id, title, inputs).await,
        Effect::CreateThreadFromMessage {
            name,
            auto_archive_minutes,
        } => {
            let Reply::Message {
                channel_id,
                message_id,
            } = *reply
            else {
                return Err(Bilingual::new(
                    "starting a thread from a message needs a message trigger",
                    "ouvrir un fil sur un message demande un déclencheur de message",
                ));
            };
            let mut req = http.create_thread_from_message(channel_id, message_id, name);
            if let Some(archive) = auto_archive_duration(*auto_archive_minutes) {
                req = req.auto_archive_duration(archive);
            }
            req.await
                .map(drop)
                .map_err(|error| describe(&error, ("create the thread", "créer le fil")))
        }
        Effect::CreateThread {
            channel_id,
            name,
            private,
            auto_archive_minutes,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let kind = if *private {
                ChannelType::PrivateThread
            } else {
                ChannelType::PublicThread
            };
            let mut req = http.create_thread(channel_id, name, kind);
            if let Some(archive) = auto_archive_duration(*auto_archive_minutes) {
                req = req.auto_archive_duration(archive);
            }
            req.await
                .map(drop)
                .map_err(|error| describe(&error, ("create the thread", "créer le fil")))
        }
        Effect::CreateChannel {
            name,
            kind,
            category_id,
            topic,
            slowmode_seconds,
        } => {
            let category_id = category_id
                .map(|target_ch| resolve_channel_target(target_ch, created_channel))
                .transpose()?;
            let created_id = perform_create_channel(
                http,
                guild_id()?,
                name,
                *kind,
                category_id,
                topic.as_deref(),
                *slowmode_seconds,
            )
            .await?;
            created_state.channel = Some(created_id);
            Ok(())
        }
        Effect::CreateTemporaryVoice {
            name,
            category_id,
            user_limit,
        } => {
            let category_id = category_id
                .map(|category| resolve_channel_target(category, created_channel))
                .transpose()?;
            let member_id = target.user_id.ok_or_else(|| {
                Bilingual::new(
                    "a temporary voice channel is created for a member",
                    "un salon vocal temporaire est créé pour un membre",
                )
            })?;
            let created_id =
                temporary_voice::open(bot, guild_id()?, member_id, name, category_id, *user_limit)
                    .await?;
            created_state.channel = Some(created_id);
            Ok(())
        }
        Effect::DeleteChannel { channel_id, reason } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let mut request = http.delete_channel(channel_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("delete the channel", "supprimer le salon")))
        }
        Effect::SetChannelPermission {
            channel_id,
            target_kind,
            target_id,
            preset,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            perform_set_channel_permission(http, channel_id, *target_kind, *target_id, *preset)
                .await
        }
        Effect::UpdateThread {
            thread_id,
            name,
            archived,
            locked,
        } => {
            let thread_id = resolve_channel_target(*thread_id, created_channel)?;
            perform_update_thread(http, thread_id, name.as_deref(), *archived, *locked).await
        }
        Effect::CreateForumPost {
            channel_id,
            title,
            content,
            embeds,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let mut message = MessagePayload {
                embeds: embeds.clone(),
                ..MessagePayload::default()
            };
            if bot.watermarks() && !message.embeds.is_empty() {
                bot.watermark(&mut message.embeds);
            }
            let files = MessageFiles::of(bot, &message).await?;
            let built_embeds = build_embeds(&message.embeds, &files)?;
            let mut msg = http.create_forum_thread(channel_id, title).message();
            if let Some(content) = content.as_deref() {
                msg = msg.content(content);
            }
            if !built_embeds.is_empty() {
                msg = msg.embeds(&built_embeds);
            }
            if !files.attachments.is_empty() {
                msg = msg.attachments(&files.attachments);
            }
            msg.await.map(drop).map_err(|error| {
                describe(&error, ("create the forum post", "créer le post de forum"))
            })
        }
        Effect::JoinThread { thread_id } => {
            let thread_id = resolve_channel_target(*thread_id, created_channel)?;
            http.join_thread(thread_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("join the thread", "rejoindre le fil")))
        }
        Effect::AddThreadMember {
            thread_id,
            member_id,
        } => {
            let thread_id = resolve_channel_target(*thread_id, created_channel)?;
            let member_id = Id::new_checked(*member_id)
                .ok_or_else(|| Bilingual::new("invalid member ID", "ID de membre non valide"))?;
            http.add_thread_member(thread_id, member_id)
                .await
                .map(drop)
                .map_err(|error| {
                    describe(
                        &error,
                        ("add the member to the thread", "ajouter le membre au fil"),
                    )
                })
        }
        Effect::RemoveThreadMember {
            thread_id,
            member_id,
        } => {
            let thread_id = resolve_channel_target(*thread_id, created_channel)?;
            let member_id = Id::new_checked(*member_id)
                .ok_or_else(|| Bilingual::new("invalid member ID", "ID de membre non valide"))?;
            http.remove_thread_member(thread_id, member_id)
                .await
                .map(drop)
                .map_err(|error| {
                    describe(
                        &error,
                        (
                            "remove the member from the thread",
                            "retirer le membre du fil",
                        ),
                    )
                })
        }
        Effect::PinMessage {
            channel_id,
            message_id,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id)
                .ok_or_else(|| Bilingual::new("invalid message ID", "ID de message non valide"))?;
            http.create_pin(channel_id, message_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("pin the message", "épingler le message")))
        }
        Effect::UnpinMessage {
            channel_id,
            message_id,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id)
                .ok_or_else(|| Bilingual::new("invalid message ID", "ID de message non valide"))?;
            http.delete_pin(channel_id, message_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("unpin the message", "désépingler le message")))
        }
        Effect::PublishMessage {
            channel_id,
            message_id,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id)
                .ok_or_else(|| Bilingual::new("invalid message ID", "ID de message non valide"))?;
            http.crosspost_message(channel_id, message_id)
                .await
                .map(drop)
                .map_err(|error| {
                    describe(&error, ("publish the announcement", "publier l'annonce"))
                })
        }
        Effect::BulkDeleteMessages { channel_id, count } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            perform_bulk_delete(http, channel_id, *count).await
        }
        Effect::AddRole { role_id } => {
            let role_id = Id::new_checked(*role_id)
                .ok_or_else(|| Bilingual::new("invalid role ID", "ID de rôle non valide"))?;
            http.add_guild_member_role(guild_id()?, member_target()?, role_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("add the role", "donner le rôle")))
        }
        Effect::RemoveRole { role_id } => {
            let role_id = Id::new_checked(*role_id)
                .ok_or_else(|| Bilingual::new("invalid role ID", "ID de rôle non valide"))?;
            http.remove_guild_member_role(guild_id()?, member_target()?, role_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("remove the role", "retirer le rôle")))
        }
        Effect::Timeout {
            member_id,
            seconds,
            reason,
        } => perform_timeout(http, guild_id()?, *member_id, *seconds, reason.as_deref()).await,
        Effect::Kick { member_id, reason } => {
            let member_id = Id::new_checked(*member_id)
                .ok_or_else(|| Bilingual::new("invalid member ID", "ID de membre non valide"))?;
            let mut request = http.remove_guild_member(guild_id()?, member_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("kick the member", "expulser le membre")))
        }
        Effect::Ban { member_id, reason } => {
            let member_id = Id::new_checked(*member_id)
                .ok_or_else(|| Bilingual::new("invalid member ID", "ID de membre non valide"))?;
            let mut request = http.create_ban(guild_id()?, member_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("ban the member", "bannir le membre")))
        }
        Effect::Unban { user_id, reason } => {
            let user_id = Id::new_checked(*user_id)
                .ok_or_else(|| Bilingual::new("invalid user ID", "ID d'utilisateur non valide"))?;
            let mut request = http.delete_ban(guild_id()?, user_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("unban the user", "débannir l'utilisateur")))
        }
        Effect::RemoveTimeout { member_id, reason } => {
            let member_id = Id::new_checked(*member_id)
                .ok_or_else(|| Bilingual::new("invalid member ID", "ID de membre non valide"))?;
            let mut request = http
                .update_guild_member(guild_id()?, member_id)
                .communication_disabled_until(None);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request.await.map(drop).map_err(|error| {
                describe(
                    &error,
                    ("remove the timeout", "lever l'exclusion temporaire"),
                )
            })
        }
        Effect::SetNickname {
            member_id,
            nickname,
            reason,
        } => {
            let member_id = Id::new_checked(*member_id)
                .ok_or_else(|| Bilingual::new("invalid member ID", "ID de membre non valide"))?;
            let mut request = http
                .update_guild_member(guild_id()?, member_id)
                .nick(nickname.as_deref());
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request.await.map(drop).map_err(|error| {
                describe(
                    &error,
                    ("update the member nickname", "changer le pseudo du membre"),
                )
            })
        }
        Effect::ModerateVoice {
            member_id,
            action,
            channel_id,
            reason,
        } => {
            let channel_id = channel_id
                .map(|target_ch| resolve_channel_target(target_ch, created_channel))
                .transpose()?;
            perform_moderate_voice(
                http,
                guild_id()?,
                *member_id,
                *action,
                channel_id,
                reason.as_deref(),
            )
            .await
        }
        Effect::SetMemberRole {
            action,
            member_id,
            role_id,
            reason,
        } => {
            let role_id = resolve_role_target(*role_id, created_role)?;
            perform_set_member_role(
                http,
                guild_id()?,
                *action,
                *member_id,
                role_id,
                reason.as_deref(),
            )
            .await
        }
        Effect::CreateRole {
            name,
            color,
            hoist,
            mentionable,
            reason,
        } => {
            let role_id = perform_create_role(
                http,
                guild_id()?,
                name,
                *color,
                *hoist,
                *mentionable,
                reason.as_deref(),
            )
            .await?;
            created_state.role = Some(role_id);
            Ok(())
        }
        Effect::UpdateRole {
            role_id,
            name,
            color,
            hoist,
            mentionable,
            reason,
        } => {
            let role_id = resolve_role_target(*role_id, created_role)?;
            perform_update_role(
                http,
                guild_id()?,
                role_id,
                RoleUpdate {
                    name,
                    color: *color,
                    hoist: *hoist,
                    mentionable: *mentionable,
                },
                reason.as_deref(),
            )
            .await
        }
        Effect::SetRolePosition {
            role_id,
            position,
            reason,
        } => {
            let role_id = resolve_role_target(*role_id, created_role)?;
            perform_set_role_position(http, guild_id()?, role_id, *position, reason.as_deref())
                .await
        }
        Effect::UpdateGuild { name, icon, reason } => {
            let mut request = http.update_guild(guild_id()?);
            if let Some(name) = name {
                request = request.name(name);
            }
            if let Some(icon) = icon {
                request = request.icon(Some(icon));
            }
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("update the server", "modifier le serveur")))
        }
        Effect::UpdateGuildWidget {
            enabled,
            channel_id,
            clear_channel,
            reason,
        } => {
            let channel_id = channel_id
                .map(|target| resolve_channel_target(target, created_channel))
                .transpose()?;
            let mut request = http
                .update_guild_widget_settings(guild_id()?)
                .enabled(*enabled);
            if *clear_channel {
                request = request.channel_id(None);
            } else if let Some(channel_id) = channel_id {
                request = request.channel_id(Some(channel_id));
            }
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request.await.map(drop).map_err(|error| {
                describe(
                    &error,
                    ("update the server widget", "modifier le widget du serveur"),
                )
            })
        }
        Effect::UpdateGuildRulesChannel {
            channel_id,
            clear_channel,
            reason,
        } => {
            let channel_id = channel_id
                .map(|target| resolve_channel_target(target, created_channel))
                .transpose()?;
            let mut request = http.update_guild(guild_id()?);
            if *clear_channel {
                request = request.rules_channel(None);
            } else if let Some(channel_id) = channel_id {
                request = request.rules_channel(Some(channel_id));
            }
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request.await.map(drop).map_err(|error| {
                describe(
                    &error,
                    (
                        "update the server rules channel",
                        "modifier le salon du règlement",
                    ),
                )
            })
        }
        Effect::UpdateGuildPublicUpdatesChannel {
            channel_id,
            clear_channel,
            reason,
        } => {
            let channel_id = channel_id
                .map(|target| resolve_channel_target(target, created_channel))
                .transpose()?;
            let mut request = http.update_guild(guild_id()?);
            if *clear_channel {
                request = request.public_updates_channel(None);
            } else if let Some(channel_id) = channel_id {
                request = request.public_updates_channel(Some(channel_id));
            }
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request.await.map(drop).map_err(|error| {
                describe(
                    &error,
                    (
                        "update the server public updates channel",
                        "modifier le salon des nouveautés",
                    ),
                )
            })
        }
        Effect::UpdateGuildSystemChannel {
            channel_id,
            clear_channel,
            reason,
        } => {
            let channel_id = channel_id
                .map(|target| resolve_channel_target(target, created_channel))
                .transpose()?;
            let mut request = http.update_guild(guild_id()?);
            if *clear_channel {
                request = request.system_channel(None);
            } else if let Some(channel_id) = channel_id {
                request = request.system_channel(Some(channel_id));
            }
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request.await.map(drop).map_err(|error| {
                describe(
                    &error,
                    (
                        "update the server system channel",
                        "modifier le salon système",
                    ),
                )
            })
        }
        Effect::DeleteRole { role_id, reason } => {
            let role_id = resolve_role_target(*role_id, created_role)?;
            let mut request = http.delete_role(guild_id()?, role_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("delete the role", "supprimer le rôle")))
        }
        Effect::CreateGuildSticker {
            name,
            description,
            tags,
            file,
            reason,
        } => {
            let mut request = http.create_guild_sticker(guild_id()?, name, description, tags, file);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            let sticker = request
                .await
                .map_err(|error| {
                    describe(
                        &error,
                        (
                            "create the server sticker",
                            "créer l'autocollant du serveur",
                        ),
                    )
                })?
                .model()
                .await
                .map_err(|error| {
                    Bilingual::new(
                        format!("could not read created server sticker: {error}"),
                        format!("impossible de lire l'autocollant créé : {error}"),
                    )
                })?;
            created_state.sticker = Some(sticker.id);
            Ok(())
        }
        Effect::UpdateGuildSticker {
            sticker_id,
            name,
            description,
            tags,
            reason,
        } => {
            let sticker_id = resolve_sticker_target(*sticker_id, created_state.sticker)?;
            let mut request = http
                .update_guild_sticker(guild_id()?, sticker_id)
                .name(name)
                .description(description)
                .tags(tags);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request.await.map(drop).map_err(|error| {
                describe(
                    &error,
                    (
                        "update the server sticker",
                        "modifier l'autocollant du serveur",
                    ),
                )
            })
        }
        Effect::CreateGuildEmoji {
            name,
            image,
            reason,
        } => {
            let mut request = http.create_emoji(guild_id()?, name, image);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            let emoji = request
                .await
                .map_err(|error| {
                    describe(
                        &error,
                        ("create the server emoji", "créer l'emoji du serveur"),
                    )
                })?
                .model()
                .await
                .map_err(|error| {
                    Bilingual::new(
                        format!("could not read created server emoji: {error}"),
                        format!("impossible de lire l'emoji créé : {error}"),
                    )
                })?;
            created_state.emoji = Some(emoji.id);
            Ok(())
        }
        Effect::DeleteGuildEmoji { emoji_id, reason } => {
            let emoji_id = resolve_emoji_target(*emoji_id, created_state.emoji)?;
            let mut request = http.delete_emoji(guild_id()?, emoji_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request.await.map(drop).map_err(|error| {
                describe(
                    &error,
                    ("delete the server emoji", "supprimer l'emoji du serveur"),
                )
            })
        }
        Effect::UpdateGuildEmoji {
            emoji_id,
            name,
            reason,
        } => {
            let emoji_id = resolve_emoji_target(*emoji_id, created_state.emoji)?;
            let mut request = http.update_emoji(guild_id()?, emoji_id).name(name);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request.await.map(drop).map_err(|error| {
                describe(
                    &error,
                    ("update the server emoji", "modifier l'emoji du serveur"),
                )
            })
        }
        Effect::DeleteGuildSticker { sticker_id, reason } => {
            let sticker_id = resolve_sticker_target(*sticker_id, created_state.sticker)?;
            let mut request = http.delete_guild_sticker(guild_id()?, sticker_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request.await.map(drop).map_err(|error| {
                describe(
                    &error,
                    (
                        "delete the server sticker",
                        "supprimer l'autocollant du serveur",
                    ),
                )
            })
        }
        Effect::CreateAutoModRule {
            name,
            keywords,
            custom_message,
            alert_channel_id,
            reason,
        } => {
            let alert_channel_id = alert_channel_id
                .map(|target_ch| resolve_channel_target(target_ch, created_channel))
                .transpose()?;
            perform_create_automod_rule(
                http,
                guild_id()?,
                name,
                keywords,
                custom_message.as_deref(),
                alert_channel_id,
                reason.as_deref(),
            )
            .await
        }
        Effect::UpdateAutoModRule {
            rule_id,
            name,
            enabled,
            reason,
        } => {
            let rule_id = Id::new_checked(*rule_id).ok_or_else(|| {
                Bilingual::new("invalid AutoMod rule ID", "ID de règle AutoMod non valide")
            })?;
            perform_update_automod_rule(
                http,
                guild_id()?,
                rule_id,
                name,
                *enabled,
                reason.as_deref(),
            )
            .await
        }
        Effect::DeleteAutoModRule { rule_id, reason } => {
            let rule_id = Id::new_checked(*rule_id).ok_or_else(|| {
                Bilingual::new("invalid AutoMod rule ID", "ID de règle AutoMod non valide")
            })?;
            let mut request = http.delete_auto_moderation_rule(guild_id()?, rule_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request.await.map(drop).map_err(|error| {
                describe(
                    &error,
                    ("delete the AutoMod rule", "supprimer la règle AutoMod"),
                )
            })
        }
        Effect::DeleteMessage => {
            let Reply::Message {
                channel_id,
                message_id,
            } = *reply
            else {
                return Err(Bilingual::new(
                    "deleting a message needs a message trigger",
                    "supprimer un message demande un déclencheur de message",
                ));
            };
            http.delete_message(channel_id, message_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("delete the message", "supprimer le message")))
        }
        Effect::DeleteMessageById {
            channel_id,
            message_id,
            reason,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id)
                .ok_or_else(|| Bilingual::new("invalid message ID", "ID de message non valide"))?;
            let mut request = http.delete_message(channel_id, message_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("delete the message", "supprimer le message")))
        }
        Effect::EditMessage {
            channel_id,
            message_id,
            message,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id)
                .ok_or_else(|| Bilingual::new("invalid message ID", "ID de message non valide"))?;
            let message = finish_message(bot, message, created_state);
            let files = MessageFiles::of(bot, &message).await?;
            perform_edit_message(http, channel_id, message_id, &message, &files).await
        }
        Effect::ClearReactions {
            channel_id,
            message_id,
            emoji,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id)
                .ok_or_else(|| Bilingual::new("invalid message ID", "ID de message non valide"))?;
            perform_clear_reactions(http, channel_id, message_id, emoji.as_ref()).await
        }
        Effect::RemoveUserReaction {
            channel_id,
            message_id,
            user_id,
            emoji,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id)
                .ok_or_else(|| Bilingual::new("invalid message ID", "ID de message non valide"))?;
            let user_id = Id::new_checked(*user_id)
                .ok_or_else(|| Bilingual::new("invalid user ID", "ID d'utilisateur non valide"))?;
            perform_remove_user_reaction(http, channel_id, message_id, user_id, emoji).await
        }
        Effect::EndPoll {
            channel_id,
            message_id,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id)
                .ok_or_else(|| Bilingual::new("invalid message ID", "ID de message non valide"))?;
            http.end_poll(channel_id, message_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("end the poll", "terminer le sondage")))
        }
        Effect::CreateInvite {
            channel_id,
            max_age_seconds,
            max_uses,
            temporary,
            reason,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let code = perform_create_invite(
                http,
                channel_id,
                *max_age_seconds,
                *max_uses,
                *temporary,
                reason.as_deref(),
            )
            .await?;
            created_state.invite_code = Some(code);
            Ok(())
        }
        Effect::DeleteInvite { code, reason } => {
            let code = resolve_invite_target(code, created_state.invite_code.as_deref())?;
            let mut request = http.delete_invite(code);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("delete the invite", "supprimer l'invitation")))
        }
        Effect::CreateScheduledEvent {
            name,
            description,
            starts_in_minutes,
            starts_at,
            duration_minutes,
            location,
            reason,
        } => {
            let event_id = perform_create_scheduled_event(
                http,
                guild_id()?,
                name,
                description.as_deref(),
                *starts_in_minutes,
                *starts_at,
                *duration_minutes,
                location,
                reason.as_deref(),
            )
            .await?;
            created_state.scheduled_event = Some(event_id);
            Ok(())
        }
        Effect::UpdateScheduledEvent {
            event_id,
            name,
            description,
            reason,
        } => {
            let event_id =
                resolve_scheduled_event_target(*event_id, created_state.scheduled_event)?;
            perform_update_scheduled_event(
                http,
                guild_id()?,
                event_id,
                name,
                description.as_deref(),
                reason.as_deref(),
            )
            .await
        }
        Effect::DeleteScheduledEvent { event_id, reason } => {
            let event_id =
                resolve_scheduled_event_target(*event_id, created_state.scheduled_event)?;
            http.delete_guild_scheduled_event(guild_id()?, event_id)
                .await
                .map(drop)
                .map_err(|error| {
                    let _ = reason;
                    describe(
                        &error,
                        (
                            "delete the scheduled event",
                            "supprimer l'événement programmé",
                        ),
                    )
                })
        }
        Effect::CreateWebhook {
            channel_id,
            name,
            reason,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let created = perform_create_webhook(http, channel_id, name, reason.as_deref()).await?;
            created_state.webhook = Some(created);
            Ok(())
        }
        Effect::UpdateWebhook {
            webhook_id,
            name,
            channel_id,
            reason,
        } => {
            let channel_id = channel_id
                .map(|target| resolve_channel_target(target, created_channel))
                .transpose()?;
            perform_update_webhook(
                http,
                guild_id()?,
                *webhook_id,
                created_state.webhook.as_ref(),
                name,
                channel_id,
                reason.as_deref(),
            )
            .await
        }
        Effect::ExecuteWebhook {
            webhook_id,
            thread_id,
            username,
            avatar_url,
            message,
        } => {
            let thread_id = thread_id
                .map(|target| resolve_channel_target(target, created_channel))
                .transpose()?;
            let message = finish_message(bot, message, created_state);
            let files = MessageFiles::of(bot, &message).await?;
            perform_execute_webhook(
                http,
                guild_id()?,
                WebhookExecution {
                    target: *webhook_id,
                    thread_id,
                    last_created: created_state.webhook.as_ref(),
                    username: username.as_deref(),
                    avatar_url: avatar_url.as_deref(),
                    message: &message,
                    files: &files,
                },
            )
            .await
        }
        Effect::DeleteWebhook { webhook_id, reason } => {
            perform_delete_webhook(
                http,
                guild_id()?,
                *webhook_id,
                created_state.webhook.as_ref(),
                reason.as_deref(),
            )
            .await
        }
        Effect::CreateStageInstance {
            channel_id,
            topic,
            reason,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let mut req = http
                .create_stage_instance(channel_id, topic)
                .privacy_level(StagePrivacyLevel::GuildOnly);
            if let Some(reason) = reason {
                req = req.reason(reason);
            }
            req.await.map(drop).map_err(|error| {
                describe(
                    &error,
                    ("start the Stage instance", "démarrer la conférence"),
                )
            })
        }
        Effect::UpdateStageInstance {
            channel_id,
            topic,
            reason,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let mut req = http
                .update_stage_instance(channel_id)
                .topic(topic)
                .privacy_level(StagePrivacyLevel::GuildOnly);
            if let Some(reason) = reason {
                req = req.reason(reason);
            }
            req.await.map(drop).map_err(|error| {
                describe(
                    &error,
                    ("update the Stage instance", "modifier la conférence"),
                )
            })
        }
        Effect::DeleteStageInstance { channel_id, reason } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let mut req = http.delete_stage_instance(channel_id);
            if let Some(reason) = reason {
                req = req.reason(reason);
            }
            req.await.map(drop).map_err(|error| {
                describe(&error, ("end the Stage instance", "terminer la conférence"))
            })
        }
        Effect::UpdateChannel {
            channel_id,
            name,
            topic,
            slowmode_seconds,
            reason,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            perform_update_channel(
                http,
                channel_id,
                name.as_deref(),
                topic.as_deref(),
                *slowmode_seconds,
                reason.as_deref(),
            )
            .await
        }
        Effect::TriggerTyping { channel_id } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            http.create_typing_trigger(channel_id)
                .await
                .map(drop)
                .map_err(|error| {
                    describe(
                        &error,
                        (
                            "send the typing indicator",
                            "afficher « en train d'écrire »",
                        ),
                    )
                })
        }
        Effect::DirectMessage { member_id, content } => {
            let content = replace_created_placeholders(content, created_state);
            perform_dm(http, *member_id, &content).await
        }
        Effect::React { emoji } => perform_react(http, reply, emoji).await,
        Effect::RssSubscription { url, enabled } => {
            crate::feeds::set_enabled(&bot.db, bot.environment_id, url, *enabled)
                .await
                .map_err(|_| {
                    Bilingual::new(
                        "could not change the feed subscription",
                        "impossible de modifier l'abonnement au flux",
                    )
                })?;
            bot.feed_wakeups.of(bot.environment_id).notify_one();
            Ok(())
        }
        Effect::RssRead { url, event_name } => {
            let feed = crate::feeds::read(&bot.outbound, url).await?;
            tasks::schedule(
                &bot.db,
                bot.environment_id,
                time::OffsetDateTime::now_utc().unix_timestamp(),
                event_name,
                feed.value(),
            )
            .await
            .map_err(|_| {
                Bilingual::new(
                    "could not queue RSS result",
                    "impossible de mettre le résultat RSS en file",
                )
            })?;
            bot.task_wakeups.of(bot.environment_id).notify_one();
            Ok(())
        }
        Effect::WebsubPublish { hub, url } => crate::feeds::publish(&bot.outbound, hub, url).await,
        Effect::HttpRequest {
            method,
            url,
            query,
            headers,
            retry,
            timeout_seconds,
            pagination,
            body,
        } => {
            // Secret interpolation is intentionally disabled for URLs and query values; see
            // `secret_names_for_effects` for the boundary rationale.
            let query = query.clone();
            let headers = headers
                .iter()
                .map(|(name, value)| Ok((name.clone(), secrets.render_header(name, value)?)))
                .collect::<Result<Vec<_>, Bilingual>>()?;
            if headers.iter().any(|(_, value)| {
                value
                    .chars()
                    .any(|character| character.is_control() && character != '\t')
            }) {
                return Err(Bilingual::new(
                    "HTTP header value contains invalid control characters after resolving secrets",
                    "un en-tête HTTP contient des caractères de contrôle non valides une fois les secrets remplacés",
                ));
            }
            let body = body
                .as_deref()
                .map(|value| secrets.render(value))
                .transpose()?;
            if body
                .as_deref()
                .is_some_and(|value| value.chars().count() > MAX_HTTP_REQUEST_BODY_LEN)
            {
                return Err(Bilingual::new(
                    format!(
                        "HTTP request body exceeds {MAX_HTTP_REQUEST_BODY_LEN} characters after resolving secrets"
                    ),
                    format!(
                        "le corps de la requête HTTP dépasse {MAX_HTTP_REQUEST_BODY_LEN} caractères une fois les secrets remplacés"
                    ),
                ));
            }
            let response = perform_http_request_with_policy(
                &bot.outbound,
                OutgoingHttpRequest {
                    method: *method,
                    url,
                    query: &query,
                    headers: &headers,
                    body: body.as_deref(),
                },
                *retry,
                *timeout_seconds,
                pagination.as_ref(),
            )
            .await?;
            created_state.http_response = Some(response);
            Ok(())
        }
        Effect::DiscordRead {
            kind,
            identifier,
            auxiliary_id,
            attachment_index,
            limit,
        } => {
            created_state.discord_read = Some(
                perform_discord_read(
                    http,
                    guild_id()?,
                    *kind,
                    identifier,
                    auxiliary_id,
                    *attachment_index,
                    *limit,
                )
                .await?,
            );
            Ok(())
        }
        Effect::WebhookResponse {
            status,
            headers,
            body,
        } => {
            let Some(tx) = created_state.webhook_tx.take() else {
                return Err(Bilingual::new(
                    "webhook response was already sent",
                    "la réponse au webhook a déjà été envoyée",
                ));
            };
            let rendered_headers = headers
                .iter()
                .map(|(name, value)| {
                    (
                        name.clone(),
                        replace_created_placeholders(value, created_state)
                            .replace(['\r', '\n'], " "),
                    )
                })
                .collect();
            let rendered_body = body
                .as_deref()
                .map(|text| replace_created_placeholders(text, created_state));
            let _ = tx.send(WebhookHttpResponse {
                status: *status,
                headers: rendered_headers,
                body: rendered_body,
            });
            Ok(())
        }
    }
}

/// Executes the compiler-approved independent leaves together. Each branch receives an
/// unavailable reply and isolated created-state: parallel blocks therefore cannot answer an
/// interaction or consume a resource/HTTP response produced by another branch.
async fn perform_parallel(
    bot: &BotContext,
    effects: &[Effect],
    target: Target,
    secrets: &SecretResolver,
    tracer: Tracer<'_>,
) -> Result<(), Bilingual> {
    match effects {
        [first, second] => {
            let mut first_reply = Reply::Unavailable;
            let mut second_reply = Reply::Unavailable;
            let mut first_state = RunCreatedState::default();
            let mut second_state = RunCreatedState::default();
            let (first_result, second_result) = tokio::join!(
                Box::pin(perform(
                    bot,
                    first,
                    target,
                    &mut first_reply,
                    &mut first_state,
                    secrets,
                    tracer
                )),
                Box::pin(perform(
                    bot,
                    second,
                    target,
                    &mut second_reply,
                    &mut second_state,
                    secrets,
                    tracer
                )),
            );
            first_result?;
            second_result
        }
        [first, second, third] => {
            let mut first_reply = Reply::Unavailable;
            let mut second_reply = Reply::Unavailable;
            let mut third_reply = Reply::Unavailable;
            let mut first_state = RunCreatedState::default();
            let mut second_state = RunCreatedState::default();
            let mut third_state = RunCreatedState::default();
            let (first_result, second_result, third_result) = tokio::join!(
                Box::pin(perform(
                    bot,
                    first,
                    target,
                    &mut first_reply,
                    &mut first_state,
                    secrets,
                    tracer
                )),
                Box::pin(perform(
                    bot,
                    second,
                    target,
                    &mut second_reply,
                    &mut second_state,
                    secrets,
                    tracer
                )),
                Box::pin(perform(
                    bot,
                    third,
                    target,
                    &mut third_reply,
                    &mut third_state,
                    secrets,
                    tracer
                )),
            );
            first_result?;
            second_result?;
            third_result
        }
        [first, second, third, fourth] => {
            let mut first_reply = Reply::Unavailable;
            let mut second_reply = Reply::Unavailable;
            let mut third_reply = Reply::Unavailable;
            let mut fourth_reply = Reply::Unavailable;
            let mut first_state = RunCreatedState::default();
            let mut second_state = RunCreatedState::default();
            let mut third_state = RunCreatedState::default();
            let mut fourth_state = RunCreatedState::default();
            let (first_result, second_result, third_result, fourth_result) = tokio::join!(
                Box::pin(perform(
                    bot,
                    first,
                    target,
                    &mut first_reply,
                    &mut first_state,
                    secrets,
                    tracer
                )),
                Box::pin(perform(
                    bot,
                    second,
                    target,
                    &mut second_reply,
                    &mut second_state,
                    secrets,
                    tracer
                )),
                Box::pin(perform(
                    bot,
                    third,
                    target,
                    &mut third_reply,
                    &mut third_state,
                    secrets,
                    tracer
                )),
                Box::pin(perform(
                    bot,
                    fourth,
                    target,
                    &mut fourth_reply,
                    &mut fourth_state,
                    secrets,
                    tracer
                )),
            );
            first_result?;
            second_result?;
            third_result?;
            fourth_result
        }
        _ => Err(Bilingual::new(
            "parallel needs two to four independent actions",
            "un bloc en parallèle demande deux à quatre actions indépendantes",
        )),
    }
}

fn auto_archive_duration(minutes: Option<u16>) -> Option<AutoArchiveDuration> {
    match minutes {
        Some(60) => Some(AutoArchiveDuration::Hour),
        Some(1440) => Some(AutoArchiveDuration::Day),
        Some(4320) => Some(AutoArchiveDuration::ThreeDays),
        Some(10080) => Some(AutoArchiveDuration::Week),
        _ => None,
    }
}

/// Why the plan stopped, after the effects it had already planned.
fn stopped(reason: &RunError) -> Bilingual {
    Bilingual::new(
        format!("stopped: {reason}"),
        format!("arrêté : {}", reason.french()),
    )
}

async fn perform_bulk_delete(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    count: u8,
) -> Result<(), Bilingual> {
    let messages = http
        .channel_messages(channel_id)
        .limit(u16::from(count))
        .await
        .map_err(|error| {
            describe(
                &error,
                (
                    "fetch messages to delete",
                    "charger les messages à supprimer",
                ),
            )
        })?
        .model()
        .await
        .map_err(|error| {
            Bilingual::new(
                format!("could not read channel messages: {error}"),
                format!("impossible de lire les messages du salon : {error}"),
            )
        })?;
    let ids: Vec<Id<MessageMarker>> = messages.into_iter().map(|m| m.id).collect();
    match ids.len() {
        0 => Ok(()),
        1 => http
            .delete_message(channel_id, ids[0])
            .await
            .map(drop)
            .map_err(|error| describe(&error, ("delete the message", "supprimer le message"))),
        _ => http
            .delete_messages(channel_id, &ids)
            .await
            .map(drop)
            .map_err(|error| describe(&error, ("bulk delete messages", "supprimer des messages"))),
    }
}

fn resolve_channel_target(
    target: ChannelTarget,
    last_created_channel: Option<Id<ChannelMarker>>,
) -> Result<Id<ChannelMarker>, Bilingual> {
    match target {
        ChannelTarget::Id(id) => Id::new_checked(id)
            .ok_or_else(|| Bilingual::new("invalid channel ID", "ID de salon non valide")),
        ChannelTarget::LastCreated => last_created_channel.ok_or_else(|| {
            Bilingual::new(
                "no channel was created earlier in this run",
                "aucun salon n'a été créé plus tôt dans cette exécution",
            )
        }),
    }
}

fn resolve_role_target(
    target: RoleTarget,
    last_created_role: Option<Id<RoleMarker>>,
) -> Result<Id<RoleMarker>, Bilingual> {
    match target {
        RoleTarget::Id(id) => Id::new_checked(id)
            .ok_or_else(|| Bilingual::new("invalid role ID", "ID de rôle non valide")),
        RoleTarget::LastCreated => last_created_role.ok_or_else(|| {
            Bilingual::new(
                "no role was created earlier in this run",
                "aucun rôle n'a été créé plus tôt dans cette exécution",
            )
        }),
    }
}

fn resolve_invite_target<'a>(
    target: &'a InviteTarget,
    last_created_invite: Option<&'a str>,
) -> Result<&'a str, Bilingual> {
    match target {
        InviteTarget::Code(code) => Ok(code.as_str()),
        InviteTarget::LastCreated => last_created_invite.ok_or_else(|| {
            Bilingual::new(
                "no invite was created earlier in this run",
                "aucune invitation n'a été créée plus tôt dans cette exécution",
            )
        }),
    }
}

fn resolve_scheduled_event_target(
    target: ScheduledEventTarget,
    last_created_event: Option<Id<ScheduledEventMarker>>,
) -> Result<Id<ScheduledEventMarker>, Bilingual> {
    match target {
        ScheduledEventTarget::Id(id) => Id::new_checked(id).ok_or_else(|| {
            Bilingual::new(
                "invalid scheduled event ID",
                "ID d'événement programmé non valide",
            )
        }),
        ScheduledEventTarget::LastCreated => last_created_event.ok_or_else(|| {
            Bilingual::new(
                "no scheduled event was created earlier in this run",
                "aucun événement n'a été programmé plus tôt dans cette exécution",
            )
        }),
    }
}

fn resolve_emoji_target(
    target: EmojiTarget,
    last_created_emoji: Option<Id<EmojiMarker>>,
) -> Result<Id<EmojiMarker>, Bilingual> {
    match target {
        EmojiTarget::Id(id) => Id::new_checked(id).ok_or_else(|| {
            Bilingual::new(
                "invalid server emoji ID",
                "ID d'emoji du serveur non valide",
            )
        }),
        EmojiTarget::LastCreated => last_created_emoji.ok_or_else(|| {
            Bilingual::new(
                "no emoji was created earlier in this run",
                "aucun emoji n'a été créé plus tôt dans cette exécution",
            )
        }),
    }
}

fn resolve_sticker_target(
    target: StickerTarget,
    last_created_sticker: Option<Id<StickerMarker>>,
) -> Result<Id<StickerMarker>, Bilingual> {
    match target {
        StickerTarget::Id(id) => Id::new_checked(id).ok_or_else(|| {
            Bilingual::new(
                "invalid server sticker ID",
                "ID d'autocollant du serveur non valide",
            )
        }),
        StickerTarget::LastCreated => last_created_sticker.ok_or_else(|| {
            Bilingual::new(
                "no sticker was created earlier in this run",
                "aucun autocollant n'a été créé plus tôt dans cette exécution",
            )
        }),
    }
}

/// `what` names the thing with its ID, in both languages.
fn discord_id<T>(value: &str, (what, what_fr): (&str, &str)) -> Result<Id<T>, Bilingual> {
    let value = value
        .parse::<u64>()
        .ok()
        .and_then(Id::new_checked)
        .ok_or_else(|| {
            Bilingual::new(
                format!("invalid {what} ID"),
                format!("ID non valide pour {what_fr}"),
            )
        })?;
    Ok(value)
}

/// A message the bot owner can act on, shown in the execution history.
fn describe(error: &twilight_http::Error, (action, action_fr): (&str, &str)) -> Bilingual {
    let ErrorType::Response {
        error: DiscordApiError::General(api),
        ..
    } = error.kind()
    else {
        return Bilingual::new(
            format!("could not {action}: {error}"),
            format!("impossible de {action_fr} : {error}"),
        );
    };
    let (hint, hint_fr) = match api.code {
        50_013 => (
            "the bot is missing a permission, or its role is below the role it manages",
            "il manque une permission au bot, ou son rôle est sous le rôle qu'il gère",
        ),
        50_001 => (
            "the bot cannot see this channel",
            "le bot ne voit pas ce salon",
        ),
        10_003 => (
            "this channel does not exist anymore",
            "ce salon n'existe plus",
        ),
        10_011 => ("this role does not exist anymore", "ce rôle n'existe plus"),
        10_014 => (
            "this emoji is unknown to the bot",
            "le bot ne connaît pas cet emoji",
        ),
        10_008 => ("the message was deleted", "le message a été supprimé"),
        10_007 => (
            "this member is no longer in the server",
            "ce membre n'est plus dans le serveur",
        ),
        10_013 => (
            "this user does not exist anymore",
            "cet utilisateur n'existe plus",
        ),
        50_007 => (
            "this user does not accept direct messages from the bot",
            "cet utilisateur n'accepte pas les messages privés du bot",
        ),
        _ => {
            return Bilingual::new(
                format!("could not {action}: {} (code {})", api.message, api.code),
                format!(
                    "impossible de {action_fr} : {} (code {})",
                    api.message, api.code
                ),
            );
        }
    };
    Bilingual::new(
        format!("could not {action}: {hint}"),
        format!("impossible de {action_fr} : {hint_fr}"),
    )
}

#[cfg(test)]
mod tests;

#[cfg(test)]
mod autocomplete_tests;
#[cfg(test)]
mod clicks_tests;
#[cfg(test)]
mod layout_tests;
#[cfg(test)]
mod on_error_tests;
#[cfg(test)]
mod temporary_voice_tests;
#[cfg(test)]
mod trace_tests;
#[cfg(test)]
mod voice_tests;
#[cfg(test)]
mod warnings_tests;
