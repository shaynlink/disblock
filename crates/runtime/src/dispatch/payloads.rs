//! Conversion of rendered messages into Discord payloads: embeds, components,
//! polls, attachments and modal fields.

use disblock_program::{
    ButtonStyle, ChannelFilter, EmojiRef, EntitySelectKind, MessagePayload, RenderedAccessory,
    RenderedAttachment, RenderedButton, RenderedComponentRow, RenderedEmbed, RenderedImage,
    RenderedModalInput, RenderedPoll, TextInputStyle,
};
use time::OffsetDateTime;
use twilight_model::channel::ChannelType;
use twilight_model::channel::message::component::{
    ActionRow, Button, ButtonStyle as TwilightButtonStyle, Component, Container, FileDisplay,
    MediaGallery, MediaGalleryItem, Section, SelectMenu, SelectMenuOption, SelectMenuType,
    Separator, SeparatorSpacingSize, TextDisplay, TextInput,
    TextInputStyle as TwilightTextInputStyle, Thumbnail, UnfurledMediaItem,
};
use twilight_model::channel::message::{
    AllowedMentions, Embed, EmojiReactionType, MentionType, MessageFlags,
};
use twilight_model::http::attachment::Attachment;
use twilight_model::id::Id;
use twilight_model::poll::{PartialPollMediaEmoji, Poll, PollAnswer, PollLayoutType, PollMedia};
use twilight_model::util::Timestamp;
use twilight_util::builder::embed::{
    EmbedAuthorBuilder, EmbedBuilder, EmbedFieldBuilder, EmbedFooterBuilder, ImageSource,
};
use twilight_util::builder::message::LabelBuilder;

pub(super) fn allowed_mentions() -> AllowedMentions {
    AllowedMentions {
        parse: vec![MentionType::Users],
        ..AllowedMentions::default()
    }
}

pub(super) fn build_attachments(payload: &MessagePayload) -> Vec<Attachment> {
    let names = if payload.layout {
        layout_file_names(&payload.attachments)
    } else {
        payload
            .attachments
            .iter()
            .map(|item| item.filename.clone())
            .collect()
    };
    payload
        .attachments
        .iter()
        .zip(names)
        .enumerate()
        .map(|(index, (item, name))| {
            Attachment::from_bytes(
                name,
                item.content.as_bytes().to_vec(),
                u64::try_from(index + 1).unwrap_or(1),
            )
        })
        .collect()
}

/// A layout shows its files by name: each needs one of its own, in the
/// characters that Discord keeps as they are.
fn layout_file_names(attachments: &[RenderedAttachment]) -> Vec<String> {
    let mut names = Vec::<String>::with_capacity(attachments.len());
    for (index, item) in attachments.iter().enumerate() {
        let mut name: String = item
            .filename
            .chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_') {
                    c
                } else {
                    '_'
                }
            })
            .collect();
        if names.contains(&name) {
            name = format!("{}-{name}", index + 1);
        }
        names.push(name);
    }
    names
}

pub(super) fn build_poll(poll: &RenderedPoll) -> Poll {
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

/// Wraps each text input in a `Label`, the layout Discord uses for modal fields.
pub(super) fn build_modal_components(inputs: &[RenderedModalInput]) -> Vec<Component> {
    inputs
        .iter()
        .map(|input| {
            LabelBuilder::new(input.label.clone(), modal_text_input(input))
                .build()
                .into()
        })
        .collect()
}

#[expect(
    deprecated,
    reason = "twilight-model 0.18 offers no way to build a TextInput without naming its deprecated \
              `label` field; it stays None because the Label component carries the text"
)]
pub(super) fn modal_text_input(input: &RenderedModalInput) -> Component {
    Component::TextInput(TextInput {
        custom_id: input.id.clone(),
        id: None,
        label: None,
        max_length: input.max_length,
        min_length: input.min_length,
        placeholder: input.placeholder.clone(),
        required: Some(input.required),
        style: match input.style {
            TextInputStyle::Short => TwilightTextInputStyle::Short,
            TextInputStyle::Paragraph => TwilightTextInputStyle::Paragraph,
        },
        value: input.value.clone(),
    })
}

/// A message in Discord's types, for every way to send or edit one.
pub(super) struct RichMessage<'a> {
    /// `None` for a layout: its content is its first component.
    pub(super) content: Option<&'a str>,
    pub(super) embeds: Vec<Embed>,
    pub(super) components: Vec<Component>,
    pub(super) layout: bool,
}

impl RichMessage<'_> {
    /// The flags every request that carries this message needs.
    pub(super) const fn flags(&self) -> MessageFlags {
        if self.layout {
            MessageFlags::IS_COMPONENTS_V2
        } else {
            MessageFlags::empty()
        }
    }

    /// Whether an edit keeps the text and embeds of the message, because it
    /// only brings buttons or menus. A layout is always replaced whole.
    pub(super) const fn keeps_body(&self) -> bool {
        !self.layout && self.content.is_none() && self.embeds.is_empty()
    }
}

