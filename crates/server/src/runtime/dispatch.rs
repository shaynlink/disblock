//! Turns gateway events into program executions and performs their effects.

use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use disblock_program::{
    AtTimeSpec, ButtonStyle, ChannelFilter, ChannelPermissionPreset, ChannelTarget,
    CompiledProgram, Context, DiscordReadKind, Effect, EmojiRef, EmojiTarget, EntitySelectKind,
    Event, EventEmoji, EventKind, Execution, ExpressionEventKind, GuildChannelKind, HttpMethod,
    HttpPagination, HttpRetryPolicy, InviteTarget, MessagePayload, MessageTransferKind,
    PermissionTargetKind, Random, RenderedAttachment, RenderedButton, RenderedComponentRow,
    RenderedEmbed, RenderedModalInput, RenderedPoll, RoleChangeAction, RoleTarget, SavedVariables,
    ScheduleSpec, ScheduledEventKind, ScheduledEventTarget, StageEventKind, StickerTarget,
    TaskTarget, TextInputStyle, Value, VariableWrite, VoiceModAction, WebhookTarget,
};
use time::OffsetDateTime;
use twilight_http::api_error::ApiError as DiscordApiError;
use twilight_http::error::ErrorType;
use twilight_http::request::{AuditLogReason, channel::reaction::RequestReactionType};
use twilight_model::application::command::{
    CommandOptionChoice, CommandOptionChoiceValue, CommandType,
};
use twilight_model::application::interaction::application_command::{
    CommandDataOption, CommandOptionValue,
};
use twilight_model::application::interaction::modal::ModalInteractionComponent;
use twilight_model::application::interaction::{
    Interaction, InteractionData, InteractionDataResolved, InteractionType,
};
use twilight_model::channel::message::component::{
    ActionRow, Button, ButtonStyle as TwilightButtonStyle, Component, ComponentType, SelectMenu,
    SelectMenuOption, SelectMenuType, TextInput, TextInputStyle as TwilightTextInputStyle,
};
use twilight_model::channel::message::{
    AllowedMentions, Embed, EmojiReactionType, MentionType, MessageFlags,
};
use twilight_model::channel::stage_instance::PrivacyLevel as StagePrivacyLevel;
use twilight_model::channel::thread::AutoArchiveDuration;
use twilight_model::channel::{Channel, ChannelType, Message};
use twilight_model::gateway::GatewayReaction;
use twilight_model::gateway::event::Event as GatewayEvent;
use twilight_model::guild::auto_moderation::AutoModerationEventType;
use twilight_model::guild::scheduled_event::PrivacyLevel;
use twilight_model::guild::{Member, Permissions, RolePosition};
use twilight_model::http::attachment::Attachment;
use twilight_model::http::interaction::InteractionResponse;
use twilight_model::http::permission_overwrite::{PermissionOverwrite, PermissionOverwriteType};
use twilight_model::id::marker::{
    AutoModerationRuleMarker, ChannelMarker, EmojiMarker, GenericMarker, GuildMarker,
    InteractionMarker, MessageMarker, RoleMarker, ScheduledEventMarker, StickerMarker, UserMarker,
    WebhookMarker,
};
use twilight_model::id::{AnonymizableId, Id};
use twilight_model::poll::{PartialPollMediaEmoji, Poll, PollAnswer, PollLayoutType, PollMedia};
use twilight_model::user::User;
use twilight_model::util::Timestamp;
use twilight_util::builder::embed::{
    EmbedAuthorBuilder, EmbedBuilder, EmbedFieldBuilder, EmbedFooterBuilder, ImageSource,
};
use twilight_util::builder::interaction_response::{
    AutocompleteBuilder, ChannelMessageBuilder, ModalBuilder, UpdateMessageBuilder,
};

use super::BotContext;
use super::interaction_ack::{self, AckReceiver, DeferKind, FirstResponse, InteractionAck};
use super::log::Record;
use super::metrics;
use super::tasks;
use super::variables;
use crate::guards::RateDecision;

/// Randomness for the `random` block.
struct ThreadRandom;

impl Random for ThreadRandom {
    fn between(&mut self, min: i64, max: i64) -> i64 {
        rand::random_range(min..=max)
    }
}

