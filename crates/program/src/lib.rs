//! Disblock bot programs.
//!
//! A [`Program`] is the JSON document produced by the visual block editor: a
//! list of handlers, each made of one trigger and a list of statements. It is
//! untrusted input, so it is turned into a [`CompiledProgram`] by
//! [`Program::compile`], which checks every Discord limit and parses every ID.
//!
//! Running a handler is pure: [`CompiledProgram::handle`] plans it against the
//! event, the member's roles and their [`SavedVariables`], and returns the
//! [`Effect`]s to perform and the [`VariableWrite`]s and [`WarningWrite`]s to save. The runtime does
//! the I/O. [`CompiledProgram::suggest`] computes the choices of a command option the
//! same way, without effect nor write, and [`CompiledProgram::resume`] goes on with a
//! run that stopped on a question.

mod canvas;
mod capabilities;
mod compile;
pub mod feeds;
mod french;
mod media;
mod model;
mod resume;
mod run;
mod schema;
mod template;
mod value;
mod watermark;

pub use canvas::{
    Align, CANVAS_EXTENSION, Canvas, CanvasArg, CanvasArgKind, CanvasCall, CanvasElement,
    CanvasError, CanvasFont, ElementError, Formula, FormulaError, FormulaValue, ImageFit,
    ImageMask, MAX_MESSAGE_CANVASES, Measure, PATH_SCALE, Paint, Shadow, Shape, Stroke,
};
pub use capabilities::{CAPABILITY_REGISTRY_JSON, PROGRAM_VERSION};
pub use compile::{
    AtTimeSpec, Branch, CalendarSpec, CompileError, CompileFailure, CompiledProgram,
    ComponentLocation, ContextCommandKind, ContextCommandSpec, EmbedLocation, EmbedPart,
    ErrorLocation, GatewayNeeds, HandlerError, MAX_ATTACHMENTS, OptionPath, RESERVED_ID_PREFIX,
    RESERVED_WEBHOOK_RESPONSE_HEADERS, ScheduleSpec, SlashCommandSpec, SlashSubcommandGroupSpec,
    SlashSubcommandSpec, StepError, StepRef, WebhookSpec,
};
pub use french::{Bilingual, French};
pub use media::{MEDIA_SCHEME, media_id};
pub use model::{
    AttachmentSpec, ButtonSpec, ButtonStyle, CalendarRepeat, CanvasUse, ChannelFilter,
    ChannelPermissionPreset, CommandAvailability, CommandContext, CommandIntegrationType,
    CommandOption, CommandOptionChoiceSpec, CommandPermission, CompareOp, ComponentRow, DateFormat,
    DatePart, DateUnit, DiscordReadKind, EmbedAuthorSpec, EmbedFieldSpec, EmbedFooterSpec,
    EmbedSpec, EntitySelectKind, Expr, ExpressionEventKind, FeedField, GuildChannelKind, Handler,
    HashAlgorithm, HmacAlgorithm, HttpAuth, HttpMethod, HttpPagination, HttpRetryPolicy,
    Localizations, MathOp, MessageTransferKind, ModalInputSpec, NumberBinaryOp, NumberUnaryOp,
    OptionKind, PermissionTargetKind, PollAnswerSpec, PollSpec, Program, RoleChangeAction,
    ScheduleUnit, ScheduledEventKind, Scope, SelectOptionSpec, SignatureEncoding, StageEventKind,
    Statement, Subflow, TargetField, TextBase, TextInputStyle, TextReplacement, TextTransformOp,
    TimestampStyle, Transport, Trigger, UrlPart, VoiceModAction, WarningFormat,
    WebhookSignatureAlgorithm, Weekday,
};
pub use resume::PausedRun;
pub use run::{
    AttachmentContent, ChannelTarget, Effect, EmojiRef, EmojiTarget, Event, EventEmoji, EventKind,
    Execution, InviteTarget, MessagePayload, Random, RenderedAccessory, RenderedAttachment,
    RenderedButton, RenderedComponentRow, RenderedEmbed, RenderedEmbedAuthor, RenderedEmbedField,
    RenderedEmbedFooter, RenderedImage, RenderedModalInput, RenderedPoll, RenderedPollAnswer,
    RenderedSelectOption, RoleTarget, RunError, SavedVariables, ScheduledEventTarget,
    StickerTarget, Suggestion, Suggestions, TaskTarget, VariableWrite, Warning, WarningWrite,
    WebhookTarget,
};
pub use schema::json_schema;
pub use template::{Context, MAX_MESSAGE_LEN, PLACEHOLDERS};
pub use value::Value;
pub use watermark::{LAYOUT_WATERMARK, WATERMARK_TEXT, apply_layout_watermark, apply_watermark};
