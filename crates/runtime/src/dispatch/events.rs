//! Gateway events other than interactions: members, messages, reactions,
//! channels, roles, invites, scheduled events, moderation and voice.

use std::borrow::Cow;

use disblock_program::{
    CompiledProgram, Context, Event, EventKind, ExpressionEventKind, ScheduledEventKind,
    StageEventKind,
};
use twilight_model::channel::Message;
use twilight_model::gateway::GatewayReaction;
use twilight_model::guild::Member;
use twilight_model::id::Id;
use twilight_model::id::marker::{
    ChannelMarker, GuildMarker, MessageMarker, RoleMarker, UserMarker,
};
use twilight_model::user::User;

use crate::BotContext;
use crate::voice::VoiceChange;

use super::reply::Reply;
use super::{
    Target, apply_message_author_context, context_for, display_name, message_embed_values,
    reaction_emoji, role_ids, run_many, user_avatar_url, user_tag,
};

pub(super) async fn on_member_add(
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

pub(super) async fn on_member_remove(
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

pub(super) async fn on_member_update(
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

pub(super) async fn on_ban(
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

pub(super) async fn on_message(bot: &BotContext, program: &CompiledProgram, message: &Message) {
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

pub(super) async fn on_message_update(
    bot: &BotContext,
    program: &CompiledProgram,
    message: &Message,
) {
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

pub(super) async fn on_message_delete(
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

pub(super) async fn on_reaction(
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

pub(super) async fn on_thread_create(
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

pub(super) async fn on_channel_event(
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

pub(super) async fn on_role_event(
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

pub(super) async fn on_invite_create(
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

pub(super) async fn on_invite_delete(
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

pub(super) async fn on_scheduled_event(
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

pub(super) async fn on_scheduled_event_subscription(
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

pub(super) async fn on_audit_log_entry_create(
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

pub(super) async fn on_stage_instance_event(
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

pub(super) async fn on_webhooks_update(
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

pub(super) async fn on_guild_expressions_update(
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

pub(super) async fn on_automod_execution(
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
pub(super) async fn on_poll_vote(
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

pub(super) async fn on_voice_state_update(
    bot: &BotContext,
    program: &CompiledProgram,
    voice: &twilight_model::voice::VoiceState,
    change: Option<VoiceChange>,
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
        ..Context::default()
    };
    let target = Target {
        guild_id: Some(guild_id),
        user_id: Some(voice.user_id),
    };
    let runs = std::iter::once((
        EventKind::VoiceStateUpdate,
        voice.channel_id,
        "voice state update",
    ))
    .chain(change.into_iter().flat_map(voice_events));
    for (kind, channel_id, failure_label) in runs {
        // Most voice events trigger nothing: they do not count against the bot's limit.
        if !program.reacts_to(kind) {
            continue;
        }
        let event = Event {
            kind,
            context: Context {
                channel_id: channel_id.map(Id::get),
                voice_previous_channel_id: change
                    .filter(|change| change.to.is_some() && change.to == channel_id)
                    .and_then(|change| change.from)
                    .map(Id::get),
                ..context.clone()
            },
        };
        run_many(
            bot,
            program,
            &event,
            target,
            || Reply::Unavailable,
            failure_label,
        )
        .await;
    }
}

/// What a change of voice channel triggers, with the channel it is about and the name of the
/// trigger. Going from a channel to another one is leaving the first and entering the second.
fn voice_events(
    change: VoiceChange,
) -> impl Iterator<Item = (EventKind<'static>, Option<Id<ChannelMarker>>, &'static str)> {
    let VoiceChange { from, to } = change;
    let moved = from.is_some() && to.is_some();
    [
        from.map(|channel| {
            let channel_id = channel.get();
            (
                EventKind::VoiceLeave { channel_id, moved },
                from,
                "voice leave",
            )
        }),
        to.map(|channel| {
            let channel_id = channel.get();
            (EventKind::VoiceJoin { channel_id, moved }, to, "voice join")
        }),
        to.filter(|_| moved).map(|channel| {
            let channel_id = channel.get();
            (EventKind::VoiceMove { channel_id }, to, "voice move")
        }),
    ]
    .into_iter()
    .flatten()
}