/// Check the bot's per-minute limit before a run; returns the minute the run
/// counts in.
fn admit_run(bot: &BotContext) -> Result<i64, String> {
    let minute = OffsetDateTime::now_utc().unix_timestamp().div_euclid(60);
    match bot.admit_run(minute) {
        RateDecision::Allowed => Ok(minute),
        RateDecision::Refused => Err("per-minute execution limit reached".to_owned()),
        RateDecision::Suspend => Err(
            "per-minute execution limit reached for too long: Disblock suspended this bot"
                .to_owned(),
        ),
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
) -> Result<Vec<Execution>, String> {
    let planned = plan_executions(bot, program, event).await?;
    bot.record_runs(minute, planned.len());
    Ok(planned)
}

async fn plan_executions(
    bot: &BotContext,
    program: &CompiledProgram,
    event: &Event<'_>,
) -> Result<Vec<Execution>, String> {
    if program.uses_saved_variables() {
        variables::plan_and_save(
            &bot.db,
            bot.id,
            variables::VariableContext {
                guild_id: event.context.guild_id,
                user_id: event.context.user_id,
                channel_id: event.context.channel_id,
                message_id: event.context.message_id,
            },
            |saved| program.handle(event, saved, &mut ThreadRandom),
        )
        .await
        .map_err(|error| {
            tracing::error!(bot = %bot.id, %error, "failed to load variables");
            "could not load saved variables".to_owned()
        })?
        .ok_or_else(|| "monthly execution limit reached for this bot's plan".to_owned())
    } else {
        let executions = program.handle(event, &SavedVariables::default(), &mut ThreadRandom);
        let count =
            i32::try_from(executions.len()).map_err(|_| "too many executions".to_owned())?;
        if super::quota::reserve_many(&bot.db, bot.id, count)
            .await
            .map_err(|error| {
                tracing::error!(bot = %bot.id, %error, "failed to reserve execution quota");
                "could not reserve the execution quota".to_owned()
            })?
        {
            Ok(executions)
        } else {
            Err("monthly execution limit reached for this bot's plan".to_owned())
        }
    }
}

/// Record a run that could not even start.
fn record_failure(bot: &BotContext, trigger: &str, error: String) {
    bot.log.record(Record {
        bot_id: bot.id,
        trigger: trigger.to_owned(),
        error: Some(error),
        duration: Duration::ZERO,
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

pub async fn handle(bot: Arc<BotContext>, program: Arc<CompiledProgram>, event: GatewayEvent) {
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
            on_voice_state_update(&bot, &program, &voice.0).await;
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
            .content(FAILURE_NOTICE)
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

/// Build autocomplete data synchronously: Discord does not allow it to defer.
#[must_use]
pub fn autocomplete_response(
    program: &CompiledProgram,
    interaction: &Interaction,
) -> Option<InteractionResponse> {
    let InteractionData::ApplicationCommand(data) = interaction.data.as_ref()? else {
        return None;
    };
    let (group, subcommand, leaf_options) = split_command_options(&data.options);
    let (option_name, query, kind) = leaf_options.iter().find_map(|opt| match &opt.value {
        CommandOptionValue::Focused(query, kind) => {
            Some((opt.name.as_str(), query.as_str(), *kind))
        }
        _ => None,
    })?;
    let suggestions = program.autocomplete_choices(&data.name, group, subcommand, option_name);
    let lowered = query.to_lowercase();
    let choices: Vec<CommandOptionChoice> = suggestions
        .iter()
        .filter(|item| lowered.is_empty() || item.to_lowercase().contains(&lowered))
        .take(25)
        .filter_map(|item| {
            let value = match kind {
                twilight_model::application::command::CommandOptionType::Integer => {
                    CommandOptionChoiceValue::Integer(item.trim().parse::<i64>().ok()?)
                }
                twilight_model::application::command::CommandOptionType::Number => {
                    CommandOptionChoiceValue::Number(item.trim().parse::<f64>().ok()?)
                }
                _ => CommandOptionChoiceValue::String(item.clone()),
            };
            Some(CommandOptionChoice {
                name: item.clone(),
                name_localizations: None,
                value,
            })
        })
        .collect();
    Some(AutocompleteBuilder::new(choices).build())
}

pub async fn on_schedule(bot: &BotContext, program: &CompiledProgram, spec: ScheduleSpec) {
    let event = Event {
        kind: EventKind::Schedule {
            interval: spec.interval,
            unit: spec.unit,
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
    RateLimited(String),
    QuotaExceeded,
    Failed(String),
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
        context: Context {
            webhook_name: Some(&request.name),
            webhook_method: Some(&request.method),
            webhook_body: Some(&request.body),
            webhook_json: request.json.as_ref(),
            webhook_headers: &request.headers,
            webhook_query: &request.query,
            ..Context::default()
        },
    };
    let label = format!("webhook \"{}\"", request.name);
    if bot.held.load(Ordering::Relaxed) {
        return WebhookExecutionOutcome::Held;
    }
    let minute = match admit_run(&bot) {
        Ok(minute) => minute,
        Err(error) => {
            record_failure(&bot, &label, error.clone());
            return WebhookExecutionOutcome::RateLimited(error);
        }
    };
    let executions = match plan(&bot, &program, &event, minute).await {
        Ok(executions) => executions,
        Err(error) => {
            record_failure(&bot, &label, error.clone());
            if error.contains("monthly execution limit") {
                return WebhookExecutionOutcome::QuotaExceeded;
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
            execution,
            Target {
                guild_id: None,
                user_id: None,
            },
            Reply::Unavailable,
            Some(tx),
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
            record_failure(bot, failure_label, error);
            return;
        }
    };
    match plan(bot, program, event, minute).await {
        Ok(executions) => {
            for execution in executions {
                run(bot, execution, target, make_reply()).await;
            }
        }
        Err(error) => record_failure(bot, failure_label, error),
    }
}

async fn on_interaction(
    bot: &BotContext,
    program: &CompiledProgram,
    interaction: Interaction,
    ack: Option<InteractionAck>,
) {
    let Some(user) = interaction
        .member
        .as_ref()
        .and_then(|member| member.user.as_ref())
        .or(interaction.user.as_ref())
    else {
        return;
    };
    let roles = interaction
        .member
        .as_ref()
        .map(|member| role_ids(&member.roles))
        .unwrap_or_default();
    let permissions = interaction
        .member
        .as_ref()
        .and_then(|member| member.permissions)
        .map_or(0, |perms| perms.bits());
    let member_timeout_until = interaction
        .member
        .as_ref()
        .and_then(|member| member.communication_disabled_until.as_ref())
        .map(|timestamp| timestamp.as_secs());
    let member_joined_at = interaction
        .member
        .as_ref()
        .and_then(|member| member.joined_at.as_ref())
        .map(|timestamp| timestamp.as_secs());
    let message_attachment_urls: Vec<_> = interaction
        .message
        .as_ref()
        .map(|message| {
            message
                .attachments
                .iter()
                .map(|attachment| attachment.url.clone())
                .collect()
        })
        .unwrap_or_default();
    let message_embeds = interaction
        .message
        .as_ref()
        .map(|message| message_embed_values(&message.embeds))
        .unwrap_or_default();
    let message_author = interaction.message.as_ref().map(|message| &message.author);
    let channel_id = interaction.channel.as_ref().map(|c| c.id);

    match (interaction.kind, &interaction.data) {
        (InteractionType::ApplicationCommand, Some(InteractionData::ApplicationCommand(data))) => {
            match data.kind {
                CommandType::ChatInput => {
                    let (group, subcommand, leaf_options) = split_command_options(&data.options);
                    let options: Vec<(String, String)> = leaf_options
                        .iter()
                        .filter_map(|option| {
                            render_option(&option.value, data.resolved.as_ref())
                                .map(|value| (option.name.clone(), value))
                        })
                        .collect();
                    let mut context = context_for(
                        user,
                        &roles,
                        interaction.guild_id,
                        channel_id,
                        None,
                        &options,
                        None,
                    );
                    context.permissions = permissions;
                    context.member_timeout_until = member_timeout_until;
                    context.member_joined_at = member_joined_at;
                    context.message_attachment_urls = &message_attachment_urls;
                    context.message_embeds = &message_embeds;
                    apply_interaction_install_context(&mut context, &interaction);
                    apply_interaction_channel_context(&mut context, interaction.channel.as_ref());
                    if let Some(author) = message_author {
                        apply_message_author_context(&mut context, author);
                    }
                    let kind = match subcommand {
                        Some(sub) => EventKind::SlashSubcommand {
                            command: &data.name,
                            group,
                            subcommand: sub,
                        },
                        None => EventKind::SlashCommand { name: &data.name },
                    };
                    let label = match (group, subcommand) {
                        (Some(grp), Some(sub)) => format!("/{} {} {}", data.name, grp, sub),
                        (None, Some(sub)) => format!("/{} {}", data.name, sub),
                        _ => format!("/{}", data.name),
                    };
                    run_interaction(
                        bot,
                        program,
                        &interaction,
                        user.id,
                        &Event { kind, context },
                        false,
                        None,
                        &label,
                        "This command is not available anymore.",
                        ack,
                    )
                    .await;
                }
                CommandType::User => {
                    let target_id = data.target_id.map(|id| id.get());
                    let target_mention = target_id.map(|id| format!("<@{id}>"));
                    let target_name =
                        data.target_id
                            .map(|id| id.cast::<UserMarker>())
                            .and_then(|uid| {
                                data.resolved
                                    .as_ref()
                                    .and_then(|res| res.users.get(&uid))
                                    .map(|u| display_name(u).to_owned())
                            });
                    let mut context = context_for(
                        user,
                        &roles,
                        interaction.guild_id,
                        channel_id,
                        None,
                        &[],
                        None,
                    );
                    context.permissions = permissions;
                    context.member_timeout_until = member_timeout_until;
                    context.member_joined_at = member_joined_at;
                    context.message_attachment_urls = &message_attachment_urls;
                    context.message_embeds = &message_embeds;
                    apply_interaction_install_context(&mut context, &interaction);
                    apply_interaction_channel_context(&mut context, interaction.channel.as_ref());
                    if let Some(author) = message_author {
                        apply_message_author_context(&mut context, author);
                    }
                    context.target_id = target_id;
                    context.target_mention = target_mention.as_deref();
                    context.target_name = target_name.as_deref();
                    run_interaction(
                        bot,
                        program,
                        &interaction,
                        user.id,
                        &Event {
                            kind: EventKind::UserCommand { name: &data.name },
                            context,
                        },
                        false,
                        None,
                        &format!("user menu \"{}\"", data.name),
                        "This command is not available anymore.",
                        ack,
                    )
                    .await;
                }
                CommandType::Message => {
                    let target_msg = data
                        .target_id
                        .map(|id| id.cast::<MessageMarker>())
                        .and_then(|mid| data.resolved.as_ref().and_then(|r| r.messages.get(&mid)));
                    let target_id = data.target_id.map(|id| id.get());
                    let target_author_id = target_msg.map(|m| m.author.id.get());
                    let target_name = target_msg.map(|m| display_name(&m.author));
                    let target_content = target_msg.map(|m| m.content.as_str());
                    let target_mention = target_author_id.map(|id| format!("<@{id}>"));
                    let mut context = context_for(
                        user,
                        &roles,
                        interaction.guild_id,
                        channel_id,
                        target_id.and_then(Id::new_checked),
                        &[],
                        None,
                    );
                    context.permissions = permissions;
                    context.member_timeout_until = member_timeout_until;
                    context.member_joined_at = member_joined_at;
                    context.message_attachment_urls = &message_attachment_urls;
                    context.message_embeds = &message_embeds;
                    apply_interaction_install_context(&mut context, &interaction);
                    apply_interaction_channel_context(&mut context, interaction.channel.as_ref());
                    if let Some(author) = message_author {
                        apply_message_author_context(&mut context, author);
                    }
                    context.target_id = target_id;
                    context.target_mention = target_mention.as_deref();
                    context.target_name = target_name;
                    context.target_content = target_content;
                    context.target_author_id = target_author_id;
                    if let Some(message) = target_msg {
                        apply_message_author_context(&mut context, &message.author);
                    }
                    run_interaction(
                        bot,
                        program,
                        &interaction,
                        user.id,
                        &Event {
                            kind: EventKind::MessageCommand { name: &data.name },
                            context,
                        },
                        false,
                        None,
                        &format!("message menu \"{}\"", data.name),
                        "This command is not available anymore.",
                        ack,
                    )
                    .await;
                }
                _ => {}
            }
        }
        (
            InteractionType::ApplicationCommandAutocomplete,
            Some(InteractionData::ApplicationCommand(_)),
        ) => {
            on_autocomplete(bot, program, &interaction).await;
        }
        (InteractionType::MessageComponent, Some(InteractionData::MessageComponent(data))) => {
            let selected = data.values.join(", ");
            let (kind, selected_ref, label, missing) = match data.component_type {
                ComponentType::Button => (
                    EventKind::ButtonClick {
                        id: &data.custom_id,
                    },
                    None,
                    format!("button \"{}\"", data.custom_id),
                    "This button is not available anymore.",
                ),
                ComponentType::TextSelectMenu
                | ComponentType::UserSelectMenu
                | ComponentType::RoleSelectMenu
                | ComponentType::MentionableSelectMenu
                | ComponentType::ChannelSelectMenu => (
                    EventKind::SelectMenu {
                        id: &data.custom_id,
                    },
                    Some(selected.as_str()),
                    format!("select menu \"{}\"", data.custom_id),
                    "This menu is not available anymore.",
                ),
                _ => return,
            };
            let source_message = interaction.message.as_ref().map(|m| (m.channel_id, m.id));
            let mut context = context_for(
                user,
                &roles,
                interaction.guild_id,
                channel_id,
                source_message.map(|(_, id)| id),
                &[],
                selected_ref,
            );
            context.permissions = permissions;
            context.member_timeout_until = member_timeout_until;
            context.member_joined_at = member_joined_at;
            context.message_attachment_urls = &message_attachment_urls;
            context.message_embeds = &message_embeds;
            apply_interaction_channel_context(&mut context, interaction.channel.as_ref());
            if let Some(author) = message_author {
                apply_message_author_context(&mut context, author);
            }
            run_interaction(
                bot,
                program,
                &interaction,
                user.id,
                &Event { kind, context },
                true,
                source_message,
                &label,
                missing,
                ack,
            )
            .await;
        }
        (InteractionType::ModalSubmit, Some(InteractionData::ModalSubmit(data))) => {
            let modal_fields = extract_modal_fields(&data.components);
            let mut context = context_for(
                user,
                &roles,
                interaction.guild_id,
                channel_id,
                interaction.message.as_ref().map(|m| m.id),
                &[],
                None,
            );
            context.permissions = permissions;
            context.member_timeout_until = member_timeout_until;
            context.member_joined_at = member_joined_at;
            context.message_attachment_urls = &message_attachment_urls;
            context.message_embeds = &message_embeds;
            apply_interaction_channel_context(&mut context, interaction.channel.as_ref());
            if let Some(author) = message_author {
                apply_message_author_context(&mut context, author);
            }
            context.modal_fields = &modal_fields;
            run_interaction(
                bot,
                program,
                &interaction,
                user.id,
                &Event {
                    kind: EventKind::ModalSubmit {
                        id: &data.custom_id,
                    },
                    context,
                },
                false,
                None,
                &format!("modal \"{}\"", data.custom_id),
                "This form is not available anymore.",
                ack,
            )
            .await;
        }
        _ => {}
    }
}

fn split_command_options(
    options: &[CommandDataOption],
) -> (Option<&str>, Option<&str>, &[CommandDataOption]) {
    match options.first() {
        Some(CommandDataOption {
            name,
            value: CommandOptionValue::SubCommand(inner),
        }) => (None, Some(name.as_str()), inner.as_slice()),
        Some(CommandDataOption {
            name: group_name,
            value: CommandOptionValue::SubCommandGroup(group_inner),
        }) => match group_inner.first() {
            Some(CommandDataOption {
                name: sub_name,
                value: CommandOptionValue::SubCommand(inner),
            }) => (
                Some(group_name.as_str()),
                Some(sub_name.as_str()),
                inner.as_slice(),
            ),
            _ => (Some(group_name.as_str()), None, options),
        },
        _ => (None, None, options),
    }
}

async fn on_autocomplete(bot: &BotContext, program: &CompiledProgram, interaction: &Interaction) {
    let Some(response) = autocomplete_response(program, interaction) else {
        return;
    };
    if let Err(error) = bot
        .http
        .interaction(bot.application_id)
        .create_response(interaction.id, &interaction.token, &response)
        .await
    {
        tracing::warn!(bot = %bot.id, %error, "failed to answer autocomplete");
    }
}

fn extract_modal_fields(components: &[ModalInteractionComponent]) -> Vec<(String, String)> {
    let mut fields = Vec::new();
    for component in components {
        match component {
            ModalInteractionComponent::ActionRow(row) => {
                fields.extend(extract_modal_fields(&row.components));
            }
            ModalInteractionComponent::Label(label) => {
                fields.extend(extract_modal_fields(std::slice::from_ref(
                    label.component.as_ref(),
                )));
            }
            ModalInteractionComponent::TextInput(input) => {
                fields.push((input.custom_id.clone(), input.value.clone()));
            }
            ModalInteractionComponent::StringSelect(select) => {
                fields.push((select.custom_id.clone(), select.values.join(", ")));
            }
            ModalInteractionComponent::UserSelect(select) => {
                let joined = select
                    .values
                    .iter()
                    .map(|id| id.get().to_string())
                    .collect::<Vec<_>>()
                    .join(", ");
                fields.push((select.custom_id.clone(), joined));
            }
            ModalInteractionComponent::RoleSelect(select) => {
                let joined = select
                    .values
                    .iter()
                    .map(|id| id.get().to_string())
                    .collect::<Vec<_>>()
                    .join(", ");
                fields.push((select.custom_id.clone(), joined));
            }
            ModalInteractionComponent::MentionableSelect(select) => {
                let joined = select
                    .values
                    .iter()
                    .map(|id| id.get().to_string())
                    .collect::<Vec<_>>()
                    .join(", ");
                fields.push((select.custom_id.clone(), joined));
            }
            ModalInteractionComponent::ChannelSelect(select) => {
                let joined = select
                    .values
                    .iter()
                    .map(|id| id.get().to_string())
                    .collect::<Vec<_>>()
                    .join(", ");
                fields.push((select.custom_id.clone(), joined));
            }
            _ => {}
        }
    }
    fields
}

#[allow(clippy::too_many_arguments)]
async fn run_interaction(
    bot: &BotContext,
    program: &CompiledProgram,
    interaction: &Interaction,
    user_id: Id<UserMarker>,
    event: &Event<'_>,
    is_component: bool,
    source_message: Option<(Id<ChannelMarker>, Id<MessageMarker>)>,
    trigger_label: &str,
    missing_notice: &str,
    ack: Option<InteractionAck>,
) {
    let mut reply = Reply::Interaction(InteractionReply {
        id: interaction.id,
        token: &interaction.token,
        is_component,
        source_message,
        original_is_source: false,
        state: ReplyState::Pending,
        ack,
    });
    if bot.held.load(Ordering::Relaxed) {
        reply.finish(bot, Some(HELD_NOTICE)).await;
        return;
    }
    if bot.over_server_limit.load(Ordering::Relaxed) {
        reply.finish(bot, Some(SERVER_LIMIT_NOTICE)).await;
        return;
    }
    let minute = match admit_run(bot) {
        Ok(minute) => minute,
        Err(error) => {
            reply.finish(bot, Some(RATE_LIMIT_NOTICE)).await;
            record_failure(bot, trigger_label, error);
            return;
        }
    };
    let planned = plan(bot, program, event, minute).await;
    let target = Target {
        guild_id: interaction.guild_id,
        user_id: Some(user_id),
    };

    let executions = match planned {
        Ok(executions) => executions,
        Err(error) => {
            reply.finish(bot, Some(FAILURE_NOTICE)).await;
            record_failure(bot, trigger_label, error);
            return;
        }
    };
    let Some(execution) = executions.into_iter().next() else {
        // Discord still shows a command or component from an older message.
        reply.finish(bot, Some(missing_notice)).await;
        return;
    };
    run(bot, execution, target, reply).await;
}

async fn on_member_add(
    bot: &BotContext,
    program: &CompiledProgram,
    guild_id: Id<GuildMarker>,
    member: &Member,
) {
    if member.user.bot {
        return;
    }
    let roles = role_ids(&member.roles);
    let mut context = context_for(&member.user, &roles, Some(guild_id), None, None, &[], None);
    context.member_timeout_until = member
        .communication_disabled_until
        .as_ref()
        .map(|timestamp| timestamp.as_secs());
    context.member_joined_at = member
        .joined_at
        .as_ref()
        .map(|timestamp| timestamp.as_secs());
    let target = Target {
        guild_id: Some(guild_id),
        user_id: Some(member.user.id),
    };
    let event = Event {
        kind: EventKind::MemberJoin,
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "member join",
    )
    .await;
}

async fn on_member_remove(
    bot: &BotContext,
    program: &CompiledProgram,
    guild_id: Id<GuildMarker>,
    user: &User,
) {
    if user.bot {
        return;
    }
    let context = context_for(user, &[], Some(guild_id), None, None, &[], None);
    let target = Target {
        guild_id: Some(guild_id),
        user_id: Some(user.id),
    };
    let event = Event {
        kind: EventKind::MemberLeave,
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "member leave",
    )
    .await;
}

async fn on_member_update(
    bot: &BotContext,
    program: &CompiledProgram,
    member: &twilight_model::gateway::payload::incoming::MemberUpdate,
) {
    if member.user.bot {
        return;
    }
    let roles = role_ids(&member.roles);
    let mut context = context_for(
        &member.user,
        &roles,
        Some(member.guild_id),
        None,
        None,
        &[],
        None,
    );
    context.member_timeout_until = member
        .communication_disabled_until
        .as_ref()
        .map(|timestamp| timestamp.as_secs());
    context.member_joined_at = member
        .joined_at
        .as_ref()
        .map(|timestamp| timestamp.as_secs());
    let target = Target {
        guild_id: Some(member.guild_id),
        user_id: Some(member.user.id),
    };
    let event = Event {
        kind: EventKind::MemberUpdate,
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "member updated",
    )
    .await;
}

async fn on_ban(
    bot: &BotContext,
    program: &CompiledProgram,
    guild_id: Id<GuildMarker>,
    user: &User,
    banned: bool,
) {
    if user.bot {
        return;
    }
    let context = context_for(user, &[], Some(guild_id), None, None, &[], None);
    let target = Target {
        guild_id: Some(guild_id),
        user_id: Some(user.id),
    };
    let event = Event {
        kind: if banned {
            EventKind::MemberBan
        } else {
            EventKind::MemberUnban
        },
        context,
    };
    let label = if banned {
        "member banned"
    } else {
        "member unbanned"
    };
    run_many(bot, program, &event, target, || Reply::Unavailable, label).await;
}

async fn on_message(bot: &BotContext, program: &CompiledProgram, message: &Message) {
    // Ignoring bots also prevents a bot from triggering itself in a loop.
    if message.author.bot || message.guild_id.is_none() {
        return;
    }
    let roles = message
        .member
        .as_ref()
        .map(|member| role_ids(&member.roles))
        .unwrap_or_default();
    let message_attachment_urls: Vec<_> = message
        .attachments
        .iter()
        .map(|attachment| attachment.url.clone())
        .collect();
    let message_embeds = message_embed_values(&message.embeds);
    let mut context = context_for(
        &message.author,
        &roles,
        message.guild_id,
        Some(message.channel_id),
        Some(message.id),
        &[],
        None,
    );
    context.message_content = Some(&message.content);
    apply_message_author_context(&mut context, &message.author);
    context.message_attachment_urls = &message_attachment_urls;
    context.message_embeds = &message_embeds;
    context.member_timeout_until = message
        .member
        .as_ref()
        .and_then(|member| member.communication_disabled_until.as_ref())
        .map(|timestamp| timestamp.as_secs());
    context.member_joined_at = message
        .member
        .as_ref()
        .and_then(|member| member.joined_at.as_ref())
        .map(|timestamp| timestamp.as_secs());
    let target = Target {
        guild_id: message.guild_id,
        user_id: Some(message.author.id),
    };
    let event = Event {
        kind: EventKind::Message {
            content: &message.content,
        },
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Message {
            channel_id: message.channel_id,
            message_id: message.id,
        },
        "message",
    )
    .await;
}

async fn on_message_update(bot: &BotContext, program: &CompiledProgram, message: &Message) {
    if message.author.bot || message.guild_id.is_none() {
        return;
    }
    let roles = message
        .member
        .as_ref()
        .map(|member| role_ids(&member.roles))
        .unwrap_or_default();
    let message_attachment_urls: Vec<_> = message
        .attachments
        .iter()
        .map(|attachment| attachment.url.clone())
        .collect();
    let message_embeds = message_embed_values(&message.embeds);
    let mut context = context_for(
        &message.author,
        &roles,
        message.guild_id,
        Some(message.channel_id),
        Some(message.id),
        &[],
        None,
    );
    context.message_content = Some(&message.content);
    apply_message_author_context(&mut context, &message.author);
    context.message_attachment_urls = &message_attachment_urls;
    context.message_embeds = &message_embeds;
    context.member_timeout_until = message
        .member
        .as_ref()
        .and_then(|member| member.communication_disabled_until.as_ref())
        .map(|timestamp| timestamp.as_secs());
    context.member_joined_at = message
        .member
        .as_ref()
        .and_then(|member| member.joined_at.as_ref())
        .map(|timestamp| timestamp.as_secs());
    let target = Target {
        guild_id: message.guild_id,
        user_id: Some(message.author.id),
    };
    let event = Event {
        kind: EventKind::MessageEdit,
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Message {
            channel_id: message.channel_id,
            message_id: message.id,
        },
        "message edited",
    )
    .await;
}

async fn on_message_delete(
    bot: &BotContext,
    program: &CompiledProgram,
    guild_id: Option<Id<GuildMarker>>,
    channel_id: Id<ChannelMarker>,
    message_id: Id<MessageMarker>,
) {
    if guild_id.is_none() {
        return;
    }
    let context = Context {
        guild_id: guild_id.map(Id::get),
        channel_id: Some(channel_id.get()),
        message_id: Some(message_id.get()),
        ..Context::default()
    };
    let target = Target {
        guild_id,
        user_id: None,
    };
    let event = Event {
        kind: EventKind::MessageDelete,
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "message deleted",
    )
    .await;
}

async fn on_reaction(
    bot: &BotContext,
    program: &CompiledProgram,
    reaction: &GatewayReaction,
    added: bool,
) {
    let Some(guild_id) = reaction.guild_id else {
        return;
    };
    if bot.bot_user_id.get() == Some(&reaction.user_id)
        || reaction
            .member
            .as_ref()
            .is_some_and(|member| member.user.bot)
    {
        return;
    }
    let roles = reaction
        .member
        .as_ref()
        .map(|member| role_ids(&member.roles))
        .unwrap_or_default();
    let user_name = reaction
        .member
        .as_ref()
        .map(|member| display_name(&member.user));
    let user_avatar = reaction
        .member
        .as_ref()
        .map(|member| Cow::Owned(user_avatar_url(&member.user)));
    let user_tag = reaction
        .member
        .as_ref()
        .map(|member| Cow::Owned(user_tag(&member.user)));
    let (event_emoji, rendered_emoji, reaction_emoji_name, reaction_emoji_id) =
        reaction_emoji(&reaction.emoji);
    let context = Context {
        user_id: Some(reaction.user_id.get()),
        user_name,
        user_tag,
        user_avatar,
        member_timeout_until: reaction
            .member
            .as_ref()
            .and_then(|member| member.communication_disabled_until.as_ref())
            .map(|timestamp| timestamp.as_secs()),
        member_joined_at: reaction
            .member
            .as_ref()
            .and_then(|member| member.joined_at.as_ref())
            .map(|timestamp| timestamp.as_secs()),
        roles: &roles,
        guild_id: Some(guild_id.get()),
        channel_id: Some(reaction.channel_id.get()),
        message_id: Some(reaction.message_id.get()),
        emoji: Some(&rendered_emoji),
        reaction_emoji_name,
        reaction_emoji_id,
        ..Context::default()
    };
    let target = Target {
        guild_id: Some(guild_id),
        user_id: Some(reaction.user_id),
    };
    let message_id = reaction.message_id.get();
    let kind = if added {
        EventKind::ReactionAdd {
            emoji: event_emoji,
            message_id,
        }
    } else {
        EventKind::ReactionRemove {
            emoji: event_emoji,
            message_id,
        }
    };
    let event = Event { kind, context };
    let trigger_label = if added {
        "reaction added"
    } else {
        "reaction removed"
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Message {
            channel_id: reaction.channel_id,
            message_id: reaction.message_id,
        },
        trigger_label,
    )
    .await;
}

async fn on_thread_create(
    bot: &BotContext,
    program: &CompiledProgram,
    thread: &twilight_model::channel::Channel,
) {
    if thread.guild_id.is_none() || thread.newly_created != Some(true) {
        return;
    }
    let context = Context {
        user_id: thread.owner_id.map(Id::get),
        guild_id: thread.guild_id.map(Id::get),
        channel_id: Some(thread.id.get()),
        thread_name: thread.name.as_deref(),
        ..Context::default()
    };
    let target = Target {
        guild_id: thread.guild_id,
        user_id: thread.owner_id,
    };
    let event = Event {
        kind: EventKind::ThreadCreate,
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "thread created",
    )
    .await;
}

async fn on_channel_event(
    bot: &BotContext,
    program: &CompiledProgram,
    channel: &twilight_model::channel::Channel,
    kind: EventKind<'_>,
    trigger_name: &'static str,
) {
    let Some(guild_id) = channel.guild_id else {
        return;
    };
    let context = Context {
        guild_id: Some(guild_id.get()),
        channel_id: Some(channel.id.get()),
        channel_name: channel.name.as_deref(),
        channel_kind: Some(channel.kind.name()),
        channel_topic: channel.topic.as_deref(),
        channel_parent_id: channel.parent_id.map(Id::get),
        channel_nsfw: channel.nsfw,
        ..Context::default()
    };
    let target = Target {
        guild_id: Some(guild_id),
        user_id: None,
    };
    let event = Event { kind, context };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        trigger_name,
    )
    .await;
}

async fn on_role_event(
    bot: &BotContext,
    program: &CompiledProgram,
    guild_id: Id<GuildMarker>,
    role_id: Id<RoleMarker>,
    role_name: Option<&str>,
    kind: EventKind<'_>,
    trigger_name: &'static str,
) {
    let context = Context {
        guild_id: Some(guild_id.get()),
        role_id: Some(role_id.get()),
        role_name,
        ..Context::default()
    };
    let target = Target {
        guild_id: Some(guild_id),
        user_id: None,
    };
    let event = Event { kind, context };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        trigger_name,
    )
    .await;
}

async fn on_invite_create(
    bot: &BotContext,
    program: &CompiledProgram,
    invite: &twilight_model::gateway::payload::incoming::InviteCreate,
) {
    let context = Context {
        user_id: invite.inviter.as_ref().map(|u| u.id.get()),
        user_name: invite.inviter.as_ref().map(display_name),
        user_tag: invite
            .inviter
            .as_ref()
            .map(|user| Cow::Owned(user_tag(user))),
        user_avatar: invite
            .inviter
            .as_ref()
            .map(|user| Cow::Owned(user_avatar_url(user))),
        guild_id: Some(invite.guild_id.get()),
        channel_id: Some(invite.channel_id.get()),
        invite_code: Some(&invite.code),
        ..Context::default()
    };
    let target = Target {
        guild_id: Some(invite.guild_id),
        user_id: invite.inviter.as_ref().map(|u| u.id),
    };
    let event = Event {
        kind: EventKind::InviteCreate,
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "invite created",
    )
    .await;
}

async fn on_invite_delete(
    bot: &BotContext,
    program: &CompiledProgram,
    invite: &twilight_model::gateway::payload::incoming::InviteDelete,
) {
    let context = Context {
        guild_id: Some(invite.guild_id.get()),
        channel_id: Some(invite.channel_id.get()),
        invite_code: Some(&invite.code),
        ..Context::default()
    };
    let target = Target {
        guild_id: Some(invite.guild_id),
        user_id: None,
    };
    let event = Event {
        kind: EventKind::InviteDelete,
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "invite deleted",
    )
    .await;
}

async fn on_scheduled_event(
    bot: &BotContext,
    program: &CompiledProgram,
    scheduled_event: &twilight_model::guild::scheduled_event::GuildScheduledEvent,
    kind: ScheduledEventKind,
) {
    let user_id = scheduled_event.creator_id;
    let context = Context {
        user_id: user_id.map(Id::get),
        user_name: scheduled_event.creator.as_ref().map(display_name),
        user_tag: scheduled_event
            .creator
            .as_ref()
            .map(|user| Cow::Owned(user_tag(user))),
        user_avatar: scheduled_event
            .creator
            .as_ref()
            .map(|user| Cow::Owned(user_avatar_url(user))),
        guild_id: Some(scheduled_event.guild_id.get()),
        channel_id: scheduled_event.channel_id.map(Id::get),
        scheduled_event_id: Some(scheduled_event.id.get()),
        scheduled_event_name: Some(&scheduled_event.name),
        scheduled_event_description: scheduled_event.description.as_deref(),
        ..Context::default()
    };
    let target = Target {
        guild_id: Some(scheduled_event.guild_id),
        user_id,
    };
    let event = Event {
        kind: EventKind::GuildScheduledEvent { kind },
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "scheduled event changed",
    )
    .await;
}

async fn on_scheduled_event_subscription(
    bot: &BotContext,
    program: &CompiledProgram,
    guild_id: Id<GuildMarker>,
    scheduled_event_id: Id<twilight_model::id::marker::ScheduledEventMarker>,
    user_id: Id<UserMarker>,
    kind: ScheduledEventKind,
) {
    if bot.bot_user_id.get() == Some(&user_id) {
        return;
    }
    let context = Context {
        user_id: Some(user_id.get()),
        guild_id: Some(guild_id.get()),
        scheduled_event_id: Some(scheduled_event_id.get()),
        ..Context::default()
    };
    let event = Event {
        kind: EventKind::GuildScheduledEvent { kind },
        context,
    };
    run_many(
        bot,
        program,
        &event,
        Target {
            guild_id: Some(guild_id),
            user_id: Some(user_id),
        },
        || Reply::Unavailable,
        "scheduled event subscription changed",
    )
    .await;
}

async fn on_audit_log_entry_create(
    bot: &BotContext,
    program: &CompiledProgram,
    entry: &twilight_model::guild::audit_log::AuditLogEntry,
) {
    let action_label = format!("{:?}", entry.action_type);
    let target_id_label = entry.target_id.map(|id| id.get().to_string());
    let context = Context {
        user_id: entry.user_id.map(Id::get),
        guild_id: entry.guild_id.map(Id::get),
        audit_action: Some(&action_label),
        audit_target_id: target_id_label.as_deref(),
        audit_reason: entry.reason.as_deref(),
        ..Context::default()
    };
    let target = Target {
        guild_id: entry.guild_id,
        user_id: entry.user_id,
    };
    let event = Event {
        kind: EventKind::AuditLogEntryCreate,
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "audit log entry created",
    )
    .await;
}

async fn on_stage_instance_event(
    bot: &BotContext,
    program: &CompiledProgram,
    stage: &twilight_model::channel::StageInstance,
    kind: StageEventKind,
) {
    let context = Context {
        guild_id: Some(stage.guild_id.get()),
        channel_id: Some(stage.channel_id.get()),
        stage_topic: Some(&stage.topic),
        ..Context::default()
    };
    let target = Target {
        guild_id: Some(stage.guild_id),
        user_id: None,
    };
    let event = Event {
        kind: EventKind::StageInstanceEvent { kind },
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "stage instance changed",
    )
    .await;
}

async fn on_webhooks_update(
    bot: &BotContext,
    program: &CompiledProgram,
    guild_id: Id<GuildMarker>,
    channel_id: Id<ChannelMarker>,
) {
    let context = Context {
        guild_id: Some(guild_id.get()),
        channel_id: Some(channel_id.get()),
        ..Context::default()
    };
    let target = Target {
        guild_id: Some(guild_id),
        user_id: None,
    };
    let event = Event {
        kind: EventKind::WebhooksUpdate,
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "webhooks updated",
    )
    .await;
}

async fn on_guild_expressions_update(
    bot: &BotContext,
    program: &CompiledProgram,
    guild_id: Id<GuildMarker>,
    kind: ExpressionEventKind,
    count: usize,
) {
    let context = Context {
        guild_id: Some(guild_id.get()),
        expression_count: Some(count),
        ..Context::default()
    };
    let target = Target {
        guild_id: Some(guild_id),
        user_id: None,
    };
    let event = Event {
        kind: EventKind::GuildExpressionsUpdate { kind },
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "server expressions updated",
    )
    .await;
}

async fn on_automod_execution(
    bot: &BotContext,
    program: &CompiledProgram,
    exec: &twilight_model::gateway::payload::incoming::AutoModerationActionExecution,
) {
    let context = Context {
        user_id: Some(exec.user_id.get()),
        guild_id: Some(exec.guild_id.get()),
        channel_id: exec.channel_id.map(Id::get),
        message_id: exec.message_id.map(Id::get),
        automod_rule_id: Some(exec.rule_id.get()),
        automod_keyword: exec.matched_keyword.as_deref(),
        automod_content: Some(&exec.content),
        ..Context::default()
    };
    let target = Target {
        guild_id: Some(exec.guild_id),
        user_id: Some(exec.user_id),
    };
    let event = Event {
        kind: EventKind::AutoModExecution {
            rule_id: exec.rule_id.get(),
        },
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "AutoMod execution",
    )
    .await;
}

#[expect(
    clippy::too_many_arguments,
    reason = "gateway poll vote payload fields"
)]
async fn on_poll_vote(
    bot: &BotContext,
    program: &CompiledProgram,
    guild_id: Option<Id<GuildMarker>>,
    channel_id: Id<ChannelMarker>,
    message_id: Id<MessageMarker>,
    user_id: Id<UserMarker>,
    answer_id: u8,
    added: bool,
) {
    if guild_id.is_none() || bot.bot_user_id.get() == Some(&user_id) {
        return;
    }
    let context = Context {
        user_id: Some(user_id.get()),
        guild_id: guild_id.map(Id::get),
        channel_id: Some(channel_id.get()),
        message_id: Some(message_id.get()),
        poll_answer_id: Some(answer_id),
        ..Context::default()
    };
    let target = Target {
        guild_id,
        user_id: Some(user_id),
    };
    let (kind, trigger_name) = if added {
        (EventKind::PollVoteAdd, "poll vote added")
    } else {
        (EventKind::PollVoteRemove, "poll vote removed")
    };
    let event = Event { kind, context };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        trigger_name,
    )
    .await;
}

async fn on_voice_state_update(
    bot: &BotContext,
    program: &CompiledProgram,
    voice: &twilight_model::voice::VoiceState,
) {
    let Some(guild_id) = voice.guild_id else {
        return;
    };
    if voice.member.as_ref().is_some_and(|m| m.user.bot) {
        return;
    }
    let roles = voice
        .member
        .as_ref()
        .map(|member| role_ids(&member.roles))
        .unwrap_or_default();
    let user_name = voice.member.as_ref().map(|m| display_name(&m.user));
    let user_avatar = voice
        .member
        .as_ref()
        .map(|member| Cow::Owned(user_avatar_url(&member.user)));
    let user_tag = voice
        .member
        .as_ref()
        .map(|member| Cow::Owned(user_tag(&member.user)));
    let context = Context {
        user_id: Some(voice.user_id.get()),
        user_name,
        user_tag,
        user_avatar,
        member_timeout_until: voice
            .member
            .as_ref()
            .and_then(|member| member.communication_disabled_until.as_ref())
            .map(|timestamp| timestamp.as_secs()),
        member_joined_at: voice
            .member
            .as_ref()
            .and_then(|member| member.joined_at.as_ref())
            .map(|timestamp| timestamp.as_secs()),
        roles: &roles,
        guild_id: Some(guild_id.get()),
        channel_id: voice.channel_id.map(Id::get),
        ..Context::default()
    };
    let target = Target {
        guild_id: Some(guild_id),
        user_id: Some(voice.user_id),
    };
    let event = Event {
        kind: EventKind::VoiceStateUpdate,
        context,
    };
    run_many(
        bot,
        program,
        &event,
        target,
        || Reply::Unavailable,
        "voice state update",
    )
    .await;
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

const FAILURE_NOTICE: &str = "Something went wrong while running this command.";
const MAX_HTTP_RESPONSE_HEADERS: usize = 50;
const MAX_HTTP_RESPONSE_HEADER_LEN: usize = 1_000;
const MAX_HTTP_REQUEST_URL_LEN: usize = 8_192;
// Keep this in sync with the program planner's `MAX_HTTP_BODY_LEN`: templates are bounded when
// planned, but `{secret:name}` expands only immediately before the request is sent.
const MAX_HTTP_REQUEST_BODY_LEN: usize = 4_000;
const HELD_NOTICE: &str =
    "This bot is paused on Disblock for now. Its owner can see why in the dashboard.";
const RATE_LIMIT_NOTICE: &str =
    "This bot is receiving too many requests right now. Try again in a minute.";
const SERVER_LIMIT_NOTICE: &str =
    "This bot is in more servers than its plan allows. Its owner can upgrade it on Disblock.";

/// Decrypts reusable bot secrets only for the names referenced in an outbound HTTP header or
/// body. It is intentionally not part of `Context` or `Execution`: the program planner, saved
/// versions, trace log, and Discord effects therefore never receive plaintext.
#[derive(Default)]
struct SecretResolver {
    values: BTreeMap<String, String>,
}

impl SecretResolver {
    async fn for_effects(bot: &BotContext, effects: &[Effect]) -> Result<Self, String> {
        let names = secret_names_for_effects(effects)?;
        if names.is_empty() {
            return Ok(Self::default());
        }

        let names: Vec<String> = names.into_iter().collect();
        let rows = sqlx::query!(
            "SELECT name, secret_nonce, secret_ciphertext
             FROM bot_secrets
             WHERE bot_id = $1 AND name = ANY($2)",
            bot.id,
            &names,
        )
        .fetch_all(&bot.db)
        .await
        .map_err(|error| {
            tracing::error!(bot = %bot.id, %error, "could not load HTTP secrets");
            "could not load a configured secret".to_owned()
        })?;

        let mut values = BTreeMap::new();
        for row in rows {
            let (name, nonce, ciphertext) = (row.name, row.secret_nonce, row.secret_ciphertext);
            let secret = bot
                .cipher
                .open_bot_secret(bot.id, &name, &nonce, &ciphertext)
                .map_err(|error| {
                    tracing::error!(bot = %bot.id, secret = %name, %error, "could not decrypt HTTP secret");
                    "could not decrypt a configured secret".to_owned()
                })?;
            values.insert(name, secret);
        }
        Ok(Self { values })
    }

    fn render(&self, template: &str) -> Result<String, String> {
        let mut output = String::with_capacity(template.len());
        let mut remaining = template;
        while let Some(start) = remaining.find("{secret:") {
            output.push_str(&remaining[..start]);
            let placeholder = &remaining[start + "{secret:".len()..];
            let Some(end) = placeholder.find('}') else {
                return Err("secret placeholder is missing its closing }".to_owned());
            };
            let name = &placeholder[..end];
            if !is_secret_name(name) {
                return Err("secret placeholder has an invalid name".to_owned());
            }
            let value = self
                .values
                .get(name)
                .ok_or_else(|| format!("secret `{name}` is not configured"))?;
            output.push_str(value);
            remaining = &placeholder[end + 1..];
        }
        output.push_str(remaining);
        Ok(output)
    }

    fn render_header(&self, name: &str, value: &str) -> Result<String, String> {
        // The planner turns Basic credentials into an Authorization header before this runtime
        // sees them. Decode that one transport representation, resolve the placeholder, then
        // encode it again so `{secret:name}` works for both Bearer and Basic auth blocks.
        if let Some(credentials) = basic_authorization_credentials(name, value)
            && credentials.contains("{secret:")
        {
            return Ok(format!(
                "Basic {}",
                BASE64.encode(self.render(&credentials)?)
            ));
        }
        self.render(value)
    }

    fn redact(&self, text: &str) -> String {
        let mut redacted = text.to_owned();
        let mut values: Vec<&str> = self.values.values().map(String::as_str).collect();
        values.sort_unstable_by_key(|value| std::cmp::Reverse(value.len()));
        for value in values {
            redacted = redacted.replace(value, "[secret redacted]");
        }
        // Even a configuration error should not carry an unresolved template into an
        // execution log, because it advertises a secret name unnecessarily.
        while let Some(start) = redacted.find("{secret:") {
            let Some(end) = redacted[start..].find('}') else {
                redacted.replace_range(start.., "[secret redacted]");
                break;
            };
            redacted.replace_range(start..start + end + 1, "[secret redacted]");
        }
        redacted
    }
}

/// Secret interpolation deliberately excludes URLs and query values. Both can be copied into
/// network, proxy, and request-error logs outside our redaction boundary. Authentication is
/// already compiled into an `Authorization` header, so headers cover Bearer and Basic auth.
fn secret_names_for_effects(effects: &[Effect]) -> Result<BTreeSet<String>, String> {
    let mut names = BTreeSet::new();
    for effect in effects {
        collect_effect_secret_names(effect, &mut names)?;
    }
    Ok(names)
}

fn collect_effect_secret_names(
    effect: &Effect,
    names: &mut BTreeSet<String>,
) -> Result<(), String> {
    match effect {
        Effect::HttpRequest {
            url,
            query,
            headers,
            body,
            ..
        } => {
            if url.contains("{secret:") || query.iter().any(|(_, value)| value.contains("{secret:"))
            {
                return Err(
                    "secrets may only be used in HTTP headers or bodies, never URLs or query parameters"
                        .to_owned(),
                );
            }
            for (name, value) in headers {
                collect_header_secret_names(name, value, names)?;
            }
            if let Some(body) = body {
                collect_template_secret_names(body, names)?;
            }
            Ok(())
        }
        Effect::MeasureDuration { effects, .. } | Effect::Parallel { effects } => {
            for effect in effects {
                collect_effect_secret_names(effect, names)?;
            }
            Ok(())
        }
        Effect::Retry { effect, .. } | Effect::ActionTimeout { effect, .. } => {
            collect_effect_secret_names(effect, names)
        }
        _ => Ok(()),
    }
}

fn collect_header_secret_names(
    name: &str,
    value: &str,
    names: &mut BTreeSet<String>,
) -> Result<(), String> {
    if let Some(credentials) = basic_authorization_credentials(name, value)
        && credentials.contains("{secret:")
    {
        return collect_template_secret_names(&credentials, names);
    }
    collect_template_secret_names(value, names)
}

fn basic_authorization_credentials(name: &str, value: &str) -> Option<String> {
    if !name.eq_ignore_ascii_case("authorization") {
        return None;
    }
    let encoded = value.strip_prefix("Basic ")?;
    let decoded = BASE64.decode(encoded).ok()?;
    String::from_utf8(decoded).ok()
}

fn collect_template_secret_names(
    template: &str,
    names: &mut BTreeSet<String>,
) -> Result<(), String> {
    let mut remaining = template;
    while let Some(start) = remaining.find("{secret:") {
        let placeholder = &remaining[start + "{secret:".len()..];
        let Some(end) = placeholder.find('}') else {
            return Err("secret placeholder is missing its closing }".to_owned());
        };
        let name = &placeholder[..end];
        if !is_secret_name(name) {
            return Err("secret placeholder has an invalid name".to_owned());
        }
        names.insert(name.to_owned());
        remaining = &placeholder[end + 1..];
    }
    Ok(())
}

fn is_secret_name(name: &str) -> bool {
    let mut bytes = name.bytes();
    matches!(bytes.next(), Some(first) if first.is_ascii_lowercase())
        && name.len() <= 64
        && bytes.all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_')
}

async fn run(bot: &BotContext, execution: Execution, target: Target, reply: Reply<'_>) {
    let _ = run_with_webhook(bot, execution, target, reply, None).await;
}

async fn run_with_webhook(
    bot: &BotContext,
    execution: Execution,
    target: Target,
    mut reply: Reply<'_>,
    webhook_tx: Option<tokio::sync::oneshot::Sender<Result<WebhookHttpResponse, Option<String>>>>,
) -> Option<String> {
    let started = Instant::now();
    let mut error = save_writes(bot, &execution, target).await.err();
    let mut webhook_tx = webhook_tx;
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
        let mut created = RunCreatedState {
            webhook_tx: tx,
            ..RunCreatedState::default()
        };
        for effect in &execution.effects {
            if let Err(message) =
                perform(bot, effect, target, &mut reply, &mut created, &secrets).await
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
                .map(|reason| secrets.redact(&format!("stopped: {reason}")));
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
                .map(|reason| secrets.redact(&format!("stopped: {reason}")));
        }
    }

    reply
        .finish(bot, error.as_ref().map(|_| FAILURE_NOTICE))
        .await;

    bot.log.record(Record {
        bot_id: bot.id,
        trigger: execution.trigger,
        error: error.clone(),
        duration: started.elapsed(),
    });
    error
}

/// Saved before the effects run, so a slow effect cannot hold stale values.
async fn save_writes(
    bot: &BotContext,
    execution: &Execution,
    target: Target,
) -> Result<(), String> {
    if execution.writes.is_empty() {
        return Ok(());
    }
    variables::save(
        &bot.db,
        bot.id,
        target.guild_id.map(Id::get),
        target.user_id.map(Id::get),
        &execution.writes,
    )
    .await
    .map_err(|error| {
        tracing::error!(bot = %bot.id, %error, "failed to save variables");
        "could not save variables".to_owned()
    })
}

#[derive(Clone, Default)]
struct HttpResponseState {
    status: u16,
    ok: bool,
    body: String,
    json: Option<serde_json::Value>,
    headers: Vec<(String, String)>,
}

#[derive(Default)]
struct RunCreatedState {
    channel: Option<Id<ChannelMarker>>,
    role: Option<Id<RoleMarker>>,
    emoji: Option<Id<EmojiMarker>>,
    sticker: Option<Id<StickerMarker>>,
    invite_code: Option<String>,
    scheduled_event: Option<Id<ScheduledEventMarker>>,
    webhook: Option<(Id<WebhookMarker>, Option<String>)>,
    task: Option<uuid::Uuid>,
    http_response: Option<HttpResponseState>,
    discord_read: Option<serde_json::Value>,
    webhook_tx: Option<tokio::sync::oneshot::Sender<WebhookHttpResponse>>,
}

async fn perform(
    bot: &BotContext,
    effect: &Effect,
    target: Target,
    reply: &mut Reply<'_>,
    created_state: &mut RunCreatedState,
    secrets: &SecretResolver,
) -> Result<(), String> {
    let http = &bot.http;
    let guild_id = || {
        target
            .guild_id
            .ok_or_else(|| "this action can only be used inside a server".to_owned())
    };
    let member_target = || {
        target
            .user_id
            .ok_or("roles can only be changed for a member")
    };
    let created_channel = created_state.channel;
    let created_role = created_state.role;

    match effect {
        Effect::DeferInteraction { .. } => {
            if matches!(reply, Reply::Interaction(_)) {
                Ok(())
            } else {
                Err("deferring needs an interaction trigger".to_owned())
            }
        }
        Effect::Reply { message, ephemeral } => {
            let message = finish_message(bot, message, created_state);
            reply.send(bot, &message, *ephemeral).await
        }
        Effect::FollowupInteraction { message, ephemeral } => {
            let message = apply_created_placeholders(message, created_state);
            reply.followup(bot, &message, *ephemeral).await
        }
        Effect::ScheduleTask {
            timestamp,
            event_name,
            payload,
            result_scope,
            result_name,
        } => {
            let task_id = tasks::schedule(&bot.db, bot.id, *timestamp, event_name, payload.clone())
                .await
                .map_err(|error| format!("could not schedule task: {error}"))?;
            let write = VariableWrite {
                scope: *result_scope,
                name: result_name.clone(),
                value: Some(Value::Text(task_id.to_string())),
                expires_at: None,
            };
            if let Err(error) = variables::save(
                &bot.db,
                bot.id,
                target.guild_id.map(Id::get),
                target.user_id.map(Id::get),
                &[write],
            )
            .await
            {
                let _ = tasks::cancel(&bot.db, bot.id, task_id).await;
                return Err(format!("could not save task ID: {error}"));
            }
            created_state.task = Some(task_id);
            Ok(())
        }
        Effect::CancelTask { task_id } => {
            let task_id = match task_id {
                TaskTarget::Id(id) => {
                    uuid::Uuid::parse_str(id).map_err(|_| "task ID must be a UUID".to_owned())?
                }
                TaskTarget::LastCreated => created_state
                    .task
                    .ok_or_else(|| "no dynamic task was created earlier in this run".to_owned())?,
            };
            tasks::cancel(&bot.db, bot.id, task_id)
                .await
                .map_err(|error| format!("could not cancel task: {error}"))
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
                bot_id: bot.id,
                scope: *scope,
                scope_id,
                key,
                seconds: *seconds,
                event_name,
                payload: payload.clone(),
            },
        )
        .await
        .map_err(|error| format!("could not debounce task: {error}")),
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
                if let Err(error) =
                    Box::pin(perform(bot, nested, target, reply, created_state, secrets)).await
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
        Effect::Parallel { effects } => perform_parallel(bot, effects, target, secrets).await,
        Effect::Retry {
            attempts,
            backoff_seconds,
            effect,
        } => {
            let mut last_error = None;
            for attempt in 0..*attempts {
                match Box::pin(perform(bot, effect, target, reply, created_state, secrets)).await {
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
            Err(last_error.unwrap_or_else(|| "retry did not run".to_owned()))
        }
        Effect::ActionTimeout { seconds, effect } => {
            match tokio::time::timeout(
                Duration::from_secs(u64::from(*seconds)),
                Box::pin(perform(bot, effect, target, reply, created_state, secrets)),
            )
            .await
            {
                Ok(result) => result,
                Err(_) => Err(format!("action timed out after {seconds} seconds")),
            }
        }
        Effect::IncrementMetric { name, by } => metrics::increment(&bot.db, bot.id, name, *by)
            .await
            .map_err(|error| format!("could not increment metric: {error}")),
        Effect::NotifyOwner { message } => {
            let owner_id = sqlx::query_scalar!(
                "SELECT u.discord_id FROM users u JOIN bots b ON b.owner_id = u.id WHERE b.id = $1",
                bot.id,
            )
            .fetch_optional(&bot.db)
            .await
            .map_err(|error| format!("could not find bot owner: {error}"))?;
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
            send_channel_message(http, channel_id, &message, *reply_to_message_id).await
        }
        Effect::SendTemporaryMessage {
            channel_id,
            message,
            delete_after_seconds,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message = apply_created_placeholders(message, created_state);
            send_temporary_channel_message(&bot.http, channel_id, &message, *delete_after_seconds)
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
            let message_id = Id::new_checked(*message_id).ok_or("invalid message ID")?;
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
            let message = apply_created_placeholders(message, created_state);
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
                return Err("starting a thread from a message needs a message trigger".to_owned());
            };
            let mut req = http.create_thread_from_message(channel_id, message_id, name);
            if let Some(archive) = auto_archive_duration(*auto_archive_minutes) {
                req = req.auto_archive_duration(archive);
            }
            req.await
                .map(drop)
                .map_err(|error| describe(&error, "create the thread"))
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
                .map_err(|error| describe(&error, "create the thread"))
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
        Effect::DeleteChannel { channel_id, reason } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let mut request = http.delete_channel(channel_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "delete the channel"))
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
            let mut embeds = Cow::Borrowed(embeds.as_slice());
            if bot.watermarks() && !embeds.is_empty() {
                bot.watermark(embeds.to_mut());
            }
            let built_embeds = embeds
                .iter()
                .map(build_embed)
                .collect::<Result<Vec<_>, _>>()?;
            let mut msg = http.create_forum_thread(channel_id, title).message();
            if let Some(content) = content.as_deref() {
                msg = msg.content(content);
            }
            if !built_embeds.is_empty() {
                msg = msg.embeds(&built_embeds);
            }
            msg.await
                .map(drop)
                .map_err(|error| describe(&error, "create the forum post"))
        }
        Effect::JoinThread { thread_id } => {
            let thread_id = resolve_channel_target(*thread_id, created_channel)?;
            http.join_thread(thread_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, "join the thread"))
        }
        Effect::AddThreadMember {
            thread_id,
            member_id,
        } => {
            let thread_id = resolve_channel_target(*thread_id, created_channel)?;
            let member_id = Id::new_checked(*member_id).ok_or("invalid member ID")?;
            http.add_thread_member(thread_id, member_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, "add the member to the thread"))
        }
        Effect::RemoveThreadMember {
            thread_id,
            member_id,
        } => {
            let thread_id = resolve_channel_target(*thread_id, created_channel)?;
            let member_id = Id::new_checked(*member_id).ok_or("invalid member ID")?;
            http.remove_thread_member(thread_id, member_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, "remove the member from the thread"))
        }
        Effect::PinMessage {
            channel_id,
            message_id,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id).ok_or("invalid message ID")?;
            http.create_pin(channel_id, message_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, "pin the message"))
        }
        Effect::UnpinMessage {
            channel_id,
            message_id,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id).ok_or("invalid message ID")?;
            http.delete_pin(channel_id, message_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, "unpin the message"))
        }
        Effect::PublishMessage {
            channel_id,
            message_id,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id).ok_or("invalid message ID")?;
            http.crosspost_message(channel_id, message_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, "publish the announcement"))
        }
        Effect::BulkDeleteMessages { channel_id, count } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            perform_bulk_delete(http, channel_id, *count).await
        }
        Effect::AddRole { role_id } => {
            let role_id = Id::new_checked(*role_id).ok_or("invalid role ID")?;
            http.add_guild_member_role(guild_id()?, member_target()?, role_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, "add the role"))
        }
        Effect::RemoveRole { role_id } => {
            let role_id = Id::new_checked(*role_id).ok_or("invalid role ID")?;
            http.remove_guild_member_role(guild_id()?, member_target()?, role_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, "remove the role"))
        }
        Effect::Timeout {
            member_id,
            seconds,
            reason,
        } => perform_timeout(http, guild_id()?, *member_id, *seconds, reason.as_deref()).await,
        Effect::Kick { member_id, reason } => {
            let member_id = Id::new_checked(*member_id).ok_or("invalid member ID")?;
            let mut request = http.remove_guild_member(guild_id()?, member_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "kick the member"))
        }
        Effect::Ban { member_id, reason } => {
            let member_id = Id::new_checked(*member_id).ok_or("invalid member ID")?;
            let mut request = http.create_ban(guild_id()?, member_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "ban the member"))
        }
        Effect::Unban { user_id, reason } => {
            let user_id = Id::new_checked(*user_id).ok_or("invalid user ID")?;
            let mut request = http.delete_ban(guild_id()?, user_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "unban the user"))
        }
        Effect::RemoveTimeout { member_id, reason } => {
            let member_id = Id::new_checked(*member_id).ok_or("invalid member ID")?;
            let mut request = http
                .update_guild_member(guild_id()?, member_id)
                .communication_disabled_until(None);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "remove the timeout"))
        }
        Effect::SetNickname {
            member_id,
            nickname,
            reason,
        } => {
            let member_id = Id::new_checked(*member_id).ok_or("invalid member ID")?;
            let mut request = http
                .update_guild_member(guild_id()?, member_id)
                .nick(nickname.as_deref());
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "update the member nickname"))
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
                .map_err(|error| describe(&error, "update the server"))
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
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "update the server widget"))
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
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "update the server rules channel"))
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
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "update the server public updates channel"))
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
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "update the server system channel"))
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
                .map_err(|error| describe(&error, "delete the role"))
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
                .map_err(|error| describe(&error, "create the server sticker"))?
                .model()
                .await
                .map_err(|error| format!("could not read created server sticker: {error}"))?;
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
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "update the server sticker"))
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
                .map_err(|error| describe(&error, "create the server emoji"))?
                .model()
                .await
                .map_err(|error| format!("could not read created server emoji: {error}"))?;
            created_state.emoji = Some(emoji.id);
            Ok(())
        }
        Effect::DeleteGuildEmoji { emoji_id, reason } => {
            let emoji_id = resolve_emoji_target(*emoji_id, created_state.emoji)?;
            let mut request = http.delete_emoji(guild_id()?, emoji_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "delete the server emoji"))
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
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "update the server emoji"))
        }
        Effect::DeleteGuildSticker { sticker_id, reason } => {
            let sticker_id = resolve_sticker_target(*sticker_id, created_state.sticker)?;
            let mut request = http.delete_guild_sticker(guild_id()?, sticker_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "delete the server sticker"))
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
            let rule_id = Id::new_checked(*rule_id).ok_or("invalid AutoMod rule ID")?;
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
            let rule_id = Id::new_checked(*rule_id).ok_or("invalid AutoMod rule ID")?;
            let mut request = http.delete_auto_moderation_rule(guild_id()?, rule_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "delete the AutoMod rule"))
        }
        Effect::DeleteMessage => {
            let Reply::Message {
                channel_id,
                message_id,
            } = *reply
            else {
                return Err("deleting a message needs a message trigger".to_owned());
            };
            http.delete_message(channel_id, message_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, "delete the message"))
        }
        Effect::DeleteMessageById {
            channel_id,
            message_id,
            reason,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id).ok_or("invalid message ID")?;
            let mut request = http.delete_message(channel_id, message_id);
            if let Some(reason) = reason {
                request = request.reason(reason);
            }
            request
                .await
                .map(drop)
                .map_err(|error| describe(&error, "delete the message"))
        }
        Effect::EditMessage {
            channel_id,
            message_id,
            message,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id).ok_or("invalid message ID")?;
            let message = finish_message(bot, message, created_state);
            perform_edit_message(http, channel_id, message_id, &message).await
        }
        Effect::ClearReactions {
            channel_id,
            message_id,
            emoji,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id).ok_or("invalid message ID")?;
            perform_clear_reactions(http, channel_id, message_id, emoji.as_ref()).await
        }
        Effect::RemoveUserReaction {
            channel_id,
            message_id,
            user_id,
            emoji,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id).ok_or("invalid message ID")?;
            let user_id = Id::new_checked(*user_id).ok_or("invalid user ID")?;
            perform_remove_user_reaction(http, channel_id, message_id, user_id, emoji).await
        }
        Effect::EndPoll {
            channel_id,
            message_id,
        } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let message_id = Id::new_checked(*message_id).ok_or("invalid message ID")?;
            http.end_poll(channel_id, message_id)
                .await
                .map(drop)
                .map_err(|error| describe(&error, "end the poll"))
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
                .map_err(|error| describe(&error, "delete the invite"))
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
                    describe(&error, "delete the scheduled event")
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
            req.await
                .map(drop)
                .map_err(|error| describe(&error, "start the Stage instance"))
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
            req.await
                .map(drop)
                .map_err(|error| describe(&error, "update the Stage instance"))
        }
        Effect::DeleteStageInstance { channel_id, reason } => {
            let channel_id = resolve_channel_target(*channel_id, created_channel)?;
            let mut req = http.delete_stage_instance(channel_id);
            if let Some(reason) = reason {
                req = req.reason(reason);
            }
            req.await
                .map(drop)
                .map_err(|error| describe(&error, "end the Stage instance"))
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
                .map_err(|error| describe(&error, "send the typing indicator"))
        }
        Effect::DirectMessage { member_id, content } => {
            let content = replace_created_placeholders(content, created_state);
            perform_dm(http, *member_id, &content).await
        }
        Effect::React { emoji } => perform_react(http, reply, emoji).await,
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
                .collect::<Result<Vec<_>, String>>()?;
            if headers.iter().any(|(_, value)| {
                value
                    .chars()
                    .any(|character| character.is_control() && character != '\t')
            }) {
                return Err(
                    "HTTP header value contains invalid control characters after resolving secrets"
                        .to_owned(),
                );
            }
            let body = body
                .as_deref()
                .map(|value| secrets.render(value))
                .transpose()?;
            if body
                .as_deref()
                .is_some_and(|value| value.chars().count() > MAX_HTTP_REQUEST_BODY_LEN)
            {
                return Err(format!(
                    "HTTP request body exceeds {MAX_HTTP_REQUEST_BODY_LEN} characters after resolving secrets"
                ));
            }
            let response = perform_http_request_with_policy(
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
                return Err("webhook response was already sent".to_owned());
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
) -> Result<(), String> {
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
                    secrets
                )),
                Box::pin(perform(
                    bot,
                    second,
                    target,
                    &mut second_reply,
                    &mut second_state,
                    secrets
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
                    secrets
                )),
                Box::pin(perform(
                    bot,
                    second,
                    target,
                    &mut second_reply,
                    &mut second_state,
                    secrets
                )),
                Box::pin(perform(
                    bot,
                    third,
                    target,
                    &mut third_reply,
                    &mut third_state,
                    secrets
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
                    secrets
                )),
                Box::pin(perform(
                    bot,
                    second,
                    target,
                    &mut second_reply,
                    &mut second_state,
                    secrets
                )),
                Box::pin(perform(
                    bot,
                    third,
                    target,
                    &mut third_reply,
                    &mut third_state,
                    secrets
                )),
                Box::pin(perform(
                    bot,
                    fourth,
                    target,
                    &mut fourth_reply,
                    &mut fourth_state,
                    secrets
                )),
            );
            first_result?;
            second_result?;
            third_result?;
            fourth_result
        }
        _ => Err("parallel needs two to four independent actions".to_owned()),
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

