//! Checking of messages, embeds, polls, attachments, components, select menus
//! and variable references.

use std::collections::HashSet;
use std::sync::Arc;

use crate::canvas::{CANVAS_EXTENSION, MAX_MESSAGE_CANVASES};
use crate::media::media_id;
use crate::model::{
    AttachmentSpec, ButtonSpec, CanvasUse, ChannelFilter, ComponentRow, EmbedFieldSpec, EmbedSpec,
    EntitySelectKind, Expr, ImageSpec, PollSpec, Scope, SectionAccessory, SelectOptionSpec,
};
use crate::template::MAX_MESSAGE_LEN;

use super::parse::{
    check_filename, optional_image, optional_url, parse_color, parse_emoji, parse_id, parse_image,
    parse_url,
};
use super::{
    Calc, Checker, CompiledAccessory, CompiledAttachment, CompiledAttachmentContent,
    CompiledButton, CompiledComponentRow, CompiledEmbed, CompiledEmbedAuthor, CompiledEmbedField,
    CompiledEmbedFooter, CompiledEmoji, CompiledImage, CompiledMessage, CompiledPoll,
    CompiledPollAnswer, CompiledSelectOption, ComponentLocation, EmbedLocation, EmbedPart,
    MAX_ATTACHMENT_CONTENT_LEN, MAX_ATTACHMENTS, MAX_BUTTON_LABEL_LEN, MAX_BUTTON_URL_LEN,
    MAX_COMPONENT_ROWS, MAX_CUSTOM_ID_LEN, MAX_EMBED_AUTHOR_NAME_LEN, MAX_EMBED_DESCRIPTION_LEN,
    MAX_EMBED_FIELD_NAME_LEN, MAX_EMBED_FIELD_VALUE_LEN, MAX_EMBED_FIELDS,
    MAX_EMBED_FOOTER_TEXT_LEN, MAX_EMBED_TITLE_LEN, MAX_EMBED_TOTAL_LEN, MAX_EMBEDS,
    MAX_EMOJI_TEMPLATE_LEN, MAX_ENTITY_SELECT_VALUES, MAX_GALLERY_IMAGES, MAX_ID_TEMPLATE_LEN,
    MAX_IMAGE_DESCRIPTION_LEN, MAX_LAYOUT_COMPONENTS, MAX_LAYOUT_TEXT_LEN, MAX_NAME_LEN,
    MAX_POLL_ANSWER_LEN, MAX_POLL_ANSWERS, MAX_POLL_HOURS, MAX_POLL_QUESTION_LEN, MAX_ROW_BUTTONS,
    MAX_SELECT_OPTION_DESCRIPTION_LEN, MAX_SELECT_OPTION_LABEL_LEN, MAX_SELECT_OPTION_VALUE_LEN,
    MAX_SELECT_OPTIONS, MAX_SELECT_PLACEHOLDER_LEN, MAX_URL_LEN, RESERVED_ID_PREFIX, StepError,
};

/// The images of the Cloud that a message shows: each is a file of the message.
fn shown_media<'a>(
    embeds: &'a [CompiledEmbed],
    components: &'a [CompiledComponentRow],
) -> HashSet<&'a str> {
    let mut shown = HashSet::new();
    collect_layout_media(components, &mut shown);
    shown.extend(embed_media(embeds));
    shown
}

fn collect_layout_media<'a>(components: &'a [CompiledComponentRow], shown: &mut HashSet<&'a str>) {
    for component in components {
        match component {
            CompiledComponentRow::Section {
                accessory: CompiledAccessory::Image(image),
                ..
            } => shown.extend(media_id(&image.url)),
            CompiledComponentRow::Gallery(images) => {
                shown.extend(images.iter().filter_map(|image| media_id(&image.url)));
            }
            CompiledComponentRow::Container { components, .. } => {
                collect_layout_media(components, shown);
            }
            _ => {}
        }
    }
}

fn embed_media(embeds: &[CompiledEmbed]) -> HashSet<&str> {
    embeds
        .iter()
        .flat_map(|embed| {
            [
                embed.image_url.as_deref(),
                embed.thumbnail_url.as_deref(),
                embed.author.as_ref().and_then(|it| it.icon_url.as_deref()),
                embed.footer.as_ref().and_then(|it| it.icon_url.as_deref()),
            ]
        })
        .flatten()
        .filter_map(media_id)
        .collect()
}

