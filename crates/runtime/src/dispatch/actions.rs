//! The Discord actions of a run's effects: messages, reactions, invites,
//! scheduled events, webhooks, channels, roles, moderation and AutoMod.

use std::borrow::Cow;
use std::time::Duration;

use disblock_program::{
    AttachmentContent, Bilingual, ChannelPermissionPreset, EmojiRef, GuildChannelKind,
    MessagePayload, MessageTransferKind, PermissionTargetKind, RoleChangeAction, VoiceModAction,
    WebhookTarget, apply_layout_watermark,
};
use time::OffsetDateTime;
use twilight_http::request::AuditLogReason;
use twilight_http::request::channel::reaction::RequestReactionType;
use twilight_model::channel::ChannelType;
use twilight_model::guild::auto_moderation::AutoModerationEventType;
use twilight_model::guild::scheduled_event::PrivacyLevel;
use twilight_model::guild::{Permissions, RolePosition};
use twilight_model::http::permission_overwrite::{PermissionOverwrite, PermissionOverwriteType};
use twilight_model::id::Id;
use twilight_model::id::marker::{
    AutoModerationRuleMarker, ChannelMarker, GenericMarker, GuildMarker, MessageMarker, RoleMarker,
    ScheduledEventMarker, UserMarker, WebhookMarker,
};
use twilight_model::util::Timestamp;

use crate::BotContext;

use super::http_request::{replace_created_placeholders, truncate_str_chars};
use super::payloads::{MessageFiles, build_poll, build_rich};
use super::reply::Reply;
use super::{RunCreatedState, describe};

/// The message as it is sent: `{created.*}` and HTTP placeholders filled in,
/// then the watermark of the bot's plan, last because placeholders
/// decide whether the footer has a text of its own.
pub(super) fn finish_message<'a>(
    bot: &BotContext,
    message: &'a MessagePayload,
    created: &RunCreatedState,
) -> Cow<'a, MessagePayload> {
    let mut message = apply_created_placeholders(message, created);
    if bot.watermarks() {
        if message.layout {
            apply_layout_watermark(message.to_mut());
        } else if !message.embeds.is_empty() {
            bot.watermark(&mut message.to_mut().embeds);
        }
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
    for component in &mut updated.components {
        component.for_each_text(&mut |text| *text = replace_created_placeholders(text, created));
    }
    for attachment in &mut updated.attachments {
        match &mut attachment.content {
            AttachmentContent::Text(text) => *text = replace_created_placeholders(text, created),
            AttachmentContent::Canvas(call) => {
                for text in call.args.values_mut() {
                    *text = replace_created_placeholders(text, created);
                }
            }
        }
    }
    Cow::Owned(updated)
}

pub(super) async fn perform_edit_message(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    message_id: Id<MessageMarker>,
    message: &MessagePayload,
    files: &MessageFiles,
) -> Result<(), Bilingual> {
    let rich = build_rich(message, files)?;
    let mut req = http
        .update_message(channel_id, message_id)
        .content(rich.content);
    if rich.layout {
        req = req.flags(rich.flags());
    }
    // A layout refuses the embeds the message had until now.
    if rich.layout || !rich.embeds.is_empty() {
        req = req.embeds(Some(&rich.embeds));
    }
    if !rich.components.is_empty() {
        req = req.components(Some(&rich.components));
    }
    if !files.attachments.is_empty() {
        // They replace those of the images shown until now.
        req = req.attachments(&files.attachments).keep_attachment_ids(&[]);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, ("edit the message", "modifier le message")))
}

pub(super) async fn perform_clear_reactions(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    message_id: Id<MessageMarker>,
    emoji: Option<&EmojiRef>,
) -> Result<(), Bilingual> {
    match emoji {
        Some(emoji) => {
            let reaction = request_reaction_type(emoji)?;
            http.delete_all_reaction(channel_id, message_id, &reaction)
                .await
                .map(drop)
                .map_err(|error| describe(&error, ("clear reactions", "effacer les réactions")))
        }
        None => http
            .delete_all_reactions(channel_id, message_id)
            .await
            .map(drop)
            .map_err(|error| describe(&error, ("clear reactions", "effacer les réactions"))),
    }
}

