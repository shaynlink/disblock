use std::collections::{BTreeSet, HashMap, HashSet};

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::model::{
    AttachmentSpec, ButtonSpec, ButtonStyle, ChannelFilter, ChannelPermissionPreset,
    CommandAvailability, CommandOption, CommandOptionChoiceSpec, CommandPermission, CompareOp,
    ComponentRow, DateFormat, DatePart, DateUnit, DiscordReadKind, EmbedFieldSpec, EmbedSpec,
    EntitySelectKind, Expr, ExpressionEventKind, GuildChannelKind, Handler, HttpAuth, HttpMethod,
    HttpPagination, HttpRetryPolicy, MathOp, MentionKind, MessageTransferKind, ModalInputSpec,
    NumberBinaryOp, NumberUnaryOp, OptionKind, PermissionTargetKind, PollSpec, Program,
    RoleChangeAction, ScheduleUnit, ScheduledEventKind, Scope, SelectOptionSpec, StageEventKind,
    Statement, Subflow, SwitchCase, TargetField, TextInputStyle, TextTransformOp, TimestampStyle,
    Trigger, VoiceModAction, WebhookSignatureAlgorithm,
};
use crate::run::EmojiRef;
use crate::template::MAX_MESSAGE_LEN;

const MAX_HANDLERS: usize = 200;
const MAX_SUBFLOWS: usize = 50;
const MAX_SUBFLOW_PARAMETERS: usize = 3;
const MAX_SUBFLOW_DEPTH: usize = 8;
/// Discord allows 100 global chat input commands per application.
const MAX_COMMANDS: usize = 100;
/// Discord allows 15 global user and 15 global message context commands each.
const MAX_CONTEXT_COMMANDS: usize = 15;
const MAX_SCHEDULES: usize = 20;
const MAX_WEBHOOKS: usize = 50;
const MAX_OPTIONS: usize = 25;
const MAX_CHOICES: usize = 25;
const MAX_CHOICE_NAME_LEN: usize = 100;
const MAX_CHOICE_VALUE_LEN: usize = 100;
const MAX_COMMAND_TOTAL_LEN: usize = 4_000;
const MAX_OPTION_STRING_LENGTH: u16 = 6_000;
const MAX_ATTACHMENT_FILE_TYPES: usize = 10;
const MIN_INTEGER_OPTION_VALUE: i64 = -9_007_199_254_740_991;
const MAX_INTEGER_OPTION_VALUE: i64 = 9_007_199_254_740_991;
const MAX_NUMBER_OPTION_VALUE: f64 = 9_007_199_254_740_992.0;
/// Statements in one handler, branches included.
const MAX_STEPS: usize = 100;
/// Nesting of `if` blocks.
const MAX_NESTING: usize = 8;
/// Nesting of values inside values.
const MAX_EXPR_DEPTH: usize = 16;
const MAX_PATTERN_LEN: usize = 200;
const MAX_NAME_LEN: usize = 32;
const MAX_DESCRIPTION_LEN: usize = 100;
pub(crate) const MAX_WAIT_SECONDS: u32 = 300;
/// A mutex is a short recovery-safe lease, not a long-lived workflow lock.
pub(crate) const MAX_MUTEX_TTL_SECONDS: i64 = 300;
pub(crate) const MAX_HTTP_TIMEOUT_SECONDS: u8 = 30;
pub(crate) const MAX_HTTP_RETRY_ATTEMPTS: u8 = 5;
pub(crate) const MAX_HTTP_BACKOFF_SECONDS: u8 = 60;
pub(crate) const MAX_HTTP_PAGES: u8 = 10;
pub(crate) const MAX_PARALLEL_ACTIONS: usize = 4;
pub(crate) const MAX_FLOW_RETRY_ATTEMPTS: u8 = 5;
pub(crate) const MAX_FLOW_RETRY_BACKOFF_SECONDS: u8 = 60;
pub(crate) const MAX_FLOW_TIMEOUT_SECONDS: u8 = 30;
/// Temporary messages are deleted by the live runtime, so keep their lifetime bounded.
pub(crate) const MAX_TEMPORARY_MESSAGE_SECONDS: u32 = 3_600;
/// Discord limits communication timeouts to 28 days.
pub(crate) const MAX_TIMEOUT_SECONDS: u32 = 28 * 24 * 60 * 60;
/// Scheduled triggers run at most once every 30 days.
const MAX_SCHEDULE_SECONDS: u32 = 30 * 24 * 60 * 60;
const MAX_ID_TEMPLATE_LEN: usize = 100;
const MAX_AUDIT_REASON_LEN: usize = 512;
const MAX_CUSTOM_ID_LEN: usize = 100;
const MAX_EMBEDS: usize = 10;
pub(crate) const MAX_EMBED_TOTAL_LEN: usize = 6000;
pub(crate) const MAX_EMBED_TITLE_LEN: usize = 256;
pub(crate) const MAX_EMBED_DESCRIPTION_LEN: usize = 4096;
pub(crate) const MAX_EMBED_AUTHOR_NAME_LEN: usize = 256;
pub(crate) const MAX_EMBED_FOOTER_TEXT_LEN: usize = 2048;
pub(crate) const MAX_EMBED_FIELD_NAME_LEN: usize = 256;
pub(crate) const MAX_EMBED_FIELD_VALUE_LEN: usize = 1024;
const MAX_EMBED_FIELDS: usize = 25;
const MAX_URL_LEN: usize = 2048;
const MAX_BUTTON_URL_LEN: usize = 512;
const MAX_COMPONENT_ROWS: usize = 5;
const MAX_ROW_BUTTONS: usize = 5;
pub(crate) const MAX_BUTTON_LABEL_LEN: usize = 80;
pub(crate) const MAX_SELECT_PLACEHOLDER_LEN: usize = 150;
const MAX_SELECT_OPTIONS: usize = 25;
pub(crate) const MAX_SELECT_OPTION_LABEL_LEN: usize = 100;
const MAX_SELECT_OPTION_VALUE_LEN: usize = 100;
pub(crate) const MAX_SELECT_OPTION_DESCRIPTION_LEN: usize = 100;
const MAX_MODAL_INPUTS: usize = 5;
pub(crate) const MAX_MODAL_TITLE_LEN: usize = 45;
pub(crate) const MAX_MODAL_LABEL_LEN: usize = 45;
pub(crate) const MAX_MODAL_PLACEHOLDER_LEN: usize = 100;
pub(crate) const MAX_MODAL_VALUE_LEN: usize = 4000;
const MAX_POLL_ANSWERS: usize = 10;
pub(crate) const MAX_POLL_QUESTION_LEN: usize = 300;
pub(crate) const MAX_POLL_ANSWER_LEN: usize = 55;
const MAX_POLL_HOURS: u32 = 768;
const MAX_ATTACHMENTS: usize = 10;
const MAX_ATTACHMENT_FILENAME_LEN: usize = 100;
pub(crate) const MAX_ATTACHMENT_CONTENT_LEN: usize = 50_000;
pub(crate) const MAX_THREAD_NAME_LEN: usize = 100;
pub(crate) const MAX_CHANNEL_NAME_LEN: usize = 100;
pub(crate) const MAX_CHANNEL_TOPIC_LEN: usize = 1024;
pub(crate) const MAX_SLOWMODE_SECONDS: u16 = 21_600;
pub(crate) const MAX_NICKNAME_LEN: usize = 32;
pub(crate) const MAX_ROLE_NAME_LEN: usize = 100;
/// Discord guilds can have at most 250 roles, including `@everyone`.
const MAX_ROLE_POSITION: u64 = 249;
const MAX_EMOJI_NAME_LEN: usize = 32;
const MAX_STICKER_NAME_LEN: usize = 30;
const MAX_STICKER_FILE_BYTES: usize = 512 * 1024;
pub(crate) const MAX_GUILD_NAME_LEN: usize = 100;
const MAX_GUILD_ICON_DATA_URI_LEN: usize = 10_000_000;
pub(crate) const MAX_AUTOMOD_RULE_NAME_LEN: usize = 100;
const MAX_AUTOMOD_KEYWORDS: usize = 100;
const MAX_AUTOMOD_KEYWORD_LEN: usize = 60;
pub(crate) const MAX_AUTOMOD_CUSTOM_MESSAGE_LEN: usize = 150;
const MAX_INVITE_AGE_SECONDS: u32 = 604_800;
const MAX_INVITE_USES: u16 = 100;
const MAX_INVITE_CODE_LEN: usize = 32;
pub(crate) const MAX_EVENT_NAME_LEN: usize = 100;
pub(crate) const MAX_EVENT_DESCRIPTION_LEN: usize = 1_000;
pub(crate) const MAX_EVENT_LOCATION_LEN: usize = 100;
const MAX_EVENT_OFFSET_MINUTES: u32 = 43_200;
pub(crate) const MAX_WEBHOOK_NAME_LEN: usize = 80;
pub(crate) const MAX_STAGE_TOPIC_LEN: usize = 120;
const MAX_RANDOM_CHOICE_ITEMS: usize = 50;
pub(crate) const MAX_REPEAT_COUNT: usize = 25;
pub(crate) const MAX_COOLDOWN_SECONDS: i64 = 30 * 24 * 60 * 60;
pub(crate) const MAX_VARIABLE_TTL_SECONDS: i64 = 30 * 24 * 60 * 60;
pub(crate) const MAX_LIST_ITEMS: usize = 100;
const MAX_HTTP_HEADERS: usize = 10;
const MAX_HTTP_QUERY_PARAMETERS: usize = 20;
pub(crate) const MAX_HTTP_QUERY_VALUE_LEN: usize = 256;
pub(crate) const MAX_HTTP_BODY_LEN: usize = 4_000;
/// Response headers the server sets on every incoming webhook reply: a bot's
/// program cannot set cookies, nor loosen the sandbox its reply is served in.
pub const RESERVED_WEBHOOK_RESPONSE_HEADERS: [&str; 3] = [
    "set-cookie",
    "content-security-policy",
    "x-content-type-options",
];
pub(crate) const MAX_HTTP_REQUESTS_PER_RUN: usize = 3;
pub(crate) const MAX_DEBUG_LOG_LEN: usize = 1_000;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum CompileError {
    #[error("a bot can have at most {MAX_HANDLERS} triggers")]
    TooManyHandlers,
    #[error("a bot can have at most {MAX_COMMANDS} slash commands")]
    TooManyCommands,
    #[error("a bot can have at most {MAX_CONTEXT_COMMANDS} {0} menu commands")]
    TooManyContextCommands(&'static str),
    #[error("a bot can have at most {MAX_SCHEDULES} scheduled triggers")]
    TooManySchedules,
    #[error("a bot can have at most {MAX_WEBHOOKS} incoming webhooks")]
    TooManyWebhooks,
    #[error("a bot can have at most {MAX_SUBFLOWS} subflows")]
    TooManySubflows,
    #[error("trigger #{}: {reason}", .handler + 1)]
    Handler {
        handler: usize,
        reason: HandlerError,
    },
    #[error("subflow #{}: {reason}", .subflow + 1)]
    Subflow {
        subflow: usize,
        reason: HandlerError,
    },
}

#[derive(Debug, PartialEq, Eq, Error)]
#[error("{error}")]
pub struct CompileFailure {
    pub error: CompileError,
    pub location: Box<ErrorLocation>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ErrorLocation {
    pub handler: usize,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subflow: Option<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub option: Option<usize>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub steps: Vec<StepRef>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub expr: Vec<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub embed: Option<EmbedLocation>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub component: Option<ComponentLocation>,
}

impl ErrorLocation {
    #[must_use]
    pub const fn handler(handler: usize) -> Self {
        Self {
            handler,
            subflow: None,
            option: None,
            steps: Vec::new(),
            expr: Vec::new(),
            embed: None,
            component: None,
        }
    }

    #[must_use]
    pub const fn subflow(subflow: usize) -> Self {
        Self {
            handler: 0,
            subflow: Some(subflow),
            option: None,
            steps: Vec::new(),
            expr: Vec::new(),
            embed: None,
            component: None,
        }
    }

    #[must_use]
    pub const fn option(handler: usize, option: usize) -> Self {
        Self {
            handler,
            subflow: None,
            option: Some(option),
            steps: Vec::new(),
            expr: Vec::new(),
            embed: None,
            component: None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Branch {
    Then,
    Else,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct StepRef {
    pub index: usize,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub branch: Option<Branch>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EmbedLocation {
    pub index: usize,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub part: Option<EmbedPart>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum EmbedPart {
    TitleUrl,
    Author,
    Footer,
    Thumbnail,
    Image,
    Field { index: usize },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct ComponentLocation {
    pub row: usize,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub button: Option<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub option: Option<usize>,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum HandlerError {
    #[error("`{0}` is not a valid name: use 1-32 lowercase letters, digits, `-` or `_`")]
    InvalidName(String),
    #[error("menu command name must be 1-32 non-empty characters")]
    InvalidContextName,
    #[error("a command needs at least one Discord context")]
    EmptyCommandContexts,
    #[error("a command needs at least one Discord installation type")]
    EmptyCommandIntegrationTypes,
    #[error("PRIVATE_CHANNEL commands require USER_INSTALL")]
    PrivateChannelRequiresUserInstall,
    #[error("command `/{0}` is defined twice")]
    DuplicateCommand(String),
    #[error("subcommand `/{0}` is defined twice")]
    DuplicateSubcommand(String),
    #[error("command `/{0}` cannot mix top-level actions and subcommands")]
    MixedSubcommands(String),
    #[error("subcommand group or name `{0}` conflicts on `/{1}`")]
    ConflictingSubcommandGroup(String, String),
    #[error("a slash command can have at most {MAX_OPTIONS} subcommands or groups")]
    TooManySubcommands,
    #[error(
        "command `/{0}` exceeds Discord's {MAX_COMMAND_TOTAL_LEN}-character total across names, descriptions and choices"
    )]
    CommandTooLong(String),
    #[error("{0} menu command `{1}` is defined twice")]
    DuplicateContextCommand(&'static str, String),
    #[error("`{0}` is not a valid component ID: use 1-{MAX_CUSTOM_ID_LEN} characters")]
    InvalidComponentId(String),
    #[error("button `{0}` is defined twice")]
    DuplicateButton(String),
    #[error("select menu `{0}` is defined twice")]
    DuplicateSelectMenu(String),
    #[error("modal `{0}` is defined twice")]
    DuplicateModal(String),
    #[error("descriptions must be 1-100 characters")]
    InvalidDescription,
    #[error("a command can have at most {MAX_OPTIONS} options")]
    TooManyOptions,
    #[error("option `{0}` is defined twice")]
    DuplicateOption(String),
    #[error("required option `{0}` must come before the optional ones")]
    RequiredAfterOptional(String),
    #[error("option `{0}` supports choices only for text, integer, or decimal options")]
    ChoicesUnsupported(String),
    #[error("option `{0}` can have at most {MAX_CHOICES} choices")]
    TooManyChoices(String),
    #[error("option `{0}` cannot use both fixed choices and autocomplete suggestions")]
    ChoicesAndAutocompleteConflict(String),
    #[error("option `{0}` has an invalid choice `{1}`")]
    InvalidChoice(String, String),
    #[error("option `{0}` only supports {1}")]
    UnsupportedOptionConstraint(String, &'static str),
    #[error("option `{0}` has an invalid {1}")]
    InvalidOptionConstraint(String, &'static str),
    #[error("option `{0}` has a minimum greater than its maximum {1}")]
    InvalidOptionConstraintBounds(String, &'static str),
    #[error("option `{0}` can filter at most {MAX_ATTACHMENT_FILE_TYPES} attachment types")]
    TooManyAttachmentFileTypes(String),
    #[error("the searched text must be 1-{MAX_PATTERN_LEN} characters")]
    InvalidPattern,
    #[error("`{0}` is not a unicode emoji or a custom emoji written `name:id`")]
    InvalidEmoji(String),
    #[error("`{0}` is not a valid Discord message ID")]
    InvalidMessageId(String),
    #[error("`{0}` is not a valid AutoMod rule ID")]
    InvalidRuleId(String),
    #[error("scheduled triggers must run every 1 minute to 30 days")]
    InvalidSchedule,
    #[error("incoming webhook `{0}` is defined twice")]
    DuplicateWebhook(String),
    #[error("webhook signature header `{0}` is not a valid HTTP header name")]
    InvalidWebhookSignatureHeader(String),
    #[error("webhook timestamp header `{0}` is not a valid HTTP header name")]
    InvalidWebhookTimestampHeader(String),
    #[error("a trigger needs at least one action")]
    NoActions,
    #[error("a trigger can have at most {MAX_STEPS} steps")]
    TooManySteps,
    #[error("subflow `{0}` is defined twice")]
    DuplicateSubflow(String),
    #[error("subflow `{0}` needs at least one action")]
    EmptySubflow(String),
    #[error(
        "subflow `{0}` has invalid or duplicate parameters (use up to {MAX_SUBFLOW_PARAMETERS} lowercase names)"
    )]
    InvalidSubflowParameters(String),
    #[error("`if` blocks can be nested at most {MAX_NESTING} times")]
    TooDeep,
    #[error("{path}: {reason}")]
    Step { path: String, reason: StepError },
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum StepError {
    #[error("messages must have text, an embed, a poll, or an attachment")]
    EmptyMessage,
    #[error("an update needs text, an embed, or at least one component")]
    EmptyUpdate,
    #[error("messages can be at most {MAX_MESSAGE_LEN} characters")]
    ContentTooLong,
    #[error("texts can be at most {MAX_MESSAGE_LEN} characters")]
    TextTooLong,
    #[error("`{0}` is not a valid Discord ID")]
    InvalidId(String),
    #[error("`{0}` is not a valid exact decimal")]
    InvalidDecimal(String),
    #[error("`{0}` is not a unicode emoji or a custom emoji written `name:id`")]
    InvalidEmoji(String),
    #[error("`{action}` cannot be used with a `{trigger}` trigger")]
    NotAvailable {
        action: &'static str,
        trigger: &'static str,
    },
    #[error("opening a modal must happen before replying, updating, or waiting")]
    ModalNotFirstResponse,
    #[error(
        "deferring an interaction must happen before replying, updating, opening a modal, or waiting"
    )]
    DeferNotFirstResponse,
    #[error("`{0}` is not a valid variable name: use 1-32 lowercase letters, digits or `_`")]
    InvalidVariableName(String),
    #[error("atomic compare-and-set needs a persistent variable scope")]
    AtomicVariableMustBePersistent,
    #[error("a variable TTL needs a persistent variable scope")]
    TtlVariableMustBePersistent,
    #[error("mutexes and scoreboards need a persistent variable scope")]
    AdvancedStorageMustBePersistent,
    #[error("`{0}` is not a valid mutex name: use 1-24 lowercase letters, digits or `_`")]
    InvalidMutexName(String),
    #[error("mutex lease duration must be between 1 and {MAX_MUTEX_TTL_SECONDS} seconds")]
    InvalidMutexTtl,
    #[error("sampling rate must be between 1 and 100 percent")]
    InvalidSamplingRate,
    #[error("a scoreboard limit must be between 1 and 100")]
    InvalidScoreboardLimit,
    #[error("transactions may contain only storage mutations")]
    TransactionOnlyStorage,
    #[error("listing variable keys needs a persistent variable scope")]
    VariableKeysMustBePersistent,
    #[error("reading a computed stored value needs a persistent variable scope")]
    StoredVariableMustBePersistent,
    #[error("writing a computed stored value needs a persistent variable scope")]
    SetStoredVariableMustBePersistent,
    #[error("a dynamic task ID must be stored in a persistent variable scope")]
    TaskIdMustBePersistent,
    #[error(
        "`{0}` is not a valid variable key prefix: use up to 32 lowercase letters, digits or `_`"
    )]
    InvalidVariablePrefix(String),
    #[error("this command has no option named `{0}`")]
    UnknownOption(String),
    #[error("waits must last 1 to {MAX_WAIT_SECONDS} seconds")]
    InvalidWait,
    #[error("Discord reads must request between 1 and 100 results (got {0})")]
    InvalidDiscordReadLimit(u16),
    #[error("HTTP timeout must be between 1 and {MAX_HTTP_TIMEOUT_SECONDS} seconds")]
    InvalidHttpTimeout,
    #[error("HTTP retry attempts must be between 1 and {MAX_HTTP_RETRY_ATTEMPTS}")]
    InvalidHttpRetryAttempts,
    #[error("HTTP retry backoff must be between 1 and {MAX_HTTP_BACKOFF_SECONDS} seconds")]
    InvalidHttpRetryBackoff,
    #[error("HTTP pagination page parameter is invalid")]
    InvalidHttpPageParameter,
    #[error("HTTP pagination must fetch between 1 and {MAX_HTTP_PAGES} pages")]
    InvalidHttpPageCount,
    #[error(
        "temporary messages must be deleted after 1 to {MAX_TEMPORARY_MESSAGE_SECONDS} seconds"
    )]
    InvalidTemporaryMessageExpiry,
    #[error("a switch needs 1 to 10 cases")]
    InvalidSwitchCases,
    #[error("timeouts must last 1 to {MAX_TIMEOUT_SECONDS} seconds")]
    InvalidTimeout,
    #[error("values can be nested at most {MAX_EXPR_DEPTH} times")]
    ExpressionTooDeep,
    #[error("a message can have at most {MAX_EMBEDS} embeds")]
    TooManyEmbeds,
    #[error("an embed needs a title, description, author, footer, image, or field")]
    EmptyEmbed,
    #[error("embeds in one message can total at most {MAX_EMBED_TOTAL_LEN} characters")]
    EmbedTooLarge,
    #[error("{field} cannot be empty")]
    FieldRequired { field: &'static str },
    #[error("{field} can be at most {max} characters")]
    FieldTooLong { field: &'static str, max: usize },
    #[error("an embed can have at most {MAX_EMBED_FIELDS} fields")]
    TooManyEmbedFields,
    #[error("`{0}` is not a valid hex color like `#5865F2`")]
    InvalidColor(String),
    #[error("`{0}` is not a valid http:// or https:// URL")]
    InvalidUrl(String),
    #[error("server icon must be a non-empty PNG, JPEG, WebP, or GIF data URI encoded in base64")]
    InvalidGuildIcon,
    #[error("emoji image must be a non-empty PNG, JPEG, WebP, or GIF data URI encoded in base64")]
    InvalidEmojiImage,
    #[error("sticker file must be non-empty Base64 data")]
    InvalidStickerFile,
    #[error("sticker file can be at most 512 KiB")]
    StickerFileTooLarge,
    #[error("a server update needs a name or icon")]
    EmptyGuildUpdate,
    #[error("role positions must be from 1 to {MAX_ROLE_POSITION}")]
    InvalidRolePosition,
    #[error("a widget update cannot set and clear the invitation channel together")]
    WidgetChannelConflict,
    #[error("a rules channel update cannot set and clear a channel together")]
    RulesChannelConflict,
    #[error("a rules channel update needs a channel or an explicit clear request")]
    EmptyRulesChannelUpdate,
    #[error("a public updates channel update cannot set and clear a channel together")]
    PublicUpdatesChannelConflict,
    #[error("a public updates channel update needs a channel or an explicit clear request")]
    EmptyPublicUpdatesChannelUpdate,
    #[error("a system channel update cannot set and clear a channel together")]
    SystemChannelConflict,
    #[error("a system channel update needs a channel or an explicit clear request")]
    EmptySystemChannelUpdate,
    #[error("a message can have at most {MAX_COMPONENT_ROWS} component rows")]
    TooManyComponentRows,
    #[error("a button row must have 1 to {MAX_ROW_BUTTONS} buttons")]
    InvalidRowButtons,
    #[error("`{0}` is not a valid component ID: use 1-{MAX_CUSTOM_ID_LEN} characters")]
    InvalidComponentId(String),
    #[error("component ID `{0}` is used more than once in this message")]
    DuplicateComponentId(String),
    #[error("a button needs a label or an emoji")]
    EmptyButton,
    #[error("a select menu needs 1 to {MAX_SELECT_OPTIONS} options")]
    InvalidSelectOptionCount,
    #[error("select menu min/max choices must be between 1 and {options} (got {min}..{max})")]
    InvalidSelectBounds { min: u8, max: u8, options: usize },
    #[error("select option value `{0}` is used twice in this menu")]
    DuplicateSelectValue(String),
    #[error("more select options are marked default than the max choices allowed")]
    TooManyDefaultOptions,
    #[error("a modal needs 1 to {MAX_MODAL_INPUTS} text inputs")]
    InvalidModalInputCount,
    #[error("modal text input `{0}` min length ({1}) cannot exceed max length ({2})")]
    InvalidModalInputBounds(String, u16, u16),
    #[error("modal input ID `{0}` is used more than once in this modal")]
    DuplicateModalInputId(String),
    #[error("a poll needs 1 to {MAX_POLL_ANSWERS} answers")]
    InvalidPollAnswerCount,
    #[error("poll duration must be 1 to {MAX_POLL_HOURS} hours")]
    InvalidPollDuration,
    #[error("a message can have at most {MAX_ATTACHMENTS} attachments")]
    TooManyAttachments,
    #[error("`{0}` is not a valid attachment filename")]
    InvalidFilename(String),
    #[error("auto-archive duration must be 60, 1440, 4320, or 10080 minutes")]
    InvalidArchiveDuration,
    #[error("bulk delete count must be between 2 and 100")]
    InvalidBulkDeleteCount,
    #[error("slowmode delay must be between 0 and {MAX_SLOWMODE_SECONDS} seconds")]
    InvalidSlowmode,
    #[error("thread update must change at least one of name, archived, or locked")]
    EmptyThreadUpdate,
    #[error("channel update must change at least one of name, topic, or slowmode")]
    EmptyChannelUpdate,
    #[error("voice move action requires a destination voice channel ID")]
    MissingVoiceChannel,
    #[error(
        "AutoMod rule needs 1 to {MAX_AUTOMOD_KEYWORDS} comma-separated keywords (at most {MAX_AUTOMOD_KEYWORD_LEN} characters each)"
    )]
    InvalidAutoModKeywords,
    #[error("invite max age must be between 0 and {MAX_INVITE_AGE_SECONDS} seconds")]
    InvalidInviteAge,
    #[error("invite max uses must be between 0 and {MAX_INVITE_USES}")]
    InvalidInviteUses,
    #[error("invite code cannot be empty or contain spaces")]
    InvalidInviteCode,
    #[error("scheduled event timing must be between 1 and {MAX_EVENT_OFFSET_MINUTES} minutes")]
    InvalidEventTiming,
    #[error("no subflow named `{0}` is defined")]
    UnknownSubflow(String),
    #[error("no custom event named `{0}` is defined")]
    UnknownCustomEvent(String),
    #[error("`{0}` is not a valid custom event name")]
    InvalidCustomEventName(String),
    #[error("subflow `{name}` expects {expected} argument(s), got {actual}")]
    SubflowArgumentCount {
        name: String,
        expected: usize,
        actual: usize,
    },
    #[error("subflow `{0}` cannot call itself recursively")]
    SubflowCycle(String),
    #[error("subflows can be nested at most {MAX_SUBFLOW_DEPTH} levels deep")]
    SubflowTooDeep,
    #[error("random choice needs 1 to {MAX_RANDOM_CHOICE_ITEMS} comma-separated items")]
    InvalidRandomChoices,
    #[error("break loop can only be used inside a repeat or for-each loop")]
    BreakOutsideLoop,
    #[error("next iteration can only be used inside a repeat or for-each loop")]
    ContinueOutsideLoop,
    #[error("return can only be used inside a reusable subflow")]
    ReturnOutsideSubflow,
    #[error("list separator must be 1 to 16 characters")]
    InvalidSeparator,
    #[error("native for-each item and index locals must use different names")]
    DuplicateNativeForEachLocal,
    #[error("cooldown duration must be between 1 and {MAX_COOLDOWN_SECONDS} seconds")]
    InvalidCooldown(i64),
    #[error("parallel needs 2 to {MAX_PARALLEL_ACTIONS} independent outbound actions")]
    InvalidParallelActions,
    #[error("retry and timeout need exactly one safe outbound action")]
    InvalidWrappedAction,
    #[error("retry attempts must be between 1 and {MAX_FLOW_RETRY_ATTEMPTS}")]
    InvalidFlowRetryAttempts,
    #[error("retry backoff must be between 1 and {MAX_FLOW_RETRY_BACKOFF_SECONDS} seconds")]
    InvalidFlowRetryBackoff,
    #[error("action timeout must be between 1 and {MAX_FLOW_TIMEOUT_SECONDS} seconds")]
    InvalidFlowTimeout,
    #[error("debounce must use a persistent scope")]
    DebounceMustBePersistent,
    #[error("variable TTL must be between 1 and {MAX_VARIABLE_TTL_SECONDS} seconds")]
    InvalidVariableTtl(i64),
    #[error("HTTP request URL {0}")]
    InvalidHttpUrl(&'static str),
    #[error("invalid HTTP header: {0}")]
    InvalidHttpHeader(String),
    #[error("invalid HTTP query parameter: {0}")]
    InvalidHttpQuery(String),
    #[error("an HTTP request can use either a text body or a JSON body, not both")]
    ConflictingHttpBodies,
    #[error("HTTP response status `{0}` must be between 200 and 599")]
    InvalidWebhookStatus(u16),
}

/// A slash command to register on Discord.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SlashCommandSpec {
    pub name: String,
    pub description: String,
    pub options: Vec<CommandOption>,
    pub subcommands: Vec<SlashSubcommandSpec>,
    pub groups: Vec<SlashSubcommandGroupSpec>,
    pub default_permission: CommandPermission,
    pub availability: CommandAvailability,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SlashSubcommandSpec {
    pub name: String,
    pub description: String,
    pub options: Vec<CommandOption>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SlashSubcommandGroupSpec {
    pub name: String,
    pub description: String,
    pub subcommands: Vec<SlashSubcommandSpec>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ContextCommandKind {
    User,
    Message,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ContextCommandSpec {
    pub name: String,
    pub kind: ContextCommandKind,
    pub default_permission: CommandPermission,
    pub availability: CommandAvailability,
}

/// A scheduled trigger to tick periodically while the bot is online.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct ScheduleSpec {
    pub interval: u32,
    pub unit: ScheduleUnit,
}

/// A one-shot scheduled trigger expressed as a UTC Unix timestamp in seconds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct AtTimeSpec {
    pub timestamp: i64,
}

/// An incoming HTTP webhook endpoint exposed for a bot.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WebhookSpec {
    pub name: String,
    pub signature_algorithm: WebhookSignatureAlgorithm,
    pub signature_header: String,
    pub timestamp_header: String,
}

impl ScheduleSpec {
    /// Duration between runs in seconds.
    #[must_use]
    pub fn seconds(self) -> u64 {
        let mult: u64 = match self.unit {
            ScheduleUnit::Minutes => 60,
            ScheduleUnit::Hours => 3_600,
            ScheduleUnit::Days => 86_400,
        };
        u64::from(self.interval) * mult
    }
}

/// What the gateway connection must subscribe to for a program to work.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct GatewayNeeds {
    /// Member join, leave, and update events (privileged `GUILD_MEMBERS` intent).
    pub members: bool,
    /// Message content triggers (privileged `MESSAGE_CONTENT` intent).
    pub messages: bool,
    /// Non-content message events like message delete (`GUILD_MESSAGES` intent).
    pub message_events: bool,
    /// Message reaction add and remove events (`GUILD_MESSAGE_REACTIONS` intent).
    pub reactions: bool,
    /// Ban add and remove events (`GUILD_MODERATION` intent).
    pub moderation: bool,
    /// Invite create events (`GUILD_INVITES` intent).
    pub invites: bool,
    /// Voice state update events (`GUILD_VOICE_STATES` intent).
    pub voice_states: bool,
    /// AutoMod execution events (`AUTO_MODERATION_EXECUTION` intent).
    pub automod: bool,
    /// Poll vote add events (`GUILD_MESSAGE_POLLS` intent).
    pub polls: bool,
    /// Server scheduled-event lifecycle events (`GUILD_SCHEDULED_EVENTS` intent).
    pub scheduled_events: bool,
    /// Channel webhook update events (`GUILD_WEBHOOKS` intent).
    pub webhooks: bool,
    /// Server custom emoji and sticker update events (`GUILD_EMOJIS_AND_STICKERS` intent).
    pub expressions: bool,
}

/// A checked statement: IDs parsed, names validated.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Step {
    Reply {
        message: CompiledMessage,
        ephemeral: bool,
    },
    DeferInteraction {
        ephemeral: bool,
    },
    FollowupInteraction {
        message: CompiledMessage,
        ephemeral: bool,
    },
    SendMessage {
        channel_id: String,
        message: CompiledMessage,
        reply_to_message_id: Option<String>,
    },
    SendTemporaryMessage {
        channel_id: String,
        message: CompiledMessage,
        delete_after_seconds: u32,
    },
    TransferMessage {
        kind: MessageTransferKind,
        source_channel_id: String,
        message_id: String,
        destination_channel_id: String,
    },
    UpdateMessage {
        message: CompiledMessage,
    },
    EditOriginalInteractionResponse {
        message: CompiledMessage,
    },
    DeleteOriginalInteractionResponse,
    ShowModal {
        id: String,
        title: String,
        inputs: Vec<CompiledModalInput>,
    },
    CreateThreadFromMessage {
        name: String,
        auto_archive_minutes: Option<u16>,
    },
    CreateThread {
        channel_id: String,
        name: String,
        private: bool,
        auto_archive_minutes: Option<u16>,
    },
    CreateChannel {
        name: String,
        kind: GuildChannelKind,
        category_id: Option<String>,
        topic: Option<String>,
        slowmode_seconds: Option<u16>,
    },
    DeleteChannel {
        channel_id: String,
        reason: Option<String>,
    },
    SetChannelPermission {
        channel_id: String,
        target_kind: PermissionTargetKind,
        target_id: String,
        preset: ChannelPermissionPreset,
    },
    UpdateThread {
        thread_id: String,
        name: Option<String>,
        archived: Option<bool>,
        locked: Option<bool>,
    },
    CreateForumPost {
        channel_id: String,
        title: String,
        content: Option<String>,
        embeds: Vec<CompiledEmbed>,
    },
    JoinThread {
        thread_id: String,
    },
    AddThreadMember {
        thread_id: String,
        member_id: String,
    },
    RemoveThreadMember {
        thread_id: String,
        member_id: String,
    },
    PinMessage {
        channel_id: String,
        message_id: String,
    },
    UnpinMessage {
        channel_id: String,
        message_id: String,
    },
    PublishMessage {
        channel_id: String,
        message_id: String,
    },
    BulkDeleteMessages {
        channel_id: String,
        count: u8,
    },
    AddRole(String),
    RemoveRole(String),
    Timeout {
        member_id: String,
        seconds: u32,
        reason: Option<String>,
    },
    Kick {
        member_id: String,
        reason: Option<String>,
    },
    Ban {
        member_id: String,
        reason: Option<String>,
    },
    Unban {
        user_id: String,
        reason: Option<String>,
    },
    RemoveTimeout {
        member_id: String,
        reason: Option<String>,
    },
    SetNickname {
        member_id: String,
        nickname: Option<String>,
        reason: Option<String>,
    },
    ModerateVoice {
        member_id: String,
        action: VoiceModAction,
        channel_id: Option<String>,
        reason: Option<String>,
    },
    SetMemberRole {
        action: RoleChangeAction,
        member_id: String,
        role_id: String,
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
        role_id: String,
        name: String,
        color: Option<u32>,
        hoist: bool,
        mentionable: bool,
        reason: Option<String>,
    },
    SetRolePosition {
        role_id: String,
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
        channel_id: Option<String>,
        clear_channel: bool,
        reason: Option<String>,
    },
    UpdateGuildRulesChannel {
        channel_id: Option<String>,
        clear_channel: bool,
        reason: Option<String>,
    },
    UpdateGuildPublicUpdatesChannel {
        channel_id: Option<String>,
        clear_channel: bool,
        reason: Option<String>,
    },
    UpdateGuildSystemChannel {
        channel_id: Option<String>,
        clear_channel: bool,
        reason: Option<String>,
    },
    DeleteRole {
        role_id: String,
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
        sticker_id: String,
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
        emoji_id: String,
        reason: Option<String>,
    },
    UpdateGuildEmoji {
        emoji_id: String,
        name: String,
        reason: Option<String>,
    },
    DeleteGuildSticker {
        sticker_id: String,
        reason: Option<String>,
    },
    CreateAutoModRule {
        name: String,
        keywords: Vec<String>,
        custom_message: Option<String>,
        alert_channel_id: Option<String>,
        reason: Option<String>,
    },
    UpdateAutoModRule {
        rule_id: String,
        name: String,
        enabled: bool,
        reason: Option<String>,
    },
    DeleteAutoModRule {
        rule_id: String,
        reason: Option<String>,
    },
    DeleteMessage,
    DeleteMessageById {
        channel_id: String,
        message_id: String,
        reason: Option<String>,
    },
    EditMessage {
        channel_id: String,
        message_id: String,
        message: CompiledMessage,
    },
    ClearReactions {
        channel_id: String,
        message_id: String,
        emoji: Option<EmojiRef>,
    },
    RemoveUserReaction {
        channel_id: String,
        message_id: String,
        user_id: String,
        emoji: EmojiRef,
    },
    EndPoll {
        channel_id: String,
        message_id: String,
    },
    CreateInvite {
        channel_id: String,
        max_age_seconds: u32,
        max_uses: u16,
        temporary: bool,
        reason: Option<String>,
    },
    DeleteInvite {
        code: String,
        reason: Option<String>,
    },
    CreateScheduledEvent {
        name: String,
        description: Option<String>,
        starts_in_minutes: u32,
        starts_at: Option<String>,
        duration_minutes: u32,
        location: String,
        reason: Option<String>,
    },
    UpdateScheduledEvent {
        event_id: String,
        name: String,
        description: Option<String>,
        reason: Option<String>,
    },
    DeleteScheduledEvent {
        event_id: String,
        reason: Option<String>,
    },
    CreateWebhook {
        channel_id: String,
        name: String,
        reason: Option<String>,
    },
    UpdateWebhook {
        webhook_id: String,
        name: String,
        channel_id: Option<String>,
        reason: Option<String>,
    },
    ExecuteWebhook {
        webhook_id: String,
        thread_id: Option<String>,
        username: Option<String>,
        avatar_url: Option<String>,
        message: CompiledMessage,
    },
    DeleteWebhook {
        webhook_id: String,
        reason: Option<String>,
    },
    CreateStageInstance {
        channel_id: String,
        topic: String,
        reason: Option<String>,
    },
    UpdateStageInstance {
        channel_id: String,
        topic: String,
        reason: Option<String>,
    },
    DeleteStageInstance {
        channel_id: String,
        reason: Option<String>,
    },
    UpdateChannel {
        channel_id: String,
        name: Option<String>,
        topic: Option<String>,
        slowmode_seconds: Option<u16>,
        reason: Option<String>,
    },
    TriggerTyping {
        channel_id: String,
    },
    DirectMessage {
        member_id: String,
        content: String,
    },
    React(EmojiRef),
    DebugLog {
        message: String,
    },
    TraceBranch {
        label: String,
    },
    MeasureDuration {
        label: String,
        steps: Vec<Step>,
    },
    IncrementMetric {
        name: String,
        by: Calc,
    },
    Sample {
        rate_percent: u8,
        steps: Vec<Step>,
    },
    NotifyOwner {
        message: String,
    },
    If {
        condition: Calc,
        then_steps: Vec<Step>,
        else_steps: Vec<Step>,
    },
    Assert {
        condition: Calc,
        message: Calc,
    },
    Throw {
        message: Calc,
    },
    TryCatch {
        try_steps: Vec<Step>,
        catch_steps: Vec<Step>,
        error_var: String,
    },
    Switch {
        value: Calc,
        cases: Vec<(Calc, Vec<Step>)>,
        default_steps: Vec<Step>,
    },
    Set {
        scope: Scope,
        name: String,
        value: Calc,
    },
    SetStored {
        scope: Scope,
        name: Calc,
        value: Calc,
    },
    SetWithTtl {
        scope: Scope,
        name: String,
        value: Calc,
        ttl_seconds: Calc,
    },
    Change {
        scope: Scope,
        name: String,
        by: Calc,
    },
    CompareAndSet {
        scope: Scope,
        name: String,
        expected: Calc,
        value: Calc,
        result_var: String,
    },
    Delete {
        scope: Scope,
        name: String,
    },
    AppendList {
        scope: Scope,
        name: String,
        item: Calc,
        unique: bool,
    },
    RemoveList {
        scope: Scope,
        name: String,
        item: Calc,
    },
    SetObjectField {
        scope: Scope,
        name: String,
        key: Calc,
        value: Calc,
    },
    Transaction(Vec<Step>),
    AcquireMutex {
        scope: Scope,
        name: String,
        ttl_seconds: Calc,
        result_var: String,
    },
    ReleaseMutex {
        scope: Scope,
        name: String,
        token: Calc,
    },
    SetScore {
        scope: Scope,
        name: String,
        participant: Calc,
        score: Calc,
    },
    ChangeScore {
        scope: Scope,
        name: String,
        participant: Calc,
        by: Calc,
    },
    ScheduleTask {
        timestamp: Calc,
        event_name: String,
        payload: Calc,
        result_scope: Scope,
        result_name: String,
    },
    CancelTask {
        task_id: Calc,
    },
    Wait(u32),
    WaitUntil(Calc),
    Subflow {
        parameters: Vec<String>,
        arguments: Vec<Calc>,
        steps: Vec<Step>,
    },
    EmitCustomEvent {
        name: String,
        payload: Calc,
    },
    Return(Option<Calc>),
    Stop,
    Repeat {
        count: Calc,
        index_var: Option<String>,
        body: Vec<Step>,
    },
    ForEach {
        list: Calc,
        separator: String,
        item_var: String,
        body: Vec<Step>,
    },
    ForEachValue {
        list: Calc,
        item_var: String,
        index_var: Option<String>,
        body: Vec<Step>,
    },
    Break,
    Continue,
    Cooldown {
        scope: Scope,
        key: String,
        seconds: Calc,
        on_cooldown: Vec<Step>,
    },
    Parallel(Vec<Step>),
    Retry {
        attempts: u8,
        backoff_seconds: u8,
        action: Box<Step>,
    },
    ActionTimeout {
        seconds: u8,
        action: Box<Step>,
    },
    Debounce {
        scope: Scope,
        key: String,
        seconds: Calc,
        event_name: String,
        payload: Calc,
    },
    HttpRequest {
        method: HttpMethod,
        url: String,
        query: Vec<(String, String)>,
        headers: Vec<(String, String)>,
        auth: Option<HttpAuth>,
        retry: Option<HttpRetryPolicy>,
        timeout_seconds: Option<u8>,
        pagination: Option<HttpPagination>,
        body: Option<HttpBody>,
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
        body: Option<HttpBody>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum HttpBody {
    Text(String),
    Json(Calc),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledMessage {
    pub(crate) content: Option<String>,
    pub(crate) embeds: Vec<CompiledEmbed>,
    pub(crate) components: Vec<CompiledComponentRow>,
    pub(crate) poll: Option<CompiledPoll>,
    pub(crate) attachments: Vec<CompiledAttachment>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledPoll {
    pub(crate) question: String,
    pub(crate) answers: Vec<CompiledPollAnswer>,
    pub(crate) duration_hours: u32,
    pub(crate) allow_multiselect: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledPollAnswer {
    pub(crate) text: String,
    pub(crate) emoji: Option<EmojiRef>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledAttachment {
    pub(crate) filename: String,
    pub(crate) content: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledModalInput {
    pub(crate) id: String,
    pub(crate) label: String,
    pub(crate) style: TextInputStyle,
    pub(crate) placeholder: Option<String>,
    pub(crate) required: bool,
    pub(crate) min_length: Option<u16>,
    pub(crate) max_length: Option<u16>,
    pub(crate) value: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledEmbed {
    pub(crate) title: Option<String>,
    pub(crate) url: Option<String>,
    pub(crate) description: Option<String>,
    pub(crate) color: Option<u32>,
    pub(crate) author: Option<CompiledEmbedAuthor>,
    pub(crate) footer: Option<CompiledEmbedFooter>,
    pub(crate) thumbnail_url: Option<String>,
    pub(crate) image_url: Option<String>,
    pub(crate) fields: Vec<CompiledEmbedField>,
    pub(crate) timestamp: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledEmbedAuthor {
    pub(crate) name: String,
    pub(crate) url: Option<String>,
    pub(crate) icon_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledEmbedFooter {
    pub(crate) text: String,
    pub(crate) icon_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledEmbedField {
    pub(crate) name: String,
    pub(crate) value: String,
    pub(crate) inline: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum CompiledComponentRow {
    Buttons(Vec<CompiledButton>),
    SelectMenu {
        id: String,
        placeholder: Option<String>,
        min_values: u8,
        max_values: u8,
        disabled: bool,
        options: Vec<CompiledSelectOption>,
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
pub(crate) enum CompiledButton {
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
pub(crate) struct CompiledSelectOption {
    pub(crate) label: String,
    pub(crate) value: String,
    pub(crate) description: Option<String>,
    pub(crate) emoji: Option<EmojiRef>,
    pub(crate) default: bool,
}

/// A checked expression.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Calc {
    Null,
    EmptyList,
    EmptyObject,
    Text(String),
    Number(i64),
    Decimal(String),
    Bool(bool),
    Variable(Scope, String),
    VariableDefault(Scope, String, Box<Calc>),
    VariableKeys(Scope, String),
    StoredVariable(Scope, Box<Calc>),
    Score(Scope, String, Box<Calc>),
    Scoreboard(Scope, String, u16),
    Option(String),
    Selected,
    ModalField(String),
    MemberRoles,
    MessageAttachmentUrls,
    MessageEmbeds,
    Target(TargetField),
    CustomEventPayload(Box<Calc>),
    CreatedTaskId,
    WebhookPayload(Box<Calc>),
    WebhookHeader(Box<Calc>),
    Mention(MentionKind, Box<Calc>),
    MessageLink(Box<Calc>, Box<Calc>, Box<Calc>),
    Random(Box<Calc>, Box<Calc>),
    GenerateUuid,
    Math(MathOp, Box<Calc>, Box<Calc>),
    NumberUnary(NumberUnaryOp, Box<Calc>),
    NumberBinary(NumberBinaryOp, Box<Calc>, Box<Calc>),
    Clamp(Box<Calc>, Box<Calc>, Box<Calc>),
    MapRange(Box<Calc>, Box<Calc>, Box<Calc>, Box<Calc>, Box<Calc>),
    RandomDecimal(Box<Calc>, Box<Calc>),
    IsEven(Box<Calc>),
    IsOdd(Box<Calc>),
    IsNumber(Box<Calc>),
    IsDiscordId(Box<Calc>),
    IsEmail(Box<Calc>),
    IsUrl(Box<Calc>),
    Between {
        value: Box<Calc>,
        min: Box<Calc>,
        max: Box<Calc>,
        inclusive: bool,
    },
    Compare(CompareOp, Box<Calc>, Box<Calc>),
    RegexMatches(Box<Calc>, Box<Calc>),
    RegexFindFirst(Box<Calc>, Box<Calc>),
    RegexFindAll(Box<Calc>, Box<Calc>),
    RegexReplace(Box<Calc>, Box<Calc>, Box<Calc>),
    RegexNamedGroup(Box<Calc>, Box<Calc>, Box<Calc>),
    RegexIsValid(Box<Calc>),
    And(Box<Calc>, Box<Calc>),
    Or(Box<Calc>, Box<Calc>),
    Xor(Box<Calc>, Box<Calc>),
    Not(Box<Calc>),
    HasRole(u64),
    HasAnyRole(Box<Calc>),
    HasAllRoles(Box<Calc>),
    HasPermission(CommandPermission),
    MemberIsTimedOut,
    UserAccountAge,
    MemberJoinAge,
    TextOp(TextTransformOp, Box<Calc>),
    TextReplace(Box<Calc>, Box<Calc>, Box<Calc>),
    TextReplaceFirst(Box<Calc>, Box<Calc>, Box<Calc>),
    TextSubstring(Box<Calc>, Box<Calc>, Box<Calc>),
    TextCharAt(Box<Calc>, Box<Calc>),
    TextIndexOf(Box<Calc>, Box<Calc>),
    TextTruncate(Box<Calc>, Box<Calc>, String),
    TextPad {
        text: Box<Calc>,
        length: Box<Calc>,
        fill: Box<Calc>,
        end: bool,
    },
    TextRepeat(Box<Calc>, Box<Calc>),
    ParseNumber {
        value: Box<Calc>,
        integer: bool,
    },
    FormatNumber(Box<Calc>, Box<Calc>),
    ParseBoolean(Box<Calc>),
    SplitText {
        text: Box<Calc>,
        separator: String,
    },
    JoinList {
        list: Box<Calc>,
        separator: String,
    },
    CsvParse(Box<Calc>),
    CsvStringify(Box<Calc>),
    ListFirst(Box<Calc>),
    ListLast(Box<Calc>),
    ListSlice(Box<Calc>, Box<Calc>, Box<Calc>),
    ListReverse(Box<Calc>),
    ListSort(Box<Calc>),
    ListShuffle(Box<Calc>),
    ListUnique(Box<Calc>),
    ListFilterEmpty(Box<Calc>),
    ListLengthNative(Box<Calc>),
    ListContainsValue(Box<Calc>, Box<Calc>),
    ListCountValue(Box<Calc>, Box<Calc>),
    ListIndexOf(Box<Calc>, Box<Calc>),
    ListSet(Box<Calc>, Box<Calc>, Box<Calc>),
    ListAppendNative(Box<Calc>, Box<Calc>),
    ListConcat(Box<Calc>, Box<Calc>),
    ListRemoveValue(Box<Calc>, Box<Calc>),
    ListRemoveAt(Box<Calc>, Box<Calc>),
    JsonParse(Box<Calc>),
    JsonStringify(Box<Calc>),
    JsonPath(Box<Calc>, Box<Calc>),
    ObjectCreate(Box<Calc>, Box<Calc>),
    ObjectGet(Box<Calc>, Box<Calc>),
    ObjectHasKey(Box<Calc>, Box<Calc>),
    ObjectSet(Box<Calc>, Box<Calc>, Box<Calc>),
    ObjectRemove(Box<Calc>, Box<Calc>),
    ObjectKeys(Box<Calc>),
    ObjectValues(Box<Calc>),
    ObjectEntries(Box<Calc>),
    ObjectMerge(Box<Calc>, Box<Calc>),
    RandomChoice(String),
    RandomChoiceWeighted(Box<Calc>, Box<Calc>),
    DiscordTimestamp(Box<Calc>, TimestampStyle),
    DateNow,
    DateParseIso(Box<Calc>),
    DateFromParts(
        Box<Calc>,
        Box<Calc>,
        Box<Calc>,
        Box<Calc>,
        Box<Calc>,
        Box<Calc>,
    ),
    DateFromPartsTimezone(
        Box<Calc>,
        Box<Calc>,
        Box<Calc>,
        Box<Calc>,
        Box<Calc>,
        Box<Calc>,
        Box<Calc>,
    ),
    DateAdd(Box<Calc>, Box<Calc>, DateUnit),
    DateDifference(Box<Calc>, Box<Calc>, DateUnit),
    DatePart(Box<Calc>, DatePart),
    DatePartTimezone(Box<Calc>, Box<Calc>, DatePart),
    DateFormat(Box<Calc>, DateFormat),
    DateFormatOffset(Box<Calc>, Box<Calc>, DateFormat),
    DateFormatTimezone(Box<Calc>, Box<Calc>, DateFormat),
    DateBoundary(Box<Calc>, bool),
    DateBoundaryTimezone(Box<Calc>, Box<Calc>, bool),
    DiscordTimestampAt(Box<Calc>, TimestampStyle),
    Ternary(Box<Calc>, Box<Calc>, Box<Calc>),
    VarExists(Scope, String),
    IsEmpty(Box<Calc>),
    IsDefined(Box<Calc>),
    ValueType(Box<Calc>),
    ValueLength(Box<Calc>),
    SameType(Box<Calc>, Box<Calc>),
    TextConcat(Box<Calc>, Box<Calc>),
    Coalesce(Box<Calc>, Box<Calc>),
    ListLength {
        list: Box<Calc>,
        separator: String,
    },
    ListGet {
        list: Box<Calc>,
        separator: String,
        index: Box<Calc>,
    },
    ListContains {
        list: Box<Calc>,
        separator: String,
        item: Box<Calc>,
        case_sensitive: bool,
    },
    ListAppend {
        list: Box<Calc>,
        separator: String,
        item: Box<Calc>,
        unique: bool,
    },
    ListRemove {
        list: Box<Calc>,
        separator: String,
        item: Box<Calc>,
        case_sensitive: bool,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledHandler {
    pub(crate) label: String,
    pub(crate) steps: Vec<Step>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct MessageMatcher {
    /// Lowercased when the match is case insensitive.
    pub(crate) pattern: String,
    pub(crate) case_sensitive: bool,
    pub(crate) handler: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ReactionMatcher {
    pub(crate) emoji: Option<EmojiRef>,
    pub(crate) message_id: Option<u64>,
    pub(crate) handler: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct AutoModMatcher {
    pub(crate) rule_id: Option<u64>,
    pub(crate) handler: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct ScheduleEntry {
    pub(crate) spec: ScheduleSpec,
    pub(crate) handler: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct AtTimeEntry {
    pub(crate) spec: AtTimeSpec,
    pub(crate) handler: usize,
}

/// A program whose every value has been checked against Discord's limits.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct CompiledProgram {
    pub(crate) handlers: Vec<CompiledHandler>,
    pub(crate) commands: Vec<SlashCommandSpec>,
    pub(crate) context_commands: Vec<ContextCommandSpec>,
    pub(crate) slash: HashMap<String, usize>,
    pub(crate) subcommands: HashMap<(String, Option<String>, String), usize>,
    pub(crate) user_commands: HashMap<String, usize>,
    pub(crate) message_commands: HashMap<String, usize>,
    pub(crate) modals: HashMap<String, usize>,
    pub(crate) member_join: Vec<usize>,
    pub(crate) member_leave: Vec<usize>,
    pub(crate) member_update: Vec<usize>,
    pub(crate) member_ban: Vec<usize>,
    pub(crate) member_unban: Vec<usize>,
    pub(crate) messages: Vec<MessageMatcher>,
    pub(crate) message_create: Vec<usize>,
    pub(crate) message_edit: Vec<usize>,
    pub(crate) message_delete: Vec<usize>,
    pub(crate) reaction_add: Vec<ReactionMatcher>,
    pub(crate) reaction_remove: Vec<ReactionMatcher>,
    pub(crate) thread_create: Vec<usize>,
    pub(crate) channel_create: Vec<usize>,
    pub(crate) channel_update: Vec<usize>,
    pub(crate) channel_delete: Vec<usize>,
    pub(crate) role_create: Vec<usize>,
    pub(crate) role_update: Vec<usize>,
    pub(crate) role_delete: Vec<usize>,
    pub(crate) invite_create: Vec<usize>,
    pub(crate) invite_delete: Vec<usize>,
    pub(crate) scheduled_events: HashMap<ScheduledEventKind, Vec<usize>>,
    pub(crate) audit_log_entry_create: Vec<usize>,
    pub(crate) stage_instances: HashMap<StageEventKind, Vec<usize>>,
    pub(crate) webhooks_update: Vec<usize>,
    pub(crate) guild_expressions_update: HashMap<ExpressionEventKind, Vec<usize>>,
    pub(crate) automod_execution: Vec<AutoModMatcher>,
    pub(crate) poll_vote_add: Vec<usize>,
    pub(crate) poll_vote_remove: Vec<usize>,
    pub(crate) voice_state_update: Vec<usize>,
    pub(crate) buttons: HashMap<String, usize>,
    pub(crate) selects: HashMap<String, usize>,
    pub(crate) schedules: Vec<ScheduleEntry>,
    pub(crate) at_times: Vec<AtTimeEntry>,
    pub(crate) custom_events: HashMap<String, Vec<usize>>,
    pub(crate) webhooks: HashMap<String, usize>,
    pub(crate) webhook_specs: Vec<WebhookSpec>,
    /// Whether this program can enqueue a durable dynamic task.
    pub(crate) dynamic_tasks: bool,
    /// Member and server variables the program reads or writes.
    pub(crate) saved: BTreeSet<(Scope, String)>,
}

impl CompiledProgram {
    /// Slash commands to register, in the order they appear in the program.
    #[must_use]
    pub fn commands(&self) -> &[SlashCommandSpec] {
        &self.commands
    }

    /// Context menu commands (user and message) to register, in program order.
    #[must_use]
    pub fn context_commands(&self) -> &[ContextCommandSpec] {
        &self.context_commands
    }

    /// Find autocomplete suggestions configured for an option on a slash command or subcommand.
    #[must_use]
    pub fn autocomplete_choices(
        &self,
        command: &str,
        group: Option<&str>,
        subcommand: Option<&str>,
        option_name: &str,
    ) -> &[String] {
        let Some(cmd) = self.commands.iter().find(|spec| spec.name == command) else {
            return &[];
        };
        let options = match (group, subcommand) {
            (None, None) => cmd.options.as_slice(),
            (None, Some(sub)) => cmd
                .subcommands
                .iter()
                .find(|item| item.name == sub)
                .map_or(&[][..], |item| item.options.as_slice()),
            (Some(grp), Some(sub)) => cmd
                .groups
                .iter()
                .find(|item| item.name == grp)
                .and_then(|item| item.subcommands.iter().find(|entry| entry.name == sub))
                .map_or(&[][..], |entry| entry.options.as_slice()),
            (Some(_), None) => &[],
        };
        options
            .iter()
            .find(|option| option.name == option_name)
            .map_or(&[][..], |option| option.autocomplete.as_slice())
    }

    /// Distinct scheduled intervals needed by the program, in handler order.
    #[must_use]
    pub fn schedules(&self) -> Vec<ScheduleSpec> {
        let mut distinct = Vec::new();
        for entry in &self.schedules {
            if !distinct.contains(&entry.spec) {
                distinct.push(entry.spec);
            }
        }
        distinct
    }

    /// Distinct one-shot timestamps needed by the program, in handler order.
    #[must_use]
    pub fn at_times(&self) -> Vec<AtTimeSpec> {
        let mut distinct = Vec::new();
        for entry in &self.at_times {
            if !distinct.contains(&entry.spec) {
                distinct.push(entry.spec);
            }
        }
        distinct
    }

    /// Whether the runtime must keep its durable-task scheduler alive.
    #[must_use]
    pub const fn uses_dynamic_tasks(&self) -> bool {
        self.dynamic_tasks
    }

    /// Incoming HTTP webhook endpoints exposed by this program, in handler order.
    #[must_use]
    pub fn webhooks(&self) -> &[WebhookSpec] {
        &self.webhook_specs
    }

    /// Look up one incoming webhook endpoint by its slug name.
    #[must_use]
    pub fn webhook(&self, name: &str) -> Option<&WebhookSpec> {
        self.webhook_specs.iter().find(|spec| spec.name == name)
    }

    #[must_use]
    pub fn gateway_needs(&self) -> GatewayNeeds {
        GatewayNeeds {
            members: !self.member_join.is_empty()
                || !self.member_leave.is_empty()
                || !self.member_update.is_empty(),
            messages: !self.messages.is_empty()
                || !self.message_create.is_empty()
                || !self.message_edit.is_empty(),
            message_events: !self.message_delete.is_empty(),
            reactions: !self.reaction_add.is_empty() || !self.reaction_remove.is_empty(),
            moderation: !self.member_ban.is_empty()
                || !self.member_unban.is_empty()
                || !self.audit_log_entry_create.is_empty(),
            invites: !self.invite_create.is_empty() || !self.invite_delete.is_empty(),
            scheduled_events: !self.scheduled_events.is_empty(),
            voice_states: !self.voice_state_update.is_empty(),
            automod: !self.automod_execution.is_empty(),
            polls: !self.poll_vote_add.is_empty() || !self.poll_vote_remove.is_empty(),
            webhooks: !self.webhooks_update.is_empty(),
            expressions: !self.guild_expressions_update.is_empty(),
        }
    }

    /// Whether some handler reads or writes member or server variables, which
    /// the runtime then loads before running it.
    #[must_use]
    pub fn uses_saved_variables(&self) -> bool {
        !self.saved.is_empty()
    }

    /// Distinct member and server variables, which plans may cap.
    #[must_use]
    pub fn saved_variable_count(&self) -> usize {
        self.saved.len()
    }
}

#[derive(Clone, Copy)]
enum TriggerKind {
    Slash,
    SlashWithoutGuild,
    SlashSubcommand,
    UserCommand,
    UserCommandWithoutGuild,
    MessageCommand,
    MessageCommandWithoutGuild,
    ModalSubmit,
    MemberJoin,
    MemberLeave,
    MemberUpdate,
    MemberBan,
    MemberUnban,
    Message,
    MessageCreate,
    MessageEdit,
    MessageDelete,
    ReactionAdd,
    ReactionRemove,
    ThreadCreate,
    ChannelCreate,
    ChannelUpdate,
    ChannelDelete,
    RoleCreate,
    RoleUpdate,
    RoleDelete,
    InviteCreate,
    InviteDelete,
    GuildScheduledEvent,
    AuditLogEntryCreate,
    StageInstanceEvent,
    WebhooksUpdate,
    GuildExpressionsUpdate,
    AutoModExecution,
    PollVoteAdd,
    PollVoteRemove,
    VoiceStateUpdate,
    ButtonClick,
    SelectMenu,
    Schedule,
    AtTime,
    CustomEvent,
    WebhookReceived,
    SubflowStandalone,
}

impl TriggerKind {
    const fn name(self) -> &'static str {
        match self {
            Self::Slash | Self::SlashWithoutGuild | Self::SlashSubcommand => "slash command",
            Self::UserCommand | Self::UserCommandWithoutGuild => "user menu command",
            Self::MessageCommand | Self::MessageCommandWithoutGuild => "message menu command",
            Self::ModalSubmit => "modal submit",
            Self::MemberJoin => "member join",
            Self::MemberLeave => "member leave",
            Self::MemberUpdate => "member update",
            Self::MemberBan => "member ban",
            Self::MemberUnban => "member unban",
            Self::Message => "message contains",
            Self::MessageCreate => "message created",
            Self::MessageEdit => "message edited",
            Self::MessageDelete => "message deleted",
            Self::ReactionAdd => "reaction added",
            Self::ReactionRemove => "reaction removed",
            Self::ThreadCreate => "thread created",
            Self::ChannelCreate => "channel created",
            Self::ChannelUpdate => "channel updated",
            Self::ChannelDelete => "channel deleted",
            Self::RoleCreate => "role created",
            Self::RoleUpdate => "role updated",
            Self::RoleDelete => "role deleted",
            Self::InviteCreate => "invite created",
            Self::InviteDelete => "invite deleted",
            Self::GuildScheduledEvent => "scheduled event changed",
            Self::AuditLogEntryCreate => "audit log entry created",
            Self::StageInstanceEvent => "stage instance changed",
            Self::WebhooksUpdate => "webhooks updated",
            Self::GuildExpressionsUpdate => "server expressions updated",
            Self::AutoModExecution => "AutoMod execution",
            Self::PollVoteAdd => "poll vote added",
            Self::PollVoteRemove => "poll vote removed",
            Self::VoiceStateUpdate => "voice state update",
            Self::ButtonClick => "button click",
            Self::SelectMenu => "select menu",
            Self::Schedule => "scheduled task",
            Self::AtTime => "scheduled task",
            Self::CustomEvent => "custom event",
            Self::WebhookReceived => "incoming webhook",
            Self::SubflowStandalone => "subflow",
        }
    }

    const fn is_interaction(self) -> bool {
        matches!(
            self,
            Self::Slash
                | Self::SlashWithoutGuild
                | Self::SlashSubcommand
                | Self::UserCommand
                | Self::UserCommandWithoutGuild
                | Self::MessageCommand
                | Self::MessageCommandWithoutGuild
                | Self::ModalSubmit
                | Self::ButtonClick
                | Self::SelectMenu
                | Self::SubflowStandalone
        )
    }

    const fn is_component(self) -> bool {
        matches!(
            self,
            Self::ButtonClick | Self::SelectMenu | Self::SubflowStandalone
        )
    }

    const fn can_open_modal(self) -> bool {
        (self.is_interaction() && !matches!(self, Self::ModalSubmit))
            || matches!(self, Self::SubflowStandalone)
    }

    const fn has_message(self) -> bool {
        matches!(
            self,
            Self::Message
                | Self::MessageCreate
                | Self::MessageEdit
                | Self::MessageCommand
                | Self::MessageCommandWithoutGuild
                | Self::ReactionAdd
                | Self::ReactionRemove
                | Self::SubflowStandalone
        )
    }

    const fn has_member(self) -> bool {
        !matches!(
            self,
            Self::MemberLeave
                | Self::MemberUnban
                | Self::MessageDelete
                | Self::ChannelCreate
                | Self::ChannelUpdate
                | Self::ChannelDelete
                | Self::RoleCreate
                | Self::RoleUpdate
                | Self::RoleDelete
                | Self::InviteDelete
                | Self::AuditLogEntryCreate
                | Self::StageInstanceEvent
                | Self::WebhooksUpdate
                | Self::GuildExpressionsUpdate
                | Self::Schedule
                | Self::AtTime
                | Self::WebhookReceived
        )
    }

    const fn has_guild(self) -> bool {
        !matches!(
            self,
            Self::SlashWithoutGuild
                | Self::UserCommandWithoutGuild
                | Self::MessageCommandWithoutGuild
                | Self::Schedule
                | Self::AtTime
                | Self::WebhookReceived
        )
    }

    const fn is_command_without_guild(self) -> bool {
        matches!(
            self,
            Self::SlashWithoutGuild
                | Self::UserCommandWithoutGuild
                | Self::MessageCommandWithoutGuild
        )
    }

    const fn supports_variable_scope(self, scope: Scope) -> bool {
        match scope {
            Scope::Local => true,
            Scope::Bot => !matches!(self, Self::Schedule | Self::AtTime),
            Scope::Guild
            | Scope::Server
            | Scope::Channel
            | Scope::Member
            | Scope::User
            | Scope::Message => self.has_guild(),
        }
    }

    const fn supports_interaction_permissions(self) -> bool {
        matches!(
            self,
            Self::Slash
                | Self::SlashSubcommand
                | Self::UserCommand
                | Self::MessageCommand
                | Self::ButtonClick
                | Self::SelectMenu
                | Self::ModalSubmit
                | Self::SubflowStandalone
        )
    }
}

impl Program {
    /// Check the program and turn it into its executable form.
    ///
    /// # Errors
    ///
    /// Returns the first rule the program breaks: a Discord limit, a malformed
    /// ID, emoji or variable name, or a step that cannot run with its trigger.
    pub fn compile(&self) -> Result<CompiledProgram, CompileError> {
        self.compile_diagnosed().map_err(|failure| failure.error)
    }

    /// Check the program and return both the error and the block path when invalid.
    ///
    /// # Errors
    ///
    /// Returns [`CompileFailure`] for the first broken rule.
    pub fn compile_diagnosed(&self) -> Result<CompiledProgram, CompileFailure> {
        if self.handlers.len() > MAX_HANDLERS {
            return Err(CompileFailure {
                error: CompileError::TooManyHandlers,
                location: Box::new(ErrorLocation::handler(MAX_HANDLERS)),
            });
        }
        if self.subflows.len() > MAX_SUBFLOWS {
            return Err(CompileFailure {
                error: CompileError::TooManySubflows,
                location: Box::new(ErrorLocation::subflow(MAX_SUBFLOWS)),
            });
        }

        let mut subflows: HashMap<&str, (usize, &Subflow)> =
            HashMap::with_capacity(self.subflows.len());
        for (index, subflow) in self.subflows.iter().enumerate() {
            check_name(&subflow.name).map_err(|reason| subflow_failure(index, reason))?;
            check_subflow_parameters(subflow).map_err(|reason| subflow_failure(index, reason))?;
            if subflow.actions.is_empty() {
                return Err(subflow_failure(
                    index,
                    HandlerError::EmptySubflow(subflow.name.clone()),
                ));
            }
            if subflows
                .insert(subflow.name.as_str(), (index, subflow))
                .is_some()
            {
                return Err(subflow_failure(
                    index,
                    HandlerError::DuplicateSubflow(subflow.name.clone()),
                ));
            }
        }

        let custom_event_names: HashSet<&str> = self
            .handlers
            .iter()
            .filter_map(|handler| match &handler.trigger {
                Trigger::CustomEvent { name } => Some(name.as_str()),
                _ => None,
            })
            .collect();

        for (index, subflow) in self.subflows.iter().enumerate() {
            let mut checker = Checker {
                handler: 0,
                subflow: Some(index),
                trigger: TriggerKind::SubflowStandalone,
                options: &[],
                subflows: &subflows,
                subflow_stack: vec![index],
                steps: 0,
                loop_depth: 0,
                can_show_modal: true,
                custom_event_names: &custom_event_names,
                saved: BTreeSet::new(),
                step_refs: Vec::new(),
                expr_path: Vec::new(),
                embed_loc: None,
                component_loc: None,
            };
            checker.block(&subflow.actions, 0)?;
        }

        let mut compiled = CompiledProgram::default();
        let mut overflow_schedule = None;
        for (index, handler) in self.handlers.iter().enumerate() {
            if matches!(
                handler.trigger,
                Trigger::Schedule { .. } | Trigger::AtTime { .. }
            ) && compiled.schedules.len() + compiled.at_times.len() == MAX_SCHEDULES
                && overflow_schedule.is_none()
            {
                overflow_schedule = Some(index);
            }
            compile_handler(
                &mut compiled,
                index,
                handler,
                &subflows,
                &custom_event_names,
            )?;
        }

        if compiled.commands.len() > MAX_COMMANDS {
            return Err(CompileFailure {
                error: CompileError::TooManyCommands,
                location: Box::new(ErrorLocation::handler(MAX_COMMANDS)),
            });
        }
        if compiled.user_commands.len() > MAX_CONTEXT_COMMANDS {
            return Err(CompileFailure {
                error: CompileError::TooManyContextCommands("user"),
                location: Box::new(ErrorLocation::handler(MAX_CONTEXT_COMMANDS)),
            });
        }
        if compiled.message_commands.len() > MAX_CONTEXT_COMMANDS {
            return Err(CompileFailure {
                error: CompileError::TooManyContextCommands("message"),
                location: Box::new(ErrorLocation::handler(MAX_CONTEXT_COMMANDS)),
            });
        }
        if compiled.schedules.len() + compiled.at_times.len() > MAX_SCHEDULES {
            return Err(CompileFailure {
                error: CompileError::TooManySchedules,
                location: Box::new(ErrorLocation::handler(
                    overflow_schedule.unwrap_or(MAX_SCHEDULES),
                )),
            });
        }
        if compiled.webhook_specs.len() > MAX_WEBHOOKS {
            return Err(CompileFailure {
                error: CompileError::TooManyWebhooks,
                location: Box::new(ErrorLocation::handler(MAX_WEBHOOKS)),
            });
        }
        for cmd in &compiled.commands {
            if slash_command_char_count(cmd) > MAX_COMMAND_TOTAL_LEN {
                let handler = compiled
                    .slash
                    .get(&cmd.name)
                    .copied()
                    .or_else(|| {
                        compiled
                            .subcommands
                            .iter()
                            .filter(|((name, _, _), _)| name == &cmd.name)
                            .map(|(_, &idx)| idx)
                            .min()
                    })
                    .unwrap_or(0);
                return Err(handler_failure(
                    handler,
                    None,
                    HandlerError::CommandTooLong(cmd.name.clone()),
                ));
            }
        }
        Ok(compiled)
    }
}

fn handler_failure(handler: usize, option: Option<usize>, reason: HandlerError) -> CompileFailure {
    CompileFailure {
        error: CompileError::Handler { handler, reason },
        location: Box::new(match option {
            Some(opt) => ErrorLocation::option(handler, opt),
            None => ErrorLocation::handler(handler),
        }),
    }
}

fn subflow_failure(subflow: usize, reason: HandlerError) -> CompileFailure {
    CompileFailure {
        error: CompileError::Subflow { subflow, reason },
        location: Box::new(ErrorLocation::subflow(subflow)),
    }
}

fn compile_handler(
    compiled: &mut CompiledProgram,
    index: usize,
    handler: &Handler,
    subflows: &HashMap<&str, (usize, &Subflow)>,
    custom_event_names: &HashSet<&str>,
) -> Result<(), CompileFailure> {
    let (kind, label, options) = compile_trigger(compiled, index, &handler.trigger)?;
    if handler.actions.is_empty() {
        return Err(handler_failure(index, None, HandlerError::NoActions));
    }
    let mut checker = Checker {
        handler: index,
        subflow: None,
        trigger: kind,
        options,
        subflows,
        subflow_stack: Vec::new(),
        steps: 0,
        loop_depth: 0,
        can_show_modal: kind.can_open_modal(),
        custom_event_names,
        saved: BTreeSet::new(),
        step_refs: Vec::new(),
        expr_path: Vec::new(),
        embed_loc: None,
        component_loc: None,
    };
    let steps = checker.block(&handler.actions, 0)?;
    compiled.dynamic_tasks |= steps_use_dynamic_tasks(&steps);
    compiled.saved.extend(checker.saved);
    compiled.handlers.push(CompiledHandler { label, steps });
    Ok(())
}

fn steps_use_dynamic_tasks(steps: &[Step]) -> bool {
    steps.iter().any(|step| match step {
        Step::ScheduleTask { .. } => true,
        Step::If {
            then_steps,
            else_steps,
            ..
        } => steps_use_dynamic_tasks(then_steps) || steps_use_dynamic_tasks(else_steps),
        Step::TryCatch {
            try_steps,
            catch_steps,
            ..
        } => steps_use_dynamic_tasks(try_steps) || steps_use_dynamic_tasks(catch_steps),
        Step::Switch {
            cases,
            default_steps,
            ..
        } => {
            steps_use_dynamic_tasks(default_steps)
                || cases
                    .iter()
                    .any(|(_, branch)| steps_use_dynamic_tasks(branch))
        }
        Step::Repeat { body, .. }
        | Step::ForEach { body, .. }
        | Step::ForEachValue { body, .. }
        | Step::Parallel(body) => steps_use_dynamic_tasks(body),
        Step::Retry { action, .. } | Step::ActionTimeout { action, .. } => {
            steps_use_dynamic_tasks(std::slice::from_ref(action.as_ref()))
        }
        Step::Subflow { steps, .. } => steps_use_dynamic_tasks(steps),
        Step::Cooldown { on_cooldown, .. } => steps_use_dynamic_tasks(on_cooldown),
        Step::Debounce { .. } => true,
        _ => false,
    })
}

fn compile_trigger<'a>(
    compiled: &mut CompiledProgram,
    index: usize,
    trigger: &'a Trigger,
) -> Result<(TriggerKind, String, &'a [CommandOption]), CompileFailure> {
    let at_trigger = |reason| handler_failure(index, None, reason);
    Ok(match trigger {
        Trigger::SlashCommand {
            name,
            description,
            options,
            default_permission,
            availability,
        } => {
            validate_command_availability(availability).map_err(at_trigger)?;
            compile_slash_trigger(
                compiled,
                index,
                name,
                description,
                options,
                *default_permission,
                availability.clone(),
            )?;
            (
                command_trigger_kind(TriggerKind::Slash, availability),
                format!("/{name}"),
                options.as_slice(),
            )
        }
        Trigger::SlashSubcommand {
            command,
            group,
            subcommand,
            description,
            options,
        } => {
            let label = compile_subcommand_trigger(
                compiled,
                index,
                command,
                group.as_deref(),
                subcommand,
                description,
                options,
            )?;
            (TriggerKind::SlashSubcommand, label, options.as_slice())
        }
        Trigger::UserCommand {
            name,
            default_permission,
            availability,
        } => {
            validate_command_availability(availability).map_err(at_trigger)?;
            let trimmed = name.trim();
            if trimmed.is_empty() || trimmed.chars().count() > MAX_NAME_LEN {
                return Err(at_trigger(HandlerError::InvalidContextName));
            }
            if compiled
                .user_commands
                .insert(trimmed.to_owned(), index)
                .is_some()
            {
                return Err(at_trigger(HandlerError::DuplicateContextCommand(
                    "user",
                    trimmed.to_owned(),
                )));
            }
            compiled.context_commands.push(ContextCommandSpec {
                name: trimmed.to_owned(),
                kind: ContextCommandKind::User,
                default_permission: *default_permission,
                availability: availability.clone(),
            });
            (
                command_trigger_kind(TriggerKind::UserCommand, availability),
                format!("user menu \"{trimmed}\""),
                &[],
            )
        }
        Trigger::MessageCommand {
            name,
            default_permission,
            availability,
        } => {
            validate_command_availability(availability).map_err(at_trigger)?;
            let trimmed = name.trim();
            if trimmed.is_empty() || trimmed.chars().count() > MAX_NAME_LEN {
                return Err(at_trigger(HandlerError::InvalidContextName));
            }
            if compiled
                .message_commands
                .insert(trimmed.to_owned(), index)
                .is_some()
            {
                return Err(at_trigger(HandlerError::DuplicateContextCommand(
                    "message",
                    trimmed.to_owned(),
                )));
            }
            compiled.context_commands.push(ContextCommandSpec {
                name: trimmed.to_owned(),
                kind: ContextCommandKind::Message,
                default_permission: *default_permission,
                availability: availability.clone(),
            });
            (
                command_trigger_kind(TriggerKind::MessageCommand, availability),
                format!("message menu \"{trimmed}\""),
                &[],
            )
        }
        Trigger::ModalSubmit { id } => {
            let id = check_component_id(id)
                .map_err(|()| HandlerError::InvalidComponentId(id.clone()))
                .map_err(at_trigger)?;
            if compiled.modals.insert(id.to_owned(), index).is_some() {
                return Err(at_trigger(HandlerError::DuplicateModal(id.to_owned())));
            }
            (TriggerKind::ModalSubmit, format!("modal \"{id}\""), &[])
        }
        Trigger::MemberJoin {} => {
            compiled.member_join.push(index);
            (TriggerKind::MemberJoin, "member join".to_owned(), &[])
        }
        Trigger::MemberLeave {} => {
            compiled.member_leave.push(index);
            (TriggerKind::MemberLeave, "member leave".to_owned(), &[])
        }
        Trigger::MemberUpdate {} => {
            compiled.member_update.push(index);
            (TriggerKind::MemberUpdate, "member updated".to_owned(), &[])
        }
        Trigger::MemberBan {} => {
            compiled.member_ban.push(index);
            (TriggerKind::MemberBan, "member banned".to_owned(), &[])
        }
        Trigger::MemberUnban {} => {
            compiled.member_unban.push(index);
            (TriggerKind::MemberUnban, "member unbanned".to_owned(), &[])
        }
        Trigger::MessageContains {
            pattern,
            case_sensitive,
        } => {
            let length = pattern.chars().count();
            if length == 0 || length > MAX_PATTERN_LEN || pattern.trim().is_empty() {
                return Err(at_trigger(HandlerError::InvalidPattern));
            }
            compiled.messages.push(MessageMatcher {
                pattern: if *case_sensitive {
                    pattern.clone()
                } else {
                    pattern.to_lowercase()
                },
                case_sensitive: *case_sensitive,
                handler: index,
            });
            (
                TriggerKind::Message,
                format!("message contains \"{pattern}\""),
                &[],
            )
        }
        Trigger::MessageCreate {} => {
            compiled.message_create.push(index);
            (
                TriggerKind::MessageCreate,
                "message created".to_owned(),
                &[],
            )
        }
        Trigger::MessageEdit {} => {
            compiled.message_edit.push(index);
            (TriggerKind::MessageEdit, "message edited".to_owned(), &[])
        }
        Trigger::MessageDelete {} => {
            compiled.message_delete.push(index);
            (
                TriggerKind::MessageDelete,
                "message deleted".to_owned(),
                &[],
            )
        }
        Trigger::ReactionAdd { emoji, message_id } => {
            let label = push_reaction_handler(
                &mut compiled.reaction_add,
                index,
                "reaction added",
                emoji.as_deref(),
                message_id.as_deref(),
            )
            .map_err(at_trigger)?;
            (TriggerKind::ReactionAdd, label, &[])
        }
        Trigger::ReactionRemove { emoji, message_id } => {
            let label = push_reaction_handler(
                &mut compiled.reaction_remove,
                index,
                "reaction removed",
                emoji.as_deref(),
                message_id.as_deref(),
            )
            .map_err(at_trigger)?;
            (TriggerKind::ReactionRemove, label, &[])
        }
        Trigger::ThreadCreate {} => {
            compiled.thread_create.push(index);
            (TriggerKind::ThreadCreate, "thread created".to_owned(), &[])
        }
        Trigger::ChannelCreate {} => {
            compiled.channel_create.push(index);
            (
                TriggerKind::ChannelCreate,
                "channel created".to_owned(),
                &[],
            )
        }
        Trigger::ChannelUpdate {} => {
            compiled.channel_update.push(index);
            (
                TriggerKind::ChannelUpdate,
                "channel updated".to_owned(),
                &[],
            )
        }
        Trigger::ChannelDelete {} => {
            compiled.channel_delete.push(index);
            (
                TriggerKind::ChannelDelete,
                "channel deleted".to_owned(),
                &[],
            )
        }
        Trigger::RoleCreate {} => {
            compiled.role_create.push(index);
            (TriggerKind::RoleCreate, "role created".to_owned(), &[])
        }
        Trigger::RoleUpdate {} => {
            compiled.role_update.push(index);
            (TriggerKind::RoleUpdate, "role updated".to_owned(), &[])
        }
        Trigger::RoleDelete {} => {
            compiled.role_delete.push(index);
            (TriggerKind::RoleDelete, "role deleted".to_owned(), &[])
        }
        Trigger::InviteCreate {} => {
            compiled.invite_create.push(index);
            (TriggerKind::InviteCreate, "invite created".to_owned(), &[])
        }
        Trigger::InviteDelete {} => {
            compiled.invite_delete.push(index);
            (TriggerKind::InviteDelete, "invite deleted".to_owned(), &[])
        }
        Trigger::GuildScheduledEvent { kind } => {
            compiled
                .scheduled_events
                .entry(*kind)
                .or_default()
                .push(index);
            (
                TriggerKind::GuildScheduledEvent,
                format!("scheduled event {kind:?}").to_lowercase(),
                &[],
            )
        }
        Trigger::AuditLogEntryCreate {} => {
            compiled.audit_log_entry_create.push(index);
            (
                TriggerKind::AuditLogEntryCreate,
                "audit log entry created".to_owned(),
                &[],
            )
        }
        Trigger::StageInstanceEvent { kind } => {
            compiled
                .stage_instances
                .entry(*kind)
                .or_default()
                .push(index);
            (
                TriggerKind::StageInstanceEvent,
                format!("stage instance {kind:?}").to_lowercase(),
                &[],
            )
        }
        Trigger::WebhooksUpdate {} => {
            compiled.webhooks_update.push(index);
            (
                TriggerKind::WebhooksUpdate,
                "webhooks updated".to_owned(),
                &[],
            )
        }
        Trigger::GuildExpressionsUpdate { kind } => {
            compiled
                .guild_expressions_update
                .entry(*kind)
                .or_default()
                .push(index);
            (
                TriggerKind::GuildExpressionsUpdate,
                format!("server {kind:?} updated").to_lowercase(),
                &[],
            )
        }
        Trigger::AutoModExecution { rule_id } => {
            let parsed_rule = match rule_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                Some(raw) => Some(
                    parse_id(raw)
                        .map_err(|_| at_trigger(HandlerError::InvalidRuleId(raw.to_owned())))?,
                ),
                None => None,
            };
            compiled.automod_execution.push(AutoModMatcher {
                rule_id: parsed_rule,
                handler: index,
            });
            let label = match parsed_rule {
                Some(id) => format!("AutoMod rule {id}"),
                None => "AutoMod execution".to_owned(),
            };
            (TriggerKind::AutoModExecution, label, &[])
        }
        Trigger::PollVoteAdd {} => {
            compiled.poll_vote_add.push(index);
            (TriggerKind::PollVoteAdd, "poll vote added".to_owned(), &[])
        }
        Trigger::PollVoteRemove {} => {
            compiled.poll_vote_remove.push(index);
            (
                TriggerKind::PollVoteRemove,
                "poll vote removed".to_owned(),
                &[],
            )
        }
        Trigger::VoiceStateUpdate {} => {
            compiled.voice_state_update.push(index);
            (
                TriggerKind::VoiceStateUpdate,
                "voice state update".to_owned(),
                &[],
            )
        }
        Trigger::ButtonClick { id } => {
            let id = compile_component_trigger(&mut compiled.buttons, index, id, true)
                .map_err(at_trigger)?;
            (TriggerKind::ButtonClick, format!("button \"{id}\""), &[])
        }
        Trigger::SelectMenu { id } => {
            let id = compile_component_trigger(&mut compiled.selects, index, id, false)
                .map_err(at_trigger)?;
            (
                TriggerKind::SelectMenu,
                format!("select menu \"{id}\""),
                &[],
            )
        }
        Trigger::Schedule { interval, unit } => {
            let spec = parse_schedule(*interval, *unit).map_err(at_trigger)?;
            compiled.schedules.push(ScheduleEntry {
                spec,
                handler: index,
            });
            (TriggerKind::Schedule, schedule_label(*interval, *unit), &[])
        }
        Trigger::AtTime { timestamp } => {
            if *timestamp <= 0 {
                return Err(at_trigger(HandlerError::InvalidSchedule));
            }
            compiled.at_times.push(AtTimeEntry {
                spec: AtTimeSpec {
                    timestamp: *timestamp,
                },
                handler: index,
            });
            (TriggerKind::AtTime, format!("at {timestamp}"), &[])
        }
        Trigger::CustomEvent { name } => {
            check_name(name).map_err(at_trigger)?;
            compiled
                .custom_events
                .entry(name.clone())
                .or_default()
                .push(index);
            (
                TriggerKind::CustomEvent,
                format!("custom event \"{name}\""),
                &[],
            )
        }
        Trigger::WebhookReceived {
            name,
            signature_algorithm,
            signature_header,
            timestamp_header,
        } => {
            check_name(name).map_err(at_trigger)?;
            let signature_header = validate_webhook_header(
                *signature_algorithm != WebhookSignatureAlgorithm::None,
                signature_header,
            )
            .map_err(|raw| at_trigger(HandlerError::InvalidWebhookSignatureHeader(raw)))?;
            let timestamp_header =
                validate_webhook_timestamp_header(*signature_algorithm, timestamp_header)
                    .map_err(|raw| at_trigger(HandlerError::InvalidWebhookTimestampHeader(raw)))?;
            if compiled.webhooks.insert(name.clone(), index).is_some() {
                return Err(at_trigger(HandlerError::DuplicateWebhook(name.clone())));
            }
            compiled.webhook_specs.push(WebhookSpec {
                name: name.clone(),
                signature_algorithm: *signature_algorithm,
                signature_header,
                timestamp_header,
            });
            (
                TriggerKind::WebhookReceived,
                format!("webhook \"{name}\""),
                &[],
            )
        }
    })
}

fn compile_slash_trigger(
    compiled: &mut CompiledProgram,
    index: usize,
    name: &str,
    description: &str,
    options: &[CommandOption],
    default_permission: CommandPermission,
    availability: CommandAvailability,
) -> Result<(), CompileFailure> {
    let at_trigger = |reason| handler_failure(index, None, reason);
    check_name(name).map_err(at_trigger)?;
    check_description(description).map_err(at_trigger)?;
    check_options(options).map_err(|(opt, reason)| handler_failure(index, Some(opt), reason))?;
    if compiled
        .commands
        .iter()
        .any(|cmd| cmd.name == name && (!cmd.subcommands.is_empty() || !cmd.groups.is_empty()))
    {
        return Err(at_trigger(HandlerError::MixedSubcommands(name.to_owned())));
    }
    if compiled.slash.insert(name.to_owned(), index).is_some() {
        return Err(at_trigger(HandlerError::DuplicateCommand(name.to_owned())));
    }
    compiled.commands.push(SlashCommandSpec {
        name: name.to_owned(),
        description: description.to_owned(),
        options: options.to_vec(),
        subcommands: Vec::new(),
        groups: Vec::new(),
        default_permission,
        availability,
    });
    Ok(())
}

fn validate_command_availability(availability: &CommandAvailability) -> Result<(), HandlerError> {
    if availability.contexts.is_empty() {
        return Err(HandlerError::EmptyCommandContexts);
    }
    if availability.integration_types.is_empty() {
        return Err(HandlerError::EmptyCommandIntegrationTypes);
    }
    if availability
        .contexts
        .contains(&crate::CommandContext::PrivateChannel)
        && !availability
            .integration_types
            .contains(&crate::CommandIntegrationType::UserInstall)
    {
        return Err(HandlerError::PrivateChannelRequiresUserInstall);
    }
    Ok(())
}

fn command_trigger_kind(kind: TriggerKind, availability: &CommandAvailability) -> TriggerKind {
    let guild_safe = availability
        .contexts
        .contains(&crate::CommandContext::Guild)
        && !availability
            .integration_types
            .contains(&crate::CommandIntegrationType::UserInstall);
    if guild_safe {
        return kind;
    }
    match kind {
        TriggerKind::Slash => TriggerKind::SlashWithoutGuild,
        TriggerKind::UserCommand => TriggerKind::UserCommandWithoutGuild,
        TriggerKind::MessageCommand => TriggerKind::MessageCommandWithoutGuild,
        _ => kind,
    }
}

fn compile_subcommand_trigger(
    compiled: &mut CompiledProgram,
    index: usize,
    command: &str,
    group: Option<&str>,
    subcommand: &str,
    description: &str,
    options: &[CommandOption],
) -> Result<String, CompileFailure> {
    let at_trigger = |reason| handler_failure(index, None, reason);
    check_name(command).map_err(at_trigger)?;
    let group = group.map(str::trim).filter(|s| !s.is_empty());
    if let Some(group_name) = group {
        check_name(group_name).map_err(at_trigger)?;
    }
    check_name(subcommand).map_err(at_trigger)?;
    check_description(description).map_err(at_trigger)?;
    check_options(options).map_err(|(opt, reason)| handler_failure(index, Some(opt), reason))?;

    if compiled.slash.contains_key(command) {
        return Err(at_trigger(HandlerError::MixedSubcommands(
            command.to_owned(),
        )));
    }

    let key = (
        command.to_owned(),
        group.map(str::to_owned),
        subcommand.to_owned(),
    );
    let full_label = match group {
        Some(group_name) => format!("/{command} {group_name} {subcommand}"),
        None => format!("/{command} {subcommand}"),
    };
    if compiled.subcommands.insert(key, index).is_some() {
        return Err(at_trigger(HandlerError::DuplicateSubcommand(
            full_label.trim_start_matches('/').to_owned(),
        )));
    }

    let cmd = match compiled.commands.iter_mut().find(|c| c.name == command) {
        Some(existing) => existing,
        None => {
            compiled.commands.push(SlashCommandSpec {
                name: command.to_owned(),
                description: format!("{command} commands"),
                options: Vec::new(),
                subcommands: Vec::new(),
                groups: Vec::new(),
                default_permission: CommandPermission::Everyone,
                availability: CommandAvailability::default(),
            });
            compiled
                .commands
                .last_mut()
                .expect("just pushed command spec")
        }
    };

    let sub_spec = SlashSubcommandSpec {
        name: subcommand.to_owned(),
        description: description.to_owned(),
        options: options.to_vec(),
    };

    match group {
        None => {
            if cmd.groups.iter().any(|g| g.name == subcommand) {
                return Err(at_trigger(HandlerError::ConflictingSubcommandGroup(
                    subcommand.to_owned(),
                    command.to_owned(),
                )));
            }
            if cmd.subcommands.len() + cmd.groups.len() >= MAX_OPTIONS {
                return Err(at_trigger(HandlerError::TooManySubcommands));
            }
            cmd.subcommands.push(sub_spec);
        }
        Some(group_name) => {
            if cmd.subcommands.iter().any(|s| s.name == group_name) {
                return Err(at_trigger(HandlerError::ConflictingSubcommandGroup(
                    group_name.to_owned(),
                    command.to_owned(),
                )));
            }
            if let Some(existing_group) = cmd.groups.iter_mut().find(|g| g.name == group_name) {
                if existing_group.subcommands.len() >= MAX_OPTIONS {
                    return Err(at_trigger(HandlerError::TooManySubcommands));
                }
                existing_group.subcommands.push(sub_spec);
            } else {
                if cmd.subcommands.len() + cmd.groups.len() >= MAX_OPTIONS {
                    return Err(at_trigger(HandlerError::TooManySubcommands));
                }
                cmd.groups.push(SlashSubcommandGroupSpec {
                    name: group_name.to_owned(),
                    description: format!("{group_name} commands"),
                    subcommands: vec![sub_spec],
                });
            }
        }
    }

    Ok(full_label)
}

fn compile_component_trigger<'a>(
    map: &mut HashMap<String, usize>,
    index: usize,
    id: &'a str,
    is_button: bool,
) -> Result<&'a str, HandlerError> {
    let id =
        check_component_id(id).map_err(|()| HandlerError::InvalidComponentId(id.to_owned()))?;
    if map.insert(id.to_owned(), index).is_some() {
        return Err(if is_button {
            HandlerError::DuplicateButton(id.to_owned())
        } else {
            HandlerError::DuplicateSelectMenu(id.to_owned())
        });
    }
    Ok(id)
}

/// Walks one handler's statements, keeping track of where it is for errors.
struct Checker<'a> {
    handler: usize,
    subflow: Option<usize>,
    trigger: TriggerKind,
    options: &'a [CommandOption],
    subflows: &'a HashMap<&'a str, (usize, &'a Subflow)>,
    subflow_stack: Vec<usize>,
    steps: usize,
    loop_depth: usize,
    can_show_modal: bool,
    custom_event_names: &'a HashSet<&'a str>,
    saved: BTreeSet<(Scope, String)>,
    step_refs: Vec<StepRef>,
    expr_path: Vec<usize>,
    embed_loc: Option<EmbedLocation>,
    component_loc: Option<ComponentLocation>,
}

fn format_steps(refs: &[StepRef]) -> String {
    let mut parts = Vec::with_capacity(refs.len() * 2);
    for step in refs {
        parts.push(format!("step {}", step.index + 1));
        if let Some(branch) = step.branch {
            parts.push(match branch {
                Branch::Then => "then".to_owned(),
                Branch::Else => "else".to_owned(),
            });
        }
    }
    parts.join(" › ")
}

impl Checker<'_> {
    fn recording_steps(&self) -> bool {
        self.subflow_stack.len() == usize::from(self.subflow.is_some())
    }

    fn fail_handler(&self, reason: HandlerError) -> CompileFailure {
        CompileFailure {
            error: match self.subflow {
                Some(subflow) => CompileError::Subflow { subflow, reason },
                None => CompileError::Handler {
                    handler: self.handler,
                    reason,
                },
            },
            location: Box::new(ErrorLocation {
                handler: self.handler,
                subflow: self.subflow,
                option: None,
                steps: self.step_refs.clone(),
                expr: Vec::new(),
                embed: None,
                component: None,
            }),
        }
    }

    fn fail(&self, reason: StepError) -> CompileFailure {
        let in_call = !self.recording_steps();
        let step_reason = HandlerError::Step {
            path: format_steps(&self.step_refs),
            reason,
        };
        CompileFailure {
            error: match self.subflow {
                Some(subflow) => CompileError::Subflow {
                    subflow,
                    reason: step_reason,
                },
                None => CompileError::Handler {
                    handler: self.handler,
                    reason: step_reason,
                },
            },
            location: Box::new(ErrorLocation {
                handler: self.handler,
                subflow: self.subflow,
                option: None,
                steps: self.step_refs.clone(),
                expr: if in_call {
                    Vec::new()
                } else {
                    self.expr_path.clone()
                },
                embed: if in_call {
                    None
                } else {
                    self.embed_loc.clone()
                },
                component: if in_call { None } else { self.component_loc },
            }),
        }
    }

    fn block(
        &mut self,
        statements: &[Statement],
        nesting: usize,
    ) -> Result<Vec<Step>, CompileFailure> {
        if nesting > MAX_NESTING {
            return Err(self.fail_handler(HandlerError::TooDeep));
        }
        let record = self.recording_steps();
        let mut steps = Vec::with_capacity(statements.len());
        for (index, statement) in statements.iter().enumerate() {
            if record {
                self.step_refs.push(StepRef {
                    index,
                    branch: None,
                });
            }
            self.steps += 1;
            if self.steps > MAX_STEPS {
                return Err(self.fail_handler(HandlerError::TooManySteps));
            }
            steps.push(self.statement(statement, nesting)?);
            if record {
                self.step_refs.pop();
            }
        }
        Ok(steps)
    }

    fn statement(&mut self, statement: &Statement, nesting: usize) -> Result<Step, CompileFailure> {
        let trigger = self.trigger;
        if trigger.is_command_without_guild() && statement_requires_guild_context(statement) {
            return Err(self.fail(StepError::NotAvailable {
                action: "server action",
                trigger: trigger.name(),
            }));
        }
        Ok(match statement {
            Statement::Reply {
                content,
                ephemeral,
                embeds,
                components,
                poll,
                attachments,
            } => {
                self.can_show_modal = false;
                self.reply_step(
                    content,
                    *ephemeral,
                    embeds,
                    components,
                    poll.as_ref(),
                    attachments,
                )?
            }
            Statement::DeferInteraction { ephemeral } => {
                self.require(trigger.is_interaction(), "defer interaction")?;
                if !self.can_show_modal {
                    return Err(self.fail(StepError::DeferNotFirstResponse));
                }
                self.can_show_modal = false;
                Step::DeferInteraction {
                    ephemeral: *ephemeral,
                }
            }
            Statement::FollowupInteraction {
                content,
                ephemeral,
                embeds,
                components,
                poll,
                attachments,
            } => {
                self.require(trigger.is_interaction(), "interaction follow-up")?;
                self.can_show_modal = false;
                Step::FollowupInteraction {
                    message: self.check_message(
                        content,
                        embeds,
                        components,
                        poll.as_ref(),
                        attachments,
                        true,
                    )?,
                    ephemeral: *ephemeral,
                }
            }
            Statement::SendMessage {
                channel_id,
                content,
                embeds,
                components,
                poll,
                attachments,
                reply_to_message_id,
            } => Step::SendMessage {
                channel_id: self.id_or_template(channel_id)?,
                message: self.check_message(
                    content,
                    embeds,
                    components,
                    poll.as_ref(),
                    attachments,
                    true,
                )?,
                reply_to_message_id: reply_to_message_id
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(|raw| self.id_or_template(raw))
                    .transpose()?,
            },
            Statement::SendTemporaryMessage {
                channel_id,
                content,
                delete_after_seconds,
            } => {
                if *delete_after_seconds == 0
                    || *delete_after_seconds > MAX_TEMPORARY_MESSAGE_SECONDS
                {
                    return Err(self.fail(StepError::InvalidTemporaryMessageExpiry));
                }
                Step::SendTemporaryMessage {
                    channel_id: self.id_or_template(channel_id)?,
                    message: self.check_message(content, &[], &[], None, &[], true)?,
                    delete_after_seconds: *delete_after_seconds,
                }
            }
            Statement::TransferMessage {
                kind,
                source_channel_id,
                message_id,
                destination_channel_id,
            } => Step::TransferMessage {
                kind: *kind,
                source_channel_id: self.id_or_template(source_channel_id)?,
                message_id: self.id_or_template(message_id)?,
                destination_channel_id: self.id_or_template(destination_channel_id)?,
            },
            Statement::UpdateMessage {
                content,
                embeds,
                components,
            } => {
                self.require(trigger.is_component(), "update message")?;
                self.can_show_modal = false;
                Step::UpdateMessage {
                    message: self.check_message(content, embeds, components, None, &[], false)?,
                }
            }
            Statement::EditOriginalInteractionResponse {
                content,
                embeds,
                components,
            } => {
                self.require(
                    trigger.is_interaction(),
                    "edit original interaction response",
                )?;
                self.can_show_modal = false;
                Step::EditOriginalInteractionResponse {
                    message: self.check_message(content, embeds, components, None, &[], false)?,
                }
            }
            Statement::DeleteOriginalInteractionResponse => {
                self.require(
                    trigger.is_interaction(),
                    "delete original interaction response",
                )?;
                self.can_show_modal = false;
                Step::DeleteOriginalInteractionResponse
            }
            Statement::ShowModal { id, title, inputs } => {
                self.require(trigger.can_open_modal(), "open modal")?;
                if !self.can_show_modal {
                    return Err(self.fail(StepError::ModalNotFirstResponse));
                }
                self.can_show_modal = false;
                self.modal_step(id, title, inputs)?
            }
            Statement::CreateThreadFromMessage {
                name,
                auto_archive_minutes,
            } => {
                self.require(trigger.has_message(), "create thread from message")?;
                Step::CreateThreadFromMessage {
                    name: self
                        .required_text(name, MAX_THREAD_NAME_LEN, "thread name")
                        .map_err(|reason| self.fail(reason))?,
                    auto_archive_minutes: check_archive_duration(*auto_archive_minutes)
                        .map_err(|reason| self.fail(reason))?,
                }
            }
            Statement::CreateThread {
                channel_id,
                name,
                private,
                auto_archive_minutes,
            } => Step::CreateThread {
                channel_id: self.id_or_template(channel_id)?,
                name: self
                    .required_text(name, MAX_THREAD_NAME_LEN, "thread name")
                    .map_err(|reason| self.fail(reason))?,
                private: *private,
                auto_archive_minutes: check_archive_duration(*auto_archive_minutes)
                    .map_err(|reason| self.fail(reason))?,
            },
            Statement::CreateChannel {
                name,
                kind,
                category_id,
                topic,
                slowmode_seconds,
            } => {
                self.require(trigger.has_guild(), "create channel")?;
                if slowmode_seconds.is_some_and(|seconds| seconds > MAX_SLOWMODE_SECONDS) {
                    return Err(self.fail(StepError::InvalidSlowmode));
                }
                Step::CreateChannel {
                    name: self
                        .required_text(name, MAX_CHANNEL_NAME_LEN, "channel name")
                        .map_err(|reason| self.fail(reason))?,
                    kind: *kind,
                    category_id: category_id
                        .as_deref()
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .map(|raw| self.id_or_template(raw))
                        .transpose()?,
                    topic: self
                        .optional_text(topic.as_deref(), MAX_CHANNEL_TOPIC_LEN, "channel topic")
                        .map_err(|reason| self.fail(reason))?,
                    slowmode_seconds: *slowmode_seconds,
                }
            }
            Statement::DeleteChannel { channel_id, reason } => Step::DeleteChannel {
                channel_id: self.id_or_template(channel_id)?,
                reason: self
                    .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                    .map_err(|err| self.fail(err))?,
            },
            Statement::SetChannelPermission {
                channel_id,
                target_kind,
                target_id,
                preset,
            } => Step::SetChannelPermission {
                channel_id: self.id_or_template(channel_id)?,
                target_kind: *target_kind,
                target_id: self.id_or_template(target_id)?,
                preset: *preset,
            },
            Statement::UpdateThread {
                thread_id,
                name,
                archived,
                locked,
            } => {
                let name = self
                    .optional_text(name.as_deref(), MAX_THREAD_NAME_LEN, "thread name")
                    .map_err(|reason| self.fail(reason))?;
                if name.is_none() && archived.is_none() && locked.is_none() {
                    return Err(self.fail(StepError::EmptyThreadUpdate));
                }
                Step::UpdateThread {
                    thread_id: self.id_or_template(thread_id)?,
                    name,
                    archived: *archived,
                    locked: *locked,
                }
            }
            Statement::CreateForumPost {
                channel_id,
                title,
                content,
                embeds,
            } => {
                let compiled_embeds = self
                    .compile_embeds(embeds)
                    .map_err(|reason| self.fail(reason))?;
                let content = self
                    .optional_content(content)
                    .map_err(|reason| self.fail(reason))?;
                if content.is_none() && compiled_embeds.is_empty() {
                    return Err(self.fail(StepError::EmptyMessage));
                }
                Step::CreateForumPost {
                    channel_id: self.id_or_template(channel_id)?,
                    title: self
                        .required_text(title, MAX_THREAD_NAME_LEN, "forum post title")
                        .map_err(|reason| self.fail(reason))?,
                    content,
                    embeds: compiled_embeds,
                }
            }
            Statement::JoinThread { thread_id } => Step::JoinThread {
                thread_id: self.id_or_template(thread_id)?,
            },
            Statement::AddThreadMember {
                thread_id,
                member_id,
            } => Step::AddThreadMember {
                thread_id: self.id_or_template(thread_id)?,
                member_id: self
                    .member_id(member_id)
                    .map_err(|reason| self.fail(reason))?,
            },
            Statement::RemoveThreadMember {
                thread_id,
                member_id,
            } => Step::RemoveThreadMember {
                thread_id: self.id_or_template(thread_id)?,
                member_id: self
                    .member_id(member_id)
                    .map_err(|reason| self.fail(reason))?,
            },
            Statement::PinMessage {
                channel_id,
                message_id,
            } => Step::PinMessage {
                channel_id: self.id_or_template(channel_id)?,
                message_id: self.id_or_template(message_id)?,
            },
            Statement::UnpinMessage {
                channel_id,
                message_id,
            } => Step::UnpinMessage {
                channel_id: self.id_or_template(channel_id)?,
                message_id: self.id_or_template(message_id)?,
            },
            Statement::PublishMessage {
                channel_id,
                message_id,
            } => Step::PublishMessage {
                channel_id: self.id_or_template(channel_id)?,
                message_id: self.id_or_template(message_id)?,
            },
            Statement::BulkDeleteMessages { channel_id, count } => {
                if !(2..=100).contains(count) {
                    return Err(self.fail(StepError::InvalidBulkDeleteCount));
                }
                Step::BulkDeleteMessages {
                    channel_id: self.id_or_template(channel_id)?,
                    count: *count,
                }
            }
            Statement::AddRole { role_id } => {
                Step::AddRole(self.member_role_id("add role", role_id)?)
            }
            Statement::RemoveRole { role_id } => {
                Step::RemoveRole(self.member_role_id("remove role", role_id)?)
            }
            Statement::Timeout {
                member_id,
                seconds,
                reason,
            } => self.timeout_step(member_id, *seconds, reason)?,
            Statement::Kick { member_id, reason } => {
                let (member_id, reason) = self.moderation_target("kick", member_id, reason)?;
                Step::Kick { member_id, reason }
            }
            Statement::Ban { member_id, reason } => {
                let (member_id, reason) = self.moderation_target("ban", member_id, reason)?;
                Step::Ban { member_id, reason }
            }
            Statement::Unban { user_id, reason } => {
                let (user_id, reason) = self.moderation_target("unban", user_id, reason)?;
                Step::Unban { user_id, reason }
            }
            Statement::RemoveTimeout { member_id, reason } => {
                let (member_id, reason) =
                    self.moderation_target("remove timeout", member_id, reason)?;
                Step::RemoveTimeout { member_id, reason }
            }
            Statement::SetNickname {
                member_id,
                nickname,
                reason,
            } => {
                let (member_id, reason) =
                    self.moderation_target("set nickname", member_id, reason)?;
                let nickname = self
                    .optional_text(Some(nickname), MAX_NICKNAME_LEN, "nickname")
                    .map_err(|err| self.fail(err))?;
                Step::SetNickname {
                    member_id,
                    nickname,
                    reason,
                }
            }
            Statement::ModerateVoice {
                member_id,
                action,
                channel_id,
                reason,
            } => {
                let (member_id, reason) =
                    self.moderation_target("moderate voice", member_id, reason)?;
                let channel_id = channel_id
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(|raw| self.id_or_template(raw))
                    .transpose()?;
                if *action == VoiceModAction::Move && channel_id.is_none() {
                    return Err(self.fail(StepError::MissingVoiceChannel));
                }
                Step::ModerateVoice {
                    member_id,
                    action: *action,
                    channel_id,
                    reason,
                }
            }
            Statement::SetMemberRole {
                action,
                member_id,
                role_id,
                reason,
            } => {
                let (member_id, reason) =
                    self.moderation_target("change member role", member_id, reason)?;
                Step::SetMemberRole {
                    action: *action,
                    member_id,
                    role_id: self.id_or_template(role_id)?,
                    reason,
                }
            }
            Statement::CreateRole {
                name,
                color,
                hoist,
                mentionable,
                reason,
            } => {
                self.require(trigger.has_guild(), "create role")?;
                let name = self
                    .required_text(name, MAX_ROLE_NAME_LEN, "role name")
                    .map_err(|err| self.fail(err))?;
                let color = color
                    .as_deref()
                    .map(parse_color)
                    .transpose()
                    .map_err(|err| self.fail(err))?
                    .flatten();
                let reason = self
                    .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                    .map_err(|err| self.fail(err))?;
                Step::CreateRole {
                    name,
                    color,
                    hoist: *hoist,
                    mentionable: *mentionable,
                    reason,
                }
            }
            Statement::UpdateRole {
                role_id,
                name,
                color,
                hoist,
                mentionable,
                reason,
            } => {
                self.require(trigger.has_guild(), "update role")?;
                let name = self
                    .required_text(name, MAX_ROLE_NAME_LEN, "role name")
                    .map_err(|err| self.fail(err))?;
                let color = color
                    .as_deref()
                    .map(parse_color)
                    .transpose()
                    .map_err(|err| self.fail(err))?
                    .flatten();
                let reason = self
                    .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                    .map_err(|err| self.fail(err))?;
                Step::UpdateRole {
                    role_id: self.id_or_template(role_id)?,
                    name,
                    color,
                    hoist: *hoist,
                    mentionable: *mentionable,
                    reason,
                }
            }
            Statement::SetRolePosition {
                role_id,
                position,
                reason,
            } => {
                self.require(trigger.has_guild(), "set role position")?;
                if !(1..=MAX_ROLE_POSITION).contains(position) {
                    return Err(self.fail(StepError::InvalidRolePosition));
                }
                Step::SetRolePosition {
                    role_id: self.id_or_template(role_id)?,
                    position: *position,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::UpdateGuild { name, icon, reason } => {
                self.require(trigger.has_guild(), "update server")?;
                let name = self
                    .optional_text(Some(name), MAX_GUILD_NAME_LEN, "server name")
                    .map_err(|err| self.fail(err))?;
                let icon = optional_guild_icon(icon).map_err(|err| self.fail(err))?;
                if name.is_none() && icon.is_none() {
                    return Err(self.fail(StepError::EmptyGuildUpdate));
                }
                Step::UpdateGuild {
                    name,
                    icon,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::UpdateGuildWidget {
                enabled,
                channel_id,
                clear_channel,
                reason,
            } => {
                self.require(trigger.has_guild(), "update server widget")?;
                let channel_id = channel_id
                    .as_deref()
                    .map(str::trim)
                    .filter(|id| !id.is_empty())
                    .map(|id| self.id_or_template(id))
                    .transpose()?;
                if *clear_channel && channel_id.is_some() {
                    return Err(self.fail(StepError::WidgetChannelConflict));
                }
                Step::UpdateGuildWidget {
                    enabled: *enabled,
                    channel_id,
                    clear_channel: *clear_channel,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::UpdateGuildRulesChannel {
                channel_id,
                clear_channel,
                reason,
            } => {
                self.require(trigger.has_guild(), "update server rules channel")?;
                let channel_id = channel_id
                    .as_deref()
                    .map(str::trim)
                    .filter(|id| !id.is_empty())
                    .map(|id| self.id_or_template(id))
                    .transpose()?;
                if *clear_channel && channel_id.is_some() {
                    return Err(self.fail(StepError::RulesChannelConflict));
                }
                if !*clear_channel && channel_id.is_none() {
                    return Err(self.fail(StepError::EmptyRulesChannelUpdate));
                }
                Step::UpdateGuildRulesChannel {
                    channel_id,
                    clear_channel: *clear_channel,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::UpdateGuildPublicUpdatesChannel {
                channel_id,
                clear_channel,
                reason,
            } => {
                self.require(trigger.has_guild(), "update server public updates channel")?;
                let channel_id = channel_id
                    .as_deref()
                    .map(str::trim)
                    .filter(|id| !id.is_empty())
                    .map(|id| self.id_or_template(id))
                    .transpose()?;
                if *clear_channel && channel_id.is_some() {
                    return Err(self.fail(StepError::PublicUpdatesChannelConflict));
                }
                if !*clear_channel && channel_id.is_none() {
                    return Err(self.fail(StepError::EmptyPublicUpdatesChannelUpdate));
                }
                Step::UpdateGuildPublicUpdatesChannel {
                    channel_id,
                    clear_channel: *clear_channel,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::UpdateGuildSystemChannel {
                channel_id,
                clear_channel,
                reason,
            } => {
                self.require(trigger.has_guild(), "update server system channel")?;
                let channel_id = channel_id
                    .as_deref()
                    .map(str::trim)
                    .filter(|id| !id.is_empty())
                    .map(|id| self.id_or_template(id))
                    .transpose()?;
                if *clear_channel && channel_id.is_some() {
                    return Err(self.fail(StepError::SystemChannelConflict));
                }
                if !*clear_channel && channel_id.is_none() {
                    return Err(self.fail(StepError::EmptySystemChannelUpdate));
                }
                Step::UpdateGuildSystemChannel {
                    channel_id,
                    clear_channel: *clear_channel,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::DeleteRole { role_id, reason } => {
                self.require(trigger.has_guild(), "delete role")?;
                Step::DeleteRole {
                    role_id: self.id_or_template(role_id)?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::CreateGuildSticker {
                name,
                description,
                tags,
                file_base64,
                reason,
            } => {
                self.require(trigger.has_guild(), "create server sticker")?;
                Step::CreateGuildSticker {
                    name: self
                        .required_text(name, MAX_STICKER_NAME_LEN, "sticker name")
                        .map_err(|err| self.fail(err))?,
                    description: self
                        .required_text(description, 100, "sticker description")
                        .map_err(|err| self.fail(err))?,
                    tags: self
                        .required_text(tags, 200, "sticker tags")
                        .map_err(|err| self.fail(err))?,
                    file: decode_sticker_file(file_base64).map_err(|err| self.fail(err))?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::UpdateGuildSticker {
                sticker_id,
                name,
                description,
                tags,
                reason,
            } => {
                self.require(trigger.has_guild(), "update server sticker")?;
                Step::UpdateGuildSticker {
                    sticker_id: self.id_or_template(sticker_id)?,
                    name: self
                        .required_text(name, MAX_STICKER_NAME_LEN, "sticker name")
                        .map_err(|err| self.fail(err))?,
                    description: self
                        .required_text(description, 100, "sticker description")
                        .map_err(|err| self.fail(err))?,
                    tags: self
                        .required_text(tags, 200, "sticker tags")
                        .map_err(|err| self.fail(err))?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::CreateGuildEmoji {
                name,
                image,
                reason,
            } => {
                self.require(trigger.has_guild(), "create server emoji")?;
                Step::CreateGuildEmoji {
                    name: self
                        .required_text(name, MAX_EMOJI_NAME_LEN, "emoji name")
                        .map_err(|err| self.fail(err))?,
                    image: required_emoji_image(image).map_err(|err| self.fail(err))?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::DeleteGuildEmoji { emoji_id, reason } => {
                self.require(trigger.has_guild(), "delete server emoji")?;
                Step::DeleteGuildEmoji {
                    emoji_id: self.id_or_template(emoji_id)?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::UpdateGuildEmoji {
                emoji_id,
                name,
                reason,
            } => {
                self.require(trigger.has_guild(), "update server emoji")?;
                Step::UpdateGuildEmoji {
                    emoji_id: self.id_or_template(emoji_id)?,
                    name: self
                        .required_text(name, MAX_EMOJI_NAME_LEN, "emoji name")
                        .map_err(|err| self.fail(err))?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::DeleteGuildSticker { sticker_id, reason } => {
                self.require(trigger.has_guild(), "delete server sticker")?;
                Step::DeleteGuildSticker {
                    sticker_id: self.id_or_template(sticker_id)?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::CreateAutoModRule {
                name,
                keywords,
                custom_message,
                alert_channel_id,
                reason,
            } => {
                self.require(trigger.has_guild(), "create AutoMod rule")?;
                let name = self
                    .required_text(name, MAX_AUTOMOD_RULE_NAME_LEN, "AutoMod rule name")
                    .map_err(|err| self.fail(err))?;
                let parsed_keywords = parse_automod_keywords(keywords)
                    .ok_or_else(|| self.fail(StepError::InvalidAutoModKeywords))?;
                let custom_message = self
                    .optional_text(
                        Some(custom_message),
                        MAX_AUTOMOD_CUSTOM_MESSAGE_LEN,
                        "AutoMod explanation",
                    )
                    .map_err(|err| self.fail(err))?;
                let alert_channel_id = alert_channel_id
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(|raw| self.id_or_template(raw))
                    .transpose()?;
                let reason = self
                    .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                    .map_err(|err| self.fail(err))?;
                Step::CreateAutoModRule {
                    name,
                    keywords: parsed_keywords,
                    custom_message,
                    alert_channel_id,
                    reason,
                }
            }
            Statement::UpdateAutoModRule {
                rule_id,
                name,
                enabled,
                reason,
            } => {
                self.require(trigger.has_guild(), "update AutoMod rule")?;
                Step::UpdateAutoModRule {
                    rule_id: self.id_or_template(rule_id)?,
                    name: self
                        .required_text(name, MAX_AUTOMOD_RULE_NAME_LEN, "AutoMod rule name")
                        .map_err(|err| self.fail(err))?,
                    enabled: *enabled,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::DeleteAutoModRule { rule_id, reason } => {
                self.require(trigger.has_guild(), "delete AutoMod rule")?;
                Step::DeleteAutoModRule {
                    rule_id: self.id_or_template(rule_id)?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::DeleteMessage {} => {
                self.require(
                    matches!(
                        trigger,
                        TriggerKind::Message
                            | TriggerKind::MessageCreate
                            | TriggerKind::MessageEdit
                            | TriggerKind::SubflowStandalone
                    ),
                    "delete message",
                )?;
                Step::DeleteMessage
            }
            Statement::DeleteMessageById {
                channel_id,
                message_id,
                reason,
            } => Step::DeleteMessageById {
                channel_id: self.id_or_template(channel_id)?,
                message_id: self.id_or_template(message_id)?,
                reason: self
                    .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                    .map_err(|err| self.fail(err))?,
            },
            Statement::EditMessage {
                channel_id,
                message_id,
                content,
                embeds,
                components,
            } => Step::EditMessage {
                channel_id: self.id_or_template(channel_id)?,
                message_id: self.id_or_template(message_id)?,
                message: self.check_message(content, embeds, components, None, &[], false)?,
            },
            Statement::ClearReactions {
                channel_id,
                message_id,
                emoji,
            } => {
                let emoji = emoji
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(parse_emoji)
                    .transpose()
                    .map_err(|err| self.fail(err))?;
                Step::ClearReactions {
                    channel_id: self.id_or_template(channel_id)?,
                    message_id: self.id_or_template(message_id)?,
                    emoji,
                }
            }
            Statement::RemoveUserReaction {
                channel_id,
                message_id,
                user_id,
                emoji,
            } => Step::RemoveUserReaction {
                channel_id: self.id_or_template(channel_id)?,
                message_id: self.id_or_template(message_id)?,
                user_id: self.id_or_template(user_id)?,
                emoji: parse_emoji(emoji).map_err(|reason| self.fail(reason))?,
            },
            Statement::EndPoll {
                channel_id,
                message_id,
            } => Step::EndPoll {
                channel_id: self.id_or_template(channel_id)?,
                message_id: self.id_or_template(message_id)?,
            },
            Statement::CreateInvite {
                channel_id,
                max_age_seconds,
                max_uses,
                temporary,
                reason,
            } => {
                if *max_age_seconds > MAX_INVITE_AGE_SECONDS {
                    return Err(self.fail(StepError::InvalidInviteAge));
                }
                if *max_uses > MAX_INVITE_USES {
                    return Err(self.fail(StepError::InvalidInviteUses));
                }
                Step::CreateInvite {
                    channel_id: self.id_or_template(channel_id)?,
                    max_age_seconds: *max_age_seconds,
                    max_uses: *max_uses,
                    temporary: *temporary,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::DeleteInvite { code, reason } => {
                let trimmed = code.trim();
                if trimmed.is_empty()
                    || trimmed.chars().count() > MAX_INVITE_CODE_LEN
                    || (!trimmed.contains(['{', '}']) && trimmed.chars().any(char::is_whitespace))
                {
                    return Err(self.fail(StepError::InvalidInviteCode));
                }
                self.note_template(trimmed);
                Step::DeleteInvite {
                    code: trimmed.to_owned(),
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::CreateScheduledEvent {
                name,
                description,
                starts_in_minutes,
                starts_at,
                duration_minutes,
                location,
                reason,
            } => {
                self.require(trigger.has_guild(), "create scheduled event")?;
                if *starts_in_minutes == 0
                    || *starts_in_minutes > MAX_EVENT_OFFSET_MINUTES
                    || *duration_minutes == 0
                    || *duration_minutes > MAX_EVENT_OFFSET_MINUTES
                {
                    return Err(self.fail(StepError::InvalidEventTiming));
                }
                Step::CreateScheduledEvent {
                    name: self
                        .required_text(name, MAX_EVENT_NAME_LEN, "scheduled event name")
                        .map_err(|err| self.fail(err))?,
                    description: self
                        .optional_text(
                            Some(description),
                            MAX_EVENT_DESCRIPTION_LEN,
                            "scheduled event description",
                        )
                        .map_err(|err| self.fail(err))?,
                    starts_in_minutes: *starts_in_minutes,
                    starts_at: self
                        .optional_text(Some(starts_at), 32, "scheduled event start timestamp")
                        .map_err(|err| self.fail(err))?,
                    duration_minutes: *duration_minutes,
                    location: self
                        .required_text(location, MAX_EVENT_LOCATION_LEN, "scheduled event location")
                        .map_err(|err| self.fail(err))?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::UpdateScheduledEvent {
                event_id,
                name,
                description,
                reason,
            } => {
                self.require(trigger.has_guild(), "update scheduled event")?;
                Step::UpdateScheduledEvent {
                    event_id: self.id_or_template(event_id)?,
                    name: self
                        .required_text(name, MAX_EVENT_NAME_LEN, "scheduled event name")
                        .map_err(|err| self.fail(err))?,
                    description: self
                        .optional_text(
                            Some(description),
                            MAX_EVENT_DESCRIPTION_LEN,
                            "scheduled event description",
                        )
                        .map_err(|err| self.fail(err))?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::DeleteScheduledEvent { event_id, reason } => {
                self.require(trigger.has_guild(), "delete scheduled event")?;
                Step::DeleteScheduledEvent {
                    event_id: self.id_or_template(event_id)?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::CreateWebhook {
                channel_id,
                name,
                reason,
            } => Step::CreateWebhook {
                channel_id: self.id_or_template(channel_id)?,
                name: self
                    .required_text(name, MAX_WEBHOOK_NAME_LEN, "webhook name")
                    .map_err(|err| self.fail(err))?,
                reason: self
                    .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                    .map_err(|err| self.fail(err))?,
            },
            Statement::UpdateWebhook {
                webhook_id,
                name,
                channel_id,
                reason,
            } => {
                self.require(trigger.has_guild(), "update webhook")?;
                Step::UpdateWebhook {
                    webhook_id: self.id_or_template(webhook_id)?,
                    name: self
                        .required_text(name, MAX_WEBHOOK_NAME_LEN, "webhook name")
                        .map_err(|err| self.fail(err))?,
                    channel_id: if channel_id.trim().is_empty() {
                        None
                    } else {
                        Some(self.id_or_template(channel_id)?)
                    },
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::ExecuteWebhook {
                webhook_id,
                thread_id,
                username,
                avatar_url,
                content,
                embeds,
            } => Step::ExecuteWebhook {
                webhook_id: self.id_or_template(webhook_id)?,
                thread_id: if thread_id.trim().is_empty() {
                    None
                } else {
                    Some(self.id_or_template(thread_id)?)
                },
                username: self
                    .optional_text(Some(username), MAX_WEBHOOK_NAME_LEN, "webhook username")
                    .map_err(|err| self.fail(err))?,
                avatar_url: optional_url(Some(avatar_url), MAX_URL_LEN)
                    .map_err(|err| self.fail(err))?,
                message: self.check_message(content, embeds, &[], None, &[], true)?,
            },
            Statement::DeleteWebhook { webhook_id, reason } => {
                self.require(trigger.has_guild(), "delete webhook")?;
                Step::DeleteWebhook {
                    webhook_id: self.id_or_template(webhook_id)?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::CreateStageInstance {
                channel_id,
                topic,
                reason,
            } => {
                self.require(trigger.has_guild(), "create stage instance")?;
                Step::CreateStageInstance {
                    channel_id: self.id_or_template(channel_id)?,
                    topic: self
                        .required_text(topic, MAX_STAGE_TOPIC_LEN, "stage topic")
                        .map_err(|err| self.fail(err))?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::UpdateStageInstance {
                channel_id,
                topic,
                reason,
            } => {
                self.require(trigger.has_guild(), "update stage instance")?;
                Step::UpdateStageInstance {
                    channel_id: self.id_or_template(channel_id)?,
                    topic: self
                        .required_text(topic, MAX_STAGE_TOPIC_LEN, "stage topic")
                        .map_err(|err| self.fail(err))?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::DeleteStageInstance { channel_id, reason } => {
                self.require(trigger.has_guild(), "delete stage instance")?;
                Step::DeleteStageInstance {
                    channel_id: self.id_or_template(channel_id)?,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::UpdateChannel {
                channel_id,
                name,
                topic,
                slowmode_seconds,
                reason,
            } => {
                if slowmode_seconds.is_some_and(|seconds| seconds > MAX_SLOWMODE_SECONDS) {
                    return Err(self.fail(StepError::InvalidSlowmode));
                }
                let name = self
                    .optional_text(name.as_deref(), MAX_CHANNEL_NAME_LEN, "channel name")
                    .map_err(|err| self.fail(err))?;
                let topic = self
                    .optional_text(topic.as_deref(), MAX_CHANNEL_TOPIC_LEN, "channel topic")
                    .map_err(|err| self.fail(err))?;
                if name.is_none() && topic.is_none() && slowmode_seconds.is_none() {
                    return Err(self.fail(StepError::EmptyChannelUpdate));
                }
                Step::UpdateChannel {
                    channel_id: self.id_or_template(channel_id)?,
                    name,
                    topic,
                    slowmode_seconds: *slowmode_seconds,
                    reason: self
                        .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "audit reason")
                        .map_err(|err| self.fail(err))?,
                }
            }
            Statement::TriggerTyping { channel_id } => Step::TriggerTyping {
                channel_id: self.id_or_template(channel_id)?,
            },
            Statement::DirectMessage { member_id, content } => Step::DirectMessage {
                member_id: self
                    .member_id(member_id)
                    .map_err(|reason| self.fail(reason))?,
                content: self
                    .required_text(content, MAX_MESSAGE_LEN, "direct message")
                    .map_err(|reason| self.fail(reason))?,
            },
            Statement::React { emoji } => {
                self.require(trigger.has_message(), "react")?;
                Step::React(parse_emoji(emoji).map_err(|reason| self.fail(reason))?)
            }
            Statement::DebugLog { message } => Step::DebugLog {
                message: self
                    .required_text(message, MAX_DEBUG_LOG_LEN, "debug message")
                    .map_err(|reason| self.fail(reason))?,
            },
            Statement::TraceBranch { label } => Step::TraceBranch {
                label: self
                    .required_text(label, MAX_DEBUG_LOG_LEN, "trace label")
                    .map_err(|reason| self.fail(reason))?,
            },
            Statement::MeasureDuration { label, actions } => Step::MeasureDuration {
                label: self
                    .required_text(label, MAX_NAME_LEN, "duration label")
                    .map_err(|reason| self.fail(reason))?,
                steps: self.sub_block(Branch::Then, actions, nesting)?,
            },
            Statement::IncrementMetric { name, by } => Step::IncrementMetric {
                name: self.check_var(Scope::Local, name)?,
                by: self.check_expr(by)?,
            },
            Statement::Sample {
                rate_percent,
                actions,
            } => {
                if !(1..=100).contains(rate_percent) {
                    return Err(self.fail(StepError::InvalidSamplingRate));
                }
                Step::Sample {
                    rate_percent: *rate_percent,
                    steps: self.sub_block(Branch::Then, actions, nesting)?,
                }
            }
            Statement::NotifyOwner { message } => Step::NotifyOwner {
                message: self
                    .required_text(message, MAX_MESSAGE_LEN, "owner notification")
                    .map_err(|reason| self.fail(reason))?,
            },
            Statement::If {
                condition,
                then_branch,
                else_branch,
            } => self.if_statement(condition, then_branch, else_branch, nesting)?,
            Statement::Assert { condition, message } => Step::Assert {
                condition: self.check_expr(condition)?,
                message: self.check_expr(message)?,
            },
            Statement::Throw { message } => Step::Throw {
                message: self.check_expr(message)?,
            },
            Statement::TryCatch {
                try_branch,
                catch_branch,
                error_var,
            } => self.try_catch_statement(try_branch, catch_branch, error_var, nesting)?,
            Statement::Switch {
                value,
                cases,
                default_branch,
            } => self.switch_statement(value, cases, default_branch, nesting)?,
            Statement::SetVariable { scope, name, value } => Step::Set {
                scope: *scope,
                name: self.check_var(*scope, name)?,
                value: self.check_expr(value)?,
            },
            Statement::SetStoredVariable { scope, name, value } => {
                if *scope == Scope::Local {
                    return Err(self.fail(StepError::SetStoredVariableMustBePersistent));
                }
                if !self.trigger.supports_variable_scope(*scope) {
                    return Err(self.fail(StepError::NotAvailable {
                        action: "saved variable",
                        trigger: self.trigger.name(),
                    }));
                }
                Step::SetStored {
                    scope: *scope,
                    name: self.check_expr(name)?,
                    value: self.check_expr(value)?,
                }
            }
            Statement::SetVariableTtl {
                scope,
                name,
                value,
                ttl_seconds,
            } => {
                if *scope == Scope::Local {
                    return Err(self.fail(StepError::TtlVariableMustBePersistent));
                }
                let ttl_seconds = self.check_expr(ttl_seconds)?;
                if let Calc::Number(seconds) = &ttl_seconds
                    && !(1..=MAX_VARIABLE_TTL_SECONDS).contains(seconds)
                {
                    return Err(self.fail(StepError::InvalidVariableTtl(*seconds)));
                }
                Step::SetWithTtl {
                    scope: *scope,
                    name: self.check_var(*scope, name)?,
                    value: self.check_expr(value)?,
                    ttl_seconds,
                }
            }
            Statement::ChangeVariable { scope, name, by } => Step::Change {
                scope: *scope,
                name: self.check_var(*scope, name)?,
                by: self.check_expr(by)?,
            },
            Statement::CompareAndSetVariable {
                scope,
                name,
                expected,
                value,
                result_var,
            } => {
                if *scope == Scope::Local {
                    return Err(self.fail(StepError::AtomicVariableMustBePersistent));
                }
                Step::CompareAndSet {
                    scope: *scope,
                    name: self.check_var(*scope, name)?,
                    expected: self.check_expr(expected)?,
                    value: self.check_expr(value)?,
                    result_var: self
                        .variable(Scope::Local, result_var)
                        .map_err(|reason| self.fail(reason))?,
                }
            }
            Statement::DeleteVariable { scope, name } => Step::Delete {
                scope: *scope,
                name: self.check_var(*scope, name)?,
            },
            Statement::AppendVariableList {
                scope,
                name,
                item,
                unique,
            } => Step::AppendList {
                scope: *scope,
                name: self.check_var(*scope, name)?,
                item: self.check_expr(item)?,
                unique: *unique,
            },
            Statement::RemoveVariableList { scope, name, item } => Step::RemoveList {
                scope: *scope,
                name: self.check_var(*scope, name)?,
                item: self.check_expr(item)?,
            },
            Statement::SetVariableObjectField {
                scope,
                name,
                key,
                value,
            } => Step::SetObjectField {
                scope: *scope,
                name: self.check_var(*scope, name)?,
                key: self.check_expr(key)?,
                value: self.check_expr(value)?,
            },
            Statement::Transaction { actions } => {
                if actions
                    .iter()
                    .any(|statement| !is_storage_mutation(statement))
                {
                    return Err(self.fail(StepError::TransactionOnlyStorage));
                }
                Step::Transaction(self.sub_block(Branch::Then, actions, nesting)?)
            }
            Statement::AcquireMutex {
                scope,
                name,
                ttl_seconds,
                result_var,
            } => {
                self.require_persistent_storage(*scope)?;
                let name = self.check_mutex_name(*scope, name)?;
                let ttl_seconds = self.check_expr(ttl_seconds)?;
                if let Calc::Number(seconds) = &ttl_seconds
                    && !(1..=MAX_MUTEX_TTL_SECONDS).contains(seconds)
                {
                    return Err(self.fail(StepError::InvalidMutexTtl));
                }
                Step::AcquireMutex {
                    scope: *scope,
                    name,
                    ttl_seconds,
                    result_var: self.check_var(Scope::Local, result_var)?,
                }
            }
            Statement::ReleaseMutex { scope, name, token } => {
                self.require_persistent_storage(*scope)?;
                Step::ReleaseMutex {
                    scope: *scope,
                    name: self.check_mutex_name(*scope, name)?,
                    token: self.check_expr(token)?,
                }
            }
            Statement::SetScore {
                scope,
                name,
                participant,
                score,
            } => {
                self.require_persistent_storage(*scope)?;
                Step::SetScore {
                    scope: *scope,
                    name: self.check_var(*scope, name)?,
                    participant: self.check_expr(participant)?,
                    score: self.check_expr(score)?,
                }
            }
            Statement::ChangeScore {
                scope,
                name,
                participant,
                by,
            } => {
                self.require_persistent_storage(*scope)?;
                Step::ChangeScore {
                    scope: *scope,
                    name: self.check_var(*scope, name)?,
                    participant: self.check_expr(participant)?,
                    by: self.check_expr(by)?,
                }
            }
            Statement::ScheduleTask {
                timestamp,
                event_name,
                payload,
                result_scope,
                result_name,
            } => {
                if *result_scope == Scope::Local {
                    return Err(self.fail(StepError::TaskIdMustBePersistent));
                }
                if !self.trigger.supports_variable_scope(*result_scope) {
                    return Err(self.fail(StepError::NotAvailable {
                        action: "dynamic task ID",
                        trigger: self.trigger.name(),
                    }));
                }
                if check_name(event_name).is_err() {
                    return Err(self.fail(StepError::InvalidCustomEventName(event_name.clone())));
                }
                if !self.custom_event_names.contains(event_name.as_str()) {
                    return Err(self.fail(StepError::UnknownCustomEvent(event_name.clone())));
                }
                Step::ScheduleTask {
                    timestamp: self.check_expr(timestamp)?,
                    event_name: event_name.clone(),
                    payload: self.check_expr(payload)?,
                    result_scope: *result_scope,
                    result_name: self.check_var(*result_scope, result_name)?,
                }
            }
            Statement::CancelTask { task_id } => Step::CancelTask {
                task_id: self.check_expr(task_id)?,
            },
            Statement::Wait { seconds } => {
                if *seconds == 0 || *seconds > MAX_WAIT_SECONDS {
                    return Err(self.fail(StepError::InvalidWait));
                }
                self.can_show_modal = false;
                Step::Wait(*seconds)
            }
            Statement::WaitUntil { timestamp } => {
                self.can_show_modal = false;
                Step::WaitUntil(self.check_expr(timestamp)?)
            }
            Statement::CallSubflow { name, arguments } => {
                self.call_subflow(name, arguments, nesting)?
            }
            Statement::EmitCustomEvent { name, payload } => {
                if check_name(name).is_err() {
                    return Err(self.fail(StepError::InvalidCustomEventName(name.clone())));
                }
                if !self.custom_event_names.contains(name.as_str()) {
                    return Err(self.fail(StepError::UnknownCustomEvent(name.clone())));
                }
                Step::EmitCustomEvent {
                    name: name.clone(),
                    payload: self.check_expr(payload)?,
                }
            }
            Statement::Return { value } => {
                if self.subflow_stack.is_empty() {
                    return Err(self.fail(StepError::ReturnOutsideSubflow));
                }
                Step::Return(
                    value
                        .as_ref()
                        .map(|value| self.check_expr(value))
                        .transpose()?,
                )
            }
            Statement::Stop {} => Step::Stop,
            Statement::Repeat {
                count,
                index_var,
                body,
            } => {
                let count = self.check_expr(count)?;
                let index_var = index_var
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(|name| self.check_var(Scope::Local, name))
                    .transpose()?;
                self.can_show_modal = false;
                self.loop_depth += 1;
                let compiled_body = self.sub_block(Branch::Then, body, nesting);
                self.loop_depth -= 1;
                Step::Repeat {
                    count,
                    index_var,
                    body: compiled_body?,
                }
            }
            Statement::ForEach {
                list,
                separator,
                item_var,
                body,
            } => {
                let list = self.check_expr(list)?;
                check_separator(separator).map_err(|err| self.fail(err))?;
                let item_var = self.check_var(Scope::Local, item_var.trim())?;
                self.can_show_modal = false;
                self.loop_depth += 1;
                let compiled_body = self.sub_block(Branch::Then, body, nesting);
                self.loop_depth -= 1;
                Step::ForEach {
                    list,
                    separator: separator.clone(),
                    item_var,
                    body: compiled_body?,
                }
            }
            Statement::ForEachValue {
                list,
                item_var,
                index_var,
                body,
            } => {
                let list = self.check_expr(list)?;
                let item_var = self.check_var(Scope::Local, item_var.trim())?;
                let index_var = index_var
                    .as_deref()
                    .map(str::trim)
                    .filter(|name| !name.is_empty())
                    .map(|name| self.check_var(Scope::Local, name))
                    .transpose()?;
                if index_var.as_deref() == Some(item_var.as_str()) {
                    return Err(self.fail(StepError::DuplicateNativeForEachLocal));
                }
                self.can_show_modal = false;
                self.loop_depth += 1;
                let compiled_body = self.sub_block(Branch::Then, body, nesting);
                self.loop_depth -= 1;
                Step::ForEachValue {
                    list,
                    item_var,
                    index_var,
                    body: compiled_body?,
                }
            }
            Statement::Break {} => {
                if self.loop_depth == 0 {
                    return Err(self.fail(StepError::BreakOutsideLoop));
                }
                Step::Break
            }
            Statement::Continue {} => {
                if self.loop_depth == 0 {
                    return Err(self.fail(StepError::ContinueOutsideLoop));
                }
                Step::Continue
            }
            Statement::Cooldown {
                scope,
                key,
                seconds,
                on_cooldown,
            } => {
                let key = self.check_var(*scope, key)?;
                let seconds = self.check_expr(seconds)?;
                if let Calc::Number(value) = seconds
                    && !(1..=MAX_COOLDOWN_SECONDS).contains(&value)
                {
                    return Err(self.fail(StepError::InvalidCooldown(value)));
                }
                let on_cooldown = self.sub_block(Branch::Then, on_cooldown, nesting)?;
                Step::Cooldown {
                    scope: *scope,
                    key,
                    seconds,
                    on_cooldown,
                }
            }
            Statement::Parallel { actions } => {
                if !(2..=MAX_PARALLEL_ACTIONS).contains(&actions.len())
                    || actions
                        .iter()
                        .any(|action| !is_parallel_safe_statement(action))
                {
                    return Err(self.fail(StepError::InvalidParallelActions));
                }
                self.can_show_modal = false;
                Step::Parallel(self.sub_block(Branch::Then, actions, nesting)?)
            }
            Statement::Retry {
                attempts,
                backoff_seconds,
                actions,
            } => {
                if !(1..=MAX_FLOW_RETRY_ATTEMPTS).contains(attempts) {
                    return Err(self.fail(StepError::InvalidFlowRetryAttempts));
                }
                if !(1..=MAX_FLOW_RETRY_BACKOFF_SECONDS).contains(backoff_seconds) {
                    return Err(self.fail(StepError::InvalidFlowRetryBackoff));
                }
                if actions.len() != 1 || !is_wrappable_statement(&actions[0]) {
                    return Err(self.fail(StepError::InvalidWrappedAction));
                }
                self.can_show_modal = false;
                let action = self.sub_block(Branch::Then, actions, nesting)?;
                Step::Retry {
                    attempts: *attempts,
                    backoff_seconds: *backoff_seconds,
                    action: Box::new(action.into_iter().next().expect("one checked action")),
                }
            }
            Statement::ActionTimeout { seconds, actions } => {
                if !(1..=MAX_FLOW_TIMEOUT_SECONDS).contains(seconds) {
                    return Err(self.fail(StepError::InvalidFlowTimeout));
                }
                if actions.len() != 1 || !is_wrappable_statement(&actions[0]) {
                    return Err(self.fail(StepError::InvalidWrappedAction));
                }
                self.can_show_modal = false;
                let action = self.sub_block(Branch::Then, actions, nesting)?;
                Step::ActionTimeout {
                    seconds: *seconds,
                    action: Box::new(action.into_iter().next().expect("one checked action")),
                }
            }
            Statement::Debounce {
                scope,
                key,
                seconds,
                event_name,
                payload,
            } => {
                if *scope == Scope::Local {
                    return Err(self.fail(StepError::DebounceMustBePersistent));
                }
                if !self.trigger.supports_variable_scope(*scope) {
                    return Err(self.fail(StepError::NotAvailable {
                        action: "saved debounce",
                        trigger: self.trigger.name(),
                    }));
                }
                let key = self.check_var(*scope, key)?;
                if check_name(event_name).is_err() {
                    return Err(self.fail(StepError::InvalidCustomEventName(event_name.clone())));
                }
                if !self.custom_event_names.contains(event_name.as_str()) {
                    return Err(self.fail(StepError::UnknownCustomEvent(event_name.clone())));
                }
                let seconds = self.check_expr(seconds)?;
                if let Calc::Number(value) = seconds
                    && !(1..=MAX_COOLDOWN_SECONDS).contains(&value)
                {
                    return Err(self.fail(StepError::InvalidCooldown(value)));
                }
                self.can_show_modal = false;
                Step::Debounce {
                    scope: *scope,
                    key,
                    seconds,
                    event_name: event_name.clone(),
                    payload: self.check_expr(payload)?,
                }
            }
            Statement::HttpRequest {
                method,
                url,
                query,
                headers,
                auth,
                retry,
                timeout_seconds,
                pagination,
                body,
                json_body,
            } => {
                let url = validate_http_url_template(url).map_err(|reason| self.fail(reason))?;
                let query = parse_http_query(query).map_err(|reason| self.fail(reason))?;
                let parsed_headers =
                    parse_http_headers(headers).map_err(|reason| self.fail(reason))?;
                let text_body = body.trim().to_owned();
                if text_body.chars().count() > MAX_HTTP_BODY_LEN {
                    return Err(self.fail(StepError::TextTooLong));
                }
                if !text_body.is_empty() && json_body.is_some() {
                    return Err(self.fail(StepError::ConflictingHttpBodies));
                }
                let body = match json_body {
                    Some(value) => Some(HttpBody::Json(self.check_expr(value)?)),
                    None => (!text_body.is_empty()).then_some(HttpBody::Text(text_body)),
                };
                if timeout_seconds
                    .is_some_and(|seconds| !(1..=MAX_HTTP_TIMEOUT_SECONDS).contains(&seconds))
                {
                    return Err(self.fail(StepError::InvalidHttpTimeout));
                }
                if let Some(retry) = retry {
                    if !(1..=MAX_HTTP_RETRY_ATTEMPTS).contains(&retry.attempts) {
                        return Err(self.fail(StepError::InvalidHttpRetryAttempts));
                    }
                    if !(1..=MAX_HTTP_BACKOFF_SECONDS).contains(&retry.backoff_seconds) {
                        return Err(self.fail(StepError::InvalidHttpRetryBackoff));
                    }
                }
                if let Some(pagination) = pagination {
                    if pagination.page_parameter.is_empty()
                        || pagination.page_parameter.len() > 64
                        || !pagination.page_parameter.chars().all(is_http_token_char)
                    {
                        return Err(self.fail(StepError::InvalidHttpPageParameter));
                    }
                    if !(1..=MAX_HTTP_PAGES).contains(&pagination.max_pages) {
                        return Err(self.fail(StepError::InvalidHttpPageCount));
                    }
                }
                Step::HttpRequest {
                    method: *method,
                    url,
                    query,
                    headers: parsed_headers,
                    auth: auth.clone(),
                    retry: *retry,
                    timeout_seconds: *timeout_seconds,
                    pagination: pagination.clone(),
                    body,
                }
            }
            Statement::DiscordRead {
                kind,
                identifier,
                auxiliary_id,
                attachment_index,
                limit,
            } => {
                if !(1..=100).contains(limit) {
                    return Err(self.fail(StepError::InvalidDiscordReadLimit(*limit)));
                }
                Step::DiscordRead {
                    kind: *kind,
                    identifier: self
                        .optional_text(
                            Some(identifier),
                            MAX_ID_TEMPLATE_LEN,
                            "Discord read identifier",
                        )
                        .map_err(|reason| self.fail(reason))?
                        .unwrap_or_default(),
                    auxiliary_id: self
                        .optional_text(
                            Some(auxiliary_id),
                            MAX_ID_TEMPLATE_LEN,
                            "Discord read auxiliary ID",
                        )
                        .map_err(|reason| self.fail(reason))?
                        .unwrap_or_default(),
                    attachment_index: *attachment_index,
                    limit: *limit,
                }
            }
            Statement::WebhookResponse {
                status,
                headers,
                body,
                json_body,
            } => {
                self.require(
                    matches!(
                        trigger,
                        TriggerKind::WebhookReceived | TriggerKind::SubflowStandalone
                    ),
                    "webhook response",
                )?;
                if !(200..=599).contains(status) {
                    return Err(self.fail(StepError::InvalidWebhookStatus(*status)));
                }
                let parsed_headers =
                    parse_http_headers(headers).map_err(|reason| self.fail(reason))?;
                if let Some((name, _)) = parsed_headers.iter().find(|(name, _)| {
                    RESERVED_WEBHOOK_RESPONSE_HEADERS.contains(&name.to_ascii_lowercase().as_str())
                }) {
                    return Err(self.fail(StepError::InvalidHttpHeader(format!(
                        "header `{name}` cannot be set on a webhook response"
                    ))));
                }
                let text_body = body.trim().to_owned();
                if text_body.chars().count() > MAX_HTTP_BODY_LEN {
                    return Err(self.fail(StepError::TextTooLong));
                }
                if !text_body.is_empty() && json_body.is_some() {
                    return Err(self.fail(StepError::ConflictingHttpBodies));
                }
                let body = match json_body {
                    Some(value) => Some(HttpBody::Json(self.check_expr(value)?)),
                    None => (!text_body.is_empty()).then_some(HttpBody::Text(text_body)),
                };
                Step::WebhookResponse {
                    status: *status,
                    headers: parsed_headers,
                    body,
                }
            }
        })
    }

    fn call_subflow(
        &mut self,
        name: &str,
        arguments: &[Expr],
        nesting: usize,
    ) -> Result<Step, CompileFailure> {
        let Some(&(sub_idx, subflow)) = self.subflows.get(name) else {
            return Err(self.fail(StepError::UnknownSubflow(name.to_owned())));
        };
        if self.subflow_stack.contains(&sub_idx) {
            return Err(self.fail(StepError::SubflowCycle(subflow.name.clone())));
        }
        if arguments.len() != subflow.parameters.len() {
            return Err(self.fail(StepError::SubflowArgumentCount {
                name: subflow.name.clone(),
                expected: subflow.parameters.len(),
                actual: arguments.len(),
            }));
        }
        let arguments = arguments
            .iter()
            .map(|argument| self.check_expr(argument))
            .collect::<Result<Vec<_>, _>>()?;
        let call_depth = self.subflow_stack.len() - usize::from(self.subflow.is_some());
        if call_depth >= MAX_SUBFLOW_DEPTH {
            return Err(self.fail(StepError::SubflowTooDeep));
        }
        self.subflow_stack.push(sub_idx);
        let result = self.block(&subflow.actions, nesting);
        self.subflow_stack.pop();
        Ok(Step::Subflow {
            parameters: subflow.parameters.clone(),
            arguments,
            steps: result?,
        })
    }

    fn reply_step(
        &mut self,
        content: &str,
        ephemeral: bool,
        embeds: &[EmbedSpec],
        components: &[ComponentRow],
        poll: Option<&PollSpec>,
        attachments: &[AttachmentSpec],
    ) -> Result<Step, CompileFailure> {
        self.require(
            self.trigger.is_interaction() || self.trigger.has_message(),
            "reply",
        )?;
        Ok(Step::Reply {
            message: self.check_message(content, embeds, components, poll, attachments, true)?,
            ephemeral: ephemeral && self.trigger.is_interaction(),
        })
    }

    fn modal_step(
        &mut self,
        id: &str,
        title: &str,
        inputs: &[ModalInputSpec],
    ) -> Result<Step, CompileFailure> {
        let id = check_component_id(id)
            .map_err(|()| self.fail(StepError::InvalidComponentId(id.to_owned())))?
            .to_owned();
        let title = self
            .required_text(title, MAX_MODAL_TITLE_LEN, "modal title")
            .map_err(|reason| self.fail(reason))?;
        if inputs.is_empty() || inputs.len() > MAX_MODAL_INPUTS {
            return Err(self.fail(StepError::InvalidModalInputCount));
        }

        let mut seen_ids = HashSet::with_capacity(inputs.len());
        let mut compiled_inputs = Vec::with_capacity(inputs.len());
        for input in inputs {
            let input_id = check_component_id(&input.id)
                .map_err(|()| self.fail(StepError::InvalidComponentId(input.id.clone())))?
                .to_owned();
            if !seen_ids.insert(input_id.clone()) {
                return Err(self.fail(StepError::DuplicateModalInputId(input_id)));
            }
            let label = self
                .required_text(&input.label, MAX_MODAL_LABEL_LEN, "modal input label")
                .map_err(|reason| self.fail(reason))?;
            let placeholder = self
                .optional_text(
                    input.placeholder.as_deref(),
                    MAX_MODAL_PLACEHOLDER_LEN,
                    "modal input placeholder",
                )
                .map_err(|reason| self.fail(reason))?;
            let value = self
                .optional_text(
                    input.value.as_deref(),
                    MAX_MODAL_VALUE_LEN,
                    "modal input value",
                )
                .map_err(|reason| self.fail(reason))?;
            if let Some(min) = input.min_length
                && usize::from(min) > MAX_MODAL_VALUE_LEN
            {
                return Err(self.fail(StepError::InvalidModalInputBounds(
                    input_id,
                    min,
                    MAX_MODAL_VALUE_LEN as u16,
                )));
            }
            if let Some(max) = input.max_length
                && (max == 0 || usize::from(max) > MAX_MODAL_VALUE_LEN)
            {
                return Err(self.fail(StepError::InvalidModalInputBounds(
                    input_id,
                    input.min_length.unwrap_or(0),
                    max,
                )));
            }
            if let (Some(min), Some(max)) = (input.min_length, input.max_length)
                && min > max
            {
                return Err(self.fail(StepError::InvalidModalInputBounds(input_id, min, max)));
            }
            compiled_inputs.push(CompiledModalInput {
                id: input_id,
                label,
                style: input.style,
                placeholder,
                required: input.required,
                min_length: input.min_length,
                max_length: input.max_length,
                value,
            });
        }
        Ok(Step::ShowModal {
            id,
            title,
            inputs: compiled_inputs,
        })
    }

    fn require(&self, allowed: bool, action: &'static str) -> Result<(), CompileFailure> {
        if allowed {
            Ok(())
        } else {
            Err(self.fail(StepError::NotAvailable {
                action,
                trigger: self.trigger.name(),
            }))
        }
    }

    fn timeout_step(
        &mut self,
        member_id: &str,
        seconds: u32,
        reason: &str,
    ) -> Result<Step, CompileFailure> {
        if seconds == 0 || seconds > MAX_TIMEOUT_SECONDS {
            return Err(self.fail(StepError::InvalidTimeout));
        }
        let (member_id, reason) = self.moderation_target("timeout", member_id, reason)?;
        Ok(Step::Timeout {
            member_id,
            seconds,
            reason,
        })
    }

    fn check_message(
        &mut self,
        content: &str,
        embeds: &[EmbedSpec],
        components: &[ComponentRow],
        poll: Option<&PollSpec>,
        attachments: &[AttachmentSpec],
        require_body: bool,
    ) -> Result<CompiledMessage, CompileFailure> {
        self.message(content, embeds, components, poll, attachments, require_body)
            .map_err(|reason| self.fail(reason))
    }

    fn id_or_template(&mut self, value: &str) -> Result<String, CompileFailure> {
        self.member_id(value).map_err(|reason| self.fail(reason))
    }

    fn member_role_id(
        &mut self,
        action: &'static str,
        role_id: &str,
    ) -> Result<String, CompileFailure> {
        self.require(self.trigger.has_member(), action)?;
        self.id_or_template(role_id)
    }

    fn check_var(&mut self, scope: Scope, name: &str) -> Result<String, CompileFailure> {
        self.variable(scope, name)
            .map_err(|reason| self.fail(reason))
    }

    fn require_persistent_storage(&mut self, scope: Scope) -> Result<(), CompileFailure> {
        if scope == Scope::Local {
            return Err(self.fail(StepError::AdvancedStorageMustBePersistent));
        }
        if !self.trigger.supports_variable_scope(scope) {
            return Err(self.fail(StepError::NotAvailable {
                action: "saved variable",
                trigger: self.trigger.name(),
            }));
        }
        Ok(())
    }

    fn check_mutex_name(&mut self, scope: Scope, name: &str) -> Result<String, CompileFailure> {
        let valid = !name.is_empty()
            && name.len() <= 24
            && name
                .bytes()
                .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_');
        if !valid {
            return Err(self.fail(StepError::InvalidMutexName(name.to_owned())));
        }
        let stored = format!("__mutex_{name}");
        self.saved.insert((scope, stored.clone()));
        Ok(stored)
    }

    fn moderation_target(
        &mut self,
        action: &'static str,
        member_id: &str,
        reason: &str,
    ) -> Result<(String, Option<String>), CompileFailure> {
        if !self.trigger.has_guild() {
            return Err(self.fail(StepError::NotAvailable {
                action,
                trigger: self.trigger.name(),
            }));
        }
        let member_id = self.member_id(member_id).map_err(|err| self.fail(err))?;
        let reason = self
            .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "moderation reason")
            .map_err(|err| self.fail(err))?;
        Ok((member_id, reason))
    }

    fn check_expr(&mut self, expr: &Expr) -> Result<Calc, CompileFailure> {
        self.in_expr(0, |this| this.expr(expr, 0))
            .map_err(|reason| self.fail(reason))
    }

    fn if_statement(
        &mut self,
        condition: &Expr,
        then_branch: &[Statement],
        else_branch: &[Statement],
        nesting: usize,
    ) -> Result<Step, CompileFailure> {
        let condition = self.check_expr(condition)?;
        let saved_modal_gate = self.can_show_modal;
        let then_steps = self.sub_block(Branch::Then, then_branch, nesting)?;
        let after_then = self.can_show_modal;
        self.can_show_modal = saved_modal_gate;
        let else_steps = self.sub_block(Branch::Else, else_branch, nesting)?;
        self.can_show_modal = after_then && self.can_show_modal;
        Ok(Step::If {
            condition,
            then_steps,
            else_steps,
        })
    }

    fn try_catch_statement(
        &mut self,
        try_branch: &[Statement],
        catch_branch: &[Statement],
        error_var: &str,
        nesting: usize,
    ) -> Result<Step, CompileFailure> {
        let error_var = self.check_var(Scope::Local, error_var)?;
        let saved_modal_gate = self.can_show_modal;
        let try_steps = self.sub_block(Branch::Then, try_branch, nesting)?;
        let after_try = self.can_show_modal;
        self.can_show_modal = saved_modal_gate;
        let catch_steps = self.sub_block(Branch::Else, catch_branch, nesting)?;
        self.can_show_modal = after_try && self.can_show_modal;
        Ok(Step::TryCatch {
            try_steps,
            catch_steps,
            error_var,
        })
    }

    fn switch_statement(
        &mut self,
        value: &Expr,
        cases: &[SwitchCase],
        default_branch: &[Statement],
        nesting: usize,
    ) -> Result<Step, CompileFailure> {
        if cases.is_empty() || cases.len() > 10 {
            return Err(self.fail(StepError::InvalidSwitchCases));
        }
        let value = self.check_expr(value)?;
        let saved_modal_gate = self.can_show_modal;
        let mut compiled_cases = Vec::with_capacity(cases.len());
        let mut can_show_modal = true;
        for case in cases {
            self.can_show_modal = saved_modal_gate;
            let case_value = self.check_expr(&case.value)?;
            let steps = self.sub_block(Branch::Then, &case.then_branch, nesting)?;
            can_show_modal &= self.can_show_modal;
            compiled_cases.push((case_value, steps));
        }
        self.can_show_modal = saved_modal_gate;
        let default_steps = self.sub_block(Branch::Else, default_branch, nesting)?;
        self.can_show_modal = can_show_modal && self.can_show_modal;
        Ok(Step::Switch {
            value,
            cases: compiled_cases,
            default_steps,
        })
    }

    fn sub_block(
        &mut self,
        branch: Branch,
        statements: &[Statement],
        nesting: usize,
    ) -> Result<Vec<Step>, CompileFailure> {
        let record = self.recording_steps();
        if record && let Some(current) = self.step_refs.last_mut() {
            current.branch = Some(branch);
        }
        let steps = self.block(statements, nesting + 1)?;
        if record && let Some(current) = self.step_refs.last_mut() {
            current.branch = None;
        }
        Ok(steps)
    }

    fn in_expr<T>(
        &mut self,
        slot: usize,
        f: impl FnOnce(&mut Self) -> Result<T, StepError>,
    ) -> Result<T, StepError> {
        self.expr_path.push(slot);
        let result = f(self);
        if result.is_ok() {
            self.expr_path.pop();
        }
        result
    }

    fn expr(&mut self, expr: &Expr, depth: usize) -> Result<Calc, StepError> {
        if depth > MAX_EXPR_DEPTH {
            return Err(StepError::ExpressionTooDeep);
        }
        let next = depth + 1;

        Ok(match expr {
            Expr::Null {} => Calc::Null,
            Expr::EmptyList {} => Calc::EmptyList,
            Expr::EmptyObject {} => Calc::EmptyObject,
            Expr::Text { value } => {
                if value.chars().count() > MAX_MESSAGE_LEN {
                    return Err(StepError::TextTooLong);
                }
                self.note_template(value);
                Calc::Text(value.clone())
            }
            Expr::Number { value } => Calc::Number(*value),
            Expr::Decimal { value } => {
                if value.trim().parse::<rust_decimal::Decimal>().is_err() {
                    return Err(StepError::InvalidDecimal(value.clone()));
                }
                Calc::Decimal(value.clone())
            }
            Expr::Boolean { value } => Calc::Bool(*value),
            Expr::Variable { scope, name } => Calc::Variable(*scope, self.variable(*scope, name)?),
            Expr::VariableDefault {
                scope,
                name,
                fallback,
            } => Calc::VariableDefault(
                *scope,
                self.variable(*scope, name)?,
                self.boxed(0, fallback, next)?,
            ),
            Expr::VariableKeys { scope, prefix } => {
                if *scope == Scope::Local {
                    return Err(StepError::VariableKeysMustBePersistent);
                }
                Calc::VariableKeys(*scope, self.variable_prefix(*scope, prefix)?)
            }
            Expr::StoredVariable { scope, name } => {
                if *scope == Scope::Local {
                    return Err(StepError::StoredVariableMustBePersistent);
                }
                if !self.trigger.supports_variable_scope(*scope) {
                    return Err(StepError::NotAvailable {
                        action: "saved variable",
                        trigger: self.trigger.name(),
                    });
                }
                Calc::StoredVariable(*scope, self.boxed(0, name, next)?)
            }
            Expr::Score {
                scope,
                name,
                participant,
            } => {
                if *scope == Scope::Local {
                    return Err(StepError::AdvancedStorageMustBePersistent);
                }
                Calc::Score(
                    *scope,
                    self.variable(*scope, name)?,
                    self.boxed(0, participant, next)?,
                )
            }
            Expr::Scoreboard { scope, name, limit } => {
                if *scope == Scope::Local {
                    return Err(StepError::AdvancedStorageMustBePersistent);
                }
                if !(1..=100).contains(limit) {
                    return Err(StepError::InvalidScoreboardLimit);
                }
                Calc::Scoreboard(*scope, self.variable(*scope, name)?, *limit)
            }
            Expr::Option { name } => {
                if !matches!(
                    self.trigger,
                    TriggerKind::Slash
                        | TriggerKind::SlashSubcommand
                        | TriggerKind::SubflowStandalone
                ) {
                    return Err(StepError::NotAvailable {
                        action: "option",
                        trigger: self.trigger.name(),
                    });
                }
                if !matches!(self.trigger, TriggerKind::SubflowStandalone)
                    && !self.options.iter().any(|option| &option.name == name)
                {
                    return Err(StepError::UnknownOption(name.clone()));
                }
                Calc::Option(name.clone())
            }
            Expr::Selected {} => {
                if !matches!(
                    self.trigger,
                    TriggerKind::SelectMenu | TriggerKind::SubflowStandalone
                ) {
                    return Err(StepError::NotAvailable {
                        action: "selected value",
                        trigger: self.trigger.name(),
                    });
                }
                Calc::Selected
            }
            Expr::ModalField { id } => {
                if !matches!(
                    self.trigger,
                    TriggerKind::ModalSubmit | TriggerKind::SubflowStandalone
                ) {
                    return Err(StepError::NotAvailable {
                        action: "modal field",
                        trigger: self.trigger.name(),
                    });
                }
                let id = check_component_id(id)
                    .map_err(|()| StepError::InvalidComponentId(id.clone()))?
                    .to_owned();
                Calc::ModalField(id)
            }
            Expr::MemberRoles {} => Calc::MemberRoles,
            Expr::MessageAttachmentUrls {} => Calc::MessageAttachmentUrls,
            Expr::MessageEmbeds {} => Calc::MessageEmbeds,
            Expr::Target { field } => {
                if !matches!(
                    self.trigger,
                    TriggerKind::UserCommand
                        | TriggerKind::MessageCommand
                        | TriggerKind::SubflowStandalone
                ) {
                    return Err(StepError::NotAvailable {
                        action: "target",
                        trigger: self.trigger.name(),
                    });
                }
                Calc::Target(*field)
            }
            Expr::CustomEventPayload { path } => {
                if !matches!(
                    self.trigger,
                    TriggerKind::CustomEvent | TriggerKind::SubflowStandalone
                ) {
                    return Err(StepError::NotAvailable {
                        action: "custom event payload",
                        trigger: self.trigger.name(),
                    });
                }
                Calc::CustomEventPayload(self.boxed(0, path, next)?)
            }
            Expr::CreatedTaskId {} => Calc::CreatedTaskId,
            Expr::WebhookPayload { path } => {
                if !matches!(
                    self.trigger,
                    TriggerKind::WebhookReceived | TriggerKind::SubflowStandalone
                ) {
                    return Err(StepError::NotAvailable {
                        action: "webhook payload",
                        trigger: self.trigger.name(),
                    });
                }
                Calc::WebhookPayload(self.boxed(0, path, next)?)
            }
            Expr::WebhookHeader { name } => {
                if !matches!(
                    self.trigger,
                    TriggerKind::WebhookReceived | TriggerKind::SubflowStandalone
                ) {
                    return Err(StepError::NotAvailable {
                        action: "webhook header",
                        trigger: self.trigger.name(),
                    });
                }
                Calc::WebhookHeader(self.boxed(0, name, next)?)
            }
            Expr::Mention { kind, id } => Calc::Mention(*kind, self.boxed(0, id, next)?),
            Expr::MessageLink {
                guild_id,
                channel_id,
                message_id,
            } => Calc::MessageLink(
                self.boxed(0, guild_id, next)?,
                self.boxed(1, channel_id, next)?,
                self.boxed(2, message_id, next)?,
            ),
            Expr::Random { min, max } => {
                Calc::Random(self.boxed(0, min, next)?, self.boxed(1, max, next)?)
            }
            Expr::GenerateUuid {} => Calc::GenerateUuid,
            Expr::Math { op, left, right } => {
                Calc::Math(*op, self.boxed(0, left, next)?, self.boxed(1, right, next)?)
            }
            Expr::NumberUnary { op, value } => Calc::NumberUnary(*op, self.boxed(0, value, next)?),
            Expr::NumberBinary { op, left, right } => {
                Calc::NumberBinary(*op, self.boxed(0, left, next)?, self.boxed(1, right, next)?)
            }
            Expr::Clamp { value, min, max } => Calc::Clamp(
                self.boxed(0, value, next)?,
                self.boxed(1, min, next)?,
                self.boxed(2, max, next)?,
            ),
            Expr::MapRange {
                value,
                from_min,
                from_max,
                to_min,
                to_max,
            } => Calc::MapRange(
                self.boxed(0, value, next)?,
                self.boxed(1, from_min, next)?,
                self.boxed(2, from_max, next)?,
                self.boxed(3, to_min, next)?,
                self.boxed(4, to_max, next)?,
            ),
            Expr::RandomDecimal { min, max } => {
                Calc::RandomDecimal(self.boxed(0, min, next)?, self.boxed(1, max, next)?)
            }
            Expr::IsEven { value } => Calc::IsEven(self.boxed(0, value, next)?),
            Expr::IsOdd { value } => Calc::IsOdd(self.boxed(0, value, next)?),
            Expr::IsNumber { value } => Calc::IsNumber(self.boxed(0, value, next)?),
            Expr::IsDiscordId { value } => Calc::IsDiscordId(self.boxed(0, value, next)?),
            Expr::IsEmail { value } => Calc::IsEmail(self.boxed(0, value, next)?),
            Expr::IsUrl { value } => Calc::IsUrl(self.boxed(0, value, next)?),
            Expr::Between {
                value,
                min,
                max,
                inclusive,
            } => Calc::Between {
                value: self.boxed(0, value, next)?,
                min: self.boxed(1, min, next)?,
                max: self.boxed(2, max, next)?,
                inclusive: *inclusive,
            },
            Expr::Compare { op, left, right } => {
                Calc::Compare(*op, self.boxed(0, left, next)?, self.boxed(1, right, next)?)
            }
            Expr::RegexMatches { text, pattern } => {
                Calc::RegexMatches(self.boxed(0, text, next)?, self.boxed(1, pattern, next)?)
            }
            Expr::RegexFindFirst { text, pattern } => {
                Calc::RegexFindFirst(self.boxed(0, text, next)?, self.boxed(1, pattern, next)?)
            }
            Expr::RegexFindAll { text, pattern } => {
                Calc::RegexFindAll(self.boxed(0, text, next)?, self.boxed(1, pattern, next)?)
            }
            Expr::RegexReplace {
                text,
                pattern,
                replacement,
            } => Calc::RegexReplace(
                self.boxed(0, text, next)?,
                self.boxed(1, pattern, next)?,
                self.boxed(2, replacement, next)?,
            ),
            Expr::RegexNamedGroup {
                text,
                pattern,
                group,
            } => Calc::RegexNamedGroup(
                self.boxed(0, text, next)?,
                self.boxed(1, pattern, next)?,
                self.boxed(2, group, next)?,
            ),
            Expr::RegexIsValid { pattern } => Calc::RegexIsValid(self.boxed(0, pattern, next)?),
            Expr::And { left, right } => {
                Calc::And(self.boxed(0, left, next)?, self.boxed(1, right, next)?)
            }
            Expr::Or { left, right } => {
                Calc::Or(self.boxed(0, left, next)?, self.boxed(1, right, next)?)
            }
            Expr::Xor { left, right } => {
                Calc::Xor(self.boxed(0, left, next)?, self.boxed(1, right, next)?)
            }
            Expr::Not { value } => Calc::Not(self.boxed(0, value, next)?),
            Expr::HasRole { role_id } => {
                if !self.trigger.has_member() || matches!(self.trigger, TriggerKind::ReactionRemove)
                {
                    return Err(StepError::NotAvailable {
                        action: "role check",
                        trigger: self.trigger.name(),
                    });
                }
                Calc::HasRole(parse_id(role_id)?)
            }
            Expr::HasAnyRole { roles } => {
                if !self.trigger.has_member() || matches!(self.trigger, TriggerKind::ReactionRemove)
                {
                    return Err(StepError::NotAvailable {
                        action: "role check",
                        trigger: self.trigger.name(),
                    });
                }
                Calc::HasAnyRole(self.boxed(0, roles, next)?)
            }
            Expr::HasAllRoles { roles } => {
                if !self.trigger.has_member() || matches!(self.trigger, TriggerKind::ReactionRemove)
                {
                    return Err(StepError::NotAvailable {
                        action: "role check",
                        trigger: self.trigger.name(),
                    });
                }
                Calc::HasAllRoles(self.boxed(0, roles, next)?)
            }
            Expr::HasPermission { permission } => {
                if !self.trigger.supports_interaction_permissions() {
                    return Err(StepError::NotAvailable {
                        action: "permission check",
                        trigger: self.trigger.name(),
                    });
                }
                Calc::HasPermission(*permission)
            }
            Expr::MemberIsTimedOut {} => Calc::MemberIsTimedOut,
            Expr::UserAccountAge {} => Calc::UserAccountAge,
            Expr::MemberJoinAge {} => Calc::MemberJoinAge,
            Expr::TextOp { op, value } => Calc::TextOp(*op, self.boxed(0, value, next)?),
            Expr::TextReplace { text, from, to } => Calc::TextReplace(
                self.boxed(0, text, next)?,
                self.boxed(1, from, next)?,
                self.boxed(2, to, next)?,
            ),
            Expr::TextReplaceFirst { text, from, to } => Calc::TextReplaceFirst(
                self.boxed(0, text, next)?,
                self.boxed(1, from, next)?,
                self.boxed(2, to, next)?,
            ),
            Expr::TextSubstring {
                text,
                start,
                length,
            } => Calc::TextSubstring(
                self.boxed(0, text, next)?,
                self.boxed(1, start, next)?,
                self.boxed(2, length, next)?,
            ),
            Expr::TextCharAt { text, index } => {
                Calc::TextCharAt(self.boxed(0, text, next)?, self.boxed(1, index, next)?)
            }
            Expr::TextIndexOf { text, search } => {
                Calc::TextIndexOf(self.boxed(0, text, next)?, self.boxed(1, search, next)?)
            }
            Expr::TextTruncate {
                text,
                length,
                suffix,
            } => Calc::TextTruncate(
                self.boxed(0, text, next)?,
                self.boxed(1, length, next)?,
                suffix.clone(),
            ),
            Expr::TextPad {
                text,
                length,
                fill,
                end,
            } => Calc::TextPad {
                text: self.boxed(0, text, next)?,
                length: self.boxed(1, length, next)?,
                fill: self.boxed(2, fill, next)?,
                end: *end,
            },
            Expr::TextRepeat { text, count } => {
                Calc::TextRepeat(self.boxed(0, text, next)?, self.boxed(1, count, next)?)
            }
            Expr::ParseNumber { value, integer } => Calc::ParseNumber {
                value: self.boxed(0, value, next)?,
                integer: *integer,
            },
            Expr::FormatNumber { value, decimals } => {
                Calc::FormatNumber(self.boxed(0, value, next)?, self.boxed(1, decimals, next)?)
            }
            Expr::ParseBoolean { value } => Calc::ParseBoolean(self.boxed(0, value, next)?),
            Expr::SplitText { text, separator } => {
                check_separator(separator)?;
                Calc::SplitText {
                    text: self.boxed(0, text, next)?,
                    separator: separator.clone(),
                }
            }
            Expr::JoinList { list, separator } => {
                check_separator(separator)?;
                Calc::JoinList {
                    list: self.boxed(0, list, next)?,
                    separator: separator.clone(),
                }
            }
            Expr::CsvParse { value } => Calc::CsvParse(self.boxed(0, value, next)?),
            Expr::CsvStringify { list } => Calc::CsvStringify(self.boxed(0, list, next)?),
            Expr::ListFirst { list } => Calc::ListFirst(self.boxed(0, list, next)?),
            Expr::ListLast { list } => Calc::ListLast(self.boxed(0, list, next)?),
            Expr::ListSlice {
                list,
                start,
                length,
            } => Calc::ListSlice(
                self.boxed(0, list, next)?,
                self.boxed(1, start, next)?,
                self.boxed(2, length, next)?,
            ),
            Expr::ListReverse { list } => Calc::ListReverse(self.boxed(0, list, next)?),
            Expr::ListSort { list } => Calc::ListSort(self.boxed(0, list, next)?),
            Expr::ListShuffle { list } => Calc::ListShuffle(self.boxed(0, list, next)?),
            Expr::ListUnique { list } => Calc::ListUnique(self.boxed(0, list, next)?),
            Expr::ListFilterEmpty { list } => Calc::ListFilterEmpty(self.boxed(0, list, next)?),
            Expr::ListLengthNative { list } => Calc::ListLengthNative(self.boxed(0, list, next)?),
            Expr::ListContainsValue { list, item } => {
                Calc::ListContainsValue(self.boxed(0, list, next)?, self.boxed(1, item, next)?)
            }
            Expr::ListCountValue { list, item } => {
                Calc::ListCountValue(self.boxed(0, list, next)?, self.boxed(1, item, next)?)
            }
            Expr::ListIndexOf { list, item } => {
                Calc::ListIndexOf(self.boxed(0, list, next)?, self.boxed(1, item, next)?)
            }
            Expr::ListSet { list, index, item } => Calc::ListSet(
                self.boxed(0, list, next)?,
                self.boxed(1, index, next)?,
                self.boxed(2, item, next)?,
            ),
            Expr::ListAppendNative { list, item } => {
                Calc::ListAppendNative(self.boxed(0, list, next)?, self.boxed(1, item, next)?)
            }
            Expr::ListConcat { left, right } => {
                Calc::ListConcat(self.boxed(0, left, next)?, self.boxed(1, right, next)?)
            }
            Expr::ListRemoveValue { list, item } => {
                Calc::ListRemoveValue(self.boxed(0, list, next)?, self.boxed(1, item, next)?)
            }
            Expr::ListRemoveAt { list, index } => {
                Calc::ListRemoveAt(self.boxed(0, list, next)?, self.boxed(1, index, next)?)
            }
            Expr::JsonParse { value } => Calc::JsonParse(self.boxed(0, value, next)?),
            Expr::JsonStringify { value } => Calc::JsonStringify(self.boxed(0, value, next)?),
            Expr::JsonPath { value, path } => {
                Calc::JsonPath(self.boxed(0, value, next)?, self.boxed(1, path, next)?)
            }
            Expr::ObjectCreate { key, value } => {
                Calc::ObjectCreate(self.boxed(0, key, next)?, self.boxed(1, value, next)?)
            }
            Expr::ObjectGet { object, key } => {
                Calc::ObjectGet(self.boxed(0, object, next)?, self.boxed(1, key, next)?)
            }
            Expr::ObjectHasKey { object, key } => {
                Calc::ObjectHasKey(self.boxed(0, object, next)?, self.boxed(1, key, next)?)
            }
            Expr::ObjectSet { object, key, value } => Calc::ObjectSet(
                self.boxed(0, object, next)?,
                self.boxed(1, key, next)?,
                self.boxed(2, value, next)?,
            ),
            Expr::ObjectRemove { object, key } => {
                Calc::ObjectRemove(self.boxed(0, object, next)?, self.boxed(1, key, next)?)
            }
            Expr::ObjectKeys { object } => Calc::ObjectKeys(self.boxed(0, object, next)?),
            Expr::ObjectValues { object } => Calc::ObjectValues(self.boxed(0, object, next)?),
            Expr::ObjectEntries { object } => Calc::ObjectEntries(self.boxed(0, object, next)?),
            Expr::ObjectMerge { left, right } => {
                Calc::ObjectMerge(self.boxed(0, left, next)?, self.boxed(1, right, next)?)
            }
            Expr::RandomChoice { items } => {
                if items.chars().count() > MAX_MESSAGE_LEN {
                    return Err(StepError::TextTooLong);
                }
                let count = items
                    .split(',')
                    .map(str::trim)
                    .filter(|item| !item.is_empty())
                    .count();
                if count == 0 || count > MAX_RANDOM_CHOICE_ITEMS {
                    return Err(StepError::InvalidRandomChoices);
                }
                self.note_template(items);
                Calc::RandomChoice(items.clone())
            }
            Expr::RandomChoiceWeighted { items, weights } => Calc::RandomChoiceWeighted(
                self.boxed(0, items, next)?,
                self.boxed(1, weights, next)?,
            ),
            Expr::DiscordTimestamp {
                offset_seconds,
                style,
            } => Calc::DiscordTimestamp(self.boxed(0, offset_seconds, next)?, *style),
            Expr::DateNow {} => Calc::DateNow,
            Expr::DateParseIso { value } => Calc::DateParseIso(self.boxed(0, value, next)?),
            Expr::DateFromParts {
                year,
                month,
                day,
                hour,
                minute,
                second,
            } => Calc::DateFromParts(
                self.boxed(0, year, next)?,
                self.boxed(1, month, next)?,
                self.boxed(2, day, next)?,
                self.boxed(3, hour, next)?,
                self.boxed(4, minute, next)?,
                self.boxed(5, second, next)?,
            ),
            Expr::DateFromPartsTimezone {
                year,
                month,
                day,
                hour,
                minute,
                second,
                timezone,
            } => Calc::DateFromPartsTimezone(
                self.boxed(0, year, next)?,
                self.boxed(1, month, next)?,
                self.boxed(2, day, next)?,
                self.boxed(3, hour, next)?,
                self.boxed(4, minute, next)?,
                self.boxed(5, second, next)?,
                self.boxed(6, timezone, next)?,
            ),
            Expr::DateAdd {
                timestamp,
                amount,
                unit,
            } => Calc::DateAdd(
                self.boxed(0, timestamp, next)?,
                self.boxed(1, amount, next)?,
                *unit,
            ),
            Expr::DateDifference { from, to, unit } => {
                Calc::DateDifference(self.boxed(0, from, next)?, self.boxed(1, to, next)?, *unit)
            }
            Expr::DatePart { timestamp, part } => {
                Calc::DatePart(self.boxed(0, timestamp, next)?, *part)
            }
            Expr::DatePartTimezone {
                timestamp,
                timezone,
                part,
            } => Calc::DatePartTimezone(
                self.boxed(0, timestamp, next)?,
                self.boxed(1, timezone, next)?,
                *part,
            ),
            Expr::DateFormat { timestamp, format } => {
                Calc::DateFormat(self.boxed(0, timestamp, next)?, *format)
            }
            Expr::DateFormatOffset {
                timestamp,
                offset_minutes,
                format,
            } => Calc::DateFormatOffset(
                self.boxed(0, timestamp, next)?,
                self.boxed(1, offset_minutes, next)?,
                *format,
            ),
            Expr::DateFormatTimezone {
                timestamp,
                timezone,
                format,
            } => Calc::DateFormatTimezone(
                self.boxed(0, timestamp, next)?,
                self.boxed(1, timezone, next)?,
                *format,
            ),
            Expr::DateBoundary { timestamp, end } => {
                Calc::DateBoundary(self.boxed(0, timestamp, next)?, *end)
            }
            Expr::DateBoundaryTimezone {
                timestamp,
                timezone,
                end,
            } => Calc::DateBoundaryTimezone(
                self.boxed(0, timestamp, next)?,
                self.boxed(1, timezone, next)?,
                *end,
            ),
            Expr::DiscordTimestampAt { timestamp, style } => {
                Calc::DiscordTimestampAt(self.boxed(0, timestamp, next)?, *style)
            }
            Expr::Ternary {
                condition,
                when_true,
                when_false,
            } => Calc::Ternary(
                self.boxed(0, condition, next)?,
                self.boxed(1, when_true, next)?,
                self.boxed(2, when_false, next)?,
            ),
            Expr::VarExists { scope, name } => {
                Calc::VarExists(*scope, self.variable(*scope, name)?)
            }
            Expr::IsEmpty { value } => Calc::IsEmpty(self.boxed(0, value, next)?),
            Expr::IsDefined { value } => Calc::IsDefined(self.boxed(0, value, next)?),
            Expr::ValueType { value } => Calc::ValueType(self.boxed(0, value, next)?),
            Expr::ValueLength { value } => Calc::ValueLength(self.boxed(0, value, next)?),
            Expr::SameType { left, right } => {
                Calc::SameType(self.boxed(0, left, next)?, self.boxed(1, right, next)?)
            }
            Expr::TextConcat { left, right } => {
                Calc::TextConcat(self.boxed(0, left, next)?, self.boxed(1, right, next)?)
            }
            Expr::Coalesce { value, fallback } => {
                Calc::Coalesce(self.boxed(0, value, next)?, self.boxed(1, fallback, next)?)
            }
            Expr::ListLength { list, separator } => {
                check_separator(separator)?;
                Calc::ListLength {
                    list: self.boxed(0, list, next)?,
                    separator: separator.clone(),
                }
            }
            Expr::ListGet {
                list,
                separator,
                index,
            } => {
                check_separator(separator)?;
                Calc::ListGet {
                    list: self.boxed(0, list, next)?,
                    separator: separator.clone(),
                    index: self.boxed(1, index, next)?,
                }
            }
            Expr::ListContains {
                list,
                separator,
                item,
                case_sensitive,
            } => {
                check_separator(separator)?;
                Calc::ListContains {
                    list: self.boxed(0, list, next)?,
                    separator: separator.clone(),
                    item: self.boxed(1, item, next)?,
                    case_sensitive: *case_sensitive,
                }
            }
            Expr::ListAppend {
                list,
                separator,
                item,
                unique,
            } => {
                check_separator(separator)?;
                Calc::ListAppend {
                    list: self.boxed(0, list, next)?,
                    separator: separator.clone(),
                    item: self.boxed(1, item, next)?,
                    unique: *unique,
                }
            }
            Expr::ListRemove {
                list,
                separator,
                item,
                case_sensitive,
            } => {
                check_separator(separator)?;
                Calc::ListRemove {
                    list: self.boxed(0, list, next)?,
                    separator: separator.clone(),
                    item: self.boxed(1, item, next)?,
                    case_sensitive: *case_sensitive,
                }
            }
        })
    }

    fn boxed(&mut self, slot: usize, expr: &Expr, depth: usize) -> Result<Box<Calc>, StepError> {
        self.in_expr(slot, |this| this.expr(expr, depth))
            .map(Box::new)
    }
}

fn statement_requires_guild_context(statement: &Statement) -> bool {
    matches!(
        statement,
        Statement::CreateChannel { .. }
            | Statement::DeleteChannel { .. }
            | Statement::SetChannelPermission { .. }
            | Statement::UpdateChannel { .. }
            | Statement::AddRole { .. }
            | Statement::RemoveRole { .. }
            | Statement::SetMemberRole { .. }
            | Statement::SetNickname { .. }
            | Statement::Timeout { .. }
            | Statement::RemoveTimeout { .. }
            | Statement::Kick { .. }
            | Statement::Ban { .. }
            | Statement::Unban { .. }
            | Statement::ModerateVoice { .. }
            | Statement::CreateRole { .. }
            | Statement::UpdateRole { .. }
            | Statement::SetRolePosition { .. }
            | Statement::DeleteRole { .. }
            | Statement::UpdateGuild { .. }
            | Statement::UpdateGuildWidget { .. }
            | Statement::UpdateGuildRulesChannel { .. }
            | Statement::UpdateGuildPublicUpdatesChannel { .. }
            | Statement::UpdateGuildSystemChannel { .. }
            | Statement::CreateGuildSticker { .. }
            | Statement::UpdateGuildSticker { .. }
            | Statement::DeleteGuildSticker { .. }
            | Statement::CreateGuildEmoji { .. }
            | Statement::UpdateGuildEmoji { .. }
            | Statement::DeleteGuildEmoji { .. }
            | Statement::CreateAutoModRule { .. }
            | Statement::UpdateAutoModRule { .. }
            | Statement::DeleteAutoModRule { .. }
            | Statement::CreateInvite { .. }
            | Statement::DeleteInvite { .. }
            | Statement::CreateScheduledEvent { .. }
            | Statement::UpdateScheduledEvent { .. }
            | Statement::DeleteScheduledEvent { .. }
            | Statement::CreateStageInstance { .. }
            | Statement::UpdateStageInstance { .. }
            | Statement::DeleteStageInstance { .. }
            | Statement::CreateWebhook { .. }
            | Statement::UpdateWebhook { .. }
            | Statement::DeleteWebhook { .. }
    )
}

fn check_separator(separator: &str) -> Result<(), StepError> {
    if separator.is_empty() || separator.chars().count() > 16 {
        return Err(StepError::InvalidSeparator);
    }
    Ok(())
}

impl Checker<'_> {
    fn compile_embeds(&mut self, embeds: &[EmbedSpec]) -> Result<Vec<CompiledEmbed>, StepError> {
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
        Ok(compiled_embeds)
    }

    fn message(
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
        self.component_loc = None;
        let compiled_poll = poll.map(|spec| self.poll(spec)).transpose()?;
        let compiled_attachments = self.attachments(attachments)?;

        if require_body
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
        })
    }

    fn poll(&mut self, spec: &PollSpec) -> Result<CompiledPoll, StepError> {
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
            let emoji = optional_emoji(answer.emoji.as_deref())?;
            answers.push(CompiledPollAnswer { text, emoji });
        }
        Ok(CompiledPoll {
            question,
            answers,
            duration_hours: spec.duration_hours,
            allow_multiselect: spec.allow_multiselect,
        })
    }

    fn attachments(
        &mut self,
        specs: &[AttachmentSpec],
    ) -> Result<Vec<CompiledAttachment>, StepError> {
        if specs.len() > MAX_ATTACHMENTS {
            return Err(StepError::TooManyAttachments);
        }
        let mut compiled = Vec::with_capacity(specs.len());
        for spec in specs {
            let filename = check_filename(&spec.filename)?;
            let content = self.required_text(
                &spec.content,
                MAX_ATTACHMENT_CONTENT_LEN,
                "attachment content",
            )?;
            compiled.push(CompiledAttachment { filename, content });
        }
        Ok(compiled)
    }

    fn optional_content(&mut self, content: &str) -> Result<Option<String>, StepError> {
        if content.trim().is_empty() {
            return Ok(None);
        }
        if content.chars().count() > MAX_MESSAGE_LEN {
            return Err(StepError::ContentTooLong);
        }
        self.note_template(content);
        Ok(Some(content.to_owned()))
    }

    fn optional_text(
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

    fn required_text(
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

    fn member_id(&mut self, value: &str) -> Result<String, StepError> {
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

    fn set_embed_part(&mut self, index: usize, part: Option<EmbedPart>) {
        self.embed_loc = Some(EmbedLocation { index, part });
    }

    fn embed(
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
                icon_url: optional_url(author.icon_url.as_deref(), MAX_URL_LEN)?,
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
                icon_url: optional_url(footer.icon_url.as_deref(), MAX_URL_LEN)?,
            }),
            None => None,
        };
        self.set_embed_part(embed_idx, Some(EmbedPart::Thumbnail));
        let thumbnail_url = spec
            .thumbnail_url
            .as_deref()
            .map(|raw| parse_url(raw, MAX_URL_LEN))
            .transpose()?;
        self.set_embed_part(embed_idx, Some(EmbedPart::Image));
        let image_url = spec
            .image_url
            .as_deref()
            .map(|raw| parse_url(raw, MAX_URL_LEN))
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

    fn embed_fields(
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

    fn components(
        &mut self,
        rows: &[ComponentRow],
    ) -> Result<Vec<CompiledComponentRow>, StepError> {
        if rows.len() > MAX_COMPONENT_ROWS {
            self.component_loc = Some(ComponentLocation {
                row: MAX_COMPONENT_ROWS,
                button: None,
                option: None,
            });
            return Err(StepError::TooManyComponentRows);
        }
        let mut seen_ids = HashSet::new();
        let mut compiled = Vec::with_capacity(rows.len());
        for (row_idx, row) in rows.iter().enumerate() {
            self.component_loc = Some(ComponentLocation {
                row: row_idx,
                button: None,
                option: None,
            });
            compiled.push(match row {
                ComponentRow::Buttons { buttons } => {
                    if buttons.is_empty() || buttons.len() > MAX_ROW_BUTTONS {
                        return Err(StepError::InvalidRowButtons);
                    }
                    let mut compiled_buttons = Vec::with_capacity(buttons.len());
                    for (btn_idx, button) in buttons.iter().enumerate() {
                        self.component_loc = Some(ComponentLocation {
                            row: row_idx,
                            button: Some(btn_idx),
                            option: None,
                        });
                        compiled_buttons.push(self.button(button, &mut seen_ids)?);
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
                    row_idx,
                    id,
                    placeholder.as_deref(),
                    *min_values,
                    *max_values,
                    *disabled,
                    options,
                    &mut seen_ids,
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
                    id,
                    *kind,
                    placeholder.as_deref(),
                    *min_values,
                    *max_values,
                    *disabled,
                    channel_types,
                    &mut seen_ids,
                )?,
            });
        }
        Ok(compiled)
    }

    fn button(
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
                let emoji = optional_emoji(emoji.as_deref())?;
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
                let emoji = optional_emoji(emoji.as_deref())?;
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

    #[allow(clippy::too_many_arguments)]
    fn select_menu(
        &mut self,
        row_idx: usize,
        id: &str,
        placeholder: Option<&str>,
        min_values: Option<u8>,
        max_values: Option<u8>,
        disabled: bool,
        options: &[SelectOptionSpec],
        seen_ids: &mut HashSet<String>,
    ) -> Result<CompiledComponentRow, StepError> {
        let id = check_component_id(id)
            .map_err(|()| StepError::InvalidComponentId(id.to_owned()))?
            .to_owned();
        if !seen_ids.insert(id.clone()) {
            return Err(StepError::DuplicateComponentId(id));
        }
        let placeholder = self.optional_text(
            placeholder,
            MAX_SELECT_PLACEHOLDER_LEN,
            "select menu placeholder",
        )?;
        if options.is_empty() || options.len() > MAX_SELECT_OPTIONS {
            return Err(StepError::InvalidSelectOptionCount);
        }
        let min = min_values.unwrap_or(1);
        let max = max_values.unwrap_or(1);
        if min == 0 || max == 0 || min > max || usize::from(max) > options.len() {
            return Err(StepError::InvalidSelectBounds {
                min,
                max,
                options: options.len(),
            });
        }

        let mut seen_values = HashSet::with_capacity(options.len());
        let mut compiled_options = Vec::with_capacity(options.len());
        let mut defaults = 0usize;
        for (opt_idx, option) in options.iter().enumerate() {
            self.component_loc = Some(ComponentLocation {
                row: row_idx,
                button: None,
                option: Some(opt_idx),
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
            let emoji = optional_emoji(option.emoji.as_deref())?;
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
        self.component_loc = Some(ComponentLocation {
            row: row_idx,
            button: None,
            option: None,
        });
        if defaults > usize::from(max) {
            return Err(StepError::TooManyDefaultOptions);
        }

        Ok(CompiledComponentRow::SelectMenu {
            id,
            placeholder,
            min_values: min,
            max_values: max,
            disabled,
            options: compiled_options,
        })
    }

    #[allow(clippy::too_many_arguments)]
    fn entity_select_menu(
        &mut self,
        id: &str,
        kind: EntitySelectKind,
        placeholder: Option<&str>,
        min_values: Option<u8>,
        max_values: Option<u8>,
        disabled: bool,
        channel_types: &[ChannelFilter],
        seen_ids: &mut HashSet<String>,
    ) -> Result<CompiledComponentRow, StepError> {
        let id = check_component_id(id)
            .map_err(|()| StepError::InvalidComponentId(id.to_owned()))?
            .to_owned();
        if !seen_ids.insert(id.clone()) {
            return Err(StepError::DuplicateComponentId(id));
        }
        let placeholder = self.optional_text(
            placeholder,
            MAX_SELECT_PLACEHOLDER_LEN,
            "select menu placeholder",
        )?;
        let min = min_values.unwrap_or(1);
        let max = max_values.unwrap_or(1);
        if min == 0 || max == 0 || min > max || max > 25 {
            return Err(StepError::InvalidSelectBounds {
                min,
                max,
                options: 25,
            });
        }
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
            disabled,
            channel_types,
        })
    }

    fn variable(&mut self, scope: Scope, name: &str) -> Result<String, StepError> {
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

    fn variable_prefix(&mut self, scope: Scope, prefix: &str) -> Result<String, StepError> {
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
    fn note_template(&mut self, template: &str) {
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

fn is_storage_mutation(statement: &Statement) -> bool {
    matches!(
        statement,
        Statement::SetVariable { .. }
            | Statement::SetStoredVariable { .. }
            | Statement::SetVariableTtl { .. }
            | Statement::ChangeVariable { .. }
            | Statement::CompareAndSetVariable { .. }
            | Statement::DeleteVariable { .. }
            | Statement::AppendVariableList { .. }
            | Statement::RemoveVariableList { .. }
            | Statement::SetVariableObjectField { .. }
            | Statement::Transaction { .. }
            | Statement::AcquireMutex { .. }
            | Statement::ReleaseMutex { .. }
            | Statement::SetScore { .. }
            | Statement::ChangeScore { .. }
    )
}

/// Parallel branches deliberately exclude replies, mutations and created-resource chains: they
/// would otherwise race over interaction state or make a later block depend on branch order.
fn is_parallel_safe_statement(statement: &Statement) -> bool {
    matches!(
        statement,
        Statement::HttpRequest { .. }
            | Statement::IncrementMetric { .. }
            | Statement::NotifyOwner { .. }
            | Statement::DebugLog { .. }
            | Statement::TraceBranch { .. }
    )
}

/// Retrying an arbitrary mutation could duplicate moderation, messages, or third-party writes.
/// Keep wrappers on idempotent Discord reads, typing, and HTTP GET requests only.
fn is_wrappable_statement(statement: &Statement) -> bool {
    matches!(
        statement,
        Statement::HttpRequest {
            method: HttpMethod::Get,
            ..
        } | Statement::DiscordRead { .. }
            | Statement::TriggerTyping { .. }
    )
}

fn check_name(name: &str) -> Result<(), HandlerError> {
    let valid = !name.is_empty()
        && name.len() <= MAX_NAME_LEN
        && name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_');
    if valid {
        Ok(())
    } else {
        Err(HandlerError::InvalidName(name.to_owned()))
    }
}

fn check_subflow_parameters(subflow: &Subflow) -> Result<(), HandlerError> {
    if subflow.parameters.len() > MAX_SUBFLOW_PARAMETERS {
        return Err(HandlerError::InvalidSubflowParameters(subflow.name.clone()));
    }
    let mut seen = HashSet::new();
    for parameter in &subflow.parameters {
        let valid = !parameter.is_empty()
            && parameter.len() <= MAX_NAME_LEN
            && parameter
                .bytes()
                .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_');
        if !valid || !seen.insert(parameter) {
            return Err(HandlerError::InvalidSubflowParameters(subflow.name.clone()));
        }
    }
    Ok(())
}

fn check_description(description: &str) -> Result<(), HandlerError> {
    let length = description.chars().count();
    if length == 0 || length > MAX_DESCRIPTION_LEN || description.trim().is_empty() {
        Err(HandlerError::InvalidDescription)
    } else {
        Ok(())
    }
}

fn option_char_count(option: &CommandOption) -> usize {
    option.name.chars().count()
        + option.description.chars().count()
        + option
            .choices
            .iter()
            .map(|choice| {
                choice.name.chars().count()
                    + if option.kind == OptionKind::String {
                        choice.value.chars().count()
                    } else {
                        0
                    }
            })
            .sum::<usize>()
}

fn subcommand_char_count(sub: &SlashSubcommandSpec) -> usize {
    sub.name.chars().count()
        + sub.description.chars().count()
        + sub.options.iter().map(option_char_count).sum::<usize>()
}

fn slash_command_char_count(cmd: &SlashCommandSpec) -> usize {
    cmd.name.chars().count()
        + cmd.description.chars().count()
        + cmd.options.iter().map(option_char_count).sum::<usize>()
        + cmd
            .subcommands
            .iter()
            .map(subcommand_char_count)
            .sum::<usize>()
        + cmd
            .groups
            .iter()
            .map(|group| {
                group.name.chars().count()
                    + group.description.chars().count()
                    + group
                        .subcommands
                        .iter()
                        .map(subcommand_char_count)
                        .sum::<usize>()
            })
            .sum::<usize>()
}

fn check_options(options: &[CommandOption]) -> Result<(), (usize, HandlerError)> {
    if options.len() > MAX_OPTIONS {
        return Err((MAX_OPTIONS, HandlerError::TooManyOptions));
    }
    let mut seen = HashSet::with_capacity(options.len());
    let mut optional_seen = false;
    for (index, option) in options.iter().enumerate() {
        check_name(&option.name).map_err(|reason| (index, reason))?;
        check_description(&option.description).map_err(|reason| (index, reason))?;
        if !seen.insert(option.name.as_str()) {
            return Err((index, HandlerError::DuplicateOption(option.name.clone())));
        }
        if option.required && optional_seen {
            return Err((
                index,
                HandlerError::RequiredAfterOptional(option.name.clone()),
            ));
        }
        check_option_choices_and_autocomplete(option).map_err(|reason| (index, reason))?;
        check_option_constraints(option).map_err(|reason| (index, reason))?;
        optional_seen |= !option.required;
    }
    Ok(())
}

fn check_option_constraints(option: &CommandOption) -> Result<(), HandlerError> {
    let has_value_bounds = option.min_value.is_some() || option.max_value.is_some();
    let has_length_bounds = option.min_length.is_some() || option.max_length.is_some();

    if has_value_bounds && !matches!(option.kind, OptionKind::Integer | OptionKind::Number) {
        return Err(HandlerError::UnsupportedOptionConstraint(
            option.name.clone(),
            "minimum and maximum values for integer or decimal options",
        ));
    }
    if has_length_bounds && option.kind != OptionKind::String {
        return Err(HandlerError::UnsupportedOptionConstraint(
            option.name.clone(),
            "minimum and maximum lengths for text options",
        ));
    }
    if !option.channel_types.is_empty() && option.kind != OptionKind::Channel {
        return Err(HandlerError::UnsupportedOptionConstraint(
            option.name.clone(),
            "channel type filters for channel options",
        ));
    }
    if !option.file_types.is_empty() && option.kind != OptionKind::Attachment {
        return Err(HandlerError::UnsupportedOptionConstraint(
            option.name.clone(),
            "attachment type filters for attachment options",
        ));
    }

    match option.kind {
        OptionKind::Integer => {
            let min = option
                .min_value
                .as_deref()
                .map(|value| parse_integer_option_bound(value, option, "minimum value"))
                .transpose()?;
            let max = option
                .max_value
                .as_deref()
                .map(|value| parse_integer_option_bound(value, option, "maximum value"))
                .transpose()?;
            if min.zip(max).is_some_and(|(min, max)| min > max) {
                return Err(HandlerError::InvalidOptionConstraintBounds(
                    option.name.clone(),
                    "value",
                ));
            }
        }
        OptionKind::Number => {
            let min = option
                .min_value
                .as_deref()
                .map(|value| parse_number_option_bound(value, option, "minimum value"))
                .transpose()?;
            let max = option
                .max_value
                .as_deref()
                .map(|value| parse_number_option_bound(value, option, "maximum value"))
                .transpose()?;
            if min.zip(max).is_some_and(|(min, max)| min > max) {
                return Err(HandlerError::InvalidOptionConstraintBounds(
                    option.name.clone(),
                    "value",
                ));
            }
        }
        OptionKind::String => {
            let min = option
                .min_length
                .as_deref()
                .map(|value| parse_string_option_bound(value, option, "minimum length", true))
                .transpose()?;
            let max = option
                .max_length
                .as_deref()
                .map(|value| parse_string_option_bound(value, option, "maximum length", false))
                .transpose()?;
            if min.zip(max).is_some_and(|(min, max)| min > max) {
                return Err(HandlerError::InvalidOptionConstraintBounds(
                    option.name.clone(),
                    "length",
                ));
            }
        }
        OptionKind::Attachment => {
            if option.file_types.len() > MAX_ATTACHMENT_FILE_TYPES {
                return Err(HandlerError::TooManyAttachmentFileTypes(
                    option.name.clone(),
                ));
            }
            let mut seen = HashSet::with_capacity(option.file_types.len());
            for file_type in &option.file_types {
                let trimmed = file_type.trim();
                let is_category = matches!(trimmed, "image" | "video" | "audio");
                let is_extension = trimmed.starts_with('.')
                    && trimmed.len() > 1
                    && !trimmed.contains(char::is_whitespace)
                    && !trimmed.contains(['/', '\\']);
                if !(is_category || is_extension) || !seen.insert(trimmed) {
                    return Err(HandlerError::InvalidOptionConstraint(
                        option.name.clone(),
                        "attachment type filter",
                    ));
                }
            }
        }
        _ => {}
    }

    Ok(())
}

fn parse_integer_option_bound(
    value: &str,
    option: &CommandOption,
    name: &'static str,
) -> Result<i64, HandlerError> {
    let parsed = value
        .trim()
        .parse::<i64>()
        .ok()
        .filter(|value| (MIN_INTEGER_OPTION_VALUE..=MAX_INTEGER_OPTION_VALUE).contains(value));
    parsed.ok_or_else(|| HandlerError::InvalidOptionConstraint(option.name.clone(), name))
}

fn parse_number_option_bound(
    value: &str,
    option: &CommandOption,
    name: &'static str,
) -> Result<f64, HandlerError> {
    let parsed = value
        .trim()
        .parse::<f64>()
        .ok()
        .filter(|value| value.is_finite() && value.abs() <= MAX_NUMBER_OPTION_VALUE);
    parsed.ok_or_else(|| HandlerError::InvalidOptionConstraint(option.name.clone(), name))
}

fn parse_string_option_bound(
    value: &str,
    option: &CommandOption,
    name: &'static str,
    allows_zero: bool,
) -> Result<u16, HandlerError> {
    let parsed = value
        .trim()
        .parse::<u16>()
        .ok()
        .filter(|value| *value <= MAX_OPTION_STRING_LENGTH && (allows_zero || *value > 0));
    parsed.ok_or_else(|| HandlerError::InvalidOptionConstraint(option.name.clone(), name))
}

fn check_option_choices_and_autocomplete(option: &CommandOption) -> Result<(), HandlerError> {
    let supports_choices = matches!(
        option.kind,
        OptionKind::String | OptionKind::Integer | OptionKind::Number
    );
    if (!option.choices.is_empty() || !option.autocomplete.is_empty()) && !supports_choices {
        return Err(HandlerError::ChoicesUnsupported(option.name.clone()));
    }
    if !option.choices.is_empty() && !option.autocomplete.is_empty() {
        return Err(HandlerError::ChoicesAndAutocompleteConflict(
            option.name.clone(),
        ));
    }
    if option.choices.len() > MAX_CHOICES || option.autocomplete.len() > MAX_CHOICES {
        return Err(HandlerError::TooManyChoices(option.name.clone()));
    }
    for CommandOptionChoiceSpec { name, value } in &option.choices {
        let name_len = name.chars().count();
        if name_len == 0 || name_len > MAX_CHOICE_NAME_LEN || name.trim().is_empty() {
            return Err(HandlerError::InvalidChoice(
                option.name.clone(),
                name.clone(),
            ));
        }
        validate_choice_value(option.kind, &option.name, value)?;
    }
    for suggestion in &option.autocomplete {
        validate_choice_value(option.kind, &option.name, suggestion)?;
    }
    Ok(())
}

fn validate_choice_value(
    kind: OptionKind,
    option_name: &str,
    value: &str,
) -> Result<(), HandlerError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(HandlerError::InvalidChoice(
            option_name.to_owned(),
            value.to_owned(),
        ));
    }
    match kind {
        OptionKind::String => {
            if value.chars().count() > MAX_CHOICE_VALUE_LEN {
                return Err(HandlerError::InvalidChoice(
                    option_name.to_owned(),
                    value.to_owned(),
                ));
            }
        }
        OptionKind::Integer => {
            if trimmed.parse::<i64>().is_err() {
                return Err(HandlerError::InvalidChoice(
                    option_name.to_owned(),
                    value.to_owned(),
                ));
            }
        }
        OptionKind::Number => {
            let Ok(parsed) = trimmed.parse::<f64>() else {
                return Err(HandlerError::InvalidChoice(
                    option_name.to_owned(),
                    value.to_owned(),
                ));
            };
            if !parsed.is_finite() {
                return Err(HandlerError::InvalidChoice(
                    option_name.to_owned(),
                    value.to_owned(),
                ));
            }
        }
        _ => {}
    }
    Ok(())
}

fn check_archive_duration(minutes: Option<u16>) -> Result<Option<u16>, StepError> {
    match minutes {
        None | Some(60 | 1440 | 4320 | 10080) => Ok(minutes),
        Some(_) => Err(StepError::InvalidArchiveDuration),
    }
}

fn check_filename(value: &str) -> Result<String, StepError> {
    let trimmed = value.trim();
    if trimmed.is_empty()
        || trimmed.chars().count() > MAX_ATTACHMENT_FILENAME_LEN
        || trimmed.contains(['/', '\\'])
        || trimmed.contains("..")
    {
        return Err(StepError::InvalidFilename(value.to_owned()));
    }
    Ok(trimmed.to_owned())
}

fn parse_id(value: &str) -> Result<u64, StepError> {
    let trimmed = value.trim();
    let valid_shape =
        (17..=20).contains(&trimmed.len()) && trimmed.bytes().all(|b| b.is_ascii_digit());
    match trimmed.parse::<u64>() {
        Ok(id) if valid_shape && id != 0 => Ok(id),
        _ => Err(StepError::InvalidId(value.to_owned())),
    }
}

fn embed_chars(embed: &CompiledEmbed) -> usize {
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

fn check_component_id(id: &str) -> Result<&str, ()> {
    let valid = !id.is_empty()
        && id.chars().count() <= MAX_CUSTOM_ID_LEN
        && !id.trim().is_empty()
        && id == id.trim();
    if valid { Ok(id) } else { Err(()) }
}

fn check_select_value(value: &str) -> Result<String, StepError> {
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

fn parse_automod_keywords(raw: &str) -> Option<Vec<String>> {
    let keywords: Vec<String> = raw
        .split(',')
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(str::to_owned)
        .collect();
    if keywords.is_empty()
        || keywords.len() > MAX_AUTOMOD_KEYWORDS
        || keywords
            .iter()
            .any(|item| item.chars().count() > MAX_AUTOMOD_KEYWORD_LEN)
    {
        return None;
    }
    Some(keywords)
}

fn parse_color(value: &str) -> Result<Option<u32>, StepError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let hex = trimmed.strip_prefix('#').unwrap_or(trimmed);
    if hex.len() != 6 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(StepError::InvalidColor(value.to_owned()));
    }
    u32::from_str_radix(hex, 16)
        .map(Some)
        .map_err(|_| StepError::InvalidColor(value.to_owned()))
}

fn optional_url(value: Option<&str>, max_len: usize) -> Result<Option<String>, StepError> {
    let Some(value) = value else {
        return Ok(None);
    };
    if value.trim().is_empty() {
        return Ok(None);
    }
    parse_url(value, max_len).map(Some)
}

fn optional_guild_icon(value: &str) -> Result<Option<String>, StepError> {
    let value = value.trim();
    if value.is_empty() {
        return Ok(None);
    }
    if value.chars().count() > MAX_GUILD_ICON_DATA_URI_LEN {
        return Err(StepError::InvalidGuildIcon);
    }
    let Some((media_type, data)) = value.split_once(";base64,") else {
        return Err(StepError::InvalidGuildIcon);
    };
    if ![
        "data:image/png",
        "data:image/jpeg",
        "data:image/jpg",
        "data:image/webp",
        "data:image/gif",
    ]
    .iter()
    .any(|prefix| media_type.eq_ignore_ascii_case(prefix))
    {
        return Err(StepError::InvalidGuildIcon);
    }
    if data.is_empty()
        || base64::engine::general_purpose::STANDARD
            .decode(data)
            .is_err()
    {
        return Err(StepError::InvalidGuildIcon);
    }
    Ok(Some(value.to_owned()))
}

fn required_emoji_image(value: &str) -> Result<String, StepError> {
    let value = value.trim();
    if value.is_empty() || value.chars().count() > MAX_GUILD_ICON_DATA_URI_LEN {
        return Err(StepError::InvalidEmojiImage);
    }
    let Some((media_type, data)) = value.split_once(";base64,") else {
        return Err(StepError::InvalidEmojiImage);
    };
    if ![
        "data:image/png",
        "data:image/jpeg",
        "data:image/jpg",
        "data:image/webp",
        "data:image/gif",
    ]
    .iter()
    .any(|prefix| media_type.eq_ignore_ascii_case(prefix))
    {
        return Err(StepError::InvalidEmojiImage);
    }
    if data.is_empty()
        || base64::engine::general_purpose::STANDARD
            .decode(data)
            .is_err()
    {
        return Err(StepError::InvalidEmojiImage);
    }
    Ok(value.to_owned())
}

fn decode_sticker_file(value: &str) -> Result<Vec<u8>, StepError> {
    let file = base64::engine::general_purpose::STANDARD
        .decode(value.trim())
        .map_err(|_| StepError::InvalidStickerFile)?;
    if file.is_empty() {
        return Err(StepError::InvalidStickerFile);
    }
    if file.len() > MAX_STICKER_FILE_BYTES {
        return Err(StepError::StickerFileTooLarge);
    }
    Ok(file)
}

fn parse_url(value: &str, max_len: usize) -> Result<String, StepError> {
    let trimmed = value.trim();
    let rest = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .ok_or_else(|| StepError::InvalidUrl(value.to_owned()))?;
    if rest.is_empty()
        || trimmed.chars().count() > max_len
        || trimmed.chars().any(char::is_whitespace)
    {
        return Err(StepError::InvalidUrl(value.to_owned()));
    }
    Ok(trimmed.to_owned())
}

const MAX_HTTP_URL_LEN: usize = 2_048;

fn validate_http_url_template(value: &str) -> Result<String, StepError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(StepError::InvalidHttpUrl("cannot be empty"));
    }
    if trimmed.chars().count() > MAX_HTTP_URL_LEN {
        return Err(StepError::InvalidHttpUrl("must be at most 2048 characters"));
    }
    if trimmed.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(StepError::InvalidHttpUrl(
            "cannot contain whitespace or control characters",
        ));
    }
    if trimmed.starts_with("http://") {
        return Err(StepError::InvalidHttpUrl(
            "must use https:// (http:// is not allowed)",
        ));
    }
    if let Some(rest) = trimmed.strip_prefix("https://") {
        let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
        if authority.is_empty() {
            return Err(StepError::InvalidHttpUrl("must include a hostname"));
        }
        if authority.contains('@') {
            return Err(StepError::InvalidHttpUrl(
                "cannot include username or password credentials",
            ));
        }
        let host = if let Some(after_open) = authority.strip_prefix('[') {
            after_open.split(']').next().unwrap_or("")
        } else {
            authority.split(':').next().unwrap_or("")
        };
        let host_lower = host.trim_end_matches('.').to_ascii_lowercase();
        if host_lower.is_empty()
            || host_lower == "localhost"
            || host_lower.ends_with(".localhost")
            || host_lower.ends_with(".local")
            || host_lower.ends_with(".internal")
            || host_lower == "127.0.0.1"
            || host_lower == "0.0.0.0"
            || host_lower == "::1"
        {
            return Err(StepError::InvalidHttpUrl(
                "cannot target localhost or internal addresses",
            ));
        }
        return Ok(trimmed.to_owned());
    }
    if trimmed.starts_with('{') {
        return Ok(trimmed.to_owned());
    }
    Err(StepError::InvalidHttpUrl(
        "must start with https:// or a template placeholder",
    ))
}

fn is_http_token_char(c: char) -> bool {
    c.is_ascii_alphanumeric()
        || matches!(
            c,
            '!' | '#'
                | '$'
                | '%'
                | '&'
                | '\''
                | '*'
                | '+'
                | '-'
                | '.'
                | '^'
                | '_'
                | '`'
                | '|'
                | '~'
        )
}

fn validate_webhook_header(required: bool, raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        if required {
            return Err(String::new());
        }
        return Ok(String::new());
    }
    if trimmed.len() > 128 || !trimmed.chars().all(is_http_token_char) {
        return Err(trimmed.to_owned());
    }
    Ok(trimmed.to_ascii_lowercase())
}

fn validate_webhook_timestamp_header(
    algorithm: WebhookSignatureAlgorithm,
    raw: &str,
) -> Result<String, String> {
    let trimmed = raw.trim();
    if algorithm != WebhookSignatureAlgorithm::HmacSha256Timestamp || trimmed.is_empty() {
        return Ok(String::new());
    }
    if trimmed.len() > 128 || !trimmed.chars().all(is_http_token_char) {
        return Err(trimmed.to_owned());
    }
    Ok(trimmed.to_ascii_lowercase())
}

fn parse_http_headers(raw: &str) -> Result<Vec<(String, String)>, StepError> {
    let mut headers = Vec::new();
    for line in raw.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        if headers.len() >= MAX_HTTP_HEADERS {
            return Err(StepError::InvalidHttpHeader(format!(
                "at most {MAX_HTTP_HEADERS} headers are allowed"
            )));
        }
        let Some((raw_name, raw_value)) = line.split_once(':') else {
            return Err(StepError::InvalidHttpHeader(format!(
                "`{line}` must use `Name: Value` format"
            )));
        };
        let name = raw_name.trim();
        let value = raw_value.trim();
        if name.is_empty() || !name.chars().all(is_http_token_char) {
            return Err(StepError::InvalidHttpHeader(format!(
                "`{name}` is not a valid header name"
            )));
        }
        let lower = name.to_ascii_lowercase();
        if matches!(
            lower.as_str(),
            "host"
                | "content-length"
                | "transfer-encoding"
                | "connection"
                | "te"
                | "upgrade"
                | "keep-alive"
                | "trailer"
        ) || lower.starts_with("proxy-")
        {
            return Err(StepError::InvalidHttpHeader(format!(
                "header `{name}` is managed automatically and cannot be overridden"
            )));
        }
        if value.chars().any(|c| c.is_control() && c != '\t') {
            return Err(StepError::InvalidHttpHeader(format!(
                "header `{name}` contains invalid control characters"
            )));
        }
        headers.push((name.to_owned(), value.to_owned()));
    }
    Ok(headers)
}

fn parse_http_query(raw: &str) -> Result<Vec<(String, String)>, StepError> {
    let mut query = Vec::new();
    for line in raw.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        if query.len() >= MAX_HTTP_QUERY_PARAMETERS {
            return Err(StepError::InvalidHttpQuery(format!(
                "at most {MAX_HTTP_QUERY_PARAMETERS} parameters are allowed"
            )));
        }
        let Some((raw_name, raw_value)) = line.split_once('=') else {
            return Err(StepError::InvalidHttpQuery(format!(
                "`{line}` must use `name=value` format"
            )));
        };
        let name = raw_name.trim();
        let value = raw_value.trim();
        if name.is_empty()
            || name.chars().count() > 128
            || name
                .chars()
                .any(|c| c.is_whitespace() || c.is_control() || c == '&' || c == '=')
        {
            return Err(StepError::InvalidHttpQuery(format!(
                "`{name}` is not a valid parameter name"
            )));
        }
        if value.chars().count() > MAX_HTTP_QUERY_VALUE_LEN
            || value.chars().any(|c| c.is_control() && c != '\t')
        {
            return Err(StepError::InvalidHttpQuery(format!(
                "`{name}` has an invalid value"
            )));
        }
        query.push((name.to_owned(), value.to_owned()));
    }
    Ok(query)
}

fn optional_emoji(value: Option<&str>) -> Result<Option<EmojiRef>, StepError> {
    let Some(value) = value else {
        return Ok(None);
    };
    if value.trim().is_empty() {
        return Ok(None);
    }
    parse_emoji(value).map(Some)
}

/// Accepts `😀`, `name:id`, `<:name:id>` and `<a:name:id>`.
fn parse_emoji(value: &str) -> Result<EmojiRef, StepError> {
    let invalid = || StepError::InvalidEmoji(value.to_owned());
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(invalid());
    }

    if trimmed.contains(':') {
        let (animated, inner) = match trimmed
            .strip_prefix('<')
            .and_then(|rest| rest.strip_suffix('>'))
        {
            Some(inner) => match inner.strip_prefix("a:") {
                Some(rest) => (true, rest),
                None => (false, inner),
            },
            None => (false, trimmed),
        };
        let inner = inner.strip_prefix(':').unwrap_or(inner);
        let (name, id) = inner.split_once(':').ok_or_else(invalid)?;
        let name_valid = (2..=32).contains(&name.len())
            && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_');
        if !name_valid {
            return Err(invalid());
        }
        let id = parse_id(id).map_err(|_| invalid())?;
        return Ok(EmojiRef::Custom {
            name: name.to_owned(),
            id,
            animated,
        });
    }

    let looks_like_text = trimmed
        .chars()
        .any(|c| c.is_ascii_alphanumeric() || c.is_whitespace());
    if looks_like_text || trimmed.len() > 64 {
        return Err(invalid());
    }
    Ok(EmojiRef::Unicode(trimmed.to_owned()))
}

fn push_reaction_handler(
    list: &mut Vec<ReactionMatcher>,
    handler: usize,
    verb: &str,
    emoji: Option<&str>,
    message_id: Option<&str>,
) -> Result<String, HandlerError> {
    let emoji = optional_trigger_emoji(emoji)?;
    let message_id = optional_trigger_message_id(message_id)?;
    let label = reaction_label(verb, emoji.as_ref(), message_id);
    list.push(ReactionMatcher {
        emoji,
        message_id,
        handler,
    });
    Ok(label)
}

fn optional_trigger_emoji(value: Option<&str>) -> Result<Option<EmojiRef>, HandlerError> {
    let Some(value) = value else {
        return Ok(None);
    };
    if value.trim().is_empty() {
        return Ok(None);
    }
    parse_emoji(value)
        .map(Some)
        .map_err(|_| HandlerError::InvalidEmoji(value.to_owned()))
}

fn optional_trigger_message_id(value: Option<&str>) -> Result<Option<u64>, HandlerError> {
    let Some(value) = value else {
        return Ok(None);
    };
    if value.trim().is_empty() {
        return Ok(None);
    }
    parse_id(value)
        .map(Some)
        .map_err(|_| HandlerError::InvalidMessageId(value.to_owned()))
}

fn reaction_label(verb: &str, emoji: Option<&EmojiRef>, message_id: Option<u64>) -> String {
    let mut parts = vec![verb.to_owned()];
    if let Some(emoji) = emoji {
        parts.push(match emoji {
            EmojiRef::Unicode(name) => name.clone(),
            EmojiRef::Custom { name, .. } => format!(":{name}:"),
        });
    }
    if let Some(message_id) = message_id {
        parts.push(format!("on {message_id}"));
    }
    parts.join(" ")
}

fn parse_schedule(interval: u32, unit: ScheduleUnit) -> Result<ScheduleSpec, HandlerError> {
    let spec = ScheduleSpec { interval, unit };
    let mult: u64 = match unit {
        ScheduleUnit::Minutes => 60,
        ScheduleUnit::Hours => 3_600,
        ScheduleUnit::Days => 86_400,
    };
    let valid = u64::from(interval)
        .checked_mul(mult)
        .is_some_and(|secs| (60..=u64::from(MAX_SCHEDULE_SECONDS)).contains(&secs));
    if valid {
        Ok(spec)
    } else {
        Err(HandlerError::InvalidSchedule)
    }
}

fn schedule_label(interval: u32, unit: ScheduleUnit) -> String {
    let unit_name = match (unit, interval == 1) {
        (ScheduleUnit::Minutes, true) => "minute",
        (ScheduleUnit::Minutes, false) => "minutes",
        (ScheduleUnit::Hours, true) => "hour",
        (ScheduleUnit::Hours, false) => "hours",
        (ScheduleUnit::Days, true) => "day",
        (ScheduleUnit::Days, false) => "days",
    };
    format!("every {interval} {unit_name}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{ModalInputSpec, OptionKind, PollAnswerSpec};

    fn slash(name: &str, actions: Vec<Statement>) -> Handler {
        Handler {
            trigger: Trigger::SlashCommand {
                name: name.to_owned(),
                description: "A command".to_owned(),
                options: Vec::new(),
                default_permission: CommandPermission::Everyone,
                availability: CommandAvailability::default(),
            },
            actions,
        }
    }

    fn reply(content: &str) -> Statement {
        Statement::Reply {
            content: content.to_owned(),
            ephemeral: false,
            embeds: Vec::new(),
            components: Vec::new(),
            poll: None,
            attachments: Vec::new(),
        }
    }

    fn program(json: &str) -> Result<CompiledProgram, CompileError> {
        serde_json::from_str::<Program>(json)
            .expect("valid json")
            .compile()
    }

    #[test]
    fn validates_discord_command_availability() {
        for (availability, expected) in [
            (r#""contexts":[]"#, "at least one Discord context"),
            (
                r#""integration_types":[]"#,
                "at least one Discord installation type",
            ),
            (
                r#""contexts":["private_channel"]"#,
                "PRIVATE_CHANNEL commands require USER_INSTALL",
            ),
        ] {
            let json = format!(
                r#"{{"handlers":[{{"trigger":{{"type":"slash_command","name":"open","description":"Open",{availability}}},"actions":[{{"type":"reply","content":"ok"}}]}}]}}"#
            );
            assert!(program(&json).unwrap_err().to_string().contains(expected));
        }
    }

    #[test]
    fn rejects_server_actions_from_dm_or_user_installed_commands() {
        let program = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"role","description":"Role","contexts":["bot_dm"],"integration_types":["user_install"]},"actions":[{"type":"add_role","role_id":"123456789012345678"}]}]}"#,
        )
        .unwrap_err()
        .to_string();
        assert!(program.contains("`server action` cannot be used with a `slash command` trigger"));
    }

    #[test]
    fn validates_guild_icon_data_uris() {
        assert_eq!(
            optional_guild_icon("data:image/png;base64,iVBORw0KGgo="),
            Ok(Some("data:image/png;base64,iVBORw0KGgo=".to_owned()))
        );
        assert_eq!(
            optional_guild_icon("https://example.com/icon.png"),
            Err(StepError::InvalidGuildIcon)
        );
        assert_eq!(
            optional_guild_icon("data:image/png;base64,not valid!"),
            Err(StepError::InvalidGuildIcon)
        );
    }

    #[test]
    fn decodes_and_limits_sticker_files() {
        assert_eq!(decode_sticker_file("AQID"), Ok(vec![1, 2, 3]));
        assert_eq!(
            decode_sticker_file("not base64!"),
            Err(StepError::InvalidStickerFile)
        );
        let oversized =
            base64::engine::general_purpose::STANDARD
                .encode(vec![0_u8; MAX_STICKER_FILE_BYTES + 1]);
        assert_eq!(
            decode_sticker_file(&oversized),
            Err(StepError::StickerFileTooLarge)
        );
    }

    #[test]
    fn compiles_a_valid_program() {
        let program = Program {
            handlers: vec![
                slash("hello", vec![reply("Hi {user}!")]),
                Handler {
                    trigger: Trigger::MemberJoin {},
                    actions: vec![Statement::AddRole {
                        role_id: "123456789012345678".to_owned(),
                    }],
                },
            ],
            ..Program::default()
        };
        let compiled = program.compile().expect("valid program");
        assert_eq!(compiled.commands().len(), 1);
        assert!(!compiled.uses_saved_variables());
        assert_eq!(
            compiled.gateway_needs(),
            GatewayNeeds {
                members: true,
                ..GatewayNeeds::default()
            }
        );
    }

    #[test]
    fn rejects_invalid_and_duplicate_names() {
        let program = Program {
            handlers: vec![slash("Hello", vec![reply("hi")])],
            ..Program::default()
        };
        assert_eq!(
            program.compile(),
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::InvalidName("Hello".to_owned()),
            })
        );

        let program = Program {
            handlers: vec![slash("hi", vec![reply("a")]), slash("hi", vec![reply("b")])],
            ..Program::default()
        };
        assert_eq!(
            program.compile(),
            Err(CompileError::Handler {
                handler: 1,
                reason: HandlerError::DuplicateCommand("hi".to_owned()),
            })
        );
    }

    #[test]
    fn locates_errors_inside_branches() {
        let error = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"wait","seconds":1},
                {"type":"if","condition":{"type":"boolean","value":true},
                 "then":[{"type":"reply","content":"welcome"}]}
            ]}]}"#,
        )
        .expect_err("reply is not available on member join");
        assert_eq!(
            error.to_string(),
            "trigger #1: step 2 › then › step 1: `reply` cannot be used with a `member join` trigger"
        );
    }

    #[test]
    fn checks_variables_options_and_waits() {
        let bad_variable = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"set_variable","scope":"member","name":"Bad Name","value":{"type":"number","value":1}}
            ]}]}"#,
        );
        assert!(matches!(
            bad_variable,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::InvalidVariableName(_),
                    ..
                },
                ..
            })
        ));

        let unknown_option = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"say","description":"Say"},"actions":[
                {"type":"set_variable","scope":"local","name":"x","value":{"type":"option","name":"text"}}
            ]}]}"#,
        );
        assert!(matches!(
            unknown_option,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::UnknownOption(_),
                    ..
                },
                ..
            })
        ));

        let local_compare_and_set = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"compare_and_set_variable","scope":"local","name":"count","expected":{"type":"number","value":0},"value":{"type":"number","value":1},"result_var":"updated"}
            ]}]}"#,
        );
        assert!(matches!(
            local_compare_and_set,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::AtomicVariableMustBePersistent,
                    ..
                },
                ..
            })
        ));

        let local_ttl = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"set_variable_ttl","scope":"local","name":"code","value":{"type":"text","value":"123456"},"ttl_seconds":{"type":"number","value":60}}
            ]}]}"#,
        );
        assert!(matches!(
            local_ttl,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::TtlVariableMustBePersistent,
                    ..
                },
                ..
            })
        ));

        let local_variable_keys = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"set_variable","scope":"member","name":"keys","value":{"type":"variable_keys","scope":"local","prefix":"ticket_"}}
            ]}]}"#,
        );
        assert!(matches!(
            local_variable_keys,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::VariableKeysMustBePersistent,
                    ..
                },
                ..
            })
        ));

        let local_computed_variable = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"set_variable","scope":"member","name":"value","value":{"type":"stored_variable","scope":"local","name":{"type":"text","value":"ticket_1"}}}
            ]}]}"#,
        );
        assert!(matches!(
            local_computed_variable,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::StoredVariableMustBePersistent,
                    ..
                },
                ..
            })
        ));

        let local_computed_write = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"set_stored_variable","scope":"local","name":{"type":"text","value":"ticket_1"},"value":{"type":"number","value":1}}
            ]}]}"#,
        );
        assert!(matches!(
            local_computed_write,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::SetStoredVariableMustBePersistent,
                    ..
                },
                ..
            })
        ));

        let long_wait = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[{"type":"wait","seconds":301}]}]}"#,
        );
        assert!(matches!(
            long_wait,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::InvalidWait,
                    ..
                },
                ..
            })
        ));

        let bad_timeout = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"timeout","member_id":"123456789012345678","seconds":2419201}
            ]}]}"#,
        );
        assert!(matches!(
            bad_timeout,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::InvalidTimeout,
                    ..
                },
                ..
            })
        ));

        let delete_from_command = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"clean","description":"Clean"},"actions":[
                {"type":"delete_message"}
            ]}]}"#,
        );
        assert!(matches!(
            delete_from_command,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::NotAvailable {
                        action: "delete message",
                        ..
                    },
                    ..
                },
                ..
            })
        ));
    }

    #[test]
    fn detects_saved_variables_in_steps_and_templates() {
        let in_step = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"change_variable","scope":"server","name":"joins","by":{"type":"number","value":1}}
            ]}]}"#,
        )
        .expect("valid");
        assert!(in_step.uses_saved_variables());

        let in_template = program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"xp","description":"XP"},"actions":[
                {"type":"reply","content":"You have {member:xp} XP"}
            ]}]}"#,
        )
        .expect("valid");
        assert!(in_template.uses_saved_variables());
        assert_eq!(in_template.saved_variable_count(), 1);
    }

    #[test]
    fn limits_nesting() {
        let mut statement = reply("deep");
        for _ in 0..=MAX_NESTING {
            statement = Statement::If {
                condition: Expr::Boolean { value: true },
                then_branch: vec![statement],
                else_branch: Vec::new(),
            };
        }
        let program = Program {
            handlers: vec![slash("deep", vec![statement])],
            ..Program::default()
        };
        assert!(matches!(
            program.compile(),
            Err(CompileError::Handler {
                reason: HandlerError::TooDeep,
                ..
            })
        ));
    }

    #[test]
    fn rejects_required_option_after_optional_one() {
        let option = |name: &str, required| CommandOption {
            name: name.to_owned(),
            description: "An option".to_owned(),
            kind: OptionKind::String,
            required,
            choices: Vec::new(),
            autocomplete: Vec::new(),
            min_value: None,
            max_value: None,
            min_length: None,
            max_length: None,
            channel_types: Vec::new(),
            file_types: Vec::new(),
        };
        let program = Program {
            handlers: vec![Handler {
                trigger: Trigger::SlashCommand {
                    name: "say".to_owned(),
                    description: "Say something".to_owned(),
                    options: vec![option("a", false), option("b", true)],
                    default_permission: CommandPermission::Everyone,
                    availability: CommandAvailability::default(),
                },
                actions: vec![reply("{option.a}")],
            }],
            ..Program::default()
        };
        assert_eq!(
            program.compile(),
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::RequiredAfterOptional("b".to_owned()),
            })
        );
    }

    #[test]
    fn validates_discord_option_constraints() {
        let program: Program = serde_json::from_str(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"configure","description":"Configure the bot","options":[{"name":"title","description":"A title","kind":"string","min_length":"2","max_length":"64"},{"name":"count","description":"A count","kind":"integer","min_value":"1","max_value":"10"},{"name":"ratio","description":"A ratio","kind":"number","min_value":"-1.5","max_value":"3.5"},{"name":"destination","description":"A channel","kind":"channel","channel_types":["text","forum","stage","category","media"]},{"name":"file","description":"A file","kind":"attachment","file_types":["image",".pdf"]}]},"actions":[{"type":"reply","content":"Done"}]}]}"#,
        )
        .expect("valid program");
        assert!(program.compile().is_ok());

        let invalid: Program = serde_json::from_str(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"configure","description":"Configure the bot","options":[{"name":"count","description":"A count","kind":"integer","min_value":"10","max_value":"1"}]},"actions":[{"type":"reply","content":"Done"}]}]}"#,
        )
        .expect("valid JSON");
        assert!(matches!(
            invalid.compile(),
            Err(CompileError::Handler {
                reason: HandlerError::InvalidOptionConstraintBounds(_, "value"),
                ..
            })
        ));
    }

    #[test]
    fn enforces_choice_lengths_and_command_total_characters() {
        let make_choice = |name: String, value: String| CommandOptionChoiceSpec { name, value };
        let make_option = |name: &str, choices: Vec<CommandOptionChoiceSpec>| CommandOption {
            name: name.to_owned(),
            description: "d".repeat(100),
            kind: OptionKind::String,
            required: false,
            choices,
            autocomplete: Vec::new(),
            min_value: None,
            max_value: None,
            min_length: None,
            max_length: None,
            channel_types: Vec::new(),
            file_types: Vec::new(),
        };

        // Choice name over 100 chars fails.
        let too_long_choice_name = Program {
            handlers: vec![Handler {
                trigger: Trigger::SlashCommand {
                    name: "cmd".to_owned(),
                    description: "desc".to_owned(),
                    options: vec![make_option(
                        "opt",
                        vec![make_choice(
                            "a".repeat(MAX_CHOICE_NAME_LEN + 1),
                            "v".to_owned(),
                        )],
                    )],
                    default_permission: CommandPermission::Everyone,
                    availability: CommandAvailability::default(),
                },
                actions: vec![reply("ok")],
            }],
            ..Program::default()
        };
        assert!(matches!(
            too_long_choice_name.compile(),
            Err(CompileError::Handler {
                reason: HandlerError::InvalidChoice(_, _),
                ..
            })
        ));

        // Choice value over 100 chars fails.
        let too_long_choice_value = Program {
            handlers: vec![Handler {
                trigger: Trigger::SlashCommand {
                    name: "cmd".to_owned(),
                    description: "desc".to_owned(),
                    options: vec![make_option(
                        "opt",
                        vec![make_choice(
                            "ok".to_owned(),
                            "v".repeat(MAX_CHOICE_VALUE_LEN + 1),
                        )],
                    )],
                    default_permission: CommandPermission::Everyone,
                    availability: CommandAvailability::default(),
                },
                actions: vec![reply("ok")],
            }],
            ..Program::default()
        };
        assert!(matches!(
            too_long_choice_value.compile(),
            Err(CompileError::Handler {
                reason: HandlerError::InvalidChoice(_, _),
                ..
            })
        ));

        // Total characters across command, options and choices > 4000 fails.
        // 1 option with 20 choices of (name 100 + value 100) = 4000 chars + option(3 + 100) + cmd(3 + 4) > 4000.
        let big_choices: Vec<_> = (0..20)
            .map(|i| make_choice(format!("{i:0>100}"), "v".repeat(100)))
            .collect();
        let over_total = Program {
            handlers: vec![Handler {
                trigger: Trigger::SlashCommand {
                    name: "cmd".to_owned(),
                    description: "desc".to_owned(),
                    options: vec![make_option("opt", big_choices)],
                    default_permission: CommandPermission::Everyone,
                    availability: CommandAvailability::default(),
                },
                actions: vec![reply("ok")],
            }],
            ..Program::default()
        };
        assert_eq!(
            over_total.compile(),
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::CommandTooLong("cmd".to_owned()),
            })
        );

        // Exactly 4000 characters succeeds.
        let exact_choices: Vec<_> = (0..19)
            .map(|i| make_choice(format!("{i:0>100}"), "v".repeat(100)))
            .collect();
        // 19 * 200 = 3800; option name(3) + desc(100) = 103; command name(3) + desc(94) = 97 -> 4000 total.
        let exact_total = Program {
            handlers: vec![Handler {
                trigger: Trigger::SlashCommand {
                    name: "cmd".to_owned(),
                    description: "d".repeat(94),
                    options: vec![make_option("opt", exact_choices)],
                    default_permission: CommandPermission::Everyone,
                    availability: CommandAvailability::default(),
                },
                actions: vec![reply("ok")],
            }],
            ..Program::default()
        };
        assert!(exact_total.compile().is_ok());
    }

    #[test]
    fn parses_ids_and_emojis() {
        assert_eq!(parse_id("123456789012345678"), Ok(123_456_789_012_345_678));
        assert!(parse_id("12").is_err());
        assert!(parse_id("abc").is_err());

        assert_eq!(parse_emoji("👍"), Ok(EmojiRef::Unicode("👍".to_owned())));
        let custom = EmojiRef::Custom {
            name: "party".to_owned(),
            id: 123_456_789_012_345_678,
            animated: false,
        };
        assert_eq!(parse_emoji("party:123456789012345678"), Ok(custom.clone()));
        assert_eq!(
            parse_emoji("<:party:123456789012345678>"),
            Ok(custom.clone())
        );
        assert_eq!(
            parse_emoji("<a:party:123456789012345678>"),
            Ok(EmojiRef::Custom {
                name: "party".to_owned(),
                id: 123_456_789_012_345_678,
                animated: true,
            })
        );
        assert!(parse_emoji("thumbs up").is_err());
    }

    #[test]
    fn validates_rich_messages_and_component_triggers() {
        let rich = program(
            r##"{"handlers":[
                {"trigger":{"type":"slash_command","name":"panel","description":"Panel"},
                 "actions":[
                    {"type":"reply","content":"","embeds":[{"title":"Rules","description":"Be nice","color":"#5865F2","fields":[{"name":"Rule 1","value":"Respect","inline":true}]}],
                     "components":[
                        {"type":"buttons","buttons":[{"type":"action","id":"accept","label":"Accept","style":"success","emoji":"✅"}]},
                        {"type":"select_menu","id":"color","placeholder":"Pick color","options":[{"label":"Red","value":"red"},{"label":"Blue","value":"blue"}]}
                     ]}
                 ]},
                {"trigger":{"type":"button_click","id":"accept"},"actions":[{"type":"reply","content":"Accepted","ephemeral":true},{"type":"update_message","content":"Updated"}]},
                {"trigger":{"type":"select_menu","id":"color"},"actions":[{"type":"set_variable","scope":"member","name":"color","value":{"type":"selected"}},{"type":"reply","content":"{selected}"}]}
            ]}"##,
        )
        .expect("valid rich program");
        assert!(rich.uses_saved_variables());
        assert_eq!(rich.gateway_needs(), GatewayNeeds::default());

        assert!(program(
            r#"{"handlers":[{"trigger":{"type":"button_click","id":"a"},"actions":[{"type":"reply","content":""}]}]}"#
        ).is_err());

        assert!(program(
            r#"{"handlers":[{"trigger":{"type":"button_click","id":"a"},"actions":[{"type":"reply","content":"x","components":[{"type":"buttons","buttons":[{"type":"action","id":"same","label":"1","style":"primary"},{"type":"action","id":"same","label":"2","style":"secondary"}]}]}]}]}"#
        ).is_err());

        assert!(program(
            r#"{"handlers":[
                {"trigger":{"type":"button_click","id":"a"},"actions":[{"type":"reply","content":"1"}]},
                {"trigger":{"type":"button_click","id":"a"},"actions":[{"type":"reply","content":"2"}]}
            ]}"#
        ).is_err());

        assert!(program(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"x","description":"x"},"actions":[{"type":"update_message","content":"no"}]}]}"#
        ).is_err());

        assert!(program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[{"type":"edit_original_interaction_response","content":"no"}]}]}"#
        ).is_err());

        assert!(program(
            r#"{"handlers":[{"trigger":{"type":"button_click","id":"a"},"actions":[{"type":"reply","content":"{selected}","components":[]}]}]}"#
        ).is_ok());

        assert!(program(
            r#"{"handlers":[{"trigger":{"type":"button_click","id":"a"},"actions":[{"type":"set_variable","scope":"local","name":"v","value":{"type":"selected"}}]}]}"#
        ).is_err());
    }

    #[test]
    fn diagnoses_nested_step_and_expression_locations() {
        let nested_expr = serde_json::from_str::<Program>(
            r#"{"handlers":[
                {"trigger":{"type":"slash_command","name":"ok","description":"ok"},"actions":[{"type":"reply","content":"hi"}]},
                {"trigger":{"type":"member_join"},"actions":[
                    {"type":"wait","seconds":1},
                    {"type":"if","condition":{"type":"boolean","value":true},
                     "then":[
                        {"type":"if","condition":{"type":"and","left":{"type":"boolean","value":true},"right":{"type":"has_role","role_id":"bad"}},
                         "then":[{"type":"stop"}]}
                     ]}
                ]}
            ]}"#,
        )
        .unwrap()
        .compile_diagnosed()
        .expect_err("invalid role id in nested expr");
        assert_eq!(
            *nested_expr.location,
            ErrorLocation {
                handler: 1,
                subflow: None,
                option: None,
                steps: vec![
                    StepRef {
                        index: 1,
                        branch: Some(Branch::Then)
                    },
                    StepRef {
                        index: 0,
                        branch: None
                    },
                ],
                expr: vec![0, 1],
                embed: None,
                component: None,
            }
        );

        let bad_option = serde_json::from_str::<Program>(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"p","description":"p",
                "options":[
                    {"name":"first","description":"ok","kind":"string","required":false},
                    {"name":"second","description":"ok","kind":"string","required":true}
                ]},"actions":[{"type":"reply","content":"hi"}]}]}"#,
        )
        .unwrap()
        .compile_diagnosed()
        .expect_err("required after optional");
        assert_eq!(*bad_option.location, ErrorLocation::option(0, 1));
    }

    #[test]
    fn diagnoses_embed_and_component_locations() {
        let embed_part = serde_json::from_str::<Program>(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"p","description":"p"},"actions":[
                {"type":"reply","content":"","embeds":[
                    {"title":"A","fields":[{"name":"k","value":"v"},{"name":"","value":"x"}]}
                ]}
            ]}]}"#,
        )
        .unwrap()
        .compile_diagnosed()
        .expect_err("empty field name");
        assert_eq!(
            *embed_part.location,
            ErrorLocation {
                handler: 0,
                subflow: None,
                option: None,
                steps: vec![StepRef {
                    index: 0,
                    branch: None
                }],
                expr: Vec::new(),
                embed: Some(EmbedLocation {
                    index: 0,
                    part: Some(EmbedPart::Field { index: 1 }),
                }),
                component: None,
            }
        );

        let select_opt = serde_json::from_str::<Program>(
            r#"{"handlers":[{"trigger":{"type":"slash_command","name":"p","description":"p"},"actions":[
                {"type":"reply","content":"pick","components":[
                    {"type":"select_menu","id":"m","options":[{"label":"A","value":"same"},{"label":"B","value":"same"}]}
                ]}
            ]}]}"#,
        )
        .unwrap()
        .compile_diagnosed()
        .expect_err("duplicate option value");
        assert_eq!(
            *select_opt.location,
            ErrorLocation {
                handler: 0,
                subflow: None,
                option: None,
                steps: vec![StepRef {
                    index: 0,
                    branch: None
                }],
                expr: Vec::new(),
                embed: None,
                component: Some(ComponentLocation {
                    row: 0,
                    button: None,
                    option: Some(1),
                }),
            }
        );
    }

    #[test]
    fn compiles_member_leave_reactions_and_schedules() {
        let program = Program {
            handlers: vec![
                Handler {
                    trigger: Trigger::MemberLeave {},
                    actions: vec![Statement::SendMessage {
                        channel_id: "123456789012345678".to_owned(),
                        content: "Bye {user.name}".to_owned(),
                        embeds: Vec::new(),
                        components: Vec::new(),
                        poll: None,
                        attachments: Vec::new(),
                        reply_to_message_id: None,
                    }],
                },
                Handler {
                    trigger: Trigger::ReactionAdd {
                        emoji: Some("👍".to_owned()),
                        message_id: Some("123456789012345679".to_owned()),
                    },
                    actions: vec![Statement::AddRole {
                        role_id: "123456789012345680".to_owned(),
                    }],
                },
                Handler {
                    trigger: Trigger::ReactionRemove {
                        emoji: Some("<:star:123456789012345681>".to_owned()),
                        message_id: None,
                    },
                    actions: vec![Statement::React {
                        emoji: "👀".to_owned(),
                    }],
                },
                Handler {
                    trigger: Trigger::Schedule {
                        interval: 2,
                        unit: ScheduleUnit::Hours,
                    },
                    actions: vec![Statement::SendMessage {
                        channel_id: "123456789012345678".to_owned(),
                        content: "Hourly check".to_owned(),
                        embeds: Vec::new(),
                        components: Vec::new(),
                        poll: None,
                        attachments: Vec::new(),
                        reply_to_message_id: None,
                    }],
                },
            ],
            ..Program::default()
        };

        let compiled = program.compile().expect("new event triggers compile");
        assert_eq!(
            compiled.gateway_needs(),
            GatewayNeeds {
                members: true,
                reactions: true,
                ..GatewayNeeds::default()
            }
        );
        assert_eq!(
            compiled.schedules(),
            vec![ScheduleSpec {
                interval: 2,
                unit: ScheduleUnit::Hours
            }]
        );
    }

    #[test]
    fn compiles_unfiltered_message_and_update_triggers() {
        let compiled = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"message_create"},"actions":[{"type":"stop"}]},
                    {"trigger":{"type":"channel_update"},"actions":[{"type":"stop"}]},
                    {"trigger":{"type":"role_update"},"actions":[{"type":"stop"}]}
                ]
            }"#,
        )
        .expect("new primitive triggers compile");
        assert_eq!(
            compiled.gateway_needs(),
            GatewayNeeds {
                messages: true,
                ..GatewayNeeds::default()
            }
        );
    }

    #[test]
    fn compiles_one_shot_unix_timestamp_triggers() {
        let compiled = Program {
            handlers: vec![Handler {
                trigger: Trigger::AtTime {
                    timestamp: 1_800_000_000,
                },
                actions: vec![Statement::Stop {}],
            }],
            ..Program::default()
        }
        .compile()
        .expect("one-shot trigger compiles");
        assert_eq!(
            compiled.at_times(),
            vec![AtTimeSpec {
                timestamp: 1_800_000_000,
            }]
        );

        let invalid = Program {
            handlers: vec![Handler {
                trigger: Trigger::AtTime { timestamp: 0 },
                actions: vec![Statement::Stop {}],
            }],
            ..Program::default()
        }
        .compile_diagnosed()
        .expect_err("zero timestamp is invalid");
        assert!(matches!(invalid.error, CompileError::Handler { .. }));
    }

    #[test]
    fn validates_reaction_triggers_and_schedules() {
        let bad_emoji = Program {
            handlers: vec![Handler {
                trigger: Trigger::ReactionAdd {
                    emoji: Some("thumbsup".to_owned()),
                    message_id: None,
                },
                actions: vec![reply("hi")],
            }],
            ..Program::default()
        };
        assert_eq!(
            bad_emoji.compile(),
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::InvalidEmoji("thumbsup".to_owned()),
            })
        );

        let bad_message_id = Program {
            handlers: vec![Handler {
                trigger: Trigger::ReactionRemove {
                    emoji: None,
                    message_id: Some("not-an-id".to_owned()),
                },
                actions: vec![reply("hi")],
            }],
            ..Program::default()
        };
        assert_eq!(
            bad_message_id.compile(),
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::InvalidMessageId("not-an-id".to_owned()),
            })
        );

        let bad_schedule = Program {
            handlers: vec![Handler {
                trigger: Trigger::Schedule {
                    interval: 31,
                    unit: ScheduleUnit::Days,
                },
                actions: vec![Statement::Stop {}],
            }],
            ..Program::default()
        };
        assert_eq!(
            bad_schedule.compile(),
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::InvalidSchedule,
            })
        );
    }

    #[test]
    fn rejects_incompatible_actions_and_vars_on_new_triggers() {
        let leave_role = Program {
            handlers: vec![Handler {
                trigger: Trigger::MemberLeave {},
                actions: vec![Statement::AddRole {
                    role_id: "123456789012345678".to_owned(),
                }],
            }],
            ..Program::default()
        };
        assert!(matches!(
            leave_role.compile(),
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::NotAvailable {
                        action: "add role",
                        trigger: "member leave"
                    },
                    ..
                },
                ..
            })
        ));

        let remove_has_role = Program {
            handlers: vec![Handler {
                trigger: Trigger::ReactionRemove {
                    emoji: None,
                    message_id: None,
                },
                actions: vec![Statement::If {
                    condition: Expr::HasRole {
                        role_id: "123456789012345678".to_owned(),
                    },
                    then_branch: vec![Statement::Stop {}],
                    else_branch: Vec::new(),
                }],
            }],
            ..Program::default()
        };
        assert!(matches!(
            remove_has_role.compile(),
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::NotAvailable {
                        action: "role check",
                        trigger: "reaction removed"
                    },
                    ..
                },
                ..
            })
        ));

        let schedule_saved_var = Program {
            handlers: vec![Handler {
                trigger: Trigger::Schedule {
                    interval: 5,
                    unit: ScheduleUnit::Minutes,
                },
                actions: vec![Statement::SetVariable {
                    scope: Scope::Server,
                    name: "count".to_owned(),
                    value: Expr::Number { value: 1 },
                }],
            }],
            ..Program::default()
        };
        assert!(matches!(
            schedule_saved_var.compile(),
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::NotAvailable {
                        action: "saved variable",
                        trigger: "scheduled task"
                    },
                    ..
                },
                ..
            })
        ));
    }

    #[test]
    fn compiles_subcommands_context_commands_modals_polls_and_threads() {
        let program = Program {
            handlers: vec![
                Handler {
                    trigger: Trigger::SlashSubcommand {
                        command: "admin".to_owned(),
                        group: Some("user".to_owned()),
                        subcommand: "warn".to_owned(),
                        description: "Warn a member".to_owned(),
                        options: vec![CommandOption {
                            name: "severity".to_owned(),
                            description: "Severity".to_owned(),
                            kind: OptionKind::String,
                            required: true,
                            choices: vec![CommandOptionChoiceSpec {
                                name: "Low".to_owned(),
                                value: "low".to_owned(),
                            }],
                            autocomplete: Vec::new(),
                            min_value: None,
                            max_value: None,
                            min_length: None,
                            max_length: None,
                            channel_types: Vec::new(),
                            file_types: Vec::new(),
                        }],
                    },
                    actions: vec![Statement::ShowModal {
                        id: "warn_modal".to_owned(),
                        title: "Warn details".to_owned(),
                        inputs: vec![ModalInputSpec {
                            id: "reason".to_owned(),
                            label: "Reason".to_owned(),
                            style: TextInputStyle::Paragraph,
                            placeholder: Some("Explain why".to_owned()),
                            required: true,
                            min_length: Some(3),
                            max_length: Some(200),
                            value: None,
                        }],
                    }],
                },
                Handler {
                    trigger: Trigger::ModalSubmit {
                        id: "warn_modal".to_owned(),
                    },
                    actions: vec![Statement::Reply {
                        content: "Submitted: {modal.reason}".to_owned(),
                        ephemeral: true,
                        embeds: Vec::new(),
                        components: vec![ComponentRow::EntitySelectMenu {
                            id: "pick_channel".to_owned(),
                            kind: EntitySelectKind::Channel,
                            placeholder: Some("Pick channel".to_owned()),
                            min_values: Some(1),
                            max_values: Some(1),
                            disabled: false,
                            channel_types: vec![ChannelFilter::Text],
                        }],
                        poll: None,
                        attachments: vec![AttachmentSpec {
                            filename: "log.txt".to_owned(),
                            content: "Warned by {user.name}".to_owned(),
                        }],
                    }],
                },
                Handler {
                    trigger: Trigger::UserCommand {
                        name: "Inspect Member".to_owned(),
                        default_permission: CommandPermission::Everyone,
                        availability: CommandAvailability::default(),
                    },
                    actions: vec![reply("User {target} ({target.id})")],
                },
                Handler {
                    trigger: Trigger::MessageCommand {
                        name: "Create Poll Thread".to_owned(),
                        default_permission: CommandPermission::Everyone,
                        availability: CommandAvailability::default(),
                    },
                    actions: vec![
                        Statement::CreateThreadFromMessage {
                            name: "Discussion".to_owned(),
                            auto_archive_minutes: Some(1440),
                        },
                        Statement::Reply {
                            content: "".to_owned(),
                            ephemeral: false,
                            embeds: Vec::new(),
                            components: Vec::new(),
                            poll: Some(PollSpec {
                                question: "Agree?".to_owned(),
                                answers: vec![
                                    PollAnswerSpec {
                                        text: "Yes".to_owned(),
                                        emoji: Some("👍".to_owned()),
                                    },
                                    PollAnswerSpec {
                                        text: "No".to_owned(),
                                        emoji: None,
                                    },
                                ],
                                duration_hours: 24,
                                allow_multiselect: false,
                            }),
                            attachments: Vec::new(),
                        },
                    ],
                },
                Handler {
                    trigger: Trigger::AutoModExecution { rule_id: None },
                    actions: vec![Statement::SendMessage {
                        channel_id: "123456789012345678".to_owned(),
                        content: "AutoMod hit: {automod.keyword}".to_owned(),
                        embeds: Vec::new(),
                        components: Vec::new(),
                        poll: None,
                        attachments: Vec::new(),
                        reply_to_message_id: None,
                    }],
                },
            ],
            ..Program::default()
        };

        let compiled = program.compile().expect("new features compile");
        assert_eq!(compiled.commands().len(), 1);
        assert_eq!(compiled.commands()[0].groups.len(), 1);
        assert_eq!(compiled.context_commands().len(), 2);
        assert!(compiled.gateway_needs().automod);

        // Modal after reply must fail.
        let modal_after_reply = Program {
            handlers: vec![slash(
                "bad",
                vec![
                    reply("first"),
                    Statement::ShowModal {
                        id: "m".to_owned(),
                        title: "Title".to_owned(),
                        inputs: vec![ModalInputSpec {
                            id: "f".to_owned(),
                            label: "Field".to_owned(),
                            style: TextInputStyle::Short,
                            placeholder: None,
                            required: true,
                            min_length: None,
                            max_length: None,
                            value: None,
                        }],
                    },
                ],
            )],
            ..Program::default()
        };
        assert!(matches!(
            modal_after_reply.compile(),
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::ModalNotFirstResponse,
                    ..
                },
                ..
            })
        ));

        let defer_after_reply = Program {
            handlers: vec![slash(
                "bad-defer",
                vec![
                    reply("first"),
                    Statement::DeferInteraction { ephemeral: false },
                ],
            )],
            ..Program::default()
        };
        assert!(matches!(
            defer_after_reply.compile(),
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::DeferNotFirstResponse,
                    ..
                },
                ..
            })
        ));
    }

    #[test]
    fn compiles_and_validates_reusable_subflows() {
        let valid = program(
            r#"{
                "subflows":[
                    {"name":"audit_log","actions":[
                        {"type":"send_message","channel_id":"123456789012345678","content":"Action by {user}: {var:reason}"}
                    ]},
                    {"name":"warn_member","actions":[
                        {"type":"set_variable","scope":"local","name":"reason","value":{"type":"text","value":"warned"}},
                        {"type":"call_subflow","name":"audit_log"}
                    ]}
                ],
                "handlers":[
                    {"trigger":{"type":"slash_command","name":"warn","description":"Warn"},"actions":[
                        {"type":"call_subflow","name":"warn_member"},
                        {"type":"reply","content":"Done"}
                    ]}
                ]
            }"#,
        );
        assert!(valid.is_ok());

        let cycle = program(
            r#"{
                "subflows":[
                    {"name":"a","actions":[{"type":"call_subflow","name":"b"}]},
                    {"name":"b","actions":[{"type":"call_subflow","name":"a"}]}
                ],
                "handlers":[]
            }"#,
        );
        assert!(matches!(
            cycle,
            Err(CompileError::Subflow {
                subflow: 0,
                reason: HandlerError::Step {
                    reason: StepError::SubflowCycle(_),
                    ..
                },
            })
        ));

        let unknown = program(
            r#"{
                "subflows":[],
                "handlers":[
                    {"trigger":{"type":"member_join"},"actions":[{"type":"call_subflow","name":"missing"}]}
                ]
            }"#,
        );
        assert!(matches!(
            unknown,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::UnknownSubflow(_),
                    ..
                },
            })
        ));

        let incompatible = program(
            r#"{
                "subflows":[
                    {"name":"say_hi","actions":[{"type":"reply","content":"hi"}]}
                ],
                "handlers":[
                    {"trigger":{"type":"schedule","interval":5,"unit":"minutes"},"actions":[{"type":"call_subflow","name":"say_hi"}]}
                ]
            }"#,
        );
        assert!(matches!(
            incompatible,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::NotAvailable {
                        action: "reply",
                        ..
                    },
                    ..
                },
            })
        ));
    }

    #[test]
    fn compiles_and_validates_channel_triggers_and_actions() {
        let valid = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"channel_create"},
                        "actions":[
                            {"type":"create_channel","name":"ticket-{user.name}","kind":"text","category_id":"123456789012345678","topic":"Support for {user}","slowmode_seconds":10},
                            {"type":"set_channel_permission","channel_id":"{created.channel.id}","target_kind":"role","target_id":"123456789012345678","preset":"deny_view"},
                            {"type":"send_message","channel_id":"{created.channel.id}","content":"Created {created.channel} from {channel.name}"},
                            {"type":"update_thread","thread_id":"123456789012345678","archived":true,"locked":true},
                            {"type":"delete_channel","channel_id":"{created.channel.id}","reason":"cleanup"}
                        ]
                    },
                    {
                        "trigger":{"type":"channel_delete"},
                        "actions":[
                            {"type":"send_message","channel_id":"123456789012345678","content":"Deleted #{channel.name}"}
                        ]
                    }
                ]
            }"#,
        );
        assert!(valid.is_ok(), "unexpected error: {valid:?}");

        let scheduled_create = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"schedule","interval":5,"unit":"minutes"},"actions":[
                        {"type":"create_channel","name":"scheduled","kind":"text"}
                    ]}
                ]
            }"#,
        );
        assert!(matches!(
            scheduled_create,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::NotAvailable {
                        action: "create channel",
                        ..
                    },
                    ..
                },
            })
        ));

        let bad_slowmode = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"channel_create"},"actions":[
                        {"type":"create_channel","name":"slow","kind":"text","slowmode_seconds":21601}
                    ]}
                ]
            }"#,
        );
        assert!(matches!(
            bad_slowmode,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::InvalidSlowmode,
                    ..
                },
            })
        ));

        let empty_thread_update = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"channel_create"},"actions":[
                        {"type":"update_thread","thread_id":"123456789012345678"}
                    ]}
                ]
            }"#,
        );
        assert!(matches!(
            empty_thread_update,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::EmptyThreadUpdate,
                    ..
                },
            })
        ));
    }

    #[test]
    fn compiles_and_validates_moderation_roles_and_automod() {
        let valid = program(
            r##"{
                "handlers":[
                    {
                        "trigger":{"type":"role_create"},
                        "actions":[
                            {"type":"create_role","name":"VIP-{role.name}","color":"#3b82f6","hoist":true,"mentionable":true,"reason":"vip tier"},
                            {"type":"set_member_role","action":"add","member_id":"123456789012345678","role_id":"{created.role.id}"},
                            {"type":"set_nickname","member_id":"123456789012345678","nickname":"VIP Ada"},
                            {"type":"moderate_voice","member_id":"123456789012345678","action":"move","channel_id":"222222222222222222"},
                            {"type":"remove_timeout","member_id":"123456789012345678"},
                            {"type":"unban","user_id":"123456789012345678"},
                            {"type":"create_automod_rule","name":"Block scam links","keywords":"free nitro, gift link","custom_message":"Not allowed","alert_channel_id":"333333333333333333"},
                            {"type":"delete_role","role_id":"{created.role.id}"}
                        ]
                    },
                    {
                        "trigger":{"type":"role_delete"},
                        "actions":[
                            {"type":"send_message","channel_id":"123456789012345678","content":"Role {role.id} deleted"}
                        ]
                    }
                ]
            }"##,
        );
        assert!(valid.is_ok(), "unexpected error: {valid:?}");

        let missing_move_channel = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"member_join"},"actions":[
                        {"type":"moderate_voice","member_id":"{user.id}","action":"move"}
                    ]}
                ]
            }"#,
        );
        assert!(matches!(
            missing_move_channel,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::MissingVoiceChannel,
                    ..
                },
            })
        ));

        let empty_keywords = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"role_create"},"actions":[
                        {"type":"create_automod_rule","name":"Empty","keywords":" , "}
                    ]}
                ]
            }"#,
        );
        assert!(matches!(
            empty_keywords,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::InvalidAutoModKeywords,
                    ..
                },
            })
        ));
    }

    #[test]
    fn compiles_and_validates_invites_events_polls_and_messages() {
        let valid = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"invite_delete"},
                        "actions":[
                            {"type":"create_invite","channel_id":"123456789012345678","max_age_seconds":3600,"max_uses":5,"temporary":true},
                            {"type":"send_message","channel_id":"123456789012345678","content":"Invite {created.invite.url} replacing {invite.code}"},
                            {"type":"delete_invite","code":"{created.invite.code}","reason":"expired"}
                        ]
                    },
                    {
                        "trigger":{"type":"poll_vote_remove"},
                        "actions":[
                            {"type":"clear_reactions","channel_id":"{channel.id}","message_id":"{message.id}","emoji":"👍"},
                            {"type":"edit_message","channel_id":"{channel.id}","message_id":"{message.id}","content":"Updated"},
                            {"type":"end_poll","channel_id":"{channel.id}","message_id":"{message.id}"},
                            {"type":"delete_message_by_id","channel_id":"{channel.id}","message_id":"{message.id}"},
                            {"type":"create_scheduled_event","name":"Community Q&A","description":"AMA","starts_in_minutes":60,"duration_minutes":90,"location":"Discord Stage"},
                            {"type":"delete_scheduled_event","event_id":"{created.event.id}"}
                        ]
                    }
                ]
            }"#,
        )
        .expect("valid Lot 3 program");

        assert_eq!(
            valid.gateway_needs(),
            GatewayNeeds {
                invites: true,
                polls: true,
                ..GatewayNeeds::default()
            }
        );

        let bad_age = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"invite_delete"},"actions":[
                        {"type":"create_invite","channel_id":"123456789012345678","max_age_seconds":700000,"max_uses":0}
                    ]}
                ]
            }"#,
        );
        assert!(matches!(
            bad_age,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::InvalidInviteAge,
                    ..
                },
            })
        ));

        let bad_timing = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"poll_vote_remove"},"actions":[
                        {"type":"create_scheduled_event","name":"Party","starts_in_minutes":0,"duration_minutes":30,"location":"Stage"}
                    ]}
                ]
            }"#,
        );
        assert!(matches!(
            bad_timing,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::InvalidEventTiming,
                    ..
                },
            })
        ));
    }

    #[test]
    fn compiles_and_validates_webhooks_stage_audit_and_channel_updates() {
        let valid = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"audit_log_entry_create"},
                        "actions":[
                            {"type":"create_webhook","channel_id":"123456789012345678","name":"AuditRelay","reason":"setup"},
                            {"type":"execute_webhook","webhook_id":"{created.webhook.id}","username":"Watcher","avatar_url":"https://example.com/avatar.png","content":"{audit.action} on {audit.target_id}: {audit.reason} by {user}"},
                            {"type":"delete_webhook","webhook_id":"{created.webhook.id}","reason":"cleanup"}
                        ]
                    },
                    {
                        "trigger":{"type":"stage_instance_event","kind":"create"},
                        "actions":[
                            {"type":"update_stage_instance","channel_id":"{channel.id}","topic":"Updated: {stage.topic}","reason":"clarify"},
                            {"type":"delete_stage_instance","channel_id":"{channel.id}"}
                        ]
                    },
                    {
                        "trigger":{"type":"webhooks_update"},
                        "actions":[
                            {"type":"trigger_typing","channel_id":"{channel.id}"},
                            {"type":"update_channel","channel_id":"{channel.id}","name":"hook-alerts","topic":"Webhook logs","slowmode_seconds":5}
                        ]
                    },
                    {
                        "trigger":{"type":"guild_expressions_update","kind":"emojis"},
                        "actions":[
                            {"type":"create_stage_instance","channel_id":"123456789012345678","topic":"Emoji review ({expression.count})"}
                        ]
                    }
                ]
            }"#,
        )
        .expect("valid Lot 4 program");

        assert_eq!(
            valid.gateway_needs(),
            GatewayNeeds {
                moderation: true,
                webhooks: true,
                expressions: true,
                ..GatewayNeeds::default()
            }
        );

        let empty_channel_update = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"webhooks_update"},"actions":[
                        {"type":"update_channel","channel_id":"{channel.id}"}
                    ]}
                ]
            }"#,
        );
        assert!(matches!(
            empty_channel_update,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::EmptyChannelUpdate,
                    ..
                },
            })
        ));

        let bad_webhook_avatar = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"webhooks_update"},"actions":[
                        {"type":"execute_webhook","webhook_id":"123456789012345678","avatar_url":"ftp://example.com/x.png","content":"hi"}
                    ]}
                ]
            }"#,
        );
        assert!(matches!(
            bad_webhook_avatar,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::InvalidUrl(_),
                    ..
                },
            })
        ));

        let schedule_stage_disallowed = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"schedule","interval":5,"unit":"minutes"},"actions":[
                        {"type":"create_stage_instance","channel_id":"123456789012345678","topic":"Town Hall"}
                    ]}
                ]
            }"#,
        );
        assert!(matches!(
            schedule_stage_disallowed,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::NotAvailable { .. },
                    ..
                },
            })
        ));
    }

    #[test]
    fn compiles_and_validates_advanced_text_choice_and_timestamp_expressions() {
        let valid = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"message_contains","pattern":"!fmt","case_sensitive":false},
                        "actions":[
                            {"type":"set_variable","scope":"local","name":"len","value":{"type":"text_op","op":"length","value":{"type":"text","value":"abc"}}},
                            {"type":"set_variable","scope":"local","name":"clean","value":{"type":"text_replace","text":{"type":"text","value":"hi {member:nick}"},"from":{"type":"text","value":"hi"},"to":{"type":"text","value":"hello"}}},
                            {"type":"set_variable","scope":"local","name":"pick","value":{"type":"random_choice","items":"alpha, {server:bonus}, gamma"}},
                            {"type":"set_variable","scope":"local","name":"ts","value":{"type":"discord_timestamp","offset_seconds":{"type":"number","value":300},"style":"relative"}},
                            {"type":"if","condition":{"type":"compare","op":"starts_with","left":{"type":"text","value":"Hello World"},"right":{"type":"text","value":"hello"}},"then":[
                                {"type":"reply","content":"{var:len} / {var:clean} / {var:pick} / {var:ts}"}
                            ],"else":[]}
                        ]
                    }
                ]
            }"#,
        )
        .expect("valid Lot 5 program");

        assert!(valid.uses_saved_variables());

        let empty_choices = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"member_join"},"actions":[
                        {"type":"set_variable","scope":"local","name":"pick","value":{"type":"random_choice","items":" , , "}}
                    ]}
                ]
            }"#,
        );
        assert!(matches!(
            empty_choices,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::InvalidRandomChoices,
                    ..
                },
            })
        ));
    }

    #[test]
    fn compiles_and_validates_loops_break_continue_and_logic_exprs() {
        let valid = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"message_contains","pattern":"!loop","case_sensitive":false},
                        "actions":[
                            {"type":"repeat","count":{"type":"number","value":5},"index_var":"i","do":[
                                {"type":"if","condition":{"type":"compare","op":"equal","left":{"type":"variable","scope":"local","name":"i"},"right":{"type":"number","value":2}},"then":[{"type":"continue"}],"else":[]},
                                {"type":"if","condition":{"type":"compare","op":"equal","left":{"type":"variable","scope":"local","name":"i"},"right":{"type":"number","value":4}},"then":[{"type":"break"}],"else":[]},
                                {"type":"reply","content":"Step {var:i}"}
                            ]},
                            {"type":"for_each","list":{"type":"text","value":"a, b, c"},"separator":",","item_var":"entry","do":[
                                {"type":"set_variable","scope":"local","name":"label","value":{"type":"ternary","condition":{"type":"is_empty","value":{"type":"variable","scope":"local","name":"missing"}},"when_true":{"type":"text_concat","left":{"type":"text","value":"item="},"right":{"type":"coalesce","value":{"type":"variable","scope":"local","name":"entry"},"fallback":{"type":"text","value":"none"}}},"when_false":{"type":"text","value":"set"}}},
                                {"type":"if","condition":{"type":"var_exists","scope":"member","name":"vip"},"then":[{"type":"reply","content":"{var:label}"}],"else":[]}
                            ]}
                        ]
                    }
                ]
            }"#,
        )
        .expect("valid Lot 6 program");

        assert!(valid.uses_saved_variables());

        let break_outside = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"member_join"},"actions":[{"type":"break"}]}
                ]
            }"#,
        );
        assert!(matches!(
            break_outside,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::BreakOutsideLoop,
                    ..
                },
            })
        ));

        let continue_outside = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"member_join"},"actions":[{"type":"continue"}]}
                ]
            }"#,
        );
        assert!(matches!(
            continue_outside,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::ContinueOutsideLoop,
                    ..
                },
            })
        ));

        let return_outside = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"member_join"},"actions":[{"type":"return"}]}
                ]
            }"#,
        );
        assert!(matches!(
            return_outside,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::ReturnOutsideSubflow,
                    ..
                },
            })
        ));
    }

    #[test]
    fn compiles_native_iteration_bounded_wrappers_and_durable_debounce() {
        let valid = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"message_contains","pattern":"!flow","case_sensitive":false},
                        "actions":[
                            {"type":"for_each_value","list":{"type":"json_parse","value":{"type":"text","value":"[1,\"two\"]"}},"item_var":"item","index_var":"index","do":[
                                {"type":"debug_log","message":"{var:index}:{var:item}"}
                            ]},
                            {"type":"parallel","actions":[
                                {"type":"http_request","method":"get","url":"https://api.example.com/a"},
                                {"type":"debug_log","message":"fanout"}
                            ]},
                            {"type":"retry","attempts":3,"backoff_seconds":2,"actions":[
                                {"type":"http_request","method":"get","url":"https://api.example.com/retry"}
                            ]},
                            {"type":"action_timeout","seconds":10,"actions":[
                                {"type":"trigger_typing","channel_id":"{channel.id}"}
                            ]},
                            {"type":"debounce","scope":"member","key":"typing","seconds":{"type":"number","value":5},"event_name":"after_typing","payload":{"type":"empty_object"}}
                        ]
                    },
                    {"trigger":{"type":"custom_event","name":"after_typing"},"actions":[
                        {"type":"debug_log","message":"settled"}
                    ]}
                ]
            }"#,
        )
        .expect("valid flow primitives");
        assert!(valid.uses_dynamic_tasks());

        let post_retry = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"retry","attempts":2,"backoff_seconds":1,"actions":[
                    {"type":"http_request","method":"post","url":"https://api.example.com/write"}
                ]}
            ]}]}"#,
        );
        assert!(matches!(
            post_retry,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::InvalidWrappedAction,
                    ..
                },
                ..
            })
        ));

        let duplicate_locals = program(
            r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
                {"type":"for_each_value","list":{"type":"empty_list"},"item_var":"item","index_var":"item","do":[]}
            ]}]}"#,
        );
        assert!(matches!(
            duplicate_locals,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::DuplicateNativeForEachLocal,
                    ..
                },
                ..
            })
        ));

        let local_debounce = program(
            r#"{"handlers":[
                {"trigger":{"type":"member_join"},"actions":[
                    {"type":"debounce","scope":"local","key":"typing","seconds":{"type":"number","value":5},"event_name":"after","payload":{"type":"empty_object"}}
                ]},
                {"trigger":{"type":"custom_event","name":"after"},"actions":[{"type":"debug_log","message":"ok"}]}
            ]}"#,
        );
        assert!(matches!(
            local_debounce,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::DebounceMustBePersistent,
                    ..
                },
                ..
            })
        ));
    }

    #[test]
    fn compiles_and_validates_cooldown_list_ops_and_webhook_thread_id() {
        let valid = program(
            r#"{
                "handlers":[
                    {
                        "trigger":{"type":"slash_command","name":"daily","description":"Daily","options":[]},
                        "actions":[
                            {
                                "type":"cooldown",
                                "scope":"member",
                                "key":"daily",
                                "seconds":{"type":"number","value":300},
                                "on_cooldown":[
                                    {"type":"reply","content":"Wait {cooldown.remaining}s ({cooldown.until})","ephemeral":true},
                                    {"type":"stop"}
                                ]
                            },
                            {"type":"set_variable","scope":"member","name":"bag","value":{"type":"list_append","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"gem"},"unique":true}},
                            {"type":"set_variable","scope":"member","name":"bag","value":{"type":"list_remove","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"coal"},"case_sensitive":false}},
                            {"type":"if","condition":{"type":"list_contains","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"GEM"},"case_sensitive":false},"then":[
                                {"type":"execute_webhook","webhook_id":"123456789012345678","thread_id":"{created.channel.id}","content":"Size={var:cnt}"},
                                {"type":"reply","content":"Item1"}
                            ],"else":[]},
                            {"type":"set_variable","scope":"local","name":"cnt","value":{"type":"list_length","list":{"type":"variable","scope":"member","name":"bag"},"separator":","}},
                            {"type":"set_variable","scope":"local","name":"first","value":{"type":"list_get","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","index":{"type":"number","value":1}}}
                        ]
                    }
                ]
            }"#,
        )
        .expect("valid Lot 8 program");

        assert!(valid.uses_saved_variables());

        let schedule_cooldown = program(
            r#"{
                "handlers":[
                    {"trigger":{"type":"schedule","interval":5,"unit":"minutes"},"actions":[
                        {"type":"cooldown","scope":"server","key":"sync","seconds":{"type":"number","value":60},"on_cooldown":[]}
                    ]}
                ]
            }"#,
        );
        assert!(matches!(
            schedule_cooldown,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::NotAvailable { .. },
                    ..
                },
            })
        ));
    }

    #[test]
    fn compiles_command_permissions_and_rejects_has_permission_on_gateway_events() {
        let valid = program(
            r#"{
                "handlers": [
                    {
                        "trigger": {
                            "type": "slash_command",
                            "name": "purge",
                            "description": "Delete recent messages",
                            "options": [],
                            "default_permission": "manage_messages"
                        },
                        "actions": [
                            {
                                "type": "if",
                                "condition": {"type": "has_permission", "permission": "manage_messages"},
                                "then": [{"type": "reply", "content": "Allowed", "ephemeral": true}],
                                "else": [{"type": "reply", "content": "Denied", "ephemeral": true}]
                            }
                        ]
                    },
                    {
                        "trigger": {
                            "type": "user_command",
                            "name": "Warn Member",
                            "default_permission": "moderate_members"
                        },
                        "actions": [{"type": "reply", "content": "Warned"}]
                    }
                ]
            }"#,
        )
        .expect("valid command permissions");

        assert_eq!(
            valid.commands()[0].default_permission,
            CommandPermission::ManageMessages
        );
        assert_eq!(
            valid.context_commands()[0].default_permission,
            CommandPermission::ModerateMembers
        );

        let gateway_err = program(
            r#"{
                "handlers": [
                    {
                        "trigger": {"type": "message_contains", "pattern": "hi"},
                        "actions": [
                            {
                                "type": "if",
                                "condition": {"type": "has_permission", "permission": "manage_messages"},
                                "then": [{"type": "stop"}],
                                "else": []
                            }
                        ]
                    }
                ]
            }"#,
        );
        assert!(matches!(
            gateway_err,
            Err(CompileError::Handler {
                handler: 0,
                reason: HandlerError::Step {
                    reason: StepError::NotAvailable {
                        action: "permission check",
                        ..
                    },
                    ..
                },
            })
        ));
    }

    #[test]
    fn compiles_and_validates_http_requests() {
        let valid = program(
            r#"{
                "handlers": [
                    {
                        "trigger": {"type": "slash_command", "name": "weather", "description": "Get weather", "options": []},
                        "actions": [
                            {
                                "type": "http_request",
                                "method": "post",
                                "url": "https://api.example.com/v1/weather",
                                "query": "city={option.city}\nunits=metric",
                                "headers": "Authorization: Bearer {server.api_key}\nContent-Type: application/json",
                                "body": "{\"city\":\"{option.city}\"}"
                            },
                            {
                                "type": "reply",
                                "content": "Status {http.status}: {http.json.current.temp_c}"
                            }
                        ]
                    }
                ]
            }"#,
        )
        .expect("valid http request");
        assert!(matches!(
            &valid.handlers[0].steps[0],
            Step::HttpRequest {
                method: HttpMethod::Post,
                query,
                headers,
                body: Some(_),
                ..
            } if query.len() == 2 && headers.len() == 2
        ));

        let http_err = program(
            r#"{
                "handlers": [
                    {
                        "trigger": {"type": "slash_command", "name": "bad", "description": "Bad", "options": []},
                        "actions": [
                            {"type": "http_request", "method": "get", "url": "http://api.example.com/test"}
                        ]
                    }
                ]
            }"#,
        );
        assert!(matches!(
            http_err,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::InvalidHttpUrl(_),
                    ..
                },
                ..
            })
        ));

        let localhost_err = program(
            r#"{
                "handlers": [
                    {
                        "trigger": {"type": "slash_command", "name": "bad", "description": "Bad", "options": []},
                        "actions": [
                            {"type": "http_request", "method": "get", "url": "https://localhost:8080/secret"}
                        ]
                    }
                ]
            }"#,
        );
        assert!(matches!(
            localhost_err,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::InvalidHttpUrl(_),
                    ..
                },
                ..
            })
        ));

        let host_header_err = program(
            r#"{
                "handlers": [
                    {
                        "trigger": {"type": "slash_command", "name": "bad", "description": "Bad", "options": []},
                        "actions": [
                            {
                                "type": "http_request",
                                "method": "get",
                                "url": "https://api.example.com/data",
                                "headers": "Host: evil.example"
                            }
                        ]
                    }
                ]
            }"#,
        );
        assert!(matches!(
            host_header_err,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::InvalidHttpHeader(_),
                    ..
                },
                ..
            })
        ));
    }

    #[test]
    fn compiles_and_validates_incoming_webhooks() {
        let valid = program(
            r#"{
                "handlers": [
                    {
                        "trigger": {
                            "type": "webhook_received",
                            "name": "github_push",
                            "signature_algorithm": "hmac_sha256_hex",
                            "signature_header": "X-Hub-Signature-256"
                        },
                        "actions": [
                            {
                                "type": "set_variable",
                                "scope": "bot",
                                "name": "last_repo",
                                "value": {"type": "webhook_payload", "path": {"type": "text", "value": "repository.full_name"}}
                            },
                            {
                                "type": "set_variable",
                                "scope": "local",
                                "name": "delivery",
                                "value": {"type": "webhook_header", "name": {"type": "text", "value": "x-github-delivery"}}
                            },
                            {
                                "type": "send_message",
                                "channel_id": "123456789012345678",
                                "content": "Push from {webhook.json.sender.login} ({webhook.header.x-github-event})"
                            },
                            {
                                "type": "webhook_response",
                                "status": 202,
                                "headers": "X-Handled-By: disblock",
                                "json_body": {"type": "object_create", "key": {"type": "text", "value": "ok"}, "value": {"type": "boolean", "value": true}}
                            }
                        ]
                    }
                ]
            }"#,
        )
        .expect("valid webhook");

        assert_eq!(valid.gateway_needs(), GatewayNeeds::default());
        assert_eq!(valid.webhooks().len(), 1);
        assert_eq!(valid.webhooks()[0].name, "github_push");
        assert_eq!(
            valid.webhooks()[0].signature_algorithm,
            WebhookSignatureAlgorithm::HmacSha256Hex
        );
        assert_eq!(valid.webhooks()[0].signature_header, "x-hub-signature-256");

        let duplicate = program(
            r#"{
                "handlers": [
                    {"trigger": {"type": "webhook_received", "name": "orders"}, "actions": [{"type": "debug_log", "message": "a"}]},
                    {"trigger": {"type": "webhook_received", "name": "orders"}, "actions": [{"type": "debug_log", "message": "b"}]}
                ]
            }"#,
        );
        assert!(matches!(
            duplicate,
            Err(CompileError::Handler {
                handler: 1,
                reason: HandlerError::DuplicateWebhook(_),
            })
        ));

        let missing_sig_header = program(
            r#"{
                "handlers": [
                    {
                        "trigger": {
                            "type": "webhook_received",
                            "name": "stripe",
                            "signature_algorithm": "hmac_sha256_timestamp",
                            "signature_header": ""
                        },
                        "actions": [{"type": "debug_log", "message": "ok"}]
                    }
                ]
            }"#,
        );
        assert!(matches!(
            missing_sig_header,
            Err(CompileError::Handler {
                reason: HandlerError::InvalidWebhookSignatureHeader(_),
                ..
            })
        ));

        let guild_var_err = program(
            r#"{
                "handlers": [
                    {
                        "trigger": {"type": "webhook_received", "name": "orders"},
                        "actions": [
                            {"type": "set_variable", "scope": "guild", "name": "count", "value": {"type": "number", "value": 1}}
                        ]
                    }
                ]
            }"#,
        );
        assert!(matches!(
            guild_var_err,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::NotAvailable {
                        action: "saved variable",
                        ..
                    },
                    ..
                },
                ..
            })
        ));

        let response_outside_webhook = program(
            r#"{
                "handlers": [
                    {
                        "trigger": {"type": "slash_command", "name": "ping", "description": "Ping", "options": []},
                        "actions": [{"type": "webhook_response", "status": 200, "body": "ok"}]
                    }
                ]
            }"#,
        );
        assert!(matches!(
            response_outside_webhook,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::NotAvailable {
                        action: "webhook response",
                        ..
                    },
                    ..
                },
                ..
            })
        ));

        let bad_status = program(
            r#"{
                "handlers": [
                    {
                        "trigger": {"type": "webhook_received", "name": "orders"},
                        "actions": [{"type": "webhook_response", "status": 99, "body": "no"}]
                    }
                ]
            }"#,
        );
        assert!(matches!(
            bad_status,
            Err(CompileError::Handler {
                reason: HandlerError::Step {
                    reason: StepError::InvalidWebhookStatus(99),
                    ..
                },
                ..
            })
        ));

        for header in [
            "Set-Cookie",
            "content-security-policy",
            "X-Content-Type-Options",
        ] {
            let reserved = program(&format!(
                r#"{{
                    "handlers": [
                        {{
                            "trigger": {{"type": "webhook_received", "name": "orders"}},
                            "actions": [{{"type": "webhook_response", "status": 200, "headers": "{header}: x", "body": "ok"}}]
                        }}
                    ]
                }}"#
            ));
            assert!(
                matches!(
                    reserved,
                    Err(CompileError::Handler {
                        reason: HandlerError::Step {
                            reason: StepError::InvalidHttpHeader(_),
                            ..
                        },
                        ..
                    })
                ),
                "{header} must be refused on a webhook response"
            );
        }
    }
}

