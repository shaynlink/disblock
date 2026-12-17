//! Conversion of rendered messages into Discord payloads: embeds, components,
//! polls, attachments and modal fields.

use std::collections::{HashMap, HashSet};

use disblock_program::{
    AttachmentContent, ButtonStyle, CANVAS_EXTENSION, CanvasCall, ChannelFilter, EmojiRef,
    EntitySelectKind, MessagePayload, RenderedAttachment, RenderedButton, RenderedComponentRow,
    RenderedEmbed, RenderedModalInput, RenderedPoll, TextInputStyle,
};
use time::OffsetDateTime;
use twilight_model::channel::ChannelType;
use twilight_model::channel::message::component::{
    ActionRow, Button, ButtonStyle as TwilightButtonStyle, Component, SelectMenu, SelectMenuOption,
    SelectMenuType, TextInput, TextInputStyle as TwilightTextInputStyle,
};
use twilight_model::channel::message::{AllowedMentions, Embed, EmojiReactionType, MentionType};
use twilight_model::http::attachment::Attachment;
use twilight_model::id::Id;
use twilight_model::poll::{PartialPollMediaEmoji, Poll, PollAnswer, PollLayoutType, PollMedia};
use twilight_model::util::Timestamp;
use twilight_util::builder::embed::{
    EmbedAuthorBuilder, EmbedBuilder, EmbedFieldBuilder, EmbedFooterBuilder, ImageSource,
};
use twilight_util::builder::message::LabelBuilder;
use uuid::Uuid;

use crate::runtime::BotContext;
use crate::runtime::canvas::{self, ImageFormat};
use crate::runtime::pictures::{Pictures, cloud_id};

const ATTACHMENT_SCHEME: &str = "attachment://";

pub(super) fn allowed_mentions() -> AllowedMentions {
    AllowedMentions {
        parse: vec![MentionType::Users],
        ..AllowedMentions::default()
    }
}

/// The files of a message, ready to be sent. Keep them until it is: those
/// drawn count in the memory every bot shares.
#[derive(Default)]
pub(super) struct MessageFiles {
    pub attachments: Vec<Attachment>,
    /// Canvases saved in another format than their name said, with the name
    /// they got.
    renamed: Vec<(String, String)>,
    /// The file of each image of the Cloud that the embeds show.
    cloud: HashMap<Uuid, String>,
    _memory: Option<canvas::Reservation>,
}

impl MessageFiles {
    /// The files `bot` sends with a message.
    pub async fn of(bot: &BotContext, message: &MessagePayload) -> Result<Self, String> {
        Self::build(&bot.pictures, bot.id, &message.attachments, &message.embeds).await
    }

    /// Draws the canvases among the files of a message, and adds the images of
    /// the Cloud its embeds show: Discord only gets them this way, since they
    /// have no public address.
    pub async fn build(
        pictures: &Pictures,
        bot_id: Uuid,
        attachments: &[RenderedAttachment],
        embeds: &[RenderedEmbed],
    ) -> Result<Self, String> {
        let shown = || embeds.iter().flat_map(RenderedEmbed::images);
        let images = shown().filter_map(cloud_id).collect::<HashSet<_>>().len();
        let canvases: Vec<&CanvasCall> = attachments
            .iter()
            .filter_map(|item| match &item.content {
                AttachmentContent::Canvas(call) => Some(call),
                AttachmentContent::Text(_) => None,
            })
            .collect();
        let mut memory = match canvases.as_slice() {
            [] if images == 0 => None,
            canvases => Some(
                canvas::Reservation::new(canvases, images)
                    .await
                    .map_err(|error| error.to_string())?,
            ),
        };
        let mut files = Self {
            attachments: Vec::with_capacity(attachments.len()),
            ..Self::default()
        };
        let mut drawn_bytes = 0;
        for (id, item) in (1..).zip(attachments) {
            let mut filename = item.filename.clone();
            let bytes = match &item.content {
                AttachmentContent::Text(text) => text.as_bytes().to_vec(),
                AttachmentContent::Canvas(call) => {
                    let drawn = canvas::draw(pictures, bot_id, call)
                        .await
                        .map_err(|error| error.to_string())?;
                    if drawn.format == ImageFormat::Jpeg {
                        filename = jpeg_name(&filename);
                        files
                            .renamed
                            .push((item.filename.clone(), filename.clone()));
                    }
                    drawn_bytes += drawn.bytes.len();
                    drawn.bytes
                }
            };
            files
                .attachments
                .push(Attachment::from_bytes(filename, bytes, id));
        }
        let cloud = pictures.load_cloud(bot_id, shown()).await;
        for (id, (media_id, image)) in (attachments.len() as u64 + 1..).zip(cloud) {
            let filename = format!("image-{media_id}.{}", image.extension);
            drawn_bytes += image.bytes.len();
            files.attachments.push(Attachment::from_bytes(
                filename.clone(),
                image.bytes.to_vec(),
                id,
            ));
            files.cloud.insert(media_id, filename);
        }
        if let Some(memory) = &mut memory {
            // Twilight copies the files in the body of its request.
            memory.shrink_to(2 * drawn_bytes);
        }
        files._memory = memory;
        Ok(files)
    }

