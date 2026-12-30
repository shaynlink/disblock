//! Conversion of rendered messages into Discord payloads: embeds, components,
//! polls, attachments and modal fields.

use disblock_program::{
    AttachmentContent, Bilingual, ButtonStyle, CANVAS_EXTENSION, CanvasCall, ChannelFilter,
    EmojiRef, EntitySelectKind, French, MessagePayload, RenderedAttachment, RenderedButton,
    RenderedComponentRow, RenderedEmbed, RenderedModalInput, RenderedPoll, TextInputStyle,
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

use crate::runtime::canvas::{self, ImageFormat};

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
    _memory: Option<canvas::Reservation>,
}

impl MessageFiles {
    /// Draws the canvases among the files, with `client` loading their images.
    pub async fn build(
        client: &reqwest::Client,
        attachments: &[RenderedAttachment],
    ) -> Result<Self, Bilingual> {
        let canvases: Vec<&CanvasCall> = attachments
            .iter()
            .filter_map(|item| match &item.content {
                AttachmentContent::Canvas(call) => Some(call),
                AttachmentContent::Text(_) => None,
            })
            .collect();
        let mut memory = match canvases.as_slice() {
            [] => None,
            canvases => Some(
                canvas::Reservation::new(canvases)
                    .await
                    .map_err(|error| error.bilingual())?,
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
                    let drawn = canvas::draw(client, call)
                        .await
                        .map_err(|error| error.bilingual())?;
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
        if let Some(memory) = &mut memory {
            // Twilight copies the files in the body of its request.
            memory.shrink_to(2 * drawn_bytes);
        }
        files._memory = memory;
        Ok(files)
    }

    /// Makes the embeds show the canvases under the name they were given.
    pub fn name_in(&self, embeds: &mut [Embed]) {
        for image in embeds.iter_mut().filter_map(|embed| embed.image.as_mut()) {
            let shown = image.url.strip_prefix(ATTACHMENT_SCHEME);
            let renamed = self
                .renamed
                .iter()
                .find(|(name, _)| shown == Some(name.as_str()));
            if let Some((_, name)) = renamed {
                image.url = format!("{ATTACHMENT_SCHEME}{name}");
            }
        }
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
) -> Result<(Vec<Embed>, Vec<Component>), Bilingual> {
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

/// An image on the web, or a file of the message itself.
fn image_source(url: &str) -> Result<ImageSource, Box<dyn std::error::Error>> {
    match url.strip_prefix(ATTACHMENT_SCHEME) {
        Some(filename) => Ok(ImageSource::attachment(filename)?),
        None => Ok(ImageSource::url(url)?),
    }
}

pub(super) fn build_embed(rendered: &RenderedEmbed) -> Result<Embed, Bilingual> {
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
            author_builder =
                author_builder.icon_url(ImageSource::url(icon_url).map_err(|error| {
                    Bilingual::new(
                        format!("invalid author icon URL: {error}"),
                        format!("URL de l'icône de l'auteur non valide : {error}"),
                    )
                })?);
        }
        builder = builder.author(author_builder);
    }
    if let Some(footer) = &rendered.footer {
        let mut footer_builder = EmbedFooterBuilder::new(&footer.text);
        if let Some(icon_url) = &footer.icon_url {
            footer_builder =
                footer_builder.icon_url(ImageSource::url(icon_url).map_err(|error| {
                    Bilingual::new(
                        format!("invalid footer icon URL: {error}"),
                        format!("URL de l'icône du pied de page non valide : {error}"),
                    )
                })?);
        }
        builder = builder.footer(footer_builder);
    }
    if let Some(thumbnail_url) = &rendered.thumbnail_url {
        builder = builder.thumbnail(ImageSource::url(thumbnail_url).map_err(|error| {
            Bilingual::new(
                format!("invalid thumbnail URL: {error}"),
                format!("URL de la petite image non valide : {error}"),
            )
        })?);
    }
    if let Some(image_url) = &rendered.image_url {
        builder = builder.image(image_source(image_url).map_err(|error| {
            Bilingual::new(
                format!("invalid image URL: {error}"),
                format!("URL de l'image non valide : {error}"),
            )
        })?);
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
        .map_err(|error| {
            Bilingual::new(
                format!("invalid embed: {error}"),
                format!("embed non valide : {error}"),
            )
        })
        .map(EmbedBuilder::build)
}

pub(super) fn component_emoji(emoji: &EmojiRef) -> Result<EmojiReactionType, Bilingual> {
    Ok(match emoji {
        EmojiRef::Unicode(name) => EmojiReactionType::Unicode { name: name.clone() },
        EmojiRef::Custom { name, id, animated } => EmojiReactionType::Custom {
            animated: *animated,
            id: Id::new_checked(*id)
                .ok_or_else(|| Bilingual::new("invalid emoji ID", "ID d'emoji non valide"))?,
            name: Some(name.clone()),
        },
    })
}

pub(super) fn build_component_row(row: &RenderedComponentRow) -> Result<Component, Bilingual> {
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
            .collect::<Result<Vec<_>, Bilingual>>()?,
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
                    .collect::<Result<Vec<_>, Bilingual>>()?,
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
            build_embed(&rendered).expect("a valid embed")
        };
        let mut embeds = [
            embed("attachment://rank.webp"),
            embed("attachment://other.webp"),
            embed("https://example.com/rank.webp"),
        ];
        files.name_in(&mut embeds);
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
