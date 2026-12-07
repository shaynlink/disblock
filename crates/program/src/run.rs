use std::cmp::Ordering;
use std::collections::{BTreeMap, HashMap};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use regex::Regex;
use rust_decimal::Decimal;
use rust_decimal::prelude::ToPrimitive;
use sha2::{Digest as _, Sha256};
use thiserror::Error;
use time::{
    Date, Month, OffsetDateTime, Time, format_description, format_description::well_known::Rfc3339,
};
use time_tz::{OffsetDateTimeExt, PrimitiveDateTimeExt, TimeZone, timezones};

use crate::compile::{
    Calc, CompiledAttachment, CompiledButton, CompiledComponentRow, CompiledEmbed, CompiledHandler,
    CompiledMessage, CompiledModalInput, CompiledPoll, CompiledProgram, HttpBody,
    MAX_ATTACHMENT_CONTENT_LEN, MAX_AUTOMOD_CUSTOM_MESSAGE_LEN, MAX_AUTOMOD_RULE_NAME_LEN,
    MAX_BUTTON_LABEL_LEN, MAX_CHANNEL_NAME_LEN, MAX_CHANNEL_TOPIC_LEN, MAX_COOLDOWN_SECONDS,
    MAX_DEBUG_LOG_LEN, MAX_EMBED_AUTHOR_NAME_LEN, MAX_EMBED_DESCRIPTION_LEN,
    MAX_EMBED_FIELD_NAME_LEN, MAX_EMBED_FIELD_VALUE_LEN, MAX_EMBED_FOOTER_TEXT_LEN,
    MAX_EMBED_TITLE_LEN, MAX_EMBED_TOTAL_LEN, MAX_EVENT_DESCRIPTION_LEN, MAX_EVENT_LOCATION_LEN,
    MAX_EVENT_NAME_LEN, MAX_GUILD_NAME_LEN, MAX_HTTP_BODY_LEN, MAX_HTTP_QUERY_VALUE_LEN,
    MAX_HTTP_REQUESTS_PER_RUN, MAX_LIST_ITEMS, MAX_MODAL_LABEL_LEN, MAX_MODAL_PLACEHOLDER_LEN,
    MAX_MODAL_TITLE_LEN, MAX_MODAL_VALUE_LEN, MAX_MUTEX_TTL_SECONDS, MAX_NICKNAME_LEN,
    MAX_POLL_ANSWER_LEN, MAX_POLL_QUESTION_LEN, MAX_REPEAT_COUNT, MAX_ROLE_NAME_LEN,
    MAX_SELECT_OPTION_DESCRIPTION_LEN, MAX_SELECT_OPTION_LABEL_LEN, MAX_SELECT_PLACEHOLDER_LEN,
    MAX_STAGE_TOPIC_LEN, MAX_TEMPORARY_MESSAGE_SECONDS, MAX_THREAD_NAME_LEN,
    MAX_VARIABLE_TTL_SECONDS, MAX_WAIT_SECONDS, MAX_WEBHOOK_NAME_LEN, Step,
};
use crate::model::{
    ButtonStyle, ChannelFilter, ChannelPermissionPreset, CompareOp, DateFormat, DatePart, DateUnit,
    DiscordReadKind, EntitySelectKind, ExpressionEventKind, GuildChannelKind, HttpAuth, HttpMethod,
    HttpPagination, HttpRetryPolicy, MathOp, MentionKind, NumberBinaryOp, NumberUnaryOp,
    PermissionTargetKind, RoleChangeAction, ScheduleUnit, ScheduledEventKind, Scope,
    StageEventKind, TargetField, TextInputStyle, TextTransformOp, TimestampStyle, VoiceModAction,
};
use crate::template::{
    Context, MAX_MESSAGE_LEN, current_unix_seconds, discord_snowflake_timestamp, render_max,
};
use crate::value::Value;

/// Effects one run may perform, so a handler cannot flood a server.
const MAX_EFFECTS: usize = 50;
/// Total waiting in one run. Discord accepts answers to a slash command for
/// 15 minutes.
const MAX_TOTAL_WAIT_SECONDS: u32 = 2 * MAX_WAIT_SECONDS;
const MAX_CUSTOM_EVENT_DEPTH: u8 = 8;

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
    CustomEvent {
        name: &'a str,
        payload: &'a Value,
    },
    Webhook {
        name: &'a str,
    },
}

#[derive(Debug, Clone)]
pub struct Event<'a> {
    pub kind: EventKind<'a>,
    pub context: Context<'a>,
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
}

impl MessagePayload {
    #[must_use]
    pub fn text(content: impl Into<String>) -> Self {
        Self {
            content: Some(content.into()),
            embeds: Vec::new(),
            components: Vec::new(),
            poll: None,
            attachments: Vec::new(),
        }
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
    pub content: String,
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
    #[error("invalid JSON value")]
    InvalidJson,
    #[error("invalid Base64 text")]
    InvalidBase64,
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
    #[error("a run can wait at most {MAX_TOTAL_WAIT_SECONDS} seconds in total")]
    TooMuchWaiting,
    #[error("wait until must be within {MAX_WAIT_SECONDS} seconds")]
    WaitUntilTooFar,
    #[error("a message ended up empty after replacing placeholders")]
    EmptyMessage,
    #[error("an embed ended up empty after replacing placeholders")]
    EmptyEmbed,
    #[error("embeds exceeded {MAX_EMBED_TOTAL_LEN} characters after replacing placeholders")]
    EmbedTooLarge,
    #[error("a button ended up with neither a label nor an emoji")]
    EmptyButton,
    #[error("{0} ended up empty after replacing placeholders")]
    EmptyField(&'static str),
    #[error("the member ID is invalid after replacing placeholders")]
    InvalidMemberId,
    #[error("the Discord ID is invalid after replacing placeholders")]
    InvalidTargetId,
    #[error("loop count {0} must be between 0 and {MAX_REPEAT_COUNT}")]
    InvalidRepeatCount(i64),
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
    /// Why the run stopped early, after `effects`.
    pub error: Option<RunError>,
}

impl CompiledProgram {
    /// Plan every handler matched by `event`, in program order.
    #[must_use]
    pub fn handle(
        &self,
        event: &Event<'_>,
        saved: &SavedVariables,
        random: &mut impl Random,
    ) -> Vec<Execution> {
        let matched: Vec<usize> = match event.kind {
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
            EventKind::CustomEvent { name, .. } => {
                self.custom_events.get(name).cloned().unwrap_or_default()
            }
            EventKind::Webhook { name } => self.webhooks.get(name).copied().into_iter().collect(),
        };

        let custom_event_payload = match event.kind {
            EventKind::CustomEvent { payload, .. } => Some(payload.clone()),
            _ => None,
        };

        matched
            .into_iter()
            .map(|index| {
                plan(
                    self,
                    &self.handlers[index],
                    &event.context,
                    saved,
                    random,
                    custom_event_payload.clone(),
                )
            })
            .collect()
    }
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

fn plan(
    program: &CompiledProgram,
    handler: &CompiledHandler,
    context: &Context<'_>,
    saved: &SavedVariables,
    random: &mut impl Random,
    custom_event_payload: Option<Value>,
) -> Execution {
    let mut runner = Runner {
        context,
        saved,
        random,
        handlers: &program.handlers,
        custom_events: &program.custom_events,
        custom_event_payload,
        custom_event_depth: 0,
        locals: HashMap::new(),
        changed: BTreeMap::new(),
        roles: context.roles.to_vec(),
        effects: Vec::new(),
        effects_emitted: 0,
        waited: 0,
        cooldown_remaining: 0,
        cooldown_until: 0,
        http_requests: 0,
    };
    let error = runner.block(&handler.steps).err();
    let writes = runner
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
        trigger: handler.label.clone(),
        effects: runner.effects,
        writes,
        error,
    }
}

enum Flow {
    Continue,
    Break,
    NextIteration,
    Return(Option<Value>),
    Stop,
}

fn split_list(raw: &str, separator: &str) -> Vec<String> {
    raw.split(separator)
        .map(|item| item.trim().to_owned())
        .filter(|item| !item.is_empty())
        .collect()
}

fn variable_name(value: Value) -> Result<String, RunError> {
    let name = value.to_string();
    let valid = !name.is_empty()
        && name.len() <= 32
        && name
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_');
    if valid {
        Ok(name)
    } else {
        Err(RunError::InvalidVariableName(name))
    }
}

fn native_list(value: Value) -> Vec<Value> {
    match value {
        Value::List(items) => items,
        _ => Vec::new(),
    }
}

fn native_object(value: Value) -> BTreeMap<String, Value> {
    match value {
        Value::Object(entries) => entries,
        _ => BTreeMap::new(),
    }
}

fn scoreboard(value: Value, limit: u16) -> Value {
    let mut scores: Vec<(String, i64)> = native_object(value)
        .into_iter()
        .filter_map(|(id, score)| score.as_number().map(|score| (id, score)))
        .collect();
    scores.sort_unstable_by(|(left_id, left_score), (right_id, right_score)| {
        right_score
            .cmp(left_score)
            .then_with(|| left_id.cmp(right_id))
    });
    Value::List(
        scores
            .into_iter()
            .take(usize::from(limit))
            .enumerate()
            .map(|(index, (id, score))| {
                Value::Object(BTreeMap::from([
                    ("id".to_owned(), Value::Text(id)),
                    ("score".to_owned(), Value::Number(score)),
                    ("rank".to_owned(), Value::Number((index + 1) as i64)),
                ]))
            })
            .collect(),
    )
}

/// Read a value by a deliberately small JSON path: `profile.name`,
/// `items[0]`, or `$`-prefixed variants. Invalid paths and missing values are
/// represented as null so a program can safely compose a fallback with
/// `coalesce`.
fn json_path(value: &Value, path: &str) -> Value {
    value.lookup_path(path)
}

fn value_type_name(value: &Value) -> &'static str {
    match value {
        Value::Null(()) => "null",
        Value::Bool(_) => "boolean",
        Value::Number(_) => "integer",
        Value::Decimal(_) => "decimal",
        Value::Text(_) => "text",
        Value::List(_) => "list",
        Value::Object(_) => "object",
    }
}

fn value_length(value: &Value) -> i64 {
    let length = match value {
        Value::Text(text) => text.chars().count(),
        Value::List(items) => items.len(),
        Value::Object(fields) => fields.len(),
        Value::Null(()) | Value::Bool(_) | Value::Number(_) | Value::Decimal(_) => 0,
    };
    i64::try_from(length).unwrap_or(i64::MAX)
}

fn native_index(index: i64) -> usize {
    usize::try_from(index.max(0)).unwrap_or(usize::MAX)
}

fn join_list(items: &[String], separator: &str) -> String {
    let glue = if separator == "," { ", " } else { separator };
    truncate_chars(&items.join(glue), MAX_MESSAGE_LEN)
}

fn parse_csv(value: &str) -> Vec<String> {
    let mut values = Vec::new();
    let mut current = String::new();
    let mut quoted = false;
    let mut chars = value.chars().peekable();
    let mut ended_with_record_break = false;

    while let Some(character) = chars.next() {
        match character {
            '"' if quoted && chars.peek() == Some(&'"') => {
                current.push('"');
                chars.next();
                ended_with_record_break = false;
            }
            '"' if quoted => {
                quoted = false;
                ended_with_record_break = false;
            }
            '"' if current.is_empty() => {
                quoted = true;
                ended_with_record_break = false;
            }
            ',' if !quoted => {
                values.push(std::mem::take(&mut current));
                ended_with_record_break = false;
            }
            '\r' if !quoted => {
                if chars.peek() == Some(&'\n') {
                    chars.next();
                }
                values.push(std::mem::take(&mut current));
                ended_with_record_break = true;
            }
            '\n' if !quoted => {
                values.push(std::mem::take(&mut current));
                ended_with_record_break = true;
            }
            _ => {
                current.push(character);
                ended_with_record_break = false;
            }
        }
    }

    if !ended_with_record_break || !current.is_empty() || values.is_empty() {
        values.push(current);
    }
    values.truncate(MAX_LIST_ITEMS);
    values
}

fn stringify_csv(values: impl IntoIterator<Item = String>) -> String {
    values
        .into_iter()
        .map(|value| {
            if value.contains(',')
                || value.contains('"')
                || value.contains('\r')
                || value.contains('\n')
            {
                format!("\"{}\"", value.replace('"', "\"\""))
            } else {
                value
            }
        })
        .collect::<Vec<_>>()
        .join(",")
}

fn item_matches(entry: &str, target: &str, case_sensitive: bool) -> bool {
    if case_sensitive {
        entry == target
    } else {
        entry.eq_ignore_ascii_case(target)
    }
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
    /// The member's roles, including the ones this run adds or removes.
    roles: Vec<u64>,
    effects: Vec<Effect>,
    /// Retains the real effect count while measurement wrappers temporarily own effects.
    effects_emitted: usize,
    waited: u32,
    cooldown_remaining: i64,
    cooldown_until: i64,
    http_requests: usize,
}

#[derive(Debug, Clone)]
struct ChangedVariable {
    value: Option<Value>,
    expires_at: Option<i64>,
}

impl<R: Random> Runner<'_, R> {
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