pub(super) fn build_rich(payload: &MessagePayload) -> Result<RichMessage<'_>, String> {
    let embeds = payload
        .embeds
        .iter()
        .map(build_embed)
        .collect::<Result<Vec<_>, _>>()?;
    let mut components = Vec::with_capacity(payload.components.len());
    if payload.layout {
        components.extend(payload.content.as_deref().and_then(text_display));
        // Above the components, where Discord shows the files of other messages.
        components.extend(
            layout_file_names(&payload.attachments)
                .into_iter()
                .map(|name| {
                    Component::File(FileDisplay {
                        file: media(format!("attachment://{name}")),
                        id: None,
                        spoiler: None,
                    })
                }),
        );
    }
    for component in &payload.components {
        components.extend(build_component(component)?);
    }
    if payload.layout && components.is_empty() {
        return Err("a message ended up empty after replacing placeholders".to_owned());
    }
    Ok(RichMessage {
        content: payload.content.as_deref().filter(|_| !payload.layout),
        embeds,
        components,
        layout: payload.layout,
    })
}

/// The same message for one that Discord already keeps as a layout: it cannot
/// go back to a plain message.
pub(super) fn build_rich_for(
    payload: &MessagePayload,
    target_is_layout: bool,
) -> Result<RichMessage<'_>, String> {
    let mut rich = build_rich(payload)?;
    if target_is_layout && !rich.layout {
        if !rich.embeds.is_empty() {
            return Err(
                "this message was sent with layout blocks: it can only be edited with text, \
                 layout blocks, buttons and menus, not embeds"
                    .to_owned(),
            );
        }
        if let Some(text) = rich.content.take().and_then(text_display) {
            rich.components.insert(0, text);
        }
        rich.layout = true;
    }
    Ok(rich)
}

fn text_display(content: &str) -> Option<Component> {
    (!content.trim().is_empty()).then(|| {
        Component::TextDisplay(TextDisplay {
            id: None,
            content: content.to_owned(),
        })
    })
}

const fn media(url: String) -> UnfurledMediaItem {
    UnfurledMediaItem {
        url,
        proxy_url: None,
        height: None,
        width: None,
        content_type: None,
    }
}

/// The address of an image, or nothing when its variables left it empty.
fn image_media(image: &RenderedImage) -> Result<Option<UnfurledMediaItem>, String> {
    let url = image.url.trim();
    if url.is_empty() {
        return Ok(None);
    }
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err(format!(
            "`{url}` is not the address of an image: it must start with http:// or https://"
        ));
    }
    Ok(Some(media(url.to_owned())))
}

/// A component of a message, or nothing when variables left it empty.
fn build_component(component: &RenderedComponentRow) -> Result<Option<Component>, String> {
    Ok(match component {
        RenderedComponentRow::Text(content) => text_display(content),
        RenderedComponentRow::Section { content, accessory } => {
            let accessory = match accessory {
                RenderedAccessory::Image(image) => image_media(image)?.map(|media| {
                    Component::Thumbnail(Thumbnail {
                        id: None,
                        media,
                        description: image.description.clone().map(Some),
                        spoiler: Some(image.spoiler),
                    })
                }),
                RenderedAccessory::Button(button) => Some(Component::Button(build_button(button)?)),
            };
            match (text_display(content), accessory) {
                (Some(text), Some(accessory)) => Some(Component::Section(Section {
                    id: None,
                    components: vec![text],
                    accessory: Box::new(accessory),
                })),
                // Discord refuses a section with nothing on its right.
                (text, _) => text,
            }
        }
        RenderedComponentRow::Gallery(images) => {
            let mut items = Vec::with_capacity(images.len());
            for image in images {
                items.extend(image_media(image)?.map(|media| MediaGalleryItem {
                    media,
                    description: image.description.clone(),
                    spoiler: Some(image.spoiler),
                }));
            }
            (!items.is_empty()).then_some(Component::MediaGallery(MediaGallery { id: None, items }))
        }
        RenderedComponentRow::Separator { line, large } => Some(Component::Separator(Separator {
            id: None,
            divider: Some(*line),
            spacing: Some(if *large {
                SeparatorSpacingSize::Large
            } else {
                SeparatorSpacingSize::Small
            }),
        })),
        RenderedComponentRow::Container {
            color,
            spoiler,
            components,
        } => {
            let mut built = Vec::with_capacity(components.len());
            for component in components {
                built.extend(build_component(component)?);
            }
            (!built.is_empty()).then_some(Component::Container(Container {
                accent_color: color.map(Some),
                id: None,
                spoiler: Some(*spoiler),
                components: built,
            }))
        }
        RenderedComponentRow::Buttons(buttons) => Some(action_row(
            buttons
                .iter()
                .map(|button| build_button(button).map(Component::Button))
                .collect::<Result<_, _>>()?,
        )),
        RenderedComponentRow::SelectMenu {
            id,
            placeholder,
            min_values,
            max_values,
            disabled,
            options,
        } => Some(action_row(vec![Component::SelectMenu(SelectMenu {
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
        })])),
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
            Some(action_row(vec![Component::SelectMenu(SelectMenu {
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
            })]))
        }
    })
}

const fn action_row(components: Vec<Component>) -> Component {
    Component::ActionRow(ActionRow {
        id: None,
        components,
    })
}

fn build_button(button: &RenderedButton) -> Result<Button, String> {
    Ok(match button {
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
    })
}

pub(super) fn build_embed(rendered: &RenderedEmbed) -> Result<Embed, String> {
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

pub(super) fn component_emoji(emoji: &EmojiRef) -> Result<EmojiReactionType, String> {
    Ok(match emoji {
        EmojiRef::Unicode(name) => EmojiReactionType::Unicode { name: name.clone() },
        EmojiRef::Custom { name, id, animated } => EmojiReactionType::Custom {
            animated: *animated,
            id: Id::new_checked(*id).ok_or("invalid emoji ID")?,
            name: Some(name.clone()),
        },
    })
}