pub(super) async fn perform_remove_user_reaction(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    message_id: Id<MessageMarker>,
    user_id: Id<UserMarker>,
    emoji: &EmojiRef,
) -> Result<(), Bilingual> {
    let reaction = request_reaction_type(emoji)?;
    http.delete_reaction(channel_id, message_id, &reaction, user_id)
        .await
        .map(drop)
        .map_err(|error| {
            describe(
                &error,
                (
                    "remove the user's reaction",
                    "retirer la réaction de l'utilisateur",
                ),
            )
        })
}

pub(super) async fn perform_create_invite(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    max_age_seconds: u32,
    max_uses: u16,
    temporary: bool,
    reason: Option<&str>,
) -> Result<String, Bilingual> {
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
        .map_err(|error| describe(&error, ("create the invite", "créer l'invitation")))?
        .model()
        .await
        .map_err(|error| {
            Bilingual::new(
                format!("could not read created invite: {error}"),
                format!("impossible de lire l'invitation créée : {error}"),
            )
        })?;
    Ok(invite.code)
}

#[expect(clippy::too_many_arguments, reason = "scheduled event creation fields")]
pub(super) async fn perform_create_scheduled_event(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    name: &str,
    description: Option<&str>,
    starts_in_minutes: u32,
    starts_at: Option<i64>,
    duration_minutes: u32,
    location: &str,
    reason: Option<&str>,
) -> Result<Id<ScheduledEventMarker>, Bilingual> {
    let now = OffsetDateTime::now_utc().unix_timestamp();
    let start_epoch = starts_at.unwrap_or(now + i64::from(starts_in_minutes) * 60);
    let end_epoch = start_epoch + i64::from(duration_minutes) * 60;
    let start_ts = Timestamp::from_secs(start_epoch).map_err(|_| {
        Bilingual::new(
            "invalid event start time",
            "date de début de l'événement non valide",
        )
    })?;
    let end_ts = Timestamp::from_secs(end_epoch).map_err(|_| {
        Bilingual::new(
            "invalid event end time",
            "date de fin de l'événement non valide",
        )
    })?;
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
        .map_err(|error| {
            describe(
                &error,
                ("create the scheduled event", "programmer l'événement"),
            )
        })?
        .model()
        .await
        .map_err(|error| {
            Bilingual::new(
                format!("could not read created scheduled event: {error}"),
                format!("impossible de lire l'événement créé : {error}"),
            )
        })?;
    Ok(event.id)
}

pub(super) async fn perform_update_scheduled_event(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    event_id: Id<ScheduledEventMarker>,
    name: &str,
    description: Option<&str>,
    reason: Option<&str>,
) -> Result<(), Bilingual> {
    let mut req = http
        .update_guild_scheduled_event(guild_id, event_id)
        .name(name);
    if let Some(description) = description {
        req = req.description(Some(description));
    }
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    req.await.map(drop).map_err(|error| {
        describe(
            &error,
            (
                "update the scheduled event",
                "modifier l'événement programmé",
            ),
        )
    })
}

pub(super) async fn perform_create_webhook(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    name: &str,
    reason: Option<&str>,
) -> Result<(Id<WebhookMarker>, Option<String>), Bilingual> {
    let mut req = http.create_webhook(channel_id, name);
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    let webhook = req
        .await
        .map_err(|error| describe(&error, ("create the webhook", "créer le webhook")))?
        .model()
        .await
        .map_err(|error| {
            Bilingual::new(
                format!("could not read created webhook: {error}"),
                format!("impossible de lire le webhook créé : {error}"),
            )
        })?;
    Ok((webhook.id, webhook.token))
}

pub(super) async fn resolve_webhook_credentials(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    target: WebhookTarget,
    last_created: Option<&(Id<WebhookMarker>, Option<String>)>,
) -> Result<(Id<WebhookMarker>, Option<String>), Bilingual> {
    match target {
        WebhookTarget::LastCreated => last_created.cloned().ok_or_else(|| {
            Bilingual::new(
                "no webhook was created earlier in this run",
                "aucun webhook n'a été créé plus tôt dans cette exécution",
            )
        }),
        WebhookTarget::Id(raw_id) => {
            let webhook_id = Id::new_checked(raw_id)
                .ok_or_else(|| Bilingual::new("invalid webhook ID", "ID de webhook non valide"))?;
            let webhook = http
                .webhook(webhook_id)
                .await
                .map_err(|error| describe(&error, ("look up the webhook", "trouver le webhook")))?
                .model()
                .await
                .map_err(|error| {
                    Bilingual::new(
                        format!("could not read webhook: {error}"),
                        format!("impossible de lire le webhook : {error}"),
                    )
                })?;
            if webhook.guild_id != Some(guild_id) {
                return Err(Bilingual::new(
                    "that webhook does not belong to this server",
                    "ce webhook n'appartient pas à ce serveur",
                ));
            }
            Ok((webhook.id, webhook.token))
        }
    }
}