    /// Where an embed finds an image: on the web, or among these files under
    /// the name it got. `None` for an image of the Cloud that could not be
    /// loaded: the embed is sent without it.
    fn image_source(&self, url: &str) -> Result<Option<ImageSource>, String> {
        let invalid = |error: &dyn std::error::Error| format!("invalid image URL: {error}");
        let file = |name: &str| ImageSource::attachment(name).map_err(|error| invalid(&error));
        if let Some(id) = cloud_id(url) {
            return self.cloud.get(&id).map(|name| file(name)).transpose();
        }
        if let Some(name) = url.strip_prefix(ATTACHMENT_SCHEME) {
            let renamed = self.renamed.iter().find(|(original, _)| original == name);
            return file(renamed.map_or(name, |(_, renamed)| renamed)).map(Some);
        }
        ImageSource::url(url)
            .map(Some)
            .map_err(|error| invalid(&error))
    }
}

fn jpeg_name(filename: &str) -> String {
    let stem = filename.strip_suffix(CANVAS_EXTENSION).unwrap_or(filename);
    format!("{stem}.jpg")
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

pub(super) fn build_rich(
    payload: &MessagePayload,
    files: &MessageFiles,
) -> Result<(Vec<Embed>, Vec<Component>), String> {
    let embeds = build_embeds(&payload.embeds, files)?;
    let components = payload
        .components
        .iter()
        .map(build_component_row)
        .collect::<Result<Vec<_>, _>>()?;
    Ok((embeds, components))
}

/// The embeds of a message. One that only showed an image that could not be
/// loaded is left out: Discord refuses an empty embed.
pub(super) fn build_embeds(
    embeds: &[RenderedEmbed],
    files: &MessageFiles,
) -> Result<Vec<Embed>, String> {
    let mut built = Vec::with_capacity(embeds.len());
    for rendered in embeds {
        let embed = build_embed(rendered, files)?;
        let is_empty = embed.title.is_none()
            && embed.description.is_none()
            && embed.author.is_none()
            && embed.footer.is_none()
            && embed.image.is_none()
            && embed.thumbnail.is_none()
            && embed.fields.is_empty();
        if !is_empty {
            built.push(embed);
        }
    }
    Ok(built)
}

fn build_embed(rendered: &RenderedEmbed, files: &MessageFiles) -> Result<Embed, String> {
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
        if let Some(icon_url) = &author.icon_url
            && let Some(icon) = files.image_source(icon_url)?
        {
            author_builder = author_builder.icon_url(icon);
        }
        builder = builder.author(author_builder);
    }
    if let Some(footer) = &rendered.footer {
        let mut footer_builder = EmbedFooterBuilder::new(&footer.text);
        if let Some(icon_url) = &footer.icon_url
            && let Some(icon) = files.image_source(icon_url)?
        {
            footer_builder = footer_builder.icon_url(icon);
        }
        builder = builder.footer(footer_builder);
    }
    if let Some(thumbnail_url) = &rendered.thumbnail_url
        && let Some(thumbnail) = files.image_source(thumbnail_url)?
    {
        builder = builder.thumbnail(thumbnail);
    }
    if let Some(image_url) = &rendered.image_url
        && let Some(image) = files.image_source(image_url)?
    {
        builder = builder.image(image);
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

pub(super) fn build_component_row(row: &RenderedComponentRow) -> Result<Component, String> {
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embeds_follow_a_renamed_canvas() {
        let files = MessageFiles {
            renamed: vec![("rank.webp".to_owned(), jpeg_name("rank.webp"))],
            ..MessageFiles::default()
        };
        let embed = |url: &str| {
            let rendered = RenderedEmbed {
                title: Some("Rank".to_owned()),
                image_url: Some(url.to_owned()),
                ..RenderedEmbed::default()
            };
            build_embed(&rendered, &files).expect("a valid embed")
        };
        let embeds = [
            embed("attachment://rank.webp"),
            embed("attachment://other.webp"),
            embed("https://example.com/rank.webp"),
        ];
        let urls = embeds.map(|embed| embed.image.map(|image| image.url));
        assert_eq!(
            urls,
            [
                Some("attachment://rank.jpg".to_owned()),
                Some("attachment://other.webp".to_owned()),
                Some("https://example.com/rank.webp".to_owned()),
            ]
        );
    }
}