impl Checker<'_> {
    pub(super) fn compile_embeds(
        &mut self,
        embeds: &[EmbedSpec],
    ) -> Result<Vec<CompiledEmbed>, StepError> {
        if embeds.len() > MAX_EMBEDS {
            self.embed_loc = Some(EmbedLocation {
                index: MAX_EMBEDS,
                part: None,
            });
            return Err(StepError::TooManyEmbeds);
        }
        let mut compiled_embeds = Vec::with_capacity(embeds.len());
        let mut total_embed_chars = 0usize;
        for (embed_idx, spec) in embeds.iter().enumerate() {
            let (embed, chars) = self.embed(embed_idx, spec)?;
            total_embed_chars += chars;
            if total_embed_chars > MAX_EMBED_TOTAL_LEN {
                self.embed_loc = Some(EmbedLocation {
                    index: embed_idx,
                    part: None,
                });
                return Err(StepError::EmbedTooLarge);
            }
            compiled_embeds.push(embed);
        }
        self.embed_loc = None;
        if embed_media(&compiled_embeds).len() > MAX_ATTACHMENTS {
            return Err(StepError::TooManyMessageFiles);
        }
        Ok(compiled_embeds)
    }

    pub(super) fn message(
        &mut self,
        content: &str,
        embeds: &[EmbedSpec],
        components: &[ComponentRow],
        poll: Option<&PollSpec>,
        attachments: &[AttachmentSpec],
        require_body: bool,
    ) -> Result<CompiledMessage, StepError> {
        let content = self.optional_content(content)?;
        let compiled_embeds = self.compile_embeds(embeds)?;
        let compiled_components = self.components(components)?;
        let layout = components.iter().any(is_layout);
        if layout {
            check_layout(content.as_deref(), components, attachments.len())?;
        }
        self.component_loc = None;
        if layout && (!embeds.is_empty() || poll.is_some()) {
            return Err(StepError::LayoutWithEmbedsOrPoll);
        }
        let compiled_poll = poll.map(|spec| self.poll(spec)).transpose()?;
        let compiled_attachments = self.attachments(attachments)?;
        let in_embed = attachments
            .iter()
            .filter(|file| file.canvas.as_ref().is_some_and(|used| used.in_embed))
            .count();
        if in_embed > 1 || (in_embed == 1 && compiled_embeds.is_empty()) {
            return Err(StepError::InvalidCanvasEmbed);
        }
        let media = shown_media(&compiled_embeds, &compiled_components).len();
        if media + compiled_attachments.len() > MAX_ATTACHMENTS {
            return Err(StepError::TooManyMessageFiles);
        }

        if require_body
            && !layout
            && content.is_none()
            && compiled_embeds.is_empty()
            && compiled_poll.is_none()
            && compiled_attachments.is_empty()
        {
            return Err(StepError::EmptyMessage);
        }
        if !require_body
            && content.is_none()
            && compiled_embeds.is_empty()
            && compiled_components.is_empty()
        {
            return Err(StepError::EmptyUpdate);
        }

        Ok(CompiledMessage {
            content,
            embeds: compiled_embeds,
            components: compiled_components,
            poll: compiled_poll,
            attachments: compiled_attachments,
            layout,
        })
    }

    pub(super) fn poll(&mut self, spec: &PollSpec) -> Result<CompiledPoll, StepError> {
        let question =
            self.required_text(&spec.question, MAX_POLL_QUESTION_LEN, "poll question")?;
        if spec.answers.is_empty() || spec.answers.len() > MAX_POLL_ANSWERS {
            return Err(StepError::InvalidPollAnswerCount);
        }
        if spec.duration_hours == 0 || spec.duration_hours > MAX_POLL_HOURS {
            return Err(StepError::InvalidPollDuration);
        }
        let mut answers = Vec::with_capacity(spec.answers.len());
        for answer in &spec.answers {
            let text = self.required_text(&answer.text, MAX_POLL_ANSWER_LEN, "poll answer")?;
            let emoji = self.optional_emoji(answer.emoji.as_deref())?;
            answers.push(CompiledPollAnswer { text, emoji });
        }
        Ok(CompiledPoll {
            question,
            answers,
            duration_hours: spec.duration_hours,
            allow_multiselect: spec.allow_multiselect,
        })
    }

    pub(super) fn attachments(
        &mut self,
        specs: &[AttachmentSpec],
    ) -> Result<Vec<CompiledAttachment>, StepError> {
        if specs.len() > MAX_ATTACHMENTS {
            return Err(StepError::TooManyAttachments);
        }
        let mut compiled = Vec::with_capacity(specs.len());
        for spec in specs {
            let filename = check_filename(&spec.filename)?;
            let content = match &spec.canvas {
                Some(_) if !spec.content.is_empty() => return Err(StepError::CanvasWithContent),
                Some(used) => self.canvas(used, &filename)?,
                None => CompiledAttachmentContent::Text(self.required_text(
                    &spec.content,
                    MAX_ATTACHMENT_CONTENT_LEN,
                    "attachment content",
                )?),
            };
            compiled.push(CompiledAttachment { filename, content });
        }
        let canvases = specs.iter().filter(|spec| spec.canvas.is_some());
        if canvases.count() > MAX_MESSAGE_CANVASES {
            return Err(StepError::TooManyMessageCanvases);
        }
        Ok(compiled)
    }

    fn canvas(
        &mut self,
        used: &CanvasUse,
        filename: &str,
    ) -> Result<CompiledAttachmentContent, StepError> {
        let canvas = self
            .declared
            .canvases
            .get(used.id.as_str())
            .ok_or_else(|| StepError::UnknownCanvas(used.id.clone()))?;
        if !filename.ends_with(CANVAS_EXTENSION) {
            return Err(StepError::InvalidFilename(filename.to_owned()));
        }
        let unknown = used
            .args
            .keys()
            .find(|name| !canvas.args.iter().any(|arg| arg.name == **name));
        if let Some(name) = unknown {
            return Err(StepError::UnknownCanvasArg(name.clone()));
        }
        let canvas = Arc::clone(canvas);
        let mut args: Vec<(String, Calc)> = Vec::with_capacity(canvas.args.len());
        for arg in &canvas.args {
            let default = Expr::Text {
                value: arg.default.clone(),
            };
            let value = used.args.get(&arg.name).unwrap_or(&default);
            args.push((arg.name.clone(), self.expr(value, 0)?));
        }
        Ok(CompiledAttachmentContent::Canvas {
            canvas,
            args,
            media: Arc::clone(self.declared.media),
            in_embed: used.in_embed,
        })
    }

    pub(super) fn optional_content(&mut self, content: &str) -> Result<Option<String>, StepError> {
        if content.trim().is_empty() {
            return Ok(None);
        }
        if content.chars().count() > MAX_MESSAGE_LEN {
            return Err(StepError::ContentTooLong);
        }
        self.note_template(content);
        Ok(Some(content.to_owned()))
    }

    pub(super) fn optional_text(
        &mut self,
        value: Option<&str>,
        max: usize,
        field: &'static str,
    ) -> Result<Option<String>, StepError> {
        let Some(value) = value else {
            return Ok(None);
        };
        if value.trim().is_empty() {
            return Ok(None);
        }
        if value.chars().count() > max {
            return Err(StepError::FieldTooLong { field, max });
        }
        self.note_template(value);
        Ok(Some(value.to_owned()))
    }

    pub(super) fn required_text(
        &mut self,
        value: &str,
        max: usize,
        field: &'static str,
    ) -> Result<String, StepError> {
        if value.trim().is_empty() {
            return Err(StepError::FieldRequired { field });
        }
        if value.chars().count() > max {
            return Err(StepError::FieldTooLong { field, max });
        }
        self.note_template(value);
        Ok(value.to_owned())
    }

    /// An emoji written as is, or with variables such as `{option.emoji}`.
    pub(super) fn emoji(&mut self, value: &str) -> Result<CompiledEmoji, StepError> {
        if !value.contains(['{', '}']) {
            return parse_emoji(value).map(CompiledEmoji::Fixed);
        }
        self.required_text(value.trim(), MAX_EMOJI_TEMPLATE_LEN, "emoji")
            .map(CompiledEmoji::Template)
    }

    pub(super) fn optional_emoji(
        &mut self,
        value: Option<&str>,
    ) -> Result<Option<CompiledEmoji>, StepError> {
        value
            .filter(|value| !value.trim().is_empty())
            .map(|value| self.emoji(value))
            .transpose()
    }

    pub(super) fn member_id(&mut self, value: &str) -> Result<String, StepError> {
        let value = value.trim();
        if value.is_empty() || value.chars().count() > MAX_ID_TEMPLATE_LEN {
            return Err(StepError::InvalidId(value.to_owned()));
        }
        if !value.contains(['{', '}']) {
            parse_id(value)?;
        }
        self.note_template(value);
        Ok(value.to_owned())
    }

    pub(super) fn set_embed_part(&mut self, index: usize, part: Option<EmbedPart>) {
        self.embed_loc = Some(EmbedLocation { index, part });
    }

    pub(super) fn embed(
        &mut self,
        embed_idx: usize,
        spec: &EmbedSpec,
    ) -> Result<(CompiledEmbed, usize), StepError> {
        self.set_embed_part(embed_idx, None);
        let title =
            self.optional_text(spec.title.as_deref(), MAX_EMBED_TITLE_LEN, "embed title")?;
        self.set_embed_part(embed_idx, Some(EmbedPart::TitleUrl));
        let url = spec
            .url
            .as_deref()
            .map(|raw| parse_url(raw, MAX_URL_LEN))
            .transpose()?;
        self.set_embed_part(embed_idx, None);
        let description = self.optional_text(
            spec.description.as_deref(),
            MAX_EMBED_DESCRIPTION_LEN,
            "embed description",
        )?;
        let color = spec
            .color
            .as_deref()
            .map(parse_color)
            .transpose()?
            .flatten();
        self.set_embed_part(embed_idx, Some(EmbedPart::Author));
        let author = match &spec.author {
            Some(author) => Some(CompiledEmbedAuthor {
                name: self.required_text(
                    &author.name,
                    MAX_EMBED_AUTHOR_NAME_LEN,
                    "embed author",
                )?,
                url: optional_url(author.url.as_deref(), MAX_URL_LEN)?,
                icon_url: optional_image(author.icon_url.as_deref(), MAX_URL_LEN)?,
            }),
            None => None,
        };
        self.set_embed_part(embed_idx, Some(EmbedPart::Footer));
        let footer = match &spec.footer {
            Some(footer) => Some(CompiledEmbedFooter {
                text: self.required_text(
                    &footer.text,
                    MAX_EMBED_FOOTER_TEXT_LEN,
                    "embed footer",
                )?,
                icon_url: optional_image(footer.icon_url.as_deref(), MAX_URL_LEN)?,
            }),
            None => None,
        };
        self.set_embed_part(embed_idx, Some(EmbedPart::Thumbnail));
        let thumbnail_url = spec
            .thumbnail_url
            .as_deref()
            .map(|raw| parse_image(raw, MAX_URL_LEN))
            .transpose()?;
        self.set_embed_part(embed_idx, Some(EmbedPart::Image));
        let image_url = spec
            .image_url
            .as_deref()
            .map(|raw| parse_image(raw, MAX_URL_LEN))
            .transpose()?;

        let fields = self.embed_fields(embed_idx, &spec.fields)?;

        self.set_embed_part(embed_idx, None);
        let has_content = title.is_some()
            || description.is_some()
            || author.is_some()
            || footer.is_some()
            || thumbnail_url.is_some()
            || image_url.is_some()
            || !fields.is_empty();
        if !has_content {
            return Err(StepError::EmptyEmbed);
        }

        let compiled = CompiledEmbed {
            title,
            url,
            description,
            color,
            author,
            footer,
            thumbnail_url,
            image_url,
            fields,
            timestamp: spec.timestamp,
        };
        let chars = embed_chars(&compiled);
        if chars > MAX_EMBED_TOTAL_LEN {
            return Err(StepError::EmbedTooLarge);
        }
        Ok((compiled, chars))
    }

    pub(super) fn embed_fields(
        &mut self,
        embed_idx: usize,
        specs: &[EmbedFieldSpec],
    ) -> Result<Vec<CompiledEmbedField>, StepError> {
        if specs.len() > MAX_EMBED_FIELDS {
            self.set_embed_part(
                embed_idx,
                Some(EmbedPart::Field {
                    index: MAX_EMBED_FIELDS,
                }),
            );
            return Err(StepError::TooManyEmbedFields);
        }
        let mut fields = Vec::with_capacity(specs.len());
        for (field_idx, field) in specs.iter().enumerate() {
            self.set_embed_part(embed_idx, Some(EmbedPart::Field { index: field_idx }));
            fields.push(CompiledEmbedField {
                name: self.required_text(
                    &field.name,
                    MAX_EMBED_FIELD_NAME_LEN,
                    "embed field name",
                )?,
                value: self.required_text(
                    &field.value,
                    MAX_EMBED_FIELD_VALUE_LEN,
                    "embed field value",
                )?,
                inline: field.inline,
            });
        }
        Ok(fields)
    }

    pub(super) fn components(
        &mut self,
        components: &[ComponentRow],
    ) -> Result<Vec<CompiledComponentRow>, StepError> {
        if components.len() > MAX_COMPONENT_ROWS && !components.iter().any(is_layout) {
            self.component_loc = Some(ComponentLocation::row(MAX_COMPONENT_ROWS));
            return Err(StepError::TooManyComponentRows);
        }
        let mut seen_ids = HashSet::new();
        components
            .iter()
            .enumerate()
            .map(|(row, component)| {
                self.component(ComponentLocation::row(row), component, &mut seen_ids)
            })
            .collect()
    }

    /// Check the component at `location`.
    fn component(
        &mut self,
        location: ComponentLocation,
        component: &ComponentRow,
        seen_ids: &mut HashSet<String>,
    ) -> Result<CompiledComponentRow, StepError> {
        self.component_loc = Some(location);
        Ok(match component {
            ComponentRow::Text { content } => {
                CompiledComponentRow::Text(self.required_text(content, MAX_MESSAGE_LEN, "text")?)
            }
            ComponentRow::Section { content, accessory } => {
                let content = self.required_text(content, MAX_MESSAGE_LEN, "section text")?;
                self.component_loc = Some(ComponentLocation {
                    button: Some(0),
                    ..location
                });
                CompiledComponentRow::Section {
                    content,
                    accessory: match accessory {
                        SectionAccessory::Image { image } => {
                            CompiledAccessory::Image(self.image(image)?)
                        }
                        SectionAccessory::Button { button } => {
                            CompiledAccessory::Button(self.button(button, seen_ids)?)
                        }
                    },
                }
            }
            ComponentRow::Gallery { images } => {
                if images.is_empty() || images.len() > MAX_GALLERY_IMAGES {
                    return Err(StepError::InvalidGallery);
                }
                let mut compiled = Vec::with_capacity(images.len());
                for (index, image) in images.iter().enumerate() {
                    self.component_loc = Some(ComponentLocation {
                        option: Some(index),
                        ..location
                    });
                    compiled.push(self.image(image)?);
                }
                CompiledComponentRow::Gallery(compiled)
            }
            ComponentRow::Separator { line, large } => CompiledComponentRow::Separator {
                line: *line,
                large: *large,
            },
            ComponentRow::Container {
                color,
                spoiler,
                components,
            } => {
                if location.child.is_some() || components.is_empty() {
                    return Err(StepError::InvalidContainer);
                }
                let color = color.as_deref().map(parse_color).transpose()?.flatten();
                let mut compiled = Vec::with_capacity(components.len());
                for (index, component) in components.iter().enumerate() {
                    let child = ComponentLocation {
                        child: Some(index),
                        ..location
                    };
                    compiled.push(self.component(child, component, seen_ids)?);
                }
                CompiledComponentRow::Container {
                    color,
                    spoiler: *spoiler,
                    components: compiled,
                }
            }
            ComponentRow::Buttons { buttons } => {
                if buttons.is_empty() || buttons.len() > MAX_ROW_BUTTONS {
                    return Err(StepError::InvalidRowButtons);
                }
                let mut compiled_buttons = Vec::with_capacity(buttons.len());
                for (index, button) in buttons.iter().enumerate() {
                    self.component_loc = Some(ComponentLocation {
                        button: Some(index),
                        ..location
                    });
                    compiled_buttons.push(self.button(button, seen_ids)?);
                }
                CompiledComponentRow::Buttons(compiled_buttons)
            }
            ComponentRow::SelectMenu {
                id,
                placeholder,
                min_values,
                max_values,
                disabled,
                options,
            } => self.select_menu(
                location,
                SelectHeader {
                    id,
                    placeholder: placeholder.as_deref(),
                    min_values: *min_values,
                    max_values: *max_values,
                    disabled: *disabled,
                },
                options,
                seen_ids,
            )?,
            ComponentRow::EntitySelectMenu {
                id,
                kind,
                placeholder,
                min_values,
                max_values,
                disabled,
                channel_types,
            } => self.entity_select_menu(
                SelectHeader {
                    id,
                    placeholder: placeholder.as_deref(),
                    min_values: *min_values,
                    max_values: *max_values,
                    disabled: *disabled,
                },
                *kind,
                channel_types,
                seen_ids,
            )?,
        })
    }

    /// An image by its address, checked now unless it holds placeholders.
    fn image(&mut self, spec: &ImageSpec) -> Result<CompiledImage, StepError> {
        let url = if spec.url.contains('{') {
            self.required_text(spec.url.trim(), MAX_URL_LEN, "image address")?
        } else {
            parse_image(&spec.url, MAX_URL_LEN)?
        };
        Ok(CompiledImage {
            url,
            media: Arc::clone(self.declared.media),
            description: self.optional_text(
                spec.description.as_deref(),
                MAX_IMAGE_DESCRIPTION_LEN,
                "image description",
            )?,
            spoiler: spec.spoiler,
        })
    }

    pub(super) fn button(
        &mut self,
        spec: &ButtonSpec,
        seen_ids: &mut HashSet<String>,
    ) -> Result<CompiledButton, StepError> {
        match spec {
            ButtonSpec::Action {
                id,
                label,
                emoji,
                style,
                disabled,
            } => {
                let id = check_component_id(id)
                    .map_err(|()| StepError::InvalidComponentId(id.clone()))?
                    .to_owned();
                if !seen_ids.insert(id.clone()) {
                    return Err(StepError::DuplicateComponentId(id));
                }
                let label =
                    self.optional_text(label.as_deref(), MAX_BUTTON_LABEL_LEN, "button label")?;
                let emoji = self.optional_emoji(emoji.as_deref())?;
                if label.is_none() && emoji.is_none() {
                    return Err(StepError::EmptyButton);
                }
                Ok(CompiledButton::Action {
                    id,
                    label,
                    emoji,
                    style: *style,
                    disabled: *disabled,
                })
            }
            ButtonSpec::Link {
                url,
                label,
                emoji,
                disabled,
            } => {
                let url = parse_url(url, MAX_BUTTON_URL_LEN)?;
                let label =
                    self.optional_text(label.as_deref(), MAX_BUTTON_LABEL_LEN, "button label")?;
                let emoji = self.optional_emoji(emoji.as_deref())?;
                if label.is_none() && emoji.is_none() {
                    return Err(StepError::EmptyButton);
                }
                Ok(CompiledButton::Link {
                    url,
                    label,
                    emoji,
                    disabled: *disabled,
                })
            }
        }
    }

    /// Checks a select menu's id, which must be unique, and its placeholder.
    pub(super) fn select_identity(
        &mut self,
        header: &SelectHeader<'_>,
        seen_ids: &mut HashSet<String>,
    ) -> Result<(String, Option<String>), StepError> {
        let id = check_component_id(header.id)
            .map_err(|()| StepError::InvalidComponentId(header.id.to_owned()))?
            .to_owned();
        if !seen_ids.insert(id.clone()) {
            return Err(StepError::DuplicateComponentId(id));
        }
        let placeholder = self.optional_text(
            header.placeholder,
            MAX_SELECT_PLACEHOLDER_LEN,
            "select menu placeholder",
        )?;
        Ok((id, placeholder))
    }

    pub(super) fn select_menu(
        &mut self,
        location: ComponentLocation,
        header: SelectHeader<'_>,
        options: &[SelectOptionSpec],
        seen_ids: &mut HashSet<String>,
    ) -> Result<CompiledComponentRow, StepError> {
        let (id, placeholder) = self.select_identity(&header, seen_ids)?;
        if options.is_empty() || options.len() > MAX_SELECT_OPTIONS {
            return Err(StepError::InvalidSelectOptionCount);
        }
        let (min, max) = header.bounds(options.len())?;

        let mut seen_values = HashSet::with_capacity(options.len());
        let mut compiled_options = Vec::with_capacity(options.len());
        let mut defaults = 0usize;
        for (opt_idx, option) in options.iter().enumerate() {
            self.component_loc = Some(ComponentLocation {
                option: Some(opt_idx),
                ..location
            });
            let label = self.required_text(
                &option.label,
                MAX_SELECT_OPTION_LABEL_LEN,
                "select option label",
            )?;
            let value = check_select_value(&option.value)?;
            if !seen_values.insert(value.clone()) {
                return Err(StepError::DuplicateSelectValue(value));
            }
            let description = self.optional_text(
                option.description.as_deref(),
                MAX_SELECT_OPTION_DESCRIPTION_LEN,
                "select option description",
            )?;
            let emoji = self.optional_emoji(option.emoji.as_deref())?;
            if option.default {
                defaults += 1;
            }
            compiled_options.push(CompiledSelectOption {
                label,
                value,
                description,
                emoji,
                default: option.default,
            });
        }
        self.component_loc = Some(location);
        if defaults > usize::from(max) {
            return Err(StepError::TooManyDefaultOptions);
        }

        Ok(CompiledComponentRow::SelectMenu {
            id,
            placeholder,
            min_values: min,
            max_values: max,
            disabled: header.disabled,
            options: compiled_options,
        })
    }

    pub(super) fn entity_select_menu(
        &mut self,
        header: SelectHeader<'_>,
        kind: EntitySelectKind,
        channel_types: &[ChannelFilter],
        seen_ids: &mut HashSet<String>,
    ) -> Result<CompiledComponentRow, StepError> {
        let (id, placeholder) = self.select_identity(&header, seen_ids)?;
        let (min, max) = header.bounds(MAX_ENTITY_SELECT_VALUES)?;
        let channel_types = if kind == EntitySelectKind::Channel {
            channel_types.to_vec()
        } else {
            Vec::new()
        };
        Ok(CompiledComponentRow::EntitySelectMenu {
            id,
            kind,
            placeholder,
            min_values: min,
            max_values: max,
            disabled: header.disabled,
            channel_types,
        })
    }

    pub(super) fn variable(&mut self, scope: Scope, name: &str) -> Result<String, StepError> {
        if !self.trigger.supports_variable_scope(scope) {
            return Err(StepError::NotAvailable {
                action: "saved variable",
                trigger: self.trigger.name(),
            });
        }
        let valid = !name.is_empty()
            && name.len() <= MAX_NAME_LEN
            && name
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_');
        if !valid {
            return Err(StepError::InvalidVariableName(name.to_owned()));
        }
        if scope != Scope::Local {
            self.saved.insert((scope, name.to_owned()));
        }
        Ok(name.to_owned())
    }

    pub(super) fn variable_prefix(
        &mut self,
        scope: Scope,
        prefix: &str,
    ) -> Result<String, StepError> {
        if !self.trigger.supports_variable_scope(scope) {
            return Err(StepError::NotAvailable {
                action: "saved variable",
                trigger: self.trigger.name(),
            });
        }
        let valid = prefix.len() <= MAX_NAME_LEN
            && prefix
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_');
        if !valid {
            return Err(StepError::InvalidVariablePrefix(prefix.to_owned()));
        }
        Ok(prefix.to_owned())
    }

    /// Record persistent variable placeholders of a template.
    pub(super) fn note_template(&mut self, template: &str) {
        for (prefix, scope) in [
            ("{bot:", Scope::Bot),
            ("{guild:", Scope::Guild),
            ("{channel:", Scope::Channel),
            ("{member:", Scope::Member),
            ("{user:", Scope::User),
            ("{message:", Scope::Message),
            ("{server:", Scope::Server),
        ] {
            let mut rest = template;
            while let Some(start) = rest.find(prefix) {
                rest = &rest[start + prefix.len()..];
                if let Some(end) = rest.find('}') {
                    let name = &rest[..end];
                    if !name.is_empty() && !name.contains('{') {
                        self.saved.insert((scope, name.to_owned()));
                    }
                    rest = &rest[end + 1..];
                }
            }
        }
    }
}