async fn perform_bulk_delete(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    count: u8,
) -> Result<(), String> {
    let messages = http
        .channel_messages(channel_id)
        .limit(u16::from(count))
        .await
        .map_err(|error| describe(&error, "fetch messages to delete"))?
        .model()
        .await
        .map_err(|error| format!("could not read channel messages: {error}"))?;
    let ids: Vec<Id<MessageMarker>> = messages.into_iter().map(|m| m.id).collect();
    match ids.len() {
        0 => Ok(()),
        1 => http
            .delete_message(channel_id, ids[0])
            .await
            .map(drop)
            .map_err(|error| describe(&error, "delete the message")),
        _ => http
            .delete_messages(channel_id, &ids)
            .await
            .map(drop)
            .map_err(|error| describe(&error, "bulk delete messages")),
    }
}

fn resolve_channel_target(
    target: ChannelTarget,
    last_created_channel: Option<Id<ChannelMarker>>,
) -> Result<Id<ChannelMarker>, String> {
    match target {
        ChannelTarget::Id(id) => Id::new_checked(id).ok_or_else(|| "invalid channel ID".to_owned()),
        ChannelTarget::LastCreated => last_created_channel
            .ok_or_else(|| "no channel was created earlier in this run".to_owned()),
    }
}

fn resolve_role_target(
    target: RoleTarget,
    last_created_role: Option<Id<RoleMarker>>,
) -> Result<Id<RoleMarker>, String> {
    match target {
        RoleTarget::Id(id) => Id::new_checked(id).ok_or_else(|| "invalid role ID".to_owned()),
        RoleTarget::LastCreated => {
            last_created_role.ok_or_else(|| "no role was created earlier in this run".to_owned())
        }
    }
}