pub(super) struct WebhookExecution<'a> {
    pub(super) target: WebhookTarget,
    pub(super) thread_id: Option<Id<ChannelMarker>>,
    pub(super) last_created: Option<&'a (Id<WebhookMarker>, Option<String>)>,
    pub(super) username: Option<&'a str>,
    pub(super) avatar_url: Option<&'a str>,
    pub(super) message: &'a MessagePayload,
    pub(super) files: &'a MessageFiles,
}

pub(super) async fn perform_execute_webhook(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    exec: WebhookExecution<'_>,
) -> Result<(), Bilingual> {
    let (webhook_id, token) =
        resolve_webhook_credentials(http, guild_id, exec.target, exec.last_created).await?;
    let token = token.ok_or_else(|| {
        Bilingual::new(
            "this webhook has no execution token",
            "ce webhook n'a pas de token d'exécution",
        )
    })?;
    let rich = build_rich(exec.message, exec.files)?;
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
    if let Some(content) = rich.content {
        req = req.content(content);
    }
    if !rich.embeds.is_empty() {
        req = req.embeds(&rich.embeds);
    }
    if !exec.files.attachments.is_empty() {
        req = req.attachments(&exec.files.attachments);
    }
    req.await.map(drop).map_err(|error| {
        describe(
            &error,
            ("send the webhook message", "envoyer le message par webhook"),
        )
    })
}

pub(super) async fn perform_delete_webhook(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    target: WebhookTarget,
    last_created: Option<&(Id<WebhookMarker>, Option<String>)>,
    reason: Option<&str>,
) -> Result<(), Bilingual> {
    let (webhook_id, _) = resolve_webhook_credentials(http, guild_id, target, last_created).await?;
    let mut req = http.delete_webhook(webhook_id);
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, ("delete the webhook", "supprimer le webhook")))
}

pub(super) async fn perform_update_webhook(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    target: WebhookTarget,
    last_created: Option<&(Id<WebhookMarker>, Option<String>)>,
    name: &str,
    channel_id: Option<Id<ChannelMarker>>,
    reason: Option<&str>,
) -> Result<(), Bilingual> {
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
        .map_err(|error| describe(&error, ("update the webhook", "modifier le webhook")))
}

pub(super) async fn perform_update_channel(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    name: Option<&str>,
    topic: Option<&str>,
    slowmode_seconds: Option<u16>,
    reason: Option<&str>,
) -> Result<(), Bilingual> {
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
        .map_err(|error| describe(&error, ("update the channel", "modifier le salon")))
}

pub(super) async fn perform_moderate_voice(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    member_id: u64,
    action: VoiceModAction,
    channel_id: Option<Id<ChannelMarker>>,
    reason: Option<&str>,
) -> Result<(), Bilingual> {
    let member_id = Id::new_checked(member_id)
        .ok_or_else(|| Bilingual::new("invalid member ID", "ID de membre non valide"))?;
    let mut req = http.update_guild_member(guild_id, member_id);
    req = match action {
        VoiceModAction::Mute => req.mute(true),
        VoiceModAction::Unmute => req.mute(false),
        VoiceModAction::Deafen => req.deaf(true),
        VoiceModAction::Undeafen => req.deaf(false),
        VoiceModAction::Disconnect => req.channel_id(None),
        VoiceModAction::Move => {
            let dest = channel_id.ok_or_else(|| {
                Bilingual::new(
                    "missing destination voice channel ID",
                    "il manque l'ID du salon vocal de destination",
                )
            })?;
            req.channel_id(Some(dest))
        }
    };
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, ("update voice state", "modifier l'état vocal")))
}

