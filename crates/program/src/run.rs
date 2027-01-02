use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::Arc;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use regex::Regex;
use rust_decimal::Decimal;
use sha2::{Digest as _, Sha256};
use thiserror::Error;

use crate::canvas::CanvasCall;
use crate::compile::{
    AutocompleteEntry, Calc, CalendarSpec, CompiledHandler, CompiledProgram, HttpBody,
    MAX_AUTOMOD_CUSTOM_MESSAGE_LEN, MAX_AUTOMOD_RULE_NAME_LEN, MAX_BUTTON_LABEL_LEN,
    MAX_CHANNEL_NAME_LEN, MAX_CHANNEL_TOPIC_LEN, MAX_CHOICE_NAME_LEN, MAX_CHOICES,
    MAX_COOLDOWN_SECONDS, MAX_DEBUG_LOG_LEN, MAX_EMBED_DESCRIPTION_LEN, MAX_EMBED_TITLE_LEN,
    MAX_EMBED_TOTAL_LEN, MAX_EVENT_DESCRIPTION_LEN, MAX_EVENT_LOCATION_LEN, MAX_EVENT_NAME_LEN,
    MAX_GUILD_NAME_LEN, MAX_HTTP_BODY_LEN, MAX_HTTP_QUERY_VALUE_LEN, MAX_HTTP_REQUESTS_PER_RUN,
    MAX_LAYOUT_TEXT_LEN, MAX_LIST_ITEMS, MAX_MODAL_TITLE_LEN, MAX_MUTEX_TTL_SECONDS,
    MAX_NICKNAME_LEN, MAX_REPEAT_COUNT, MAX_ROLE_NAME_LEN, MAX_RUN_WORK, MAX_STAGE_TOPIC_LEN,
    MAX_TEMPORARY_MESSAGE_SECONDS, MAX_THREAD_NAME_LEN, MAX_VARIABLE_TTL_SECONDS, MAX_WAIT_SECONDS,
    MAX_WARNINGS_PER_MEMBER, MAX_WEBHOOK_NAME_LEN, OptionPath, Step, VoiceMatcher,
    validate_choice_value,
};
use crate::media::media_id;
use crate::model::{
    ButtonStyle, ChannelFilter, ChannelPermissionPreset, CompareOp, DiscordReadKind,
    EntitySelectKind, ExpressionEventKind, GuildChannelKind, HttpAuth, HttpMethod, HttpPagination,
    HttpRetryPolicy, MathOp, MentionKind, PermissionTargetKind, RoleChangeAction, ScheduleUnit,
    ScheduledEventKind, Scope, StageEventKind, TargetField, TextInputStyle, TextTransformOp,
    VoiceModAction,
};
use crate::resume::PausedRun;
use crate::template::{
    Context, MAX_MESSAGE_LEN, current_unix_seconds, discord_snowflake_timestamp,
};
use crate::value::Value;

use self::addresses::{url_parameter, url_part};
use self::dates::{
    date_boundary, date_boundary_in_timezone, date_part, date_part_in_timezone, date_unit_seconds,
    format_timestamp, format_timestamp_at_offset, format_timestamp_in_timezone,
    parse_iso_timestamp, timestamp_from_parts, timestamp_from_parts_in_timezone,
    timestamp_style_code, timestamp_value, validate_timestamp,
};
use self::encoding::{convert_base, decode_text, encode_text};
use self::hashing::{hash_text, sign_text};
use self::html::{decode_html, escape_html, html_to_markdown, markdown_to_html, strip_html};
use self::naming::{camel_case, kebab_case, remove_accents, slug, snake_case};
use self::text::{
    between, capitalize, escape_markdown, escape_mentions, is_email, is_http_url,
    is_raw_snowflake_id, parse_snowflake_or_mention, redact_server_templates, replace_many,
    sanitize_text, strip_markdown, strip_mentions, title_case, url_decode, url_encode,
};
use self::values::{
    compare, decimal, format_number, generate_uuid_v4, item_matches, join_list, json_path, math,
    native_index, native_list, native_object, number, number_binary, number_unary, parse_csv,
    scoreboard, split_list, stringify_csv, value_length, value_type_name, variable_name,
};

mod addresses;
mod dates;
mod encoding;
mod entities;
mod french;
mod hashing;
mod html;
mod naming;

pub(crate) use self::dates::is_known_timezone;
mod render;
mod text;
mod values;
mod warnings;

pub use self::warnings::{Warning, WarningWrite};

pub(crate) use self::text::truncate_chars;

/// Effects one run may perform, so a handler cannot flood a server.
/// What a check without its own message fails with.
const ASSERTION_FAILED: &str = "Assertion failed";
/// What an "error" block without its own message throws.
const THROWN: &str = "Error thrown by flow";
const MAX_EFFECTS: usize = 50;
/// What a block that replaces text returns at most: the longest text an embed shows.
const MAX_REPLACED_LEN: usize = MAX_EMBED_DESCRIPTION_LEN;
/// Total waiting in one run. Discord accepts answers to a slash command for
/// 15 minutes.
const MAX_TOTAL_WAIT_SECONDS: u32 = 2 * MAX_WAIT_SECONDS;
const MAX_CUSTOM_EVENT_DEPTH: u8 = 8;
/// Bytes a run may store for the work of one step.
const BYTES_PER_WORK: usize = 1_000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EmojiRef {
    Unicode(String),
    Custom {
        name: String,
        id: u64,
        animated: bool,
    },
}

/// Emoji on a gateway reaction event, without allocating.
#[derive(Debug, Clone, Copy)]
pub enum EventEmoji<'a> {
    Unicode(&'a str),
    Custom { id: u64 },
}

/// A Discord event, reduced to what programs can react to.
#[derive(Debug, Clone, Copy)]
pub enum EventKind<'a> {
    SlashCommand {
        name: &'a str,
    },
    SlashSubcommand {
        command: &'a str,
        group: Option<&'a str>,
        subcommand: &'a str,
    },
    UserCommand {
        name: &'a str,
    },
    MessageCommand {
        name: &'a str,
    },
    ModalSubmit {
        id: &'a str,
    },
    MemberJoin,
    MemberLeave,
    MemberUpdate,
    MemberBan,
    MemberUnban,
    /// A gateway message-create event. It matches both content-pattern and unfiltered handlers.
    Message {
        content: &'a str,
    },
    MessageEdit,
    MessageDelete,
    ReactionAdd {
        emoji: EventEmoji<'a>,
        message_id: u64,
    },
    ReactionRemove {
        emoji: EventEmoji<'a>,
        message_id: u64,
    },
    ThreadCreate,
    ChannelCreate,
    ChannelUpdate,
    ChannelDelete,
    RoleCreate,
    RoleUpdate,
    RoleDelete,
    InviteCreate,
    InviteDelete,
    GuildScheduledEvent {
        kind: ScheduledEventKind,
    },
    AuditLogEntryCreate,
    StageInstanceEvent {
        kind: StageEventKind,
    },
    WebhooksUpdate,
    GuildExpressionsUpdate {
        kind: ExpressionEventKind,
    },
    AutoModExecution {
        rule_id: u64,
    },
    PollVoteAdd,
    PollVoteRemove,
    VoiceStateUpdate,
    /// `moved` when the member comes from another channel.
    VoiceJoin {
        channel_id: u64,
        moved: bool,
    },
    /// `moved` when the member goes to another channel.
    VoiceLeave {
        channel_id: u64,
        moved: bool,
    },
    /// The channel is the one the member goes to.
    VoiceMove {
        channel_id: u64,
    },
    ButtonClick {
        id: &'a str,
    },
    SelectMenu {
        id: &'a str,
    },
    Schedule {
        interval: u32,
        unit: ScheduleUnit,
    },
    AtTime {
        timestamp: i64,
    },
    Calendar(&'a CalendarSpec),
    RssItem {
        url: &'a str,
        payload: &'a Value,
    },
    CustomEvent {
        name: &'a str,
        payload: &'a Value,
    },
    /// A run of another handler failed; the context is the one of its event.
    OnError,
    Webhook {
        name: &'a str,
    },
}

#[derive(Debug, Clone)]
pub struct Event<'a> {
    pub kind: EventKind<'a>,
    pub context: Context<'a>,
}

impl Event<'_> {
    /// What a custom event was sent with.
    #[must_use]
    pub const fn payload(&self) -> Option<&Value> {
        match self.kind {
            EventKind::RssItem { payload, .. } | EventKind::CustomEvent { payload, .. } => {
                Some(payload)
            }
            _ => None,
        }
    }
}

/// Persistent variables, loaded before a run.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SavedVariables {
    pub bot: HashMap<String, Value>,
    pub guild: HashMap<String, Value>,
    pub channel: HashMap<String, Value>,
    pub member: HashMap<String, Value>,
    pub user: HashMap<String, Value>,
    pub message: HashMap<String, Value>,
    /// Legacy programs use `server`; it resolves to the same persisted guild scope.
    pub server: HashMap<String, Value>,
    /// Warnings of the members the event names, by number: a member without any has an
    /// empty list, and a member that is not there was not loaded.
    pub warnings: BTreeMap<u64, Vec<Warning>>,
}

/// Source of randomness, injected so runs can be replayed in tests.
pub trait Random {
    /// A number between `min` and `max`, both included, with `min <= max`.
    fn between(&mut self, min: i64, max: i64) -> i64;
}

/// A rich message ready to send to Discord, with templates rendered.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct MessagePayload {
    pub content: Option<String>,
    pub embeds: Vec<RenderedEmbed>,
    pub components: Vec<RenderedComponentRow>,
    pub poll: Option<RenderedPoll>,
    pub attachments: Vec<RenderedAttachment>,
    /// Discord shows the components in order, `content` first, and refuses
    /// embeds and polls.
    pub layout: bool,
}

impl MessagePayload {
    #[must_use]
    pub fn text(content: impl Into<String>) -> Self {
        Self {
            content: Some(content.into()),
            ..Self::default()
        }
    }

    /// The addresses of the images of the Cloud it shows, `media:<id>`. The
    /// same image can come several times.
    #[must_use]
    pub fn cloud_images(&self) -> Vec<&str> {
        let mut images: Vec<&str> = self
            .embeds
            .iter()
            .flat_map(RenderedEmbed::images)
            .filter(|url| media_id(url).is_some())
            .collect();
        for component in &self.components {
            component.collect_cloud_images(&mut images);
        }
        images
    }

    /// The compute units its canvases add to a run.
    fn extra_units(&self) -> i32 {
        self.attachments
            .iter()
            .map(|attachment| match &attachment.content {
                AttachmentContent::Canvas(call) => call.canvas.extra_units(),
                AttachmentContent::Text(_) => 0,
            })
            .sum()
    }