/// Whether a component turns its message into a layout.
const fn is_layout(component: &ComponentRow) -> bool {
    !matches!(
        component,
        ComponentRow::Buttons { .. }
            | ComponentRow::SelectMenu { .. }
            | ComponentRow::EntitySelectMenu { .. }
    )
}

/// The components a component counts for, and the characters of its texts.
fn layout_size(component: &ComponentRow) -> (usize, usize) {
    match component {
        ComponentRow::Text { content } => (1, content.chars().count()),
        // The section, its text and its image or button.
        ComponentRow::Section { content, .. } => (3, content.chars().count()),
        ComponentRow::Gallery { .. } | ComponentRow::Separator { .. } => (1, 0),
        ComponentRow::Buttons { buttons } => (1 + buttons.len(), 0),
        ComponentRow::SelectMenu { .. } | ComponentRow::EntitySelectMenu { .. } => (2, 0),
        ComponentRow::Container { components, .. } => components
            .iter()
            .map(layout_size)
            .fold((1, 0), |(count, chars), size| {
                (count + size.0, chars + size.1)
            }),
    }
}

/// Discord's limits on a whole layout, where the content and each file are components.
fn check_layout(
    content: Option<&str>,
    components: &[ComponentRow],
    files: usize,
) -> Result<(), StepError> {
    let start = (
        files + usize::from(content.is_some()),
        content.map_or(0, |content| content.chars().count()),
    );
    let (count, chars) = components
        .iter()
        .map(layout_size)
        .fold(start, |(count, chars), size| {
            (count + size.0, chars + size.1)
        });
    if count > MAX_LAYOUT_COMPONENTS {
        return Err(StepError::TooManyLayoutComponents);
    }
    if chars > MAX_LAYOUT_TEXT_LEN {
        return Err(StepError::LayoutTextTooLong);
    }
    Ok(())
}