pub(super) async fn perform_set_member_role(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    action: RoleChangeAction,
    member_id: u64,
    role_id: Id<RoleMarker>,
    reason: Option<&str>,
) -> Result<(), Bilingual> {
    let member_id = Id::new_checked(member_id)
        .ok_or_else(|| Bilingual::new("invalid member ID", "ID de membre non valide"))?;
    match action {
        RoleChangeAction::Add => {
            let mut req = http.add_guild_member_role(guild_id, member_id, role_id);
            if let Some(reason) = reason {
                req = req.reason(reason);
            }
            req.await
                .map(drop)
                .map_err(|error| describe(&error, ("add the role", "donner le rôle")))
        }
        RoleChangeAction::Remove => {
            let mut req = http.remove_guild_member_role(guild_id, member_id, role_id);
            if let Some(reason) = reason {
                req = req.reason(reason);
            }
            req.await
                .map(drop)
                .map_err(|error| describe(&error, ("remove the role", "retirer le rôle")))
        }
    }
}

pub(super) async fn perform_create_role(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    name: &str,
    color: Option<u32>,
    hoist: bool,
    mentionable: bool,
    reason: Option<&str>,
) -> Result<Id<RoleMarker>, Bilingual> {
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
        .map_err(|error| describe(&error, ("create the role", "créer le rôle")))?
        .model()
        .await
        .map_err(|error| {
            Bilingual::new(
                format!("could not read created role: {error}"),
                format!("impossible de lire le rôle créé : {error}"),
            )
        })?;
    Ok(role.id)
}

/// The settings an "update role" block gives a role.
pub(super) struct RoleUpdate<'a> {
    pub(super) name: &'a str,
    pub(super) color: Option<u32>,
    pub(super) hoist: bool,
    pub(super) mentionable: bool,
}

pub(super) async fn perform_update_role(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    role_id: Id<RoleMarker>,
    update: RoleUpdate<'_>,
    reason: Option<&str>,
) -> Result<(), Bilingual> {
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
        .map_err(|error| describe(&error, ("update the role", "modifier le rôle")))
}

pub(super) async fn perform_set_role_position(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    role_id: Id<RoleMarker>,
    position: u64,
    reason: Option<&str>,
) -> Result<(), Bilingual> {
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
        .map_err(|error| describe(&error, ("move the role", "déplacer le rôle")))
}

pub(super) async fn perform_create_automod_rule(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    name: &str,
    keywords: &[String],
    custom_message: Option<&str>,
    alert_channel_id: Option<Id<ChannelMarker>>,
    reason: Option<&str>,
) -> Result<(), Bilingual> {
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
        .map_err(|error| {
            describe(
                &error,
                ("create the AutoMod rule", "créer la règle AutoMod"),
            )
        })
}

pub(super) async fn perform_update_automod_rule(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    rule_id: Id<AutoModerationRuleMarker>,
    name: &str,
    enabled: bool,
    reason: Option<&str>,
) -> Result<(), Bilingual> {
    let mut req = http
        .update_auto_moderation_rule(guild_id, rule_id)
        .name(name)
        .enabled(enabled);
    if let Some(reason) = reason {
        req = req.reason(reason);
    }
    req.await.map(drop).map_err(|error| {
        describe(
            &error,
            ("update the AutoMod rule", "modifier la règle AutoMod"),
        )
    })
}

pub(super) async fn perform_create_channel(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    name: &str,
    kind: GuildChannelKind,
    category_id: Option<Id<ChannelMarker>>,
    topic: Option<&str>,
    slowmode_seconds: Option<u16>,
) -> Result<Id<ChannelMarker>, Bilingual> {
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
        .map_err(|error| describe(&error, ("create the channel", "créer le salon")))?
        .model()
        .await
        .map_err(|error| {
            Bilingual::new(
                format!("could not read created channel: {error}"),
                format!("impossible de lire le salon créé : {error}"),
            )
        })?;
    Ok(channel.id)
}