    /// Whether it is sent with files: its own, or images of the Cloud.
    #[must_use]
    pub fn has_files(&self) -> bool {
        !self.attachments.is_empty() || !self.cloud_images().is_empty()
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RenderedPoll {
    pub question: String,
    pub answers: Vec<RenderedPollAnswer>,
    pub duration_hours: u32,
    pub allow_multiselect: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RenderedPollAnswer {
    pub text: String,
    pub emoji: Option<EmojiRef>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RenderedAttachment {
    pub filename: String,
    pub content: AttachmentContent,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AttachmentContent {
    Text(String),
    /// An image to draw.
    Canvas(CanvasCall),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RenderedModalInput {
    pub id: String,
    pub label: String,
    pub style: TextInputStyle,
    pub placeholder: Option<String>,
    pub required: bool,
    pub min_length: Option<u16>,
    pub max_length: Option<u16>,
    pub value: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RenderedEmbed {
    pub title: Option<String>,
    pub url: Option<String>,
    pub description: Option<String>,
    pub color: Option<u32>,
    pub author: Option<RenderedEmbedAuthor>,
    pub footer: Option<RenderedEmbedFooter>,
    pub thumbnail_url: Option<String>,
    pub image_url: Option<String>,
    pub fields: Vec<RenderedEmbedField>,
    pub timestamp: bool,
}

impl RenderedEmbed {
    /// The addresses of the images it shows.
    pub fn images(&self) -> impl Iterator<Item = &str> {
        [
            self.image_url.as_deref(),
            self.thumbnail_url.as_deref(),
            self.author.as_ref().and_then(|it| it.icon_url.as_deref()),
            self.footer.as_ref().and_then(|it| it.icon_url.as_deref()),
        ]
        .into_iter()
        .flatten()
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RenderedEmbedAuthor {
    pub name: String,
    pub url: Option<String>,
    pub icon_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RenderedEmbedFooter {
    pub text: String,
    pub icon_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RenderedEmbedField {
    pub name: String,
    pub value: String,
    pub inline: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RenderedComponentRow {
    Text(String),
    Section {
        content: String,
        accessory: RenderedAccessory,
    },
    Gallery(Vec<RenderedImage>),
    Separator {
        line: bool,
        large: bool,
    },
    Container {
        color: Option<u32>,
        spoiler: bool,
        components: Vec<RenderedComponentRow>,
    },
    Buttons(Vec<RenderedButton>),
    SelectMenu {
        id: String,
        placeholder: Option<String>,
        min_values: u8,
        max_values: u8,
        disabled: bool,
        options: Vec<RenderedSelectOption>,
    },
    EntitySelectMenu {
        id: String,
        kind: EntitySelectKind,
        placeholder: Option<String>,
        min_values: u8,
        max_values: u8,
        disabled: bool,
        channel_types: Vec<ChannelFilter>,
    },
}

impl RenderedComponentRow {
    /// The components Discord counts for this one, itself included.
    #[must_use]
    pub fn count(&self) -> usize {
        match self {
            Self::Text(_) | Self::Gallery(_) | Self::Separator { .. } => 1,
            Self::Section { .. } => 3,
            Self::Buttons(buttons) => 1 + buttons.len(),
            Self::SelectMenu { .. } | Self::EntitySelectMenu { .. } => 2,
            Self::Container { components, .. } => {
                1 + components.iter().map(Self::count).sum::<usize>()
            }
        }
    }

    /// The characters of its texts, which Discord limits for the whole message.
    #[must_use]
    pub fn text_len(&self) -> usize {
        match self {
            Self::Text(content) | Self::Section { content, .. } => content.chars().count(),
            Self::Container { components, .. } => components.iter().map(Self::text_len).sum(),
            _ => 0,
        }
    }

    fn collect_cloud_images<'a>(&'a self, images: &mut Vec<&'a str>) {
        match self {
            Self::Section {
                accessory: RenderedAccessory::Image(image),
                ..
            } => images.extend(image.cloud_image()),
            Self::Gallery(gallery) => {
                images.extend(gallery.iter().filter_map(RenderedImage::cloud_image));
            }
            Self::Container { components, .. } => {
                for component in components {
                    component.collect_cloud_images(images);
                }
            }
            _ => {}
        }
    }

    /// Change each text and image it holds, containers included.
    pub fn for_each_text(&mut self, change: &mut impl FnMut(&mut String)) {
        match self {
            Self::Text(content) => change(content),
            Self::Section { content, accessory } => {
                change(content);
                if let RenderedAccessory::Image(image) = accessory {
                    image.for_each_text(change);
                }
            }
            Self::Gallery(images) => {
                for image in images {
                    image.for_each_text(change);
                }
            }
            Self::Container { components, .. } => {
                for component in components {
                    component.for_each_text(change);
                }
            }
            Self::Separator { .. }
            | Self::Buttons(_)
            | Self::SelectMenu { .. }
            | Self::EntitySelectMenu { .. } => {}
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RenderedImage {
    /// Empty when its variables are: the image is then left out.
    pub url: String,
    /// The images of the Cloud the program names: the only ones shown.
    pub media: Arc<BTreeSet<String>>,
    pub description: Option<String>,
    pub spoiler: bool,
}

impl RenderedImage {
    /// Its address, when it is an image of the Cloud that the program names.
    #[must_use]
    pub fn cloud_image(&self) -> Option<&str> {
        media_id(&self.url)
            .is_some_and(|id| self.media.contains(id))
            .then_some(self.url.as_str())
    }

    fn for_each_text(&mut self, change: &mut impl FnMut(&mut String)) {
        change(&mut self.url);
        if let Some(description) = &mut self.description {
            change(description);
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RenderedAccessory {
    Image(RenderedImage),
    Button(RenderedButton),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RenderedButton {
    Action {
        id: String,
        label: Option<String>,
        emoji: Option<EmojiRef>,
        style: ButtonStyle,
        disabled: bool,
    },
    Link {
        url: String,
        label: Option<String>,
        emoji: Option<EmojiRef>,
        disabled: bool,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RenderedSelectOption {
    pub label: String,
    pub value: String,
    pub description: Option<String>,
    pub emoji: Option<EmojiRef>,
    pub default: bool,
}

/// Target channel ID resolved statically or referencing `{created.channel.id}`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChannelTarget {
    Id(u64),
    LastCreated,
}

/// Target role ID resolved statically or referencing `{created.role.id}`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RoleTarget {
    Id(u64),
    LastCreated,
}

/// Target invite code resolved statically or referencing `{created.invite.code}`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum InviteTarget {
    Code(String),
    LastCreated,
}

/// Target scheduled event ID resolved statically or referencing `{created.event.id}`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ScheduledEventTarget {
    Id(u64),
    LastCreated,
}

/// Target webhook ID resolved statically or referencing `{created.webhook.id}`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WebhookTarget {
    Id(u64),
    LastCreated,
}

/// Target custom emoji ID resolved statically or referencing `{created.emoji.id}`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EmojiTarget {
    Id(u64),
    LastCreated,
}

/// Target sticker ID resolved statically or referencing `{created.sticker.id}`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StickerTarget {
    Id(u64),
    LastCreated,
}

/// A durable-task ID supplied directly or referencing the task just created in
/// this execution.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TaskTarget {
    Id(String),
    LastCreated,
}

/// A side effect for the runtime to perform, with templates already rendered.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Effect {
    Reply {
        message: MessagePayload,
        ephemeral: bool,
    },
    /// Reply with a question and two buttons, and keep `run` until one is clicked.
    Confirm {
        message: MessagePayload,
        ephemeral: bool,
        yes_label: String,
        no_label: String,
        style: ButtonStyle,
        run: Box<PausedRun>,
    },
    /// Reply with the first page of `items`, and buttons for the others.
    Paginate {
        title: String,
        items: Vec<String>,
        per_page: u8,
        ephemeral: bool,
    },
    DeferInteraction {
        ephemeral: bool,
    },
    FollowupInteraction {
        message: MessagePayload,
        ephemeral: bool,
    },
    SendMessage {
        channel_id: ChannelTarget,
        message: MessagePayload,
        reply_to_message_id: Option<u64>,
    },
    SendTemporaryMessage {
        channel_id: ChannelTarget,
        message: MessagePayload,
        delete_after_seconds: u32,
    },
    TransferMessage {
        kind: crate::model::MessageTransferKind,
        source_channel_id: ChannelTarget,
        message_id: u64,
        destination_channel_id: ChannelTarget,
    },
    UpdateMessage {
        message: MessagePayload,
    },
    EditOriginalInteractionResponse {
        message: MessagePayload,
    },
    DeleteOriginalInteractionResponse,
    ShowModal {
        id: String,
        title: String,
        inputs: Vec<RenderedModalInput>,
    },
    CreateThreadFromMessage {
        name: String,
        auto_archive_minutes: Option<u16>,
    },
    CreateThread {
        channel_id: ChannelTarget,
        name: String,
        private: bool,
        auto_archive_minutes: Option<u16>,
    },
    CreateChannel {
        name: String,
        kind: GuildChannelKind,
        category_id: Option<ChannelTarget>,
        topic: Option<String>,
        slowmode_seconds: Option<u16>,
    },
    /// Create a voice channel, move the member of the event in it, and delete it once empty.
    CreateTemporaryVoice {
        name: String,
        category_id: Option<ChannelTarget>,
        user_limit: Option<u16>,
    },
    DeleteChannel {
        channel_id: ChannelTarget,
        reason: Option<String>,
    },
    SetChannelPermission {
        channel_id: ChannelTarget,
        target_kind: PermissionTargetKind,
        target_id: u64,
        preset: ChannelPermissionPreset,
    },
    UpdateThread {
        thread_id: ChannelTarget,
        name: Option<String>,
        archived: Option<bool>,
        locked: Option<bool>,
    },
    CreateForumPost {
        channel_id: ChannelTarget,
        title: String,
        content: Option<String>,
        embeds: Vec<RenderedEmbed>,
    },
    JoinThread {
        thread_id: ChannelTarget,
    },
    AddThreadMember {
        thread_id: ChannelTarget,
        member_id: u64,
    },
    RemoveThreadMember {
        thread_id: ChannelTarget,
        member_id: u64,
    },
    PinMessage {
        channel_id: ChannelTarget,
        message_id: u64,
    },
    UnpinMessage {
        channel_id: ChannelTarget,
        message_id: u64,
    },
    PublishMessage {
        channel_id: ChannelTarget,
        message_id: u64,
    },
    BulkDeleteMessages {
        channel_id: ChannelTarget,
        count: u8,
    },
    AddRole {
        role_id: u64,
    },
    RemoveRole {
        role_id: u64,
    },
    Timeout {
        member_id: u64,
        seconds: u32,
        reason: Option<String>,
    },
    Kick {
        member_id: u64,
        reason: Option<String>,
    },
    Ban {
        member_id: u64,
        reason: Option<String>,
    },
    Unban {
        user_id: u64,
        reason: Option<String>,
    },
    RemoveTimeout {
        member_id: u64,
        reason: Option<String>,
    },
    SetNickname {
        member_id: u64,
        nickname: Option<String>,
        reason: Option<String>,
    },
    ModerateVoice {
        member_id: u64,
        action: VoiceModAction,
        channel_id: Option<ChannelTarget>,
        reason: Option<String>,
    },
    SetMemberRole {
        action: RoleChangeAction,
        member_id: u64,
        role_id: RoleTarget,
        reason: Option<String>,
    },
    CreateRole {
        name: String,
        color: Option<u32>,
        hoist: bool,
        mentionable: bool,
        reason: Option<String>,
    },
    UpdateRole {
        role_id: RoleTarget,
        name: String,
        color: Option<u32>,
        hoist: bool,
        mentionable: bool,
        reason: Option<String>,
    },
    SetRolePosition {
        role_id: RoleTarget,
        position: u64,
        reason: Option<String>,
    },
    UpdateGuild {
        name: Option<String>,
        icon: Option<String>,
        reason: Option<String>,
    },
    UpdateGuildWidget {
        enabled: bool,
        channel_id: Option<ChannelTarget>,
        clear_channel: bool,
        reason: Option<String>,
    },
    UpdateGuildRulesChannel {
        channel_id: Option<ChannelTarget>,
        clear_channel: bool,
        reason: Option<String>,
    },
    UpdateGuildPublicUpdatesChannel {
        channel_id: Option<ChannelTarget>,
        clear_channel: bool,
        reason: Option<String>,
    },
    UpdateGuildSystemChannel {
        channel_id: Option<ChannelTarget>,
        clear_channel: bool,
        reason: Option<String>,
    },
    DeleteRole {
        role_id: RoleTarget,
        reason: Option<String>,
    },
    CreateGuildSticker {
        name: String,
        description: String,
        tags: String,
        file: Vec<u8>,
        reason: Option<String>,
    },
    UpdateGuildSticker {
        sticker_id: StickerTarget,
        name: String,
        description: String,
        tags: String,
        reason: Option<String>,
    },
    CreateGuildEmoji {
        name: String,
        image: String,
        reason: Option<String>,
    },
    DeleteGuildEmoji {
        emoji_id: EmojiTarget,
        reason: Option<String>,
    },
    UpdateGuildEmoji {
        emoji_id: EmojiTarget,
        name: String,
        reason: Option<String>,
    },
    DeleteGuildSticker {
        sticker_id: StickerTarget,
        reason: Option<String>,
    },
    CreateAutoModRule {
        name: String,
        keywords: Vec<String>,
        custom_message: Option<String>,
        alert_channel_id: Option<ChannelTarget>,
        reason: Option<String>,
    },
    UpdateAutoModRule {
        rule_id: u64,
        name: String,
        enabled: bool,
        reason: Option<String>,
    },
    DeleteAutoModRule {
        rule_id: u64,
        reason: Option<String>,
    },
    DeleteMessage,
    DeleteMessageById {
        channel_id: ChannelTarget,
        message_id: u64,
        reason: Option<String>,
    },
    EditMessage {
        channel_id: ChannelTarget,
        message_id: u64,
        message: MessagePayload,
    },
    ClearReactions {
        channel_id: ChannelTarget,
        message_id: u64,
        emoji: Option<EmojiRef>,
    },
    RemoveUserReaction {
        channel_id: ChannelTarget,
        message_id: u64,
        user_id: u64,
        emoji: EmojiRef,
    },
    EndPoll {
        channel_id: ChannelTarget,
        message_id: u64,
    },
    CreateInvite {
        channel_id: ChannelTarget,
        max_age_seconds: u32,
        max_uses: u16,
        temporary: bool,
        reason: Option<String>,
    },
    DeleteInvite {
        code: InviteTarget,
        reason: Option<String>,
    },
    CreateScheduledEvent {
        name: String,
        description: Option<String>,
        starts_in_minutes: u32,
        starts_at: Option<i64>,
        duration_minutes: u32,
        location: String,
        reason: Option<String>,
    },
    UpdateScheduledEvent {
        event_id: ScheduledEventTarget,
        name: String,
        description: Option<String>,
        reason: Option<String>,
    },
    DeleteScheduledEvent {
        event_id: ScheduledEventTarget,
        reason: Option<String>,
    },
    CreateWebhook {
        channel_id: ChannelTarget,
        name: String,
        reason: Option<String>,
    },
    UpdateWebhook {
        webhook_id: WebhookTarget,
        name: String,
        channel_id: Option<ChannelTarget>,
        reason: Option<String>,
    },
    ExecuteWebhook {
        webhook_id: WebhookTarget,
        thread_id: Option<ChannelTarget>,
        username: Option<String>,
        avatar_url: Option<String>,
        message: MessagePayload,
    },
    DeleteWebhook {
        webhook_id: WebhookTarget,
        reason: Option<String>,
    },
    CreateStageInstance {
        channel_id: ChannelTarget,
        topic: String,
        reason: Option<String>,
    },
    UpdateStageInstance {
        channel_id: ChannelTarget,
        topic: String,
        reason: Option<String>,
    },
    DeleteStageInstance {
        channel_id: ChannelTarget,
        reason: Option<String>,
    },
    UpdateChannel {
        channel_id: ChannelTarget,
        name: Option<String>,
        topic: Option<String>,
        slowmode_seconds: Option<u16>,
        reason: Option<String>,
    },
    TriggerTyping {
        channel_id: ChannelTarget,
    },
    DirectMessage {
        member_id: u64,
        content: String,
    },
    React {
        emoji: EmojiRef,
    },
    DebugLog {
        message: String,
    },
    TraceBranch {
        label: String,
    },
    /// The dispatcher measures the elapsed wall time while it performs these effects.
    MeasureDuration {
        label: String,
        effects: Vec<Effect>,
    },
    /// Independent effects which the dispatcher may start together. Branches do not expose
    /// created-resource or response values to subsequent actions.
    Parallel {
        effects: Vec<Effect>,
    },
    /// Re-run one idempotent outbound effect after transient dispatcher failures.
    Retry {
        attempts: u8,
        backoff_seconds: u8,
        effect: Box<Effect>,
    },
    /// Bound one outbound read/action in the dispatcher.
    ActionTimeout {
        seconds: u8,
        effect: Box<Effect>,
    },
    IncrementMetric {
        name: String,
        by: i64,
    },
    NotifyOwner {
        message: String,
    },
    ScheduleTask {
        timestamp: i64,
        event_name: String,
        payload: Value,
        result_scope: Scope,
        result_name: String,
    },
    CancelTask {
        task_id: TaskTarget,
    },
    Wait {
        seconds: u32,
    },
    WaitUntil {
        timestamp: i64,
    },
    /// Replace a pending dynamic custom event for a scoped debounce key.
    Debounce {
        scope: Scope,
        scope_id: String,
        key: String,
        seconds: u32,
        event_name: String,
        payload: Value,
    },
    RssSubscription {
        url: String,
        enabled: bool,
    },
    RssRead {
        url: String,
        event_name: String,
    },
    WebsubPublish {
        hub: String,
        url: String,
    },
    HttpRequest {
        method: HttpMethod,
        url: String,
        query: Vec<(String, String)>,
        headers: Vec<(String, String)>,
        retry: Option<HttpRetryPolicy>,
        timeout_seconds: Option<u8>,
        pagination: Option<HttpPagination>,
        body: Option<String>,
    },
    DiscordRead {
        kind: DiscordReadKind,
        identifier: String,
        auxiliary_id: String,
        attachment_index: u16,
        limit: u16,
    },
    WebhookResponse {
        status: u16,
        headers: Vec<(String, String)>,
        body: Option<String>,
    },
}

impl Effect {
    /// The compute units it adds to those of its run.
    fn extra_units(&self) -> i32 {
        match self {
            Self::Reply { message, .. }
            | Self::Confirm { message, .. }
            | Self::FollowupInteraction { message, .. }
            | Self::SendMessage { message, .. }
            | Self::SendTemporaryMessage { message, .. }
            | Self::UpdateMessage { message, .. }
            | Self::EditOriginalInteractionResponse { message, .. }
            | Self::EditMessage { message, .. }
            | Self::ExecuteWebhook { message, .. } => message.extra_units(),
            Self::MeasureDuration { effects, .. } => effects.iter().map(Self::extra_units).sum(),
            // The other effects that hold some cannot send a message.
            _ => 0,
        }
    }

    /// The `type` of the action it comes from, as programs write it.
    #[must_use]
    pub const fn name(&self) -> &'static str {
        match self {
            Self::Reply { .. } => "reply",
            Self::Confirm { .. } => "confirm",
            Self::Paginate { .. } => "paginate",
            Self::DeferInteraction { .. } => "defer_interaction",
            Self::FollowupInteraction { .. } => "followup_interaction",
            Self::SendMessage { .. } => "send_message",
            Self::SendTemporaryMessage { .. } => "send_temporary_message",
            Self::TransferMessage { .. } => "transfer_message",
            Self::UpdateMessage { .. } => "update_message",
            Self::EditOriginalInteractionResponse { .. } => "edit_original_interaction_response",
            Self::DeleteOriginalInteractionResponse { .. } => {
                "delete_original_interaction_response"
            }
            Self::ShowModal { .. } => "show_modal",
            Self::CreateThreadFromMessage { .. } => "create_thread_from_message",
            Self::CreateThread { .. } => "create_thread",
            Self::CreateChannel { .. } => "create_channel",
            Self::CreateTemporaryVoice { .. } => "create_temporary_voice",
            Self::DeleteChannel { .. } => "delete_channel",
            Self::SetChannelPermission { .. } => "set_channel_permission",
            Self::UpdateThread { .. } => "update_thread",
            Self::CreateForumPost { .. } => "create_forum_post",
            Self::JoinThread { .. } => "join_thread",
            Self::AddThreadMember { .. } => "add_thread_member",
            Self::RemoveThreadMember { .. } => "remove_thread_member",
            Self::PinMessage { .. } => "pin_message",
            Self::UnpinMessage { .. } => "unpin_message",
            Self::PublishMessage { .. } => "publish_message",
            Self::BulkDeleteMessages { .. } => "bulk_delete_messages",
            Self::AddRole { .. } => "add_role",
            Self::RemoveRole { .. } => "remove_role",
            Self::Timeout { .. } => "timeout",
            Self::Kick { .. } => "kick",
            Self::Ban { .. } => "ban",
            Self::Unban { .. } => "unban",
            Self::RemoveTimeout { .. } => "remove_timeout",
            Self::SetNickname { .. } => "set_nickname",
            Self::ModerateVoice { .. } => "moderate_voice",
            Self::SetMemberRole { .. } => "set_member_role",
            Self::CreateRole { .. } => "create_role",
            Self::UpdateRole { .. } => "update_role",
            Self::SetRolePosition { .. } => "set_role_position",
            Self::UpdateGuild { .. } => "update_guild",
            Self::UpdateGuildWidget { .. } => "update_guild_widget",
            Self::UpdateGuildRulesChannel { .. } => "update_guild_rules_channel",
            Self::UpdateGuildPublicUpdatesChannel { .. } => "update_guild_public_updates_channel",
            Self::UpdateGuildSystemChannel { .. } => "update_guild_system_channel",
            Self::DeleteRole { .. } => "delete_role",
            Self::CreateGuildSticker { .. } => "create_guild_sticker",
            Self::UpdateGuildSticker { .. } => "update_guild_sticker",
            Self::CreateGuildEmoji { .. } => "create_guild_emoji",
            Self::DeleteGuildEmoji { .. } => "delete_guild_emoji",
            Self::UpdateGuildEmoji { .. } => "update_guild_emoji",
            Self::DeleteGuildSticker { .. } => "delete_guild_sticker",
            Self::CreateAutoModRule { .. } => "create_automod_rule",
            Self::UpdateAutoModRule { .. } => "update_automod_rule",
            Self::DeleteAutoModRule { .. } => "delete_automod_rule",
            Self::DeleteMessage { .. } => "delete_message",
            Self::DeleteMessageById { .. } => "delete_message_by_id",
            Self::EditMessage { .. } => "edit_message",
            Self::ClearReactions { .. } => "clear_reactions",
            Self::RemoveUserReaction { .. } => "remove_user_reaction",
            Self::EndPoll { .. } => "end_poll",
            Self::CreateInvite { .. } => "create_invite",
            Self::DeleteInvite { .. } => "delete_invite",
            Self::CreateScheduledEvent { .. } => "create_scheduled_event",
            Self::UpdateScheduledEvent { .. } => "update_scheduled_event",
            Self::DeleteScheduledEvent { .. } => "delete_scheduled_event",
            Self::CreateWebhook { .. } => "create_webhook",
            Self::UpdateWebhook { .. } => "update_webhook",
            Self::ExecuteWebhook { .. } => "execute_webhook",
            Self::DeleteWebhook { .. } => "delete_webhook",
            Self::CreateStageInstance { .. } => "create_stage_instance",
            Self::UpdateStageInstance { .. } => "update_stage_instance",
            Self::DeleteStageInstance { .. } => "delete_stage_instance",
            Self::UpdateChannel { .. } => "update_channel",
            Self::TriggerTyping { .. } => "trigger_typing",
            Self::DirectMessage { .. } => "direct_message",
            Self::React { .. } => "react",
            Self::DebugLog { .. } => "debug_log",
            Self::TraceBranch { .. } => "trace_branch",
            Self::MeasureDuration { .. } => "measure_duration",
            Self::Parallel { .. } => "parallel",
            Self::Retry { .. } => "retry",
            Self::ActionTimeout { .. } => "action_timeout",
            Self::IncrementMetric { .. } => "increment_metric",
            Self::NotifyOwner { .. } => "notify_owner",
            Self::ScheduleTask { .. } => "schedule_task",
            Self::CancelTask { .. } => "cancel_task",
            Self::Wait { .. } => "wait",
            Self::WaitUntil { .. } => "wait_until",
            Self::Debounce { .. } => "debounce",
            Self::RssSubscription { .. } => "rss_subscription",
            Self::RssRead { .. } => "rss_read",
            Self::WebsubPublish { .. } => "websub_publish",
            Self::HttpRequest { .. } => "http_request",
            Self::DiscordRead { .. } => "discord_read",
            Self::WebhookResponse { .. } => "webhook_response",
        }
    }
}

/// A member or server variable mutation to persist once the run is planned.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VariableWrite {
    pub scope: Scope,
    pub name: String,
    /// `None` deletes the variable; `Some` stores a value, including `null`.
    pub value: Option<Value>,
    /// Unix timestamp after which a stored value is no longer visible.
    /// `None` means the value does not expire.
    pub expires_at: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum RunError {
    #[error("custom events can be nested at most {MAX_CUSTOM_EVENT_DEPTH} times")]
    CustomEventDepth,
    #[error("`{0}` is not a number")]
    NotANumber(String),
    #[error("division by zero")]
    DivisionByZero,
    #[error("a number got too big")]
    Overflow,
    #[error("`{0}` is not a valid variable name")]
    InvalidVariableName(String),
    #[error("invalid numeric operation")]
    InvalidNumericOperation,
    #[error("invalid XML or XML size limit exceeded")]
    InvalidXml,
    #[error("expected RSS 2.0 or Atom")]
    InvalidFeed,
    #[error("invalid JSON value")]
    InvalidJson,
    #[error("invalid Base64 text")]
    InvalidBase64,
    #[error("this text is not valid in the chosen base")]
    InvalidEncoding,
    #[error("the base of a number must be between 2 and 36")]
    InvalidNumberBase,
    #[error("a signature needs a key")]
    EmptySignatureKey,
    #[error("the key of a signature cannot be a secret of the bot")]
    SecretSignatureKey,
    #[error("invalid regular expression")]
    InvalidRegex,
    #[error("invalid Unix timestamp")]
    InvalidTimestamp,
    #[error("UTC offset must be between -840 and 840 minutes")]
    InvalidUtcOffset,
    #[error("`{0}` is not a recognized IANA timezone")]
    InvalidTimezone(String),
    #[error("invalid ISO-8601 date")]
    InvalidIsoDate,
    #[error("invalid UTC date components")]
    InvalidDateParts,
    #[error("the local date and time does not exist in the selected timezone")]
    NonexistentLocalDateTime,
    #[error("a run can perform at most {MAX_EFFECTS} actions")]
    TooManyEffects,
    #[error("this run does too much: its loops run too many blocks or its values get too big")]
    TooMuchWork,
    #[error("a run can wait at most {MAX_TOTAL_WAIT_SECONDS} seconds in total")]
    TooMuchWaiting,
    #[error("wait until must be within {MAX_WAIT_SECONDS} seconds")]
    WaitUntilTooFar,
    #[error("a message ended up empty after replacing placeholders")]
    EmptyMessage,
    #[error("an embed ended up empty after replacing placeholders")]
    EmptyEmbed,
    #[error(
        "the texts of the message exceeded {MAX_LAYOUT_TEXT_LEN} characters after replacing placeholders"
    )]
    LayoutTextTooLong,
    #[error("embeds exceeded {MAX_EMBED_TOTAL_LEN} characters after replacing placeholders")]
    EmbedTooLarge,
    #[error("a button ended up with neither a label nor an emoji")]
    EmptyButton,
    #[error("`{0}` is not a unicode emoji or a custom emoji written `name:id`")]
    InvalidEmoji(String),
    #[error("{0} ended up empty after replacing placeholders")]
    EmptyField(&'static str),
    #[error("the member ID is invalid after replacing placeholders")]
    InvalidMemberId,
    #[error("warnings exist only on a server")]
    WarningsWithoutServer,
    #[error(
        "only the warnings of a member the event names can be used: its author, its target, or a member typed or chosen"
    )]
    WarnedMemberNotNamed,
    #[error("a member can have at most {MAX_WARNINGS_PER_MEMBER} warnings on a server")]
    TooManyWarnings,
    #[error("the member has no warning number {0}")]
    UnknownWarning(i64),
    #[error("the Discord ID is invalid after replacing placeholders")]
    InvalidTargetId,
    #[error("loop count {0} must be between 0 and {MAX_REPEAT_COUNT}")]
    InvalidRepeatCount(i64),
    #[error("the while loop was not over after {0} turns")]
    WhileNotOver(u8),
    #[error("suggestions need a list, or a text with commas")]
    InvalidSuggestions,
    #[error("pages need a list, or a text with commas")]
    InvalidPages,
    #[error("native for-each needs a list value")]
    InvalidNativeList,
    #[error("cooldown duration {0}s must be between 1 and {MAX_COOLDOWN_SECONDS}s")]
    InvalidCooldown(i64),
    #[error("the current event has no {0} context for this debounce scope")]
    MissingDebounceScope(&'static str),
    #[error("variable TTL {0}s must be between 1 and {MAX_VARIABLE_TTL_SECONDS}s")]
    InvalidVariableTtl(i64),
    #[error("mutex lease duration {0}s must be between 1 and {MAX_MUTEX_TTL_SECONDS}s")]
    InvalidMutexTtl(i64),
    #[error("metric increment {0} must be at least 1")]
    InvalidMetricIncrement(i64),
    #[error("at most {MAX_HTTP_REQUESTS_PER_RUN} HTTP requests can run in a single trigger")]
    TooManyHttpRequests,
    #[error("HTTP request URL must use https:// without spaces after replacing placeholders")]
    InvalidHttpUrl,
    #[error("HTTP request body exceeds {MAX_HTTP_BODY_LEN} characters after serialization")]
    HttpBodyTooLong,
    #[error("webhook response body exceeds {MAX_HTTP_BODY_LEN} characters after serialization")]
    WebhookResponseBodyTooLong,
    #[error("scheduled event start must be a Unix timestamp between 1 minute and 30 days from now")]
    InvalidScheduledEventStart,
    #[error("assertion failed: {0}")]
    AssertionFailed(String),
    #[error("thrown error: {0}")]
    Thrown(String),
}

/// One handler matched by an event: what to do, in order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Execution {
    /// Human readable trigger, such as `/hello`.
    pub trigger: String,
    /// Effects planned before the run ended or failed.
    pub effects: Vec<Effect>,
    pub writes: Vec<VariableWrite>,
    /// Warnings added and erased, to save with `writes`.
    pub warnings: Vec<WarningWrite>,
    /// Why the run stopped early, after `effects`.
    pub error: Option<RunError>,
}

impl Execution {
    /// The compute units it takes from the bot's monthly quota: one, and more
    /// for the large canvases it draws.
    #[must_use]
    pub fn units(&self) -> i32 {
        1 + self.effects.iter().map(Effect::extra_units).sum::<i32>()
    }
}

/// A choice offered while a member types in an option.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Suggestion {
    pub name: String,
    /// What the command receives, valid for the kind of its option.
    pub value: String,
}

/// What a handler suggests for an option.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Suggestions {
    /// Human readable trigger, as the activity log names it.
    pub trigger: String,
    pub choices: Vec<Suggestion>,
    /// Why the run stopped early, after `choices`.
    pub error: Option<RunError>,
}

impl CompiledProgram {
    /// Whether a handler computes the suggestions of this option.
    #[must_use]
    pub fn suggests(&self, path: &OptionPath<'_>) -> bool {
        self.autocompletes.iter().any(|entry| entry.is_for(path))
    }

    /// Compute the suggestions of an option, when a handler does. The options of
    /// `context` hold the typed text; the run has no effect and saves nothing.
    #[must_use]
    pub fn suggest(
        &self,
        path: &OptionPath<'_>,
        context: &Context<'_>,
        saved: &SavedVariables,
        random: &mut impl Random,
    ) -> Option<Suggestions> {
        let entry = self.autocompletes.iter().find(|entry| entry.is_for(path))?;
        let handler = &self.handlers[entry.handler];
        let mut runner = Runner::new(self, context, saved, random, None);
        runner.suggesting = Some(entry);
        let error = runner.block(&handler.steps).err();
        Some(Suggestions {
            trigger: handler.label.clone(),
            choices: runner.suggestions,
            error,
        })
    }

    /// Go on with a run that asked for a confirmation, from the answer. `context` is
    /// [`PausedRun::context`] with what the click tells about the member. `None` when
    /// the program changed since: it no longer has the branches the run stopped at.
    #[must_use]
    pub fn resume(
        &self,
        paused: &PausedRun,
        confirmed: bool,
        context: &Context<'_>,
        saved: &SavedVariables,
        random: &mut impl Random,
    ) -> Option<Execution> {
        let confirmation = self.confirmations.get(&paused.confirmation)?;
        let steps = if confirmed {
            &confirmation.yes
        } else {
            &confirmation.no
        };
        let mut runner = Runner::new(self, context, saved, random, None);
        runner.locals = paused.locals();
        runner.cooldown_remaining = paused.cooldown_remaining;
        runner.cooldown_until = paused.cooldown_until;
        Some(runner.execute(&confirmation.label, steps))
    }

    /// Whether the program still has the branches that `paused` stopped at.
    #[must_use]
    pub fn can_resume(&self, paused: &PausedRun) -> bool {
        self.confirmations.contains_key(&paused.confirmation)
    }

    /// Whether some handler runs on an event of this kind.
    #[must_use]
    pub fn reacts_to(&self, kind: EventKind<'_>) -> bool {
        !self.matching(kind).is_empty()
    }

    /// The handlers that run on an event of this kind, in program order.
    fn matching(&self, kind: EventKind<'_>) -> Vec<usize> {
        match kind {
            EventKind::SlashCommand { name } => self.slash.get(name).copied().into_iter().collect(),
            EventKind::SlashSubcommand {
                command,
                group,
                subcommand,
            } => self
                .subcommands
                .get(&(
                    command.to_owned(),
                    group.map(str::to_owned),
                    subcommand.to_owned(),
                ))
                .copied()
                .into_iter()
                .collect(),
            EventKind::UserCommand { name } => {
                self.user_commands.get(name).copied().into_iter().collect()
            }
            EventKind::MessageCommand { name } => self
                .message_commands
                .get(name)
                .copied()
                .into_iter()
                .collect(),
            EventKind::ModalSubmit { id } => self.modals.get(id).copied().into_iter().collect(),
            EventKind::MemberJoin => self.member_join.clone(),
            EventKind::MemberLeave => self.member_leave.clone(),
            EventKind::MemberUpdate => self.member_update.clone(),
            EventKind::MemberBan => self.member_ban.clone(),
            EventKind::MemberUnban => self.member_unban.clone(),
            EventKind::Message { content } => {
                let lowered = content.to_lowercase();
                let mut handlers: Vec<_> = self
                    .messages
                    .iter()
                    .filter(|matcher| {
                        let haystack = if matcher.case_sensitive {
                            content
                        } else {
                            &lowered
                        };
                        haystack.contains(&matcher.pattern)
                    })
                    .map(|matcher| matcher.handler)
                    .chain(self.message_create.iter().copied())
                    .collect();
                handlers.sort_unstable();
                handlers
            }
            EventKind::MessageEdit => self.message_edit.clone(),
            EventKind::MessageDelete => self.message_delete.clone(),
            EventKind::ReactionAdd { emoji, message_id } => {
                matching_reactions(&self.reaction_add, emoji, message_id)
            }
            EventKind::ReactionRemove { emoji, message_id } => {
                matching_reactions(&self.reaction_remove, emoji, message_id)
            }
            EventKind::ThreadCreate => self.thread_create.clone(),
            EventKind::ChannelCreate => self.channel_create.clone(),
            EventKind::ChannelUpdate => self.channel_update.clone(),
            EventKind::ChannelDelete => self.channel_delete.clone(),
            EventKind::RoleCreate => self.role_create.clone(),
            EventKind::RoleUpdate => self.role_update.clone(),
            EventKind::RoleDelete => self.role_delete.clone(),
            EventKind::InviteCreate => self.invite_create.clone(),
            EventKind::InviteDelete => self.invite_delete.clone(),
            EventKind::GuildScheduledEvent { kind } => self
                .scheduled_events
                .get(&kind)
                .cloned()
                .unwrap_or_default(),
            EventKind::AuditLogEntryCreate => self.audit_log_entry_create.clone(),
            EventKind::StageInstanceEvent { kind } => {
                self.stage_instances.get(&kind).cloned().unwrap_or_default()
            }
            EventKind::WebhooksUpdate => self.webhooks_update.clone(),
            EventKind::GuildExpressionsUpdate { kind } => self
                .guild_expressions_update
                .get(&kind)
                .cloned()
                .unwrap_or_default(),
            EventKind::AutoModExecution { rule_id } => self
                .automod_execution
                .iter()
                .filter(|matcher| matcher.rule_id.is_none_or(|want| want == rule_id))
                .map(|matcher| matcher.handler)
                .collect(),
            EventKind::PollVoteAdd => self.poll_vote_add.clone(),
            EventKind::PollVoteRemove => self.poll_vote_remove.clone(),
            EventKind::VoiceStateUpdate => self.voice_state_update.clone(),
            EventKind::VoiceJoin { channel_id, moved } => {
                matching_voice(&self.voice_join, channel_id, !moved)
            }
            EventKind::VoiceLeave { channel_id, moved } => {
                matching_voice(&self.voice_leave, channel_id, !moved)
            }
            EventKind::VoiceMove { channel_id } => {
                matching_voice(&self.voice_move, channel_id, true)
            }
            EventKind::ButtonClick { id } => self.buttons.get(id).copied().into_iter().collect(),
            EventKind::SelectMenu { id } => self.selects.get(id).copied().into_iter().collect(),
            EventKind::Schedule { interval, unit } => self
                .schedules
                .iter()
                .filter(|entry| entry.spec.interval == interval && entry.spec.unit == unit)
                .map(|entry| entry.handler)
                .collect(),
            EventKind::AtTime { timestamp } => self
                .at_times
                .iter()
                .filter(|entry| entry.spec.timestamp == timestamp)
                .map(|entry| entry.handler)
                .collect(),
            EventKind::Calendar(spec) => self
                .calendars
                .iter()
                .filter(|entry| entry.spec == *spec)
                .map(|entry| entry.handler)
                .collect(),
            EventKind::RssItem { url, .. } => {
                self.feeds.get(url).map(|(_, i)| *i).into_iter().collect()
            }
            EventKind::CustomEvent { name, .. } => {
                self.custom_events.get(name).cloned().unwrap_or_default()
            }
            EventKind::OnError => self.on_error.into_iter().collect(),
            EventKind::Webhook { name } => self.webhooks.get(name).copied().into_iter().collect(),
        }
    }

    /// Plan every handler matched by `event`, in program order.
    #[must_use]
    pub fn handle(
        &self,
        event: &Event<'_>,
        saved: &SavedVariables,
        random: &mut impl Random,
    ) -> Vec<Execution> {
        let matched = self.matching(event.kind);

        // Two handlers of one event may warn the same member: each sees the warnings of
        // the ones before it, so that they count them all and give each its own number.
        let mut saved = Cow::Borrowed(saved);
        let mut executions = Vec::with_capacity(matched.len());
        for index in matched {
            let handler = &self.handlers[index];
            let execution = Runner::new(
                self,
                &event.context,
                &saved,
                random,
                event.payload().cloned(),
            )
            .execute(&handler.label, &handler.steps);
            if !execution.warnings.is_empty() {
                saved.to_mut().apply_warnings(&execution.warnings);
            }
            executions.push(execution);
        }
        executions
    }
}

impl Suggestion {
    fn from_item(item: &Value) -> Self {
        let (name, value) = match item {
            Value::Object(fields) => {
                let name = fields.get("name").map(Value::to_string).unwrap_or_default();
                let value = fields
                    .get("value")
                    .map_or_else(|| name.clone(), Value::to_string);
                (name, value)
            }
            _ => (item.to_string(), item.to_string()),
        };
        Self {
            name: name.trim().chars().take(MAX_CHOICE_NAME_LEN).collect(),
            value,
        }
    }
}

/// The items of a native list, or of a text with commas.
fn list_items(list: Value) -> Option<Vec<Value>> {
    match list {
        Value::List(items) => Some(items),
        Value::Null(()) => Some(Vec::new()),
        Value::Text(text) => Some(
            text.split(',')
                .map(|item| Value::Text(item.trim().to_owned()))
                .collect(),
        ),
        _ => None,
    }
}

/// The triggers of `channel_id`, and those of any channel if `any`.
fn matching_voice(matchers: &[VoiceMatcher], channel_id: u64, any: bool) -> Vec<usize> {
    matchers
        .iter()
        .filter(|matcher| {
            matcher
                .channel_id
                .map_or(any, |wanted| wanted == channel_id)
        })
        .map(|matcher| matcher.handler)
        .collect()
}

fn matching_reactions(
    matchers: &[crate::compile::ReactionMatcher],
    emoji: EventEmoji<'_>,
    message_id: u64,
) -> Vec<usize> {
    matchers
        .iter()
        .filter(|matcher| {
            matcher.message_id.is_none_or(|want| want == message_id)
                && emoji_matches(matcher.emoji.as_ref(), emoji)
        })
        .map(|matcher| matcher.handler)
        .collect()
}

fn emoji_matches(expected: Option<&EmojiRef>, actual: EventEmoji<'_>) -> bool {
    match (expected, actual) {
        (None, _) => true,
        (Some(EmojiRef::Unicode(want)), EventEmoji::Unicode(got)) => want == got,
        (Some(EmojiRef::Custom { id: want, .. }), EventEmoji::Custom { id: got }) => *want == got,
        _ => false,
    }
}

enum Flow {
    Continue,
    Break,
    NextIteration,
    Return(Option<Value>),
    Stop,
}

struct Runner<'a, R> {
    context: &'a Context<'a>,
    saved: &'a SavedVariables,
    random: &'a mut R,
    handlers: &'a [CompiledHandler],
    custom_events: &'a HashMap<String, Vec<usize>>,
    custom_event_payload: Option<Value>,
    custom_event_depth: u8,
    locals: HashMap<String, Value>,
    /// Member and server variable mutations planned by this run.
    changed: BTreeMap<(Scope, String), ChangedVariable>,
    /// Warnings of the members this run warns, or whose warnings it erases.
    changed_warnings: BTreeMap<u64, Vec<Warning>>,
    /// The member's roles, including the ones this run adds or removes.
    roles: Vec<u64>,
    effects: Vec<Effect>,
    /// Retains the real effect count while measurement wrappers temporarily own effects.
    effects_emitted: usize,
    waited: u32,
    cooldown_remaining: i64,
    cooldown_until: i64,
    http_requests: usize,
    /// Work done so far, up to [`MAX_RUN_WORK`].
    work: usize,
    /// The option this run suggests choices for.
    suggesting: Option<&'a AutocompleteEntry>,
    suggestions: Vec<Suggestion>,
}

#[derive(Debug, Clone)]
struct ChangedVariable {
    value: Option<Value>,
    expires_at: Option<i64>,
}

impl<'a, R: Random> Runner<'a, R> {
    fn new(
        program: &'a CompiledProgram,
        context: &'a Context<'a>,
        saved: &'a SavedVariables,
        random: &'a mut R,
        custom_event_payload: Option<Value>,
    ) -> Self {
        Self {
            context,
            saved,
            random,
            handlers: &program.handlers,
            custom_events: &program.custom_events,
            custom_event_payload,
            custom_event_depth: 0,
            locals: HashMap::new(),
            changed: BTreeMap::new(),
            changed_warnings: BTreeMap::new(),
            roles: context.roles.to_vec(),
            effects: Vec::new(),
            effects_emitted: 0,
            waited: 0,
            cooldown_remaining: 0,
            cooldown_until: 0,
            http_requests: 0,
            work: 0,
            suggesting: None,
            suggestions: Vec::new(),
        }
    }

    /// Run `steps` to the end, as the handler named `label`.
    fn execute(mut self, label: &str, steps: &[Step]) -> Execution {
        let error = self.block(steps).err();
        let warnings = self.warning_writes();
        let writes = self
            .changed
            .into_iter()
            .map(|((scope, name), changed)| VariableWrite {
                scope,
                name,
                value: changed.value,
                expires_at: changed.expires_at,
            })
            .collect();
        Execution {
            trigger: label.to_owned(),
            effects: self.effects,
            writes,
            warnings,
            error,
        }
    }

    /// Add the items of `list` that Discord accepts for the option, until there are enough.
    fn suggest(&mut self, list: Value, only_matching: bool) -> Result<(), RunError> {
        let Some(entry) = self.suggesting else {
            return Ok(());
        };
        let items = list_items(list).ok_or(RunError::InvalidSuggestions)?;
        self.spend(items.len())?;
        let typed = self
            .context
            .options
            .iter()
            .find(|(name, _)| *name == entry.option)
            .map(|(_, typed)| typed.trim().to_lowercase())
            .filter(|_| only_matching)
            .unwrap_or_default();
        for item in &items {
            if self.suggestions.len() == MAX_CHOICES {
                break;
            }
            let Suggestion { name, value } = Suggestion::from_item(item);
            // Discord refuses the whole list for one invalid or repeated choice.
            if !name.is_empty()
                && name.to_lowercase().contains(&typed)
                && validate_choice_value(entry.kind, &entry.option, &value).is_ok()
                && !self.suggestions.iter().any(|known| known.name == name)
            {
                self.suggestions.push(Suggestion { name, value });
            }
        }
        Ok(())
    }

    fn block(&mut self, steps: &[Step]) -> Result<Flow, RunError> {
        for step in steps {
            match self.step(step)? {
                Flow::Continue => {}
                other @ (Flow::Break | Flow::NextIteration | Flow::Return(_) | Flow::Stop) => {
                    return Ok(other);
                }
            }
        }
        Ok(Flow::Continue)
    }

    /// Nested loops and custom events multiply the steps of a run: this is what ends it.
    fn spend(&mut self, work: usize) -> Result<(), RunError> {
        self.work = self.work.saturating_add(work);
        if self.work > MAX_RUN_WORK {
            return Err(RunError::TooMuchWork);
        }
        Ok(())
    }

    /// Storing a value costs its size, as a value added to itself doubles on each turn.
    fn spend_storage(&mut self, value: &Value) -> Result<(), RunError> {
        self.spend(value.size() / BYTES_PER_WORK)
    }

    fn step(&mut self, step: &Step) -> Result<Flow, RunError> {
        self.spend(1)?;
        match step {
            Step::Reply { message, ephemeral } => {
                let message = self.message(message, true)?;
                self.emit(Effect::Reply {
                    message,
                    ephemeral: *ephemeral,
                })?;
            }
            Step::DeferInteraction { ephemeral } => {
                self.emit(Effect::DeferInteraction {
                    ephemeral: *ephemeral,
                })?;
            }
            Step::FollowupInteraction { message, ephemeral } => {
                let message = self.message(message, true)?;
                self.emit(Effect::FollowupInteraction {
                    message,
                    ephemeral: *ephemeral,
                })?;
            }
            Step::SendMessage {
                channel_id,
                message,
                reply_to_message_id,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let reply_to_message_id = reply_to_message_id
                    .as_deref()
                    .map(|raw| self.snowflake_id(raw))
                    .transpose()?;
                let message = self.message(message, true)?;
                self.emit(Effect::SendMessage {
                    channel_id,
                    message,
                    reply_to_message_id,
                })?;
            }
            Step::SendTemporaryMessage {
                channel_id,
                message,
                delete_after_seconds,
            } => {
                debug_assert!(*delete_after_seconds > 0);
                debug_assert!(*delete_after_seconds <= MAX_TEMPORARY_MESSAGE_SECONDS);
                let channel_id = self.channel_target(channel_id)?;
                let message = self.message(message, true)?;
                self.emit(Effect::SendTemporaryMessage {
                    channel_id,
                    message,
                    delete_after_seconds: *delete_after_seconds,
                })?;
            }
            Step::TransferMessage {
                kind,
                source_channel_id,
                message_id,
                destination_channel_id,
            } => {
                self.emit(Effect::TransferMessage {
                    kind: *kind,
                    source_channel_id: self.channel_target(source_channel_id)?,
                    message_id: self.snowflake_id(message_id)?,
                    destination_channel_id: self.channel_target(destination_channel_id)?,
                })?;
            }
            Step::UpdateMessage { message } => {
                let message = self.message(message, false)?;
                self.emit(Effect::UpdateMessage { message })?;
            }
            Step::EditOriginalInteractionResponse { message } => {
                let message = self.message(message, false)?;
                self.emit(Effect::EditOriginalInteractionResponse { message })?;
            }
            Step::DeleteOriginalInteractionResponse => {
                self.emit(Effect::DeleteOriginalInteractionResponse)?;
            }
            Step::ShowModal { id, title, inputs } => {
                let title = self.render_required(title, MAX_MODAL_TITLE_LEN, "modal title")?;
                let inputs = self.modal_inputs(inputs)?;
                self.emit(Effect::ShowModal {
                    id: id.clone(),
                    title,
                    inputs,
                })?;
            }
            Step::CreateThreadFromMessage {
                name,
                auto_archive_minutes,
            } => {
                let name = self.render_required(name, MAX_THREAD_NAME_LEN, "thread name")?;
                self.emit(Effect::CreateThreadFromMessage {
                    name,
                    auto_archive_minutes: *auto_archive_minutes,
                })?;
            }
            Step::CreateThread {
                channel_id,
                name,
                private,
                auto_archive_minutes,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let name = self.render_required(name, MAX_THREAD_NAME_LEN, "thread name")?;
                self.emit(Effect::CreateThread {
                    channel_id,
                    name,
                    private: *private,
                    auto_archive_minutes: *auto_archive_minutes,
                })?;
            }
            Step::CreateChannel {
                name,
                kind,
                category_id,
                topic,
                slowmode_seconds,
            } => {
                let name = self.render_required(name, MAX_CHANNEL_NAME_LEN, "channel name")?;
                let category_id = category_id
                    .as_deref()
                    .map(|raw| self.channel_target(raw))
                    .transpose()?;
                let topic = self.render_optional(topic.as_deref(), MAX_CHANNEL_TOPIC_LEN);
                self.emit(Effect::CreateChannel {
                    name,
                    kind: *kind,
                    category_id,
                    topic,
                    slowmode_seconds: *slowmode_seconds,
                })?;
            }
            Step::CreateTemporaryVoice {
                name,
                category_id,
                user_limit,
            } => {
                let name = self.render_required(name, MAX_CHANNEL_NAME_LEN, "channel name")?;
                let category_id = category_id
                    .as_deref()
                    .map(|raw| self.channel_target(raw))
                    .transpose()?;
                self.emit(Effect::CreateTemporaryVoice {
                    name,
                    category_id,
                    user_limit: *user_limit,
                })?;
            }
            Step::DeleteChannel { channel_id, reason } => {
                let channel_id = self.channel_target(channel_id)?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::DeleteChannel { channel_id, reason })?;
            }
            Step::SetChannelPermission {
                channel_id,
                target_kind,
                target_id,
                preset,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let target_id = self.snowflake_id(target_id)?;
                self.emit(Effect::SetChannelPermission {
                    channel_id,
                    target_kind: *target_kind,
                    target_id,
                    preset: *preset,
                })?;
            }
            Step::UpdateThread {
                thread_id,
                name,
                archived,
                locked,
            } => {
                let thread_id = self.channel_target(thread_id)?;
                let name = self.render_optional(name.as_deref(), MAX_THREAD_NAME_LEN);
                self.emit(Effect::UpdateThread {
                    thread_id,
                    name,
                    archived: *archived,
                    locked: *locked,
                })?;
            }
            Step::CreateForumPost {
                channel_id,
                title,
                content,
                embeds,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let title = self.render_required(title, MAX_THREAD_NAME_LEN, "forum post title")?;
                let content = self.render_optional(content.as_deref(), MAX_MESSAGE_LEN);
                let (embeds, _) = self.embeds(embeds)?;
                if content.is_none() && embeds.is_empty() {
                    return Err(RunError::EmptyMessage);
                }
                self.emit(Effect::CreateForumPost {
                    channel_id,
                    title,
                    content,
                    embeds,
                })?;
            }
            Step::JoinThread { thread_id } => {
                let thread_id = self.channel_target(thread_id)?;
                self.emit(Effect::JoinThread { thread_id })?;
            }
            Step::AddThreadMember {
                thread_id,
                member_id,
            } => {
                let thread_id = self.channel_target(thread_id)?;
                let member_id = self.member_id(member_id)?;
                self.emit(Effect::AddThreadMember {
                    thread_id,
                    member_id,
                })?;
            }
            Step::RemoveThreadMember {
                thread_id,
                member_id,
            } => {
                let thread_id = self.channel_target(thread_id)?;
                let member_id = self.member_id(member_id)?;
                self.emit(Effect::RemoveThreadMember {
                    thread_id,
                    member_id,
                })?;
            }
            Step::PinMessage {
                channel_id,
                message_id,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let message_id = self.snowflake_id(message_id)?;
                self.emit(Effect::PinMessage {
                    channel_id,
                    message_id,
                })?;
            }
            Step::UnpinMessage {
                channel_id,
                message_id,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let message_id = self.snowflake_id(message_id)?;
                self.emit(Effect::UnpinMessage {
                    channel_id,
                    message_id,
                })?;
            }
            Step::PublishMessage {
                channel_id,
                message_id,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let message_id = self.snowflake_id(message_id)?;
                self.emit(Effect::PublishMessage {
                    channel_id,
                    message_id,
                })?;
            }
            Step::BulkDeleteMessages { channel_id, count } => {
                let channel_id = self.channel_target(channel_id)?;
                self.emit(Effect::BulkDeleteMessages {
                    channel_id,
                    count: *count,
                })?;
            }
            Step::AddRole(role_id) => {
                let role_id = self.snowflake_id(role_id)?;
                self.emit(Effect::AddRole { role_id })?;
                if !self.roles.contains(&role_id) {
                    self.roles.push(role_id);
                }
            }
            Step::RemoveRole(role_id) => {
                let role_id = self.snowflake_id(role_id)?;
                self.emit(Effect::RemoveRole { role_id })?;
                self.roles.retain(|role| *role != role_id);
            }
            Step::Timeout {
                member_id,
                seconds,
                reason,
            } => self.emit(Effect::Timeout {
                member_id: self.member_id(member_id)?,
                seconds: *seconds,
                reason: self.render_optional(reason.as_deref(), 512),
            })?,
            Step::Kick { member_id, reason } => self.emit(Effect::Kick {
                member_id: self.member_id(member_id)?,
                reason: self.render_optional(reason.as_deref(), 512),
            })?,
            Step::Ban { member_id, reason } => self.emit(Effect::Ban {
                member_id: self.member_id(member_id)?,
                reason: self.render_optional(reason.as_deref(), 512),
            })?,
            Step::Unban { user_id, reason } => self.emit(Effect::Unban {
                user_id: self.member_id(user_id)?,
                reason: self.render_optional(reason.as_deref(), 512),
            })?,
            Step::RemoveTimeout { member_id, reason } => self.emit(Effect::RemoveTimeout {
                member_id: self.member_id(member_id)?,
                reason: self.render_optional(reason.as_deref(), 512),
            })?,
            Step::SetNickname {
                member_id,
                nickname,
                reason,
            } => self.emit(Effect::SetNickname {
                member_id: self.member_id(member_id)?,
                nickname: self.render_optional(nickname.as_deref(), MAX_NICKNAME_LEN),
                reason: self.render_optional(reason.as_deref(), 512),
            })?,
            Step::ModerateVoice {
                member_id,
                action,
                channel_id,
                reason,
            } => {
                let member_id = self.member_id(member_id)?;
                let channel_id = channel_id
                    .as_deref()
                    .map(|raw| self.channel_target(raw))
                    .transpose()?;
                self.emit(Effect::ModerateVoice {
                    member_id,
                    action: *action,
                    channel_id,
                    reason: self.render_optional(reason.as_deref(), 512),
                })?;
            }
            Step::SetMemberRole {
                action,
                member_id,
                role_id,
                reason,
            } => {
                let member_id = self.member_id(member_id)?;
                let role_id = self.role_target(role_id)?;
                self.emit(Effect::SetMemberRole {
                    action: *action,
                    member_id,
                    role_id,
                    reason: self.render_optional(reason.as_deref(), 512),
                })?;
            }
            Step::CreateRole {
                name,
                color,
                hoist,
                mentionable,
                reason,
            } => {
                let name = self.render_required(name, MAX_ROLE_NAME_LEN, "role name")?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::CreateRole {
                    name,
                    color: *color,
                    hoist: *hoist,
                    mentionable: *mentionable,
                    reason,
                })?;
            }
            Step::UpdateRole {
                role_id,
                name,
                color,
                hoist,
                mentionable,
                reason,
            } => {
                let role_id = self.role_target(role_id)?;
                let name = self.render_required(name, MAX_ROLE_NAME_LEN, "role name")?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::UpdateRole {
                    role_id,
                    name,
                    color: *color,
                    hoist: *hoist,
                    mentionable: *mentionable,
                    reason,
                })?;
            }
            Step::SetRolePosition {
                role_id,
                position,
                reason,
            } => {
                self.emit(Effect::SetRolePosition {
                    role_id: self.role_target(role_id)?,
                    position: *position,
                    reason: self.render_optional(reason.as_deref(), 512),
                })?;
            }
            Step::UpdateGuild { name, icon, reason } => {
                let name = self.render_optional(name.as_deref(), MAX_GUILD_NAME_LEN);
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::UpdateGuild {
                    name,
                    icon: icon.clone(),
                    reason,
                })?;
            }
            Step::UpdateGuildWidget {
                enabled,
                channel_id,
                clear_channel,
                reason,
            } => {
                let channel_id = channel_id
                    .as_deref()
                    .map(|id| self.channel_target(id))
                    .transpose()?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::UpdateGuildWidget {
                    enabled: *enabled,
                    channel_id,
                    clear_channel: *clear_channel,
                    reason,
                })?;
            }
            Step::UpdateGuildRulesChannel {
                channel_id,
                clear_channel,
                reason,
            } => {
                let channel_id = channel_id
                    .as_deref()
                    .map(|id| self.channel_target(id))
                    .transpose()?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::UpdateGuildRulesChannel {
                    channel_id,
                    clear_channel: *clear_channel,
                    reason,
                })?;
            }
            Step::UpdateGuildPublicUpdatesChannel {
                channel_id,
                clear_channel,
                reason,
            } => {
                let channel_id = channel_id
                    .as_deref()
                    .map(|id| self.channel_target(id))
                    .transpose()?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::UpdateGuildPublicUpdatesChannel {
                    channel_id,
                    clear_channel: *clear_channel,
                    reason,
                })?;
            }
            Step::UpdateGuildSystemChannel {
                channel_id,
                clear_channel,
                reason,
            } => {
                let channel_id = channel_id
                    .as_deref()
                    .map(|id| self.channel_target(id))
                    .transpose()?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::UpdateGuildSystemChannel {
                    channel_id,
                    clear_channel: *clear_channel,
                    reason,
                })?;
            }
            Step::DeleteRole { role_id, reason } => {
                let role_id = self.role_target(role_id)?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::DeleteRole { role_id, reason })?;
            }
            Step::CreateGuildSticker {
                name,
                description,
                tags,
                file,
                reason,
            } => {
                let name = self.render_required(name, 30, "sticker name")?;
                let description = self.render_required(description, 100, "sticker description")?;
                let tags = self.render_required(tags, 200, "sticker tags")?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::CreateGuildSticker {
                    name,
                    description,
                    tags,
                    file: file.clone(),
                    reason,
                })?;
            }
            Step::UpdateGuildSticker {
                sticker_id,
                name,
                description,
                tags,
                reason,
            } => {
                let sticker_id = self.sticker_target(sticker_id)?;
                let name = self.render_required(name, 30, "sticker name")?;
                let description = self.render_required(description, 100, "sticker description")?;
                let tags = self.render_required(tags, 200, "sticker tags")?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::UpdateGuildSticker {
                    sticker_id,
                    name,
                    description,
                    tags,
                    reason,
                })?;
            }
            Step::CreateGuildEmoji {
                name,
                image,
                reason,
            } => {
                let name = self.render_required(name, 32, "emoji name")?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::CreateGuildEmoji {
                    name,
                    image: image.clone(),
                    reason,
                })?;
            }
            Step::DeleteGuildEmoji { emoji_id, reason } => {
                let emoji_id = self.emoji_target(emoji_id)?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::DeleteGuildEmoji { emoji_id, reason })?;
            }
            Step::UpdateGuildEmoji {
                emoji_id,
                name,
                reason,
            } => {
                let emoji_id = self.emoji_target(emoji_id)?;
                let name = self.render_required(name, 32, "emoji name")?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::UpdateGuildEmoji {
                    emoji_id,
                    name,
                    reason,
                })?;
            }
            Step::DeleteGuildSticker { sticker_id, reason } => {
                let sticker_id = self.sticker_target(sticker_id)?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::DeleteGuildSticker { sticker_id, reason })?;
            }
            Step::CreateAutoModRule {
                name,
                keywords,
                custom_message,
                alert_channel_id,
                reason,
            } => {
                let name =
                    self.render_required(name, MAX_AUTOMOD_RULE_NAME_LEN, "AutoMod rule name")?;
                let custom_message =
                    self.render_optional(custom_message.as_deref(), MAX_AUTOMOD_CUSTOM_MESSAGE_LEN);
                let alert_channel_id = alert_channel_id
                    .as_deref()
                    .map(|raw| self.channel_target(raw))
                    .transpose()?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::CreateAutoModRule {
                    name,
                    keywords: keywords.clone(),
                    custom_message,
                    alert_channel_id,
                    reason,
                })?;
            }
            Step::UpdateAutoModRule {
                rule_id,
                name,
                enabled,
                reason,
            } => {
                let rule_id = self.snowflake_id(rule_id)?;
                let name =
                    self.render_required(name, MAX_AUTOMOD_RULE_NAME_LEN, "AutoMod rule name")?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::UpdateAutoModRule {
                    rule_id,
                    name,
                    enabled: *enabled,
                    reason,
                })?;
            }
            Step::DeleteAutoModRule { rule_id, reason } => {
                let rule_id = self.snowflake_id(rule_id)?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::DeleteAutoModRule { rule_id, reason })?;
            }
            Step::DeleteMessage => self.emit(Effect::DeleteMessage)?,
            Step::DeleteMessageById {
                channel_id,
                message_id,
                reason,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let message_id = self.snowflake_id(message_id)?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::DeleteMessageById {
                    channel_id,
                    message_id,
                    reason,
                })?;
            }
            Step::EditMessage {
                channel_id,
                message_id,
                message,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let message_id = self.snowflake_id(message_id)?;
                let message = self.message(message, false)?;
                self.emit(Effect::EditMessage {
                    channel_id,
                    message_id,
                    message,
                })?;
            }
            Step::ClearReactions {
                channel_id,
                message_id,
                emoji,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let message_id = self.snowflake_id(message_id)?;
                // Without an emoji every reaction goes: a variable that came out
                // empty must not widen what is cleared.
                let emoji = emoji.as_ref().map(|emoji| self.emoji(emoji)).transpose()?;
                self.emit(Effect::ClearReactions {
                    channel_id,
                    message_id,
                    emoji,
                })?;
            }
            Step::RemoveUserReaction {
                channel_id,
                message_id,
                user_id,
                emoji,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let message_id = self.snowflake_id(message_id)?;
                let user_id = self.snowflake_id(user_id)?;
                let emoji = self.emoji(emoji)?;
                self.emit(Effect::RemoveUserReaction {
                    channel_id,
                    message_id,
                    user_id,
                    emoji,
                })?;
            }
            Step::EndPoll {
                channel_id,
                message_id,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let message_id = self.snowflake_id(message_id)?;
                self.emit(Effect::EndPoll {
                    channel_id,
                    message_id,
                })?;
            }
            Step::CreateInvite {
                channel_id,
                max_age_seconds,
                max_uses,
                temporary,
                reason,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::CreateInvite {
                    channel_id,
                    max_age_seconds: *max_age_seconds,
                    max_uses: *max_uses,
                    temporary: *temporary,
                    reason,
                })?;
            }
            Step::DeleteInvite { code, reason } => {
                let code = self.invite_target(code)?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::DeleteInvite { code, reason })?;
            }
            Step::CreateScheduledEvent {
                name,
                description,
                starts_in_minutes,
                starts_at,
                duration_minutes,
                location,
                reason,
            } => {
                let name =
                    self.render_required(name, MAX_EVENT_NAME_LEN, "scheduled event name")?;
                let description =
                    self.render_optional(description.as_deref(), MAX_EVENT_DESCRIPTION_LEN);
                let location = self.render_required(
                    location,
                    MAX_EVENT_LOCATION_LEN,
                    "scheduled event location",
                )?;
                let reason = self.render_optional(reason.as_deref(), 512);
                let starts_at = starts_at
                    .as_deref()
                    .map(|template| self.scheduled_event_start(template))
                    .transpose()?;
                self.emit(Effect::CreateScheduledEvent {
                    name,
                    description,
                    starts_in_minutes: *starts_in_minutes,
                    starts_at,
                    duration_minutes: *duration_minutes,
                    location,
                    reason,
                })?;
            }
            Step::UpdateScheduledEvent {
                event_id,
                name,
                description,
                reason,
            } => {
                let event_id = self.scheduled_event_target(event_id)?;
                let name =
                    self.render_required(name, MAX_EVENT_NAME_LEN, "scheduled event name")?;
                let description =
                    self.render_optional(description.as_deref(), MAX_EVENT_DESCRIPTION_LEN);
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::UpdateScheduledEvent {
                    event_id,
                    name,
                    description,
                    reason,
                })?;
            }
            Step::DeleteScheduledEvent { event_id, reason } => {
                let event_id = self.scheduled_event_target(event_id)?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::DeleteScheduledEvent { event_id, reason })?;
            }
            Step::CreateWebhook {
                channel_id,
                name,
                reason,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let name = self.render_required(name, MAX_WEBHOOK_NAME_LEN, "webhook name")?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::CreateWebhook {
                    channel_id,
                    name,
                    reason,
                })?;
            }
            Step::UpdateWebhook {
                webhook_id,
                name,
                channel_id,
                reason,
            } => {
                let webhook_id = self.webhook_target(webhook_id)?;
                let name = self.render_required(name, MAX_WEBHOOK_NAME_LEN, "webhook name")?;
                let channel_id = channel_id
                    .as_deref()
                    .map(|raw| self.channel_target(raw))
                    .transpose()?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::UpdateWebhook {
                    webhook_id,
                    name,
                    channel_id,
                    reason,
                })?;
            }
            Step::ExecuteWebhook {
                webhook_id,
                thread_id,
                username,
                avatar_url,
                message,
            } => {
                let webhook_id = self.webhook_target(webhook_id)?;
                let thread_id = thread_id
                    .as_deref()
                    .map(|raw| self.channel_target(raw))
                    .transpose()?;
                let username = self.render_optional(username.as_deref(), MAX_WEBHOOK_NAME_LEN);
                let message = self.message(message, true)?;
                self.emit(Effect::ExecuteWebhook {
                    webhook_id,
                    thread_id,
                    username,
                    avatar_url: avatar_url.clone(),
                    message,
                })?;
            }
            Step::DeleteWebhook { webhook_id, reason } => {
                let webhook_id = self.webhook_target(webhook_id)?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::DeleteWebhook { webhook_id, reason })?;
            }
            Step::CreateStageInstance {
                channel_id,
                topic,
                reason,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let topic = self.render_required(topic, MAX_STAGE_TOPIC_LEN, "stage topic")?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::CreateStageInstance {
                    channel_id,
                    topic,
                    reason,
                })?;
            }
            Step::UpdateStageInstance {
                channel_id,
                topic,
                reason,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let topic = self.render_required(topic, MAX_STAGE_TOPIC_LEN, "stage topic")?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::UpdateStageInstance {
                    channel_id,
                    topic,
                    reason,
                })?;
            }
            Step::DeleteStageInstance { channel_id, reason } => {
                let channel_id = self.channel_target(channel_id)?;
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::DeleteStageInstance { channel_id, reason })?;
            }
            Step::UpdateChannel {
                channel_id,
                name,
                topic,
                slowmode_seconds,
                reason,
            } => {
                let channel_id = self.channel_target(channel_id)?;
                let name = self.render_optional(name.as_deref(), MAX_CHANNEL_NAME_LEN);
                let topic = self.render_optional(topic.as_deref(), MAX_CHANNEL_TOPIC_LEN);
                if name.is_none() && topic.is_none() && slowmode_seconds.is_none() {
                    return Err(RunError::EmptyField("channel update"));
                }
                let reason = self.render_optional(reason.as_deref(), 512);
                self.emit(Effect::UpdateChannel {
                    channel_id,
                    name,
                    topic,
                    slowmode_seconds: *slowmode_seconds,
                    reason,
                })?;
            }
            Step::TriggerTyping { channel_id } => {
                let channel_id = self.channel_target(channel_id)?;
                self.emit(Effect::TriggerTyping { channel_id })?;
            }
            Step::DirectMessage { member_id, content } => self.emit(Effect::DirectMessage {
                member_id: self.member_id(member_id)?,
                content: self.render_required(content, MAX_MESSAGE_LEN, "direct message")?,
            })?,
            Step::React(emoji) => self.emit(Effect::React {
                emoji: self.emoji(emoji)?,
            })?,
            Step::DebugLog { message } => {
                let message = redact_server_templates(message);
                self.emit(Effect::DebugLog {
                    message: self.render_required(&message, MAX_DEBUG_LOG_LEN, "debug message")?,
                })?;
            }
            Step::TraceBranch { label } => {
                let label = redact_server_templates(label);
                self.emit(Effect::TraceBranch {
                    label: self.render_required(&label, MAX_DEBUG_LOG_LEN, "trace label")?,
                })?;
            }
            Step::MeasureDuration { label, steps } => {
                let start = self.effects.len();
                let flow = self.block(steps)?;
                let effects = self.effects.split_off(start);
                let label = redact_server_templates(label);
                self.effects.push(Effect::MeasureDuration {
                    label: self.render_required(&label, MAX_DEBUG_LOG_LEN, "duration label")?,
                    effects,
                });
                return Ok(flow);
            }
            Step::IncrementMetric { name, by } => {
                let by = number(&self.eval(by)?)?;
                if by < 1 {
                    return Err(RunError::InvalidMetricIncrement(by));
                }
                self.emit(Effect::IncrementMetric {
                    name: name.clone(),
                    by,
                })?;
            }
            Step::Sample {
                rate_percent,
                steps,
            } => {
                if self.random.between(1, 100) <= i64::from(*rate_percent) {
                    return self.block(steps);
                }
            }
            Step::NotifyOwner { message } => {
                let message = redact_server_templates(message);
                self.emit(Effect::NotifyOwner {
                    message: self.render_required(
                        &message,
                        MAX_MESSAGE_LEN,
                        "owner notification",
                    )?,
                })?;
            }
            Step::If {
                condition,
                then_steps,
                else_steps,
            } => {
                let branch = if self.eval(condition)?.is_truthy() {
                    then_steps
                } else {
                    else_steps
                };
                return self.block(branch);
            }
            Step::Assert { condition, message } => {
                if !self.eval(condition)?.is_truthy() {
                    let message = truncate_chars(&self.eval(message)?.to_string(), 256);
                    return Err(RunError::AssertionFailed(if message.trim().is_empty() {
                        ASSERTION_FAILED.to_owned()
                    } else {
                        message
                    }));
                }
            }
            Step::Throw { message } => {
                let message = truncate_chars(&self.eval(message)?.to_string(), 256);
                return Err(RunError::Thrown(if message.trim().is_empty() {
                    THROWN.to_owned()
                } else {
                    message
                }));
            }
            Step::TryCatch {
                try_steps,
                catch_steps,
                error_var,
            } => match self.block(try_steps) {
                Ok(flow) => return Ok(flow),
                Err(RunError::TooMuchWork) => return Err(RunError::TooMuchWork),
                Err(error) => {
                    self.locals
                        .insert(error_var.clone(), Value::Text(error.to_string()));
                    return self.block(catch_steps);
                }
            },
            Step::Switch {
                value,
                cases,
                default_steps,
            } => {
                let value = self.eval(value)?;
                for (case_value, steps) in cases {
                    if compare(CompareOp::Equal, &value, &self.eval(case_value)?)? {
                        return self.block(steps);
                    }
                }
                return self.block(default_steps);
            }
            Step::Set { scope, name, value } => {
                let value = self.eval(value)?;
                self.set(*scope, name, value)?;
            }
            Step::SetStored { scope, name, value } => {
                let name = variable_name(self.eval(name)?)?;
                let value = self.eval(value)?;
                self.set(*scope, &name, value)?;
            }
            Step::SetWithTtl {
                scope,
                name,
                value,
                ttl_seconds,
            } => {
                let ttl_seconds = number(&self.eval(ttl_seconds)?)?;
                if !(1..=MAX_VARIABLE_TTL_SECONDS).contains(&ttl_seconds) {
                    return Err(RunError::InvalidVariableTtl(ttl_seconds));
                }
                let expires_at = self
                    .context
                    .now_unix
                    .unwrap_or_else(current_unix_seconds)
                    .checked_add(ttl_seconds)
                    .ok_or(RunError::Overflow)?;
                let value = self.eval(value)?;
                self.set_with_expiry(*scope, name, value, expires_at)?;
            }
            Step::Change { scope, name, by } => {
                let current = self.get(*scope, name);
                let by = self.eval(by)?;
                let value = math(MathOp::Add, &current, &by)?;
                self.set(*scope, name, value)?;
            }
            Step::CompareAndSet {
                scope,
                name,
                expected,
                value,
                result_var,
            } => {
                let expected = self.eval(expected)?;
                let matched = self.get(*scope, name).reads_as(&expected);
                if matched {
                    let value = self.eval(value)?;
                    self.set(*scope, name, value)?;
                }
                self.set(Scope::Local, result_var, Value::Bool(matched))?;
            }
            Step::Delete { scope, name } => self.delete(*scope, name),
            Step::AppendList {
                scope,
                name,
                item,
                unique,
            } => {
                let item = self.eval(item)?;
                let mut list = native_list(self.get(*scope, name));
                if !*unique || !list.iter().any(|entry| entry.reads_as(&item)) {
                    list.push(item);
                }
                self.set(*scope, name, Value::List(list))?;
            }
            Step::RemoveList { scope, name, item } => {
                let item = self.eval(item)?;
                let mut list = native_list(self.get(*scope, name));
                list.retain(|entry| !entry.reads_as(&item));
                self.set(*scope, name, Value::List(list))?;
            }
            Step::SetObjectField {
                scope,
                name,
                key,
                value,
            } => {
                let key = self.eval(key)?.to_string();
                let value = self.eval(value)?;
                let mut object = native_object(self.get(*scope, name));
                object.insert(key, value);
                self.set(*scope, name, Value::Object(object))?;
            }
            Step::Transaction(steps) => {
                let changed_before = self.changed.clone();
                let warnings_before = self.changed_warnings.clone();
                let locals_before = self.locals.clone();
                match self.block(steps) {
                    Ok(flow) => return Ok(flow),
                    Err(error) => {
                        self.changed = changed_before;
                        self.changed_warnings = warnings_before;
                        self.locals = locals_before;
                        return Err(error);
                    }
                }
            }
            Step::AcquireMutex {
                scope,
                name,
                ttl_seconds,
                result_var,
            } => {
                let ttl_seconds = number(&self.eval(ttl_seconds)?)?;
                if !(1..=MAX_MUTEX_TTL_SECONDS).contains(&ttl_seconds) {
                    return Err(RunError::InvalidMutexTtl(ttl_seconds));
                }
                if self.has_var(*scope, name) {
                    self.set(Scope::Local, result_var, Value::Null(()))?;
                } else {
                    let now = self.context.now_unix.unwrap_or_else(current_unix_seconds);
                    let expires_at = now.checked_add(ttl_seconds).ok_or(RunError::Overflow)?;
                    let token = generate_uuid_v4(self.random);
                    self.set_with_expiry(*scope, name, Value::Text(token.clone()), expires_at)?;
                    self.set(Scope::Local, result_var, Value::Text(token))?;
                }
            }
            Step::ReleaseMutex { scope, name, token } => {
                let token = self.eval(token)?;
                if self.get(*scope, name) == token && !matches!(token, Value::Null(())) {
                    self.delete(*scope, name);
                }
            }
            Step::WarnMember { member_id, reason } => {
                self.warn_member(member_id, reason.as_deref())?;
            }
            Step::RemoveWarning { member_id, number } => {
                let number = self.eval(number)?;
                self.remove_warning(member_id, &number)?;
            }
            Step::ClearWarnings { member_id } => self.clear_warnings(member_id)?,
            Step::SetScore {
                scope,
                name,
                participant,
                score,
            } => {
                let participant = self.eval(participant)?.to_string();
                let score = number(&self.eval(score)?)?;
                let mut scores = native_object(self.get(*scope, name));
                scores.insert(participant, Value::Number(score));
                self.set(*scope, name, Value::Object(scores))?;
            }
            Step::ChangeScore {
                scope,
                name,
                participant,
                by,
            } => {
                let participant = self.eval(participant)?.to_string();
                let by = number(&self.eval(by)?)?;
                let mut scores = native_object(self.get(*scope, name));
                let current = scores
                    .get(&participant)
                    .map(number)
                    .transpose()?
                    .unwrap_or(0);
                let score = current.checked_add(by).ok_or(RunError::Overflow)?;
                scores.insert(participant, Value::Number(score));
                self.set(*scope, name, Value::Object(scores))?;
            }
            Step::ScheduleTask {
                timestamp,
                event_name,
                payload,
                result_scope,
                result_name,
            } => {
                let timestamp = timestamp_value(&self.eval(timestamp)?)?;
                let now = self.context.now_unix.unwrap_or_else(current_unix_seconds);
                if timestamp <= now {
                    return Err(RunError::InvalidTimestamp);
                }
                let payload = self.eval(payload)?;
                self.emit(Effect::ScheduleTask {
                    timestamp,
                    event_name: event_name.clone(),
                    payload,
                    result_scope: *result_scope,
                    result_name: result_name.clone(),
                })?;
            }
            Step::CancelTask { task_id } => {
                let task_id = self.eval(task_id)?.to_string();
                let task_id = self.task_target(&task_id)?;
                self.emit(Effect::CancelTask { task_id })?;
            }
            Step::Wait(seconds) => {
                self.waited += seconds;
                if self.waited > MAX_TOTAL_WAIT_SECONDS {
                    return Err(RunError::TooMuchWaiting);
                }
                self.emit(Effect::Wait { seconds: *seconds })?;
            }
            Step::WaitUntil(timestamp) => {
                let timestamp = timestamp_value(&self.eval(timestamp)?)?;
                let now = self.context.now_unix.unwrap_or_else(current_unix_seconds);
                let seconds = timestamp.saturating_sub(now);
                let seconds = u32::try_from(seconds).map_err(|_| RunError::WaitUntilTooFar)?;
                if seconds > MAX_WAIT_SECONDS {
                    return Err(RunError::WaitUntilTooFar);
                }
                self.waited = self
                    .waited
                    .checked_add(seconds)
                    .ok_or(RunError::TooMuchWaiting)?;
                if self.waited > MAX_TOTAL_WAIT_SECONDS {
                    return Err(RunError::TooMuchWaiting);
                }
                self.emit(Effect::WaitUntil { timestamp })?;
            }
            Step::Subflow {
                parameters,
                arguments,
                steps,
            } => {
                let arguments = arguments
                    .iter()
                    .map(|argument| self.eval(argument))
                    .collect::<Result<Vec<_>, _>>()?;
                let previous: Vec<_> = parameters
                    .iter()
                    .map(|parameter| (parameter.clone(), self.locals.get(parameter).cloned()))
                    .collect();
                for (parameter, argument) in parameters.iter().zip(arguments) {
                    self.set(Scope::Local, parameter, argument)?;
                }
                let flow = self.block(steps);
                for (parameter, prior) in previous {
                    if let Some(prior) = prior {
                        self.locals.insert(parameter, prior);
                    } else {
                        self.locals.remove(&parameter);
                    }
                }
                let flow = flow?;
                match flow {
                    Flow::Stop => return Ok(Flow::Stop),
                    Flow::Return(value) => {
                        if let Some(value) = value {
                            self.set(Scope::Local, "result", value)?;
                        }
                    }
                    Flow::Continue => {}
                    Flow::Break | Flow::NextIteration => unreachable!("validated loop control"),
                }
            }
            Step::EmitCustomEvent { name, payload } => {
                if self.custom_event_depth >= MAX_CUSTOM_EVENT_DEPTH {
                    return Err(RunError::CustomEventDepth);
                }
                let payload = self.eval(payload)?;
                let handlers = self.custom_events.get(name).cloned().unwrap_or_default();
                let previous_payload = self.custom_event_payload.replace(payload);
                self.custom_event_depth += 1;
                let result = (|| {
                    for handler in handlers {
                        let steps = self
                            .handlers
                            .get(handler)
                            .expect("validated custom event handler")
                            .steps
                            .clone();
                        if matches!(self.block(&steps)?, Flow::Stop) {
                            return Ok(Flow::Stop);
                        }
                    }
                    Ok(Flow::Continue)
                })();
                self.custom_event_depth -= 1;
                self.custom_event_payload = previous_payload;
                if matches!(result?, Flow::Stop) {
                    return Ok(Flow::Stop);
                }
            }
            Step::Return(value) => {
                return Ok(Flow::Return(
                    value.as_ref().map(|value| self.eval(value)).transpose()?,
                ));
            }
            Step::Stop => return Ok(Flow::Stop),
            Step::Suggest {
                list,
                only_matching,
            } => {
                let list = self.eval(list)?;
                self.suggest(list, *only_matching)?;
            }
            Step::Confirm {
                confirmation,
                message,
                ephemeral,
                yes_label,
                no_label,
                style,
            } => {
                let message = self.message(message, true)?;
                let label = |template: &str| {
                    self.render_required(template, MAX_BUTTON_LABEL_LEN, "button label")
                };
                let (yes_label, no_label) = (label(yes_label)?, label(no_label)?);
                let effect = Effect::Confirm {
                    message,
                    ephemeral: *ephemeral,
                    yes_label,
                    no_label,
                    style: *style,
                    run: Box::new(PausedRun::new(
                        confirmation.clone(),
                        &self.locals,
                        (self.cooldown_remaining, self.cooldown_until),
                        self.context,
                    )),
                };
                self.emit(effect)?;
                return Ok(Flow::Stop);
            }
            Step::Paginate {
                title,
                list,
                per_page,
                ephemeral,
            } => {
                let items = list_items(self.eval(list)?).ok_or(RunError::InvalidPages)?;
                self.spend(items.len())?;
                // A full page always fits in the embed, line breaks included.
                let room = MAX_EMBED_DESCRIPTION_LEN / usize::from(*per_page) - 1;
                let items = items
                    .iter()
                    .map(|item| truncate_chars(item.to_string().trim(), room))
                    .filter(|item| !item.is_empty())
                    .collect();
                let title = self.render_required(title, MAX_EMBED_TITLE_LEN, "page title")?;
                self.emit(Effect::Paginate {
                    title,
                    items,
                    per_page: *per_page,
                    ephemeral: *ephemeral,
                })?;
            }
            Step::Repeat {
                count,
                index_var,
                body,
            } => {
                let raw_count = number(&self.eval(count)?)?;
                let max = i64::try_from(MAX_REPEAT_COUNT).unwrap_or(i64::MAX);
                if raw_count < 0 || raw_count > max {
                    return Err(RunError::InvalidRepeatCount(raw_count));
                }
                for index in 1..=raw_count {
                    if let Some(name) = index_var {
                        self.set(Scope::Local, name, Value::Number(index))?;
                    }
                    match self.block(body)? {
                        Flow::Continue | Flow::NextIteration => {}
                        Flow::Break => break,
                        Flow::Return(value) => return Ok(Flow::Return(value)),
                        Flow::Stop => return Ok(Flow::Stop),
                    }
                }
            }
            Step::While {
                condition,
                max_turns,
                body,
            } => {
                let mut turns = 0;
                while self.eval(condition)?.is_truthy() {
                    if turns == *max_turns {
                        return Err(RunError::WhileNotOver(*max_turns));
                    }
                    turns += 1;
                    match self.block(body)? {
                        Flow::Continue | Flow::NextIteration => {}
                        Flow::Break => break,
                        Flow::Return(value) => return Ok(Flow::Return(value)),
                        Flow::Stop => return Ok(Flow::Stop),
                    }
                }
            }
            Step::ForEach {
                list,
                separator,
                item_var,
                body,
            } => {
                let raw = self.eval(list)?.to_string();
                let items: Vec<String> = raw
                    .split(separator.as_str())
                    .map(|item| item.trim().to_owned())
                    .filter(|item| !item.is_empty())
                    .collect();
                if items.len() > MAX_REPEAT_COUNT {
                    return Err(RunError::InvalidRepeatCount(
                        i64::try_from(items.len()).unwrap_or(i64::MAX),
                    ));
                }
                for item in items {
                    self.set(Scope::Local, item_var, Value::Text(item))?;
                    match self.block(body)? {
                        Flow::Continue | Flow::NextIteration => {}
                        Flow::Break => break,
                        Flow::Return(value) => return Ok(Flow::Return(value)),
                        Flow::Stop => return Ok(Flow::Stop),
                    }
                }
            }
            Step::ForEachValue {
                list,
                item_var,
                index_var,
                body,
            } => {
                let Value::List(items) = self.eval(list)? else {
                    return Err(RunError::InvalidNativeList);
                };
                if items.len() > MAX_REPEAT_COUNT {
                    return Err(RunError::InvalidRepeatCount(
                        i64::try_from(items.len()).unwrap_or(i64::MAX),
                    ));
                }
                for (index, item) in items.into_iter().enumerate() {
                    self.set(Scope::Local, item_var, item)?;
                    if let Some(name) = index_var {
                        self.set(
                            Scope::Local,
                            name,
                            Value::Number(i64::try_from(index).unwrap_or(i64::MAX)),
                        )?;
                    }
                    match self.block(body)? {
                        Flow::Continue | Flow::NextIteration => {}
                        Flow::Break => break,
                        Flow::Return(value) => return Ok(Flow::Return(value)),
                        Flow::Stop => return Ok(Flow::Stop),
                    }
                }
            }
            Step::Break => return Ok(Flow::Break),
            Step::Continue => return Ok(Flow::NextIteration),
            Step::Cooldown {
                scope,
                key,
                seconds,
                on_cooldown,
            } => {
                let secs = number(&self.eval(seconds)?)?;
                if !(1..=MAX_COOLDOWN_SECONDS).contains(&secs) {
                    return Err(RunError::InvalidCooldown(secs));
                }
                let now = self.context.now_unix.unwrap_or_else(current_unix_seconds);
                let storage_key = format!("__cd_{key}");
                let until = self.get(*scope, &storage_key).as_number().unwrap_or(0);
                if until > now {
                    self.cooldown_remaining = until - now;
                    self.cooldown_until = until;
                    return self.block(on_cooldown);
                }
                let next_until = now.saturating_add(secs);
                self.set(*scope, &storage_key, Value::Number(next_until))?;
                self.cooldown_remaining = 0;
                self.cooldown_until = next_until;
            }
            Step::Parallel(steps) => {
                let (effects, count) = self.capture_effects(steps)?;
                self.emit_group(Effect::Parallel { effects }, count)?;
            }
            Step::Retry {
                attempts,
                backoff_seconds,
                action,
            } => {
                let (mut effects, count) =
                    self.capture_effects(std::slice::from_ref(action.as_ref()))?;
                debug_assert_eq!(effects.len(), 1);
                self.emit_group(
                    Effect::Retry {
                        attempts: *attempts,
                        backoff_seconds: *backoff_seconds,
                        effect: Box::new(effects.pop().expect("one checked action")),
                    },
                    count,
                )?;
            }
            Step::ActionTimeout { seconds, action } => {
                let (mut effects, count) =
                    self.capture_effects(std::slice::from_ref(action.as_ref()))?;
                debug_assert_eq!(effects.len(), 1);
                self.emit_group(
                    Effect::ActionTimeout {
                        seconds: *seconds,
                        effect: Box::new(effects.pop().expect("one checked action")),
                    },
                    count,
                )?;
            }
            Step::Debounce {
                scope,
                key,
                seconds,
                event_name,
                payload,
            } => {
                let seconds = number(&self.eval(seconds)?)?;
                if !(1..=MAX_COOLDOWN_SECONDS).contains(&seconds) {
                    return Err(RunError::InvalidCooldown(seconds));
                }
                let seconds =
                    u32::try_from(seconds).map_err(|_| RunError::InvalidCooldown(seconds))?;
                let scope_id = self.debounce_scope_id(*scope)?;
                let payload = self.eval(payload)?;
                self.emit(Effect::Debounce {
                    scope: *scope,
                    scope_id,
                    key: key.clone(),
                    seconds,
                    event_name: event_name.clone(),
                    payload,
                })?;
            }
            Step::RssSubscription { url, enabled } => self.emit(Effect::RssSubscription {
                url: url.clone(),
                enabled: *enabled,
            })?,
            Step::RssRead { url, event_name } => {
                if self.http_requests >= MAX_HTTP_REQUESTS_PER_RUN {
                    return Err(RunError::TooManyHttpRequests);
                }
                self.http_requests += 1;
                self.emit(Effect::RssRead {
                    url: self.render(url),
                    event_name: event_name.clone(),
                })?;
            }
            Step::WebsubPublish { hub, url } => {
                if self.http_requests >= MAX_HTTP_REQUESTS_PER_RUN {
                    return Err(RunError::TooManyHttpRequests);
                }
                self.http_requests += 1;
                self.emit(Effect::WebsubPublish {
                    hub: self.render(hub),
                    url: self.render(url),
                })?;
            }
            Step::HttpRequest {
                method,
                url,
                query,
                headers,
                auth,
                retry,
                timeout_seconds,
                pagination,
                body,
            } => {
                if self.http_requests >= MAX_HTTP_REQUESTS_PER_RUN {
                    return Err(RunError::TooManyHttpRequests);
                }
                self.http_requests += 1;
                let rendered_url = self.render(url).trim().to_owned();
                if !rendered_url.starts_with("https://")
                    || rendered_url.len() <= "https://".len()
                    || rendered_url
                        .chars()
                        .any(|c| c.is_whitespace() || c.is_control())
                {
                    return Err(RunError::InvalidHttpUrl);
                }
                let mut rendered_headers: Vec<_> = headers
                    .iter()
                    .map(|(name, value)| {
                        (name.clone(), self.render(value).replace(['\r', '\n'], " "))
                    })
                    .collect();
                if let Some(auth) = auth {
                    let value = match auth {
                        HttpAuth::Bearer { token } => format!("Bearer {}", self.render(token)),
                        HttpAuth::Basic { credentials } => {
                            format!("Basic {}", BASE64.encode(self.render(credentials)))
                        }
                    };
                    rendered_headers
                        .retain(|(name, _)| !name.eq_ignore_ascii_case("authorization"));
                    rendered_headers.push(("Authorization".to_owned(), value));
                }
                let rendered_query = query
                    .iter()
                    .map(|(name, value)| {
                        (
                            name.clone(),
                            truncate_chars(&self.render(value), MAX_HTTP_QUERY_VALUE_LEN),
                        )
                    })
                    .collect();
                let rendered_body = match body {
                    Some(HttpBody::Text(template)) => {
                        let body = truncate_chars(&self.render(template), MAX_HTTP_BODY_LEN);
                        (!body.is_empty()).then_some(body)
                    }
                    Some(HttpBody::Json(value)) => {
                        let body = serde_json::to_string(&self.eval(value)?)
                            .map_err(|_| RunError::InvalidJson)?;
                        if body.chars().count() > MAX_HTTP_BODY_LEN {
                            return Err(RunError::HttpBodyTooLong);
                        }
                        if !rendered_headers
                            .iter()
                            .any(|(name, _)| name.eq_ignore_ascii_case("content-type"))
                        {
                            rendered_headers
                                .push(("Content-Type".to_owned(), "application/json".to_owned()));
                        }
                        Some(body)
                    }
                    None => None,
                };
                self.effects.push(Effect::HttpRequest {
                    method: *method,
                    url: rendered_url,
                    query: rendered_query,
                    headers: rendered_headers,
                    retry: *retry,
                    timeout_seconds: *timeout_seconds,
                    pagination: pagination.clone(),
                    body: rendered_body,
                });
            }
            Step::DiscordRead {
                kind,
                identifier,
                auxiliary_id,
                attachment_index,
                limit,
            } => {
                self.effects.push(Effect::DiscordRead {
                    kind: *kind,
                    identifier: self.render(identifier).trim().to_owned(),
                    auxiliary_id: self.render(auxiliary_id).trim().to_owned(),
                    attachment_index: *attachment_index,
                    limit: *limit,
                });
            }
            Step::WebhookResponse {
                status,
                headers,
                body,
            } => {
                let mut rendered_headers: Vec<_> = headers
                    .iter()
                    .map(|(name, value)| {
                        (name.clone(), self.render(value).replace(['\r', '\n'], " "))
                    })
                    .collect();
                let rendered_body = if matches!(*status, 204 | 304) {
                    None
                } else {
                    match body {
                        Some(HttpBody::Text(template)) => {
                            let body = truncate_chars(&self.render(template), MAX_HTTP_BODY_LEN);
                            (!body.is_empty()).then_some(body)
                        }
                        Some(HttpBody::Json(value)) => {
                            let body = serde_json::to_string(&self.eval(value)?)
                                .map_err(|_| RunError::InvalidJson)?;
                            if body.chars().count() > MAX_HTTP_BODY_LEN {
                                return Err(RunError::WebhookResponseBodyTooLong);
                            }
                            if !rendered_headers
                                .iter()
                                .any(|(name, _)| name.eq_ignore_ascii_case("content-type"))
                            {
                                rendered_headers.push((
                                    "Content-Type".to_owned(),
                                    "application/json".to_owned(),
                                ));
                            }
                            Some(body)
                        }
                        None => None,
                    }
                };
                self.effects.push(Effect::WebhookResponse {
                    status: *status,
                    headers: rendered_headers,
                    body: rendered_body,
                });
            }
        }
        Ok(Flow::Continue)
    }

    fn eval(&mut self, calc: &Calc) -> Result<Value, RunError> {
        Ok(match calc {
            Calc::Null => Value::Null(()),
            Calc::EmptyList => Value::List(Vec::new()),
            Calc::EmptyObject => Value::Object(BTreeMap::new()),
            Calc::Text(template) => Value::Text(self.render(template)),
            Calc::Number(value) => Value::Number(*value),
            Calc::Decimal(value) => Value::Decimal(
                value
                    .parse()
                    .map_err(|_| RunError::InvalidNumericOperation)?,
            ),
            Calc::Bool(value) => Value::Bool(*value),
            Calc::Variable(scope, name) => self.get(*scope, name),
            Calc::VariableDefault(scope, name, fallback) => {
                if let Some(value) = self.get_optional(*scope, name) {
                    value
                } else {
                    self.eval(fallback)?
                }
            }
            Calc::VariableKeys(scope, prefix) => self.variable_keys(*scope, prefix),
            Calc::StoredVariable(scope, name) => {
                let name = variable_name(self.eval(name)?)?;
                self.get(*scope, &name)
            }
            Calc::Score(scope, name, participant) => {
                let participant = self.eval(participant)?.to_string();
                native_object(self.get(*scope, name))
                    .get(&participant)
                    .cloned()
                    .unwrap_or(Value::Number(0))
            }
            Calc::Scoreboard(scope, name, limit) => scoreboard(self.get(*scope, name), *limit),
            Calc::WarningCount(member_id) => {
                let count = self.warnings(member_id)?.1.len();
                Value::Number(i64::try_from(count).map_err(|_| RunError::Overflow)?)
            }
            Calc::Warnings(member_id, format) => self.warning_list(member_id, *format)?,
            Calc::Option(name) => {
                Value::Text(self.context.option(name).unwrap_or_default().to_owned())
            }
            Calc::Selected => Value::Text(self.context.selected.unwrap_or_default().to_owned()),
            Calc::ModalField(id) => {
                Value::Text(self.context.modal_field(id).unwrap_or_default().to_owned())
            }
            Calc::MemberRoles => Value::List(
                self.roles
                    .iter()
                    .map(|role_id| Value::Text(role_id.to_string()))
                    .collect(),
            ),
            Calc::MessageAttachmentUrls => Value::List(
                self.context
                    .message_attachment_urls
                    .iter()
                    .cloned()
                    .map(Value::Text)
                    .collect(),
            ),
            Calc::MessageEmbeds => Value::List(
                self.context
                    .message_embeds
                    .iter()
                    .cloned()
                    .map(Value::Object)
                    .collect(),
            ),
            Calc::Target(field) => {
                let key = match field {
                    TargetField::Id => "target.id",
                    TargetField::Mention => "target.mention",
                    TargetField::Name => "target.name",
                    TargetField::Content => "target.content",
                    TargetField::AuthorId => "target.author.id",
                    TargetField::AuthorMention => "target.author",
                };
                Value::Text(self.context.builtin(key).unwrap_or_default())
            }
            Calc::CustomEventPayload(path) => {
                let path = self.eval(path)?.to_string();
                self.custom_event_payload
                    .as_ref()
                    .map_or(Value::Null(()), |payload| json_path(payload, &path))
            }
            Calc::CreatedTaskId => Value::Text("{created.task.id}".to_owned()),
            Calc::WebhookPayload(path) => {
                let path = self.eval(path)?.to_string();
                let trimmed = path.trim();
                if let Some(json) = self.context.webhook_json {
                    if trimmed.is_empty() || trimmed == "$" {
                        json.clone()
                    } else {
                        json.lookup_path(trimmed)
                    }
                } else if (trimmed.is_empty() || trimmed == "$")
                    && let Some(raw) = self.context.webhook_body
                {
                    Value::Text(raw.to_owned())
                } else {
                    Value::Null(())
                }
            }
            Calc::WebhookHeader(name) => {
                let name = self.eval(name)?.to_string();
                self.context
                    .webhook_header(name.trim())
                    .map_or(Value::Null(()), |value| Value::Text(value.to_owned()))
            }
            Calc::Mention(kind, id) => {
                let id = self.eval(id)?.to_string();
                Value::Text(
                    parse_snowflake_or_mention(&id)
                        .map(|id| match kind {
                            MentionKind::User => format!("<@{id}>"),
                            MentionKind::Channel => format!("<#{id}>"),
                            MentionKind::Role => format!("<@&{id}>"),
                        })
                        .unwrap_or_default(),
                )
            }
            Calc::MessageLink(guild_id, channel_id, message_id) => {
                let guild_id = self.eval(guild_id)?.to_string();
                let channel_id = self.eval(channel_id)?.to_string();
                let message_id = self.eval(message_id)?.to_string();
                Value::Text(
                    parse_snowflake_or_mention(&guild_id)
                        .zip(parse_snowflake_or_mention(&channel_id))
                        .zip(parse_snowflake_or_mention(&message_id))
                        .map(|((guild_id, channel_id), message_id)| {
                            format!(
                                "https://discord.com/channels/{guild_id}/{channel_id}/{message_id}"
                            )
                        })
                        .unwrap_or_default(),
                )
            }
            Calc::Random(min, max) => {
                let (a, b) = (number(&self.eval(min)?)?, number(&self.eval(max)?)?);
                Value::Number(self.random.between(a.min(b), a.max(b)))
            }
            Calc::GenerateUuid => Value::Text(generate_uuid_v4(self.random)),
            Calc::Math(op, left, right) => {
                let (left, right) = (self.eval(left)?, self.eval(right)?);
                math(*op, &left, &right)?
            }
            Calc::NumberUnary(op, value) => {
                Value::Decimal(number_unary(*op, decimal(&self.eval(value)?)?)?)
            }
            Calc::NumberBinary(op, left, right) => Value::Decimal(number_binary(
                *op,
                decimal(&self.eval(left)?)?,
                decimal(&self.eval(right)?)?,
            )?),
            Calc::Clamp(value, min, max) => {
                let value = decimal(&self.eval(value)?)?;
                let min = decimal(&self.eval(min)?)?;
                let max = decimal(&self.eval(max)?)?;
                Value::Decimal(value.clamp(min.min(max), min.max(max)))
            }
            Calc::MapRange(value, from_min, from_max, to_min, to_max) => {
                let value = decimal(&self.eval(value)?)?;
                let from_min = decimal(&self.eval(from_min)?)?;
                let from_max = decimal(&self.eval(from_max)?)?;
                let to_min = decimal(&self.eval(to_min)?)?;
                let to_max = decimal(&self.eval(to_max)?)?;
                let span = from_max - from_min;
                if span.is_zero() {
                    return Err(RunError::DivisionByZero);
                }
                Value::Decimal(to_min + ((value - from_min) * (to_max - to_min) / span))
            }
            Calc::RandomDecimal(min, max) => {
                let min = decimal(&self.eval(min)?)?;
                let max = decimal(&self.eval(max)?)?;
                let fraction = Decimal::new(self.random.between(0, 1_000_000), 6);
                Value::Decimal(min.min(max) + ((min.max(max) - min.min(max)) * fraction))
            }
            Calc::IsEven(value) => Value::Bool(number(&self.eval(value)?)?.rem_euclid(2) == 0),
            Calc::IsOdd(value) => Value::Bool(number(&self.eval(value)?)?.rem_euclid(2) != 0),
            Calc::IsNumber(value) => Value::Bool(self.eval(value)?.as_decimal().is_some()),
            Calc::IsDiscordId(value) => {
                Value::Bool(is_raw_snowflake_id(&self.eval(value)?.to_string()))
            }
            Calc::IsEmail(value) => Value::Bool(is_email(&self.eval(value)?.to_string())),
            Calc::IsUrl(value) => Value::Bool(is_http_url(&self.eval(value)?.to_string())),
            Calc::Between {
                value,
                min,
                max,
                inclusive,
            } => {
                let value = decimal(&self.eval(value)?)?;
                let min = decimal(&self.eval(min)?)?;
                let max = decimal(&self.eval(max)?)?;
                let (min, max) = (min.min(max), min.max(max));
                Value::Bool(if *inclusive {
                    value >= min && value <= max
                } else {
                    value > min && value < max
                })
            }
            Calc::Compare(op, left, right) => {
                let (left, right) = (self.eval(left)?, self.eval(right)?);
                Value::Bool(compare(*op, &left, &right)?)
            }
            Calc::RegexMatches(text, pattern) => {
                let text = self.eval(text)?.to_string();
                let pattern = self.eval(pattern)?.to_string();
                Value::Bool(
                    Regex::new(&pattern)
                        .map_err(|_| RunError::InvalidRegex)?
                        .is_match(&text),
                )
            }
            Calc::RegexFindFirst(text, pattern) => {
                let text = self.eval(text)?.to_string();
                let pattern = self.eval(pattern)?.to_string();
                Value::Text(
                    Regex::new(&pattern)
                        .map_err(|_| RunError::InvalidRegex)?
                        .find(&text)
                        .map(|matched| matched.as_str().to_owned())
                        .unwrap_or_default(),
                )
            }
            Calc::RegexFindAll(text, pattern) => {
                let text = self.eval(text)?.to_string();
                let pattern = self.eval(pattern)?.to_string();
                Value::List(
                    Regex::new(&pattern)
                        .map_err(|_| RunError::InvalidRegex)?
                        .find_iter(&text)
                        .map(|matched| Value::Text(matched.as_str().to_owned()))
                        .collect(),
                )
            }
            Calc::RegexReplace(text, pattern, replacement) => {
                let text = self.eval(text)?.to_string();
                let pattern = self.eval(pattern)?.to_string();
                let replacement = self.eval(replacement)?.to_string();
                let regex = Regex::new(&pattern).map_err(|_| RunError::InvalidRegex)?;
                Value::Text(truncate_chars(
                    &regex.replace_all(&text, replacement.as_str()),
                    MAX_REPLACED_LEN,
                ))
            }
            Calc::RegexNamedGroup(text, pattern, group) => {
                let text = self.eval(text)?.to_string();
                let pattern = self.eval(pattern)?.to_string();
                let group = self.eval(group)?.to_string();
                Value::Text(
                    Regex::new(&pattern)
                        .map_err(|_| RunError::InvalidRegex)?
                        .captures(&text)
                        .and_then(|captures| captures.name(&group))
                        .map(|matched| matched.as_str().to_owned())
                        .unwrap_or_default(),
                )
            }
            Calc::RegexIsValid(pattern) => {
                Value::Bool(Regex::new(&self.eval(pattern)?.to_string()).is_ok())
            }
            Calc::And(left, right) => {
                Value::Bool(self.eval(left)?.is_truthy() && self.eval(right)?.is_truthy())
            }
            Calc::Or(left, right) => {
                Value::Bool(self.eval(left)?.is_truthy() || self.eval(right)?.is_truthy())
            }
            Calc::Xor(left, right) => {
                Value::Bool(self.eval(left)?.is_truthy() ^ self.eval(right)?.is_truthy())
            }
            Calc::Not(value) => Value::Bool(!self.eval(value)?.is_truthy()),
            Calc::HasRole(role_id) => Value::Bool(self.roles.contains(role_id)),
            Calc::HasAnyRole(roles) => Value::Bool(
                native_list(self.eval(roles)?)
                    .into_iter()
                    .filter_map(|role| role.to_string().parse::<u64>().ok())
                    .any(|role_id| self.roles.contains(&role_id)),
            ),
            Calc::HasAllRoles(roles) => {
                let roles: Vec<_> = native_list(self.eval(roles)?)
                    .into_iter()
                    .filter_map(|role| role.to_string().parse::<u64>().ok())
                    .collect();
                Value::Bool(
                    !roles.is_empty() && roles.iter().all(|role_id| self.roles.contains(role_id)),
                )
            }
            Calc::HasPermission(permission) => {
                Value::Bool(permission.is_satisfied_by(self.context.permissions))
            }
            Calc::MemberIsTimedOut => {
                Value::Bool(self.context.member_timeout_until.is_some_and(|until| {
                    until > self.context.now_unix.unwrap_or_else(current_unix_seconds)
                }))
            }
            Calc::UserAccountAge => {
                let now = self.context.now_unix.unwrap_or_else(current_unix_seconds);
                Value::Number(
                    self.context
                        .user_id
                        .map(discord_snowflake_timestamp)
                        .map_or(0, |created| now.saturating_sub(created)),
                )
            }
            Calc::MemberJoinAge => {
                let now = self.context.now_unix.unwrap_or_else(current_unix_seconds);
                Value::Number(
                    self.context
                        .member_joined_at
                        .map_or(0, |joined_at| now.saturating_sub(joined_at)),
                )
            }
            Calc::TextOp(op, value) => {
                let rendered = self.eval(value)?.to_string();
                match op {
                    TextTransformOp::Length => {
                        Value::Number(i64::try_from(rendered.chars().count()).unwrap_or(i64::MAX))
                    }
                    TextTransformOp::Uppercase => Value::Text(rendered.to_uppercase()),
                    TextTransformOp::Lowercase => Value::Text(rendered.to_lowercase()),
                    TextTransformOp::Trim => Value::Text(rendered.trim().to_owned()),
                    TextTransformOp::Capitalize => Value::Text(capitalize(&rendered)),
                    TextTransformOp::TitleCase => Value::Text(title_case(&rendered)),
                    TextTransformOp::Reverse => Value::Text(rendered.chars().rev().collect()),
                    TextTransformOp::UrlEncode => Value::Text(url_encode(&rendered)),
                    TextTransformOp::UrlDecode => Value::Text(url_decode(&rendered)),
                    TextTransformOp::Base64Encode => Value::Text(BASE64.encode(rendered)),
                    TextTransformOp::Base64Decode => Value::Text(
                        String::from_utf8(
                            BASE64
                                .decode(rendered)
                                .map_err(|_| RunError::InvalidBase64)?,
                        )
                        .map_err(|_| RunError::InvalidBase64)?,
                    ),
                    TextTransformOp::Sha256 => Value::Text(hex::encode(Sha256::digest(rendered))),
                    TextTransformOp::EscapeMarkdown => Value::Text(escape_markdown(&rendered)),
                    TextTransformOp::EscapeMentions => Value::Text(escape_mentions(&rendered)),
                    TextTransformOp::StripMentions => Value::Text(strip_mentions(&rendered)),
                    TextTransformOp::StripMarkdown => Value::Text(strip_markdown(&rendered)),
                    TextTransformOp::SanitizeText => Value::Text(sanitize_text(&rendered)),
                    TextTransformOp::TruncateDiscordMessage => {
                        Value::Text(truncate_chars(&rendered, MAX_MESSAGE_LEN))
                    }
                    TextTransformOp::HtmlToMarkdown => Value::Text(html_to_markdown(&rendered)),
                    TextTransformOp::MarkdownToHtml => Value::Text(markdown_to_html(&rendered)),
                    TextTransformOp::StripHtml => Value::Text(strip_html(&rendered)),
                    TextTransformOp::DecodeHtml => Value::Text(decode_html(&rendered)),
                    TextTransformOp::EscapeHtml => Value::Text(escape_html(&rendered)),
                    TextTransformOp::Slug => Value::Text(slug(&rendered)),
                    TextTransformOp::RemoveAccents => Value::Text(remove_accents(&rendered)),
                    TextTransformOp::CamelCase => Value::Text(camel_case(&rendered)),
                    TextTransformOp::SnakeCase => Value::Text(snake_case(&rendered)),
                    TextTransformOp::KebabCase => Value::Text(kebab_case(&rendered)),
                }
            }
            Calc::TextReplace(text, from, to) => {
                let source = self.eval(text)?.to_string();
                let needle = self.eval(from)?.to_string();
                let replacement = self.eval(to)?.to_string();
                let out = if needle.is_empty() {
                    source
                } else {
                    source.replace(&needle, &replacement)
                };
                Value::Text(truncate_chars(&out, MAX_REPLACED_LEN))
            }
            Calc::TextReplaceFirst(text, from, to) => {
                let source = self.eval(text)?.to_string();
                let needle = self.eval(from)?.to_string();
                let replacement = self.eval(to)?.to_string();
                let out = if needle.is_empty() {
                    source
                } else {
                    source.replacen(&needle, &replacement, 1)
                };
                Value::Text(truncate_chars(&out, MAX_REPLACED_LEN))
            }
            Calc::TextReplaceMany(text, replacements) => {
                let source = self.eval(text)?.to_string();
                let replacements = replacements
                    .iter()
                    .map(|(from, to)| {
                        Ok((self.eval(from)?.to_string(), self.eval(to)?.to_string()))
                    })
                    .collect::<Result<Vec<_>, RunError>>()?;
                Value::Text(truncate_chars(
                    &replace_many(&source, &replacements, MAX_REPLACED_LEN),
                    MAX_REPLACED_LEN,
                ))
            }
            Calc::TextEncode(base, value) => {
                Value::Text(encode_text(*base, &self.eval(value)?.to_string()))
            }
            Calc::TextDecode(base, value) => {
                Value::Text(decode_text(*base, &self.eval(value)?.to_string())?)
            }
            Calc::TextHash(algorithm, value) => {
                Value::Text(hash_text(*algorithm, &self.eval(value)?.to_string()))
            }
            Calc::TextHmac {
                algorithm,
                encoding,
                value,
                key,
            } => {
                let value = self.eval(value)?.to_string();
                let key = self.eval(key)?.to_string();
                Value::Text(sign_text(*algorithm, *encoding, &value, &key)?)
            }
            Calc::TextBetween { text, start, end } => {
                let text = self.eval(text)?.to_string();
                let start = self.eval(start)?.to_string();
                let end = self.eval(end)?.to_string();
                Value::Text(between(&text, &start, &end).to_owned())
            }
            Calc::UrlPart(part, value) => {
                Value::Text(url_part(*part, &self.eval(value)?.to_string()))
            }
            Calc::UrlParameter(value, name) => {
                let value = self.eval(value)?.to_string();
                let name = self.eval(name)?.to_string();
                Value::Text(url_parameter(&value, &name))
            }
            Calc::NumberBase { value, from, to } => {
                let value = self.eval(value)?.to_string();
                let from = number(&self.eval(from)?)?;
                let to = number(&self.eval(to)?)?;
                Value::Text(convert_base(&value, from, to)?)
            }
            Calc::TextSubstring(text, start, length) => {
                let text = self.eval(text)?.to_string();
                let start =
                    usize::try_from(number(&self.eval(start)?)?.max(0)).unwrap_or(usize::MAX);
                let length = usize::try_from(number(&self.eval(length)?)?.max(0)).unwrap_or(0);
                Value::Text(text.chars().skip(start).take(length).collect())
            }
            Calc::TextCharAt(text, index) => {
                let text = self.eval(text)?.to_string();
                let index =
                    usize::try_from(number(&self.eval(index)?)?.max(0)).unwrap_or(usize::MAX);
                Value::Text(
                    text.chars()
                        .nth(index)
                        .map(|char| char.to_string())
                        .unwrap_or_default(),
                )
            }
            Calc::TextIndexOf(text, search) => {
                let text = self.eval(text)?.to_string();
                let search = self.eval(search)?.to_string();
                let index = text
                    .find(&search)
                    .map(|bytes| text[..bytes].chars().count() as i64)
                    .unwrap_or(-1);
                Value::Number(index)
            }
            Calc::TextTruncate(text, length, suffix) => {
                let text = self.eval(text)?.to_string();
                let length = usize::try_from(number(&self.eval(length)?)?.max(0)).unwrap_or(0);
                let chars = text.chars().count();
                let out = if chars <= length {
                    text
                } else {
                    let suffix_len = suffix.chars().count().min(length);
                    let prefix: String = text.chars().take(length - suffix_len).collect();
                    format!("{prefix}{suffix}")
                };
                Value::Text(out)
            }
            Calc::TextPad {
                text,
                length,
                fill,
                end,
            } => {
                let text = self.eval(text)?.to_string();
                let length = usize::try_from(number(&self.eval(length)?)?.max(0))
                    .unwrap_or(0)
                    .min(MAX_MESSAGE_LEN);
                let fill = self.eval(fill)?.to_string();
                if fill.is_empty() || text.chars().count() >= length {
                    Value::Text(text)
                } else {
                    let needed = length - text.chars().count();
                    let padding: String = fill.chars().cycle().take(needed).collect();
                    Value::Text(if *end {
                        format!("{text}{padding}")
                    } else {
                        format!("{padding}{text}")
                    })
                }
            }
            Calc::TextRepeat(text, count) => {
                let text = self.eval(text)?.to_string();
                let count =
                    usize::try_from(number(&self.eval(count)?)?.clamp(0, MAX_MESSAGE_LEN as i64))
                        .unwrap_or(0);
                Value::Text(truncate_chars(&text.repeat(count), MAX_MESSAGE_LEN))
            }
            Calc::ParseNumber { value, integer } => {
                let mut parsed = decimal(&self.eval(value)?)?;
                if *integer {
                    parsed = parsed.trunc();
                }
                Value::Decimal(parsed)
            }
            Calc::FormatNumber(value, decimals) => {
                let value = decimal(&self.eval(value)?)?;
                let decimals = number(&self.eval(decimals)?)?.clamp(0, 6) as u32;
                Value::Text(format_number(value, decimals))
            }
            Calc::ParseBoolean(value) => {
                let value = self.eval(value)?;
                Value::Bool(matches!(
                    value.to_string().trim().to_ascii_lowercase().as_str(),
                    "true" | "yes" | "1" | "on"
                ))
            }
            Calc::SplitText { text, separator } => {
                let text = self.eval(text)?.to_string();
                Value::List(
                    text.split(separator)
                        .map(|item| Value::Text(item.to_owned()))
                        .take(MAX_LIST_ITEMS)
                        .collect(),
                )
            }
            Calc::JoinList { list, separator } => {
                let items = native_list(self.eval(list)?);
                Value::Text(
                    items
                        .iter()
                        .map(ToString::to_string)
                        .collect::<Vec<_>>()
                        .join(separator),
                )
            }
            Calc::CsvParse(value) => Value::List(
                parse_csv(&self.eval(value)?.to_string())
                    .into_iter()
                    .map(Value::Text)
                    .collect(),
            ),
            Calc::CsvStringify(list) => Value::Text(stringify_csv(
                native_list(self.eval(list)?)
                    .into_iter()
                    .map(|item| item.to_string()),
            )),
            Calc::ListFirst(list) => native_list(self.eval(list)?)
                .into_iter()
                .next()
                .unwrap_or(Value::Null(())),
            Calc::ListLast(list) => native_list(self.eval(list)?)
                .into_iter()
                .last()
                .unwrap_or(Value::Null(())),
            Calc::ListSlice(list, start, length) => {
                let items = native_list(self.eval(list)?);
                let start = native_index(number(&self.eval(start)?)?);
                let length = native_index(number(&self.eval(length)?)?);
                Value::List(items.into_iter().skip(start).take(length).collect())
            }
            Calc::ListReverse(list) => {
                let mut items = native_list(self.eval(list)?);
                items.reverse();
                Value::List(items)
            }
            Calc::ListSort(list) => {
                let mut items = native_list(self.eval(list)?);
                items.sort_by_key(ToString::to_string);
                Value::List(items)
            }
            Calc::ListShuffle(list) => {
                let mut items = native_list(self.eval(list)?);
                for index in (1..items.len()).rev() {
                    let picked = self.random.between(0, index as i64) as usize;
                    items.swap(index, picked);
                }
                Value::List(items)
            }
            Calc::ListUnique(list) => {
                let mut unique = Vec::new();
                for item in native_list(self.eval(list)?) {
                    if !unique.contains(&item) {
                        unique.push(item);
                    }
                }
                Value::List(unique)
            }
            Calc::ListFilterEmpty(list) => Value::List(
                native_list(self.eval(list)?)
                    .into_iter()
                    .filter(|item| !item.to_string().trim().is_empty())
                    .collect(),
            ),
            Calc::ListLengthNative(list) => Value::Number(
                i64::try_from(native_list(self.eval(list)?).len()).unwrap_or(i64::MAX),
            ),
            Calc::ListContainsValue(list, item) => {
                let list = native_list(self.eval(list)?);
                let item = self.eval(item)?;
                Value::Bool(list.iter().any(|entry| entry.reads_as(&item)))
            }
            Calc::ListCountValue(list, item) => {
                let item = self.eval(item)?;
                let count = native_list(self.eval(list)?)
                    .iter()
                    .filter(|entry| entry.reads_as(&item))
                    .count();
                Value::Number(i64::try_from(count).unwrap_or(i64::MAX))
            }
            Calc::ListIndexOf(list, item) => {
                let item = self.eval(item)?;
                let index = native_list(self.eval(list)?)
                    .iter()
                    .position(|entry| entry.reads_as(&item))
                    .and_then(|index| i64::try_from(index).ok())
                    .unwrap_or(-1);
                Value::Number(index)
            }
            Calc::ListSet(list, index, item) => {
                let mut items = native_list(self.eval(list)?);
                if let Some(entry) = items.get_mut(native_index(number(&self.eval(index)?)?)) {
                    *entry = self.eval(item)?;
                }
                Value::List(items)
            }
            Calc::ListAppendNative(list, item) => {
                let mut items = native_list(self.eval(list)?);
                items.push(self.eval(item)?);
                Value::List(items)
            }
            Calc::ListConcat(left, right) => {
                let mut items = native_list(self.eval(left)?);
                items.extend(native_list(self.eval(right)?));
                Value::List(items)
            }
            Calc::ListRemoveValue(list, item) => {
                let item = self.eval(item)?;
                let mut items = native_list(self.eval(list)?);
                items.retain(|entry| !entry.reads_as(&item));
                Value::List(items)
            }
            Calc::ListRemoveAt(list, index) => {
                let mut items = native_list(self.eval(list)?);
                let index = native_index(number(&self.eval(index)?)?);
                if index < items.len() {
                    items.remove(index);
                }
                Value::List(items)
            }
            Calc::XmlParse(v) => crate::feeds::parse_xml(&self.eval(v)?.to_string())?,
            Calc::XmlStringify(v) => Value::Text(crate::feeds::stringify_xml(&self.eval(v)?)?),
            Calc::RssParse(v) => crate::feeds::parse_feed(&self.eval(v)?.to_string())?.value(),
            Calc::RssField(path) => self
                .custom_event_payload
                .as_ref()
                .map_or(Value::Null(()), |v| json_path(v, path)),
            Calc::JsonParse(value) => serde_json::from_str(&self.eval(value)?.to_string())
                .map_err(|_| RunError::InvalidJson)?,
            Calc::JsonStringify(value) => Value::Text(
                serde_json::to_string(&self.eval(value)?).map_err(|_| RunError::InvalidJson)?,
            ),
            Calc::JsonPath(value, path) => {
                let value = self.eval(value)?;
                let path = self.eval(path)?.to_string();
                json_path(&value, &path)
            }
            Calc::ObjectCreate(key, value) => {
                let mut object = BTreeMap::new();
                object.insert(self.eval(key)?.to_string(), self.eval(value)?);
                Value::Object(object)
            }
            Calc::ObjectGet(object, key) => match self.eval(object)? {
                Value::Object(object) => object
                    .get(&self.eval(key)?.to_string())
                    .cloned()
                    .unwrap_or(Value::Null(())),
                _ => Value::Null(()),
            },
            Calc::ObjectHasKey(object, key) => match self.eval(object)? {
                Value::Object(object) => {
                    Value::Bool(object.contains_key(&self.eval(key)?.to_string()))
                }
                _ => Value::Bool(false),
            },
            Calc::ObjectSet(object, key, value) => {
                let mut object = native_object(self.eval(object)?);
                object.insert(self.eval(key)?.to_string(), self.eval(value)?);
                Value::Object(object)
            }
            Calc::ObjectRemove(object, key) => {
                let mut object = native_object(self.eval(object)?);
                object.remove(&self.eval(key)?.to_string());
                Value::Object(object)
            }
            Calc::ObjectKeys(object) => Value::List(
                native_object(self.eval(object)?)
                    .into_keys()
                    .map(Value::Text)
                    .collect(),
            ),
            Calc::ObjectValues(object) => {
                Value::List(native_object(self.eval(object)?).into_values().collect())
            }
            Calc::ObjectEntries(object) => Value::List(
                native_object(self.eval(object)?)
                    .into_iter()
                    .map(|(key, value)| {
                        Value::Object(BTreeMap::from([
                            ("key".to_owned(), Value::Text(key)),
                            ("value".to_owned(), value),
                        ]))
                    })
                    .collect(),
            ),
            Calc::ObjectMerge(left, right) => {
                let mut merged = native_object(self.eval(left)?);
                merged.extend(native_object(self.eval(right)?));
                Value::Object(merged)
            }
            Calc::RandomChoice(items) => {
                let rendered = self.render(items);
                let choices: Vec<&str> = rendered
                    .split(',')
                    .map(str::trim)
                    .filter(|item| !item.is_empty())
                    .collect();
                if choices.is_empty() {
                    Value::Text(String::new())
                } else {
                    let max_idx = i64::try_from(choices.len() - 1).unwrap_or(0);
                    let picked = self.random.between(0, max_idx);
                    let idx = usize::try_from(picked.clamp(0, max_idx)).unwrap_or(0);
                    Value::Text(choices[idx].to_owned())
                }
            }
            Calc::RandomChoiceWeighted(items, weights) => {
                let items = native_list(self.eval(items)?);
                let weights = native_list(self.eval(weights)?);
                let weighted: Vec<(Value, i64)> = items
                    .into_iter()
                    .zip(weights)
                    .filter_map(|(item, weight)| {
                        number(&weight)
                            .ok()
                            .filter(|weight| *weight > 0)
                            .map(|weight| (item, weight))
                    })
                    .collect();
                let total = weighted
                    .iter()
                    .fold(0_i64, |total, (_, weight)| total.saturating_add(*weight));
                if total <= 0 {
                    Value::Null(())
                } else {
                    let picked = self.random.between(1, total);
                    let mut cursor = 0_i64;
                    weighted
                        .into_iter()
                        .find_map(|(item, weight)| {
                            cursor = cursor.saturating_add(weight);
                            (picked <= cursor).then_some(item)
                        })
                        .unwrap_or(Value::Null(()))
                }
            }
            Calc::DiscordTimestamp(offset_seconds, style) => {
                let offset = number(&self.eval(offset_seconds)?)?;
                let base = self.context.now_unix.unwrap_or_else(current_unix_seconds);
                let target = base.saturating_add(offset.clamp(-31_536_000_000, 31_536_000_000));
                Value::Text(format!("<t:{target}:{}>", timestamp_style_code(*style)))
            }
            Calc::DateNow => {
                Value::Number(self.context.now_unix.unwrap_or_else(current_unix_seconds))
            }
            Calc::DateParseIso(value) => {
                Value::Number(parse_iso_timestamp(&self.eval(value)?.to_string())?)
            }
            Calc::DateFromParts(year, month, day, hour, minute, second) => {
                Value::Number(timestamp_from_parts(
                    number(&self.eval(year)?)?,
                    number(&self.eval(month)?)?,
                    number(&self.eval(day)?)?,
                    number(&self.eval(hour)?)?,
                    number(&self.eval(minute)?)?,
                    number(&self.eval(second)?)?,
                )?)
            }
            Calc::DateFromPartsTimezone(year, month, day, hour, minute, second, timezone) => {
                let timezone = self.eval(timezone)?.to_string();
                Value::Number(timestamp_from_parts_in_timezone(
                    number(&self.eval(year)?)?,
                    number(&self.eval(month)?)?,
                    number(&self.eval(day)?)?,
                    number(&self.eval(hour)?)?,
                    number(&self.eval(minute)?)?,
                    number(&self.eval(second)?)?,
                    &timezone,
                )?)
            }
            Calc::DateAdd(timestamp, amount, unit) => {
                let timestamp = timestamp_value(&self.eval(timestamp)?)?;
                let amount = number(&self.eval(amount)?)?;
                let seconds = amount
                    .checked_mul(date_unit_seconds(*unit))
                    .ok_or(RunError::Overflow)?;
                let target = timestamp.checked_add(seconds).ok_or(RunError::Overflow)?;
                validate_timestamp(target)?;
                Value::Number(target)
            }
            Calc::DateDifference(from, to, unit) => {
                let from = timestamp_value(&self.eval(from)?)?;
                let to = timestamp_value(&self.eval(to)?)?;
                Value::Number(to.saturating_sub(from) / date_unit_seconds(*unit))
            }
            Calc::DatePart(timestamp, part) => {
                let timestamp = timestamp_value(&self.eval(timestamp)?)?;
                Value::Number(date_part(timestamp, *part)?)
            }
            Calc::DatePartTimezone(timestamp, timezone, part) => {
                let timestamp = timestamp_value(&self.eval(timestamp)?)?;
                let timezone = self.eval(timezone)?.to_string();
                Value::Number(date_part_in_timezone(timestamp, &timezone, *part)?)
            }
            Calc::DateFormat(timestamp, format) => {
                let timestamp = timestamp_value(&self.eval(timestamp)?)?;
                Value::Text(format_timestamp(timestamp, *format)?)
            }
            Calc::DateFormatOffset(timestamp, offset_minutes, format) => {
                let timestamp = timestamp_value(&self.eval(timestamp)?)?;
                let offset_minutes = number(&self.eval(offset_minutes)?)?;
                Value::Text(format_timestamp_at_offset(
                    timestamp,
                    offset_minutes,
                    *format,
                )?)
            }
            Calc::DateFormatTimezone(timestamp, timezone, format) => {
                let timestamp = timestamp_value(&self.eval(timestamp)?)?;
                let timezone = self.eval(timezone)?.to_string();
                Value::Text(format_timestamp_in_timezone(timestamp, &timezone, *format)?)
            }
            Calc::DateBoundary(timestamp, end) => {
                let timestamp = timestamp_value(&self.eval(timestamp)?)?;
                Value::Number(date_boundary(timestamp, *end)?)
            }
            Calc::DateBoundaryTimezone(timestamp, timezone, end) => {
                let timestamp = timestamp_value(&self.eval(timestamp)?)?;
                let timezone = self.eval(timezone)?.to_string();
                Value::Number(date_boundary_in_timezone(timestamp, &timezone, *end)?)
            }
            Calc::DiscordTimestampAt(timestamp, style) => {
                let timestamp = timestamp_value(&self.eval(timestamp)?)?;
                Value::Text(format!("<t:{timestamp}:{}>", timestamp_style_code(*style)))
            }
            Calc::Ternary(condition, when_true, when_false) => {
                if self.eval(condition)?.is_truthy() {
                    self.eval(when_true)?
                } else {
                    self.eval(when_false)?
                }
            }
            Calc::VarExists(scope, name) => Value::Bool(self.has_var(*scope, name)),
            Calc::IsEmpty(value) => Value::Bool(self.eval(value)?.to_string().trim().is_empty()),
            Calc::IsDefined(value) => Value::Bool(!matches!(self.eval(value)?, Value::Null(()))),
            Calc::ValueType(value) => Value::Text(value_type_name(&self.eval(value)?).to_owned()),
            Calc::ValueLength(value) => Value::Number(value_length(&self.eval(value)?)),
            Calc::SameType(left, right) => Value::Bool(
                value_type_name(&self.eval(left)?) == value_type_name(&self.eval(right)?),
            ),
            Calc::TextConcat(left, right) => {
                let mut combined = self.eval(left)?.to_string();
                combined.push_str(&self.eval(right)?.to_string());
                Value::Text(truncate_chars(&combined, MAX_MESSAGE_LEN))
            }
            Calc::Coalesce(value, fallback) => {
                let primary = self.eval(value)?;
                if primary.to_string().trim().is_empty() {
                    self.eval(fallback)?
                } else {
                    primary
                }
            }
            Calc::ListLength { list, separator } => {
                let raw = self.eval(list)?.to_string();
                let count = split_list(&raw, separator).len();
                Value::Number(i64::try_from(count).unwrap_or(i64::MAX))
            }
            Calc::ListGet {
                list,
                separator,
                index,
            } => {
                let raw = self.eval(list)?.to_string();
                let idx = number(&self.eval(index)?)?;
                let items = split_list(&raw, separator);
                let picked = usize::try_from(idx.checked_sub(1).unwrap_or(usize::MAX as i64))
                    .ok()
                    .and_then(|i| items.get(i))
                    .cloned()
                    .unwrap_or_default();
                Value::Text(picked)
            }
            Calc::ListContains {
                list,
                separator,
                item,
                case_sensitive,
            } => {
                let raw = self.eval(list)?.to_string();
                let needle = self.eval(item)?.to_string();
                let target = needle.trim();
                let matched = !target.is_empty()
                    && split_list(&raw, separator)
                        .iter()
                        .any(|entry| item_matches(entry, target, *case_sensitive));
                Value::Bool(matched)
            }
            Calc::ListAppend {
                list,
                separator,
                item,
                unique,
            } => {
                let raw = self.eval(list)?.to_string();
                let add = self.eval(item)?.to_string();
                let clean = add.trim();
                let mut items = split_list(&raw, separator);
                if !clean.is_empty()
                    && items.len() < MAX_LIST_ITEMS
                    && (!*unique || !items.iter().any(|entry| entry == clean))
                {
                    items.push(clean.to_owned());
                }
                Value::Text(join_list(&items, separator))
            }
            Calc::ListRemove {
                list,
                separator,
                item,
                case_sensitive,
            } => {
                let raw = self.eval(list)?.to_string();
                let remove = self.eval(item)?.to_string();
                let target = remove.trim();
                let mut items = split_list(&raw, separator);
                if !target.is_empty() {
                    items.retain(|entry| !item_matches(entry, target, *case_sensitive));
                }
                Value::Text(join_list(&items, separator))
            }
        })
    }

    fn emit(&mut self, effect: Effect) -> Result<(), RunError> {
        if self.effects_emitted >= MAX_EFFECTS {
            return Err(RunError::TooManyEffects);
        }
        self.effects_emitted += 1;
        self.effects.push(effect);
        Ok(())
    }

    /// Plan a nested, effect-only branch without making its effects visible until the wrapper
    /// itself has been assembled. The compiler rejects mutations and control exits in these
    /// branches, but keeping the isolation here makes a malformed deserialized program safe too.
    fn capture_effects(&mut self, steps: &[Step]) -> Result<(Vec<Effect>, usize), RunError> {
        let outer = std::mem::take(&mut self.effects);
        let count_before = self.effects_emitted;
        let result = self.block(steps);
        let effects = std::mem::take(&mut self.effects);
        let count = self.effects_emitted.saturating_sub(count_before);
        self.effects = outer;
        self.effects_emitted = count_before;
        match result? {
            Flow::Continue => Ok((effects, count)),
            Flow::Break | Flow::NextIteration | Flow::Return(_) | Flow::Stop => {
                unreachable!("validated wrapped actions cannot change control flow")
            }
        }
    }

    /// A wrapper counts its leaf effects, not the wrapper node itself, against the run budget.
    fn emit_group(&mut self, effect: Effect, count: usize) -> Result<(), RunError> {
        if self.effects_emitted.saturating_add(count) > MAX_EFFECTS {
            return Err(RunError::TooManyEffects);
        }
        self.effects_emitted += count;
        self.effects.push(effect);
        Ok(())
    }

    fn debounce_scope_id(&self, scope: Scope) -> Result<String, RunError> {
        let missing = |name| Err(RunError::MissingDebounceScope(name));
        match scope {
            Scope::Local => missing("persistent"),
            Scope::Bot => Ok("bot".to_owned()),
            Scope::Guild | Scope::Server => self
                .context
                .guild_id
                .map(|id| id.to_string())
                .ok_or(RunError::MissingDebounceScope("server")),
            Scope::Channel => self
                .context
                .channel_id
                .map(|id| id.to_string())
                .ok_or(RunError::MissingDebounceScope("channel")),
            Scope::Member => match (self.context.guild_id, self.context.user_id) {
                (Some(guild), Some(user)) => Ok(format!("{guild}:{user}")),
                (None, _) => missing("server"),
                (_, None) => missing("member"),
            },
            Scope::User => self
                .context
                .user_id
                .map(|id| id.to_string())
                .ok_or(RunError::MissingDebounceScope("user")),
            Scope::Message => self
                .context
                .message_id
                .map(|id| id.to_string())
                .ok_or(RunError::MissingDebounceScope("message")),
        }
    }

    fn get(&self, scope: Scope, name: &str) -> Value {
        self.get_optional(scope, name).unwrap_or_default()
    }

    fn get_optional(&self, scope: Scope, name: &str) -> Option<Value> {
        match scope {
            Scope::Local => self.locals.get(name).cloned(),
            scope => {
                if let Some(changed) = self.changed.get(&(scope, name.to_owned())) {
                    return changed.value.clone();
                }
                let saved = match scope {
                    Scope::Bot => &self.saved.bot,
                    Scope::Guild => &self.saved.guild,
                    Scope::Channel => &self.saved.channel,
                    Scope::Member => &self.saved.member,
                    Scope::User => &self.saved.user,
                    Scope::Message => &self.saved.message,
                    Scope::Server => &self.saved.server,
                    Scope::Local => unreachable!("local variables return above"),
                };
                saved.get(name).cloned()
            }
        }
    }

    fn has_var(&self, scope: Scope, name: &str) -> bool {
        match scope {
            Scope::Local => self.locals.contains_key(name),
            _ => self.get_optional(scope, name).is_some(),
        }
    }

    fn variable_keys(&self, scope: Scope, prefix: &str) -> Value {
        let saved = match scope {
            Scope::Bot => &self.saved.bot,
            Scope::Guild => &self.saved.guild,
            Scope::Channel => &self.saved.channel,
            Scope::Member => &self.saved.member,
            Scope::User => &self.saved.user,
            Scope::Message => &self.saved.message,
            Scope::Server => &self.saved.server,
            Scope::Local => return Value::List(Vec::new()),
        };
        let mut names: BTreeMap<&str, ()> = saved
            .keys()
            .filter(|name| name.starts_with(prefix))
            .map(|name| (name.as_str(), ()))
            .collect();
        for ((changed_scope, name), changed) in &self.changed {
            if *changed_scope == scope && name.starts_with(prefix) {
                if changed.value.is_some() {
                    names.insert(name, ());
                } else {
                    names.remove(name.as_str());
                }
            }
        }
        Value::List(
            names
                .into_keys()
                .take(MAX_LIST_ITEMS)
                .map(|name| Value::Text(name.to_owned()))
                .collect(),
        )
    }

    fn set(&mut self, scope: Scope, name: &str, value: Value) -> Result<(), RunError> {
        self.spend_storage(&value)?;
        match scope {
            Scope::Local => {
                self.locals.insert(name.to_owned(), value);
            }
            _ => {
                self.changed.insert(
                    (scope, name.to_owned()),
                    ChangedVariable {
                        value: Some(value),
                        expires_at: None,
                    },
                );
            }
        }
        Ok(())
    }

    fn set_with_expiry(
        &mut self,
        scope: Scope,
        name: &str,
        value: Value,
        expires_at: i64,
    ) -> Result<(), RunError> {
        debug_assert_ne!(scope, Scope::Local);
        self.spend_storage(&value)?;
        self.changed.insert(
            (scope, name.to_owned()),
            ChangedVariable {
                value: Some(value),
                expires_at: Some(expires_at),
            },
        );
        Ok(())
    }

    fn delete(&mut self, scope: Scope, name: &str) {
        match scope {
            Scope::Local => {
                self.locals.remove(name);
            }
            _ => {
                self.changed.insert(
                    (scope, name.to_owned()),
                    ChangedVariable {
                        value: None,
                        expires_at: None,
                    },
                );
            }
        }
    }
}

#[cfg(test)]
mod conversion_tests;
#[cfg(test)]
mod tests;
