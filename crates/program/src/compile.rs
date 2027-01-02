use std::collections::{BTreeSet, HashMap, HashSet};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use sha2::{Digest as _, Sha256};
use thiserror::Error;

use crate::canvas::{Canvas, CanvasError, MAX_CANVASES, MAX_MESSAGE_CANVASES};
use crate::french::Bilingual;
use crate::model::{
    AttachmentSpec, CalendarRepeat, CommandAvailability, CommandOption, CommandPermission,
    ComponentRow, EmbedSpec, Expr, ExpressionEventKind, HttpMethod, Localizations, ModalInputSpec,
    PollSpec, ScheduleUnit, ScheduledEventKind, Scope, StageEventKind, Statement, Subflow,
    SwitchCase, VoiceModAction, WebhookSignatureAlgorithm,
};
use crate::template::{Context, MAX_MESSAGE_LEN, MAX_NAMED_MEMBERS};
use crate::value::Value;

use self::commands::check_name;
use self::messages::check_component_id;
use self::parse::{
    check_archive_duration, decode_sticker_file, is_http_token_char, optional_guild_icon,
    optional_url, parse_automod_keywords, parse_color, parse_http_headers, parse_http_query,
    required_emoji_image, validate_http_url_template,
};

mod commands;
mod expr;
mod french;
mod ir;
mod messages;
mod parse;
mod triggers;