pub(super) fn embed_chars(embed: &CompiledEmbed) -> usize {
    embed.title.as_deref().map_or(0, |s| s.chars().count())
        + embed
            .description
            .as_deref()
            .map_or(0, |s| s.chars().count())
        + embed.author.as_ref().map_or(0, |a| a.name.chars().count())
        + embed.footer.as_ref().map_or(0, |f| f.text.chars().count())
        + embed
            .fields
            .iter()
            .map(|f| f.name.chars().count() + f.value.chars().count())
            .sum::<usize>()
}

/// The fields every select menu shares, as written in the program.
pub(super) struct SelectHeader<'a> {
    id: &'a str,
    placeholder: Option<&'a str>,
    min_values: Option<u8>,
    max_values: Option<u8>,
    disabled: bool,
}

impl SelectHeader<'_> {
    /// Resolves `min_values`/`max_values` (both default to 1) and checks
    /// `1 <= min <= max <= limit`.
    fn bounds(&self, limit: usize) -> Result<(u8, u8), StepError> {
        let min = self.min_values.unwrap_or(1);
        let max = self.max_values.unwrap_or(1);
        if min == 0 || max == 0 || min > max || usize::from(max) > limit {
            return Err(StepError::InvalidSelectBounds {
                min,
                max,
                options: limit,
            });
        }
        Ok((min, max))
    }
}

/// An ID that the program may give to a component: Disblock keeps those that start
/// with [`RESERVED_ID_PREFIX`] for its own buttons.
pub(super) fn check_component_id(id: &str) -> Result<&str, ()> {
    let valid = !id.is_empty()
        && !id.starts_with(RESERVED_ID_PREFIX)
        && id.chars().count() <= MAX_CUSTOM_ID_LEN
        && !id.trim().is_empty()
        && id == id.trim();
    if valid { Ok(id) } else { Err(()) }
}

pub(super) fn check_select_value(value: &str) -> Result<String, StepError> {
    if value.trim().is_empty() {
        return Err(StepError::FieldRequired {
            field: "select option value",
        });
    }
    if value.chars().count() > MAX_SELECT_OPTION_VALUE_LEN {
        return Err(StepError::FieldTooLong {
            field: "select option value",
            max: MAX_SELECT_OPTION_VALUE_LEN,
        });
    }
    Ok(value.to_owned())
}
