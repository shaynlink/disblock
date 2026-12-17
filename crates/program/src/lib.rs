//! Disblock bot programs.
//!
//! A [`Program`] is the JSON document produced by the visual block editor: a
//! list of handlers, each made of one trigger and a list of statements. It is
//! untrusted input, so it is turned into a [`CompiledProgram`] by
//! [`Program::compile`], which checks every Discord limit and parses every ID.
//!
//! Running a handler is pure: [`CompiledProgram::handle`] plans it against the
//! event, the member's roles and their [`SavedVariables`], and returns the
//! [`Effect`]s to perform and the [`VariableWrite`]s to save. The runtime does
//! the I/O.

mod canvas;
mod capabilities;
mod compile;
mod media;
mod model;
mod run;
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
    AtTimeSpec, Branch, CompileError, CompileFailure, CompiledProgram, ComponentLocation,
    ContextCommandKind, ContextCommandSpec, EmbedLocation, EmbedPart, ErrorLocation, GatewayNeeds,
    HandlerError, RESERVED_WEBHOOK_RESPONSE_HEADERS, ScheduleSpec, SlashCommandSpec,
    SlashSubcommandGroupSpec, SlashSubcommandSpec, StepError, StepRef, WebhookSpec,
};
pub use media::{MEDIA_SCHEME, media_id};
pub use model::{
    AttachmentSpec, ButtonSpec, ButtonStyle, CanvasUse, ChannelFilter, ChannelPermissionPreset,
    CommandAvailability, CommandContext, CommandIntegrationType, CommandOption,
    CommandOptionChoiceSpec, CommandPermission, CompareOp, ComponentRow, DateFormat, DatePart,
    DateUnit, DiscordReadKind, EmbedAuthorSpec, EmbedFieldSpec, EmbedFooterSpec, EmbedSpec,
    EntitySelectKind, Expr, ExpressionEventKind, GuildChannelKind, Handler, HttpAuth, HttpMethod,
    HttpPagination, HttpRetryPolicy, Localizations, MathOp, MessageTransferKind, ModalInputSpec,
    NumberBinaryOp, NumberUnaryOp, OptionKind, PermissionTargetKind, PollAnswerSpec, PollSpec,
    Program, RoleChangeAction, ScheduleUnit, ScheduledEventKind, Scope, SelectOptionSpec,
    StageEventKind, Statement, Subflow, TargetField, TextInputStyle, TextTransformOp,
    TimestampStyle, Transport, Trigger, VoiceModAction, WebhookSignatureAlgorithm,
};
pub use run::{
    AttachmentContent, ChannelTarget, Effect, EmojiRef, EmojiTarget, Event, EventEmoji, EventKind,
    Execution, InviteTarget, MessagePayload, Random, RenderedAttachment, RenderedButton,
    RenderedComponentRow, RenderedEmbed, RenderedEmbedAuthor, RenderedEmbedField,
    RenderedEmbedFooter, RenderedModalInput, RenderedPoll, RenderedPollAnswer,
    RenderedSelectOption, RoleTarget, RunError, SavedVariables, ScheduledEventTarget,
    StickerTarget, TaskTarget, VariableWrite, WebhookTarget,
};
pub use template::{Context, MAX_MESSAGE_LEN};
pub use value::Value;
pub use watermark::{WATERMARK_TEXT, apply_watermark};
