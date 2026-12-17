//! Conversion of rendered messages into Discord payloads: embeds, components,
//! polls, attachments and modal fields.

use std::collections::{HashMap, HashSet};

use disblock_program::{
    AttachmentContent, Bilingual, ButtonStyle, CANVAS_EXTENSION, CanvasCall, ChannelFilter,
    EmojiRef, EntitySelectKind, French, MAX_ATTACHMENTS, MessagePayload, RenderedAccessory,
    RenderedAttachment, RenderedButton, RenderedComponentRow, RenderedEmbed, RenderedImage,
    RenderedModalInput, RenderedPoll, StepError, TextInputStyle, media_id,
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
use uuid::Uuid;

use crate::BotContext;
use crate::canvas::{self, ImageFormat};
use crate::pictures::{Pictures, cloud_id};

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
    /// The file of each image of the Cloud that the message shows.
    cloud: HashMap<Uuid, String>,
    _memory: Option<canvas::Reservation>,
}

impl MessageFiles {
    /// The files `bot` sends with a message.
    pub async fn of(bot: &BotContext, message: &MessagePayload) -> Result<Self, Bilingual> {
        Self::build(&bot.pictures, bot.id, message).await
    }

    /// Draws the canvases among the files of a message, and adds the images of
    /// the Cloud it shows: Discord only gets them this way, since they have no
    /// public address.
    pub async fn build(
        pictures: &Pictures,
        bot_id: Uuid,
        payload: &MessagePayload,
    ) -> Result<Self, Bilingual> {
        let attachments = &payload.attachments;
        let shown = payload.cloud_images();
        let images = shown
            .iter()
            .filter_map(|url| cloud_id(url))
            .collect::<HashSet<_>>()
            .len();
        // Compiling counts those written in the program; variables can add more.
        if images > 0 && attachments.len() + images > MAX_ATTACHMENTS {
            return Err(StepError::TooManyMessageFiles.bilingual());
        }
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
                    .map_err(|error| error.bilingual())?,
            ),
        };
        let mut files = Self {
            attachments: Vec::with_capacity(attachments.len() + images),
            ..Self::default()
        };
        let mut drawn_bytes = 0;
        for ((id, item), mut filename) in (1..).zip(attachments).zip(file_names(payload)) {
            let bytes = match &item.content {
                AttachmentContent::Text(text) => text.as_bytes().to_vec(),
                AttachmentContent::Canvas(call) => {
                    let drawn = canvas::draw(pictures, bot_id, call)
                        .await
                        .map_err(|error| error.bilingual())?;
                    if drawn.format == ImageFormat::Jpeg {
                        let renamed = jpeg_name(&filename);
                        files.renamed.push((filename, renamed.clone()));
                        filename = renamed;
                    }
                    drawn_bytes += drawn.bytes.len();
                    drawn.bytes
                }
            };
            files
                .attachments
                .push(Attachment::from_bytes(filename, bytes, id));
        }
        let cloud = pictures.load_cloud(bot_id, shown.into_iter()).await;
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

    /// The name a file of the message is sent under.
    fn sent_name<'a>(&'a self, name: &'a str) -> &'a str {
        self.renamed
            .iter()
            .find(|(original, _)| original == name)
            .map_or(name, |(_, renamed)| renamed)
    }

    /// Where an embed finds an image: on the web, or among these files. `None`
    /// for an image of the Cloud that could not be loaded: the embed is sent
    /// without it.
    fn image_source(&self, url: &str, place: EmbedImage) -> Result<Option<ImageSource>, Bilingual> {
        let file =
            |name: &str| ImageSource::attachment(name).map_err(|error| place.invalid(&error));
        if let Some(id) = cloud_id(url) {
            return self.cloud.get(&id).map(|name| file(name)).transpose();
        }
        if let Some(name) = url.strip_prefix(ATTACHMENT_SCHEME) {
            return file(self.sent_name(name)).map(Some);
        }
        ImageSource::url(url)
            .map(Some)
            .map_err(|error| place.invalid(&error))
    }
}