/// The editor and the public tools keep these limits in `web/src/discord/discordLimits.ts`:
/// both are checked against the same fixture, so neither drifts from what the runtime enforces.
#[cfg(test)]
mod discord_limits_fixture {
    use super::*;
    use std::collections::BTreeMap;

    const FIXTURE: &str = include_str!("../fixtures/discord_limits.json");

    #[test]
    fn web_limits_match_the_compiler() {
        let fixture: BTreeMap<String, u64> =
            serde_json::from_str(FIXTURE).expect("discord_limits.json is a map of numbers");
        let compiler: BTreeMap<String, u64> = [
            (
                "MAX_HANDLERS",
                u64::try_from(MAX_HANDLERS).expect("a positive limit"),
            ),
            (
                "MAX_SUBFLOWS",
                u64::try_from(MAX_SUBFLOWS).expect("a positive limit"),
            ),
            (
                "MAX_SUBFLOW_DEPTH",
                u64::try_from(MAX_SUBFLOW_DEPTH).expect("a positive limit"),
            ),
            (
                "MAX_COMMANDS",
                u64::try_from(MAX_COMMANDS).expect("a positive limit"),
            ),
            (
                "MAX_CONTEXT_COMMANDS",
                u64::try_from(MAX_CONTEXT_COMMANDS).expect("a positive limit"),
            ),
            (
                "MAX_SCHEDULES",
                u64::try_from(MAX_SCHEDULES).expect("a positive limit"),
            ),
            (
                "MAX_OPTIONS",
                u64::try_from(MAX_OPTIONS).expect("a positive limit"),
            ),
            (
                "MAX_CHOICES",
                u64::try_from(MAX_CHOICES).expect("a positive limit"),
            ),
            (
                "MAX_CHOICE_NAME_LEN",
                u64::try_from(MAX_CHOICE_NAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_CHOICE_VALUE_LEN",
                u64::try_from(MAX_CHOICE_VALUE_LEN).expect("a positive limit"),
            ),
            (
                "MAX_COMMAND_TOTAL_LEN",
                u64::try_from(MAX_COMMAND_TOTAL_LEN).expect("a positive limit"),
            ),
            (
                "MAX_OPTION_STRING_LENGTH",
                u64::from(MAX_OPTION_STRING_LENGTH),
            ),
            (
                "MAX_ATTACHMENT_FILE_TYPES",
                u64::try_from(MAX_ATTACHMENT_FILE_TYPES).expect("a positive limit"),
            ),
            (
                "MAX_STEPS",
                u64::try_from(MAX_STEPS).expect("a positive limit"),
            ),
            (
                "MAX_NESTING",
                u64::try_from(MAX_NESTING).expect("a positive limit"),
            ),
            (
                "MAX_EXPR_DEPTH",
                u64::try_from(MAX_EXPR_DEPTH).expect("a positive limit"),
            ),
            (
                "MAX_PATTERN_LEN",
                u64::try_from(MAX_PATTERN_LEN).expect("a positive limit"),
            ),
            (
                "MAX_NAME_LEN",
                u64::try_from(MAX_NAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_DESCRIPTION_LEN",
                u64::try_from(MAX_DESCRIPTION_LEN).expect("a positive limit"),
            ),
            ("MAX_WAIT_SECONDS", u64::from(MAX_WAIT_SECONDS)),
            (
                "MAX_TEMPORARY_MESSAGE_SECONDS",
                u64::from(MAX_TEMPORARY_MESSAGE_SECONDS),
            ),
            ("MAX_TIMEOUT_SECONDS", u64::from(MAX_TIMEOUT_SECONDS)),
            ("MAX_SCHEDULE_SECONDS", u64::from(MAX_SCHEDULE_SECONDS)),
            (
                "MAX_COOLDOWN_SECONDS",
                u64::try_from(MAX_COOLDOWN_SECONDS).expect("a positive limit"),
            ),
            (
                "MAX_VARIABLE_TTL_SECONDS",
                u64::try_from(MAX_VARIABLE_TTL_SECONDS).expect("a positive limit"),
            ),
            (
                "MAX_HTTP_HEADERS",
                u64::try_from(MAX_HTTP_HEADERS).expect("a positive limit"),
            ),
            (
                "MAX_HTTP_BODY_LEN",
                u64::try_from(MAX_HTTP_BODY_LEN).expect("a positive limit"),
            ),
            (
                "MAX_HTTP_REQUESTS_PER_RUN",
                u64::try_from(MAX_HTTP_REQUESTS_PER_RUN).expect("a positive limit"),
            ),
            (
                "MAX_ID_TEMPLATE_LEN",
                u64::try_from(MAX_ID_TEMPLATE_LEN).expect("a positive limit"),
            ),
            (
                "MAX_AUDIT_REASON_LEN",
                u64::try_from(MAX_AUDIT_REASON_LEN).expect("a positive limit"),
            ),
            (
                "MAX_CUSTOM_ID_LEN",
                u64::try_from(MAX_CUSTOM_ID_LEN).expect("a positive limit"),
            ),
            (
                "MAX_MESSAGE_LEN",
                u64::try_from(MAX_MESSAGE_LEN).expect("a positive limit"),
            ),
            (
                "MAX_EMBEDS",
                u64::try_from(MAX_EMBEDS).expect("a positive limit"),
            ),
            (
                "MAX_EMBED_TOTAL_LEN",
                u64::try_from(MAX_EMBED_TOTAL_LEN).expect("a positive limit"),
            ),
            (
                "MAX_EMBED_TITLE_LEN",
                u64::try_from(MAX_EMBED_TITLE_LEN).expect("a positive limit"),
            ),
            (
                "MAX_EMBED_DESCRIPTION_LEN",
                u64::try_from(MAX_EMBED_DESCRIPTION_LEN).expect("a positive limit"),
            ),
            (
                "MAX_EMBED_AUTHOR_NAME_LEN",
                u64::try_from(MAX_EMBED_AUTHOR_NAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_EMBED_FOOTER_TEXT_LEN",
                u64::try_from(MAX_EMBED_FOOTER_TEXT_LEN).expect("a positive limit"),
            ),
            (
                "MAX_EMBED_FIELD_NAME_LEN",
                u64::try_from(MAX_EMBED_FIELD_NAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_EMBED_FIELD_VALUE_LEN",
                u64::try_from(MAX_EMBED_FIELD_VALUE_LEN).expect("a positive limit"),
            ),
            (
                "MAX_EMBED_FIELDS",
                u64::try_from(MAX_EMBED_FIELDS).expect("a positive limit"),
            ),
            (
                "MAX_URL_LEN",
                u64::try_from(MAX_URL_LEN).expect("a positive limit"),
            ),
            (
                "MAX_BUTTON_URL_LEN",
                u64::try_from(MAX_BUTTON_URL_LEN).expect("a positive limit"),
            ),
            (
                "MAX_COMPONENT_ROWS",
                u64::try_from(MAX_COMPONENT_ROWS).expect("a positive limit"),
            ),
            (
                "MAX_ROW_BUTTONS",
                u64::try_from(MAX_ROW_BUTTONS).expect("a positive limit"),
            ),
            (
                "MAX_BUTTON_LABEL_LEN",
                u64::try_from(MAX_BUTTON_LABEL_LEN).expect("a positive limit"),
            ),
            (
                "MAX_SELECT_PLACEHOLDER_LEN",
                u64::try_from(MAX_SELECT_PLACEHOLDER_LEN).expect("a positive limit"),
            ),
            (
                "MAX_SELECT_OPTIONS",
                u64::try_from(MAX_SELECT_OPTIONS).expect("a positive limit"),
            ),
            (
                "MAX_SELECT_OPTION_LABEL_LEN",
                u64::try_from(MAX_SELECT_OPTION_LABEL_LEN).expect("a positive limit"),
            ),
            (
                "MAX_SELECT_OPTION_VALUE_LEN",
                u64::try_from(MAX_SELECT_OPTION_VALUE_LEN).expect("a positive limit"),
            ),
            (
                "MAX_SELECT_OPTION_DESCRIPTION_LEN",
                u64::try_from(MAX_SELECT_OPTION_DESCRIPTION_LEN).expect("a positive limit"),
            ),
            (
                "MAX_MODAL_INPUTS",
                u64::try_from(MAX_MODAL_INPUTS).expect("a positive limit"),
            ),
            (
                "MAX_MODAL_TITLE_LEN",
                u64::try_from(MAX_MODAL_TITLE_LEN).expect("a positive limit"),
            ),
            (
                "MAX_MODAL_LABEL_LEN",
                u64::try_from(MAX_MODAL_LABEL_LEN).expect("a positive limit"),
            ),
            (
                "MAX_MODAL_PLACEHOLDER_LEN",
                u64::try_from(MAX_MODAL_PLACEHOLDER_LEN).expect("a positive limit"),
            ),
            (
                "MAX_MODAL_VALUE_LEN",
                u64::try_from(MAX_MODAL_VALUE_LEN).expect("a positive limit"),
            ),
            (
                "MAX_POLL_ANSWERS",
                u64::try_from(MAX_POLL_ANSWERS).expect("a positive limit"),
            ),
            (
                "MAX_POLL_QUESTION_LEN",
                u64::try_from(MAX_POLL_QUESTION_LEN).expect("a positive limit"),
            ),
            (
                "MAX_POLL_ANSWER_LEN",
                u64::try_from(MAX_POLL_ANSWER_LEN).expect("a positive limit"),
            ),
            ("MAX_POLL_HOURS", u64::from(MAX_POLL_HOURS)),
            (
                "MAX_ATTACHMENTS",
                u64::try_from(MAX_ATTACHMENTS).expect("a positive limit"),
            ),
            (
                "MAX_ATTACHMENT_FILENAME_LEN",
                u64::try_from(MAX_ATTACHMENT_FILENAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_ATTACHMENT_CONTENT_LEN",
                u64::try_from(MAX_ATTACHMENT_CONTENT_LEN).expect("a positive limit"),
            ),
            (
                "MAX_THREAD_NAME_LEN",
                u64::try_from(MAX_THREAD_NAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_CHANNEL_NAME_LEN",
                u64::try_from(MAX_CHANNEL_NAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_CHANNEL_TOPIC_LEN",
                u64::try_from(MAX_CHANNEL_TOPIC_LEN).expect("a positive limit"),
            ),
            ("MAX_SLOWMODE_SECONDS", u64::from(MAX_SLOWMODE_SECONDS)),
            (
                "MAX_NICKNAME_LEN",
                u64::try_from(MAX_NICKNAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_ROLE_NAME_LEN",
                u64::try_from(MAX_ROLE_NAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_EMOJI_NAME_LEN",
                u64::try_from(MAX_EMOJI_NAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_STICKER_NAME_LEN",
                u64::try_from(MAX_STICKER_NAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_STICKER_FILE_BYTES",
                u64::try_from(MAX_STICKER_FILE_BYTES).expect("a positive limit"),
            ),
            (
                "MAX_GUILD_NAME_LEN",
                u64::try_from(MAX_GUILD_NAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_AUTOMOD_RULE_NAME_LEN",
                u64::try_from(MAX_AUTOMOD_RULE_NAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_AUTOMOD_KEYWORDS",
                u64::try_from(MAX_AUTOMOD_KEYWORDS).expect("a positive limit"),
            ),
            (
                "MAX_AUTOMOD_KEYWORD_LEN",
                u64::try_from(MAX_AUTOMOD_KEYWORD_LEN).expect("a positive limit"),
            ),
            (
                "MAX_AUTOMOD_CUSTOM_MESSAGE_LEN",
                u64::try_from(MAX_AUTOMOD_CUSTOM_MESSAGE_LEN).expect("a positive limit"),
            ),
            ("MAX_INVITE_AGE_SECONDS", u64::from(MAX_INVITE_AGE_SECONDS)),
            ("MAX_INVITE_USES", u64::from(MAX_INVITE_USES)),
            (
                "MAX_INVITE_CODE_LEN",
                u64::try_from(MAX_INVITE_CODE_LEN).expect("a positive limit"),
            ),
            (
                "MAX_EVENT_NAME_LEN",
                u64::try_from(MAX_EVENT_NAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_EVENT_DESCRIPTION_LEN",
                u64::try_from(MAX_EVENT_DESCRIPTION_LEN).expect("a positive limit"),
            ),
            (
                "MAX_EVENT_LOCATION_LEN",
                u64::try_from(MAX_EVENT_LOCATION_LEN).expect("a positive limit"),
            ),
            (
                "MAX_EVENT_OFFSET_MINUTES",
                u64::from(MAX_EVENT_OFFSET_MINUTES),
            ),
            (
                "MAX_WEBHOOK_NAME_LEN",
                u64::try_from(MAX_WEBHOOK_NAME_LEN).expect("a positive limit"),
            ),
            (
                "MAX_STAGE_TOPIC_LEN",
                u64::try_from(MAX_STAGE_TOPIC_LEN).expect("a positive limit"),
            ),
            (
                "MAX_RANDOM_CHOICE_ITEMS",
                u64::try_from(MAX_RANDOM_CHOICE_ITEMS).expect("a positive limit"),
            ),
            (
                "MAX_REPEAT_COUNT",
                u64::try_from(MAX_REPEAT_COUNT).expect("a positive limit"),
            ),
            ("MAX_PARALLEL_ACTIONS", MAX_PARALLEL_ACTIONS as u64),
            (
                "MAX_FLOW_RETRY_ATTEMPTS",
                u64::from(MAX_FLOW_RETRY_ATTEMPTS),
            ),
            (
                "MAX_FLOW_RETRY_BACKOFF_SECONDS",
                u64::from(MAX_FLOW_RETRY_BACKOFF_SECONDS),
            ),
            (
                "MAX_FLOW_TIMEOUT_SECONDS",
                u64::from(MAX_FLOW_TIMEOUT_SECONDS),
            ),
            (
                "MAX_WEBHOOKS",
                u64::try_from(MAX_WEBHOOKS).expect("a positive limit"),
            ),
        ]
        .into_iter()
        .map(|(name, value)| (name.to_owned(), value))
        .collect();
        assert_eq!(fixture, compiler);
    }
}