fn resolve_invite_target<'a>(
    target: &'a InviteTarget,
    last_created_invite: Option<&'a str>,
) -> Result<&'a str, String> {
    match target {
        InviteTarget::Code(code) => Ok(code.as_str()),
        InviteTarget::LastCreated => last_created_invite
            .ok_or_else(|| "no invite was created earlier in this run".to_owned()),
    }
}

fn resolve_scheduled_event_target(
    target: ScheduledEventTarget,
    last_created_event: Option<Id<ScheduledEventMarker>>,
) -> Result<Id<ScheduledEventMarker>, String> {
    match target {
        ScheduledEventTarget::Id(id) => {
            Id::new_checked(id).ok_or_else(|| "invalid scheduled event ID".to_owned())
        }
        ScheduledEventTarget::LastCreated => last_created_event
            .ok_or_else(|| "no scheduled event was created earlier in this run".to_owned()),
    }
}

fn resolve_emoji_target(
    target: EmojiTarget,
    last_created_emoji: Option<Id<EmojiMarker>>,
) -> Result<Id<EmojiMarker>, String> {
    match target {
        EmojiTarget::Id(id) => {
            Id::new_checked(id).ok_or_else(|| "invalid server emoji ID".to_owned())
        }
        EmojiTarget::LastCreated => {
            last_created_emoji.ok_or_else(|| "no emoji was created earlier in this run".to_owned())
        }
    }
}

fn resolve_sticker_target(
    target: StickerTarget,
    last_created_sticker: Option<Id<StickerMarker>>,
) -> Result<Id<StickerMarker>, String> {
    match target {
        StickerTarget::Id(id) => {
            Id::new_checked(id).ok_or_else(|| "invalid server sticker ID".to_owned())
        }
        StickerTarget::LastCreated => last_created_sticker
            .ok_or_else(|| "no sticker was created earlier in this run".to_owned()),
    }
}

fn discord_id<T>(value: &str, label: &str) -> Result<Id<T>, String> {
    let value = value
        .parse::<u64>()
        .ok()
        .and_then(Id::new_checked)
        .ok_or_else(|| format!("invalid {label} ID"))?;
    Ok(value)
}

fn discord_json<T: serde::Serialize>(value: T) -> Result<serde_json::Value, String> {
    serde_json::to_value(value)
        .map_err(|error| format!("could not serialize Discord response: {error}"))
}

fn limit_discord_list(mut value: serde_json::Value, limit: u16) -> serde_json::Value {
    if let Some(items) = value.as_array_mut() {
        items.truncate(usize::from(limit));
    }
    value
}

async fn perform_discord_read(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    kind: DiscordReadKind,
    identifier: &str,
    auxiliary_id: &str,
    attachment_index: u16,
    limit: u16,
) -> Result<serde_json::Value, String> {
    macro_rules! read_model {
        ($request:expr, $what:literal) => {
            $request
                .await
                .map_err(|error| describe(&error, concat!("read ", $what)))?
                .model()
                .await
                .map_err(|error| format!("could not decode {}: {error}", $what))?
        };
    }
    macro_rules! list_model {
        ($request:expr, $what:literal) => {{
            let model = read_model!($request, $what);
            limit_discord_list(discord_json(model)?, limit)
        }};
    }

    match kind {
        DiscordReadKind::Guild => discord_json(read_model!(http.guild(guild_id), "guild")),
        DiscordReadKind::Channel => discord_json(read_model!(
            http.channel(discord_id::<ChannelMarker>(identifier, "channel")?),
            "channel"
        )),
        DiscordReadKind::Member => discord_json(read_model!(
            http.guild_member(guild_id, discord_id::<UserMarker>(identifier, "member")?),
            "member"
        )),
        DiscordReadKind::User => discord_json(read_model!(
            http.user(discord_id::<UserMarker>(identifier, "user")?),
            "user"
        )),
        DiscordReadKind::Role => discord_json(read_model!(
            http.role(guild_id, discord_id::<RoleMarker>(identifier, "role")?),
            "role"
        )),
        DiscordReadKind::Message => discord_json(read_model!(
            http.message(
                discord_id::<ChannelMarker>(auxiliary_id, "channel")?,
                discord_id::<MessageMarker>(identifier, "message")?,
            ),
            "message"
        )),
        DiscordReadKind::Attachment => {
            let message = read_model!(
                http.message(
                    discord_id::<ChannelMarker>(auxiliary_id, "channel")?,
                    discord_id::<MessageMarker>(identifier, "message")?,
                ),
                "message"
            );
            let attachment = message
                .attachments
                .get(usize::from(attachment_index))
                .ok_or_else(|| format!("message has no attachment at index {attachment_index}"))?;
            discord_json(attachment)
        }
        DiscordReadKind::Invite => {
            discord_json(read_model!(http.invite(identifier).with_counts(), "invite"))
        }
        DiscordReadKind::Emoji => discord_json(read_model!(
            http.emoji(guild_id, discord_id::<EmojiMarker>(identifier, "emoji")?),
            "emoji"
        )),
        DiscordReadKind::Sticker => discord_json(read_model!(
            http.guild_sticker(
                guild_id,
                discord_id::<StickerMarker>(identifier, "sticker")?
            ),
            "sticker"
        )),
        DiscordReadKind::Channels => Ok(list_model!(http.guild_channels(guild_id), "channels")),
        DiscordReadKind::Members => Ok(list_model!(
            http.guild_members(guild_id).limit(limit),
            "members"
        )),
        DiscordReadKind::Roles => Ok(list_model!(http.roles(guild_id), "roles")),
        DiscordReadKind::Messages => Ok(list_model!(
            http.channel_messages(discord_id::<ChannelMarker>(auxiliary_id, "channel")?)
                .limit(limit),
            "messages"
        )),
        DiscordReadKind::Invites => Ok(list_model!(http.guild_invites(guild_id), "invites")),
        DiscordReadKind::Emojis => Ok(list_model!(http.emojis(guild_id), "emojis")),
        DiscordReadKind::Stickers => Ok(list_model!(http.guild_stickers(guild_id), "stickers")),
        DiscordReadKind::FindChannel => {
            let channels = read_model!(http.guild_channels(guild_id), "channels");
            let found = channels.into_iter().find(|channel| {
                channel
                    .name
                    .as_deref()
                    .is_some_and(|name| name.eq_ignore_ascii_case(identifier))
            });
            Ok(serde_json::json!({ "found": found.is_some(), "value": found }))
        }
        DiscordReadKind::FindMember => {
            let members = read_model!(
                http.search_guild_members(guild_id, identifier).limit(limit),
                "members"
            );
            let found = members.into_iter().find(|member| {
                member
                    .nick
                    .as_deref()
                    .is_some_and(|name| name.eq_ignore_ascii_case(identifier))
                    || member.user.name.eq_ignore_ascii_case(identifier)
                    || member
                        .user
                        .global_name
                        .as_deref()
                        .is_some_and(|name| name.eq_ignore_ascii_case(identifier))
            });
            Ok(serde_json::json!({ "found": found.is_some(), "value": found }))
        }
        DiscordReadKind::FindRole => {
            let roles = read_model!(http.roles(guild_id), "roles");
            let found = roles
                .into_iter()
                .find(|role| role.name.eq_ignore_ascii_case(identifier));
            Ok(serde_json::json!({ "found": found.is_some(), "value": found }))
        }
        DiscordReadKind::MemberCount | DiscordReadKind::OnlineMemberCount => {
            let guild = read_model!(http.guild(guild_id).with_counts(true), "guild counts");
            let count = if matches!(kind, DiscordReadKind::MemberCount) {
                guild.approximate_member_count
            } else {
                guild.approximate_presence_count
            };
            Ok(serde_json::json!({ "count": count.unwrap_or_default() }))
        }
        DiscordReadKind::ChannelPermissions => {
            let user_id = discord_id::<UserMarker>(identifier, "member")?;
            let channel_id = discord_id::<ChannelMarker>(auxiliary_id, "channel")?;
            let (member, channel, roles) = tokio::try_join!(
                async {
                    Ok::<_, String>(read_model!(http.guild_member(guild_id, user_id), "member"))
                },
                async { Ok::<_, String>(read_model!(http.channel(channel_id), "channel")) },
                async { Ok::<_, String>(read_model!(http.roles(guild_id), "roles")) },
            )?;
            let member_roles: HashSet<u64> = member.roles.iter().map(|role| role.get()).collect();
            let mut permissions = roles
                .iter()
                .filter(|role| {
                    role.id.get() == guild_id.get() || member_roles.contains(&role.id.get())
                })
                .fold(Permissions::empty(), |all, role| all | role.permissions);
            if !permissions.contains(Permissions::ADMINISTRATOR)
                && let Some(overwrites) = channel.permission_overwrites.as_deref()
            {
                let apply =
                    |permissions: &mut Permissions, allow: Permissions, deny: Permissions| {
                        *permissions &= !deny;
                        *permissions |= allow;
                    };
                for overwrite in overwrites.iter().filter(|overwrite| matches!(overwrite.kind, twilight_model::channel::permission_overwrite::PermissionOverwriteType::Role) && overwrite.id.get() == guild_id.get()) {
                        apply(&mut permissions, overwrite.allow, overwrite.deny);
                    }
                let (allow, deny) = overwrites.iter().filter(|overwrite| matches!(overwrite.kind, twilight_model::channel::permission_overwrite::PermissionOverwriteType::Role) && member_roles.contains(&overwrite.id.get())).fold((Permissions::empty(), Permissions::empty()), |(allow, deny), overwrite| (allow | overwrite.allow, deny | overwrite.deny));
                apply(&mut permissions, allow, deny);
                for overwrite in overwrites.iter().filter(|overwrite| matches!(overwrite.kind, twilight_model::channel::permission_overwrite::PermissionOverwriteType::Member) && overwrite.id.get() == user_id.get()) {
                        apply(&mut permissions, overwrite.allow, overwrite.deny);
                    }
            }
            Ok(
                serde_json::json!({ "permissions": permissions.bits().to_string(), "administrator": permissions.contains(Permissions::ADMINISTRATOR) }),
            )
        }
        DiscordReadKind::RoleHierarchy => {
            let left = discord_id::<RoleMarker>(identifier, "role")?;
            let right = discord_id::<RoleMarker>(auxiliary_id, "role")?;
            let roles = read_model!(http.roles(guild_id), "roles");
            let left_position = roles
                .iter()
                .find(|role| role.id == left)
                .map(|role| role.position);
            let right_position = roles
                .iter()
                .find(|role| role.id == right)
                .map(|role| role.position);
            let comparison = match (left_position, right_position) {
                (Some(left), Some(right)) if left > right => "higher",
                (Some(left), Some(right)) if left < right => "lower",
                (Some(_), Some(_)) => "equal",
                _ => "not_found",
            };
            Ok(
                serde_json::json!({ "comparison": comparison, "higher": comparison == "higher", "left_position": left_position, "right_position": right_position }),
            )
        }
    }
}

fn replace_created_placeholders(text: &str, created: &RunCreatedState) -> String {
    let mut out = text.to_owned();
    if let Some(channel_id) = created.channel {
        let id_str = channel_id.get().to_string();
        out = out
            .replace("{created.channel}", &format!("<#{id_str}>"))
            .replace("{created.channel.id}", &id_str);
    }
    if let Some(role_id) = created.role {
        let id_str = role_id.get().to_string();
        out = out
            .replace("{created.role}", &format!("<@&{id_str}>"))
            .replace("{created.role.id}", &id_str);
    }
    if let Some(emoji_id) = created.emoji {
        out = out.replace("{created.emoji.id}", &emoji_id.get().to_string());
    }
    if let Some(sticker_id) = created.sticker {
        out = out.replace("{created.sticker.id}", &sticker_id.get().to_string());
    }
    if let Some(code) = created.invite_code.as_deref() {
        out = out.replace("{created.invite.code}", code).replace(
            "{created.invite.url}",
            &format!("https://discord.gg/{code}"),
        );
    }
    if let Some(event_id) = created.scheduled_event {
        out = out.replace("{created.event.id}", &event_id.get().to_string());
    }
    if let Some((webhook_id, _)) = created.webhook {
        out = out.replace("{created.webhook.id}", &webhook_id.get().to_string());
    }
    if let Some(task_id) = created.task {
        out = out.replace("{created.task.id}", &task_id.to_string());
    }
    if let Some(http) = created.http_response.as_ref() {
        out = expand_http_placeholders(&out, http);
    }
    if let Some(read) = created.discord_read.as_ref() {
        out = expand_discord_read_placeholders(&out, read);
    }
    out
}

