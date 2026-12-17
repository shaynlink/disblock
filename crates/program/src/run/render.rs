//! Rendering of message templates, targets, embeds, polls, attachments, modal
//! inputs and components for the effects a run emits.

use std::collections::BTreeMap;
use std::sync::Arc;

use crate::canvas::CanvasCall;
use crate::compile::{
    CompiledAccessory, CompiledAttachment, CompiledAttachmentContent, CompiledButton,
    CompiledComponentRow, CompiledEmbed, CompiledEmoji, CompiledImage, CompiledMessage,
    CompiledModalInput, CompiledPoll, MAX_ATTACHMENT_CONTENT_LEN, MAX_BUTTON_LABEL_LEN,
    MAX_EMBED_AUTHOR_NAME_LEN, MAX_EMBED_DESCRIPTION_LEN, MAX_EMBED_FIELD_NAME_LEN,
    MAX_EMBED_FIELD_VALUE_LEN, MAX_EMBED_FOOTER_TEXT_LEN, MAX_EMBED_TITLE_LEN, MAX_EMBED_TOTAL_LEN,
    MAX_EMOJI_TEMPLATE_LEN, MAX_IMAGE_DESCRIPTION_LEN, MAX_LAYOUT_TEXT_LEN, MAX_MODAL_LABEL_LEN,
    MAX_MODAL_PLACEHOLDER_LEN, MAX_MODAL_VALUE_LEN, MAX_POLL_ANSWER_LEN, MAX_POLL_QUESTION_LEN,
    MAX_SELECT_OPTION_DESCRIPTION_LEN, MAX_SELECT_OPTION_LABEL_LEN, MAX_SELECT_PLACEHOLDER_LEN,
    MAX_URL_LEN, parse_emoji,
};
use crate::model::Scope;
use crate::template::{MAX_MESSAGE_LEN, current_unix_seconds, render_max};

use super::dates::validate_timestamp;
use super::text::parse_snowflake_or_mention;
use super::{
    AttachmentContent, ChannelTarget, EmojiRef, EmojiTarget, InviteTarget, MessagePayload, Random,
    RenderedAccessory, RenderedAttachment, RenderedButton, RenderedComponentRow, RenderedEmbed,
    RenderedEmbedAuthor, RenderedEmbedField, RenderedEmbedFooter, RenderedImage,
    RenderedModalInput, RenderedPoll, RenderedPollAnswer, RenderedSelectOption, RoleTarget,
    RunError, Runner, ScheduledEventTarget, StickerTarget, TaskTarget, WebhookTarget,
};

