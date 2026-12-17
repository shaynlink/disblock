//! Where a run's messages go: an interaction's first response and follow-ups,
//! or a plain channel message.

use disblock_program::{Effect, MessagePayload, RenderedModalInput};
use twilight_model::channel::message::MessageFlags;
use twilight_model::http::interaction::InteractionResponse;
use twilight_model::id::Id;
use twilight_model::id::marker::{ChannelMarker, InteractionMarker, MessageMarker};
use twilight_util::builder::interaction_response::{
    ChannelMessageBuilder, ModalBuilder, UpdateMessageBuilder,
};

use crate::runtime::BotContext;
use crate::runtime::interaction_ack::{DeferKind, FirstResponse, InteractionAck};

use super::describe;
use super::payloads::{
    MessageFiles, allowed_mentions, build_modal_components, build_poll, build_rich,
};

/// Where `Reply` effects go.
pub(super) enum Reply<'a> {
    Interaction(InteractionReply<'a>),
    Message {
        channel_id: Id<ChannelMarker>,
        message_id: Id<MessageMarker>,
    },
    Unavailable,
}

pub(super) struct InteractionReply<'a> {
    pub(super) id: Id<InteractionMarker>,
    pub(super) token: &'a str,
    pub(super) is_component: bool,
    pub(super) source_message: Option<(Id<ChannelMarker>, Id<MessageMarker>)>,
    /// Whether `@original` points to the clicked message rather than a reply.
    pub(super) original_is_source: bool,
    pub(super) state: ReplyState,
    /// Webhook interactions send their first response back through the HTTP
    /// route; gateway interactions use the REST API.
    pub(super) ack: Option<InteractionAck>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum ReplyState {
    /// Nothing sent yet: Discord expects an answer within 3 seconds.
    Pending,
    /// "Thinking…" was sent; the first reply edits it.
    DeferredMessage,
    /// Silent component ACK was sent; the first update edits the clicked message.
    DeferredUpdate,
    /// An initial response was sent; later replies are follow-ups.
    Sent,
}

pub(super) fn first_leaf_effect(effects: &[Effect]) -> Option<&Effect> {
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

pub(super) fn contains_modal(effects: &[Effect]) -> bool {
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

pub(super) fn find_defer(effects: &[Effect]) -> Option<bool> {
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

pub(super) fn find_response(effects: &[Effect]) -> Option<&Effect> {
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
pub(super) struct FirstResponsePlan {
    pub(super) immediate: bool,
    pub(super) fallback: DeferKind,
}

/// An immediate reply, update or modal is sent as is. Anything else first
/// (a wait, an HTTP call, other REST calls) is deferred, in the form the first
/// reply or update needs. So is a message with files: an HTTP interaction is
/// answered in JSON, which holds none, and images take time to load and draw.
pub(super) fn first_response_plan(effects: &[Effect], is_component: bool) -> FirstResponsePlan {
    let immediate = match first_leaf_effect(effects) {
        Some(Effect::Reply { message, .. } | Effect::UpdateMessage { message }) => {
            !message.has_files()
        }
        Some(Effect::ShowModal { .. }) => true,
        _ => false,
    } || contains_modal(effects);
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
    pub(super) fn settle(&mut self) -> Option<FirstResponse> {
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

    pub(super) fn apply_defer(&mut self, kind: DeferKind) {
        (self.state, self.original_is_source) = match kind {
            DeferKind::Message { .. } => (ReplyState::DeferredMessage, false),
            DeferKind::Update => (ReplyState::DeferredUpdate, true),
        };
    }

    /// Send the first response: in the HTTP body for a webhook interaction,
    /// through the REST API for a gateway one.
    pub(super) async fn create_initial(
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
    pub(super) async fn prepare(&mut self, bot: &BotContext, effects: &[Effect]) {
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

    pub(super) async fn show_modal(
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

    pub(super) async fn send(
        &mut self,
        bot: &BotContext,
        payload: &MessagePayload,
        ephemeral: bool,
    ) -> Result<(), String> {
        let files = MessageFiles::of(bot, payload).await?;
        let (embeds, components) = build_rich(payload, &files)?;
        let poll = payload.poll.as_ref().map(build_poll);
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
                        if !files.attachments.is_empty() {
                            builder = builder.attachments(files.attachments);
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
                        if !files.attachments.is_empty() {
                            req = req.attachments(&files.attachments);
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
                        if !files.attachments.is_empty() {
                            req = req.attachments(&files.attachments);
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
                if !files.attachments.is_empty() {
                    req = req.attachments(&files.attachments);
                }
                req.await
                    .map(drop)
                    .map_err(|error| describe(&error, "reply"))
            }
            Self::Unavailable => Err("there is no message to reply to".to_owned()),
        }
    }

    pub(super) async fn update(
        &mut self,
        bot: &BotContext,
        payload: &MessagePayload,
    ) -> Result<(), String> {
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
        let files = MessageFiles::of(bot, payload).await?;
        let (embeds, components) = build_rich(payload, &files)?;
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
                if !files.attachments.is_empty() {
                    builder = builder.attachments(files.attachments);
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
                if !files.attachments.is_empty() {
                    // They replace those of the images shown until now.
                    req = req.attachments(&files.attachments).keep_attachment_ids(&[]);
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
                if !files.attachments.is_empty() {
                    // They replace those of the images shown until now.
                    req = req.attachments(&files.attachments).keep_attachment_ids(&[]);
                }
                req.await.map(drop)
            }
        };
        result.map_err(|error| describe(&error, "update the message"))
    }

    pub(super) async fn followup(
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
        let files = MessageFiles::of(bot, payload).await?;
        let (embeds, components) = build_rich(payload, &files)?;
        let poll = payload.poll.as_ref().map(build_poll);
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
        if !files.attachments.is_empty() {
            req = req.attachments(&files.attachments);
        }
        req.await
            .map(drop)
            .map_err(|error| describe(&error, "send the interaction follow-up"))?;
        interaction.state = ReplyState::Sent;
        Ok(())
    }

    pub(super) async fn edit_original(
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
        let files = MessageFiles::of(bot, payload).await?;
        let (embeds, components) = build_rich(payload, &files)?;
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
        if !files.attachments.is_empty() {
            request = request
                .attachments(&files.attachments)
                .keep_attachment_ids(&[]);
        }
        request
            .await
            .map(drop)
            .map_err(|error| describe(&error, "edit the original interaction response"))?;
        interaction.state = ReplyState::Sent;
        Ok(())
    }

    pub(super) async fn delete_original(&mut self, bot: &BotContext) -> Result<(), String> {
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
    pub(super) async fn finish(&mut self, bot: &BotContext, notice: Option<&str>) {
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

pub(super) fn flags(ephemeral: bool) -> MessageFlags {
    if ephemeral {
        MessageFlags::EPHEMERAL
    } else {
        MessageFlags::empty()
    }
}