const MAX_HTTP_PLACEHOLDER_LEN: usize = 1_900;
const MAX_HTTP_RESPONSE_BYTES: usize = 16_384;
const HTTP_REQUEST_TIMEOUT: Duration = Duration::from_secs(5);

fn truncate_str_chars(text: &str, max_chars: usize) -> String {
    let mut chars = text.chars();
    let prefix: String = chars.by_ref().take(max_chars).collect();
    prefix
}

fn lookup_json_path(value: &serde_json::Value, path: &str) -> Option<String> {
    if path.is_empty() {
        return None;
    }
    let mut current = value;
    for segment in path.split('.') {
        if segment.is_empty() {
            return None;
        }
        current = match current {
            serde_json::Value::Object(map) => map.get(segment)?,
            serde_json::Value::Array(items) => {
                let idx = segment.parse::<usize>().ok()?;
                items.get(idx)?
            }
            _ => return None,
        };
    }
    Some(match current {
        serde_json::Value::String(s) => s.clone(),
        serde_json::Value::Number(n) => n.to_string(),
        serde_json::Value::Bool(b) => b.to_string(),
        serde_json::Value::Null => String::new(),
        other => other.to_string(),
    })
}

fn expand_discord_read_placeholders(text: &str, value: &serde_json::Value) -> String {
    let mut out = text.replace(
        "{discord.read.json}",
        &truncate_str_chars(&value.to_string(), MAX_HTTP_PLACEHOLDER_LEN),
    );
    const PREFIX: &str = "{discord.read.json.";
    let mut result = String::with_capacity(out.len());
    let mut cursor = 0;
    while let Some(rel_start) = out[cursor..].find(PREFIX) {
        let start = cursor + rel_start;
        result.push_str(&out[cursor..start]);
        let path_start = start + PREFIX.len();
        let Some(rel_end) = out[path_start..].find('}') else {
            result.push_str(&out[start..]);
            cursor = out.len();
            break;
        };
        let end = path_start + rel_end;
        let path = &out[path_start..end];
        let replacement = lookup_json_path(value, path)
            .map(|raw| truncate_str_chars(&raw, MAX_HTTP_PLACEHOLDER_LEN))
            .unwrap_or_default();
        result.push_str(&replacement);
        cursor = end + 1;
    }
    if cursor < out.len() {
        result.push_str(&out[cursor..]);
    }
    out = result;
    if let Some(count) = value.get("count") {
        out = out.replace("{discord.read.count}", &count.to_string());
    }
    if let Some(found) = value.get("found") {
        out = out.replace(
            "{discord.read.found}",
            if found.as_bool().unwrap_or(false) {
                "true"
            } else {
                "false"
            },
        );
    }
    out
}

fn expand_http_placeholders(text: &str, http: &HttpResponseState) -> String {
    let mut out = text
        .replace("{http.status}", &http.status.to_string())
        .replace("{http.ok}", if http.ok { "true" } else { "false" })
        .replace(
            "{http.body}",
            &truncate_str_chars(&http.body, MAX_HTTP_PLACEHOLDER_LEN),
        );

    let prefix = "{http.json.";
    let mut result = String::with_capacity(out.len());
    let mut cursor = 0;
    while let Some(rel_start) = out[cursor..].find(prefix) {
        let start = cursor + rel_start;
        result.push_str(&out[cursor..start]);
        let path_start = start + prefix.len();
        let Some(rel_end) = out[path_start..].find('}') else {
            result.push_str(&out[start..]);
            cursor = out.len();
            break;
        };
        let end = path_start + rel_end;
        let path = &out[path_start..end];
        if path.contains('{') || path.chars().any(char::is_whitespace) {
            result.push_str(&out[start..=end]);
        } else {
            let value = http
                .json
                .as_ref()
                .and_then(|json| lookup_json_path(json, path))
                .map(|raw| truncate_str_chars(&raw, MAX_HTTP_PLACEHOLDER_LEN))
                .unwrap_or_default();
            result.push_str(&value);
        }
        cursor = end + 1;
    }
    if cursor < out.len() {
        result.push_str(&out[cursor..]);
    }
    out = result;
    expand_http_header_placeholders(&out, http)
}

fn expand_http_header_placeholders(text: &str, http: &HttpResponseState) -> String {
    const PREFIX: &str = "{http.header.";
    let mut result = String::with_capacity(text.len());
    let mut cursor = 0;
    while let Some(rel_start) = text[cursor..].find(PREFIX) {
        let start = cursor + rel_start;
        result.push_str(&text[cursor..start]);
        let name_start = start + PREFIX.len();
        let Some(rel_end) = text[name_start..].find('}') else {
            result.push_str(&text[start..]);
            cursor = text.len();
            break;
        };
        let end = name_start + rel_end;
        let name = &text[name_start..end];
        if !is_valid_http_header_name(name) {
            result.push_str(&text[start..=end]);
        } else {
            let value = http
                .headers
                .iter()
                .find_map(|(stored_name, value)| {
                    stored_name.eq_ignore_ascii_case(name).then_some(value)
                })
                .map(|value| truncate_str_chars(value, MAX_HTTP_PLACEHOLDER_LEN))
                .unwrap_or_default();
            result.push_str(&value);
        }
        cursor = end + 1;
    }
    if cursor < text.len() {
        result.push_str(&text[cursor..]);
    }
    result
}

fn is_valid_http_header_name(name: &str) -> bool {
    !name.is_empty()
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
}

fn is_sensitive_http_header(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "authorization" | "proxy-authorization" | "cookie" | "set-cookie"
    )
}

fn is_public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let octets = v4.octets();
            let is_cgnat = octets[0] == 100 && (octets[1] & 0b1100_0000) == 64;
            let is_benchmark = octets[0] == 198 && matches!(octets[1], 18 | 19);
            let is_ietf_protocol = octets[0] == 192 && octets[1] == 0 && octets[2] == 0;
            let is_reserved_or_zero = octets[0] == 0 || octets[0] >= 240;
            !(v4.is_private()
                || v4.is_loopback()
                || v4.is_link_local()
                || v4.is_broadcast()
                || v4.is_documentation()
                || v4.is_unspecified()
                || v4.is_multicast()
                || is_cgnat
                || is_benchmark
                || is_ietf_protocol
                || is_reserved_or_zero)
        }
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return is_public_ip(IpAddr::V4(mapped));
            }
            let segments = v6.segments();
            if segments[0..6] == [0, 0, 0, 0, 0, 0]
                && segments[6..8] != [0, 0]
                && segments[6..8] != [0, 1]
            {
                let compat = std::net::Ipv4Addr::new(
                    (segments[6] >> 8) as u8,
                    (segments[6] & 0xff) as u8,
                    (segments[7] >> 8) as u8,
                    (segments[7] & 0xff) as u8,
                );
                return is_public_ip(IpAddr::V4(compat));
            }
            let is_documentation = segments[0] == 0x2001 && segments[1] == 0x0db8;
            !(v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || v6.is_unique_local()
                || v6.is_unicast_link_local()
                || is_documentation)
        }
    }
}

/// What an HTTP request block sends, before its retry, timeout and
/// pagination policy.
struct OutgoingHttpRequest<'a> {
    method: HttpMethod,
    url: &'a str,
    query: &'a [(String, String)],
    headers: &'a [(String, String)],
    body: Option<&'a str>,
}

async fn perform_http_request_with_policy(
    request: OutgoingHttpRequest<'_>,
    retry: Option<HttpRetryPolicy>,
    timeout_seconds: Option<u8>,
    pagination: Option<&HttpPagination>,
) -> Result<HttpResponseState, String> {
    let OutgoingHttpRequest {
        method,
        url: raw_url,
        query,
        headers,
        body,
    } = request;
    let page_count = pagination.map_or(1, |settings| settings.max_pages);
    let mut pages = Vec::with_capacity(usize::from(page_count));
    for offset in 0..page_count {
        let mut page_query = query.to_vec();
        if let Some(settings) = pagination {
            page_query.retain(|(name, _)| name != &settings.page_parameter);
            page_query.push((
                settings.page_parameter.clone(),
                settings
                    .start_page
                    .saturating_add(i64::from(offset))
                    .to_string(),
            ));
        }
        let response = perform_http_request_with_retry(
            method,
            raw_url,
            &page_query,
            headers,
            body,
            retry,
            timeout_seconds,
        )
        .await?;
        let empty_page = matches!(response.json, Some(serde_json::Value::Array(ref values)) if values.is_empty());
        pages.push(response);
        if pagination.is_some_and(|settings| settings.stop_on_empty && empty_page) {
            break;
        }
    }

    let mut last = pages
        .pop()
        .expect("HTTP pagination always fetches one page");
    if pagination.is_some() {
        let json = pages
            .iter()
            .chain(std::iter::once(&last))
            .map(|response| response.json.clone())
            .collect::<Option<Vec<_>>>()
            .map(serde_json::Value::Array);
        if let Some(json) = json {
            last.body = truncate_str_chars(&json.to_string(), MAX_HTTP_RESPONSE_BYTES);
            last.json = Some(json);
        }
    }
    Ok(last)
}

async fn perform_http_request_with_retry(
    method: HttpMethod,
    raw_url: &str,
    query: &[(String, String)],
    headers: &[(String, String)],
    body: Option<&str>,
    retry: Option<HttpRetryPolicy>,
    timeout_seconds: Option<u8>,
) -> Result<HttpResponseState, String> {
    let attempts = retry.map_or(1, |policy| policy.attempts);
    let backoff = retry.map_or(0, |policy| u64::from(policy.backoff_seconds));
    for attempt in 0..attempts {
        match perform_http_request_once(method, raw_url, query, headers, body, timeout_seconds)
            .await
        {
            Ok(response)
                if attempt + 1 >= attempts
                    || !(response.status == 429 || response.status >= 500) =>
            {
                return Ok(response);
            }
            Ok(_) | Err(_) if attempt + 1 < attempts => {
                let multiplier = 1_u64 << u32::from(attempt).min(5);
                tokio::time::sleep(Duration::from_secs(
                    backoff.saturating_mul(multiplier).min(60),
                ))
                .await;
            }
            Err(error) => return Err(error),
            Ok(response) => return Ok(response),
        }
    }
    unreachable!("validated HTTP retry has at least one attempt")
}

async fn perform_http_request_once(
    method: HttpMethod,
    raw_url: &str,
    query: &[(String, String)],
    headers: &[(String, String)],
    body: Option<&str>,
    timeout_seconds: Option<u8>,
) -> Result<HttpResponseState, String> {
    let mut parsed = reqwest::Url::parse(raw_url)
        .map_err(|_| "HTTP request URL could not be parsed".to_owned())?;
    if parsed.scheme() != "https" || !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("HTTP request URL must use https:// without credentials".to_owned());
    }
    let port = parsed.port_or_known_default().unwrap_or(443);
    let host_str = parsed
        .host_str()
        .ok_or_else(|| "HTTP request URL is missing a hostname".to_owned())?;
    let host_unbracketed = host_str
        .strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .unwrap_or(host_str);
    let mut domain_to_pin: Option<String> = None;
    let resolved_addrs: Vec<SocketAddr> = if let Ok(ip) = host_unbracketed.parse::<IpAddr>() {
        if !is_public_ip(ip) {
            return Err("HTTP requests cannot target private or local IP addresses".to_owned());
        }
        vec![SocketAddr::new(ip, port)]
    } else {
        let lower = host_str.trim_end_matches('.').to_ascii_lowercase();
        if lower.is_empty()
            || lower == "localhost"
            || lower.ends_with(".localhost")
            || lower.ends_with(".local")
            || lower.ends_with(".internal")
        {
            return Err("HTTP requests cannot target localhost or internal domains".to_owned());
        }
        domain_to_pin = Some(host_str.to_owned());
        let resolved: Vec<SocketAddr> = tokio::net::lookup_host((host_str, port))
            .await
            .map_err(|e| format!("failed to resolve HTTP request host: {e}"))?
            .collect();
        if resolved.is_empty() {
            return Err("HTTP request host resolved to no addresses".to_owned());
        }
        if resolved.iter().any(|addr| !is_public_ip(addr.ip())) {
            return Err(
                "HTTP requests cannot connect to private or internal network addresses".to_owned(),
            );
        }
        resolved
    };

    let mut client_builder = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(timeout_seconds.map_or(HTTP_REQUEST_TIMEOUT, |seconds| {
            Duration::from_secs(u64::from(seconds))
        }))
        .user_agent("disblock-bot/1.0");
    if let Some(domain) = domain_to_pin.as_deref() {
        client_builder = client_builder.resolve_to_addrs(domain, &resolved_addrs);
    }
    let client = client_builder
        .build()
        .map_err(|e| format!("failed to configure HTTP client: {e}"))?;

    if !query.is_empty() {
        let mut pairs = parsed.query_pairs_mut();
        for (name, value) in query {
            pairs.append_pair(name, value);
        }
    }
    if parsed.as_str().len() > MAX_HTTP_REQUEST_URL_LEN {
        return Err(format!(
            "HTTP request URL with query parameters exceeds {MAX_HTTP_REQUEST_URL_LEN} characters"
        ));
    }

    let reqwest_method = match method {
        HttpMethod::Get => reqwest::Method::GET,
        HttpMethod::Post => reqwest::Method::POST,
        HttpMethod::Put => reqwest::Method::PUT,
        HttpMethod::Patch => reqwest::Method::PATCH,
        HttpMethod::Delete => reqwest::Method::DELETE,
    };
    let mut request = client.request(reqwest_method, parsed);
    for (name, value) in headers {
        request = request.header(name.as_str(), value.as_str());
    }
    if let Some(body_text) = body {
        request = request.body(body_text.to_owned());
    }

    let mut response = request
        .send()
        .await
        .map_err(|e| format!("HTTP request failed: {e}"))?;
    let status = response.status().as_u16();
    let ok = response.status().is_success();
    let headers = response
        .headers()
        .iter()
        .filter(|(name, _)| !is_sensitive_http_header(name.as_str()))
        .filter_map(|(name, value)| {
            value.to_str().ok().map(|value| {
                (
                    name.as_str().to_owned(),
                    truncate_str_chars(value, MAX_HTTP_RESPONSE_HEADER_LEN),
                )
            })
        })
        .take(MAX_HTTP_RESPONSE_HEADERS)
        .collect();
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| format!("failed while reading HTTP response: {e}"))?
    {
        let remaining = MAX_HTTP_RESPONSE_BYTES.saturating_sub(bytes.len());
        if remaining == 0 {
            break;
        }
        let take = chunk.len().min(remaining);
        bytes.extend_from_slice(&chunk[..take]);
        if bytes.len() >= MAX_HTTP_RESPONSE_BYTES {
            break;
        }
    }
    let body_str = String::from_utf8_lossy(&bytes).into_owned();
    let json = serde_json::from_str::<serde_json::Value>(&body_str).ok();
    Ok(HttpResponseState {
        status,
        ok,
        body: body_str,
        json,
        headers,
    })
}

/// The message as it is sent: `{created.*}` and HTTP placeholders filled in,
/// then the watermark of the bot's plan, last because placeholders can
/// lengthen the footer.
fn finish_message<'a>(
    bot: &BotContext,
    message: &'a MessagePayload,
    created: &RunCreatedState,
) -> Cow<'a, MessagePayload> {
    let mut message = apply_created_placeholders(message, created);
    if bot.watermarks() && !message.embeds.is_empty() {
        bot.watermark(&mut message.to_mut().embeds);
    }
    message
}

fn apply_created_placeholders<'a>(
    message: &'a MessagePayload,
    created: &RunCreatedState,
) -> Cow<'a, MessagePayload> {
    if created.channel.is_none()
        && created.role.is_none()
        && created.emoji.is_none()
        && created.sticker.is_none()
        && created.invite_code.is_none()
        && created.scheduled_event.is_none()
        && created.webhook.is_none()
        && created.http_response.is_none()
    {
        return Cow::Borrowed(message);
    }
    let mut updated = message.clone();
    if let Some(content) = &mut updated.content {
        *content = replace_created_placeholders(content, created);
    }
    for embed in &mut updated.embeds {
        if let Some(title) = &mut embed.title {
            *title = replace_created_placeholders(title, created);
        }
        if let Some(description) = &mut embed.description {
            *description = replace_created_placeholders(description, created);
        }
        if let Some(author) = &mut embed.author {
            author.name = replace_created_placeholders(&author.name, created);
        }
        if let Some(footer) = &mut embed.footer {
            footer.text = replace_created_placeholders(&footer.text, created);
        }
        for field in &mut embed.fields {
            field.name = replace_created_placeholders(&field.name, created);
            field.value = replace_created_placeholders(&field.value, created);
        }
    }
    for attachment in &mut updated.attachments {
        attachment.content = replace_created_placeholders(&attachment.content, created);
    }
    Cow::Owned(updated)
}

async fn perform_edit_message(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    message_id: Id<MessageMarker>,
    message: &MessagePayload,
) -> Result<(), String> {
    let (embeds, components) = build_rich(message)?;
    let mut req = http
        .update_message(channel_id, message_id)
        .content(message.content.as_deref());
    if !embeds.is_empty() {
        req = req.embeds(Some(&embeds));
    }
    if !components.is_empty() {
        req = req.components(Some(&components));
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, "edit the message"))
}

async fn perform_clear_reactions(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    message_id: Id<MessageMarker>,
    emoji: Option<&EmojiRef>,
) -> Result<(), String> {
    match emoji {
        Some(emoji) => {
            let reaction = request_reaction_type(emoji)?;
            http.delete_all_reaction(channel_id, message_id, &reaction)
                .await
                .map(drop)
                .map_err(|error| describe(&error, "clear reactions"))
        }
        None => http
            .delete_all_reactions(channel_id, message_id)
            .await
            .map(drop)
            .map_err(|error| describe(&error, "clear reactions")),
    }
}

async fn perform_remove_user_reaction(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    message_id: Id<MessageMarker>,
    user_id: Id<UserMarker>,
    emoji: &EmojiRef,
) -> Result<(), String> {
    let reaction = request_reaction_type(emoji)?;
    http.delete_reaction(channel_id, message_id, &reaction, user_id)
        .await
        .map(drop)
        .map_err(|error| describe(&error, "remove the user's reaction"))
}

async fn perform_create_invite(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    max_age_seconds: u32,
    max_uses: u16,
    temporary: bool,
    reason: Option<&str>,
) -> Result<String, String> {
    let mut req = http
        .create_invite(channel_id)
        .max_age(max_age_seconds)
        .max_uses(max_uses)
        .temporary(temporary);
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    let invite = req
        .await
        .map_err(|error| describe(&error, "create the invite"))?
        .model()
        .await
        .map_err(|error| format!("could not read created invite: {error}"))?;
    Ok(invite.code)
}

#[expect(clippy::too_many_arguments, reason = "scheduled event creation fields")]
async fn perform_create_scheduled_event(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    name: &str,
    description: Option<&str>,
    starts_in_minutes: u32,
    starts_at: Option<i64>,
    duration_minutes: u32,
    location: &str,
    reason: Option<&str>,
) -> Result<Id<ScheduledEventMarker>, String> {
    let now = OffsetDateTime::now_utc().unix_timestamp();
    let start_epoch = starts_at.unwrap_or(now + i64::from(starts_in_minutes) * 60);
    let end_epoch = start_epoch + i64::from(duration_minutes) * 60;
    let start_ts = Timestamp::from_secs(start_epoch).map_err(|_| "invalid event start time")?;
    let end_ts = Timestamp::from_secs(end_epoch).map_err(|_| "invalid event end time")?;
    let mut req = http
        .create_guild_scheduled_event(guild_id, PrivacyLevel::GuildOnly)
        .external(name, location, &start_ts, &end_ts);
    if let Some(description) = description {
        req = req.description(description);
    }
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    let event = req
        .await
        .map_err(|error| describe(&error, "create the scheduled event"))?
        .model()
        .await
        .map_err(|error| format!("could not read created scheduled event: {error}"))?;
    Ok(event.id)
}

async fn perform_update_scheduled_event(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    event_id: Id<ScheduledEventMarker>,
    name: &str,
    description: Option<&str>,
    reason: Option<&str>,
) -> Result<(), String> {
    let mut req = http
        .update_guild_scheduled_event(guild_id, event_id)
        .name(name);
    if let Some(description) = description {
        req = req.description(Some(description));
    }
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, "update the scheduled event"))
}