pub(crate) use self::commands::validate_choice_value;
pub(crate) use self::ir::{
    AtTimeEntry, AutoModMatcher, AutocompleteEntry, Calc, CalendarEntry, CompiledAccessory,
    CompiledAttachment, CompiledAttachmentContent, CompiledButton, CompiledComponentRow,
    CompiledEmbed, CompiledEmbedAuthor, CompiledEmbedField, CompiledEmbedFooter, CompiledEmoji,
    CompiledHandler, CompiledImage, CompiledMessage, CompiledModalInput, CompiledPoll,
    CompiledPollAnswer, CompiledSelectOption, Confirmation, HttpBody, MessageMatcher,
    ReactionMatcher, ScheduleEntry, Step, VoiceMatcher,
};
pub(crate) use self::parse::parse_emoji;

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
pub(crate) const MAX_CHOICES: usize = 25;
pub(crate) const MAX_CHOICE_NAME_LEN: usize = 100;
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
const MAX_TEXT_REPLACEMENTS: usize = 30;
const MAX_PATTERN_LEN: usize = 200;
const MAX_NAME_LEN: usize = 32;
const MAX_DESCRIPTION_LEN: usize = 100;
/// The locales Discord accepts as keys of a command's translations:
/// <https://discord.com/developers/docs/reference#locales>.
const DISCORD_LOCALES: [&str; 32] = [
    "id", "da", "de", "en-GB", "en-US", "es-ES", "es-419", "fr", "hr", "it", "lt", "hu", "nl",
    "no", "pl", "pt-BR", "ro", "fi", "sv-SE", "vi", "tr", "cs", "el", "bg", "ru", "uk", "hi", "th",
    "zh-CN", "ja", "zh-TW", "ko",
];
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
pub(crate) const MAX_EMOJI_TEMPLATE_LEN: usize = 100;
const MAX_AUDIT_REASON_LEN: usize = 512;
const MAX_CUSTOM_ID_LEN: usize = 100;
/// Start of the IDs of the buttons that Disblock answers itself.
pub const RESERVED_ID_PREFIX: &str = "disblock:";
const MAX_EMBEDS: usize = 10;
pub(crate) const MAX_EMBED_TOTAL_LEN: usize = 6000;
/// Items on one page of a paginated list.
const MAX_PAGE_ITEMS: u8 = 25;
pub(crate) const MAX_EMBED_TITLE_LEN: usize = 256;
pub(crate) const MAX_EMBED_DESCRIPTION_LEN: usize = 4096;
pub(crate) const MAX_EMBED_AUTHOR_NAME_LEN: usize = 256;
pub(crate) const MAX_EMBED_FOOTER_TEXT_LEN: usize = 2048;
pub(crate) const MAX_EMBED_FIELD_NAME_LEN: usize = 256;
pub(crate) const MAX_EMBED_FIELD_VALUE_LEN: usize = 1024;
const MAX_EMBED_FIELDS: usize = 25;
pub(crate) const MAX_URL_LEN: usize = 2048;
const MAX_BUTTON_URL_LEN: usize = 512;
const MAX_COMPONENT_ROWS: usize = 5;
const MAX_ROW_BUTTONS: usize = 5;
/// Every component of a layout counts, inside sections, rows and containers too.
pub(crate) const MAX_LAYOUT_COMPONENTS: usize = 40;
pub(crate) const MAX_LAYOUT_TEXT_LEN: usize = 4000;
const MAX_GALLERY_IMAGES: usize = 10;
pub(crate) const MAX_IMAGE_DESCRIPTION_LEN: usize = 1024;
pub(crate) const MAX_BUTTON_LABEL_LEN: usize = 80;
pub(crate) const MAX_SELECT_PLACEHOLDER_LEN: usize = 150;
const MAX_SELECT_OPTIONS: usize = 25;
/// Discord lets user, role, mentionable and channel menus pick up to 25 values.
const MAX_ENTITY_SELECT_VALUES: usize = 25;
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
pub const MAX_ATTACHMENTS: usize = 10;
const MAX_ATTACHMENT_FILENAME_LEN: usize = 100;
pub(crate) const MAX_ATTACHMENT_CONTENT_LEN: usize = 50_000;
pub(crate) const MAX_THREAD_NAME_LEN: usize = 100;
pub(crate) const MAX_CHANNEL_NAME_LEN: usize = 100;
pub(crate) const MAX_CHANNEL_TOPIC_LEN: usize = 1024;
pub(crate) const MAX_SLOWMODE_SECONDS: u16 = 21_600;
/// The most members a voice channel can be limited to.
pub(crate) const MAX_VOICE_USER_LIMIT: u16 = 99;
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
/// Work one run may do: a step costs 1, plus 1 per kilobyte it stores in variables.
pub(crate) const MAX_RUN_WORK: usize = 10_000;
pub(crate) const MAX_COOLDOWN_SECONDS: i64 = 30 * 24 * 60 * 60;
pub(crate) const MAX_VARIABLE_TTL_SECONDS: i64 = 30 * 24 * 60 * 60;
pub(crate) const MAX_LIST_ITEMS: usize = 100;
pub(crate) const MAX_WARNINGS_PER_MEMBER: usize = 100;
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
    #[error("a bot can have at most {MAX_CANVASES} images")]
    TooManyCanvases,
    #[error("two images have the same ID `{0}`")]
    DuplicateCanvas(String),
    #[error("image \"{name}\": {reason}")]
    Canvas { name: String, reason: CanvasError },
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
    /// The canvas at fault: no block is.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub canvas: Option<usize>,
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
            canvas: None,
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
            canvas: None,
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
            canvas: None,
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
    /// The case of a switch: its value without a `branch`, its actions with one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub case: Option<usize>,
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
    /// The component inside the container at `row`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub child: Option<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub button: Option<usize>,
    /// The option of a menu, or the image of a gallery.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub option: Option<usize>,
}