pub(super) async fn perform_set_channel_permission(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    target_kind: PermissionTargetKind,
    target_id: u64,
    preset: ChannelPermissionPreset,
) -> Result<(), Bilingual> {
    if preset == ChannelPermissionPreset::Reset {
        return match target_kind {
            PermissionTargetKind::Role => {
                let role_id = Id::<RoleMarker>::new_checked(target_id)
                    .ok_or_else(|| Bilingual::new("invalid role ID", "ID de rôle non valide"))?;
                http.delete_channel_permission(channel_id)
                    .role(role_id)
                    .await
                    .map(drop)
                    .map_err(|error| {
                        describe(
                            &error,
                            (
                                "reset channel permissions",
                                "réinitialiser les permissions du salon",
                            ),
                        )
                    })
            }
            PermissionTargetKind::Member => {
                let user_id = Id::<UserMarker>::new_checked(target_id).ok_or_else(|| {
                    Bilingual::new("invalid member ID", "ID de membre non valide")
                })?;
                http.delete_channel_permission(channel_id)
                    .member(user_id)
                    .await
                    .map(drop)
                    .map_err(|error| {
                        describe(
                            &error,
                            (
                                "reset channel permissions",
                                "réinitialiser les permissions du salon",
                            ),
                        )
                    })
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
    let overwrite_id = Id::<GenericMarker>::new_checked(target_id).ok_or_else(|| {
        Bilingual::new(
            "invalid permission target ID",
            "ID de la cible des permissions non valide",
        )
    })?;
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
        .map_err(|error| {
            describe(
                &error,
                (
                    "update channel permissions",
                    "modifier les permissions du salon",
                ),
            )
        })
}

pub(super) async fn perform_update_thread(
    http: &twilight_http::Client,
    thread_id: Id<ChannelMarker>,
    name: Option<&str>,
    archived: Option<bool>,
    locked: Option<bool>,
) -> Result<(), Bilingual> {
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
        .map_err(|error| describe(&error, ("update the thread", "modifier le fil")))
}

pub(super) async fn send_channel_message(
    http: &twilight_http::Client,
    channel_id: Id<ChannelMarker>,
    message: &MessagePayload,
    files: &MessageFiles,
    reply_to_message_id: Option<u64>,
) -> Result<(), Bilingual> {
    let rich = build_rich(message, files)?;
    let poll = message.poll.as_ref().map(build_poll);
    let mut req = http.create_message(channel_id).flags(rich.flags());
    if let Some(content) = rich.content {
        req = req.content(content);
    }
    if !rich.embeds.is_empty() {
        req = req.embeds(&rich.embeds);
    }
    if !rich.components.is_empty() {
        req = req.components(&rich.components);
    }
    if let Some(poll) = poll.as_ref() {
        req = req.poll(poll);
    }
    if !files.attachments.is_empty() {
        req = req.attachments(&files.attachments);
    }
    if let Some(target_msg_id) = reply_to_message_id {
        let target_msg_id = Id::new_checked(target_msg_id).ok_or_else(|| {
            Bilingual::new(
                "invalid reply target message ID",
                "ID du message auquel répondre non valide",
            )
        })?;
        req = req.reply(target_msg_id).fail_if_not_exists(false);
    }
    req.await
        .map(drop)
        .map_err(|error| describe(&error, ("send the message", "envoyer le message")))
}

pub(super) async fn send_temporary_channel_message(
    http: &std::sync::Arc<twilight_http::Client>,
    channel_id: Id<ChannelMarker>,
    message: &MessagePayload,
    files: &MessageFiles,
    delete_after_seconds: u32,
) -> Result<(), Bilingual> {
    let rich = build_rich(message, files)?;
    let mut req = http.create_message(channel_id).flags(rich.flags());
    if let Some(content) = rich.content {
        req = req.content(content);
    }
    if !rich.embeds.is_empty() {
        req = req.embeds(&rich.embeds);
    }
    if !rich.components.is_empty() {
        req = req.components(&rich.components);
    }
    if !files.attachments.is_empty() {
        req = req.attachments(&files.attachments);
    }
    let created = req
        .await
        .map_err(|error| {
            describe(
                &error,
                (
                    "send the temporary message",
                    "envoyer le message temporaire",
                ),
            )
        })?
        .model()
        .await
        .map_err(|error| {
            Bilingual::new(
                format!("could not decode the temporary message: {error}"),
                format!("impossible de lire le message temporaire : {error}"),
            )
        })?;
    let client = std::sync::Arc::clone(http);
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_secs(u64::from(delete_after_seconds))).await;
        if let Err(error) = client.delete_message(channel_id, created.id).await {
            tracing::debug!(%error, "failed to delete temporary message");
        }
    });
    Ok(())
}