async fn perform_create_webhook(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    name: &str,
    reason: Option<&str>,
) -> Result<(Id<WebhookMarker>, Option<String>), String> {
    let mut req = http.create_webhook(channel_id, name);
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    let webhook = req
        .await
        .map_err(|error| describe(&error, "create the webhook"))?
        .model()
        .await
        .map_err(|error| format!("could not read created webhook: {error}"))?;
    Ok((webhook.id, webhook.token))
}

async fn resolve_webhook_credentials(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    target: WebhookTarget,
    last_created: Option<&(Id<WebhookMarker>, Option<String>)>,
) -> Result<(Id<WebhookMarker>, Option<String>), String> {
    match target {
        WebhookTarget::LastCreated => last_created
            .cloned()
            .ok_or_else(|| "no webhook was created earlier in this run".to_owned()),
        WebhookTarget::Id(raw_id) => {
            let webhook_id =
                Id::new_checked(raw_id).ok_or_else(|| "invalid webhook ID".to_owned())?;
            let webhook = http
                .webhook(webhook_id)
                .await
                .map_err(|error| describe(&error, "look up the webhook"))?
                .model()
                .await
                .map_err(|error| format!("could not read webhook: {error}"))?;
            if webhook.guild_id != Some(guild_id) {
                return Err("that webhook does not belong to this server".to_owned());
            }
            Ok((webhook.id, webhook.token))
        }
    }
}

struct WebhookExecution<'a> {
    target: WebhookTarget,
    thread_id: Option<Id<ChannelMarker>>,
    last_created: Option<&'a (Id<WebhookMarker>, Option<String>)>,
    username: Option<&'a str>,
    avatar_url: Option<&'a str>,
    message: &'a MessagePayload,
}

async fn perform_execute_webhook(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    exec: WebhookExecution<'_>,
) -> Result<(), String> {
    let (webhook_id, token) =
        resolve_webhook_credentials(http, guild_id, exec.target, exec.last_created).await?;
    let token = token.ok_or_else(|| "this webhook has no execution token".to_owned())?;
    let (embeds, _) = build_rich(exec.message)?;
    let mut req = http.execute_webhook(webhook_id, &token);
    if let Some(thread_id) = exec.thread_id {
        req = req.thread_id(thread_id);
    }
    if let Some(username) = exec.username {
        req = req.username(username);
    }
    if let Some(avatar_url) = exec.avatar_url {
        req = req.avatar_url(avatar_url);
    }
    if let Some(content) = exec.message.content.as_deref() {
        req = req.content(content);
    }
    if !embeds.is_empty() {
        req = req.embeds(&embeds);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, "send the webhook message"))
}

async fn perform_delete_webhook(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    target: WebhookTarget,
    last_created: Option<&(Id<WebhookMarker>, Option<String>)>,
    reason: Option<&str>,
) -> Result<(), String> {
    let (webhook_id, _) = resolve_webhook_credentials(http, guild_id, target, last_created).await?;
    let mut req = http.delete_webhook(webhook_id);
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, "delete the webhook"))
}

async fn perform_update_webhook(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    target: WebhookTarget,
    last_created: Option<&(Id<WebhookMarker>, Option<String>)>,
    name: &str,
    channel_id: Option<Id<ChannelMarker>>,
    reason: Option<&str>,
) -> Result<(), String> {
    let (webhook_id, _) = resolve_webhook_credentials(http, guild_id, target, last_created).await?;
    let mut req = http.update_webhook(webhook_id).name(name);
    if let Some(channel_id) = channel_id {
        req = req.channel_id(channel_id);
    }
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, "update the webhook"))
}

async fn perform_update_channel(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    name: Option<&str>,
    topic: Option<&str>,
    slowmode_seconds: Option<u16>,
    reason: Option<&str>,
) -> Result<(), String> {
    let mut req = http.update_channel(channel_id);
    if let Some(name) = name {
        req = req.name(name);
    }
    if let Some(topic) = topic {
        req = req.topic(topic);
    }
    if let Some(slowmode_seconds) = slowmode_seconds {
        req = req.rate_limit_per_user(slowmode_seconds);
    }
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, "update the channel"))
}

async fn perform_moderate_voice(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    member_id: u64,
    action: VoiceModAction,
    channel_id: Option<Id<ChannelMarker>>,
    reason: Option<&str>,
) -> Result<(), String> {
    let member_id = Id::new_checked(member_id).ok_or("invalid member ID")?;
    let mut req = http.update_guild_member(guild_id, member_id);
    req = match action {
        VoiceModAction::Mute => req.mute(true),
        VoiceModAction::Unmute => req.mute(false),
        VoiceModAction::Deafen => req.deaf(true),
        VoiceModAction::Undeafen => req.deaf(false),
        VoiceModAction::Disconnect => req.channel_id(None),
        VoiceModAction::Move => {
            let dest = channel_id.ok_or("missing destination voice channel ID")?;
            req.channel_id(Some(dest))
        }
    };
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, "update voice state"))
}

async fn perform_set_member_role(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    action: RoleChangeAction,
    member_id: u64,
    role_id: Id<RoleMarker>,
    reason: Option<&str>,
) -> Result<(), String> {
    let member_id = Id::new_checked(member_id).ok_or("invalid member ID")?;
    match action {
        RoleChangeAction::Add => {
            let mut req = http.add_guild_member_role(guild_id, member_id, role_id);
            if let Some(reason) = reason {
                req = req.reason(reason);
            }
            req.await
                .map(drop)
                .map_err(|error| describe(&error, "add the role"))
        }
        RoleChangeAction::Remove => {
            let mut req = http.remove_guild_member_role(guild_id, member_id, role_id);
            if let Some(reason) = reason {
                req = req.reason(reason);
            }
            req.await
                .map(drop)
                .map_err(|error| describe(&error, "remove the role"))
        }
    }
}

async fn perform_create_role(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    name: &str,
    color: Option<u32>,
    hoist: bool,
    mentionable: bool,
    reason: Option<&str>,
) -> Result<Id<RoleMarker>, String> {
    let mut req = http
        .create_role(guild_id)
        .name(name)
        .hoist(hoist)
        .mentionable(mentionable);
    if let Some(color) = color {
        req = req.color(color);
    }
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    let role = req
        .await
        .map_err(|error| describe(&error, "create the role"))?
        .model()
        .await
        .map_err(|error| format!("could not read created role: {error}"))?;
    Ok(role.id)
}

/// The settings an "update role" block gives a role.
struct RoleUpdate<'a> {
    name: &'a str,
    color: Option<u32>,
    hoist: bool,
    mentionable: bool,
}

async fn perform_update_role(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    role_id: Id<RoleMarker>,
    update: RoleUpdate<'_>,
    reason: Option<&str>,
) -> Result<(), String> {
    let mut req = http
        .update_role(guild_id, role_id)
        .name(Some(update.name))
        .color(update.color)
        .hoist(update.hoist)
        .mentionable(update.mentionable);
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, "update the role"))
}

async fn perform_set_role_position(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    role_id: Id<RoleMarker>,
    position: u64,
    reason: Option<&str>,
) -> Result<(), String> {
    let positions = [RolePosition {
        id: role_id,
        position,
    }];
    let mut req = http.update_role_positions(guild_id, &positions);
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, "move the role"))
}

async fn perform_create_automod_rule(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    name: &str,
    keywords: &[String],
    custom_message: Option<&str>,
    alert_channel_id: Option<Id<ChannelMarker>>,
    reason: Option<&str>,
) -> Result<(), String> {
    let keyword_refs: Vec<&str> = keywords.iter().map(String::as_str).collect();
    let mut req = http
        .create_auto_moderation_rule(guild_id, name, AutoModerationEventType::MessageSend)
        .enabled(true);
    req = if let Some(msg) = custom_message {
        req.action_block_message_with_explanation(msg)
    } else {
        req.action_block_message()
    };
    if let Some(channel_id) = alert_channel_id {
        req = req.action_send_alert_message(channel_id);
    }
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    req.with_keyword(&keyword_refs, &[], &[])
        .await
        .map(drop)
        .map_err(|error| describe(&error, "create the AutoMod rule"))
}

async fn perform_update_automod_rule(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    rule_id: Id<AutoModerationRuleMarker>,
    name: &str,
    enabled: bool,
    reason: Option<&str>,
) -> Result<(), String> {
    let mut req = http
        .update_auto_moderation_rule(guild_id, rule_id)
        .name(name)
        .enabled(enabled);
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, "update the AutoMod rule"))
}

async fn perform_create_channel(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    name: &str,
    kind: GuildChannelKind,
    category_id: Option<Id<ChannelMarker>>,
    topic: Option<&str>,
    slowmode_seconds: Option<u16>,
) -> Result<Id<ChannelMarker>, String> {
    let channel_type = match kind {
        GuildChannelKind::Text => ChannelType::GuildText,
        GuildChannelKind::Voice => ChannelType::GuildVoice,
        GuildChannelKind::Announcement => ChannelType::GuildAnnouncement,
        GuildChannelKind::Forum => ChannelType::GuildForum,
        GuildChannelKind::Category => ChannelType::GuildCategory,
    };
    let mut req = http.create_guild_channel(guild_id, name).kind(channel_type);
    if !matches!(kind, GuildChannelKind::Category)
        && let Some(parent_id) = category_id
    {
        req = req.parent_id(parent_id);
    }
    if matches!(
        kind,
        GuildChannelKind::Text | GuildChannelKind::Announcement | GuildChannelKind::Forum
    ) && let Some(topic) = topic
    {
        req = req.topic(topic);
    }
    if !matches!(kind, GuildChannelKind::Category)
        && let Some(seconds) = slowmode_seconds
    {
        req = req.rate_limit_per_user(seconds);
    }
    let channel = req
        .await
        .map_err(|error| describe(&error, "create the channel"))?
        .model()
        .await
        .map_err(|error| format!("could not read created channel: {error}"))?;
    Ok(channel.id)
}

async fn perform_set_channel_permission(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    target_kind: PermissionTargetKind,
    target_id: u64,
    preset: ChannelPermissionPreset,
) -> Result<(), String> {
    if preset == ChannelPermissionPreset::Reset {
        return match target_kind {
            PermissionTargetKind::Role => {
                let role_id = Id::<RoleMarker>::new_checked(target_id).ok_or("invalid role ID")?;
                http.delete_channel_permission(channel_id)
                    .role(role_id)
                    .await
                    .map(drop)
                    .map_err(|error| describe(&error, "reset channel permissions"))
            }
            PermissionTargetKind::Member => {
                let user_id =
                    Id::<UserMarker>::new_checked(target_id).ok_or("invalid member ID")?;
                http.delete_channel_permission(channel_id)
                    .member(user_id)
                    .await
                    .map(drop)
                    .map_err(|error| describe(&error, "reset channel permissions"))
            }
        };
    }

    let text_send = Permissions::SEND_MESSAGES | Permissions::SEND_MESSAGES_IN_THREADS;
    let voice_basic = Permissions::CONNECT | Permissions::SPEAK;
    let (allow, deny) = match preset {
        ChannelPermissionPreset::AllowViewSend => {
            (Some(Permissions::VIEW_CHANNEL | text_send), None)
        }
        ChannelPermissionPreset::DenyView => (None, Some(Permissions::VIEW_CHANNEL)),
        ChannelPermissionPreset::DenySend => (None, Some(text_send)),
        ChannelPermissionPreset::AllowVoice => {
            (Some(Permissions::VIEW_CHANNEL | voice_basic), None)
        }
        ChannelPermissionPreset::DenyVoice => (None, Some(voice_basic)),
        ChannelPermissionPreset::Reset => unreachable!(),
    };
    let overwrite_id =
        Id::<GenericMarker>::new_checked(target_id).ok_or("invalid permission target ID")?;
    let overwrite = PermissionOverwrite {
        allow,
        deny,
        id: overwrite_id,
        kind: match target_kind {
            PermissionTargetKind::Role => PermissionOverwriteType::Role,
            PermissionTargetKind::Member => PermissionOverwriteType::Member,
        },
    };
    http.update_channel_permission(channel_id, &overwrite)
        .await
        .map(drop)
        .map_err(|error| describe(&error, "update channel permissions"))
}

async fn perform_update_thread(
    http: &twilight_http::Client,
    thread_id: Id<ChannelMarker>,
    name: Option<&str>,
    archived: Option<bool>,
    locked: Option<bool>,
) -> Result<(), String> {
    let mut req = http.update_thread(thread_id);
    if let Some(name) = name {
        req = req.name(name);
    }
    if let Some(archived) = archived {
        req = req.archived(archived);
    }
    if let Some(locked) = locked {
        req = req.locked(locked);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, "update the thread"))
}

async fn send_channel_message(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    message: &MessagePayload,
    reply_to_message_id: Option<u64>,
) -> Result<(), String> {
    let (embeds, components) = build_rich(message)?;
    let poll = message.poll.as_ref().map(build_poll);
    let attachments = build_attachments(&message.attachments);
    let mut req = http.create_message(channel_id);
    if let Some(content) = message.content.as_deref() {
        req = req.content(content);
    }
    if !embeds.is_empty() {
        req = req.embeds(&embeds);
    }
    if !components.is_empty() {
        req = req.components(&components);
    }
    if let Some(poll) = poll.as_ref() {
        req = req.poll(poll);
    }
    if !attachments.is_empty() {
        req = req.attachments(&attachments);
    }
    if let Some(target_msg_id) = reply_to_message_id {
        let target_msg_id =
            Id::new_checked(target_msg_id).ok_or("invalid reply target message ID")?;
        req = req.reply(target_msg_id).fail_if_not_exists(false);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, "send the message"))
}

async fn send_temporary_channel_message(
    http: &std::sync::Arc<twilight_http::Client>,
    channel_id: Id<ChannelMarker>,
    message: &MessagePayload,
    delete_after_seconds: u32,
) -> Result<(), String> {
    let (embeds, components) = build_rich(message)?;
    let mut req = http.create_message(channel_id);
    if let Some(content) = message.content.as_deref() {
        req = req.content(content);
    }
    if !embeds.is_empty() {
        req = req.embeds(&embeds);
    }
    if !components.is_empty() {
        req = req.components(&components);
    }
    let created = req
        .await
        .map_err(|error| describe(&error, "send the temporary message"))?
        .model()
        .await
        .map_err(|error| format!("could not decode the temporary message: {error}"))?;
    let client = std::sync::Arc::clone(http);
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_secs(u64::from(delete_after_seconds))).await;
        if let Err(error) = client.delete_message(channel_id, created.id).await {
            tracing::debug!(%error, "failed to delete temporary message");
        }
    });
    Ok(())
}

async fn transfer_message(
    http: &twilight_http::Client,
    guild_id: Option<Id<GuildMarker>>,
    kind: MessageTransferKind,
    source_channel_id: Id<ChannelMarker>,
    message_id: Id<MessageMarker>,
    destination_channel_id: Id<ChannelMarker>,
) -> Result<(), String> {
    let source = http
        .message(source_channel_id, message_id)
        .await
        .map_err(|error| describe(&error, "read the source message"))?
        .model()
        .await
        .map_err(|error| format!("could not decode the source message: {error}"))?;
    let attachment_urls = source
        .attachments
        .iter()
        .map(|attachment| attachment.url.as_str())
        .collect::<Vec<_>>()
        .join("\n");
    let source_content = source.content.replace('@', "@\u{200b}");
    let link_guild = guild_id.map_or_else(|| "@me".to_owned(), |id| id.get().to_string());
    let source_link = format!(
        "https://discord.com/channels/{link_guild}/{}/{}",
        source_channel_id.get(),
        message_id.get()
    );
    let body = match kind {
        MessageTransferKind::Quote => format!(
            "> **{}** said:\n{}\n{}",
            source.author.name,
            quote_text(&source_content),
            source_link
        ),
        MessageTransferKind::Copy => {
            join_message_parts(&[source_content.as_str(), &attachment_urls])
        }
        MessageTransferKind::Forward => format!(
            "**Forwarded from {}**\n{}\n{}{}",
            source.author.name,
            source_content,
            source_link,
            if attachment_urls.is_empty() {
                String::new()
            } else {
                format!("\n{attachment_urls}")
            }
        ),
    };
    let content = truncate_str_chars(&body, 2_000);
    send_channel_message(
        http,
        destination_channel_id,
        &MessagePayload::text(content),
        None,
    )
    .await
}

fn quote_text(content: &str) -> String {
    if content.is_empty() {
        "*(no text content)*".to_owned()
    } else {
        content
            .lines()
            .map(|line| format!("> {line}"))
            .collect::<Vec<_>>()
            .join("\n")
    }
}

fn join_message_parts(parts: &[&str]) -> String {
    parts
        .iter()
        .copied()
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

async fn perform_timeout(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    member_id: u64,
    seconds: u32,
    reason: Option<&str>,
) -> Result<(), String> {
    let member_id = Id::new_checked(member_id).ok_or("invalid member ID")?;
    let until = OffsetDateTime::now_utc()
        .checked_add(time::Duration::seconds(i64::from(seconds)))
        .ok_or("invalid timeout duration")?;
    let until = Timestamp::from_secs(until.unix_timestamp())
        .map_err(|error| format!("invalid timeout expiry: {error}"))?;
    let mut request = http
        .update_guild_member(guild_id, member_id)
        .communication_disabled_until(Some(until));
    if let Some(reason) = reason {
        request = request.reason(reason);
    }
    request
        .await
        .map(drop)
        .map_err(|error| describe(&error, "timeout the member"))
}

async fn perform_dm(
    http: &twilight_http::Client,
    member_id: u64,
    content: &str,
) -> Result<(), String> {
    let member_id = Id::new_checked(member_id).ok_or("invalid member ID")?;
    let channel = http
        .create_private_channel(member_id)
        .await
        .map_err(|error| describe(&error, "open a private channel"))?
        .model()
        .await
        .map_err(|error| format!("could not open a private channel: {error}"))?;
    http.create_message(channel.id)
        .content(content)
        .await
        .map(drop)
        .map_err(|error| describe(&error, "send the direct message"))
}

fn request_reaction_type(emoji: &EmojiRef) -> Result<RequestReactionType<'_>, String> {
    Ok(match emoji {
        EmojiRef::Unicode(name) => RequestReactionType::Unicode { name },
        EmojiRef::Custom { name, id, .. } => RequestReactionType::Custom {
            id: Id::new_checked(*id).ok_or("invalid emoji ID")?,
            name: Some(name),
        },
    })
}

async fn perform_react(
    http: &twilight_http::Client,
    reply: &Reply<'_>,
    emoji: &EmojiRef,
) -> Result<(), String> {
    let Reply::Message {
        channel_id,
        message_id,
    } = *reply
    else {
        return Err("reactions need a message".to_owned());
    };
    let emoji = request_reaction_type(emoji)?;
    http.create_reaction(channel_id, message_id, &emoji)
        .await
        .map(drop)
        .map_err(|error| describe(&error, "react"))
}

fn allowed_mentions() -> AllowedMentions {
    AllowedMentions {
        parse: vec![MentionType::Users],
        ..AllowedMentions::default()
    }
}

fn build_attachments(attachments: &[RenderedAttachment]) -> Vec<Attachment> {
    attachments
        .iter()
        .enumerate()
        .map(|(index, item)| {
            Attachment::from_bytes(
                item.filename.clone(),
                item.content.as_bytes().to_vec(),
                u64::try_from(index + 1).unwrap_or(1),
            )
        })
        .collect()
}

fn build_poll(poll: &RenderedPoll) -> Poll {
    let expiry = OffsetDateTime::now_utc()
        .checked_add(time::Duration::hours(i64::from(poll.duration_hours)))
        .and_then(|dt| Timestamp::from_secs(dt.unix_timestamp()).ok());
    let answers = poll
        .answers
        .iter()
        .enumerate()
        .map(|(idx, answer)| {
            let emoji = answer.emoji.as_ref().map(|e| match e {
                EmojiRef::Unicode(name) => PartialPollMediaEmoji {
                    animated: false,
                    id: None,
                    name: Some(name.clone()),
                },
                EmojiRef::Custom { name, id, animated } => PartialPollMediaEmoji {
                    animated: *animated,
                    id: Id::new_checked(*id),
                    name: Some(name.clone()),
                },
            });
            PollAnswer {
                answer_id: u8::try_from(idx + 1).unwrap_or(10),
                poll_media: PollMedia {
                    emoji,
                    text: Some(answer.text.clone()),
                },
            }
        })
        .collect();
    Poll {
        answers,
        allow_multiselect: poll.allow_multiselect,
        expiry,
        layout_type: PollLayoutType::Default,
        question: PollMedia {
            emoji: None,
            text: Some(poll.question.clone()),
        },
        results: None,
    }
}