impl ComponentLocation {
    const fn row(row: usize) -> Self {
        Self {
            row,
            child: None,
            button: None,
            option: None,
        }
    }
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
    #[error("`{0}` is not a locale Discord translates commands into")]
    UnknownLocale(String),
    #[error("the `{0}` translation of the name is not a valid command name")]
    InvalidNameLocalization(String),
    #[error("the `{0}` translation of the description must be 1-100 characters")]
    InvalidDescriptionLocalization(String),
    #[error("menu commands have no description to translate")]
    MenuDescriptionLocalization,
    #[error("the `{0}` translation of a choice must be 1-100 characters")]
    InvalidChoiceLocalization(String),
    #[error("`{0}` has two different `{1}` translations: its subcommands must share one")]
    ConflictingLocalization(String, String),
    #[error("every subcommand of `/{0}` must be available in the same places")]
    ConflictingSubcommandAvailability(String),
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
    #[error(
        "`{0}` is not a valid component ID: use 1-{MAX_CUSTOM_ID_LEN} characters, and not `disblock:` at the start"
    )]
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
    #[error("no slash command of this bot is named `/{0}`")]
    UnknownAutocompleteCommand(String),
    #[error("`/{command}` has no option named `{option}`")]
    UnknownAutocompleteOption { command: String, option: String },
    #[error("option `{0}` already has a list of choices or suggestions: remove it, or its trigger")]
    AutocompleteAlreadyListed(String),
    #[error("option `{0}` already has a trigger for its suggestions")]
    DuplicateAutocomplete(String),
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
    #[error("`{0}` is not a valid voice channel ID")]
    InvalidVoiceChannelId(String),
    #[error("RSS subscriptions require a unique static public HTTPS feed URL")]
    InvalidFeed,
    #[error("scheduled triggers must run every 1 minute to 30 days")]
    InvalidSchedule,
    #[error("a calendar trigger needs a time between 00:00 and 23:59")]
    InvalidCalendarTime,
    #[error("`{0}` is not a time zone: use a name such as Europe/Paris")]
    InvalidCalendarTimezone(String),
    #[error("a calendar trigger needs at least one day of the week")]
    NoCalendarWeekday,
    #[error("a calendar trigger needs a day of the month between 1 and 31")]
    InvalidCalendarDay,
    #[error("a program can have only one trigger for failed runs")]
    DuplicateOnError,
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
    #[error(
        "suggestions are computed while a member types: only logic, values, variables of this run and saved variables that are read can be used"
    )]
    SuggestionsOnlyRead,
    #[error(
        "the run ends when it asks for a confirmation: put what follows in the yes or no branch"
    )]
    ConfirmNotLast,
    #[error("a page can have 1 to {MAX_PAGE_ITEMS} items")]
    InvalidPageItems,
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
    #[error("a block that replaces all needs 1 to {MAX_TEXT_REPLACEMENTS} replacements")]
    InvalidReplacements,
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
    #[error(
        "a message with text, sections, galleries, separators or containers cannot have embeds or a poll"
    )]
    LayoutWithEmbedsOrPoll,
    #[error(
        "a message can have at most {MAX_LAYOUT_COMPONENTS} components, counting its text, its files, each button and what containers and sections hold"
    )]
    TooManyLayoutComponents,
    #[error("the texts of one message can total at most {MAX_LAYOUT_TEXT_LEN} characters")]
    LayoutTextTooLong,
    #[error("a container needs at least one component, and cannot hold another container")]
    InvalidContainer,
    #[error("a gallery needs 1 to {MAX_GALLERY_IMAGES} images")]
    InvalidGallery,
    #[error("a button row must have 1 to {MAX_ROW_BUTTONS} buttons")]
    InvalidRowButtons,
    #[error(
        "`{0}` is not a valid component ID: use 1-{MAX_CUSTOM_ID_LEN} characters, and not `disblock:` at the start"
    )]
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
    #[error(
        "a message can have at most {MAX_ATTACHMENTS} files, counting the images of your Cloud it shows"
    )]
    TooManyMessageFiles,
    #[error("`{0}` is not a valid attachment filename")]
    InvalidFilename(String),
    #[error("a file is either a text or an image, not both")]
    CanvasWithContent,
    #[error("a message can have at most {MAX_MESSAGE_CANVASES} images")]
    TooManyMessageCanvases,
    #[error("the image to send no longer exists")]
    UnknownCanvas(String),
    #[error("`{0}` is not an argument of the image")]
    UnknownCanvasArg(String),
    #[error("only one image can be shown in the embed, and the message needs an embed")]
    InvalidCanvasEmbed,
    #[error("auto-archive duration must be 60, 1440, 4320, or 10080 minutes")]
    InvalidArchiveDuration,
    #[error("bulk delete count must be between 2 and 100")]
    InvalidBulkDeleteCount,
    #[error("slowmode delay must be between 0 and {MAX_SLOWMODE_SECONDS} seconds")]
    InvalidSlowmode,
    #[error("a voice channel takes 1 to {MAX_VOICE_USER_LIMIT} members, or no limit")]
    InvalidVoiceUserLimit,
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
    #[error("declare a new RSS item trigger for that feed first")]
    UnknownFeed,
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
    #[error("a while loop can run between 1 and {MAX_REPEAT_COUNT} turns")]
    InvalidWhileTurns,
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
    InvalidHttpHeader(Bilingual),
    #[error("invalid HTTP query parameter: {0}")]
    InvalidHttpQuery(Bilingual),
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
    /// Names of the options whose suggestions a handler computes.
    pub suggested: BTreeSet<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SlashSubcommandSpec {
    pub name: String,
    pub description: String,
    pub options: Vec<CommandOption>,
    /// Names of the options whose suggestions a handler computes.
    pub suggested: BTreeSet<String>,
    pub name_localizations: Localizations,
    pub description_localizations: Localizations,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SlashSubcommandGroupSpec {
    pub name: String,
    pub name_localizations: Localizations,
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

/// An option of a slash command or of one of its subcommands.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct OptionPath<'a> {
    pub command: &'a str,
    pub group: Option<&'a str>,
    pub subcommand: Option<&'a str>,
    pub option: &'a str,
}

/// A scheduled trigger to tick periodically while the bot is online.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct ScheduleSpec {
    pub interval: u32,
    pub unit: ScheduleUnit,
}