pub(super) async fn transfer_message(
    http: &twilight_http::Client,
    guild_id: Option<Id<GuildMarker>>,
    kind: MessageTransferKind,
    source_channel_id: Id<ChannelMarker>,
    message_id: Id<MessageMarker>,
    destination_channel_id: Id<ChannelMarker>,
) -> Result<(), Bilingual> {
    let source = http
        .message(source_channel_id, message_id)
        .await
        .map_err(|error| {
            describe(
                &error,
                ("read the source message", "lire le message d'origine"),
            )
        })?
        .model()
        .await
        .map_err(|error| {
            Bilingual::new(
                format!("could not decode the source message: {error}"),
                format!("impossible de lire le message d'origine : {error}"),
            )
        })?;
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
            "> **{}**\n{}\n{}",
            source.author.name,
            quote_text(&source_content),
            source_link
        ),
        MessageTransferKind::Copy => {
            join_message_parts(&[source_content.as_str(), &attachment_urls])
        }
        MessageTransferKind::Forward => format!(
            "↪️ **{}**\n{}\n{}{}",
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
        &MessageFiles::default(),
        None,
    )
    .await
}

pub(super) fn quote_text(content: &str) -> String {
    if content.is_empty() {
        "> …".to_owned()
    } else {
        content
            .lines()
            .map(|line| format!("> {line}"))
            .collect::<Vec<_>>()
            .join("\n")
    }
}

pub(super) fn join_message_parts(parts: &[&str]) -> String {
    parts
        .iter()
        .copied()
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

pub(super) async fn perform_timeout(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    member_id: u64,
    seconds: u32,
    reason: Option<&str>,
) -> Result<(), Bilingual> {
    let member_id = Id::new_checked(member_id)
        .ok_or_else(|| Bilingual::new("invalid member ID", "ID de membre non valide"))?;
    let until = OffsetDateTime::now_utc()
        .checked_add(time::Duration::seconds(i64::from(seconds)))
        .ok_or_else(|| {
            Bilingual::new(
                "invalid timeout duration",
                "durée d'exclusion temporaire non valide",
            )
        })?;
    let until = Timestamp::from_secs(until.unix_timestamp()).map_err(|error| {
        Bilingual::new(
            format!("invalid timeout expiry: {error}"),
            format!("fin d'exclusion temporaire non valide : {error}"),
        )
    })?;
    let mut request = http
        .update_guild_member(guild_id, member_id)
        .communication_disabled_until(Some(until));
    if let Some(reason) = reason {
        request = request.reason(reason);
    }
    request.await.map(drop).map_err(|error| {
        describe(
            &error,
            ("timeout the member", "exclure temporairement le membre"),
        )
    })
}

pub(super) async fn perform_dm(
    http: &twilight_http::Client,
    member_id: u64,
    content: &str,
) -> Result<(), Bilingual> {
    let member_id = Id::new_checked(member_id)
        .ok_or_else(|| Bilingual::new("invalid member ID", "ID de membre non valide"))?;
    let channel = http
        .create_private_channel(member_id)
        .await
        .map_err(|error| {
            describe(
                &error,
                ("open a private channel", "ouvrir les messages privés"),
            )
        })?
        .model()
        .await
        .map_err(|error| {
            Bilingual::new(
                format!("could not open a private channel: {error}"),
                format!("impossible d'ouvrir les messages privés : {error}"),
            )
        })?;
    http.create_message(channel.id)
        .content(content)
        .await
        .map(drop)
        .map_err(|error| {
            describe(
                &error,
                ("send the direct message", "envoyer le message privé"),
            )
        })
}

pub(super) fn request_reaction_type(
    emoji: &EmojiRef,
) -> Result<RequestReactionType<'_>, Bilingual> {
    Ok(match emoji {
        EmojiRef::Unicode(name) => RequestReactionType::Unicode { name },
        EmojiRef::Custom { name, id, .. } => RequestReactionType::Custom {
            id: Id::new_checked(*id)
                .ok_or_else(|| Bilingual::new("invalid emoji ID", "ID d'emoji non valide"))?,
            name: Some(name),
        },
    })
}

pub(super) async fn perform_react(
    http: &twilight_http::Client,
    reply: &Reply<'_>,
    emoji: &EmojiRef,
) -> Result<(), Bilingual> {
    let Reply::Message {
        channel_id,
        message_id,
    } = *reply
    else {
        return Err(Bilingual::new(
            "reactions need a message",
            "une réaction demande un message",
        ));
    };
    let emoji = request_reaction_type(emoji)?;
    http.create_reaction(channel_id, message_id, &emoji)
        .await
        .map(drop)
        .map_err(|error| describe(&error, ("react", "réagir")))
}