#[allow(deprecated)]
fn build_modal_components(inputs: &[RenderedModalInput]) -> Vec<Component> {
    inputs
        .iter()
        .map(|input| {
            Component::ActionRow(ActionRow {
                id: None,
                components: vec![Component::TextInput(TextInput {
                    custom_id: input.id.clone(),
                    id: None,
                    label: Some(input.label.clone()),
                    max_length: input.max_length,
                    min_length: input.min_length,
                    placeholder: input.placeholder.clone(),
                    required: Some(input.required),
                    style: match input.style {
                        TextInputStyle::Short => TwilightTextInputStyle::Short,
                        TextInputStyle::Paragraph => TwilightTextInputStyle::Paragraph,
                    },
                    value: input.value.clone(),
                })],
            })
        })
        .collect()
}

fn build_rich(payload: &MessagePayload) -> Result<(Vec<Embed>, Vec<Component>), String> {
    let embeds = payload
        .embeds
        .iter()
        .map(build_embed)
        .collect::<Result<Vec<_>, _>>()?;
    let components = payload
        .components
        .iter()
        .map(build_component_row)
        .collect::<Result<Vec<_>, _>>()?;
    Ok((embeds, components))
}

fn build_embed(rendered: &RenderedEmbed) -> Result<Embed, String> {
    let mut builder = EmbedBuilder::new();
    if let Some(title) = &rendered.title {
        builder = builder.title(title);
    }
    if let Some(url) = &rendered.url {
        builder = builder.url(url);
    }
    if let Some(description) = &rendered.description {
        builder = builder.description(description);
    }
    if let Some(color) = rendered.color {
        builder = builder.color(color);
    }
    if let Some(author) = &rendered.author {
        let mut author_builder = EmbedAuthorBuilder::new(&author.name);
        if let Some(url) = &author.url {
            author_builder = author_builder.url(url);
        }
        if let Some(icon_url) = &author.icon_url {
            author_builder = author_builder.icon_url(
                ImageSource::url(icon_url)
                    .map_err(|error| format!("invalid author icon URL: {error}"))?,
            );
        }
        builder = builder.author(author_builder);
    }
    if let Some(footer) = &rendered.footer {
        let mut footer_builder = EmbedFooterBuilder::new(&footer.text);
        if let Some(icon_url) = &footer.icon_url {
            footer_builder = footer_builder.icon_url(
                ImageSource::url(icon_url)
                    .map_err(|error| format!("invalid footer icon URL: {error}"))?,
            );
        }
        builder = builder.footer(footer_builder);
    }
    if let Some(thumbnail_url) = &rendered.thumbnail_url {
        builder = builder.thumbnail(
            ImageSource::url(thumbnail_url)
                .map_err(|error| format!("invalid thumbnail URL: {error}"))?,
        );
    }
    if let Some(image_url) = &rendered.image_url {
        builder = builder.image(
            ImageSource::url(image_url).map_err(|error| format!("invalid image URL: {error}"))?,
        );
    }
    for field in &rendered.fields {
        let mut field_builder = EmbedFieldBuilder::new(&field.name, &field.value);
        if field.inline {
            field_builder = field_builder.inline();
        }
        builder = builder.field(field_builder);
    }
    if rendered.timestamp
        && let Ok(now) = Timestamp::from_secs(OffsetDateTime::now_utc().unix_timestamp())
    {
        builder = builder.timestamp(now);
    }
    builder
        .validate()
        .map_err(|error| format!("invalid embed: {error}"))
        .map(EmbedBuilder::build)
}

fn component_emoji(emoji: &EmojiRef) -> Result<EmojiReactionType, String> {
    Ok(match emoji {
        EmojiRef::Unicode(name) => EmojiReactionType::Unicode { name: name.clone() },
        EmojiRef::Custom { name, id, animated } => EmojiReactionType::Custom {
            animated: *animated,
            id: Id::new_checked(*id).ok_or("invalid emoji ID")?,
            name: Some(name.clone()),
        },
    })
}

fn build_component_row(row: &RenderedComponentRow) -> Result<Component, String> {
    let components = match row {
        RenderedComponentRow::Buttons(buttons) => buttons
            .iter()
            .map(|button| {
                Ok(Component::Button(match button {
                    RenderedButton::Action {
                        id,
                        label,
                        emoji,
                        style,
                        disabled,
                    } => Button {
                        id: None,
                        custom_id: Some(id.clone()),
                        disabled: *disabled,
                        emoji: emoji.as_ref().map(component_emoji).transpose()?,
                        label: label.clone(),
                        sku_id: None,
                        style: match style {
                            ButtonStyle::Primary => TwilightButtonStyle::Primary,
                            ButtonStyle::Secondary => TwilightButtonStyle::Secondary,
                            ButtonStyle::Success => TwilightButtonStyle::Success,
                            ButtonStyle::Danger => TwilightButtonStyle::Danger,
                        },
                        url: None,
                    },
                    RenderedButton::Link {
                        url,
                        label,
                        emoji,
                        disabled,
                    } => Button {
                        id: None,
                        custom_id: None,
                        disabled: *disabled,
                        emoji: emoji.as_ref().map(component_emoji).transpose()?,
                        label: label.clone(),
                        sku_id: None,
                        style: TwilightButtonStyle::Link,
                        url: Some(url.clone()),
                    },
                }))
            })
            .collect::<Result<Vec<_>, String>>()?,
        RenderedComponentRow::SelectMenu {
            id,
            placeholder,
            min_values,
            max_values,
            disabled,
            options,
        } => vec![Component::SelectMenu(SelectMenu {
            channel_types: None,
            custom_id: id.clone(),
            default_values: None,
            disabled: *disabled,
            id: None,
            kind: SelectMenuType::Text,
            max_values: Some(*max_values),
            min_values: Some(*min_values),
            options: Some(
                options
                    .iter()
                    .map(|option| {
                        Ok(SelectMenuOption {
                            default: option.default,
                            description: option.description.clone(),
                            emoji: option.emoji.as_ref().map(component_emoji).transpose()?,
                            label: option.label.clone(),
                            value: option.value.clone(),
                        })
                    })
                    .collect::<Result<Vec<_>, String>>()?,
            ),
            placeholder: placeholder.clone(),
            required: None,
        })],
        RenderedComponentRow::EntitySelectMenu {
            id,
            kind,
            placeholder,
            min_values,
            max_values,
            disabled,
            channel_types,
        } => {
            let mapped_channel_types =
                if *kind == EntitySelectKind::Channel && !channel_types.is_empty() {
                    Some(
                        channel_types
                            .iter()
                            .map(|filter| match filter {
                                ChannelFilter::Text => ChannelType::GuildText,
                                ChannelFilter::Voice => ChannelType::GuildVoice,
                                ChannelFilter::Announcement => ChannelType::GuildAnnouncement,
                                ChannelFilter::Forum => ChannelType::GuildForum,
                                ChannelFilter::Stage => ChannelType::GuildStageVoice,
                                ChannelFilter::Category => ChannelType::GuildCategory,
                                ChannelFilter::Media => ChannelType::GuildMedia,
                            })
                            .collect(),
                    )
                } else {
                    None
                };
            vec![Component::SelectMenu(SelectMenu {
                channel_types: mapped_channel_types,
                custom_id: id.clone(),
                default_values: None,
                disabled: *disabled,
                id: None,
                kind: match kind {
                    EntitySelectKind::User => SelectMenuType::User,
                    EntitySelectKind::Role => SelectMenuType::Role,
                    EntitySelectKind::Mentionable => SelectMenuType::Mentionable,
                    EntitySelectKind::Channel => SelectMenuType::Channel,
                },
                max_values: Some(*max_values),
                min_values: Some(*min_values),
                options: None,
                placeholder: placeholder.clone(),
                required: None,
            })]
        }
    };
    Ok(Component::ActionRow(ActionRow {
        id: None,
        components,
    }))
}

/// Where `Reply` effects go.
enum Reply<'a> {
    Interaction(InteractionReply<'a>),
    Message {
        channel_id: Id<ChannelMarker>,
        message_id: Id<MessageMarker>,
    },
    Unavailable,
}

struct InteractionReply<'a> {
    id: Id<InteractionMarker>,
    token: &'a str,
    is_component: bool,
    source_message: Option<(Id<ChannelMarker>, Id<MessageMarker>)>,
    /// Whether `@original` points to the clicked message rather than a reply.
    original_is_source: bool,
    state: ReplyState,
    /// Webhook interactions send their first response back through the HTTP
    /// route; gateway interactions use the REST API.
    ack: Option<InteractionAck>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum ReplyState {
    /// Nothing sent yet: Discord expects an answer within 3 seconds.
    Pending,
    /// "Thinking…" was sent; the first reply edits it.
    DeferredMessage,
    /// Silent component ACK was sent; the first update edits the clicked message.
    DeferredUpdate,
    /// An initial response was sent; later replies are follow-ups.
    Sent,
}

fn first_leaf_effect(effects: &[Effect]) -> Option<&Effect> {
    for effect in effects {
        match effect {
            Effect::MeasureDuration { effects, .. } => {
                if let Some(effect) = first_leaf_effect(effects) {
                    return Some(effect);
                }
            }
            Effect::Parallel { effects } => {
                if let Some(effect) = first_leaf_effect(effects) {
                    return Some(effect);
                }
            }
            Effect::Retry { effect, .. } | Effect::ActionTimeout { effect, .. } => {
                return Some(effect);
            }
            effect => return Some(effect),
        }
    }
    None
}

fn contains_modal(effects: &[Effect]) -> bool {
    effects.iter().any(|effect| match effect {
        Effect::ShowModal { .. } => true,
        Effect::MeasureDuration { effects, .. } | Effect::Parallel { effects } => {
            contains_modal(effects)
        }
        Effect::Retry { effect, .. } | Effect::ActionTimeout { effect, .. } => {
            contains_modal(std::slice::from_ref(effect.as_ref()))
        }
        _ => false,
    })
}

fn find_defer(effects: &[Effect]) -> Option<bool> {
    effects.iter().find_map(|effect| match effect {
        Effect::DeferInteraction { ephemeral } => Some(*ephemeral),
        Effect::MeasureDuration { effects, .. } | Effect::Parallel { effects } => {
            find_defer(effects)
        }
        Effect::Retry { effect, .. } | Effect::ActionTimeout { effect, .. } => {
            find_defer(std::slice::from_ref(effect.as_ref()))
        }
        _ => None,
    })
}

fn find_response(effects: &[Effect]) -> Option<&Effect> {
    effects.iter().find_map(|effect| match effect {
        effect @ (Effect::Reply { .. } | Effect::UpdateMessage { .. }) => Some(effect),
        Effect::MeasureDuration { effects, .. } | Effect::Parallel { effects } => {
            find_response(effects)
        }
        Effect::Retry { effect, .. } | Effect::ActionTimeout { effect, .. } => {
            find_response(std::slice::from_ref(effect.as_ref()))
        }
        _ => None,
    })
}

/// How an interaction's first response goes out: right away, or after a
/// defer. Either way, `fallback` is the defer the HTTP route sends when the
/// program is too slow.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct FirstResponsePlan {
    immediate: bool,
    fallback: DeferKind,
}

/// An immediate reply, update or modal is sent as is. Anything else first
/// (a wait, an HTTP call, other REST calls) is deferred, in the form the first
/// reply or update needs.
fn first_response_plan(effects: &[Effect], is_component: bool) -> FirstResponsePlan {
    let immediate = matches!(
        first_leaf_effect(effects),
        Some(Effect::Reply { .. } | Effect::UpdateMessage { .. } | Effect::ShowModal { .. })
    ) || contains_modal(effects);
    let fallback = match (find_defer(effects), find_response(effects)) {
        (Some(false), _) if is_component => DeferKind::Update,
        (Some(ephemeral), _) => DeferKind::Message { ephemeral },
        (_, Some(Effect::UpdateMessage { .. })) => DeferKind::Update,
        (_, Some(Effect::Reply { ephemeral, .. })) => DeferKind::Message {
            ephemeral: *ephemeral,
        },
        _ if is_component => DeferKind::Update,
        _ => DeferKind::Message { ephemeral: true },
    };
    FirstResponsePlan {
        immediate,
        fallback,
    }
}

impl InteractionReply<'_> {
    /// Before a first response: for a webhook interaction, take the right to
    /// send it, or continue from the defer the HTTP route already sent.
    fn settle(&mut self) -> Option<FirstResponse> {
        if self.state != ReplyState::Pending {
            return None;
        }
        match self.ack.take()?.claim() {
            Ok(first) => Some(first),
            Err(kind) => {
                self.apply_defer(kind);
                None
            }
        }
    }

    fn apply_defer(&mut self, kind: DeferKind) {
        (self.state, self.original_is_source) = match kind {
            DeferKind::Message { .. } => (ReplyState::DeferredMessage, false),
            DeferKind::Update => (ReplyState::DeferredUpdate, true),
        };
    }

    /// Send the first response: in the HTTP body for a webhook interaction,
    /// through the REST API for a gateway one.
    async fn create_initial(
        &self,
        bot: &BotContext,
        first: Option<FirstResponse>,
        response: InteractionResponse,
    ) -> Result<(), twilight_http::Error> {
        match first {
            Some(first) => {
                first.send(response);
                Ok(())
            }
            None => bot
                .http
                .interaction(bot.application_id)
                .create_response(self.id, self.token, &response)
                .await
                .map(drop),
        }
    }
}

impl Reply<'_> {
    /// Interactions must be answered within 3 seconds. When the first effect
    /// is not an immediate reply, update, or modal, acknowledge right away.
    async fn prepare(&mut self, bot: &BotContext, effects: &[Effect]) {
        let Self::Interaction(interaction) = self else {
            return;
        };
        let plan = first_response_plan(effects, interaction.is_component);
        if let Some(ack) = &interaction.ack {
            ack.set_fallback(plan.fallback);
        }
        if plan.immediate {
            return;
        }
        let first = interaction.settle();
        if interaction.state != ReplyState::Pending {
            return;
        }
        match interaction
            .create_initial(bot, first, plan.fallback.response())
            .await
        {
            Ok(()) => interaction.apply_defer(plan.fallback),
            Err(error) => tracing::warn!(bot = %bot.id, %error, "failed to defer interaction"),
        }
    }

    async fn show_modal(
        &mut self,
        bot: &BotContext,
        id: &str,
        title: &str,
        inputs: &[RenderedModalInput],
    ) -> Result<(), String> {
        let Self::Interaction(interaction) = self else {
            return Err("opening a modal needs an interaction trigger".to_owned());
        };
        let first = interaction.settle();
        if interaction.state != ReplyState::Pending {
            return Err("opening a modal must be the first response".to_owned());
        }
        let components = build_modal_components(inputs);
        let response = ModalBuilder::new(id, title, components).build();
        interaction.state = ReplyState::Sent;
        interaction
            .create_initial(bot, first, response)
            .await
            .map_err(|error| describe(&error, "open the modal"))
    }

    async fn send(
        &mut self,
        bot: &BotContext,
        payload: &MessagePayload,
        ephemeral: bool,
    ) -> Result<(), String> {
        let (embeds, components) = build_rich(payload)?;
        let poll = payload.poll.as_ref().map(build_poll);
        let attachments = build_attachments(&payload.attachments);
        match self {
            Self::Interaction(interaction) => {
                let first = interaction.settle();
                let client = bot.http.interaction(bot.application_id);
                let result = match interaction.state {
                    ReplyState::Pending => {
                        let mut builder = ChannelMessageBuilder::new()
                            .allowed_mentions(allowed_mentions())
                            .flags(flags(ephemeral));
                        if let Some(content) = payload.content.as_deref() {
                            builder = builder.content(content);
                        }
                        if !embeds.is_empty() {
                            builder = builder.embeds(embeds);
                        }
                        if !components.is_empty() {
                            builder = builder.components(components);
                        }
                        if let Some(poll) = poll {
                            builder = builder.poll(poll);
                        }
                        if !attachments.is_empty() {
                            builder = builder.attachments(attachments);
                        }
                        let response = builder.build();
                        interaction.original_is_source = false;
                        interaction.create_initial(bot, first, response).await
                    }
                    ReplyState::DeferredMessage => {
                        let mut req = client
                            .update_response(interaction.token)
                            .content(payload.content.as_deref());
                        if !embeds.is_empty() {
                            req = req.embeds(Some(&embeds));
                        }
                        if !components.is_empty() {
                            req = req.components(Some(&components));
                        }
                        if !attachments.is_empty() {
                            req = req.attachments(&attachments);
                        }
                        req.await.map(drop)
                    }
                    ReplyState::DeferredUpdate | ReplyState::Sent => {
                        let mut req = client
                            .create_followup(interaction.token)
                            .flags(flags(ephemeral));
                        if let Some(content) = payload.content.as_deref() {
                            req = req.content(content);
                        }
                        if !embeds.is_empty() {
                            req = req.embeds(&embeds);
                        }
                        if !components.is_empty() {
                            req = req.components(&components);
                        }
                        if let Some(poll) = poll {
                            req = req.poll(poll);
                        }
                        if !attachments.is_empty() {
                            req = req.attachments(&attachments);
                        }
                        req.await.map(drop)
                    }
                };
                interaction.state = ReplyState::Sent;
                result.map_err(|error| describe(&error, "reply"))
            }
            Self::Message {
                channel_id,
                message_id,
            } => {
                let mut req = bot
                    .http
                    .create_message(*channel_id)
                    .reply(*message_id)
                    .fail_if_not_exists(false);
                if let Some(content) = payload.content.as_deref() {
                    req = req.content(content);
                }
                if !embeds.is_empty() {
                    req = req.embeds(&embeds);
                }
                if !components.is_empty() {
                    req = req.components(&components);
                }
                if let Some(poll) = poll.as_ref() {
                    req = req.poll(poll);
                }
                if !attachments.is_empty() {
                    req = req.attachments(&attachments);
                }
                req.await
                    .map(drop)
                    .map_err(|error| describe(&error, "reply"))
            }
            Self::Unavailable => Err("there is no message to reply to".to_owned()),
        }
    }

    async fn update(&mut self, bot: &BotContext, payload: &MessagePayload) -> Result<(), String> {
        let Self::Interaction(interaction) = self else {
            return Err(
                "only button and select menu triggers can update the clicked message".to_owned(),
            );
        };
        if !interaction.is_component {
            return Err(
                "only button and select menu triggers can update the clicked message".to_owned(),
            );
        }
        let (embeds, components) = build_rich(payload)?;
        let keep_body = payload.content.is_none() && embeds.is_empty();
        let first = interaction.settle();
        let client = bot.http.interaction(bot.application_id);

        let result = match (interaction.state, interaction.original_is_source) {
            (ReplyState::Pending, _) => {
                let mut builder = UpdateMessageBuilder::new()
                    .allowed_mentions(allowed_mentions())
                    .components(components);
                if !keep_body {
                    builder = builder
                        .content(payload.content.as_deref().unwrap_or(""))
                        .embeds(embeds);
                }
                let response = builder.build();
                interaction.original_is_source = true;
                interaction.state = ReplyState::Sent;
                interaction.create_initial(bot, first, response).await
            }
            (ReplyState::DeferredUpdate, _) | (ReplyState::Sent, true) => {
                interaction.state = ReplyState::Sent;
                let mut req = client
                    .update_response(interaction.token)
                    .components(Some(&components));
                if !keep_body {
                    req = req
                        .content(payload.content.as_deref())
                        .embeds(Some(&embeds));
                }
                req.await.map(drop)
            }
            (ReplyState::DeferredMessage, _) | (ReplyState::Sent, false) => {
                let Some((channel_id, message_id)) = interaction.source_message else {
                    return Err("there is no message to update".to_owned());
                };
                let mut req = bot
                    .http
                    .update_message(channel_id, message_id)
                    .components(Some(&components));
                if !keep_body {
                    req = req
                        .content(payload.content.as_deref())
                        .embeds(Some(&embeds));
                }
                req.await.map(drop)
            }
        };
        result.map_err(|error| describe(&error, "update the message"))
    }

    async fn followup(
        &mut self,
        bot: &BotContext,
        payload: &MessagePayload,
        ephemeral: bool,
    ) -> Result<(), String> {
        let Self::Interaction(interaction) = self else {
            return Err("sending a follow-up needs an interaction trigger".to_owned());
        };
        if interaction.state == ReplyState::Pending {
            return Err(
                "send or defer the initial interaction response before a follow-up".to_owned(),
            );
        }
        let (embeds, components) = build_rich(payload)?;
        let poll = payload.poll.as_ref().map(build_poll);
        let attachments = build_attachments(&payload.attachments);
        let client = bot.http.interaction(bot.application_id);
        let mut req = client
            .create_followup(interaction.token)
            .flags(flags(ephemeral));
        if let Some(content) = payload.content.as_deref() {
            req = req.content(content);
        }
        if !embeds.is_empty() {
            req = req.embeds(&embeds);
        }
        if !components.is_empty() {
            req = req.components(&components);
        }
        if let Some(poll) = poll {
            req = req.poll(poll);
        }
        if !attachments.is_empty() {
            req = req.attachments(&attachments);
        }
        req.await
            .map(drop)
            .map_err(|error| describe(&error, "send the interaction follow-up"))?;
        interaction.state = ReplyState::Sent;
        Ok(())
    }

    async fn edit_original(
        &mut self,
        bot: &BotContext,
        payload: &MessagePayload,
    ) -> Result<(), String> {
        let Self::Interaction(interaction) = self else {
            return Err("editing the original response needs an interaction trigger".to_owned());
        };
        if interaction.state == ReplyState::Pending {
            return Err("the original interaction response has not been created yet".to_owned());
        }
        let (embeds, components) = build_rich(payload)?;
        let keep_body = payload.content.is_none() && embeds.is_empty();
        let client = bot.http.interaction(bot.application_id);
        let mut request = client
            .update_response(interaction.token)
            .components(Some(&components));
        if !keep_body {
            request = request
                .content(payload.content.as_deref())
                .embeds(Some(&embeds));
        }
        request
            .await
            .map(drop)
            .map_err(|error| describe(&error, "edit the original interaction response"))?;
        interaction.state = ReplyState::Sent;
        Ok(())
    }

    async fn delete_original(&mut self, bot: &BotContext) -> Result<(), String> {
        let Self::Interaction(interaction) = self else {
            return Err("deleting the original response needs an interaction trigger".to_owned());
        };
        if interaction.state == ReplyState::Pending {
            return Err("the original interaction response has not been created yet".to_owned());
        }
        bot.http
            .interaction(bot.application_id)
            .delete_response(interaction.token)
            .await
            .map(drop)
            .map_err(|error| describe(&error, "delete the original interaction response"))?;
        interaction.state = ReplyState::Sent;
        Ok(())
    }

    /// Make sure every interaction is answered, and report errors ephemerally.
    async fn finish(&mut self, bot: &BotContext, notice: Option<&str>) {
        let Self::Interaction(interaction) = self else {
            return;
        };
        let first = interaction.settle();
        let content = match notice {
            Some(notice) => notice,
            None if interaction.state == ReplyState::Sent => return,
            None if interaction.is_component && interaction.state == ReplyState::DeferredUpdate => {
                return;
            }
            None => "✅ Done.",
        };
        let client = bot.http.interaction(bot.application_id);
        let result = match interaction.state {
            ReplyState::Pending => {
                let response = ChannelMessageBuilder::new()
                    .content(content)
                    .flags(MessageFlags::EPHEMERAL)
                    .build();
                interaction.create_initial(bot, first, response).await
            }
            ReplyState::DeferredMessage => client
                .update_response(interaction.token)
                .content(Some(content))
                .await
                .map(drop),
            ReplyState::DeferredUpdate | ReplyState::Sent => client
                .create_followup(interaction.token)
                .content(content)
                .flags(MessageFlags::EPHEMERAL)
                .await
                .map(drop),
        };
        interaction.state = ReplyState::Sent;
        if let Err(error) = result {
            tracing::warn!(bot = %bot.id, %error, "failed to answer interaction");
        }
    }
}