impl<R: Random> Runner<'_, R> {
    pub(super) fn render(&self, template: &str) -> String {
        self.render_max(template, MAX_MESSAGE_LEN)
    }

    pub(super) fn render_max(&self, template: &str, max_chars: usize) -> String {
        render_max(template, max_chars, |key| {
            let variable = |scope| {
                key.split_once(':')
                    .map(|(_, name)| self.get(scope, name).to_string())
            };
            match key.split_once(':').map(|(prefix, _)| prefix) {
                Some("var") => variable(Scope::Local),
                Some("bot") => variable(Scope::Bot),
                Some("guild") => variable(Scope::Guild),
                Some("channel") => variable(Scope::Channel),
                Some("member") => variable(Scope::Member),
                Some("user") => variable(Scope::User),
                Some("message") => variable(Scope::Message),
                Some("server") => variable(Scope::Server),
                _ => match key {
                    "cooldown.remaining" => Some(self.cooldown_remaining.to_string()),
                    "cooldown.until" => Some(format!("<t:{}:R>", self.cooldown_until)),
                    "cooldown.until.unix" => Some(self.cooldown_until.to_string()),
                    _ => self.context.builtin(key),
                },
            }
        })
    }

    pub(super) fn render_optional(
        &self,
        template: Option<&str>,
        max_chars: usize,
    ) -> Option<String> {
        let rendered = self.render_max(template?, max_chars);
        (!rendered.trim().is_empty()).then_some(rendered)
    }

    pub(super) fn render_required(
        &self,
        template: &str,
        max_chars: usize,
        field: &'static str,
    ) -> Result<String, RunError> {
        let rendered = self.render_max(template, max_chars);
        if rendered.trim().is_empty() {
            Err(RunError::EmptyField(field))
        } else {
            Ok(rendered)
        }
    }

    pub(super) fn emoji(&self, compiled: &CompiledEmoji) -> Result<EmojiRef, RunError> {
        match compiled {
            CompiledEmoji::Fixed(emoji) => Ok(emoji.clone()),
            CompiledEmoji::Template(template) => {
                let rendered = self.render_required(template, MAX_EMOJI_TEMPLATE_LEN, "emoji")?;
                parse_emoji(&rendered).map_err(|_| RunError::InvalidEmoji(rendered))
            }
        }
    }

    /// An emoji a button, option or answer can go without: variables that
    /// come out empty leave it out.
    fn optional_emoji(
        &self,
        compiled: Option<&CompiledEmoji>,
    ) -> Result<Option<EmojiRef>, RunError> {
        match compiled.map(|emoji| self.emoji(emoji)).transpose() {
            Err(RunError::EmptyField(_)) => Ok(None),
            result => result,
        }
    }

    pub(super) fn member_id(&self, template: &str) -> Result<u64, RunError> {
        let rendered = self.render_max(template, 100);
        parse_snowflake_or_mention(&rendered).ok_or(RunError::InvalidMemberId)
    }

    pub(super) fn snowflake_id(&self, template: &str) -> Result<u64, RunError> {
        let rendered = self.render_max(template, 100);
        parse_snowflake_or_mention(&rendered).ok_or(RunError::InvalidTargetId)
    }

    pub(super) fn channel_target(&self, template: &str) -> Result<ChannelTarget, RunError> {
        if template.trim() == "{created.channel.id}" {
            return Ok(ChannelTarget::LastCreated);
        }
        self.snowflake_id(template).map(ChannelTarget::Id)
    }

    pub(super) fn role_target(&self, template: &str) -> Result<RoleTarget, RunError> {
        if template.trim() == "{created.role.id}" {
            return Ok(RoleTarget::LastCreated);
        }
        self.snowflake_id(template).map(RoleTarget::Id)
    }

    pub(super) fn invite_target(&self, template: &str) -> Result<InviteTarget, RunError> {
        if template.trim() == "{created.invite.code}" {
            return Ok(InviteTarget::LastCreated);
        }
        let code = self.render_required(template, 32, "invite code")?;
        if code.trim().chars().any(char::is_whitespace) {
            return Err(RunError::InvalidTargetId);
        }
        Ok(InviteTarget::Code(code.trim().to_owned()))
    }

    pub(super) fn scheduled_event_target(
        &self,
        template: &str,
    ) -> Result<ScheduledEventTarget, RunError> {
        if template.trim() == "{created.event.id}" {
            return Ok(ScheduledEventTarget::LastCreated);
        }
        self.snowflake_id(template).map(ScheduledEventTarget::Id)
    }

    pub(super) fn scheduled_event_start(&self, template: &str) -> Result<i64, RunError> {
        let start = self
            .render(template)
            .trim()
            .parse::<i64>()
            .map_err(|_| RunError::InvalidScheduledEventStart)?;
        validate_timestamp(start).map_err(|_| RunError::InvalidScheduledEventStart)?;
        let now = self.context.now_unix.unwrap_or_else(current_unix_seconds);
        if !(now.saturating_add(60)..=now.saturating_add(30 * 24 * 60 * 60)).contains(&start) {
            return Err(RunError::InvalidScheduledEventStart);
        }
        Ok(start)
    }

    pub(super) fn webhook_target(&self, template: &str) -> Result<WebhookTarget, RunError> {
        if template.trim() == "{created.webhook.id}" {
            return Ok(WebhookTarget::LastCreated);
        }
        self.snowflake_id(template).map(WebhookTarget::Id)
    }

    pub(super) fn emoji_target(&self, template: &str) -> Result<EmojiTarget, RunError> {
        if template.trim() == "{created.emoji.id}" {
            return Ok(EmojiTarget::LastCreated);
        }
        self.snowflake_id(template).map(EmojiTarget::Id)
    }

    pub(super) fn sticker_target(&self, template: &str) -> Result<StickerTarget, RunError> {
        if template.trim() == "{created.sticker.id}" {
            return Ok(StickerTarget::LastCreated);
        }
        self.snowflake_id(template).map(StickerTarget::Id)
    }

    pub(super) fn task_target(&self, value: &str) -> Result<TaskTarget, RunError> {
        if value.trim() == "{created.task.id}" {
            return Ok(TaskTarget::LastCreated);
        }
        let value = value.trim();
        if value.is_empty() || value.chars().count() > 64 {
            return Err(RunError::InvalidTargetId);
        }
        Ok(TaskTarget::Id(value.to_owned()))
    }

    pub(super) fn embeds(
        &self,
        compiled: &[CompiledEmbed],
    ) -> Result<(Vec<RenderedEmbed>, usize), RunError> {
        let mut embeds = Vec::with_capacity(compiled.len());
        let mut total_chars = 0usize;
        for embed in compiled {
            let (rendered, chars) = self.embed(embed)?;
            total_chars += chars;
            if total_chars > MAX_EMBED_TOTAL_LEN {
                return Err(RunError::EmbedTooLarge);
            }
            embeds.push(rendered);
        }
        Ok((embeds, total_chars))
    }

    pub(super) fn message(
        &mut self,
        compiled: &CompiledMessage,
        require_body: bool,
    ) -> Result<MessagePayload, RunError> {
        let content = self.render_optional(compiled.content.as_deref(), MAX_MESSAGE_LEN);
        let (mut embeds, _) = self.embeds(&compiled.embeds)?;

        let mut components = Vec::with_capacity(compiled.components.len());
        for row in &compiled.components {
            components.extend(self.component(row)?);
        }

        let poll = compiled
            .poll
            .as_ref()
            .map(|poll| self.poll(poll))
            .transpose()?;
        let attachments = self.attachments(&compiled.attachments)?;
        let in_embed = compiled.attachments.iter().find(|file| {
            matches!(&file.content, CompiledAttachmentContent::Canvas { in_embed, .. } if *in_embed)
        });
        if let Some(file) = in_embed
            && let Some(embed) = embeds.first_mut()
        {
            embed.image_url = Some(format!("attachment://{}", file.filename));
        }

        if compiled.layout {
            let chars = content.as_deref().map_or(0, |text| text.chars().count())
                + components
                    .iter()
                    .map(RenderedComponentRow::text_len)
                    .sum::<usize>();
            if chars > MAX_LAYOUT_TEXT_LEN {
                return Err(RunError::LayoutTextTooLong);
            }
        }

        let has_layout_body = compiled.layout
            && components
                .iter()
                .any(|component| !matches!(component, RenderedComponentRow::Separator { .. }));
        if require_body
            && !has_layout_body
            && content.is_none()
            && embeds.is_empty()
            && poll.is_none()
            && attachments.is_empty()
        {
            return Err(RunError::EmptyMessage);
        }
        if !require_body && content.is_none() && embeds.is_empty() && components.is_empty() {
            return Err(RunError::EmptyMessage);
        }

        Ok(MessagePayload {
            content,
            embeds,
            components,
            poll,
            attachments,
            layout: compiled.layout,
        })
    }

    /// A component of a message, or nothing when variables left it empty:
    /// Discord refuses a text or a container without anything in it.
    fn component(
        &self,
        component: &CompiledComponentRow,
    ) -> Result<Option<RenderedComponentRow>, RunError> {
        Ok(match component {
            CompiledComponentRow::Text(content) => self
                .render_optional(Some(content), MAX_MESSAGE_LEN)
                .map(RenderedComponentRow::Text),
            CompiledComponentRow::Section { content, accessory } => {
                let content = self.render_required(content, MAX_MESSAGE_LEN, "section text")?;
                Some(RenderedComponentRow::Section {
                    content,
                    accessory: match accessory {
                        CompiledAccessory::Image(image) => {
                            RenderedAccessory::Image(self.image(image))
                        }
                        CompiledAccessory::Button(button) => {
                            RenderedAccessory::Button(self.button(button)?)
                        }
                    },
                })
            }
            CompiledComponentRow::Gallery(images) => Some(RenderedComponentRow::Gallery(
                images.iter().map(|image| self.image(image)).collect(),
            )),
            CompiledComponentRow::Separator { line, large } => {
                Some(RenderedComponentRow::Separator {
                    line: *line,
                    large: *large,
                })
            }
            CompiledComponentRow::Container {
                color,
                spoiler,
                components,
            } => {
                let mut rendered = Vec::with_capacity(components.len());
                for component in components {
                    rendered.extend(self.component(component)?);
                }
                (!rendered.is_empty()).then_some(RenderedComponentRow::Container {
                    color: *color,
                    spoiler: *spoiler,
                    components: rendered,
                })
            }
            CompiledComponentRow::Buttons(buttons) => Some(RenderedComponentRow::Buttons(
                buttons
                    .iter()
                    .map(|button| self.button(button))
                    .collect::<Result<_, _>>()?,
            )),
            CompiledComponentRow::SelectMenu {
                id,
                placeholder,
                min_values,
                max_values,
                disabled,
                options,
            } => {
                let placeholder =
                    self.render_optional(placeholder.as_deref(), MAX_SELECT_PLACEHOLDER_LEN);
                let mut rendered_options = Vec::with_capacity(options.len());
                for option in options {
                    rendered_options.push(RenderedSelectOption {
                        label: self.render_required(
                            &option.label,
                            MAX_SELECT_OPTION_LABEL_LEN,
                            "select option label",
                        )?,
                        value: option.value.clone(),
                        description: self.render_optional(
                            option.description.as_deref(),
                            MAX_SELECT_OPTION_DESCRIPTION_LEN,
                        ),
                        emoji: self.optional_emoji(option.emoji.as_ref())?,
                        default: option.default,
                    });
                }
                Some(RenderedComponentRow::SelectMenu {
                    id: id.clone(),
                    placeholder,
                    min_values: *min_values,
                    max_values: *max_values,
                    disabled: *disabled,
                    options: rendered_options,
                })
            }
            CompiledComponentRow::EntitySelectMenu {
                id,
                kind,
                placeholder,
                min_values,
                max_values,
                disabled,
                channel_types,
            } => Some(RenderedComponentRow::EntitySelectMenu {
                id: id.clone(),
                kind: *kind,
                placeholder: self
                    .render_optional(placeholder.as_deref(), MAX_SELECT_PLACEHOLDER_LEN),
                min_values: *min_values,
                max_values: *max_values,
                disabled: *disabled,
                channel_types: channel_types.clone(),
            }),
        })
    }

    /// The address may still hold placeholders only the runtime knows, such as
    /// the answer to an HTTP request: it is checked when the message is sent.
    fn image(&self, compiled: &CompiledImage) -> RenderedImage {
        RenderedImage {
            url: self
                .render_optional(Some(&compiled.url), MAX_URL_LEN)
                .unwrap_or_default(),
            media: Arc::clone(&compiled.media),
            description: self
                .render_optional(compiled.description.as_deref(), MAX_IMAGE_DESCRIPTION_LEN),
            spoiler: compiled.spoiler,
        }
    }

    pub(super) fn poll(&self, compiled: &CompiledPoll) -> Result<RenderedPoll, RunError> {
        let question =
            self.render_required(&compiled.question, MAX_POLL_QUESTION_LEN, "poll question")?;
        let mut answers = Vec::with_capacity(compiled.answers.len());
        for answer in &compiled.answers {
            answers.push(RenderedPollAnswer {
                text: self.render_required(&answer.text, MAX_POLL_ANSWER_LEN, "poll answer")?,
                emoji: self.optional_emoji(answer.emoji.as_ref())?,
            });
        }
        Ok(RenderedPoll {
            question,
            answers,
            duration_hours: compiled.duration_hours,
            allow_multiselect: compiled.allow_multiselect,
        })
    }

    pub(super) fn attachments(
        &mut self,
        compiled: &[CompiledAttachment],
    ) -> Result<Vec<RenderedAttachment>, RunError> {
        let mut rendered = Vec::with_capacity(compiled.len());
        for item in compiled {
            let content = match &item.content {
                CompiledAttachmentContent::Text(text) => AttachmentContent::Text(
                    self.render_required(text, MAX_ATTACHMENT_CONTENT_LEN, "attachment content")?,
                ),
                CompiledAttachmentContent::Canvas {
                    canvas,
                    args,
                    media,
                    ..
                } => {
                    let mut values = BTreeMap::new();
                    for (name, calc) in args {
                        values.insert(name.clone(), self.eval(calc)?.to_string());
                    }
                    AttachmentContent::Canvas(CanvasCall {
                        canvas: Arc::clone(canvas),
                        args: values,
                        media: Arc::clone(media),
                    })
                }
            };
            rendered.push(RenderedAttachment {
                filename: item.filename.clone(),
                content,
            });
        }
        Ok(rendered)
    }

    pub(super) fn modal_inputs(
        &self,
        compiled: &[CompiledModalInput],
    ) -> Result<Vec<RenderedModalInput>, RunError> {
        let mut inputs = Vec::with_capacity(compiled.len());
        for input in compiled {
            inputs.push(RenderedModalInput {
                id: input.id.clone(),
                label: self.render_required(
                    &input.label,
                    MAX_MODAL_LABEL_LEN,
                    "modal input label",
                )?,
                style: input.style,
                placeholder: self
                    .render_optional(input.placeholder.as_deref(), MAX_MODAL_PLACEHOLDER_LEN),
                required: input.required,
                min_length: input.min_length,
                max_length: input.max_length,
                value: self.render_optional(input.value.as_deref(), MAX_MODAL_VALUE_LEN),
            });
        }
        Ok(inputs)
    }

    pub(super) fn embed(
        &self,
        compiled: &CompiledEmbed,
    ) -> Result<(RenderedEmbed, usize), RunError> {
        let title = self.render_optional(compiled.title.as_deref(), MAX_EMBED_TITLE_LEN);
        let description =
            self.render_optional(compiled.description.as_deref(), MAX_EMBED_DESCRIPTION_LEN);
        let author = compiled
            .author
            .as_ref()
            .map(|author| {
                Ok(RenderedEmbedAuthor {
                    name: self.render_required(
                        &author.name,
                        MAX_EMBED_AUTHOR_NAME_LEN,
                        "embed author",
                    )?,
                    url: author.url.clone(),
                    icon_url: author.icon_url.clone(),
                })
            })
            .transpose()?;
        let footer = compiled
            .footer
            .as_ref()
            .map(|footer| {
                Ok(RenderedEmbedFooter {
                    text: self.render_required(
                        &footer.text,
                        MAX_EMBED_FOOTER_TEXT_LEN,
                        "embed footer",
                    )?,
                    icon_url: footer.icon_url.clone(),
                })
            })
            .transpose()?;

        let mut fields = Vec::with_capacity(compiled.fields.len());
        for field in &compiled.fields {
            fields.push(RenderedEmbedField {
                name: self.render_required(
                    &field.name,
                    MAX_EMBED_FIELD_NAME_LEN,
                    "embed field name",
                )?,
                value: self.render_required(
                    &field.value,
                    MAX_EMBED_FIELD_VALUE_LEN,
                    "embed field value",
                )?,
                inline: field.inline,
            });
        }

        let has_content = title.is_some()
            || description.is_some()
            || author.is_some()
            || footer.is_some()
            || compiled.thumbnail_url.is_some()
            || compiled.image_url.is_some()
            || !fields.is_empty();
        if !has_content {
            return Err(RunError::EmptyEmbed);
        }

        let chars = title.as_deref().map_or(0, |s| s.chars().count())
            + description.as_deref().map_or(0, |s| s.chars().count())
            + author.as_ref().map_or(0, |a| a.name.chars().count())
            + footer.as_ref().map_or(0, |f| f.text.chars().count())
            + fields
                .iter()
                .map(|f| f.name.chars().count() + f.value.chars().count())
                .sum::<usize>();
        if chars > MAX_EMBED_TOTAL_LEN {
            return Err(RunError::EmbedTooLarge);
        }

        Ok((
            RenderedEmbed {
                title,
                url: compiled.url.clone(),
                description,
                color: compiled.color,
                author,
                footer,
                thumbnail_url: compiled.thumbnail_url.clone(),
                image_url: compiled.image_url.clone(),
                fields,
                timestamp: compiled.timestamp,
            },
            chars,
        ))
    }

    fn button(&self, button: &CompiledButton) -> Result<RenderedButton, RunError> {
        let (CompiledButton::Action { label, emoji, .. }
        | CompiledButton::Link { label, emoji, .. }) = button;
        let label = self.render_optional(label.as_deref(), MAX_BUTTON_LABEL_LEN);
        let emoji = self.optional_emoji(emoji.as_ref())?;
        if label.is_none() && emoji.is_none() {
            return Err(RunError::EmptyButton);
        }
        Ok(match button {
            CompiledButton::Action {
                id,
                style,
                disabled,
                ..
            } => RenderedButton::Action {
                id: id.clone(),
                label,
                emoji,
                style: *style,
                disabled: *disabled,
            },
            CompiledButton::Link { url, disabled, .. } => RenderedButton::Link {
                url: url.clone(),
                label,
                emoji,
                disabled: *disabled,
            },
        })
    }
}