/// A trigger that runs at a local time, on some days, in a time zone.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct CalendarSpec {
    pub hour: u8,
    pub minute: u8,
    pub timezone: String,
    pub repeat: CalendarRepeat,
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
    /// Thread, channel, role and Stage events. Every connection receives them
    /// (`GUILDS` intent), but a bot with no other trigger still needs one.
    pub servers: bool,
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

/// A program whose every value has been checked against Discord's limits.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct CompiledProgram {
    pub(crate) handlers: Vec<CompiledHandler>,
    pub(crate) commands: Vec<SlashCommandSpec>,
    pub(crate) context_commands: Vec<ContextCommandSpec>,
    pub(crate) slash: HashMap<String, usize>,
    pub(crate) subcommands: HashMap<(String, Option<String>, String), usize>,
    pub(crate) autocompletes: Vec<AutocompleteEntry>,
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
    pub(crate) voice_join: Vec<VoiceMatcher>,
    pub(crate) voice_leave: Vec<VoiceMatcher>,
    pub(crate) voice_move: Vec<VoiceMatcher>,
    pub(crate) buttons: HashMap<String, usize>,
    pub(crate) selects: HashMap<String, usize>,
    pub(crate) schedules: Vec<ScheduleEntry>,
    pub(crate) at_times: Vec<AtTimeEntry>,
    pub(crate) calendars: Vec<CalendarEntry>,
    pub(crate) feeds: HashMap<String, (bool, usize)>,
    pub(crate) custom_events: HashMap<String, Vec<usize>>,
    /// The handler to run after a failed run.
    pub(crate) on_error: Option<usize>,
    pub(crate) webhooks: HashMap<String, usize>,
    pub(crate) webhook_specs: Vec<WebhookSpec>,
    /// What runs after each question, by a hash of the handler's name and the branches.
    pub(crate) confirmations: HashMap<String, Confirmation>,
    /// Whether this program can enqueue a durable dynamic task.
    pub(crate) dynamic_tasks: bool,
    /// Member and server variables the program reads or writes.
    pub(crate) saved: BTreeSet<(Scope, String)>,
    /// Whether the program reads or changes the warnings of members.
    pub(crate) warnings: bool,
    /// Members chosen in the blocks themselves whose warnings the program uses.
    pub(crate) warned_members: BTreeSet<u64>,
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
    pub fn autocomplete_choices(&self, path: &OptionPath<'_>) -> &[String] {
        let OptionPath {
            command,
            group,
            subcommand,
            option,
        } = *path;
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
            .find(|candidate| candidate.name == option)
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

    /// Distinct calendar times needed by the program, in handler order.
    #[must_use]
    pub fn calendars(&self) -> Vec<&CalendarSpec> {
        let mut distinct = Vec::new();
        for entry in &self.calendars {
            if !distinct.contains(&&entry.spec) {
                distinct.push(&entry.spec);
            }
        }
        distinct
    }

    fn scheduled_triggers(&self) -> usize {
        self.schedules.len() + self.at_times.len() + self.calendars.len() + self.feeds.len()
    }

    /// Static subscriptions and whether to discover a WebSub hub.
    pub fn feeds(&self) -> impl Iterator<Item = (&str, bool)> {
        self.feeds
            .iter()
            .map(|(url, (websub, _))| (url.as_str(), *websub))
    }

    /// Whether the runtime must keep its durable-task scheduler alive.
    #[must_use]
    pub const fn uses_dynamic_tasks(&self) -> bool {
        self.dynamic_tasks
    }

    /// Whether a handler runs after a failed run.
    #[must_use]
    pub const fn handles_errors(&self) -> bool {
        self.on_error.is_some()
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
            servers: !self.thread_create.is_empty()
                || !self.channel_create.is_empty()
                || !self.channel_update.is_empty()
                || !self.channel_delete.is_empty()
                || !self.role_create.is_empty()
                || !self.role_update.is_empty()
                || !self.role_delete.is_empty()
                || !self.stage_instances.is_empty(),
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
            voice_states: !self.voice_state_update.is_empty()
                || !self.voice_join.is_empty()
                || !self.voice_leave.is_empty()
                || !self.voice_move.is_empty(),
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

    /// Whether some handler reads or changes the warnings of members, which the runtime
    /// then loads before running it.
    #[must_use]
    pub const fn uses_warnings(&self) -> bool {
        self.warnings
    }

    /// The members whose warnings to load before a run: the ones its event names and the
    /// ones chosen in the blocks. `payload` is the one of a custom event.
    #[must_use]
    pub fn members_to_load(&self, context: &Context<'_>, payload: Option<&Value>) -> Vec<u64> {
        if !self.warnings {
            return Vec::new();
        }
        let mut members = context.named_members(payload);
        for member in self.warned_members.iter().take(MAX_NAMED_MEMBERS) {
            if !members.contains(member) {
                members.push(*member);
            }
        }
        members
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
    Autocomplete,
    AutocompleteWithoutGuild,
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
    VoiceJoin,
    VoiceLeave,
    VoiceMove,
    ButtonClick,
    SelectMenu,
    Schedule,
    AtTime,
    RssItem,
    CustomEvent,
    OnError,
    WebhookReceived,
    SubflowStandalone,
}

impl TriggerKind {
    const fn name(self) -> &'static str {
        match self {
            Self::Slash | Self::SlashWithoutGuild | Self::SlashSubcommand => "slash command",
            Self::Autocomplete | Self::AutocompleteWithoutGuild => "suggestions",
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
            Self::VoiceJoin => "voice join",
            Self::VoiceLeave => "voice leave",
            Self::VoiceMove => "voice move",
            Self::ButtonClick => "button click",
            Self::SelectMenu => "select menu",
            Self::Schedule => "scheduled task",
            Self::AtTime => "scheduled task",
            Self::RssItem => "RSS item",
            Self::CustomEvent => "custom event",
            Self::OnError => "failed run",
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

    /// Whether the trigger only computes suggestions, without any effect or write.
    const fn only_reads(self) -> bool {
        matches!(self, Self::Autocomplete | Self::AutocompleteWithoutGuild)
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
                | Self::RssItem
                | Self::AtTime
                | Self::WebhookReceived
        )
    }

    const fn has_guild(self) -> bool {
        !matches!(
            self,
            Self::SlashWithoutGuild
                | Self::AutocompleteWithoutGuild
                | Self::UserCommandWithoutGuild
                | Self::MessageCommandWithoutGuild
                | Self::Schedule
                | Self::RssItem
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
                | Self::Autocomplete
                | Self::UserCommand
                | Self::MessageCommand
                | Self::ButtonClick
                | Self::SelectMenu
                | Self::ModalSubmit
                | Self::SubflowStandalone
        )
    }
}

/// What a program declares, for the statements that name it.
#[derive(Clone, Copy)]
struct Declared<'a> {
    subflows: &'a HashMap<&'a str, (usize, &'a Subflow)>,
    feed_urls: &'a HashSet<&'a str>,
    custom_event_names: &'a HashSet<&'a str>,
    canvases: &'a HashMap<&'a str, Arc<Canvas>>,
    /// The images of the Cloud the program names.
    media: &'a Arc<BTreeSet<String>>,
}

/// Walks one handler's statements, keeping track of where it is for errors.
struct Checker<'a> {
    handler: usize,
    /// The handler as the activity log names it.
    label: &'a str,
    subflow: Option<usize>,
    trigger: TriggerKind,
    options: &'a [CommandOption],
    declared: Declared<'a>,
    subflow_stack: Vec<usize>,
    steps: usize,
    loop_depth: usize,
    can_show_modal: bool,
    saved: BTreeSet<(Scope, String)>,
    warnings: bool,
    warned_members: BTreeSet<u64>,
    confirmations: HashMap<String, Confirmation>,
    step_refs: Vec<StepRef>,
    expr_path: Vec<usize>,
    embed_loc: Option<EmbedLocation>,
    component_loc: Option<ComponentLocation>,
}

fn format_steps(refs: &[StepRef]) -> String {
    let mut parts = Vec::with_capacity(refs.len() * 2);
    for step in refs {
        parts.push(format!("step {}", step.index + 1));
        if let Some(case) = step.case {
            parts.push(format!("case {}", case + 1));
        } else if let Some(branch) = step.branch {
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
                canvas: None,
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
                canvas: None,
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
                    case: None,
                });
            }
            self.steps += 1;
            if self.steps > MAX_STEPS {
                return Err(self.fail_handler(HandlerError::TooManySteps));
            }
            if matches!(statement, Statement::Confirm { .. }) && index + 1 < statements.len() {
                return Err(self.fail(StepError::ConfirmNotLast));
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
        if trigger.only_reads() && !is_allowed_in_suggestions(statement) {
            return Err(self.fail(StepError::SuggestionsOnlyRead));
        }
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
            Statement::CreateTemporaryVoice {
                name,
                category_id,
                user_limit,
            } => {
                // The member must be in voice to be moved. Moving them there is not joining
                // voice again: a trigger on switches would create channels without end.
                self.require(
                    matches!(
                        trigger,
                        TriggerKind::VoiceJoin | TriggerKind::SubflowStandalone
                    ),
                    "create temporary voice channel",
                )?;
                if user_limit.is_some_and(|limit| !(1..=MAX_VOICE_USER_LIMIT).contains(&limit)) {
                    return Err(self.fail(StepError::InvalidVoiceUserLimit));
                }
                Step::CreateTemporaryVoice {
                    name: self
                        .required_text(name, MAX_CHANNEL_NAME_LEN, "channel name")
                        .map_err(|reason| self.fail(reason))?,
                    category_id: category_id
                        .as_deref()
                        .map(str::trim)
                        .filter(|id| !id.is_empty())
                        .map(|raw| self.id_or_template(raw))
                        .transpose()?,
                    user_limit: *user_limit,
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
            Statement::WarnMember { member_id, reason } => Step::WarnMember {
                member_id: self
                    .warned_member("warn member", member_id)
                    .map_err(|reason| self.fail(reason))?,
                reason: self
                    .optional_text(Some(reason), MAX_AUDIT_REASON_LEN, "warning reason")
                    .map_err(|reason| self.fail(reason))?,
            },
            Statement::RemoveWarning { member_id, number } => Step::RemoveWarning {
                member_id: self
                    .warned_member("remove warning", member_id)
                    .map_err(|reason| self.fail(reason))?,
                number: self.check_expr(number)?,
            },
            Statement::ClearWarnings { member_id } => Step::ClearWarnings {
                member_id: self
                    .warned_member("clear warnings", member_id)
                    .map_err(|reason| self.fail(reason))?,
            },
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
                let emoji = self
                    .optional_emoji(emoji.as_deref())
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
                emoji: self.emoji(emoji).map_err(|reason| self.fail(reason))?,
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
                Step::React(self.emoji(emoji).map_err(|reason| self.fail(reason))?)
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
                if !self
                    .declared
                    .custom_event_names
                    .contains(event_name.as_str())
                {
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
                if !self.declared.custom_event_names.contains(name.as_str()) {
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
            Statement::Suggest {
                list,
                only_matching,
            } => {
                self.require(
                    trigger.only_reads() || matches!(trigger, TriggerKind::SubflowStandalone),
                    "suggest choices",
                )?;
                Step::Suggest {
                    list: self.check_expr(list)?,
                    only_matching: *only_matching,
                }
            }
            Statement::Confirm {
                content,
                ephemeral,
                yes_label,
                no_label,
                style,
                then,
                otherwise,
            } => {
                self.require(trigger.is_interaction(), "ask for a confirmation")?;
                let message = self.check_message(content, &[], &[], None, &[], true)?;
                let mut label = |text: &str| {
                    self.required_text(text, MAX_BUTTON_LABEL_LEN, "button label")
                        .map_err(|reason| self.fail(reason))
                };
                let (yes_label, no_label) = (label(yes_label)?, label(no_label)?);
                Step::Confirm {
                    confirmation: self.confirmation(then, otherwise, nesting)?,
                    message,
                    ephemeral: *ephemeral,
                    yes_label,
                    no_label,
                    style: *style,
                }
            }
            Statement::Paginate {
                title,
                list,
                per_page,
                ephemeral,
            } => {
                self.require(trigger.is_interaction(), "show pages")?;
                self.can_show_modal = false;
                if !(1..=MAX_PAGE_ITEMS).contains(per_page) {
                    return Err(self.fail(StepError::InvalidPageItems));
                }
                Step::Paginate {
                    title: self
                        .required_text(title, MAX_EMBED_TITLE_LEN, "page title")
                        .map_err(|reason| self.fail(reason))?,
                    list: self.check_expr(list)?,
                    per_page: *per_page,
                    ephemeral: *ephemeral,
                }
            }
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
            Statement::While {
                condition,
                max_turns,
                body,
            } => {
                if !(1..=MAX_REPEAT_COUNT).contains(&usize::from(*max_turns)) {
                    return Err(self.fail(StepError::InvalidWhileTurns));
                }
                let condition = self.check_expr(condition)?;
                self.can_show_modal = false;
                self.loop_depth += 1;
                let compiled_body = self.sub_block(Branch::Then, body, nesting);
                self.loop_depth -= 1;
                Step::While {
                    condition,
                    max_turns: *max_turns,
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
                if !self
                    .declared
                    .custom_event_names
                    .contains(event_name.as_str())
                {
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
            Statement::RssSubscription { url, enabled } => {
                if !self.declared.feed_urls.contains(url.as_str()) {
                    return Err(self.fail(StepError::UnknownFeed));
                }
                Step::RssSubscription {
                    url: url.clone(),
                    enabled: *enabled,
                }
            }
            Statement::RssRead { url, event_name } => {
                if !self
                    .declared
                    .custom_event_names
                    .contains(event_name.as_str())
                {
                    return Err(self.fail(StepError::UnknownCustomEvent(event_name.clone())));
                }
                Step::RssRead {
                    url: self.feed_url(url)?,
                    event_name: event_name.clone(),
                }
            }
            Statement::WebsubPublish { hub, url } => Step::WebsubPublish {
                hub: self.feed_url(hub)?,
                url: self.feed_url(url)?,
            },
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
                    return Err(self.fail(StepError::InvalidHttpHeader(Bilingual::new(
                        format!("header `{name}` cannot be set on a webhook response"),
                        format!(
                            "l'en-tête `{name}` ne peut pas être défini dans une réponse au webhook"
                        ),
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
        let Some(&(sub_idx, subflow)) = self.declared.subflows.get(name) else {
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

    /// Compile the branches of a question as runs of their own, and return their key.
    fn confirmation(
        &mut self,
        then: &[Statement],
        otherwise: &[Statement],
        nesting: usize,
    ) -> Result<String, CompileFailure> {
        // The click is answered before its branch runs, outside of the loops around it.
        self.can_show_modal = false;
        let loop_depth = std::mem::take(&mut self.loop_depth);
        let branches = self
            .sub_block(Branch::Then, then, nesting)
            .and_then(|yes| Ok((yes, self.sub_block(Branch::Else, otherwise, nesting)?)));
        self.loop_depth = loop_depth;
        let (yes, no) = branches?;
        let confirmation = Confirmation {
            label: self.label.to_owned(),
            yes,
            no,
        };
        let key = hex::encode(Sha256::digest(format!("{confirmation:?}")));
        self.confirmations.insert(key.clone(), confirmation);
        Ok(key)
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
        // The failed run may come from an interaction: its answer keeps `ephemeral`.
        let may_answer_interaction =
            self.trigger.is_interaction() || matches!(self.trigger, TriggerKind::OnError);
        self.require(
            may_answer_interaction || self.trigger.has_message(),
            "reply",
        )?;
        Ok(Step::Reply {
            message: self.check_message(content, embeds, components, poll, attachments, true)?,
            ephemeral: ephemeral && may_answer_interaction,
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

    fn feed_url(&self, raw: &str) -> Result<String, CompileFailure> {
        if raw.contains("{secret:") || raw.contains('#') {
            return Err(self.fail(StepError::InvalidHttpUrl(
                "feed URLs cannot contain secrets or fragments",
            )));
        }
        validate_http_url_template(raw).map_err(|reason| self.fail(reason))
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
        for (index, case) in cases.iter().enumerate() {
            self.can_show_modal = saved_modal_gate;
            self.enter_case(Some(index));
            let case_value = self.check_expr(&case.value)?;
            let steps = self.sub_block(Branch::Then, &case.then_branch, nesting)?;
            can_show_modal &= self.can_show_modal;
            compiled_cases.push((case_value, steps));
        }
        self.enter_case(None);
        self.can_show_modal = saved_modal_gate;
        let default_steps = self.sub_block(Branch::Else, default_branch, nesting)?;
        self.can_show_modal = can_show_modal && self.can_show_modal;
        Ok(Step::Switch {
            value,
            cases: compiled_cases,
            default_steps,
        })
    }

    fn enter_case(&mut self, case: Option<usize>) {
        if self.recording_steps()
            && let Some(current) = self.step_refs.last_mut()
        {
            current.case = case;
        }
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
}

fn statement_requires_guild_context(statement: &Statement) -> bool {
    matches!(
        statement,
        Statement::CreateChannel { .. }
            | Statement::CreateTemporaryVoice { .. }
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
            | Statement::WarnMember { .. }
            | Statement::RemoveWarning { .. }
            | Statement::ClearWarnings { .. }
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
            | Statement::WarnMember { .. }
            | Statement::RemoveWarning { .. }
            | Statement::ClearWarnings { .. }
    )
}

/// What a handler that computes suggestions may do: Discord asks for them at each
/// keystroke, so it changes nothing outside of its own run.
fn is_allowed_in_suggestions(statement: &Statement) -> bool {
    match statement {
        Statement::SetVariable { scope, .. }
        | Statement::ChangeVariable { scope, .. }
        | Statement::DeleteVariable { scope, .. }
        | Statement::AppendVariableList { scope, .. }
        | Statement::RemoveVariableList { scope, .. }
        | Statement::SetVariableObjectField { scope, .. } => *scope == Scope::Local,
        Statement::If { .. }
        | Statement::Switch { .. }
        | Statement::TryCatch { .. }
        | Statement::Assert { .. }
        | Statement::Throw { .. }
        | Statement::Repeat { .. }
        | Statement::While { .. }
        | Statement::ForEach { .. }
        | Statement::ForEachValue { .. }
        | Statement::Break {}
        | Statement::Continue {}
        | Statement::CallSubflow { .. }
        | Statement::Return { .. }
        | Statement::Stop {}
        | Statement::Suggest { .. } => true,
        _ => false,
    }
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
                "MAX_LAYOUT_COMPONENTS",
                u64::try_from(MAX_LAYOUT_COMPONENTS).expect("a positive limit"),
            ),
            (
                "MAX_LAYOUT_TEXT_LEN",
                u64::try_from(MAX_LAYOUT_TEXT_LEN).expect("a positive limit"),
            ),
            (
                "MAX_GALLERY_IMAGES",
                u64::try_from(MAX_GALLERY_IMAGES).expect("a positive limit"),
            ),
            (
                "MAX_IMAGE_DESCRIPTION_LEN",
                u64::try_from(MAX_IMAGE_DESCRIPTION_LEN).expect("a positive limit"),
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
            ("MAX_VOICE_USER_LIMIT", u64::from(MAX_VOICE_USER_LIMIT)),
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
                "MAX_TEXT_REPLACEMENTS",
                u64::try_from(MAX_TEXT_REPLACEMENTS).expect("a positive limit"),
            ),
            (
                "MAX_REPEAT_COUNT",
                u64::try_from(MAX_REPEAT_COUNT).expect("a positive limit"),
            ),
            (
                "MAX_RUN_WORK",
                u64::try_from(MAX_RUN_WORK).expect("a positive limit"),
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

    #[test]
    fn web_locales_match_the_compiler() {
        let fixture: Vec<String> =
            serde_json::from_str(include_str!("../fixtures/discord_locales.json"))
                .expect("discord_locales.json is a list of locales");
        assert_eq!(fixture, DISCORD_LOCALES);
    }
}

#[cfg(test)]
mod tests;