fn flags(ephemeral: bool) -> MessageFlags {
    if ephemeral {
        MessageFlags::EPHEMERAL
    } else {
        MessageFlags::empty()
    }
}

/// A message the bot owner can act on, shown in the execution history.
fn describe(error: &twilight_http::Error, action: &str) -> String {
    let ErrorType::Response {
        error: DiscordApiError::General(api),
        ..
    } = error.kind()
    else {
        return format!("could not {action}: {error}");
    };
    let hint = match api.code {
        50_013 => "the bot is missing a permission, or its role is below the role it manages",
        50_001 => "the bot cannot see this channel",
        10_003 => "this channel does not exist anymore",
        10_011 => "this role does not exist anymore",
        10_014 => "this emoji is unknown to the bot",
        10_008 => "the message was deleted",
        10_007 => "this member is no longer in the server",
        10_013 => "this user does not exist anymore",
        50_007 => "this user does not accept direct messages from the bot",
        _ => return format!("could not {action}: {} (code {})", api.message, api.code),
    };
    format!("could not {action}: {hint}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use disblock_program::{
        RenderedEmbedAuthor, RenderedEmbedField, RenderedEmbedFooter, RenderedPollAnswer,
        RenderedSelectOption, WATERMARK_TEXT, apply_watermark,
    };
    use twilight_http::request::TryIntoRequest as _;
    use twilight_model::application::interaction::modal::{
        ModalInteractionActionRow, ModalInteractionLabel, ModalInteractionTextInput,
    };
    use twilight_model::http::interaction::InteractionResponseType;
    use twilight_model::util::ImageHash;

    fn user(avatar: Option<ImageHash>) -> User {
        User {
            accent_color: None,
            avatar,
            avatar_decoration: None,
            avatar_decoration_data: None,
            banner: None,
            bot: false,
            discriminator: 0,
            email: None,
            flags: None,
            global_name: None,
            id: Id::new(4_194_304),
            locale: None,
            mfa_enabled: None,
            name: "ada".to_owned(),
            premium_type: None,
            primary_guild: None,
            public_flags: None,
            system: None,
            verified: None,
        }
    }

    fn reply(ephemeral: bool) -> Effect {
        Effect::Reply {
            message: MessagePayload::default(),
            ephemeral,
        }
    }

    #[test]
    fn builds_custom_and_default_user_avatar_urls() {
        let avatar = ImageHash::parse(b"0123456789abcdef0123456789abcdef").expect("valid hash");
        assert_eq!(
            user_avatar_url(&user(Some(avatar))),
            "https://cdn.discordapp.com/avatars/4194304/0123456789abcdef0123456789abcdef.png?size=1024"
        );
        assert_eq!(
            user_avatar_url(&user(None)),
            "https://cdn.discordapp.com/embed/avatars/1.png"
        );
    }

    #[test]
    fn answers_an_ephemeral_first_reply_immediately() {
        let plan = first_response_plan(&[reply(true)], false);
        assert_eq!(
            plan,
            FirstResponsePlan {
                immediate: true,
                fallback: DeferKind::Message { ephemeral: true },
            }
        );
    }

    #[test]
    fn formats_modern_and_legacy_user_tags() {
        let modern = user(None);
        assert_eq!(user_tag(&modern), "ada");

        let mut legacy = user(None);
        legacy.discriminator = 42;
        assert_eq!(user_tag(&legacy), "ada#0042");
    }

    #[test]
    fn opens_a_first_modal_immediately() {
        let modal = Effect::ShowModal {
            id: "form".to_owned(),
            title: "Form".to_owned(),
            inputs: Vec::new(),
        };
        assert!(first_response_plan(&[modal], false).immediate);
    }

    #[test]
    fn defers_a_wait_with_the_first_reply_visibility() {
        let effects = [Effect::Wait { seconds: 2 }, reply(true)];
        let plan = first_response_plan(&effects, false);
        assert!(!plan.immediate);
        let response = plan.fallback.response();
        assert_eq!(
            response.kind,
            InteractionResponseType::DeferredChannelMessageWithSource
        );
        assert_eq!(
            response.data.and_then(|data| data.flags),
            Some(MessageFlags::EPHEMERAL)
        );

        let public = first_response_plan(&[Effect::Wait { seconds: 2 }, reply(false)], false);
        assert_eq!(public.fallback, DeferKind::Message { ephemeral: false });
    }

    #[test]
    fn defers_a_component_wait_as_a_silent_update() {
        let plan = first_response_plan(&[Effect::Wait { seconds: 2 }], true);
        assert_eq!(
            plan,
            FirstResponsePlan {
                immediate: false,
                fallback: DeferKind::Update,
            }
        );
    }

    #[tokio::test]
    async fn watermarked_embeds_stay_valid_for_discord() {
        let mut payload = MessagePayload {
            embeds: vec![RenderedEmbed {
                description: Some("d".repeat(4000)),
                footer: Some(RenderedEmbedFooter {
                    text: "é".repeat(2048),
                    icon_url: None,
                }),
                ..RenderedEmbed::default()
            }],
            ..MessagePayload::default()
        };
        apply_watermark(
            &mut payload.embeds,
            Some("https://disblock.org/disblock-icon.png"),
        );

        let (embeds, _) = build_rich(&payload).expect("valid watermarked embed");
        let footer = embeds[0].footer.as_ref().expect("footer");
        assert!(footer.text.ends_with(WATERMARK_TEXT));
        assert_eq!(footer.text.chars().count(), 6000 - 4000);
        assert_eq!(
            footer.icon_url.as_deref(),
            Some("https://disblock.org/disblock-icon.png")
        );
        twilight_http::Client::new(String::new())
            .create_message(Id::new(1))
            .embeds(&embeds)
            .try_into_request()
            .expect("Discord accepts the watermarked message");
    }

    #[tokio::test]
    async fn builds_valid_discord_embeds_and_components() {
        let payload = MessagePayload {
            content: Some("Hello!".to_owned()),
            embeds: vec![RenderedEmbed {
                title: Some("Welcome".to_owned()),
                url: Some("https://example.com".to_owned()),
                description: Some("Pick a role below.".to_owned()),
                color: Some(0x0058_65F2),
                author: Some(RenderedEmbedAuthor {
                    name: "Bot".to_owned(),
                    url: Some("https://example.com".to_owned()),
                    icon_url: Some("https://example.com/a.png".to_owned()),
                }),
                footer: Some(RenderedEmbedFooter {
                    text: "Footer".to_owned(),
                    icon_url: Some("https://example.com/f.png".to_owned()),
                }),
                thumbnail_url: Some("https://example.com/t.png".to_owned()),
                image_url: Some("https://example.com/i.png".to_owned()),
                fields: vec![RenderedEmbedField {
                    name: "Members".to_owned(),
                    value: "42".to_owned(),
                    inline: true,
                }],
                timestamp: true,
            }],
            components: vec![
                RenderedComponentRow::Buttons(vec![
                    RenderedButton::Action {
                        id: "verify".to_owned(),
                        label: Some("Verify".to_owned()),
                        emoji: Some(EmojiRef::Unicode("✅".to_owned())),
                        style: ButtonStyle::Success,
                        disabled: false,
                    },
                    RenderedButton::Link {
                        url: "https://example.com".to_owned(),
                        label: Some("Docs".to_owned()),
                        emoji: None,
                        disabled: false,
                    },
                ]),
                RenderedComponentRow::SelectMenu {
                    id: "role".to_owned(),
                    placeholder: Some("Choose...".to_owned()),
                    min_values: 1,
                    max_values: 1,
                    disabled: false,
                    options: vec![RenderedSelectOption {
                        label: "Updates".to_owned(),
                        value: "updates".to_owned(),
                        description: Some("Get pinged".to_owned()),
                        emoji: Some(EmojiRef::Custom {
                            name: "bell".to_owned(),
                            id: 123_456_789_012_345_678,
                            animated: true,
                        }),
                        default: false,
                    }],
                },
                RenderedComponentRow::EntitySelectMenu {
                    id: "pick_channel".to_owned(),
                    kind: EntitySelectKind::Channel,
                    placeholder: Some("Pick a text channel".to_owned()),
                    min_values: 1,
                    max_values: 2,
                    disabled: false,
                    channel_types: vec![ChannelFilter::Text],
                },
            ],
            poll: Some(RenderedPoll {
                question: "Favorite color?".to_owned(),
                answers: vec![
                    RenderedPollAnswer {
                        text: "Blue".to_owned(),
                        emoji: Some(EmojiRef::Unicode("🔵".to_owned())),
                    },
                    RenderedPollAnswer {
                        text: "Green".to_owned(),
                        emoji: None,
                    },
                ],
                duration_hours: 24,
                allow_multiselect: false,
            }),
            attachments: vec![RenderedAttachment {
                filename: "summary.txt".to_owned(),
                content: "Hello attachment".to_owned(),
            }],
        };

        let (embeds, components) = build_rich(&payload).expect("valid rich payload");
        let poll = build_poll(payload.poll.as_ref().unwrap());
        let attachments = build_attachments(&payload.attachments);
        assert_eq!(embeds.len(), 1);
        assert!(embeds[0].timestamp.is_some());
        assert_eq!(components.len(), 3);

        let client = twilight_http::Client::new(String::new());
        client
            .create_message(Id::new(1))
            .content("Hello!")
            .embeds(&embeds)
            .components(&components)
            .poll(&poll)
            .attachments(&attachments)
            .try_into_request()
            .expect("twilight accepts built embeds, components, poll, and attachments");
    }

    #[test]
    fn builds_valid_modals_and_extracts_modal_fields() {
        let components = build_modal_components(&[RenderedModalInput {
            id: "reason".to_owned(),
            label: "Reason".to_owned(),
            style: TextInputStyle::Paragraph,
            placeholder: Some("Write here".to_owned()),
            required: true,
            min_length: Some(3),
            max_length: Some(200),
            value: None,
        }]);
        let modal = ModalBuilder::new("warn_modal", "Warn member", components).build();
        assert_eq!(modal.kind, InteractionResponseType::Modal);

        let extracted = extract_modal_fields(&[
            ModalInteractionComponent::ActionRow(ModalInteractionActionRow {
                id: 1,
                components: vec![ModalInteractionComponent::TextInput(
                    ModalInteractionTextInput {
                        custom_id: "reason".to_owned(),
                        id: 2,
                        value: "Spamming".to_owned(),
                    },
                )],
            }),
            ModalInteractionComponent::Label(ModalInteractionLabel {
                id: 3,
                component: Box::new(ModalInteractionComponent::TextInput(
                    ModalInteractionTextInput {
                        custom_id: "notes".to_owned(),
                        id: 4,
                        value: "Second warning".to_owned(),
                    },
                )),
            }),
        ]);
        assert_eq!(
            extracted,
            vec![
                ("reason".to_owned(), "Spamming".to_owned()),
                ("notes".to_owned(), "Second warning".to_owned()),
            ]
        );
    }

    #[test]
    fn validates_public_ips_for_outbound_http() {
        use std::net::{Ipv4Addr, Ipv6Addr};
        assert!(is_public_ip(IpAddr::V4(Ipv4Addr::new(1, 1, 1, 1))));
        assert!(is_public_ip(IpAddr::V6(
            "2606:4700:4700::1111".parse::<Ipv6Addr>().unwrap()
        )));

        assert!(!is_public_ip(IpAddr::V4(Ipv4Addr::new(127, 0, 0, 1))));
        assert!(!is_public_ip(IpAddr::V4(Ipv4Addr::new(10, 0, 0, 5))));
        assert!(!is_public_ip(IpAddr::V4(Ipv4Addr::new(172, 16, 0, 1))));
        assert!(!is_public_ip(IpAddr::V4(Ipv4Addr::new(192, 168, 1, 1))));
        assert!(!is_public_ip(IpAddr::V4(Ipv4Addr::new(169, 254, 169, 254))));
        assert!(!is_public_ip(IpAddr::V4(Ipv4Addr::new(100, 64, 0, 1))));
        assert!(!is_public_ip(IpAddr::V6(Ipv6Addr::LOCALHOST)));
        assert!(!is_public_ip(IpAddr::V6(
            "fc00::1".parse::<Ipv6Addr>().unwrap()
        )));
        assert!(!is_public_ip(IpAddr::V6(
            "fe80::1".parse::<Ipv6Addr>().unwrap()
        )));
        assert!(!is_public_ip(IpAddr::V6(
            "::ffff:127.0.0.1".parse::<Ipv6Addr>().unwrap()
        )));
    }

    #[test]
    fn expands_http_placeholders_and_json_paths() {
        assert!(is_sensitive_http_header("Set-Cookie"));
        assert!(is_sensitive_http_header("authorization"));
        assert!(!is_sensitive_http_header("ETag"));
        let created = RunCreatedState {
            http_response: Some(HttpResponseState {
                status: 200,
                ok: true,
                body: "{\"user\":{\"name\":\"Ada\"},\"items\":[{\"score\":42}]}".to_owned(),
                json: Some(serde_json::json!({
                    "user": {"name": "Ada"},
                    "items": [{"score": 42}],
                    "enabled": true,
                    "empty": null
                })),
                headers: vec![("etag".to_owned(), "W/\"abc123\"".to_owned())],
            }),
            ..RunCreatedState::default()
        };

        let rendered = replace_created_placeholders(
            "status={http.status} ok={http.ok} who={http.json.user.name} score={http.json.items.0.score} etag={http.header.ETag} cookie={http.header.Set-Cookie} missing={http.json.missing} raw={http.body}",
            &created,
        );
        assert_eq!(
            rendered,
            "status=200 ok=true who=Ada score=42 etag=W/\"abc123\" cookie= missing= raw={\"user\":{\"name\":\"Ada\"},\"items\":[{\"score\":42}]}"
        );
    }

    #[test]
    fn expands_created_expression_placeholders() {
        let created = RunCreatedState {
            emoji: Some(Id::new(123_456_789_012_345_678)),
            sticker: Some(Id::new(222_222_222_222_222_222)),
            ..RunCreatedState::default()
        };
        assert_eq!(
            replace_created_placeholders(
                "emoji={created.emoji.id} sticker={created.sticker.id}",
                &created,
            ),
            "emoji=123456789012345678 sticker=222222222222222222"
        );
    }

    #[test]
    fn resolves_http_secrets_only_at_dispatch_and_redacts_diagnostics() {
        let secrets = SecretResolver {
            values: BTreeMap::from([("weather_api".to_owned(), "never-log-this".to_owned())]),
        };
        assert_eq!(
            secrets
                .render("Bearer {secret:weather_api}")
                .expect("secret resolves"),
            "Bearer never-log-this"
        );
        assert!(secrets.render("{secret:missing}").is_err());
        assert_eq!(
            secrets.redact("request rejected: never-log-this {secret:weather_api}"),
            "request rejected: [secret redacted] [secret redacted]"
        );
        assert!(!is_secret_name("Weather"));
        assert!(is_secret_name("weather_api2"));
    }

    #[test]
    fn limits_secret_interpolation_to_http_headers_and_bodies() {
        let header_and_body = Effect::HttpRequest {
            method: HttpMethod::Post,
            url: "https://api.example.test/events".to_owned(),
            query: vec![("mode".to_owned(), "safe".to_owned())],
            headers: vec![(
                "Authorization".to_owned(),
                "Bearer {secret:access_token}".to_owned(),
            )],
            retry: None,
            timeout_seconds: None,
            pagination: None,
            body: Some(
                r#"{"key":"{secret:access_token}","other":"{secret:webhook_key}"}"#.to_owned(),
            ),
        };
        assert_eq!(
            secret_names_for_effects(std::slice::from_ref(&header_and_body))
                .expect("allowed secret locations"),
            BTreeSet::from(["access_token".to_owned(), "webhook_key".to_owned()])
        );

        let nested = Effect::Parallel {
            effects: vec![
                Effect::Retry {
                    attempts: 2,
                    backoff_seconds: 1,
                    effect: Box::new(header_and_body.clone()),
                },
                Effect::ActionTimeout {
                    seconds: 5,
                    effect: Box::new(Effect::MeasureDuration {
                        label: "request".to_owned(),
                        effects: vec![header_and_body.clone()],
                    }),
                },
            ],
        };
        assert_eq!(
            secret_names_for_effects(&[nested]).expect("nested HTTP secrets resolve"),
            BTreeSet::from(["access_token".to_owned(), "webhook_key".to_owned()])
        );

        let basic_template = format!("Basic {}", BASE64.encode("client:{secret:access_token}"));
        let basic_auth = Effect::HttpRequest {
            method: HttpMethod::Get,
            url: "https://api.example.test/events".to_owned(),
            query: vec![],
            headers: vec![("Authorization".to_owned(), basic_template.clone())],
            retry: None,
            timeout_seconds: None,
            pagination: None,
            body: None,
        };
        assert_eq!(
            secret_names_for_effects(&[basic_auth]).expect("Basic auth is decoded before send"),
            BTreeSet::from(["access_token".to_owned()])
        );
        let resolver = SecretResolver {
            values: BTreeMap::from([("access_token".to_owned(), "s3cr3t".to_owned())]),
        };
        assert_eq!(
            resolver
                .render_header("Authorization", &basic_template)
                .expect("Basic auth is re-encoded after resolution"),
            format!("Basic {}", BASE64.encode("client:s3cr3t"))
        );

        let query_secret = Effect::HttpRequest {
            method: HttpMethod::Get,
            url: "https://api.example.test/events".to_owned(),
            query: vec![("token".to_owned(), "{secret:access_token}".to_owned())],
            headers: vec![],
            retry: None,
            timeout_seconds: None,
            pagination: None,
            body: None,
        };
        assert!(secret_names_for_effects(&[query_secret]).is_err());

        let url_secret = Effect::HttpRequest {
            method: HttpMethod::Get,
            url: "https://api.example.test/{secret:access_token}".to_owned(),
            query: vec![],
            headers: vec![],
            retry: None,
            timeout_seconds: None,
            pagination: None,
            body: None,
        };
        assert!(secret_names_for_effects(&[url_secret]).is_err());
    }
}