    fn step(&mut self, step: &Step) -> Result<Flow, RunError> {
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
                self.emit(Effect::ClearReactions {
                    channel_id,
                    message_id,
                    emoji: emoji.clone(),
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
                self.emit(Effect::RemoveUserReaction {
                    channel_id,
                    message_id,
                    user_id,
                    emoji: emoji.clone(),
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
                emoji: emoji.clone(),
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
                        "Assertion failed".to_owned()
                    } else {
                        message
                    }));
                }
            }
            Step::Throw { message } => {
                let message = truncate_chars(&self.eval(message)?.to_string(), 256);
                return Err(RunError::Thrown(if message.trim().is_empty() {
                    "Error thrown by flow".to_owned()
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
                self.set(*scope, name, value);
            }
            Step::SetStored { scope, name, value } => {
                let name = variable_name(self.eval(name)?)?;
                let value = self.eval(value)?;
                self.set(*scope, &name, value);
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
                self.set_with_expiry(*scope, name, value, expires_at);
            }
            Step::Change { scope, name, by } => {
                let current = number(&self.get(*scope, name))?;
                let by = number(&self.eval(by)?)?;
                let value = current.checked_add(by).ok_or(RunError::Overflow)?;
                self.set(*scope, name, Value::Number(value));
            }
            Step::CompareAndSet {
                scope,
                name,
                expected,
                value,
                result_var,
            } => {
                let expected = self.eval(expected)?;
                let matched = self.get(*scope, name) == expected;
                if matched {
                    let value = self.eval(value)?;
                    self.set(*scope, name, value);
                }
                self.set(Scope::Local, result_var, Value::Bool(matched));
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
                if !*unique || !list.contains(&item) {
                    list.push(item);
                }
                self.set(*scope, name, Value::List(list));
            }
            Step::RemoveList { scope, name, item } => {
                let item = self.eval(item)?;
                let mut list = native_list(self.get(*scope, name));
                list.retain(|entry| entry != &item);
                self.set(*scope, name, Value::List(list));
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
                self.set(*scope, name, Value::Object(object));
            }
            Step::Transaction(steps) => {
                let changed_before = self.changed.clone();
                let locals_before = self.locals.clone();
                match self.block(steps) {
                    Ok(flow) => return Ok(flow),
                    Err(error) => {
                        self.changed = changed_before;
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
                    self.set(Scope::Local, result_var, Value::Null(()));
                } else {
                    let now = self.context.now_unix.unwrap_or_else(current_unix_seconds);
                    let expires_at = now.checked_add(ttl_seconds).ok_or(RunError::Overflow)?;
                    let token = generate_uuid_v4(self.random);
                    self.set_with_expiry(*scope, name, Value::Text(token.clone()), expires_at);
                    self.set(Scope::Local, result_var, Value::Text(token));
                }
            }
            Step::ReleaseMutex { scope, name, token } => {
                let token = self.eval(token)?;
                if self.get(*scope, name) == token && !matches!(token, Value::Null(())) {
                    self.delete(*scope, name);
                }
            }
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
                self.set(*scope, name, Value::Object(scores));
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
                self.set(*scope, name, Value::Object(scores));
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
                    self.locals.insert(parameter.clone(), argument);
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
                            self.locals.insert("result".to_owned(), value);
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
                        self.set(Scope::Local, name, Value::Number(index));
                    }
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
                    self.set(Scope::Local, item_var, Value::Text(item));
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
                    self.set(Scope::Local, item_var, item);
                    if let Some(name) = index_var {
                        self.set(
                            Scope::Local,
                            name,
                            Value::Number(i64::try_from(index).unwrap_or(i64::MAX)),
                        );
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
                self.set(*scope, &storage_key, Value::Number(next_until));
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
                let (left, right) = (number(&self.eval(left)?)?, number(&self.eval(right)?)?);
                Value::Number(math(*op, left, right)?)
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
                    MAX_MESSAGE_LEN,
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
                    TextTransformOp::Sha256 => {
                        Value::Text(format!("{:x}", Sha256::digest(rendered)))
                    }
                    TextTransformOp::EscapeMarkdown => Value::Text(escape_markdown(&rendered)),
                    TextTransformOp::EscapeMentions => Value::Text(escape_mentions(&rendered)),
                    TextTransformOp::StripMentions => Value::Text(strip_mentions(&rendered)),
                    TextTransformOp::StripMarkdown => Value::Text(strip_markdown(&rendered)),
                    TextTransformOp::SanitizeText => Value::Text(sanitize_text(&rendered)),
                    TextTransformOp::TruncateDiscordMessage => {
                        Value::Text(truncate_chars(&rendered, MAX_MESSAGE_LEN))
                    }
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
                Value::Text(truncate_chars(&out, MAX_MESSAGE_LEN))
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
                Value::Text(truncate_chars(&out, MAX_MESSAGE_LEN))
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
                Value::Bool(native_list(self.eval(list)?).contains(&self.eval(item)?))
            }
            Calc::ListCountValue(list, item) => {
                let item = self.eval(item)?;
                let count = native_list(self.eval(list)?)
                    .iter()
                    .filter(|entry| *entry == &item)
                    .count();
                Value::Number(i64::try_from(count).unwrap_or(i64::MAX))
            }
            Calc::ListIndexOf(list, item) => {
                let item = self.eval(item)?;
                let index = native_list(self.eval(list)?)
                    .iter()
                    .position(|entry| entry == &item)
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
                items.retain(|entry| entry != &item);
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
                .ok_or_else(|| RunError::MissingDebounceScope("server")),
            Scope::Channel => self
                .context
                .channel_id
                .map(|id| id.to_string())
                .ok_or_else(|| RunError::MissingDebounceScope("channel")),
            Scope::Member => match (self.context.guild_id, self.context.user_id) {
                (Some(guild), Some(user)) => Ok(format!("{guild}:{user}")),
                (None, _) => missing("server"),
                (_, None) => missing("member"),
            },
            Scope::User => self
                .context
                .user_id
                .map(|id| id.to_string())
                .ok_or_else(|| RunError::MissingDebounceScope("user")),
            Scope::Message => self
                .context
                .message_id
                .map(|id| id.to_string())
                .ok_or_else(|| RunError::MissingDebounceScope("message")),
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

    fn set(&mut self, scope: Scope, name: &str, value: Value) {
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
    }

    fn set_with_expiry(&mut self, scope: Scope, name: &str, value: Value, expires_at: i64) {
        debug_assert_ne!(scope, Scope::Local);
        self.changed.insert(
            (scope, name.to_owned()),
            ChangedVariable {
                value: Some(value),
                expires_at: Some(expires_at),
            },
        );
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

    fn render(&self, template: &str) -> String {
        self.render_max(template, MAX_MESSAGE_LEN)
    }

    fn render_max(&self, template: &str, max_chars: usize) -> String {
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

    fn render_optional(&self, template: Option<&str>, max_chars: usize) -> Option<String> {
        let rendered = self.render_max(template?, max_chars);
        (!rendered.trim().is_empty()).then_some(rendered)
    }

    fn render_required(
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

    fn member_id(&self, template: &str) -> Result<u64, RunError> {
        let rendered = self.render_max(template, 100);
        parse_snowflake_or_mention(&rendered).ok_or(RunError::InvalidMemberId)
    }

    fn snowflake_id(&self, template: &str) -> Result<u64, RunError> {
        let rendered = self.render_max(template, 100);
        parse_snowflake_or_mention(&rendered).ok_or(RunError::InvalidTargetId)
    }

    fn channel_target(&self, template: &str) -> Result<ChannelTarget, RunError> {
        if template.trim() == "{created.channel.id}" {
            return Ok(ChannelTarget::LastCreated);
        }
        self.snowflake_id(template).map(ChannelTarget::Id)
    }

    fn role_target(&self, template: &str) -> Result<RoleTarget, RunError> {
        if template.trim() == "{created.role.id}" {
            return Ok(RoleTarget::LastCreated);
        }
        self.snowflake_id(template).map(RoleTarget::Id)
    }

    fn invite_target(&self, template: &str) -> Result<InviteTarget, RunError> {
        if template.trim() == "{created.invite.code}" {
            return Ok(InviteTarget::LastCreated);
        }
        let code = self.render_required(template, 32, "invite code")?;
        if code.trim().chars().any(char::is_whitespace) {
            return Err(RunError::InvalidTargetId);
        }
        Ok(InviteTarget::Code(code.trim().to_owned()))
    }

    fn scheduled_event_target(&self, template: &str) -> Result<ScheduledEventTarget, RunError> {
        if template.trim() == "{created.event.id}" {
            return Ok(ScheduledEventTarget::LastCreated);
        }
        self.snowflake_id(template).map(ScheduledEventTarget::Id)
    }

    fn scheduled_event_start(&self, template: &str) -> Result<i64, RunError> {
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

    fn webhook_target(&self, template: &str) -> Result<WebhookTarget, RunError> {
        if template.trim() == "{created.webhook.id}" {
            return Ok(WebhookTarget::LastCreated);
        }
        self.snowflake_id(template).map(WebhookTarget::Id)
    }

    fn emoji_target(&self, template: &str) -> Result<EmojiTarget, RunError> {
        if template.trim() == "{created.emoji.id}" {
            return Ok(EmojiTarget::LastCreated);
        }
        self.snowflake_id(template).map(EmojiTarget::Id)
    }

    fn sticker_target(&self, template: &str) -> Result<StickerTarget, RunError> {
        if template.trim() == "{created.sticker.id}" {
            return Ok(StickerTarget::LastCreated);
        }
        self.snowflake_id(template).map(StickerTarget::Id)
    }

    fn task_target(&self, value: &str) -> Result<TaskTarget, RunError> {
        if value.trim() == "{created.task.id}" {
            return Ok(TaskTarget::LastCreated);
        }
        let value = value.trim();
        if value.is_empty() || value.chars().count() > 64 {
            return Err(RunError::InvalidTargetId);
        }
        Ok(TaskTarget::Id(value.to_owned()))
    }

    fn embeds(&self, compiled: &[CompiledEmbed]) -> Result<(Vec<RenderedEmbed>, usize), RunError> {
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

    fn message(
        &self,
        compiled: &CompiledMessage,
        require_body: bool,
    ) -> Result<MessagePayload, RunError> {
        let content = self.render_optional(compiled.content.as_deref(), MAX_MESSAGE_LEN);
        let (embeds, _) = self.embeds(&compiled.embeds)?;

        let mut components = Vec::with_capacity(compiled.components.len());
        for row in &compiled.components {
            components.push(self.component_row(row)?);
        }

        let poll = compiled
            .poll
            .as_ref()
            .map(|poll| self.poll(poll))
            .transpose()?;
        let attachments = self.attachments(&compiled.attachments)?;

        if require_body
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
        })
    }

    fn poll(&self, compiled: &CompiledPoll) -> Result<RenderedPoll, RunError> {
        let question =
            self.render_required(&compiled.question, MAX_POLL_QUESTION_LEN, "poll question")?;
        let mut answers = Vec::with_capacity(compiled.answers.len());
        for answer in &compiled.answers {
            answers.push(RenderedPollAnswer {
                text: self.render_required(&answer.text, MAX_POLL_ANSWER_LEN, "poll answer")?,
                emoji: answer.emoji.clone(),
            });
        }
        Ok(RenderedPoll {
            question,
            answers,
            duration_hours: compiled.duration_hours,
            allow_multiselect: compiled.allow_multiselect,
        })
    }

    fn attachments(
        &self,
        compiled: &[CompiledAttachment],
    ) -> Result<Vec<RenderedAttachment>, RunError> {
        let mut rendered = Vec::with_capacity(compiled.len());
        for item in compiled {
            rendered.push(RenderedAttachment {
                filename: item.filename.clone(),
                content: self.render_required(
                    &item.content,
                    MAX_ATTACHMENT_CONTENT_LEN,
                    "attachment content",
                )?,
            });
        }
        Ok(rendered)
    }

    fn modal_inputs(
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

    fn embed(&self, compiled: &CompiledEmbed) -> Result<(RenderedEmbed, usize), RunError> {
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

    fn component_row(&self, row: &CompiledComponentRow) -> Result<RenderedComponentRow, RunError> {
        match row {
            CompiledComponentRow::Buttons(buttons) => {
                let mut rendered = Vec::with_capacity(buttons.len());
                for button in buttons {
                    rendered.push(match button {
                        CompiledButton::Action {
                            id,
                            label,
                            emoji,
                            style,
                            disabled,
                        } => {
                            let label =
                                self.render_optional(label.as_deref(), MAX_BUTTON_LABEL_LEN);
                            if label.is_none() && emoji.is_none() {
                                return Err(RunError::EmptyButton);
                            }
                            RenderedButton::Action {
                                id: id.clone(),
                                label,
                                emoji: emoji.clone(),
                                style: *style,
                                disabled: *disabled,
                            }
                        }
                        CompiledButton::Link {
                            url,
                            label,
                            emoji,
                            disabled,
                        } => {
                            let label =
                                self.render_optional(label.as_deref(), MAX_BUTTON_LABEL_LEN);
                            if label.is_none() && emoji.is_none() {
                                return Err(RunError::EmptyButton);
                            }
                            RenderedButton::Link {
                                url: url.clone(),
                                label,
                                emoji: emoji.clone(),
                                disabled: *disabled,
                            }
                        }
                    });
                }
                Ok(RenderedComponentRow::Buttons(rendered))
            }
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
                        emoji: option.emoji.clone(),
                        default: option.default,
                    });
                }
                Ok(RenderedComponentRow::SelectMenu {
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
            } => Ok(RenderedComponentRow::EntitySelectMenu {
                id: id.clone(),
                kind: *kind,
                placeholder: self
                    .render_optional(placeholder.as_deref(), MAX_SELECT_PLACEHOLDER_LEN),
                min_values: *min_values,
                max_values: *max_values,
                disabled: *disabled,
                channel_types: channel_types.clone(),
            }),
        }
    }
}

/// Unset variables and empty texts count as 0, so counters just work.
fn number(value: &Value) -> Result<i64, RunError> {
    match value {
        Value::Text(text) if text.trim().is_empty() => Ok(0),
        _ => value
            .as_number()
            .ok_or_else(|| RunError::NotANumber(value.to_string())),
    }
}

fn math(op: MathOp, left: i64, right: i64) -> Result<i64, RunError> {
    let result = match op {
        MathOp::Add => left.checked_add(right),
        MathOp::Subtract => left.checked_sub(right),
        MathOp::Multiply => left.checked_mul(right),
        MathOp::Divide | MathOp::Modulo if right == 0 => return Err(RunError::DivisionByZero),
        MathOp::Divide => left.checked_div(right),
        MathOp::Modulo => left.checked_rem(right),
    };
    result.ok_or(RunError::Overflow)
}

fn decimal(value: &Value) -> Result<Decimal, RunError> {
    match value {
        Value::Text(text) if text.trim().is_empty() => Ok(Decimal::ZERO),
        _ => value
            .as_decimal()
            .ok_or_else(|| RunError::NotANumber(value.to_string())),
    }
}

fn number_unary(op: NumberUnaryOp, value: Decimal) -> Result<Decimal, RunError> {
    match op {
        NumberUnaryOp::Abs => Ok(value.abs()),
        NumberUnaryOp::Round => Ok(value.round()),
        NumberUnaryOp::Floor => Ok(value.floor()),
        NumberUnaryOp::Ceil => Ok(value.ceil()),
        NumberUnaryOp::Sqrt | NumberUnaryOp::Log => {
            let raw = value.to_f64().ok_or(RunError::InvalidNumericOperation)?;
            let result = match op {
                NumberUnaryOp::Sqrt if raw >= 0.0 => raw.sqrt(),
                NumberUnaryOp::Log if raw > 0.0 => raw.ln(),
                _ => return Err(RunError::InvalidNumericOperation),
            };
            Decimal::from_f64_retain(result).ok_or(RunError::Overflow)
        }
    }
}

fn number_binary(op: NumberBinaryOp, left: Decimal, right: Decimal) -> Result<Decimal, RunError> {
    match op {
        NumberBinaryOp::Min => Ok(left.min(right)),
        NumberBinaryOp::Max => Ok(left.max(right)),
        NumberBinaryOp::Percentage => {
            if right.is_zero() {
                return Err(RunError::DivisionByZero);
            }
            Ok(left * Decimal::ONE_HUNDRED / right)
        }
        NumberBinaryOp::PercentOf => Ok(left * right / Decimal::ONE_HUNDRED),
        NumberBinaryOp::Power => {
            let base = left.to_f64().ok_or(RunError::InvalidNumericOperation)?;
            let exponent = right.to_f64().ok_or(RunError::InvalidNumericOperation)?;
            Decimal::from_f64_retain(base.powf(exponent)).ok_or(RunError::Overflow)
        }
    }
}

fn generate_uuid_v4(random: &mut impl Random) -> String {
    let mut bytes = [0_u8; 16];
    for byte in &mut bytes {
        *byte = random.between(0, 255) as u8;
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    format!(
        "{:02x}{:02x}{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        bytes[0],
        bytes[1],
        bytes[2],
        bytes[3],
        bytes[4],
        bytes[5],
        bytes[6],
        bytes[7],
        bytes[8],
        bytes[9],
        bytes[10],
        bytes[11],
        bytes[12],
        bytes[13],
        bytes[14],
        bytes[15],
    )
}

fn format_number(value: Decimal, decimals: u32) -> String {
    let rounded = value.round_dp(decimals);
    let negative = rounded.is_sign_negative();
    let rendered = rounded.abs().to_string();
    let (integer, fraction) = rendered.split_once('.').unwrap_or((&rendered, ""));
    let mut grouped = String::with_capacity(integer.len() + integer.len() / 3 + 1);
    for (index, character) in integer.chars().enumerate() {
        if index > 0 && (integer.len() - index).is_multiple_of(3) {
            grouped.push(',');
        }
        grouped.push(character);
    }
    if negative {
        grouped.insert(0, '-');
    }
    if decimals == 0 {
        return grouped;
    }
    let mut fraction = fraction.to_owned();
    fraction.truncate(decimals as usize);
    while fraction.len() < decimals as usize {
        fraction.push('0');
    }
    format!("{grouped}.{fraction}")
}

fn capitalize(value: &str) -> String {
    let mut chars = value.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
        None => String::new(),
    }
}

fn title_case(value: &str) -> String {
    let mut word_start = true;
    value
        .chars()
        .flat_map(|ch| {
            let output: String = if word_start && ch.is_alphabetic() {
                word_start = false;
                ch.to_uppercase().collect()
            } else {
                if !ch.is_alphanumeric() {
                    word_start = true;
                }
                ch.to_lowercase().collect()
            };
            output.chars().collect::<Vec<_>>()
        })
        .collect()
}

fn url_encode(value: &str) -> String {
    let mut out = String::new();
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(char::from(byte));
        } else {
            use std::fmt::Write;
            let _ = write!(out, "%{byte:02X}");
        }
    }
    out
}

fn url_decode(value: &str) -> String {
    let mut bytes = Vec::with_capacity(value.len());
    let raw = value.as_bytes();
    let mut index = 0;
    while index < raw.len() {
        if raw[index] == b'%' && index + 2 < raw.len() {
            let hex = std::str::from_utf8(&raw[index + 1..index + 3]).ok();
            if let Some(parsed) = hex.and_then(|hex| u8::from_str_radix(hex, 16).ok()) {
                bytes.push(parsed);
                index += 3;
                continue;
            }
        }
        bytes.push(if raw[index] == b'+' { b' ' } else { raw[index] });
        index += 1;
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

fn escape_markdown(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        if matches!(ch, '\\' | '*' | '_' | '~' | '`' | '|' | '>' | '[' | ']') {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

fn strip_mentions(value: &str) -> String {
    value
        .replace("@everyone", "everyone")
        .replace("@here", "here")
        .replace("<@", "<@\u{200B}")
        .replace("<@&", "<@&\u{200B}")
        .replace("<#", "<#\u{200B}")
}

fn escape_mentions(value: &str) -> String {
    value.replace('@', "@\u{200b}")
}

fn strip_markdown(value: &str) -> String {
    value
        .chars()
        .filter(|ch| !matches!(ch, '*' | '_' | '~' | '`' | '|' | '>' | '[' | ']'))
        .collect()
}

fn sanitize_text(value: &str) -> String {
    value
        .chars()
        .filter(|ch| !ch.is_control() || matches!(ch, '\n' | '\t'))
        .collect::<String>()
        .trim()
        .to_owned()
}

/// Equality compares numbers when both sides read as numbers, text otherwise.
/// Ordering needs numbers. `contains` ignores case.
fn compare(op: CompareOp, left: &Value, right: &Value) -> Result<bool, RunError> {
    let numbers = left.as_number().zip(right.as_number());
    Ok(match op {
        CompareOp::Equal | CompareOp::NotEqual => {
            let equal = match numbers {
                Some((left, right)) => left == right,
                None => left.to_string() == right.to_string(),
            };
            equal == (op == CompareOp::Equal)
        }
        CompareOp::Contains => left
            .to_string()
            .to_lowercase()
            .contains(&right.to_string().to_lowercase()),
        CompareOp::StartsWith => left
            .to_string()
            .to_lowercase()
            .starts_with(&right.to_string().to_lowercase()),
        CompareOp::EndsWith => left
            .to_string()
            .to_lowercase()
            .ends_with(&right.to_string().to_lowercase()),
        CompareOp::Less
        | CompareOp::LessOrEqual
        | CompareOp::Greater
        | CompareOp::GreaterOrEqual => {
            let ordering = number(left)?.cmp(&number(right)?);
            match op {
                CompareOp::Less => ordering == Ordering::Less,
                CompareOp::LessOrEqual => ordering != Ordering::Greater,
                CompareOp::Greater => ordering == Ordering::Greater,
                _ => ordering != Ordering::Less,
            }
        }
    })
}

/// Parse a Discord snowflake ID or mention (`<@id>`, `<@!id>`, `<@&id>`, `<#id>`).
/// If multiple comma-separated IDs are passed from a multi-select menu, uses the first.
fn parse_snowflake_or_mention(value: &str) -> Option<u64> {
    let first = value.split(',').next().unwrap_or(value).trim();
    let inner = first
        .strip_prefix('<')
        .and_then(|rest| rest.strip_suffix('>'))
        .unwrap_or(first);
    let digits = inner
        .strip_prefix("@!")
        .or_else(|| inner.strip_prefix("@&"))
        .or_else(|| inner.strip_prefix('@'))
        .or_else(|| inner.strip_prefix('#'))
        .unwrap_or(inner);
    ((17..=20).contains(&digits.len()) && digits.bytes().all(|byte| byte.is_ascii_digit()))
        .then(|| digits.parse::<u64>().ok())
        .flatten()
        .filter(|id| *id != 0)
}

/// Validate a raw Discord snowflake ID, without accepting a mention or a list.
fn is_raw_snowflake_id(value: &str) -> bool {
    let value = value.trim();
    (17..=20).contains(&value.len())
        && value.bytes().all(|byte| byte.is_ascii_digit())
        && value.bytes().any(|byte| byte != b'0')
}

fn is_email(value: &str) -> bool {
    let value = value.trim();
    let Some((local, domain)) = value.rsplit_once('@') else {
        return false;
    };
    !local.is_empty()
        && local.len() <= 64
        && local
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b".!#$%&'*+/=?^_`{|}~-".contains(&byte))
        && domain.split('.').count() >= 2
        && domain.split('.').all(|label| {
            !label.is_empty()
                && label.len() <= 63
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
        })
}

fn is_http_url(value: &str) -> bool {
    let value = value.trim();
    if value.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return false;
    }
    let Some(authority) = value
        .strip_prefix("https://")
        .or_else(|| value.strip_prefix("http://"))
    else {
        return false;
    };
    let authority = authority.split(['/', '?', '#']).next().unwrap_or("");
    !authority.is_empty() && !authority.contains('@') && !authority.starts_with(':')
}

pub(crate) fn truncate_chars(text: &str, max_chars: usize) -> String {
    match text.char_indices().nth(max_chars) {
        Some((cut, _)) => text[..cut].to_owned(),
        None => text.to_owned(),
    }
}

/// Avoid leaking legacy server-scoped secrets through a diagnostic log.
fn redact_server_templates(template: &str) -> String {
    let mut redacted = String::with_capacity(template.len());
    let mut remaining = template;
    while let Some(start) = remaining.find("{server:") {
        redacted.push_str(&remaining[..start]);
        let placeholder = &remaining[start..];
        let Some(end) = placeholder.find('}') else {
            redacted.push_str(placeholder);
            return redacted;
        };
        redacted.push_str("[server value redacted]");
        remaining = &placeholder[end + 1..];
    }
    redacted.push_str(remaining);
    redacted
}

const fn timestamp_style_code(style: TimestampStyle) -> char {
    match style {
        TimestampStyle::Relative => 'R',
        TimestampStyle::ShortTime => 't',
        TimestampStyle::LongTime => 'T',
        TimestampStyle::ShortDate => 'd',
        TimestampStyle::LongDate => 'D',
        TimestampStyle::ShortDateTime => 'f',
        TimestampStyle::LongDateTime => 'F',
    }
}

const fn date_unit_seconds(unit: DateUnit) -> i64 {
    match unit {
        DateUnit::Seconds => 1,
        DateUnit::Minutes => 60,
        DateUnit::Hours => 60 * 60,
        DateUnit::Days => 24 * 60 * 60,
    }
}

fn validate_timestamp(timestamp: i64) -> Result<OffsetDateTime, RunError> {
    OffsetDateTime::from_unix_timestamp(timestamp).map_err(|_| RunError::InvalidTimestamp)
}

fn timestamp_value(value: &Value) -> Result<i64, RunError> {
    validate_timestamp(number(value)?).map(|timestamp| timestamp.unix_timestamp())
}

fn parse_iso_timestamp(value: &str) -> Result<i64, RunError> {
    let value = value.trim();
    if let Ok(timestamp) = OffsetDateTime::parse(value, &Rfc3339) {
        return Ok(timestamp.unix_timestamp());
    }
    let format = format_description::parse_borrowed::<3>("[year]-[month]-[day]")
        .map_err(|_| RunError::InvalidIsoDate)?;
    Date::parse(value, &format)
        .map(|date| date.with_time(Time::MIDNIGHT).assume_utc().unix_timestamp())
        .map_err(|_| RunError::InvalidIsoDate)
}

fn timestamp_from_parts(
    year: i64,
    month: i64,
    day: i64,
    hour: i64,
    minute: i64,
    second: i64,
) -> Result<i64, RunError> {
    Ok(
        date_time_from_parts(year, month, day, hour, minute, second)?
            .assume_utc()
            .unix_timestamp(),
    )
}

fn timestamp_from_parts_in_timezone(
    year: i64,
    month: i64,
    day: i64,
    hour: i64,
    minute: i64,
    second: i64,
    timezone: &str,
) -> Result<i64, RunError> {
    let timezone = timezone.trim();
    let tz = timezones::get_by_name(timezone)
        .filter(|tz| tz.name() == timezone)
        .ok_or_else(|| RunError::InvalidTimezone(timezone.to_owned()))?;
    date_time_from_parts(year, month, day, hour, minute, second)?
        // An autumn overlap deterministically uses the earlier instant.
        .assume_timezone(tz)
        .take_first()
        .map(|date_time| date_time.unix_timestamp())
        .ok_or(RunError::NonexistentLocalDateTime)
}

fn date_time_from_parts(
    year: i64,
    month: i64,
    day: i64,
    hour: i64,
    minute: i64,
    second: i64,
) -> Result<time::PrimitiveDateTime, RunError> {
    let year = i32::try_from(year).map_err(|_| RunError::InvalidDateParts)?;
    let month = u8::try_from(month)
        .ok()
        .and_then(|month| Month::try_from(month).ok())
        .ok_or(RunError::InvalidDateParts)?;
    let day = u8::try_from(day).map_err(|_| RunError::InvalidDateParts)?;
    let hour = u8::try_from(hour).map_err(|_| RunError::InvalidDateParts)?;
    let minute = u8::try_from(minute).map_err(|_| RunError::InvalidDateParts)?;
    let second = u8::try_from(second).map_err(|_| RunError::InvalidDateParts)?;
    Date::from_calendar_date(year, month, day)
        .and_then(|date| Time::from_hms(hour, minute, second).map(|time| date.with_time(time)))
        .map_err(|_| RunError::InvalidDateParts)
}

fn date_part(timestamp: i64, part: DatePart) -> Result<i64, RunError> {
    date_part_from_datetime(validate_timestamp(timestamp)?, part)
}

fn date_part_in_timezone(timestamp: i64, timezone: &str, part: DatePart) -> Result<i64, RunError> {
    let timezone = timezone.trim();
    let tz = timezones::get_by_name(timezone)
        .filter(|tz| tz.name() == timezone)
        .ok_or_else(|| RunError::InvalidTimezone(timezone.to_owned()))?;
    date_part_from_datetime(validate_timestamp(timestamp)?.to_timezone(tz), part)
}

fn date_part_from_datetime(date: OffsetDateTime, part: DatePart) -> Result<i64, RunError> {
    Ok(match part {
        DatePart::Day => i64::from(date.day()),
        DatePart::Month => i64::from(u8::from(date.month())),
        DatePart::Year => i64::from(date.year()),
        DatePart::Hour => i64::from(date.hour()),
        DatePart::Minute => i64::from(date.minute()),
        DatePart::Weekday => i64::from(date.weekday().number_from_monday()),
    })
}

fn date_boundary(timestamp: i64, end: bool) -> Result<i64, RunError> {
    let date = validate_timestamp(timestamp)?.date();
    let time = if end {
        Time::from_hms(23, 59, 59).map_err(|_| RunError::InvalidTimestamp)?
    } else {
        Time::MIDNIGHT
    };
    Ok(date.with_time(time).assume_utc().unix_timestamp())
}

fn date_boundary_in_timezone(timestamp: i64, timezone: &str, end: bool) -> Result<i64, RunError> {
    let timezone = timezone.trim();
    let tz = timezones::get_by_name(timezone)
        .filter(|tz| tz.name() == timezone)
        .ok_or_else(|| RunError::InvalidTimezone(timezone.to_owned()))?;
    let date = validate_timestamp(timestamp)?.to_timezone(tz).date();
    let time = if end {
        Time::from_hms(23, 59, 59).map_err(|_| RunError::InvalidTimestamp)?
    } else {
        Time::MIDNIGHT
    };
    let local = date.with_time(time);
    let boundary = if end {
        local.assume_timezone(tz).take_second()
    } else {
        local.assume_timezone(tz).take_first()
    }
    .ok_or(RunError::InvalidTimestamp)?;
    Ok(boundary.unix_timestamp())
}

fn format_timestamp(timestamp: i64, format: DateFormat) -> Result<String, RunError> {
    let date = validate_timestamp(timestamp)?;
    format_offset_timestamp(date, format)
}

fn format_timestamp_at_offset(
    timestamp: i64,
    offset_minutes: i64,
    format: DateFormat,
) -> Result<String, RunError> {
    if !(-14 * 60..=14 * 60).contains(&offset_minutes) {
        return Err(RunError::InvalidUtcOffset);
    }
    let offset_seconds =
        i32::try_from(offset_minutes * 60).map_err(|_| RunError::InvalidUtcOffset)?;
    let offset = time::UtcOffset::from_whole_seconds(offset_seconds)
        .map_err(|_| RunError::InvalidUtcOffset)?;
    format_offset_timestamp(validate_timestamp(timestamp)?.to_offset(offset), format)
}

fn format_timestamp_in_timezone(
    timestamp: i64,
    timezone: &str,
    format: DateFormat,
) -> Result<String, RunError> {
    let timezone = timezone.trim();
    let tz = timezones::get_by_name(timezone)
        .filter(|tz| tz.name() == timezone)
        .ok_or_else(|| RunError::InvalidTimezone(timezone.to_owned()))?;
    format_offset_timestamp(validate_timestamp(timestamp)?.to_timezone(tz), format)
}

fn format_offset_timestamp(date: OffsetDateTime, format: DateFormat) -> Result<String, RunError> {
    let month = u8::from(date.month());
    let offset = date.offset();
    let offset_minutes = offset.whole_minutes();
    let offset_sign = if offset_minutes < 0 { '-' } else { '+' };
    let offset_minutes = offset_minutes.unsigned_abs();
    let offset_label = if offset_minutes == 0 {
        "UTC".to_owned()
    } else {
        format!(
            "UTC{offset_sign}{:02}:{:02}",
            offset_minutes / 60,
            offset_minutes % 60
        )
    };
    let time_offset_label = if offset_minutes == 0 {
        "Z".to_owned()
    } else {
        format!(
            "{offset_sign}{:02}:{:02}",
            offset_minutes / 60,
            offset_minutes % 60
        )
    };
    Ok(match format {
        DateFormat::Iso => date
            .format(&Rfc3339)
            .map_err(|_| RunError::InvalidTimestamp)?,
        DateFormat::Date => format!("{:04}-{:02}-{:02}", date.year(), month, date.day()),
        DateFormat::Time => format!(
            "{:02}:{:02}:{:02}{time_offset_label}",
            date.hour(),
            date.minute(),
            date.second()
        ),
        DateFormat::DateTime => format!(
            "{:04}-{:02}-{:02} {:02}:{:02}:{:02} {offset_label}",
            date.year(),
            month,
            date.day(),
            date.hour(),
            date.minute(),
            date.second()
        ),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{ModalInputSpec, Program};

    /// Always picks the highest number.
    struct Highest;

    impl Random for Highest {
        fn between(&mut self, _min: i64, max: i64) -> i64 {
            max
        }
    }

    fn program(json: &str) -> CompiledProgram {
        serde_json::from_str::<Program>(json)
            .expect("valid json")
            .compile()
            .expect("valid program")
    }

    fn context<'a>(options: &'a [(String, String)], roles: &'a [u64]) -> Context<'a> {
        Context {
            user_id: Some(42),
            user_name: Some("ada"),
            roles,
            guild_id: Some(7),
            channel_id: Some(9),
            message_id: Some(99),
            options,
            ..Context::default()
        }
    }

    fn run_slash(
        compiled: &CompiledProgram,
        name: &str,
        ctx: Context<'_>,
        saved: &SavedVariables,
    ) -> Execution {
        compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name },
                    context: ctx,
                },
                saved,
                &mut Highest,
            )
            .pop()
            .expect("command matched")
    }

    #[test]
    fn runs_the_matching_slash_command() {
        let compiled = program(
            r#"{"handlers":[
                {"trigger":{"type":"slash_command","name":"greet","description":"Greet someone",
                  "options":[{"name":"who","description":"Who","kind":"user","required":true}]},
                 "actions":[{"type":"reply","content":"Hello {option.who}!","ephemeral":true}]},
                {"trigger":{"type":"slash_command","name":"other","description":"Other"},
                 "actions":[{"type":"reply","content":"no"}]}
            ]}"#,
        );
        let options = [("who".to_owned(), "<@1>".to_owned())];
        let execution = run_slash(
            &compiled,
            "greet",
            context(&options, &[]),
            &SavedVariables::default(),
        );
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("Hello <@1>!"),
                ephemeral: true,
            }]
        );
        assert_eq!(execution.trigger, "/greet");
        assert_eq!(execution.error, None);
    }

    #[test]
    fn emits_redacted_observability_logs() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"debug","description":"Debug"},"actions":[{"type":"debug_log","message":"member={member:xp}, secret={server:token}"},{"type":"trace_branch","label":"premium-{server:token}"}]}]}"#,
        );
        let saved = SavedVariables {
            member: HashMap::from([("xp".to_owned(), Value::Number(7))]),
            server: HashMap::from([("token".to_owned(), Value::Text("never-log-this".to_owned()))]),
            ..SavedVariables::default()
        };

        let execution = run_slash(&compiled, "debug", context(&[], &[]), &saved);

        assert_eq!(
            execution.effects,
            vec![
                Effect::DebugLog {
                    message: "member=7, secret=[server value redacted]".to_owned(),
                },
                Effect::TraceBranch {
                    label: "premium-[server value redacted]".to_owned(),
                }
            ]
        );
    }

    #[test]
    fn plans_observability_measurements_metrics_sampling_and_owner_alerts() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"observe","description":"Observe"},"actions":[
                {"type":"measure_duration","label":"send_notice","actions":[{"type":"reply","content":"done"}]},
                {"type":"increment_metric","name":"orders_processed","by":{"type":"number","value":2}},
                {"type":"sample","rate_percent":100,"actions":[{"type":"trace_branch","label":"sampled"}]},
                {"type":"notify_owner","message":"Flow failed: {var:error}"}
            ]}]}"#,
        );

        let execution = run_slash(
            &compiled,
            "observe",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(
            execution.effects,
            vec![
                Effect::MeasureDuration {
                    label: "send_notice".to_owned(),
                    effects: vec![Effect::Reply {
                        message: MessagePayload::text("done"),
                        ephemeral: false,
                    }],
                },
                Effect::IncrementMetric {
                    name: "orders_processed".to_owned(),
                    by: 2,
                },
                Effect::TraceBranch {
                    label: "sampled".to_owned(),
                },
                Effect::NotifyOwner {
                    message: "Flow failed: ".to_owned(),
                },
            ]
        );
    }

    #[test]
    fn plans_moderation_effects_for_a_user_command_option() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"moderate","description":"Moderate",
              "options":[{"name":"member","description":"Member","kind":"user","required":true}]},
             "actions":[
                {"type":"timeout","member_id":"{option.member}","seconds":600,"reason":"Rule violation"},
                {"type":"kick","member_id":"{option.member}","reason":"Escalated"},
                {"type":"ban","member_id":"{option.member}","reason":"Repeated violations"},
                {"type":"direct_message","member_id":"{option.member}","content":"You were moderated."}
             ]}]}"#,
        );
        let options = [("member".to_owned(), "<@!123456789012345678>".to_owned())];

        let execution = run_slash(
            &compiled,
            "moderate",
            context(&options, &[]),
            &SavedVariables::default(),
        );

        assert_eq!(
            execution.effects,
            vec![
                Effect::Timeout {
                    member_id: 123_456_789_012_345_678,
                    seconds: 600,
                    reason: Some("Rule violation".to_owned()),
                },
                Effect::Kick {
                    member_id: 123_456_789_012_345_678,
                    reason: Some("Escalated".to_owned()),
                },
                Effect::Ban {
                    member_id: 123_456_789_012_345_678,
                    reason: Some("Repeated violations".to_owned()),
                },
                Effect::DirectMessage {
                    member_id: 123_456_789_012_345_678,
                    content: "You were moderated.".to_owned(),
                },
            ]
        );
        assert_eq!(execution.error, None);
    }

    #[test]
    fn plans_deleting_the_matched_message() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"message_contains","pattern":"spam"},"actions":[
                {"type":"delete_message"},{"type":"direct_message","member_id":"123456789012345678","content":"Please do not spam."}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::Message {
                        content: "spam links",
                    },
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("message matched");

        assert_eq!(
            execution.effects,
            vec![
                Effect::DeleteMessage,
                Effect::DirectMessage {
                    member_id: 123_456_789_012_345_678,
                    content: "Please do not spam.".to_owned(),
                },
            ]
        );
    }

    #[test]
    fn branches_on_roles_and_sees_roles_it_adds() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"verify","description":"Verify"},"actions":[
                {"type":"if","condition":{"type":"has_role","role_id":"111111111111111111"},
                 "then":[{"type":"reply","content":"Already verified"},{"type":"stop"}]},
                {"type":"add_role","role_id":"111111111111111111"},
                {"type":"if","condition":{"type":"has_role","role_id":"111111111111111111"},
                 "then":[{"type":"reply","content":"Verified!"}],
                 "else":[{"type":"reply","content":"unreachable"}]},
                {"type":"reply","content":"after"}
            ]}]}"#,
        );
        let saved = SavedVariables::default();

        let verified = run_slash(
            &compiled,
            "verify",
            context(&[], &[111_111_111_111_111_111]),
            &saved,
        );
        assert_eq!(
            verified.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("Already verified"),
                ephemeral: false
            }]
        );

        let fresh = run_slash(&compiled, "verify", context(&[], &[]), &saved);
        let replies: Vec<_> = fresh
            .effects
            .iter()
            .filter_map(|effect| match effect {
                Effect::Reply { message, .. } => message.content.as_deref(),
                _ => None,
            })
            .collect();
        assert_eq!(replies, ["Verified!", "after"]);
    }

    #[test]
    fn checks_any_and_all_member_roles() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"roles","description":"Roles"},"actions":[
                {"type":"set_variable","scope":"local","name":"any","value":{"type":"has_any_role","roles":{"type":"split_text","text":{"type":"text","value":"111111111111111111,333333333333333333"},"separator":","}}},
                {"type":"set_variable","scope":"local","name":"all","value":{"type":"has_all_roles","roles":{"type":"split_text","text":{"type":"text","value":"111111111111111111,222222222222222222"},"separator":","}}},
                {"type":"set_variable","scope":"local","name":"missing","value":{"type":"has_all_roles","roles":{"type":"split_text","text":{"type":"text","value":"111111111111111111,333333333333333333"},"separator":","}}},
                {"type":"reply","content":"{var:any}/{var:all}/{var:missing}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "roles",
            context(&[], &[111_111_111_111_111_111, 222_222_222_222_222_222]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("yes/yes/no"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn distinguishes_null_from_an_empty_but_defined_value() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"null","description":"Null"},"actions":[
                {"type":"set_variable","scope":"local","name":"missing","value":{"type":"null"}},
                {"type":"set_variable","scope":"local","name":"empty","value":{"type":"text","value":""}},
                {"type":"set_variable","scope":"local","name":"has_missing","value":{"type":"is_defined","value":{"type":"variable","scope":"local","name":"missing"}}},
                {"type":"set_variable","scope":"local","name":"has_empty","value":{"type":"is_defined","value":{"type":"variable","scope":"local","name":"empty"}}},
                {"type":"reply","content":"{var:has_missing}/{var:has_empty}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "null",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("no/yes"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn creates_empty_native_collections() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"collections","description":"Collections"},"actions":[
                {"type":"set_variable","scope":"local","name":"list","value":{"type":"empty_list"}},
                {"type":"set_variable","scope":"local","name":"object","value":{"type":"empty_object"}},
                {"type":"reply","content":"{var:list}/{var:object}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "collections",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("[]/{}"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn appends_to_a_native_list() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"list","description":"List"},"actions":[
                {"type":"set_variable","scope":"local","name":"items","value":{"type":"list_append_native","list":{"type":"empty_list"},"item":{"type":"text","value":"first"}}},
                {"type":"reply","content":"{var:items}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "list",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text(r#"["first"]"#),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn concatenates_native_lists() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"list","description":"List"},"actions":[
                {"type":"set_variable","scope":"local","name":"items","value":{"type":"list_concat","left":{"type":"json_parse","value":{"type":"text","value":"[\"first\",1]"}},"right":{"type":"json_parse","value":{"type":"text","value":"[true,\"last\"]"}}}},
                {"type":"reply","content":"{var:items}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "list",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text(r#"["first",1,true,"last"]"#),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn counts_matching_native_list_values() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"count","description":"Count"},"actions":[
                {"type":"set_variable","scope":"local","name":"count","value":{"type":"list_count_value","list":{"type":"json_parse","value":{"type":"text","value":"[\"red\",\"blue\",\"red\"]"}},"item":{"type":"text","value":"red"}}},
                {"type":"reply","content":"{var:count}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "count",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("2"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn picks_a_weighted_native_list_value() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"weighted","description":"Weighted"},"actions":[
                {"type":"set_variable","scope":"local","name":"pick","value":{"type":"random_choice_weighted","items":{"type":"json_parse","value":{"type":"text","value":"[\"rare\",\"common\"]"}},"weights":{"type":"json_parse","value":{"type":"text","value":"[0,5]"}}}},
                {"type":"reply","content":"{var:pick}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "weighted",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("common"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn removes_all_matching_native_list_values() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"list","description":"List"},"actions":[
                {"type":"set_variable","scope":"local","name":"items","value":{"type":"list_remove_value","list":{"type":"json_parse","value":{"type":"text","value":"[\"first\",\"second\",\"first\"]"}},"item":{"type":"text","value":"first"}}},
                {"type":"reply","content":"{var:items}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "list",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text(r#"["second"]"#),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn formats_discord_mentions_from_ids() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"mention","description":"Mention"},"actions":[
                {"type":"set_variable","scope":"local","name":"user","value":{"type":"mention","kind":"user","id":{"type":"text","value":"111111111111111111"}}},
                {"type":"set_variable","scope":"local","name":"channel","value":{"type":"mention","kind":"channel","id":{"type":"text","value":"222222222222222222"}}},
                {"type":"set_variable","scope":"local","name":"role","value":{"type":"mention","kind":"role","id":{"type":"text","value":"333333333333333333"}}},
                {"type":"reply","content":"{var:user}/{var:channel}/{var:role}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "mention",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text(
                    "<@111111111111111111>/<#222222222222222222>/<@&333333333333333333>",
                ),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn creates_a_discord_message_link() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"link","description":"Link"},"actions":[
                {"type":"set_variable","scope":"local","name":"link","value":{"type":"message_link","guild_id":{"type":"text","value":"111111111111111111"},"channel_id":{"type":"text","value":"222222222222222222"},"message_id":{"type":"text","value":"333333333333333333"}}},
                {"type":"reply","content":"{var:link}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "link",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text(
                    "https://discord.com/channels/111111111111111111/222222222222222222/333333333333333333",
                ),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn counts_with_saved_variables() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"message_contains","pattern":"gg"},"actions":[
                {"type":"change_variable","scope":"member","name":"xp","by":{"type":"random",
                  "min":{"type":"number","value":5},"max":{"type":"number","value":10}}},
                {"type":"change_variable","scope":"server","name":"messages","by":{"type":"number","value":1}},
                {"type":"if","condition":{"type":"compare","op":"greater_or_equal",
                   "left":{"type":"variable","scope":"member","name":"xp"},"right":{"type":"number","value":100}},
                 "then":[{"type":"set_variable","scope":"local","name":"level","value":{"type":"math","op":"divide",
                   "left":{"type":"variable","scope":"member","name":"xp"},"right":{"type":"number","value":100}}},
                   {"type":"reply","content":"{user} reached level {var:level} with {member:xp} XP"}]}
            ]}]}"#,
        );
        let mut saved = SavedVariables::default();
        saved.member.insert("xp".to_owned(), Value::Number(95));

        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::Message {
                        content: "GG everyone",
                    },
                    context: context(&[], &[]),
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("message matched");

        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("<@42> reached level 1 with 105 XP"),
                ephemeral: false
            }]
        );
        assert_eq!(
            execution.writes,
            vec![
                VariableWrite {
                    scope: Scope::Member,
                    name: "xp".to_owned(),
                    value: Some(Value::Number(105)),
                    expires_at: None,
                },
                VariableWrite {
                    scope: Scope::Server,
                    name: "messages".to_owned(),
                    value: Some(Value::Number(1)),
                    expires_at: None,
                },
            ]
        );
    }

    #[test]
    fn renders_every_persistent_variable_scope() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"message_contains","pattern":"scopes"},"actions":[
                {"type":"reply","content":"{bot:mode}|{guild:prefix}|{channel:topic}|{member:xp}|{user:color}|{message:stars}|{server:legacy}"}
            ]}]}"#,
        );
        let mut saved = SavedVariables::default();
        saved
            .bot
            .insert("mode".to_owned(), Value::Text("on".to_owned()));
        saved
            .guild
            .insert("prefix".to_owned(), Value::Text("!".to_owned()));
        saved
            .channel
            .insert("topic".to_owned(), Value::Text("help".to_owned()));
        saved.member.insert("xp".to_owned(), Value::Number(4));
        saved
            .user
            .insert("color".to_owned(), Value::Text("blue".to_owned()));
        saved.message.insert("stars".to_owned(), Value::Number(2));
        saved
            .server
            .insert("legacy".to_owned(), Value::Text("works".to_owned()));

        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::Message { content: "scopes" },
                    context: context(&[], &[]),
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("message matched");

        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("on|!|help|4|blue|2|works"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn runs_only_the_first_matching_switch_case_or_default() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"message_contains","pattern":"switch"},"actions":[
                {"type":"switch","value":{"type":"variable","scope":"local","name":"mode"},"cases":[
                    {"value":{"type":"number","value":1},"then":[{"type":"reply","content":"one"}]},
                    {"value":{"type":"number","value":2},"then":[{"type":"reply","content":"two"}]},
                    {"value":{"type":"number","value":2},"then":[{"type":"reply","content":"duplicate"}]}
                ],"default":[{"type":"reply","content":"other"}]}
            ]}]}"#,
        );

        let saved = SavedVariables::default();
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::Message { content: "switch" },
                    context: context(&[], &[]),
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("message matched");
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("other"),
                ephemeral: false
            }]
        );

        let with_match = program(
            r#"{"handlers":[{"trigger":{"type":"message_contains","pattern":"switch"},"actions":[
                {"type":"set_variable","scope":"local","name":"mode","value":{"type":"number","value":2}},
                {"type":"switch","value":{"type":"variable","scope":"local","name":"mode"},"cases":[
                    {"value":{"type":"number","value":1},"then":[{"type":"reply","content":"one"}]},
                    {"value":{"type":"number","value":2},"then":[{"type":"reply","content":"two"}]},
                    {"value":{"type":"number","value":2},"then":[{"type":"reply","content":"duplicate"}]}
                ],"default":[{"type":"reply","content":"other"}]}
            ]}]}"#,
        );
        let execution = with_match
            .handle(
                &Event {
                    kind: EventKind::Message { content: "switch" },
                    context: context(&[], &[]),
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("message matched");
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("two"),
                ephemeral: false
            }]
        );
    }

    #[test]
    fn compares_text_and_numbers() {
        let text = |value: &str| Value::Text(value.to_owned());
        assert_eq!(
            compare(CompareOp::Equal, &text("10"), &Value::Number(10)),
            Ok(true)
        );
        assert_eq!(
            compare(CompareOp::Equal, &text("Yes"), &text("yes")),
            Ok(false)
        );
        assert_eq!(
            compare(CompareOp::Contains, &text("Hello World"), &text("world")),
            Ok(true)
        );
        assert_eq!(
            compare(CompareOp::Less, &text(""), &Value::Number(1)),
            Ok(true)
        );
        assert_eq!(
            compare(CompareOp::Greater, &text("abc"), &Value::Number(1)),
            Err(RunError::NotANumber("abc".to_owned()))
        );
    }

    #[test]
    fn plans_a_temporary_message() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"send_temporary_message","channel_id":"123456789012345678","content":"Welcome {user}!","delete_after_seconds":15}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::SendTemporaryMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message: MessagePayload::text("Welcome <@42>!"),
                delete_after_seconds: 15,
            }]
        );
    }

    #[test]
    fn plans_removing_a_user_reaction() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"remove_user_reaction","channel_id":"123456789012345678","message_id":"222222222222222222","user_id":"420000000000000042","emoji":"👍"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::RemoveUserReaction {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message_id: 222_222_222_222_222_222,
                user_id: 420_000_000_000_000_042,
                emoji: EmojiRef::Unicode("👍".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_an_updated_role() {
        let compiled = program(
            r##"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"update_role","role_id":"123456789012345678","name":"VIP {user.name}","color":"#22c55e","hoist":true,"mentionable":true,"reason":"promotion"}
            ]}]}"##,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::UpdateRole {
                role_id: RoleTarget::Id(123_456_789_012_345_678),
                name: "VIP ada".to_owned(),
                color: Some(0x22c55e),
                hoist: true,
                mentionable: true,
                reason: Some("promotion".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_a_role_position_update() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"set_role_position","role_id":"123456789012345678","position":5,"reason":"priority"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::SetRolePosition {
                role_id: RoleTarget::Id(123_456_789_012_345_678),
                position: 5,
                reason: Some("priority".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_an_updated_guild() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"update_guild","name":"Community of {user.name}","icon":"data:image/png;base64,iVBORw0KGgo=","reason":"rebrand"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::UpdateGuild {
                name: Some("Community of ada".to_owned()),
                icon: Some("data:image/png;base64,iVBORw0KGgo=".to_owned()),
                reason: Some("rebrand".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_an_updated_guild_widget() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"update_guild_widget","enabled":true,"channel_id":"123456789012345678","reason":"community setup"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::UpdateGuildWidget {
                enabled: true,
                channel_id: Some(ChannelTarget::Id(123_456_789_012_345_678)),
                clear_channel: false,
                reason: Some("community setup".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_an_updated_guild_rules_channel() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"update_guild_rules_channel","channel_id":"123456789012345678","reason":"community setup"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::UpdateGuildRulesChannel {
                channel_id: Some(ChannelTarget::Id(123_456_789_012_345_678)),
                clear_channel: false,
                reason: Some("community setup".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_an_updated_guild_public_updates_channel() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"update_guild_public_updates_channel","channel_id":"123456789012345678","reason":"community setup"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::UpdateGuildPublicUpdatesChannel {
                channel_id: Some(ChannelTarget::Id(123_456_789_012_345_678)),
                clear_channel: false,
                reason: Some("community setup".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_an_updated_guild_system_channel() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"update_guild_system_channel","channel_id":"123456789012345678","reason":"welcomer setup"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::UpdateGuildSystemChannel {
                channel_id: Some(ChannelTarget::Id(123_456_789_012_345_678)),
                clear_channel: false,
                reason: Some("welcomer setup".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_deleting_a_guild_sticker() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"delete_guild_sticker","sticker_id":"123456789012345678","reason":"outdated"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::DeleteGuildSticker {
                sticker_id: StickerTarget::Id(123_456_789_012_345_678),
                reason: Some("outdated".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_deleting_a_guild_emoji() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"delete_guild_emoji","emoji_id":"123456789012345678","reason":"outdated"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::DeleteGuildEmoji {
                emoji_id: EmojiTarget::Id(123_456_789_012_345_678),
                reason: Some("outdated".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_creating_a_guild_emoji() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"create_guild_emoji","name":"party_{user.name}","image":"data:image/png;base64,iVBORw0KGgo=","reason":"celebration"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::CreateGuildEmoji {
                name: "party_ada".to_owned(),
                image: "data:image/png;base64,iVBORw0KGgo=".to_owned(),
                reason: Some("celebration".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_creating_a_guild_sticker() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"create_guild_sticker","name":"party_{user.name}","description":"Celebrate {user.name}","tags":"party,celebrate","file_base64":"AQID","reason":"celebration"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::CreateGuildSticker {
                name: "party_ada".to_owned(),
                description: "Celebrate ada".to_owned(),
                tags: "party,celebrate".to_owned(),
                file: vec![1, 2, 3],
                reason: Some("celebration".to_owned()),
            }]
        );
    }

    #[test]
    fn chains_created_expression_targets() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"create_guild_emoji","name":"party","image":"data:image/png;base64,iVBORw0KGgo="},
                {"type":"update_guild_emoji","emoji_id":"{created.emoji.id}","name":"renamed"},
                {"type":"create_guild_sticker","name":"party","description":"Celebrate","tags":"party","file_base64":"AQID"},
                {"type":"delete_guild_sticker","sticker_id":"{created.sticker.id}"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert!(matches!(
            execution.effects.as_slice(),
            [
                Effect::CreateGuildEmoji { .. },
                Effect::UpdateGuildEmoji {
                    emoji_id: EmojiTarget::LastCreated,
                    ..
                },
                Effect::CreateGuildSticker { .. },
                Effect::DeleteGuildSticker {
                    sticker_id: StickerTarget::LastCreated,
                    ..
                }
            ]
        ));
    }

    #[test]
    fn plans_updating_a_guild_sticker() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"update_guild_sticker","sticker_id":"123456789012345678","name":"party_{user.name}","description":"Celebrate {user.name}","tags":"party,celebrate","reason":"renamed"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::UpdateGuildSticker {
                sticker_id: StickerTarget::Id(123_456_789_012_345_678),
                name: "party_ada".to_owned(),
                description: "Celebrate ada".to_owned(),
                tags: "party,celebrate".to_owned(),
                reason: Some("renamed".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_updating_a_guild_emoji() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"update_guild_emoji","emoji_id":"123456789012345678","name":"party_{user.name}","reason":"renamed"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::UpdateGuildEmoji {
                emoji_id: EmojiTarget::Id(123_456_789_012_345_678),
                name: "party_ada".to_owned(),
                reason: Some("renamed".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_automod_rule_updates_and_deletion() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"update_automod_rule","rule_id":"123456789012345678","name":"Blocked {user.name}","enabled":false,"reason":"maintenance"},
                {"type":"delete_automod_rule","rule_id":"222222222222222222","reason":"obsolete"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![
                Effect::UpdateAutoModRule {
                    rule_id: 123_456_789_012_345_678,
                    name: "Blocked ada".to_owned(),
                    enabled: false,
                    reason: Some("maintenance".to_owned()),
                },
                Effect::DeleteAutoModRule {
                    rule_id: 222_222_222_222_222_222,
                    reason: Some("obsolete".to_owned()),
                },
            ]
        );
    }

    #[test]
    fn plans_an_updated_scheduled_event() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"update_scheduled_event","event_id":"123456789012345678","name":"Town Hall {user.name}","description":"Updated schedule","reason":"agenda changed"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberJoin,
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("member join matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::UpdateScheduledEvent {
                event_id: ScheduledEventTarget::Id(123_456_789_012_345_678),
                name: "Town Hall ada".to_owned(),
                description: Some("Updated schedule".to_owned()),
                reason: Some("agenda changed".to_owned()),
            }]
        );
    }

    #[test]
    fn plans_original_interaction_response_actions() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"status","description":"Status"},"actions":[
                {"type":"edit_original_interaction_response","content":"Ready for {user.name}","embeds":[{"title":"Status"}]},
                {"type":"delete_original_interaction_response"}
            ]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "status" },
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("slash command matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![
                Effect::EditOriginalInteractionResponse {
                    message: MessagePayload {
                        content: Some("Ready for ada".to_owned()),
                        embeds: vec![RenderedEmbed {
                            title: Some("Status".to_owned()),
                            description: None,
                            color: None,
                            url: None,
                            author: None,
                            footer: None,
                            image_url: None,
                            thumbnail_url: None,
                            fields: vec![],
                            timestamp: false,
                        }],
                        components: vec![],
                        poll: None,
                        attachments: vec![],
                    },
                },
                Effect::DeleteOriginalInteractionResponse,
            ]
        );
    }

    #[test]
    fn plans_an_explicit_interaction_defer() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"slow","description":"Slow"},"actions":[
                {"type":"defer_interaction","ephemeral":true},
                {"type":"reply","content":"Done"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "slow",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert!(matches!(
            execution.effects.as_slice(),
            [
                Effect::DeferInteraction { ephemeral: true },
                Effect::Reply { .. }
            ]
        ));
    }

    #[test]
    fn keeps_effects_planned_before_an_error() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"split","description":"Split"},"actions":[
                {"type":"reply","content":"Computing…"},
                {"type":"wait","seconds":2},
                {"type":"set_variable","scope":"local","name":"x","value":{"type":"math","op":"divide",
                  "left":{"type":"number","value":1},"right":{"type":"number","value":0}}},
                {"type":"reply","content":"never"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "split",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(
            execution.effects,
            vec![
                Effect::Reply {
                    message: MessagePayload::text("Computing…"),
                    ephemeral: false
                },
                Effect::Wait { seconds: 2 },
            ]
        );
        assert_eq!(execution.error, Some(RunError::DivisionByZero));
    }

    #[test]
    fn stops_a_run_when_an_assertion_fails() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"check","description":"Check"},"actions":[
                {"type":"reply","content":"Checking…"},
                {"type":"assert","condition":{"type":"boolean","value":false},"message":{"type":"text","value":"Missing moderator role"}},
                {"type":"reply","content":"unreachable"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "check",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("Checking…"),
                ephemeral: false,
            }]
        );
        assert_eq!(
            execution.error,
            Some(RunError::AssertionFailed(
                "Missing moderator role".to_owned()
            ))
        );
    }

    #[test]
    fn stops_a_run_when_a_flow_throws_an_error() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"abort","description":"Abort"},"actions":[
                {"type":"throw","message":{"type":"text","value":"Upstream API rejected the request"}},
                {"type":"reply","content":"unreachable"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "abort",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert!(execution.effects.is_empty());
        assert_eq!(
            execution.error,
            Some(RunError::Thrown(
                "Upstream API rejected the request".to_owned()
            ))
        );
    }

    #[test]
    fn catches_a_flow_error_and_exposes_its_message_locally() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"recover","description":"Recover"},"actions":[
                {"type":"try_catch","try":[
                    {"type":"throw","message":{"type":"text","value":"no quota"}}
                ],"catch":[
                    {"type":"reply","content":"Recovered: {var:problem}"}
                ],"error_var":"problem"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "recover",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("Recovered: thrown error: no quota"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn reports_primitive_value_types_and_compares_them() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"types","description":"Types"},"actions":[
                {"type":"set_variable","scope":"local","name":"kind","value":{"type":"value_type","value":{"type":"decimal","value":"1.50"}}},
                {"type":"set_variable","scope":"local","name":"same","value":{"type":"same_type","left":{"type":"number","value":1},"right":{"type":"number","value":2}}},
                {"type":"reply","content":"{var:kind}/{var:same}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "types",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("decimal/yes"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn parses_and_formats_utc_timestamps() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"dates","description":"Dates"},"actions":[
                {"type":"set_variable","scope":"local","name":"parsed","value":{"type":"date_parse_iso","value":{"type":"text","value":"2024-01-01T23:30:00Z"}}},
                {"type":"set_variable","scope":"local","name":"tomorrow","value":{"type":"date_add","timestamp":{"type":"variable","scope":"local","name":"parsed"},"amount":{"type":"number","value":1},"unit":"days"}},
                {"type":"set_variable","scope":"local","name":"date","value":{"type":"date_format","timestamp":{"type":"variable","scope":"local","name":"tomorrow"},"format":"date"}},
                {"type":"set_variable","scope":"local","name":"india_time","value":{"type":"date_format_offset","timestamp":{"type":"variable","scope":"local","name":"parsed"},"offset_minutes":{"type":"number","value":330},"format":"date_time"}},
                {"type":"set_variable","scope":"local","name":"weekday","value":{"type":"date_part","timestamp":{"type":"variable","scope":"local","name":"tomorrow"},"part":"weekday"}},
                {"type":"set_variable","scope":"local","name":"difference","value":{"type":"date_difference","from":{"type":"variable","scope":"local","name":"parsed"},"to":{"type":"variable","scope":"local","name":"tomorrow"},"unit":"hours"}},
                {"type":"set_variable","scope":"local","name":"discord","value":{"type":"discord_timestamp_at","timestamp":{"type":"variable","scope":"local","name":"tomorrow"},"style":"long_date_time"}},
                {"type":"reply","content":"{var:date}/{var:india_time}/{var:weekday}/{var:difference}/{var:discord}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "dates",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text(
                    "2024-01-02/2024-01-02 05:00:00 UTC+05:30/2/24/<t:1704238200:F>"
                ),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn creates_utc_timestamps_from_calendar_parts() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"parts","description":"Parts"},"actions":[
                {"type":"set_variable","scope":"local","name":"timestamp","value":{"type":"date_from_parts","year":{"type":"number","value":2024},"month":{"type":"number","value":2},"day":{"type":"number","value":29},"hour":{"type":"number","value":12},"minute":{"type":"number","value":34},"second":{"type":"number","value":56}}},
                {"type":"reply","content":"{var:timestamp}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "parts",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("1709210096"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn rejects_invalid_utc_date_parts() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"parts","description":"Parts"},"actions":[
                {"type":"set_variable","scope":"local","name":"timestamp","value":{"type":"date_from_parts","year":{"type":"number","value":2024},"month":{"type":"number","value":2},"day":{"type":"number","value":30},"hour":{"type":"number","value":0},"minute":{"type":"number","value":0},"second":{"type":"number","value":0}}}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "parts",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, Some(RunError::InvalidDateParts));
    }

    #[test]
    fn creates_timestamps_from_local_timezone_parts() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"parts","description":"Parts"},"actions":[
                {"type":"set_variable","scope":"local","name":"timestamp","value":{"type":"date_from_parts_timezone","year":{"type":"number","value":2024},"month":{"type":"number","value":1},"day":{"type":"number","value":1},"hour":{"type":"number","value":0},"minute":{"type":"number","value":0},"second":{"type":"number","value":0},"timezone":{"type":"text","value":"Europe/Paris"}}},
                {"type":"reply","content":"{var:timestamp}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "parts",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("1704063600"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn rejects_nonexistent_local_timezone_times() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"parts","description":"Parts"},"actions":[
                {"type":"set_variable","scope":"local","name":"timestamp","value":{"type":"date_from_parts_timezone","year":{"type":"number","value":2024},"month":{"type":"number","value":3},"day":{"type":"number","value":31},"hour":{"type":"number","value":2},"minute":{"type":"number","value":30},"second":{"type":"number","value":0},"timezone":{"type":"text","value":"Europe/Paris"}}}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "parts",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, Some(RunError::NonexistentLocalDateTime));
    }

    #[test]
    fn rejects_utc_offsets_outside_the_supported_range() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"offset","description":"Offset"},"actions":[
                {"type":"set_variable","scope":"local","name":"formatted","value":{"type":"date_format_offset","timestamp":{"type":"number","value":1704067200},"offset_minutes":{"type":"number","value":841},"format":"time"}}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "offset",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, Some(RunError::InvalidUtcOffset));
    }

    #[test]
    fn formats_iana_timezones_across_daylight_saving_transitions() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"timezone","description":"Timezone"},"actions":[
                {"type":"set_variable","scope":"local","name":"winter","value":{"type":"date_format_timezone","timestamp":{"type":"number","value":1704067200},"timezone":{"type":"text","value":"Europe/Paris"},"format":"date_time"}},
                {"type":"set_variable","scope":"local","name":"summer","value":{"type":"date_format_timezone","timestamp":{"type":"number","value":1719792000},"timezone":{"type":"text","value":"Europe/Paris"},"format":"date_time"}},
                {"type":"reply","content":"{var:winter}/{var:summer}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "timezone",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text(
                    "2024-01-01 01:00:00 UTC+01:00/2024-07-01 02:00:00 UTC+02:00"
                ),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn reads_iana_calendar_parts_in_local_time() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"parts","description":"Parts"},"actions":[
                {"type":"set_variable","scope":"local","name":"hour","value":{"type":"date_part_timezone","timestamp":{"type":"number","value":1711845000},"timezone":{"type":"text","value":"Europe/Paris"},"part":"hour"}},
                {"type":"set_variable","scope":"local","name":"weekday","value":{"type":"date_part_timezone","timestamp":{"type":"number","value":1711845000},"timezone":{"type":"text","value":"Europe/Paris"},"part":"weekday"}},
                {"type":"reply","content":"{var:hour}/{var:weekday}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "parts",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("1/7"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn rejects_unknown_iana_timezones() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"timezone","description":"Timezone"},"actions":[
                {"type":"set_variable","scope":"local","name":"formatted","value":{"type":"date_format_timezone","timestamp":{"type":"number","value":1704067200},"timezone":{"type":"text","value":"Mars/Olympus"},"format":"time"}}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "timezone",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(
            execution.error,
            Some(RunError::InvalidTimezone("Mars/Olympus".to_owned()))
        );
    }

    #[test]
    fn compares_and_sets_a_persistent_value_once() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"claim","description":"Claim"},"actions":[
                {"type":"compare_and_set_variable","scope":"member","name":"count","expected":{"type":"number","value":4},"value":{"type":"number","value":5},"result_var":"claimed"},
                {"type":"compare_and_set_variable","scope":"member","name":"count","expected":{"type":"number","value":4},"value":{"type":"number","value":6},"result_var":"stale"},
                {"type":"reply","content":"{var:claimed}/{var:stale}/{member:count}"}
            ]}]}"#,
        );
        let mut saved = SavedVariables::default();
        saved.member.insert("count".to_owned(), Value::Number(4));
        let execution = run_slash(&compiled, "claim", context(&[], &[]), &saved);
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("yes/no/5"),
                ephemeral: false,
            }]
        );
        assert_eq!(
            execution.writes,
            vec![VariableWrite {
                scope: Scope::Member,
                name: "count".to_owned(),
                value: Some(Value::Number(5)),
                expires_at: None,
            }]
        );
    }

    #[test]
    fn stores_a_persistent_value_with_a_ttl() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"verify","description":"Verify"},"actions":[
                {"type":"set_variable_ttl","scope":"member","name":"code","value":{"type":"text","value":"123456"},"ttl_seconds":{"type":"number","value":300}}
            ]}]}"#,
        );
        let event = Event {
            kind: EventKind::SlashCommand { name: "verify" },
            context: Context {
                now_unix: Some(1_700_000_000),
                ..Context::default()
            },
        };
        let execution = compiled
            .handle(&event, &SavedVariables::default(), &mut Highest)
            .pop()
            .expect("command matched");
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.writes,
            vec![VariableWrite {
                scope: Scope::Member,
                name: "code".to_owned(),
                value: Some(Value::Text("123456".to_owned())),
                expires_at: Some(1_700_000_300),
            }]
        );
    }

    #[test]
    fn lists_persistent_variable_keys_by_prefix() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"tickets","description":"Tickets"},"actions":[
                {"type":"set_variable","scope":"member","name":"ticket_open","value":{"type":"number","value":1}},
                {"type":"set_variable","scope":"member","name":"keys","value":{"type":"variable_keys","scope":"member","prefix":"ticket_"}}
            ]}]}"#,
        );
        let mut saved = SavedVariables::default();
        saved
            .member
            .insert("ticket_closed".to_owned(), Value::Number(2));
        saved
            .member
            .insert("profile".to_owned(), Value::Text("ignored".to_owned()));
        let execution = run_slash(&compiled, "tickets", context(&[], &[]), &saved);
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.writes,
            vec![
                VariableWrite {
                    scope: Scope::Member,
                    name: "keys".to_owned(),
                    value: Some(Value::List(vec![
                        Value::Text("ticket_closed".to_owned()),
                        Value::Text("ticket_open".to_owned()),
                    ])),
                    expires_at: None,
                },
                VariableWrite {
                    scope: Scope::Member,
                    name: "ticket_open".to_owned(),
                    value: Some(Value::Number(1)),
                    expires_at: None,
                },
            ]
        );
    }

    #[test]
    fn reads_a_persistent_variable_from_a_computed_name() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"ticket","description":"Ticket"},"actions":[
                {"type":"set_variable","scope":"member","name":"ticket_open","value":{"type":"number","value":8}},
                {"type":"set_variable","scope":"member","name":"current_ticket","value":{"type":"stored_variable","scope":"member","name":{"type":"text","value":"ticket_open"}}}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "ticket",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.writes,
            vec![
                VariableWrite {
                    scope: Scope::Member,
                    name: "current_ticket".to_owned(),
                    value: Some(Value::Number(8)),
                    expires_at: None,
                },
                VariableWrite {
                    scope: Scope::Member,
                    name: "ticket_open".to_owned(),
                    value: Some(Value::Number(8)),
                    expires_at: None,
                },
            ]
        );
    }

    #[test]
    fn stores_a_persistent_value_under_a_computed_name() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"ticket","description":"Ticket"},"actions":[
                {"type":"set_stored_variable","scope":"member","name":{"type":"text","value":"ticket_42"},"value":{"type":"number","value":8}}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "ticket",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.writes,
            vec![VariableWrite {
                scope: Scope::Member,
                name: "ticket_42".to_owned(),
                value: Some(Value::Number(8)),
                expires_at: None,
            }]
        );
    }

    #[test]
    fn reads_native_object_values_entries_and_merges() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"objects","description":"Objects"},"actions":[
                {"type":"set_variable","scope":"local","name":"source","value":{"type":"json_parse","value":{"type":"text","value":"{\"b\":2,\"a\":1}"}}},
                {"type":"set_variable","scope":"local","name":"keys","value":{"type":"object_keys","object":{"type":"variable","scope":"local","name":"source"}}},
                {"type":"set_variable","scope":"local","name":"values","value":{"type":"object_values","object":{"type":"variable","scope":"local","name":"source"}}},
                {"type":"set_variable","scope":"local","name":"entries","value":{"type":"object_entries","object":{"type":"variable","scope":"local","name":"source"}}},
                {"type":"set_variable","scope":"local","name":"merged","value":{"type":"object_merge","left":{"type":"variable","scope":"local","name":"source"},"right":{"type":"json_parse","value":{"type":"text","value":"{\"b\":9,\"c\":3}"}}}},
                {"type":"reply","content":"{var:keys}/{var:values}/{var:entries}/{var:merged}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "objects",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text(
                    "[\"a\",\"b\"]/[1,2]/[{\"key\":\"a\",\"value\":1},{\"key\":\"b\",\"value\":2}]/{\"a\":1,\"b\":9,\"c\":3}",
                ),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn reads_a_native_value_through_a_simple_json_path() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"json","description":"JSON"},"actions":[
                {"type":"set_variable","scope":"local","name":"source","value":{"type":"json_parse","value":{"type":"text","value":"{\"profile\":{\"roles\":[\"reader\",\"moderator\"]}}"}}},
                {"type":"set_variable","scope":"local","name":"role","value":{"type":"json_path","value":{"type":"variable","scope":"local","name":"source"},"path":{"type":"text","value":"$.profile.roles[1]"}}},
                {"type":"set_variable","scope":"local","name":"missing","value":{"type":"json_path","value":{"type":"variable","scope":"local","name":"source"},"path":{"type":"text","value":"profile.roles[4]"}}},
                {"type":"reply","content":"{var:role}/{var:missing}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "json",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("moderator/"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn distinguishes_a_null_object_field_from_a_missing_field() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"object","description":"Object"},"actions":[
                {"type":"set_variable","scope":"local","name":"source","value":{"type":"json_parse","value":{"type":"text","value":"{\"verified\":null}"}}},
                {"type":"set_variable","scope":"local","name":"present","value":{"type":"object_has_key","object":{"type":"variable","scope":"local","name":"source"},"key":{"type":"text","value":"verified"}}},
                {"type":"set_variable","scope":"local","name":"missing","value":{"type":"object_has_key","object":{"type":"variable","scope":"local","name":"source"},"key":{"type":"text","value":"role"}}},
                {"type":"reply","content":"{var:present}/{var:missing}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "object",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("yes/no"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn encodes_and_decodes_base64_text() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"base64","description":"Base64"},"actions":[
                {"type":"set_variable","scope":"local","name":"encoded","value":{"type":"text_op","op":"base64_encode","value":{"type":"text","value":"Hello 👋"}}},
                {"type":"set_variable","scope":"local","name":"decoded","value":{"type":"text_op","op":"base64_decode","value":{"type":"variable","scope":"local","name":"encoded"}}},
                {"type":"reply","content":"{var:encoded}/{var:decoded}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "base64",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("SGVsbG8g8J+Riw==/Hello 👋"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn escapes_discord_mentions_without_removing_them() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"safe","description":"Safe"},"actions":[
                {"type":"set_variable","scope":"local","name":"safe","value":{"type":"text_op","op":"escape_mentions","value":{"type":"text","value":"@everyone and <@123456789012345678>"}}},
                {"type":"reply","content":"{var:safe}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "safe",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text(
                    "@\u{200b}everyone and <@\u{200b}123456789012345678>"
                ),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn sanitizes_controls_and_clamps_text_to_discord_message_limit() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"clean","description":"Clean"},"actions":[
                {"type":"set_variable","scope":"local","name":"clean","value":{"type":"text_op","op":"sanitize_text","value":{"type":"text","value":"  hello\u0000\nworld\u0007  "}}},
                {"type":"set_variable","scope":"local","name":"short","value":{"type":"text_op","op":"truncate_discord_message","value":{"type":"text_repeat","text":{"type":"text","value":"x"},"count":{"type":"number","value":2001}}}},
                {"type":"set_variable","scope":"local","name":"length","value":{"type":"value_length","value":{"type":"variable","scope":"local","name":"short"}}},
                {"type":"reply","content":"{var:clean}/{var:length}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "clean",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("hello\nworld/2000"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn rejects_invalid_base64_text() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"base64","description":"Base64"},"actions":[
                {"type":"set_variable","scope":"local","name":"decoded","value":{"type":"text_op","op":"base64_decode","value":{"type":"text","value":"not base64!"}}}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "base64",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, Some(RunError::InvalidBase64));
    }

    #[test]
    fn hashes_text_with_sha256() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"hash","description":"Hash"},"actions":[
                {"type":"set_variable","scope":"local","name":"digest","value":{"type":"text_op","op":"sha256","value":{"type":"text","value":"hello"}}},
                {"type":"reply","content":"{var:digest}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "hash",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text(
                    "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
                ),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn generates_a_version_four_uuid() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"uuid","description":"UUID"},"actions":[
                {"type":"set_variable","scope":"local","name":"id","value":{"type":"generate_uuid"}},
                {"type":"reply","content":"{var:id}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "uuid",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("ffffffff-ffff-4fff-bfff-ffffffffffff"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn parses_explicit_boolean_text() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"boolean","description":"Boolean"},"actions":[
                {"type":"set_variable","scope":"local","name":"enabled","value":{"type":"parse_boolean","value":{"type":"text","value":" YES "}}},
                {"type":"set_variable","scope":"local","name":"disabled","value":{"type":"parse_boolean","value":{"type":"text","value":"maybe"}}},
                {"type":"reply","content":"{var:enabled}/{var:disabled}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "boolean",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("yes/no"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn counts_native_value_lengths() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"length","description":"Length"},"actions":[
                {"type":"set_variable","scope":"local","name":"text","value":{"type":"value_length","value":{"type":"text","value":"Ada👋"}}},
                {"type":"set_variable","scope":"local","name":"list","value":{"type":"value_length","value":{"type":"json_parse","value":{"type":"text","value":"[1,2]"}}}},
                {"type":"set_variable","scope":"local","name":"object","value":{"type":"value_length","value":{"type":"json_parse","value":{"type":"text","value":"{\"a\":1,\"b\":2,\"c\":3}"}}}},
                {"type":"set_variable","scope":"local","name":"number","value":{"type":"value_length","value":{"type":"number","value":12}}},
                {"type":"reply","content":"{var:text}/{var:list}/{var:object}/{var:number}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "length",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("4/2/3/0"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn formats_numbers_with_grouping_and_fixed_decimals() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"format","description":"Format"},"actions":[
                {"type":"set_variable","scope":"local","name":"price","value":{"type":"format_number","value":{"type":"decimal","value":"-12345.678"},"decimals":{"type":"number","value":2}}},
                {"type":"set_variable","scope":"local","name":"count","value":{"type":"format_number","value":{"type":"number","value":1200},"decimals":{"type":"number","value":0}}},
                {"type":"reply","content":"{var:price}/{var:count}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "format",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("-12,345.68/1,200"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn finds_utc_day_boundaries() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"day","description":"Day"},"actions":[
                {"type":"set_variable","scope":"local","name":"timestamp","value":{"type":"date_parse_iso","value":{"type":"text","value":"2024-01-01T23:30:00Z"}}},
                {"type":"set_variable","scope":"local","name":"start","value":{"type":"date_boundary","timestamp":{"type":"variable","scope":"local","name":"timestamp"},"end":false}},
                {"type":"set_variable","scope":"local","name":"end","value":{"type":"date_boundary","timestamp":{"type":"variable","scope":"local","name":"timestamp"},"end":true}},
                {"type":"reply","content":"{var:start}/{var:end}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "day",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("1704067200/1704153599"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn finds_local_day_boundaries_across_daylight_saving_time() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"day","description":"Day"},"actions":[
                {"type":"set_variable","scope":"local","name":"start","value":{"type":"date_boundary_timezone","timestamp":{"type":"number","value":1711845000},"timezone":{"type":"text","value":"Europe/Paris"},"end":false}},
                {"type":"set_variable","scope":"local","name":"end","value":{"type":"date_boundary_timezone","timestamp":{"type":"number","value":1711845000},"timezone":{"type":"text","value":"Europe/Paris"},"end":true}},
                {"type":"reply","content":"{var:start}/{var:end}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "day",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("1711839600/1711922399"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn matches_regular_expressions() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
                {"type":"set_variable","scope":"local","name":"matches","value":{"type":"regex_matches","text":{"type":"text","value":"hello 42"},"pattern":{"type":"text","value":"^hello \\d+$"}}},
                {"type":"set_variable","scope":"local","name":"misses","value":{"type":"regex_matches","text":{"type":"text","value":"hello xx"},"pattern":{"type":"text","value":"^hello \\d+$"}}},
                {"type":"reply","content":"{var:matches}/{var:misses}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "regex",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("yes/no"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn rejects_invalid_regular_expressions() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
                {"type":"set_variable","scope":"local","name":"matches","value":{"type":"regex_matches","text":{"type":"text","value":"hello"},"pattern":{"type":"text","value":"("}}}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "regex",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, Some(RunError::InvalidRegex));
    }

    #[test]
    fn finds_the_first_regular_expression_match() {
        let compiled = program(
            r##"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
                {"type":"set_variable","scope":"local","name":"first","value":{"type":"regex_find_first","text":{"type":"text","value":"Ticket #42, then #99"},"pattern":{"type":"text","value":"#\\d+"}}},
                {"type":"set_variable","scope":"local","name":"missing","value":{"type":"regex_find_first","text":{"type":"text","value":"no ticket"},"pattern":{"type":"text","value":"#\\d+"}}},
                {"type":"reply","content":"{var:first}/{var:missing}"}
            ]}]}"##,
        );
        let execution = run_slash(
            &compiled,
            "regex",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("#42/"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn finds_all_regular_expression_matches() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
                {"type":"set_variable","scope":"local","name":"matches","value":{"type":"regex_find_all","text":{"type":"text","value":"Ticket 42, then 99"},"pattern":{"type":"text","value":"\\d+"}}},
                {"type":"reply","content":"{var:matches}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "regex",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text(r#"["42","99"]"#),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn replaces_all_regular_expression_matches() {
        let compiled = program(
            r##"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
                {"type":"set_variable","scope":"local","name":"masked","value":{"type":"regex_replace","text":{"type":"text","value":"Ticket 42, then 99"},"pattern":{"type":"text","value":"\\d+"},"replacement":{"type":"text","value":"#"}}},
                {"type":"reply","content":"{var:masked}"}
            ]}]}"##,
        );
        let execution = run_slash(
            &compiled,
            "regex",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("Ticket #, then #"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn extracts_a_named_regular_expression_group() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
                {"type":"set_variable","scope":"local","name":"ticket","value":{"type":"regex_named_group","text":{"type":"text","value":"Ticket 42"},"pattern":{"type":"text","value":"Ticket (?P<id>\\d+)"},"group":{"type":"text","value":"id"}}},
                {"type":"reply","content":"{var:ticket}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "regex",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("42"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn validates_regular_expression_patterns() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
                {"type":"set_variable","scope":"local","name":"valid","value":{"type":"regex_is_valid","pattern":{"type":"text","value":"\\d+"}}},
                {"type":"set_variable","scope":"local","name":"invalid","value":{"type":"regex_is_valid","pattern":{"type":"text","value":"("}}},
                {"type":"reply","content":"{var:valid}/{var:invalid}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "regex",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("yes/no"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn validates_raw_discord_snowflake_ids() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"id","description":"ID"},"actions":[
                {"type":"set_variable","scope":"local","name":"valid","value":{"type":"is_discord_id","value":{"type":"text","value":"123456789012345678"}}},
                {"type":"set_variable","scope":"local","name":"mention","value":{"type":"is_discord_id","value":{"type":"text","value":"<@123456789012345678>"}}},
                {"type":"set_variable","scope":"local","name":"zero","value":{"type":"is_discord_id","value":{"type":"text","value":"000000000000000000"}}},
                {"type":"reply","content":"{var:valid}/{var:mention}/{var:zero}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "id",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("yes/no/no"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn validates_email_address_shapes() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"email","description":"Email"},"actions":[
                {"type":"set_variable","scope":"local","name":"valid","value":{"type":"is_email","value":{"type":"text","value":"ada+bot@example.co.uk"}}},
                {"type":"set_variable","scope":"local","name":"domain","value":{"type":"is_email","value":{"type":"text","value":"ada@example"}}},
                {"type":"set_variable","scope":"local","name":"label","value":{"type":"is_email","value":{"type":"text","value":"ada@-example.com"}}},
                {"type":"reply","content":"{var:valid}/{var:domain}/{var:label}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "email",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("yes/no/no"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn validates_http_url_shapes() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"url","description":"URL"},"actions":[
                {"type":"set_variable","scope":"local","name":"valid","value":{"type":"is_url","value":{"type":"text","value":"https://example.com/path?q=1"}}},
                {"type":"set_variable","scope":"local","name":"protocol","value":{"type":"is_url","value":{"type":"text","value":"ftp://example.com"}}},
                {"type":"set_variable","scope":"local","name":"credentials","value":{"type":"is_url","value":{"type":"text","value":"https://user@example.com"}}},
                {"type":"reply","content":"{var:valid}/{var:protocol}/{var:credentials}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "url",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("yes/no/no"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn rejects_an_invalid_computed_variable_name() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"ticket","description":"Ticket"},"actions":[
                {"type":"set_variable","scope":"member","name":"current_ticket","value":{"type":"stored_variable","scope":"member","name":{"type":"text","value":"Ticket Open"}}}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "ticket",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(
            execution.error,
            Some(RunError::InvalidVariableName("Ticket Open".to_owned()))
        );
    }

    #[test]
    fn runs_button_and_select_menu_triggers_with_rich_messages() {
        let compiled = program(
            r##"{"handlers":[
                {"trigger":{"type":"button_click","id":"claim"},
                 "actions":[
                    {"type":"update_message","content":"","embeds":[{"title":"Claimed by {user.name}","color":"#22C55E","fields":[{"name":"User","value":"{user}","inline":true}]}],
                     "components":[{"type":"buttons","buttons":[{"type":"action","id":"claim","label":"Claimed","style":"secondary","disabled":true}]}]},
                    {"type":"reply","content":"All yours, {user}!","ephemeral":true}
                 ]},
                {"trigger":{"type":"select_menu","id":"role_menu"},
                 "actions":[
                    {"type":"if","condition":{"type":"compare","op":"equal","left":{"type":"selected"},"right":{"type":"text","value":"vip"}},
                     "then":[{"type":"add_role","role_id":"111111111111111111"}]},
                    {"type":"reply","content":"Picked {selected}","ephemeral":true}
                 ]}
            ]}"##,
        );
        let saved = SavedVariables::default();

        let button_exec = compiled
            .handle(
                &Event {
                    kind: EventKind::ButtonClick { id: "claim" },
                    context: context(&[], &[]),
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("button matched");
        assert_eq!(button_exec.trigger, "button \"claim\"");
        assert_eq!(button_exec.error, None);
        assert_eq!(button_exec.effects.len(), 2);
        match &button_exec.effects[0] {
            Effect::UpdateMessage { message } => {
                assert_eq!(message.content, None);
                assert_eq!(message.embeds[0].title.as_deref(), Some("Claimed by ada"));
                assert_eq!(message.embeds[0].color, Some(0x0022_C55E));
                assert_eq!(message.embeds[0].fields[0].value, "<@42>");
            }
            other => panic!("unexpected first effect: {other:?}"),
        }

        let mut select_ctx = context(&[], &[]);
        select_ctx.selected = Some("vip");
        let select_exec = compiled
            .handle(
                &Event {
                    kind: EventKind::SelectMenu { id: "role_menu" },
                    context: select_ctx,
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("select menu matched");
        assert_eq!(select_exec.trigger, "select menu \"role_menu\"");
        assert_eq!(
            select_exec.effects,
            vec![
                Effect::AddRole {
                    role_id: 111_111_111_111_111_111
                },
                Effect::Reply {
                    message: MessagePayload::text("Picked vip"),
                    ephemeral: true
                }
            ]
        );
    }

    #[test]
    fn rejects_unknown_fields() {
        let result = serde_json::from_str::<Program>(
            r#"{"handlers":[{"trigger":{"type":"member_join","extra":1},"actions":[]}]}"#,
        );
        assert!(result.is_err());
    }

    #[test]
    fn runs_member_leave_and_schedule_handlers() {
        let compiled = program(
            r#"{"handlers":[
                {"trigger":{"type":"member_leave"},
                 "actions":[{"type":"send_message","channel_id":"123456789012345678","content":"Goodbye {user.name}"}]},
                {"trigger":{"type":"schedule","interval":15,"unit":"minutes"},
                 "actions":[{"type":"set_variable","scope":"local","name":"n","value":{"type":"number","value":3}},
                            {"type":"send_message","channel_id":"123456789012345678","content":"Tick {var:n}"}]}
            ]}"#,
        );
        let saved = SavedVariables::default();

        let leave = compiled
            .handle(
                &Event {
                    kind: EventKind::MemberLeave,
                    context: context(&[], &[]),
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("member leave matched");
        assert_eq!(leave.trigger, "member leave");
        assert_eq!(
            leave.effects,
            vec![Effect::SendMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message: MessagePayload::text("Goodbye ada"),
                reply_to_message_id: None,
            }]
        );

        let schedule_ctx = Context::default();
        let schedule = compiled
            .handle(
                &Event {
                    kind: EventKind::Schedule {
                        interval: 15,
                        unit: ScheduleUnit::Minutes,
                    },
                    context: schedule_ctx,
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("schedule matched");
        assert_eq!(schedule.trigger, "every 15 minutes");
        assert_eq!(
            schedule.effects,
            vec![Effect::SendMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message: MessagePayload::text("Tick 3"),
                reply_to_message_id: None,
            }]
        );
    }

    #[test]
    fn runs_one_shot_timestamp_handlers() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"at_time","timestamp":1800000000},"actions":[{"type":"send_message","channel_id":"123456789012345678","content":"Once"}]}]}"#,
        );
        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::AtTime {
                        timestamp: 1_800_000_000,
                    },
                    context: Context::default(),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("timestamp trigger matched");
        assert_eq!(execution.trigger, "at 1800000000");
        assert_eq!(
            execution.effects,
            vec![Effect::SendMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message: MessagePayload::text("Once"),
                reply_to_message_id: None,
            }]
        );
    }

    #[test]
    fn plans_durable_dynamic_tasks_and_wait_until() {
        let compiled = program(
            r#"{"handlers":[
                {"trigger":{"type":"slash_command","name":"remind","description":"Remind"},"actions":[
                    {"type":"schedule_task","timestamp":{"type":"number","value":1700000020},"event_name":"reminder_due","payload":{"type":"object_create","key":{"type":"text","value":"channel"},"value":{"type":"text","value":"123"}},"result_scope":"bot","result_name":"reminder_task"},
                    {"type":"cancel_task","task_id":{"type":"created_task_id"}},
                    {"type":"wait_until","timestamp":{"type":"number","value":1700000005}}
                ]},
                {"trigger":{"type":"custom_event","name":"reminder_due"},"actions":[
                    {"type":"debug_log","message":"due"}
                ]}
            ]}"#,
        );
        assert!(compiled.uses_dynamic_tasks());
        let execution = run_slash(
            &compiled,
            "remind",
            Context {
                now_unix: Some(1_700_000_000),
                ..Context::default()
            },
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![
                Effect::ScheduleTask {
                    timestamp: 1_700_000_020,
                    event_name: "reminder_due".to_owned(),
                    payload: Value::Object(BTreeMap::from([(
                        "channel".to_owned(),
                        Value::Text("123".to_owned()),
                    )])),
                    result_scope: Scope::Bot,
                    result_name: "reminder_task".to_owned(),
                },
                Effect::CancelTask {
                    task_id: TaskTarget::LastCreated,
                },
                Effect::WaitUntil {
                    timestamp: 1_700_000_005,
                },
            ]
        );
    }

    #[test]
    fn runs_reaction_add_and_remove_handlers() {
        let compiled = program(
            r#"{"handlers":[
                {"trigger":{"type":"reaction_add","emoji":"👍","message_id":"123456789012345679"},
                 "actions":[{"type":"add_role","role_id":"111111111111111111"},{"type":"reply","content":"Reacted {emoji} on {message.id}"}]},
                {"trigger":{"type":"reaction_remove"},
                 "actions":[{"type":"remove_role","role_id":"111111111111111111"}]}
            ]}"#,
        );
        let saved = SavedVariables::default();
        let mut reaction_ctx = context(&[], &[]);
        reaction_ctx.message_id = Some(123_456_789_012_345_679);
        reaction_ctx.emoji = Some("👍");

        let wrong_msg = compiled.handle(
            &Event {
                kind: EventKind::ReactionAdd {
                    emoji: EventEmoji::Unicode("👍"),
                    message_id: 999,
                },
                context: reaction_ctx.clone(),
            },
            &saved,
            &mut Highest,
        );
        assert!(wrong_msg.is_empty());

        let reaction_add = compiled
            .handle(
                &Event {
                    kind: EventKind::ReactionAdd {
                        emoji: EventEmoji::Unicode("👍"),
                        message_id: 123_456_789_012_345_679,
                    },
                    context: reaction_ctx.clone(),
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("reaction add matched");
        assert_eq!(
            reaction_add.effects,
            vec![
                Effect::AddRole {
                    role_id: 111_111_111_111_111_111,
                },
                Effect::Reply {
                    message: MessagePayload::text("Reacted 👍 on 123456789012345679"),
                    ephemeral: false,
                },
            ]
        );

        let reaction_remove = compiled
            .handle(
                &Event {
                    kind: EventKind::ReactionRemove {
                        emoji: EventEmoji::Custom { id: 555 },
                        message_id: 999,
                    },
                    context: reaction_ctx,
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("reaction remove matched wildcard");
        assert_eq!(
            reaction_remove.effects,
            vec![Effect::RemoveRole {
                role_id: 111_111_111_111_111_111,
            }]
        );
    }

    #[test]
    fn runs_modals_subcommands_context_commands_and_dynamic_ids() {
        let compiled = program(
            r#"{"handlers":[
                {"trigger":{"type":"slash_subcommand","command":"ticket","subcommand":"open","description":"Open a ticket"},
                 "actions":[{"type":"show_modal","id":"ticket_form","title":"New ticket for {user.name}",
                             "inputs":[{"id":"topic","label":"Topic","style":"short","required":true}]}]},
                {"trigger":{"type":"modal_submit","id":"ticket_form"},
                 "actions":[
                    {"type":"set_variable","scope":"local","name":"t","value":{"type":"modal_field","id":"topic"}},
                    {"type":"reply","content":"Ticket created: {var:t}","ephemeral":true}
                 ]},
                {"trigger":{"type":"select_menu","id":"role_picker"},
                 "actions":[{"type":"add_role","role_id":"{selected}"}]}
            ]}"#,
        );
        let saved = SavedVariables::default();

        let sub_exec = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashSubcommand {
                        command: "ticket",
                        group: None,
                        subcommand: "open",
                    },
                    context: context(&[], &[]),
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("subcommand matched");
        assert_eq!(
            sub_exec.effects,
            vec![Effect::ShowModal {
                id: "ticket_form".to_owned(),
                title: "New ticket for ada".to_owned(),
                inputs: vec![RenderedModalInput {
                    id: "topic".to_owned(),
                    label: "Topic".to_owned(),
                    style: TextInputStyle::Short,
                    placeholder: None,
                    required: true,
                    min_length: None,
                    max_length: None,
                    value: None,
                }],
            }]
        );

        let modal_fields = [("topic".to_owned(), "Billing help".to_owned())];
        let mut modal_ctx = context(&[], &[]);
        modal_ctx.modal_fields = &modal_fields;
        let modal_exec = compiled
            .handle(
                &Event {
                    kind: EventKind::ModalSubmit { id: "ticket_form" },
                    context: modal_ctx,
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("modal matched");
        assert_eq!(
            modal_exec.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("Ticket created: Billing help"),
                ephemeral: true,
            }]
        );

        let mut select_ctx = context(&[], &[]);
        select_ctx.selected = Some("123456789012345678");
        let role_exec = compiled
            .handle(
                &Event {
                    kind: EventKind::SelectMenu { id: "role_picker" },
                    context: select_ctx,
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("select menu matched");
        assert_eq!(
            role_exec.effects,
            vec![Effect::AddRole {
                role_id: 123_456_789_012_345_678
            }]
        );

        let _ = ModalInputSpec {
            id: "x".to_owned(),
            label: "x".to_owned(),
            style: TextInputStyle::Short,
            placeholder: None,
            required: true,
            min_length: None,
            max_length: None,
            value: None,
        };
    }

    #[test]
    fn runs_scheduled_event_handlers_with_event_placeholders() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"guild_scheduled_event","kind":"create"},"actions":[{"type":"send_message","channel_id":"123456789012345678","content":"{event.name}: {event.description} ({event.id})"}]}]}"#,
        );
        let mut ctx = context(&[], &[]);
        ctx.scheduled_event_id = Some(55);
        ctx.scheduled_event_name = Some("Town Hall");
        ctx.scheduled_event_description = Some("Quarterly update");

        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::GuildScheduledEvent {
                        kind: ScheduledEventKind::Create,
                    },
                    context: ctx,
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("scheduled event matched");

        assert_eq!(
            execution.effects,
            vec![Effect::SendMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message: MessagePayload::text("Town Hall: Quarterly update (55)"),
                reply_to_message_id: None,
            }]
        );
    }

    #[test]
    fn executes_reusable_subflows_with_shared_local_state() {
        let compiled = program(
            r#"{
                "subflows":[
                    {"name":"add_badge","actions":[
                        {"type":"add_role","role_id":"123456789012345678"},
                        {"type":"set_variable","scope":"local","name":"status","value":{"type":"text","value":"badged"}}
                    ]}
                ],
                "handlers":[
                    {"trigger":{"type":"slash_command","name":"verify","description":"Verify"},"actions":[
                        {"type":"call_subflow","name":"add_badge"},
                        {"type":"reply","content":"Status: {var:status}","ephemeral":true}
                    ]}
                ]
            }"#,
        );

        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "verify" },
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("slash command matched");

        assert_eq!(
            execution.effects,
            vec![
                Effect::AddRole {
                    role_id: 123_456_789_012_345_678
                },
                Effect::Reply {
                    message: MessagePayload::text("Status: badged"),
                    ephemeral: true
                }
            ]
        );
    }

    #[test]
    fn returns_from_a_subflow_without_stopping_its_caller() {
        let compiled = program(
            r#"{
                "subflows":[{"name":"guard","actions":[
                    {"type":"reply","content":"before return"},
                    {"type":"return"},
                    {"type":"reply","content":"unreachable"}
                ]}],
                "handlers":[{"trigger":{"type":"slash_command","name":"run","description":"Run"},"actions":[
                    {"type":"call_subflow","name":"guard"},
                    {"type":"reply","content":"after return"}
                ]}]
            }"#,
        );

        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "run" },
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("slash command matched");
        let replies: Vec<_> = execution
            .effects
            .into_iter()
            .filter_map(|effect| match effect {
                Effect::Reply { message, .. } => message.content,
                _ => None,
            })
            .collect();
        assert_eq!(replies, ["before return", "after return"]);
    }

    #[test]
    fn binds_typed_subflow_arguments_without_leaking_local_parameters() {
        let compiled = program(
            r#"{
                "subflows":[{"name":"announce","parameters":["name","count"],"actions":[
                    {"type":"reply","content":"{var:name} has {var:count}"}
                ]}],
                "handlers":[{"trigger":{"type":"slash_command","name":"run","description":"Run"},"actions":[
                    {"type":"set_variable","scope":"local","name":"name","value":{"type":"text","value":"caller"}},
                    {"type":"call_subflow","name":"announce","arguments":[
                        {"type":"text","value":"Ada"},{"type":"number","value":3}
                    ]},
                    {"type":"reply","content":"back to {var:name}"}
                ]}]
            }"#,
        );

        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "run" },
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("slash command matched");
        let replies: Vec<_> = execution
            .effects
            .into_iter()
            .filter_map(|effect| match effect {
                Effect::Reply { message, .. } => message.content,
                _ => None,
            })
            .collect();
        assert_eq!(replies, ["Ada has 3", "back to caller"]);
    }

    #[test]
    fn exposes_a_subflow_return_value_to_the_caller() {
        let compiled = program(
            r#"{
                "subflows":[{"name":"identity","parameters":["value"],"actions":[
                    {"type":"return","value":{"type":"variable","scope":"local","name":"value"}}
                ]}],
                "handlers":[{"trigger":{"type":"slash_command","name":"run","description":"Run"},"actions":[
                    {"type":"call_subflow","name":"identity","arguments":[{"type":"number","value":7}]},
                    {"type":"reply","content":"result={var:result}"}
                ]}]
            }"#,
        );

        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "run" },
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("slash command matched");
        let replies: Vec<_> = execution
            .effects
            .into_iter()
            .filter_map(|effect| match effect {
                Effect::Reply { message, .. } => message.content,
                _ => None,
            })
            .collect();
        assert_eq!(replies, ["result=7"]);
    }

    #[test]
    fn runs_unfiltered_message_handlers_in_program_order() {
        let compiled = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"message_contains","pattern":"ping"},"actions":[{"type":"send_message","channel_id":"123456789012345678","content":"matched"}]},
                    {"trigger":{"type":"message_create"},"actions":[{"type":"send_message","channel_id":"123456789012345678","content":"every {message.content}"}]}
                ]
            }"#,
        );
        let context = Context {
            message_content: Some("ping"),
            ..Context::default()
        };
        let executions = compiled.handle(
            &Event {
                kind: EventKind::Message { content: "ping" },
                context,
            },
            &SavedVariables::default(),
            &mut Highest,
        );
        let messages: Vec<_> = executions
            .into_iter()
            .flat_map(|execution| execution.effects)
            .filter_map(|effect| match effect {
                Effect::SendMessage { message, .. } => message.content,
                _ => None,
            })
            .collect();
        assert_eq!(messages, ["matched", "every ping"]);
    }

    #[test]
    fn runs_channel_events_and_created_channel_chaining() {
        let compiled = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"channel_create"},
                        "actions":[
                            {"type":"send_message","channel_id":"123456789012345678","content":"Created {channel} (#{channel.name})"}
                        ]
                    },
                    {
                        "trigger":{"type":"channel_delete"},
                        "actions":[
                            {"type":"send_message","channel_id":"123456789012345678","content":"Deleted #{channel.name} ({channel.id})"}
                        ]
                    },
                    {
                        "trigger":{"type":"channel_update"},
                        "actions":[
                            {"type":"send_message","channel_id":"123456789012345678","content":"Updated #{channel.name}"}
                        ]
                    },
                    {
                        "trigger":{"type":"slash_command","name":"ticket","description":"Open a ticket"},
                        "actions":[
                            {"type":"create_channel","name":"ticket-{user.name}","kind":"text","category_id":"222222222222222222","topic":"Owner {user}","slowmode_seconds":5},
                            {"type":"set_channel_permission","channel_id":"{created.channel.id}","target_kind":"member","target_id":"{user.id}","preset":"allow_view_send"},
                            {"type":"send_message","channel_id":"{created.channel.id}","content":"Welcome to {created.channel}"},
                            {"type":"update_thread","thread_id":"{created.channel.id}","name":"ticket-renamed","archived":true},
                            {"type":"delete_channel","channel_id":"{created.channel.id}","reason":"closed"}
                        ]
                    }
                ]
            }"#,
        );

        let mut channel_ctx = Context {
            channel_id: Some(777),
            channel_name: Some("general"),
            ..Context::default()
        };
        let created = compiled
            .handle(
                &Event {
                    kind: EventKind::ChannelCreate,
                    context: channel_ctx.clone(),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("channel create matched");
        assert_eq!(
            created.effects,
            vec![Effect::SendMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message: MessagePayload::text("Created <#777> (#general)"),
                reply_to_message_id: None,
            }]
        );

        channel_ctx.channel_name = Some("old-chat");
        let deleted = compiled
            .handle(
                &Event {
                    kind: EventKind::ChannelDelete,
                    context: channel_ctx,
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("channel delete matched");
        assert_eq!(
            deleted.effects,
            vec![Effect::SendMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message: MessagePayload::text("Deleted #old-chat (777)"),
                reply_to_message_id: None,
            }]
        );

        let updated = compiled
            .handle(
                &Event {
                    kind: EventKind::ChannelUpdate,
                    context: Context {
                        channel_id: Some(777),
                        channel_name: Some("new-chat"),
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("channel update matched");
        assert_eq!(
            updated.effects,
            vec![Effect::SendMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message: MessagePayload::text("Updated #new-chat"),
                reply_to_message_id: None,
            }]
        );

        let mut slash_ctx = context(&[], &[]);
        slash_ctx.user_id = Some(420_000_000_000_000_042);
        let slash = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "ticket" },
                    context: slash_ctx,
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("slash command matched");
        assert_eq!(
            slash.effects,
            vec![
                Effect::CreateChannel {
                    name: "ticket-ada".to_owned(),
                    kind: crate::GuildChannelKind::Text,
                    category_id: Some(ChannelTarget::Id(222_222_222_222_222_222)),
                    topic: Some("Owner <@420000000000000042>".to_owned()),
                    slowmode_seconds: Some(5),
                },
                Effect::SetChannelPermission {
                    channel_id: ChannelTarget::LastCreated,
                    target_kind: crate::PermissionTargetKind::Member,
                    target_id: 420_000_000_000_000_042,
                    preset: crate::ChannelPermissionPreset::AllowViewSend,
                },
                Effect::SendMessage {
                    channel_id: ChannelTarget::LastCreated,
                    message: MessagePayload::text("Welcome to {created.channel}"),
                    reply_to_message_id: None,
                },
                Effect::UpdateThread {
                    thread_id: ChannelTarget::LastCreated,
                    name: Some("ticket-renamed".to_owned()),
                    archived: Some(true),
                    locked: None,
                },
                Effect::DeleteChannel {
                    channel_id: ChannelTarget::LastCreated,
                    reason: Some("closed".to_owned()),
                },
            ]
        );
    }

    #[test]
    fn runs_role_events_moderation_and_automod() {
        let compiled = program(
            r##"{
                "handlers":[
                    {
                        "trigger":{"type":"role_create"},
                        "actions":[
                            {"type":"send_message","channel_id":"123456789012345678","content":"New role {role} (#{role.name}, {role.id})"}
                        ]
                    },
                    {
                        "trigger":{"type":"role_delete"},
                        "actions":[
                            {"type":"send_message","channel_id":"123456789012345678","content":"Deleted role {role.id}"}
                        ]
                    },
                    {
                        "trigger":{"type":"role_update"},
                        "actions":[
                            {"type":"send_message","channel_id":"123456789012345678","content":"Updated role {role.name}"}
                        ]
                    },
                    {
                        "trigger":{"type":"slash_command","name":"mod","description":"Moderation suite"},
                        "actions":[
                            {"type":"create_role","name":"Muted-{user.name}","color":"#ef4444","hoist":true,"mentionable":false,"reason":"auto"},
                            {"type":"set_member_role","action":"add","member_id":"{user.id}","role_id":"{created.role.id}"},
                            {"type":"send_message","channel_id":"123456789012345678","content":"Assigned {created.role} ({created.role.id})"},
                            {"type":"set_nickname","member_id":"{user.id}","nickname":"[Muted] {user.name}"},
                            {"type":"moderate_voice","member_id":"{user.id}","action":"mute"},
                            {"type":"remove_timeout","member_id":"{user.id}"},
                            {"type":"unban","user_id":"123456789012345678","reason":"appeal"},
                            {"type":"create_automod_rule","name":"Anti-scam","keywords":"free nitro, gift","custom_message":"Scam blocked","alert_channel_id":"222222222222222222"},
                            {"type":"delete_role","role_id":"{created.role.id}"}
                        ]
                    }
                ]
            }"##,
        );

        let role_ctx = Context {
            role_id: Some(999_000_000_000_000_001),
            role_name: Some("Moderators"),
            ..Context::default()
        };
        let created = compiled
            .handle(
                &Event {
                    kind: EventKind::RoleCreate,
                    context: role_ctx,
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("role create matched");
        assert_eq!(
            created.effects,
            vec![Effect::SendMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message: MessagePayload::text(
                    "New role <@&999000000000000001> (#Moderators, 999000000000000001)"
                ),
                reply_to_message_id: None,
            }]
        );

        let deleted = compiled
            .handle(
                &Event {
                    kind: EventKind::RoleDelete,
                    context: Context {
                        role_id: Some(999_000_000_000_000_001),
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("role delete matched");
        assert_eq!(
            deleted.effects,
            vec![Effect::SendMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message: MessagePayload::text("Deleted role 999000000000000001"),
                reply_to_message_id: None,
            }]
        );

        let updated = compiled
            .handle(
                &Event {
                    kind: EventKind::RoleUpdate,
                    context: Context {
                        role_id: Some(999_000_000_000_000_001),
                        role_name: Some("Admins"),
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("role update matched");
        assert_eq!(
            updated.effects,
            vec![Effect::SendMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message: MessagePayload::text("Updated role Admins"),
                reply_to_message_id: None,
            }]
        );

        let mut slash_ctx = context(&[], &[]);
        slash_ctx.user_id = Some(420_000_000_000_000_042);
        let slash = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "mod" },
                    context: slash_ctx,
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("slash matched");
        assert_eq!(
            slash.effects,
            vec![
                Effect::CreateRole {
                    name: "Muted-ada".to_owned(),
                    color: Some(0xef4444),
                    hoist: true,
                    mentionable: false,
                    reason: Some("auto".to_owned()),
                },
                Effect::SetMemberRole {
                    action: crate::RoleChangeAction::Add,
                    member_id: 420_000_000_000_000_042,
                    role_id: RoleTarget::LastCreated,
                    reason: None,
                },
                Effect::SendMessage {
                    channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                    message: MessagePayload::text("Assigned {created.role} ({created.role.id})"),
                    reply_to_message_id: None,
                },
                Effect::SetNickname {
                    member_id: 420_000_000_000_000_042,
                    nickname: Some("[Muted] ada".to_owned()),
                    reason: None,
                },
                Effect::ModerateVoice {
                    member_id: 420_000_000_000_000_042,
                    action: crate::VoiceModAction::Mute,
                    channel_id: None,
                    reason: None,
                },
                Effect::RemoveTimeout {
                    member_id: 420_000_000_000_000_042,
                    reason: None,
                },
                Effect::Unban {
                    user_id: 123_456_789_012_345_678,
                    reason: Some("appeal".to_owned()),
                },
                Effect::CreateAutoModRule {
                    name: "Anti-scam".to_owned(),
                    keywords: vec!["free nitro".to_owned(), "gift".to_owned()],
                    custom_message: Some("Scam blocked".to_owned()),
                    alert_channel_id: Some(ChannelTarget::Id(222_222_222_222_222_222)),
                    reason: None,
                },
                Effect::DeleteRole {
                    role_id: RoleTarget::LastCreated,
                    reason: None,
                },
            ]
        );
    }

    #[test]
    fn runs_invites_scheduled_events_polls_and_message_edits() {
        let compiled = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"invite_delete"},
                        "actions":[
                            {"type":"create_invite","channel_id":"123456789012345678","max_age_seconds":3600,"max_uses":3,"temporary":true,"reason":"regen"},
                            {"type":"send_message","channel_id":"123456789012345678","content":"New invite {created.invite.url} (old {invite.code})"},
                            {"type":"delete_invite","code":"{created.invite.code}"}
                        ]
                    },
                    {
                        "trigger":{"type":"poll_vote_remove"},
                        "actions":[
                            {"type":"clear_reactions","channel_id":"{channel.id}","message_id":"{message.id}","emoji":"🔥"},
                            {"type":"edit_message","channel_id":"{channel.id}","message_id":"{message.id}","content":"Edited vote #{poll.answer_id}"},
                            {"type":"end_poll","channel_id":"{channel.id}","message_id":"{message.id}"},
                            {"type":"delete_message_by_id","channel_id":"{channel.id}","message_id":"{message.id}","reason":"cleanup"},
                            {"type":"create_scheduled_event","name":"Town Hall","description":"Live Q&A","starts_in_minutes":30,"duration_minutes":60,"location":"Stage"},
                            {"type":"delete_scheduled_event","event_id":"{created.event.id}"}
                        ]
                    }
                ]
            }"#,
        );

        let invite_del = compiled
            .handle(
                &Event {
                    kind: EventKind::InviteDelete,
                    context: Context {
                        guild_id: Some(10),
                        channel_id: Some(123_456_789_012_345_678),
                        invite_code: Some("old123"),
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("invite_delete matched");
        assert_eq!(
            invite_del.effects,
            vec![
                Effect::CreateInvite {
                    channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                    max_age_seconds: 3600,
                    max_uses: 3,
                    temporary: true,
                    reason: Some("regen".to_owned()),
                },
                Effect::SendMessage {
                    channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                    message: MessagePayload::text("New invite {created.invite.url} (old old123)"),
                    reply_to_message_id: None,
                },
                Effect::DeleteInvite {
                    code: InviteTarget::LastCreated,
                    reason: None,
                },
            ]
        );

        let poll_rm = compiled
            .handle(
                &Event {
                    kind: EventKind::PollVoteRemove,
                    context: Context {
                        user_id: Some(42),
                        guild_id: Some(10),
                        channel_id: Some(123_456_789_012_345_678),
                        message_id: Some(222_222_222_222_222_222),
                        poll_answer_id: Some(2),
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("poll_vote_remove matched");
        assert_eq!(
            poll_rm.effects,
            vec![
                Effect::ClearReactions {
                    channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                    message_id: 222_222_222_222_222_222,
                    emoji: Some(EmojiRef::Unicode("🔥".to_owned())),
                },
                Effect::EditMessage {
                    channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                    message_id: 222_222_222_222_222_222,
                    message: MessagePayload::text("Edited vote #2"),
                },
                Effect::EndPoll {
                    channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                    message_id: 222_222_222_222_222_222,
                },
                Effect::DeleteMessageById {
                    channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                    message_id: 222_222_222_222_222_222,
                    reason: Some("cleanup".to_owned()),
                },
                Effect::CreateScheduledEvent {
                    name: "Town Hall".to_owned(),
                    description: Some("Live Q&A".to_owned()),
                    starts_in_minutes: 30,
                    starts_at: None,
                    duration_minutes: 60,
                    location: "Stage".to_owned(),
                    reason: None,
                },
                Effect::DeleteScheduledEvent {
                    event_id: ScheduledEventTarget::LastCreated,
                    reason: None,
                },
            ]
        );
    }

    #[test]
    fn plans_scheduled_events_at_an_exact_future_timestamp() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"event","description":"Event"},"actions":[
                {"type":"create_scheduled_event","name":"Town Hall","starts_in_minutes":60,"starts_at":"1710000180","duration_minutes":30,"location":"Stage"}
            ]}]}"#,
        );
        let mut ctx = context(&[], &[]);
        ctx.now_unix = Some(1_710_000_000);
        let execution = run_slash(&compiled, "event", ctx, &SavedVariables::default());
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::CreateScheduledEvent {
                name: "Town Hall".to_owned(),
                description: None,
                starts_in_minutes: 60,
                starts_at: Some(1_710_000_180),
                duration_minutes: 30,
                location: "Stage".to_owned(),
                reason: None,
            }]
        );
    }

    #[test]
    fn runs_audit_stage_webhook_and_expression_handlers() {
        let program = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"audit_log_entry_create"},
                        "actions":[
                            {"type":"create_webhook","channel_id":"111111111111111111","name":"AuditBot"},
                            {"type":"update_webhook","webhook_id":"{created.webhook.id}","name":"Audit Relay","channel_id":"222222222222222222","reason":"rename"},
                            {"type":"execute_webhook","webhook_id":"{created.webhook.id}","username":"ModLog","avatar_url":"https://example.com/icon.png","content":"{audit.action} ({audit.target_id}) - {audit.reason} by {user.id}"},
                            {"type":"delete_webhook","webhook_id":"{created.webhook.id}","reason":"done"}
                        ]
                    },
                    {
                        "trigger":{"type":"stage_instance_event","kind":"update"},
                        "actions":[
                            {"type":"create_stage_instance","channel_id":"{channel.id}","topic":"Live: {stage.topic}"},
                            {"type":"update_stage_instance","channel_id":"{channel.id}","topic":"Q&A"},
                            {"type":"delete_stage_instance","channel_id":"{channel.id}","reason":"ended"}
                        ]
                    },
                    {
                        "trigger":{"type":"guild_expressions_update","kind":"stickers"},
                        "actions":[
                            {"type":"trigger_typing","channel_id":"111111111111111111"},
                            {"type":"update_channel","channel_id":"111111111111111111","name":"stickers-{expression.count}","topic":"Total stickers: {expression.count}","slowmode_seconds":15}
                        ]
                    }
                ]
            }"#,
        );

        let audit_exec = program
            .handle(
                &Event {
                    kind: EventKind::AuditLogEntryCreate,
                    context: Context {
                        user_id: Some(77),
                        audit_action: Some("member_ban_add"),
                        audit_target_id: Some("999"),
                        audit_reason: Some("spam"),
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("audit matched");
        assert_eq!(
            audit_exec.effects,
            vec![
                Effect::CreateWebhook {
                    channel_id: ChannelTarget::Id(111_111_111_111_111_111),
                    name: "AuditBot".to_owned(),
                    reason: None,
                },
                Effect::UpdateWebhook {
                    webhook_id: WebhookTarget::LastCreated,
                    name: "Audit Relay".to_owned(),
                    channel_id: Some(ChannelTarget::Id(222_222_222_222_222_222)),
                    reason: Some("rename".to_owned()),
                },
                Effect::ExecuteWebhook {
                    webhook_id: WebhookTarget::LastCreated,
                    thread_id: None,
                    username: Some("ModLog".to_owned()),
                    avatar_url: Some("https://example.com/icon.png".to_owned()),
                    message: MessagePayload::text("member_ban_add (999) - spam by 77"),
                },
                Effect::DeleteWebhook {
                    webhook_id: WebhookTarget::LastCreated,
                    reason: Some("done".to_owned()),
                },
            ]
        );

        let stage_exec = program
            .handle(
                &Event {
                    kind: EventKind::StageInstanceEvent {
                        kind: StageEventKind::Update,
                    },
                    context: Context {
                        channel_id: Some(222_222_222_222_222_222),
                        stage_topic: Some("AMA"),
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("stage matched");
        assert_eq!(
            stage_exec.effects,
            vec![
                Effect::CreateStageInstance {
                    channel_id: ChannelTarget::Id(222_222_222_222_222_222),
                    topic: "Live: AMA".to_owned(),
                    reason: None,
                },
                Effect::UpdateStageInstance {
                    channel_id: ChannelTarget::Id(222_222_222_222_222_222),
                    topic: "Q&A".to_owned(),
                    reason: None,
                },
                Effect::DeleteStageInstance {
                    channel_id: ChannelTarget::Id(222_222_222_222_222_222),
                    reason: Some("ended".to_owned()),
                },
            ]
        );

        let expr_exec = program
            .handle(
                &Event {
                    kind: EventKind::GuildExpressionsUpdate {
                        kind: ExpressionEventKind::Stickers,
                    },
                    context: Context {
                        expression_count: Some(12),
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("expressions matched");
        assert_eq!(
            expr_exec.effects,
            vec![
                Effect::TriggerTyping {
                    channel_id: ChannelTarget::Id(111_111_111_111_111_111),
                },
                Effect::UpdateChannel {
                    channel_id: ChannelTarget::Id(111_111_111_111_111_111),
                    name: Some("stickers-12".to_owned()),
                    topic: Some("Total stickers: 12".to_owned()),
                    slowmode_seconds: Some(15),
                    reason: None,
                },
            ]
        );
    }

    #[test]
    fn evaluates_advanced_text_choice_prefix_suffix_and_timestamp_expressions() {
        let compiled = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"message_contains","pattern":"!check","case_sensitive":false},
                        "actions":[
                            {"type":"set_variable","scope":"local","name":"trimmed","value":{"type":"text_op","op":"trim","value":{"type":"text","value":"  Ada Lovelace  "}}},
                            {"type":"set_variable","scope":"local","name":"upper","value":{"type":"text_op","op":"uppercase","value":{"type":"variable","scope":"local","name":"trimmed"}}},
                            {"type":"set_variable","scope":"local","name":"lower","value":{"type":"text_op","op":"lowercase","value":{"type":"variable","scope":"local","name":"upper"}}},
                            {"type":"set_variable","scope":"local","name":"len","value":{"type":"text_op","op":"length","value":{"type":"variable","scope":"local","name":"trimmed"}}},
                            {"type":"set_variable","scope":"local","name":"replaced","value":{"type":"text_replace","text":{"type":"variable","scope":"local","name":"trimmed"},"from":{"type":"text","value":"Ada"},"to":{"type":"text","value":"Grace"}}},
                            {"type":"set_variable","scope":"local","name":"choice","value":{"type":"random_choice","items":"one, two, {user.name}"}},
                            {"type":"set_variable","scope":"local","name":"ts","value":{"type":"discord_timestamp","offset_seconds":{"type":"number","value":120},"style":"relative"}},
                            {"type":"if","condition":{"type":"and","left":{"type":"compare","op":"starts_with","left":{"type":"variable","scope":"local","name":"replaced"},"right":{"type":"text","value":"grace"}},"right":{"type":"compare","op":"ends_with","left":{"type":"variable","scope":"local","name":"lower"},"right":{"type":"text","value":"lovelace"}}},"then":[
                                {"type":"reply","content":"{var:len}|{var:upper}|{var:lower}|{var:replaced}|{var:choice}|{var:ts}"}
                            ],"else":[]}
                        ]
                    }
                ]
            }"#,
        );

        let exec = compiled
            .handle(
                &Event {
                    kind: EventKind::Message { content: "!check" },
                    context: Context {
                        user_name: Some("Babbage"),
                        now_unix: Some(1_700_000_000),
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("matched");
        assert_eq!(
            exec.effects,
            vec![Effect::Reply {
                message: MessagePayload::text(
                    "12|ADA LOVELACE|ada lovelace|Grace Lovelace|Babbage|<t:1700000120:R>"
                ),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn runs_repeat_foreach_break_continue_ternary_coalesce_concat_and_var_exists() {
        let compiled = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"message_contains","pattern":"!loop","case_sensitive":false},
                        "actions":[
                            {"type":"set_variable","scope":"local","name":"acc","value":{"type":"text","value":""}},
                            {"type":"repeat","count":{"type":"number","value":5},"index_var":"i","do":[
                                {"type":"if","condition":{"type":"compare","op":"equal","left":{"type":"variable","scope":"local","name":"i"},"right":{"type":"number","value":2}},"then":[{"type":"continue"}],"else":[]},
                                {"type":"if","condition":{"type":"compare","op":"equal","left":{"type":"variable","scope":"local","name":"i"},"right":{"type":"number","value":4}},"then":[{"type":"break"}],"else":[]},
                                {"type":"set_variable","scope":"local","name":"acc","value":{"type":"text_concat","left":{"type":"variable","scope":"local","name":"acc"},"right":{"type":"variable","scope":"local","name":"i"}}}
                            ]},
                            {"type":"for_each","list":{"type":"text","value":"alpha |  | beta"},"separator":"|","item_var":"tag","do":[
                                {"type":"set_variable","scope":"local","name":"acc","value":{"type":"text_concat","left":{"type":"variable","scope":"local","name":"acc"},"right":{"type":"text_concat","left":{"type":"text","value":":"},"right":{"type":"variable","scope":"local","name":"tag"}}}}
                            ]},
                            {"type":"set_variable","scope":"local","name":"status","value":{"type":"ternary","condition":{"type":"and","left":{"type":"var_exists","scope":"local","name":"acc"},"right":{"type":"is_empty","value":{"type":"variable","scope":"local","name":"unset"}}},"when_true":{"type":"coalesce","value":{"type":"text","value":" "},"fallback":{"type":"text","value":"READY"}},"when_false":{"type":"text","value":"FAIL"}}},
                            {"type":"reply","content":"{var:acc}/{var:status}"}
                        ]
                    }
                ]
            }"#,
        );

        let exec = compiled
            .handle(
                &Event {
                    kind: EventKind::Message { content: "!loop" },
                    context: Context::default(),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("matched");
        assert_eq!(
            exec.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("13:alpha:beta/READY"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn runs_native_iteration_and_plans_bounded_flow_wrappers() {
        let compiled = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"message_contains","pattern":"!flow","case_sensitive":false},
                        "actions":[
                            {"type":"set_variable","scope":"local","name":"acc","value":{"type":"text","value":""}},
                            {"type":"for_each_value","list":{"type":"json_parse","value":{"type":"text","value":"[7,\"x\"]"}},"item_var":"entry","index_var":"index","do":[
                                {"type":"set_variable","scope":"local","name":"acc","value":{"type":"text_concat","left":{"type":"variable","scope":"local","name":"acc"},"right":{"type":"text_concat","left":{"type":"variable","scope":"local","name":"index"},"right":{"type":"variable","scope":"local","name":"entry"}}}}
                            ]},
                            {"type":"reply","content":"{var:acc}"},
                            {"type":"parallel","actions":[
                                {"type":"http_request","method":"get","url":"https://api.example.com/a"},
                                {"type":"debug_log","message":"fanout"}
                            ]},
                            {"type":"retry","attempts":3,"backoff_seconds":2,"actions":[
                                {"type":"http_request","method":"get","url":"https://api.example.com/retry"}
                            ]},
                            {"type":"action_timeout","seconds":10,"actions":[
                                {"type":"trigger_typing","channel_id":"123456789012345678"}
                            ]},
                            {"type":"debounce","scope":"member","key":"typing","seconds":{"type":"number","value":5},"event_name":"after_typing","payload":{"type":"empty_object"}}
                        ]
                    },
                    {"trigger":{"type":"custom_event","name":"after_typing"},"actions":[{"type":"debug_log","message":"settled"}]}
                ]
            }"#,
        );

        let execution = compiled
            .handle(
                &Event {
                    kind: EventKind::Message { content: "!flow" },
                    context: context(&[], &[]),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("matched");
        assert_eq!(execution.error, None);
        assert!(matches!(
            execution.effects.first(),
            Some(Effect::Reply {
                message,
                ephemeral: false,
            }) if message.content.as_deref() == Some("071x")
        ));
        assert!(matches!(
            execution.effects.get(1),
            Some(Effect::Parallel { effects }) if effects.len() == 2
        ));
        assert!(matches!(
            execution.effects.get(2),
            Some(Effect::Retry {
                attempts: 3,
                backoff_seconds: 2,
                effect,
            }) if matches!(effect.as_ref(), Effect::HttpRequest { .. })
        ));
        assert!(matches!(
            execution.effects.get(3),
            Some(Effect::ActionTimeout { seconds: 10, effect })
                if matches!(effect.as_ref(), Effect::TriggerTyping { .. })
        ));
        assert!(matches!(
            execution.effects.get(4),
            Some(Effect::Debounce {
                scope: Scope::Member,
                scope_id,
                key,
                seconds: 5,
                event_name,
                ..
            }) if scope_id == "7:42" && key == "typing" && event_name == "after_typing"
        ));
    }

    #[test]
    fn runs_cooldown_list_ops_and_webhook_thread_id() {
        let compiled = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"slash_command","name":"daily","description":"Daily","options":[]},
                        "actions":[
                            {
                                "type":"cooldown",
                                "scope":"member",
                                "key":"daily",
                                "seconds":{"type":"number","value":120},
                                "on_cooldown":[
                                    {"type":"reply","content":"Cooldown {cooldown.remaining}s ({cooldown.until})","ephemeral":true},
                                    {"type":"stop"}
                                ]
                            },
                            {"type":"set_variable","scope":"member","name":"bag","value":{"type":"list_append","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"gem"},"unique":true}},
                            {"type":"set_variable","scope":"member","name":"bag","value":{"type":"list_append","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"coin"},"unique":true}},
                            {"type":"set_variable","scope":"member","name":"bag","value":{"type":"list_remove","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"GEM"},"case_sensitive":false}},
                            {"type":"set_variable","scope":"local","name":"len","value":{"type":"list_length","list":{"type":"variable","scope":"member","name":"bag"},"separator":","}},
                            {"type":"set_variable","scope":"local","name":"first","value":{"type":"list_get","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","index":{"type":"number","value":1}}},
                            {"type":"set_variable","scope":"local","name":"has","value":{"type":"list_contains","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"coin"},"case_sensitive":true}},
                            {"type":"execute_webhook","webhook_id":"123456789012345678","thread_id":"987654321098765432","content":"{var:first}#{var:len}#{var:has}"}
                        ]
                    }
                ]
            }"#,
        );

        let first = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "daily" },
                    context: Context {
                        now_unix: Some(1_700_000_000),
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("matched");
        assert_eq!(
            first.effects,
            vec![Effect::ExecuteWebhook {
                webhook_id: WebhookTarget::Id(123_456_789_012_345_678),
                thread_id: Some(ChannelTarget::Id(987_654_321_098_765_432)),
                username: None,
                avatar_url: None,
                message: MessagePayload::text("coin#1#yes"),
            }]
        );
        assert!(first.writes.iter().any(|w| {
            w.scope == Scope::Member
                && w.name == "__cd_daily"
                && w.value == Some(Value::Number(1_700_000_120))
        }));

        let mut saved = SavedVariables::default();
        for w in first.writes {
            if w.scope == Scope::Member {
                saved
                    .member
                    .insert(w.name, w.value.expect("member cooldown value"));
            }
        }

        let second = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "daily" },
                    context: Context {
                        now_unix: Some(1_700_000_030),
                        ..Context::default()
                    },
                },
                &saved,
                &mut Highest,
            )
            .pop()
            .expect("matched");
        assert_eq!(
            second.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("Cooldown 90s (<t:1700000120:R>)"),
                ephemeral: true,
            }]
        );
    }

    #[test]
    fn evaluates_has_permission_and_admin_override() {
        let compiled = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"slash_command","name":"purge","description":"Purge","options":[]},
                        "actions":[
                            {
                                "type":"if",
                                "condition":{"type":"has_permission","permission":"manage_messages"},
                                "then":[{"type":"reply","content":"Cleaned"}],
                                "else":[{"type":"reply","content":"Missing Manage Messages","ephemeral":true}]
                            }
                        ]
                    }
                ]
            }"#,
        );

        let no_perms = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "purge" },
                    context: Context {
                        permissions: 0,
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("matched");
        assert_eq!(
            no_perms.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("Missing Manage Messages"),
                ephemeral: true,
            }]
        );

        let mod_perms = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "purge" },
                    context: Context {
                        permissions: crate::model::CommandPermission::ManageMessages.discord_bit(),
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("matched");
        assert_eq!(
            mod_perms.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("Cleaned"),
                ephemeral: false,
            }]
        );

        let admin_perms = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "purge" },
                    context: Context {
                        permissions: crate::model::CommandPermission::Administrator.discord_bit(),
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("matched");
        assert_eq!(
            admin_perms.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("Cleaned"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn plans_http_request_and_enforces_https_and_limit() {
        let compiled = program(
            r#"{
                "handlers": [
                    {
                        "trigger": {
                            "type": "slash_command",
                            "name": "fetch",
                            "description": "Fetch API",
                            "options": [{"name": "endpoint", "description": "URL", "kind": "string", "required": true}]
                        },
                        "actions": [
                            {
                                "type": "http_request",
                                "method": "post",
                                "url": "{option.endpoint}",
                                "query": "name={user.name}\nempty=",
                                "headers": "X-User: {user.name}",
                                "auth": {"type": "bearer", "token": "secret-token"},
                                "body": "{\"who\":\"{user.name}\"}"
                            },
                            {"type": "reply", "content": "Temp: {http.json.temp}"}
                        ]
                    },
                    {
                        "trigger": {"type": "slash_command", "name": "burst", "description": "Burst", "options": []},
                        "actions": [
                            {"type": "http_request", "method": "get", "url": "https://api.example.com/1"},
                            {"type": "http_request", "method": "get", "url": "https://api.example.com/2"},
                            {"type": "http_request", "method": "get", "url": "https://api.example.com/3"},
                            {"type": "http_request", "method": "get", "url": "https://api.example.com/4"}
                        ]
                    }
                ]
            }"#,
        );

        let ok = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "fetch" },
                    context: Context {
                        user_name: Some("Alice"),
                        options: &[(
                            "endpoint".to_owned(),
                            "https://api.example.com/v1/user".to_owned(),
                        )],
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("matched");
        assert_eq!(ok.error, None);
        assert_eq!(
            ok.effects,
            vec![
                Effect::HttpRequest {
                    method: crate::HttpMethod::Post,
                    url: "https://api.example.com/v1/user".to_owned(),
                    query: vec![
                        ("name".to_owned(), "Alice".to_owned()),
                        ("empty".to_owned(), String::new()),
                    ],
                    headers: vec![
                        ("X-User".to_owned(), "Alice".to_owned()),
                        ("Authorization".to_owned(), "Bearer secret-token".to_owned()),
                    ],
                    retry: None,
                    timeout_seconds: None,
                    pagination: None,
                    body: Some("{\"who\":\"Alice\"}".to_owned()),
                },
                Effect::Reply {
                    message: MessagePayload::text("Temp: {http.json.temp}"),
                    ephemeral: false,
                },
            ]
        );

        let insecure = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "fetch" },
                    context: Context {
                        user_name: Some("Alice"),
                        options: &[(
                            "endpoint".to_owned(),
                            "http://api.example.com/insecure".to_owned(),
                        )],
                        ..Context::default()
                    },
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("matched");
        assert_eq!(insecure.error, Some(RunError::InvalidHttpUrl));
        assert!(insecure.effects.is_empty());

        let burst = compiled
            .handle(
                &Event {
                    kind: EventKind::SlashCommand { name: "burst" },
                    context: Context::default(),
                },
                &SavedVariables::default(),
                &mut Highest,
            )
            .pop()
            .expect("matched");
        assert_eq!(burst.error, Some(RunError::TooManyHttpRequests));
        assert_eq!(burst.effects.len(), 3);
    }

    #[test]
    fn serializes_native_http_json_bodies_and_sets_content_type() {
        let compiled = program(
            r#"{
                "handlers":[{
                  "trigger":{"type":"slash_command","name":"json","description":"JSON","options":[]},
                  "actions":[{
                    "type":"http_request",
                    "method":"post",
                    "url":"https://api.example.com/events",
                    "headers":"X-Trace: {user.name}",
                    "json_body":{"type":"object_create","key":{"type":"text","value":"event"},"value":{"type":"text","value":"member_join"}}
                  }]
                }]
            }"#,
        );
        let execution = run_slash(
            &compiled,
            "json",
            Context {
                user_name: Some("Ada"),
                ..Context::default()
            },
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::HttpRequest {
                method: crate::HttpMethod::Post,
                url: "https://api.example.com/events".to_owned(),
                query: Vec::new(),
                headers: vec![
                    ("X-Trace".to_owned(), "Ada".to_owned()),
                    ("Content-Type".to_owned(), "application/json".to_owned()),
                ],
                retry: None,
                timeout_seconds: None,
                pagination: None,
                body: Some(r#"{"event":"member_join"}"#.to_owned()),
            }]
        );
    }

    #[test]
    fn plans_bounded_http_retry_timeout_and_pagination() {
        let compiled = program(
            r#"{
                "handlers":[{
                    "trigger":{"type":"slash_command","name":"pages","description":"Pages","options":[]},
                    "actions":[{
                        "type":"http_request",
                        "method":"get",
                        "url":"https://api.example.com/items",
                        "timeout_seconds":12,
                        "retry":{"attempts":3,"backoff_seconds":2},
                        "pagination":{"page_parameter":"page","start_page":0,"max_pages":4,"stop_on_empty":true}
                    }]
                }]
            }"#,
        );
        let execution = run_slash(
            &compiled,
            "pages",
            Context::default(),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::HttpRequest {
                method: crate::HttpMethod::Get,
                url: "https://api.example.com/items".to_owned(),
                query: Vec::new(),
                headers: Vec::new(),
                retry: Some(crate::HttpRetryPolicy {
                    attempts: 3,
                    backoff_seconds: 2,
                }),
                timeout_seconds: Some(12),
                pagination: Some(crate::HttpPagination {
                    page_parameter: "page".to_owned(),
                    start_page: 0,
                    max_pages: 4,
                    stop_on_empty: true,
                }),
                body: None,
            }]
        );
    }

    #[test]
    fn plans_discord_reads_with_rendered_ids() {
        let compiled = program(
            r#"{
                "handlers":[{
                  "trigger":{"type":"slash_command","name":"lookup","description":"Lookup","options":[{"name":"member","description":"Member","kind":"user","required":true}]},
                  "actions":[
                    {"type":"discord_read","kind":"channel_permissions","identifier":"{option.member}","auxiliary_id":"123456789012345678","limit":25},
                    {"type":"discord_read","kind":"find_role","identifier":"Moderator","limit":5}
                  ]
                }]
            }"#,
        );
        let execution = run_slash(
            &compiled,
            "lookup",
            Context {
                options: &[("member".to_owned(), "987654321098765432".to_owned())],
                ..Context::default()
            },
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![
                Effect::DiscordRead {
                    kind: DiscordReadKind::ChannelPermissions,
                    identifier: "987654321098765432".to_owned(),
                    auxiliary_id: "123456789012345678".to_owned(),
                    attachment_index: 0,
                    limit: 25,
                },
                Effect::DiscordRead {
                    kind: DiscordReadKind::FindRole,
                    identifier: "Moderator".to_owned(),
                    auxiliary_id: String::new(),
                    attachment_index: 0,
                    limit: 5,
                },
            ]
        );
    }

    #[test]
    fn plans_interaction_followups_message_transfers_and_attachment_reads() {
        let compiled = program(
            r#"{
                "handlers":[{
                  "trigger":{"type":"slash_command","name":"share","description":"Share","options":[]},
                  "actions":[
                    {"type":"followup_interaction","content":"Copied.","ephemeral":true},
                    {"type":"transfer_message","kind":"forward","source_channel_id":"123456789012345678","message_id":"234567890123456789","destination_channel_id":"345678901234567890"},
                    {"type":"discord_read","kind":"attachment","identifier":"234567890123456789","auxiliary_id":"123456789012345678","attachment_index":2,"limit":25}
                  ]
                }]
            }"#,
        );
        let execution = run_slash(
            &compiled,
            "share",
            Context::default(),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![
                Effect::FollowupInteraction {
                    message: MessagePayload::text("Copied."),
                    ephemeral: true,
                },
                Effect::TransferMessage {
                    kind: crate::MessageTransferKind::Forward,
                    source_channel_id: ChannelTarget::Id(123456789012345678),
                    message_id: 234567890123456789,
                    destination_channel_id: ChannelTarget::Id(345678901234567890),
                },
                Effect::DiscordRead {
                    kind: DiscordReadKind::Attachment,
                    identifier: "234567890123456789".to_owned(),
                    auxiliary_id: "123456789012345678".to_owned(),
                    attachment_index: 2,
                    limit: 25,
                },
            ]
        );
    }

    #[test]
    fn evaluates_exact_numeric_and_text_utility_expressions() {
        let compiled = program(
            r#"{
                "handlers":[{
                  "trigger":{"type":"slash_command","name":"utility","description":"Utility","options":[]},
                  "actions":[
                    {"type":"set_variable","scope":"member","name":"clamped","value":{"type":"clamp","value":{"type":"decimal","value":"12.50"},"min":{"type":"number","value":0},"max":{"type":"number","value":10}}},
                    {"type":"set_variable","scope":"member","name":"percent","value":{"type":"number_binary","op":"percentage","left":{"type":"number","value":1},"right":{"type":"number","value":4}}},
                    {"type":"set_variable","scope":"member","name":"title","value":{"type":"text_op","op":"title_case","value":{"type":"text","value":"hello DISBLOCK"}}},
                    {"type":"set_variable","scope":"member","name":"piece","value":{"type":"text_substring","text":{"type":"text","value":"abcdef"},"start":{"type":"number","value":2},"length":{"type":"number","value":3}}},
                    {"type":"set_variable","scope":"member","name":"clean","value":{"type":"text_op","op":"escape_markdown","value":{"type":"text","value":"*safe*"}}}
                  ]
                }]
            }"#,
        );
        let execution = run_slash(
            &compiled,
            "utility",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert!(execution.writes.iter().any(|write| {
            write.name == "clamped"
                && write
                    .value
                    .as_ref()
                    .is_some_and(|value| value.to_string() == "10")
        }));
        assert!(execution.writes.iter().any(|write| {
            write.name == "percent"
                && write
                    .value
                    .as_ref()
                    .is_some_and(|value| value.to_string() == "25")
        }));
        assert!(execution.writes.iter().any(|write| write.name == "title"
            && write.value == Some(Value::Text("Hello Disblock".to_owned()))));
        assert!(execution.writes.iter().any(
            |write| write.name == "piece" && write.value == Some(Value::Text("cde".to_owned()))
        ));
        assert!(execution.writes.iter().any(|write| write.name == "clean"
            && write.value == Some(Value::Text("\\*safe\\*".to_owned()))));
    }

    #[test]
    fn checks_whether_the_current_member_timeout_is_active() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"timeout","description":"Timeout","options":[]},"actions":[{"type":"set_variable","scope":"local","name":"active","value":{"type":"member_is_timed_out"}},{"type":"reply","content":"{var:active}"}]}]}"#,
        );
        let active = run_slash(
            &compiled,
            "timeout",
            Context {
                member_timeout_until: Some(101),
                now_unix: Some(100),
                ..Context::default()
            },
            &SavedVariables::default(),
        );
        let expired = run_slash(
            &compiled,
            "timeout",
            Context {
                member_timeout_until: Some(100),
                now_unix: Some(100),
                ..Context::default()
            },
            &SavedVariables::default(),
        );
        assert_eq!(
            active.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("yes"),
                ephemeral: false,
            }]
        );
        assert_eq!(
            expired.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("no"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn calculates_the_current_user_account_age_from_its_snowflake() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"age","description":"Age","options":[]},"actions":[{"type":"set_variable","scope":"local","name":"age","value":{"type":"user_account_age"}},{"type":"reply","content":"{var:age}"}]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "age",
            Context {
                user_id: Some(4_194_304_000),
                now_unix: Some(1_420_070_501),
                ..Context::default()
            },
            &SavedVariables::default(),
        );
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("100"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn calculates_the_current_member_join_age() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"joined","description":"Joined","options":[]},"actions":[{"type":"set_variable","scope":"local","name":"age","value":{"type":"member_join_age"}},{"type":"reply","content":"{var:age}"}]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "joined",
            Context {
                member_joined_at: Some(100),
                now_unix: Some(150),
                ..Context::default()
            },
            &SavedVariables::default(),
        );
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("50"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn reads_urls_from_triggering_message_attachments() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"attachment","description":"Attachment","options":[]},"actions":[{"type":"set_variable","scope":"local","name":"url","value":{"type":"list_first","list":{"type":"message_attachment_urls"}}},{"type":"reply","content":"{var:url}"}]}]}"#,
        );
        let urls = vec!["https://cdn.discordapp.com/attachments/example.png".to_owned()];
        let execution = run_slash(
            &compiled,
            "attachment",
            Context {
                message_attachment_urls: &urls,
                ..Context::default()
            },
            &SavedVariables::default(),
        );
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("https://cdn.discordapp.com/attachments/example.png"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn evaluates_exclusive_or() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"xor","description":"Exclusive or"},"actions":[
                {"type":"if","condition":{"type":"xor","left":{"type":"boolean","value":true},"right":{"type":"boolean","value":false}},"then":[{"type":"reply","content":"exactly one"}],"else":[{"type":"reply","content":"other"}]}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "xor",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("exactly one"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn emits_custom_events_synchronously_with_native_payloads() {
        let compiled = program(
            r#"{"handlers":[
                {"trigger":{"type":"custom_event","name":"member_verified"},"actions":[
                    {"type":"set_variable","scope":"local","name":"rank","value":{"type":"custom_event_payload","path":{"type":"text","value":"profile.rank"}}}
                ]},
                {"trigger":{"type":"slash_command","name":"verify","description":"Verify","options":[]},"actions":[
                    {"type":"emit_custom_event","name":"member_verified","payload":{"type":"json_parse","value":{"type":"text","value":"{\"profile\":{\"rank\":7}}"}}},
                    {"type":"reply","content":"rank={var:rank}"}
                ]}
            ]}"#,
        );
        let execution = run_slash(
            &compiled,
            "verify",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("rank=7"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn reads_structured_embeds_from_the_triggering_message() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"embed","description":"Embed","options":[]},"actions":[{"type":"set_variable","scope":"local","name":"title","value":{"type":"object_get","object":{"type":"list_first","list":{"type":"message_embeds"}},"key":{"type":"text","value":"title"}}},{"type":"reply","content":"{var:title}"}]}]}"#,
        );
        let embeds = vec![BTreeMap::from([(
            "title".to_owned(),
            Value::Text("Welcome".to_owned()),
        )])];
        let execution = run_slash(
            &compiled,
            "embed",
            Context {
                message_embeds: &embeds,
                ..Context::default()
            },
            &SavedVariables::default(),
        );
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("Welcome"),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn evaluates_native_list_object_and_json_expressions() {
        let compiled = program(
            r#"{
                "handlers":[{
                  "trigger":{"type":"slash_command","name":"collections","description":"Collections","options":[]},
                  "actions":[
                    {"type":"set_variable","scope":"member","name":"items","value":{"type":"list_unique","list":{"type":"json_parse","value":{"type":"text","value":"[1,2,2,null]"}}}},
                    {"type":"set_variable","scope":"member","name":"slice","value":{"type":"list_slice","list":{"type":"split_text","text":{"type":"text","value":"alpha,beta,gamma"},"separator":","},"start":{"type":"number","value":1},"length":{"type":"number","value":2}}},
                    {"type":"set_variable","scope":"member","name":"mode","value":{"type":"object_get","object":{"type":"object_set","object":{"type":"object_create","key":{"type":"text","value":"mode"},"value":{"type":"text","value":"draft"}},"key":{"type":"text","value":"mode"},"value":{"type":"text","value":"strict"}},"key":{"type":"text","value":"mode"}}},
                    {"type":"set_variable","scope":"member","name":"json","value":{"type":"json_stringify","value":{"type":"object_create","key":{"type":"text","value":"ok"},"value":{"type":"boolean","value":true}}}}
                  ]
                }]
            }"#,
        );
        let execution = run_slash(
            &compiled,
            "collections",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert!(execution.writes.iter().any(|write| {
            write.name == "items"
                && write.value
                    == Some(Value::List(vec![
                        Value::Number(1),
                        Value::Number(2),
                        Value::Null(()),
                    ]))
        }));
        assert!(execution.writes.iter().any(|write| {
            write.name == "slice"
                && write.value
                    == Some(Value::List(vec![
                        Value::Text("beta".to_owned()),
                        Value::Text("gamma".to_owned()),
                    ]))
        }));
        assert!(execution.writes.iter().any(|write| {
            write.name == "mode" && write.value == Some(Value::Text("strict".to_owned()))
        }));
        assert!(execution.writes.iter().any(|write| {
            write.name == "json" && write.value == Some(Value::Text(r#"{"ok":true}"#.to_owned()))
        }));
    }

    #[test]
    fn parses_and_serializes_csv_values() {
        let compiled = program(
            r#"{
                "handlers":[{
                  "trigger":{"type":"slash_command","name":"csv","description":"CSV","options":[]},
                  "actions":[
                    {"type":"set_variable","scope":"member","name":"parsed","value":{"type":"csv_parse","value":{"type":"text","value":"alpha,\"bravo,charlie\",\"delta\"\"echo\"\nfoxtrot"}}},
                    {"type":"set_variable","scope":"member","name":"serialized","value":{"type":"csv_stringify","list":{"type":"json_parse","value":{"type":"text","value":"[\"alpha\",\"bravo,charlie\",\"delta\\\"echo\",\"line\\nbreak\"]"}}}}
                  ]
                }]
            }"#,
        );
        let execution = run_slash(
            &compiled,
            "csv",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        assert!(execution.writes.iter().any(|write| {
            write.name == "parsed"
                && write.value
                    == Some(Value::List(vec![
                        Value::Text("alpha".to_owned()),
                        Value::Text("bravo,charlie".to_owned()),
                        Value::Text("delta\"echo".to_owned()),
                        Value::Text("foxtrot".to_owned()),
                    ]))
        }));
        assert!(execution.writes.iter().any(|write| {
            write.name == "serialized"
                && write.value
                    == Some(Value::Text(
                        "alpha,\"bravo,charlie\",\"delta\"\"echo\",\"line\nbreak\"".to_owned(),
                    ))
        }));
    }

    #[test]
    fn mutates_and_deletes_stored_collections_atomically_in_one_plan() {
        let compiled = program(
            r#"{
                "handlers":[{
                  "trigger":{"type":"slash_command","name":"storage","description":"Storage","options":[]},
                  "actions":[
                    {"type":"set_variable","scope":"member","name":"defaulted","value":{"type":"variable_default","scope":"member","name":"missing","fallback":{"type":"text","value":"fresh"}}},
                    {"type":"append_variable_list","scope":"member","name":"bag","item":{"type":"text","value":"ruby"},"unique":true},
                    {"type":"append_variable_list","scope":"member","name":"bag","item":{"type":"text","value":"ruby"},"unique":true},
                    {"type":"remove_variable_list","scope":"member","name":"bag","item":{"type":"text","value":"old"}},
                    {"type":"set_variable_object_field","scope":"member","name":"profile","key":{"type":"text","value":"rank"},"value":{"type":"number","value":3}},
                    {"type":"delete_variable","scope":"member","name":"obsolete"}
                  ]
                }]
            }"#,
        );
        let mut saved = SavedVariables::default();
        saved.member.insert(
            "bag".to_owned(),
            Value::List(vec![Value::Text("old".to_owned())]),
        );
        saved.member.insert("obsolete".to_owned(), Value::Null(()));

        let execution = run_slash(&compiled, "storage", context(&[], &[]), &saved);
        assert_eq!(execution.error, None);
        assert!(execution.writes.iter().any(|write| {
            write.name == "defaulted" && write.value == Some(Value::Text("fresh".to_owned()))
        }));
        assert!(execution.writes.iter().any(|write| {
            write.name == "bag"
                && write.value == Some(Value::List(vec![Value::Text("ruby".to_owned())]))
        }));
        assert!(execution.writes.iter().any(|write| {
            write.name == "profile"
                && write.value
                    == Some(Value::Object(BTreeMap::from([(
                        "rank".to_owned(),
                        Value::Number(3),
                    )])))
        }));
        assert!(
            execution
                .writes
                .iter()
                .any(|write| write.name == "obsolete" && write.value.is_none())
        );
    }

    #[test]
    fn executes_incoming_webhook_with_payload_headers_bot_vars_and_response() {
        let compiled = program(
            r#"{
                "handlers":[{
                  "trigger":{"type":"webhook_received","name":"orders","signature_algorithm":"none"},
                  "actions":[
                    {"type":"set_variable","scope":"bot","name":"last_order","value":{"type":"webhook_payload","path":{"type":"text","value":"order.id"}}},
                    {"type":"set_variable","scope":"local","name":"sig_type","value":{"type":"webhook_header","name":{"type":"text","value":"X-Custom-Event"}}},
                    {"type":"send_message","channel_id":"123456789012345678","content":"[{webhook.method}] {webhook.name}: {webhook.json.order.items.0.sku} ({var:sig_type}) ?src={webhook.query.source}"},
                    {"type":"webhook_response","status":201,"headers":"X-Processed: true","json_body":{"type":"object_create","key":{"type":"text","value":"order"},"value":{"type":"webhook_payload","path":{"type":"text","value":"order.id"}}}}
                  ]
                }]
            }"#,
        );
        let payload = Value::Object(BTreeMap::from([(
            "order".to_owned(),
            Value::Object(BTreeMap::from([
                ("id".to_owned(), Value::Text("ord_42".to_owned())),
                (
                    "items".to_owned(),
                    Value::List(vec![Value::Object(BTreeMap::from([(
                        "sku".to_owned(),
                        Value::Text("PRO-1M".to_owned()),
                    )]))]),
                ),
            ])),
        )]));
        let headers = vec![("x-custom-event".to_owned(), "order.created".to_owned())];
        let query = vec![("source".to_owned(), "checkout".to_owned())];
        let mut rng = Highest;
        let executions = compiled.handle(
            &Event {
                kind: EventKind::Webhook { name: "orders" },
                context: Context {
                    webhook_name: Some("orders"),
                    webhook_method: Some("POST"),
                    webhook_body: Some(r#"{"order":{"id":"ord_42"}}"#),
                    webhook_json: Some(&payload),
                    webhook_headers: &headers,
                    webhook_query: &query,
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut rng,
        );
        assert_eq!(executions.len(), 1);
        let execution = &executions[0];
        assert_eq!(execution.error, None);
        assert!(execution.writes.iter().any(|write| {
            write.scope == Scope::Bot
                && write.name == "last_order"
                && write.value == Some(Value::Text("ord_42".to_owned()))
        }));
        assert_eq!(
            execution.effects,
            vec![
                Effect::SendMessage {
                    channel_id: ChannelTarget::Id(123456789012345678),
                    message: MessagePayload::text(
                        "[POST] orders: PRO-1M (order.created) ?src=checkout"
                    ),
                    reply_to_message_id: None,
                },
                Effect::WebhookResponse {
                    status: 201,
                    headers: vec![
                        ("X-Processed".to_owned(), "true".to_owned()),
                        ("Content-Type".to_owned(), "application/json".to_owned()),
                    ],
                    body: Some(r#"{"order":"ord_42"}"#.to_owned()),
                },
            ]
        );
    }

    #[test]
    fn scores_are_updated_and_ranked_deterministically() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"rank","description":"Rank"},"actions":[
                {"type":"set_score","scope":"guild","name":"xp","participant":{"type":"text","value":"bob"},"score":{"type":"number","value":10}},
                {"type":"change_score","scope":"guild","name":"xp","participant":{"type":"text","value":"alice"},"by":{"type":"number","value":12}},
                {"type":"set_variable","scope":"local","name":"board","value":{"type":"scoreboard","scope":"guild","name":"xp","limit":10}},
                {"type":"reply","content":"{var:board}"}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "rank",
            context(&[], &[]),
            &SavedVariables::default(),
        );

        assert_eq!(execution.error, None);
        assert!(execution.writes.iter().any(|write| {
            write.scope == Scope::Guild
                && write.name == "xp"
                && write.value
                    == Some(Value::Object(BTreeMap::from([
                        ("alice".to_owned(), Value::Number(12)),
                        ("bob".to_owned(), Value::Number(10)),
                    ])))
        }));
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text(
                    r#"[{"id":"alice","rank":1,"score":12},{"id":"bob","rank":2,"score":10}]"#,
                ),
                ephemeral: false,
            }]
        );
    }

    #[test]
    fn mutex_release_requires_its_acquisition_token() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"lock","description":"Lock"},"actions":[
                {"type":"acquire_mutex","scope":"guild","name":"counting","ttl_seconds":{"type":"number","value":30},"result_var":"token"},
                {"type":"release_mutex","scope":"guild","name":"counting","token":{"type":"variable","scope":"local","name":"token"}}
            ]}]}"#,
        );

        let released = run_slash(
            &compiled,
            "lock",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(released.error, None);
        assert_eq!(
            released.writes,
            vec![VariableWrite {
                scope: Scope::Guild,
                name: "__mutex_counting".to_owned(),
                value: None,
                expires_at: None,
            }]
        );

        let mut saved = SavedVariables::default();
        saved.guild.insert(
            "__mutex_counting".to_owned(),
            Value::Text("other-token".to_owned()),
        );
        let busy = run_slash(&compiled, "lock", context(&[], &[]), &saved);
        assert_eq!(busy.error, None);
        assert!(busy.writes.is_empty());
    }

    #[test]
    fn storage_transaction_rolls_back_its_own_writes_on_failure() {
        let compiled = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"atomic","description":"Atomic"},"actions":[
                {"type":"set_variable","scope":"guild","name":"before","value":{"type":"number","value":1}},
                {"type":"transaction","actions":[
                    {"type":"set_variable","scope":"guild","name":"inside","value":{"type":"number","value":2}},
                    {"type":"change_score","scope":"guild","name":"xp","participant":{"type":"text","value":"alice"},"by":{"type":"text","value":"not-a-number"}}
                ]}
            ]}]}"#,
        );
        let execution = run_slash(
            &compiled,
            "atomic",
            context(&[], &[]),
            &SavedVariables::default(),
        );

        assert!(matches!(execution.error, Some(RunError::NotANumber(_))));
        assert_eq!(
            execution.writes,
            vec![VariableWrite {
                scope: Scope::Guild,
                name: "before".to_owned(),
                value: Some(Value::Number(1)),
                expires_at: None,
            }]
        );
    }
}