/// Where an embed shows an image.
#[derive(Clone, Copy)]
enum EmbedImage {
    AuthorIcon,
    FooterIcon,
    Thumbnail,
    Image,
}

impl EmbedImage {
    fn invalid(self, error: &dyn std::error::Error) -> Bilingual {
        match self {
            Self::AuthorIcon => Bilingual::new(
                format!("invalid author icon URL: {error}"),
                format!("URL de l'icône de l'auteur non valide : {error}"),
            ),
            Self::FooterIcon => Bilingual::new(
                format!("invalid footer icon URL: {error}"),
                format!("URL de l'icône du pied de page non valide : {error}"),
            ),
            Self::Thumbnail => Bilingual::new(
                format!("invalid thumbnail URL: {error}"),
                format!("URL de la petite image non valide : {error}"),
            ),
            Self::Image => Bilingual::new(
                format!("invalid image URL: {error}"),
                format!("URL de l'image non valide : {error}"),
            ),
        }
    }
}

fn jpeg_name(filename: &str) -> String {
    let stem = filename.strip_suffix(CANVAS_EXTENSION).unwrap_or(filename);
    format!("{stem}.jpg")
}

/// The name each file is sent under.
fn file_names(payload: &MessagePayload) -> Vec<String> {
    if payload.layout {
        layout_file_names(&payload.attachments)
    } else {
        payload
            .attachments
            .iter()
            .map(|item| item.filename.clone())
            .collect()
    }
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

pub(super) fn build_rich<'a>(
    payload: &'a MessagePayload,
    files: &MessageFiles,
) -> Result<RichMessage<'a>, Bilingual> {
    let embeds = build_embeds(&payload.embeds, files)?;
    let mut components = Vec::with_capacity(payload.components.len());
    if payload.layout {
        components.extend(payload.content.as_deref().and_then(text_display));
        // Above the components, where Discord shows the files of other messages.
        components.extend(
            layout_file_names(&payload.attachments)
                .into_iter()
                .zip(&payload.attachments)
                .map(|(name, item)| {
                    let file = media(format!("{ATTACHMENT_SCHEME}{}", files.sent_name(&name)));
                    match item.content {
                        AttachmentContent::Text(_) => Component::File(FileDisplay {
                            file,
                            id: None,
                            spoiler: None,
                        }),
                        AttachmentContent::Canvas(_) => Component::MediaGallery(MediaGallery {
                            id: None,
                            items: vec![MediaGalleryItem {
                                media: file,
                                description: None,
                                spoiler: None,
                            }],
                        }),
                    }
                }),
        );
    }
    for component in &payload.components {
        components.extend(build_component(component, files)?);
    }
    if payload.layout && components.is_empty() {
        return Err(Bilingual::new(
            "a message ended up empty after replacing placeholders",
            "un message est vide une fois ses variables remplacées",
        ));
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
pub(super) fn build_rich_for<'a>(
    payload: &'a MessagePayload,
    target_is_layout: bool,
    files: &MessageFiles,
) -> Result<RichMessage<'a>, Bilingual> {
    let mut rich = build_rich(payload, files)?;
    if target_is_layout && !rich.layout {
        if !rich.embeds.is_empty() {
            return Err(Bilingual::new(
                "this message was sent with layout blocks: it can only be edited with text, \
                 layout blocks, buttons and menus, not embeds",
                "ce message a été envoyé avec des blocs de mise en page : il ne peut être modifié \
                 qu'avec du texte, des blocs de mise en page, des boutons et des menus, pas des embeds",
            ));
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

/// The address of an image, or nothing when its variables left it empty or when
/// it is an image of the Cloud that could not be loaded.
fn image_media(
    image: &RenderedImage,
    files: &MessageFiles,
) -> Result<Option<UnfurledMediaItem>, Bilingual> {
    let url = image.url.trim();
    if url.is_empty() {
        return Ok(None);
    }
    if media_id(url).is_some() {
        return Ok(image
            .cloud_image()
            .and_then(cloud_id)
            .and_then(|id| files.cloud.get(&id))
            .map(|name| media(format!("{ATTACHMENT_SCHEME}{name}"))));
    }
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err(Bilingual::new(
            format!(
                "`{url}` is not the address of an image: it must start with http:// or https://"
            ),
            format!(
                "`{url}` n'est pas l'adresse d'une image : elle doit commencer par http:// ou https://"
            ),
        ));
    }
    Ok(Some(media(url.to_owned())))
}

/// A component of a message, or nothing when variables left it empty.
fn build_component(
    component: &RenderedComponentRow,
    files: &MessageFiles,
) -> Result<Option<Component>, Bilingual> {
    Ok(match component {
        RenderedComponentRow::Text(content) => text_display(content),
        RenderedComponentRow::Section { content, accessory } => {
            let accessory = match accessory {
                RenderedAccessory::Image(image) => image_media(image, files)?.map(|media| {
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
                items.extend(image_media(image, files)?.map(|media| MediaGalleryItem {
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
                built.extend(build_component(component, files)?);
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
                    .collect::<Result<Vec<_>, Bilingual>>()?,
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

fn build_button(button: &RenderedButton) -> Result<Button, Bilingual> {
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

/// The embeds of a message. One that only showed an image that could not be
/// loaded is left out: Discord refuses an empty embed.
pub(super) fn build_embeds(
    embeds: &[RenderedEmbed],
    files: &MessageFiles,
) -> Result<Vec<Embed>, Bilingual> {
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

fn build_embed(rendered: &RenderedEmbed, files: &MessageFiles) -> Result<Embed, Bilingual> {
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
            && let Some(icon) = files.image_source(icon_url, EmbedImage::AuthorIcon)?
        {
            author_builder = author_builder.icon_url(icon);
        }
        builder = builder.author(author_builder);
    }
    if let Some(footer) = &rendered.footer {
        let mut footer_builder = EmbedFooterBuilder::new(&footer.text);
        if let Some(icon_url) = &footer.icon_url
            && let Some(icon) = files.image_source(icon_url, EmbedImage::FooterIcon)?
        {
            footer_builder = footer_builder.icon_url(icon);
        }
        builder = builder.footer(footer_builder);
    }
    if let Some(thumbnail_url) = &rendered.thumbnail_url
        && let Some(thumbnail) = files.image_source(thumbnail_url, EmbedImage::Thumbnail)?
    {
        builder = builder.thumbnail(thumbnail);
    }
    if let Some(image_url) = &rendered.image_url
        && let Some(image) = files.image_source(image_url, EmbedImage::Image)?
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_message_follows_a_renamed_canvas() {
        let files = MessageFiles {
            renamed: vec![("rank.webp".to_owned(), jpeg_name("rank.webp"))],
            ..MessageFiles::default()
        };
        let payload = MessagePayload {
            embeds: [
                "attachment://rank.webp",
                "attachment://other.webp",
                "https://example.com/rank.webp",
            ]
            .map(|url| RenderedEmbed {
                title: Some("Rank".to_owned()),
                image_url: Some(url.to_owned()),
                ..RenderedEmbed::default()
            })
            .into(),
            ..MessagePayload::default()
        };
        let urls: Vec<_> = build_rich(&payload, &files)
            .expect("a valid message")
            .embeds
            .into_iter()
            .map(|embed| embed.image.map(|image| image.url))
            .collect();
        assert_eq!(
            urls,
            [
                Some("attachment://rank.jpg".to_owned()),
                Some("attachment://other.webp".to_owned()),
                Some("https://example.com/rank.webp".to_owned()),
            ]
        );
        assert_eq!(files.sent_name("rank.webp"), "rank.jpg");
    }
}
