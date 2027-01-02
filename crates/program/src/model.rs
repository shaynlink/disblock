use std::collections::BTreeMap;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::canvas::Canvas;

/// A Discord interaction surface on which a global application command may run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum CommandContext {
    Guild,
    BotDm,
    PrivateChannel,
}

/// An installation context supported by a global application command.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum CommandIntegrationType {
    GuildInstall,
    UserInstall,
}

const fn default_while_turns() -> u8 {
    25
}

fn default_command_contexts() -> Vec<CommandContext> {
    vec![CommandContext::Guild]
}

fn default_command_integration_types() -> Vec<CommandIntegrationType> {
    vec![CommandIntegrationType::GuildInstall]
}

/// A text's translations: Discord locale to translated text.
pub type Localizations = BTreeMap<String, String>;

/// Discord-owned registration metadata, persisted with a command version.
/// Defaults preserve every existing program's guild-only, guild-install behavior.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CommandAvailability {
    #[serde(default = "default_command_contexts")]
    pub contexts: Vec<CommandContext>,
    #[serde(default = "default_command_integration_types")]
    pub integration_types: Vec<CommandIntegrationType>,
    #[serde(default)]
    pub nsfw: bool,
    #[serde(default)]
    pub name_localizations: Localizations,
    #[serde(default)]
    pub description_localizations: Localizations,
}

impl Default for CommandAvailability {
    fn default() -> Self {
        Self {
            contexts: default_command_contexts(),
            integration_types: default_command_integration_types(),
            nsfw: false,
            name_localizations: BTreeMap::new(),
            description_localizations: BTreeMap::new(),
        }
    }
}

/// A bot program as sent by the block editor.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Program {
    pub handlers: Vec<Handler>,
    #[serde(default)]
    pub subflows: Vec<Subflow>,
    /// The images drawn in the editor, sent by the messages that name them.
    #[serde(default)]
    pub canvases: Vec<Canvas>,
}

/// A named sequence of actions that handlers (or other subflows) can call.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Subflow {
    pub name: String,
    /// Local parameter names, bound from the caller for the duration of this helper.
    #[serde(default)]
    pub parameters: Vec<String>,
    pub actions: Vec<Statement>,
}

/// One trigger and the statements it runs, in order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Handler {
    pub trigger: Trigger,
    pub actions: Vec<Statement>,
}

/// What starts a handler.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum Trigger {
    /// A slash command, registered globally on the bot's application.
    SlashCommand {
        name: String,
        description: String,
        #[serde(default)]
        options: Vec<CommandOption>,
        #[serde(default, skip_serializing_if = "CommandPermission::is_everyone")]
        default_permission: CommandPermission,
        #[serde(flatten, default)]
        availability: CommandAvailability,
    },
    /// A slash subcommand (optionally inside a group), merged into its parent command.
    SlashSubcommand {
        command: String,
        #[serde(default)]
        group: Option<String>,
        subcommand: String,
        description: String,
        #[serde(default)]
        options: Vec<CommandOption>,
        /// Translations of `command`. Subcommands of one command may each
        /// carry them, as long as they agree.
        #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
        command_localizations: Localizations,
        /// Translations of `group`, shared the same way.
        #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
        group_localizations: Localizations,
        /// Where the parent command is available, the same for every
        /// subcommand of a command, with this subcommand's own translations.
        #[serde(flatten, default)]
        availability: CommandAvailability,
    },
    /// A member types in an option of a slash command: its handler suggests choices with
    /// `suggest`. It only reads, as Discord asks again at each keystroke.
    Autocomplete {
        command: String,
        #[serde(default)]
        group: Option<String>,
        #[serde(default)]
        subcommand: Option<String>,
        option: String,
    },
    /// Right-click context menu command on a Discord user.
    UserCommand {
        name: String,
        #[serde(default, skip_serializing_if = "CommandPermission::is_everyone")]
        default_permission: CommandPermission,
        #[serde(flatten, default)]
        availability: CommandAvailability,
    },
    /// Right-click context menu command on a Discord message.
    MessageCommand {
        name: String,
        #[serde(default, skip_serializing_if = "CommandPermission::is_everyone")]
        default_permission: CommandPermission,
        #[serde(flatten, default)]
        availability: CommandAvailability,
    },
    /// A modal dialog submitted by a user.
    ModalSubmit { id: String },
    /// A member joins a server the bot is in.
    MemberJoin {},
    /// A member leaves a server the bot is in.
    MemberLeave {},
    /// A member's roles or profile in a server is updated.
    MemberUpdate {},
    /// A member is banned from a server.
    MemberBan {},
    /// A user is unbanned from a server.
    MemberUnban {},
    /// A message containing `pattern` is posted in a channel the bot can read.
    MessageContains {
        pattern: String,
        #[serde(default)]
        case_sensitive: bool,
    },
    /// Any non-bot message is posted in a channel the bot can read.
    MessageCreate {},
    /// A message is edited in a channel the bot can see.
    MessageEdit {},
    /// A message is deleted in a channel the bot can see.
    MessageDelete {},
    /// A reaction is added to a message in a server.
    ReactionAdd {
        #[serde(default)]
        emoji: Option<String>,
        #[serde(default)]
        message_id: Option<String>,
    },
    /// A reaction is removed from a message in a server.
    ReactionRemove {
        #[serde(default)]
        emoji: Option<String>,
        #[serde(default)]
        message_id: Option<String>,
    },
    /// A thread is created in a server.
    ThreadCreate {},
    /// A channel is created in a server.
    ChannelCreate {},
    /// A server channel's metadata or permissions change.
    ChannelUpdate {},
    /// A channel is deleted in a server.
    ChannelDelete {},
    /// A role is created in a server.
    RoleCreate {},
    /// A server role's metadata or permissions change.
    RoleUpdate {},
    /// A role is deleted in a server.
    RoleDelete {},
    /// An invite is created in a server.
    InviteCreate {},
    /// An invite is deleted or revoked in a server.
    InviteDelete {},
    /// A server scheduled event is created, updated, deleted, or gains/loses a subscriber.
    GuildScheduledEvent { kind: ScheduledEventKind },
    /// A moderation audit log entry is created in a server.
    AuditLogEntryCreate {},
    /// A Stage instance is started, updated, or ended in a server.
    StageInstanceEvent { kind: StageEventKind },
    /// Webhooks in a channel are created, updated, or deleted.
    WebhooksUpdate {},
    /// Custom emojis or stickers in a server are updated.
    GuildExpressionsUpdate { kind: ExpressionEventKind },
    /// An AutoMod rule executes on a message or member.
    #[serde(rename = "automod_execution")]
    AutoModExecution {
        #[serde(default)]
        rule_id: Option<String>,
    },
    /// A vote is added to a poll.
    PollVoteAdd {},
    /// A vote is removed from a poll.
    PollVoteRemove {},
    /// A member joins, leaves, or moves in a voice channel, mutes or deafens themself, or
    /// starts a video.
    VoiceStateUpdate {},
    /// A member connects to voice. With a channel, a member enters it, also from another one.
    VoiceJoin {
        #[serde(default)]
        channel_id: Option<String>,
    },
    /// A member disconnects from voice. With a channel, a member leaves it, also for
    /// another one.
    VoiceLeave {
        #[serde(default)]
        channel_id: Option<String>,
    },
    /// A member goes from a voice channel to another one: the given one, or any.
    VoiceMove {
        #[serde(default)]
        channel_id: Option<String>,
    },
    /// A button on a message is clicked.
    ButtonClick { id: String },
    /// An option is chosen from a select menu on a message.
    SelectMenu { id: String },
    /// Runs repeatedly on a fixed interval while the bot is online.
    Schedule { interval: u32, unit: ScheduleUnit },
    /// Runs once when this Unix timestamp is reached while the bot runtime is online.
    AtTime { timestamp: i64 },
    /// Runs at this local time on the days of `repeat`, in an IANA time zone such as
    /// `Europe/Paris`. A time skipped when clocks go forward runs at the first one that
    /// exists; a time that happens twice when they go back runs the first time only.
    Calendar {
        hour: u8,
        minute: u8,
        timezone: String,
        repeat: CalendarRepeat,
    },
    /// Subscribe to a public RSS or Atom feed and run once for each new entry.
    RssItem { url: String, websub: bool },
    /// Runs synchronously when another handler emits this named in-process event.
    CustomEvent { name: String },
    /// Runs after a run of another handler failed, with what that run knew about its event.
    /// A failure of this handler does not run it again. A program has at most one.
    OnError {},
    /// Runs when an external HTTP webhook request arrives at `{WEBHOOK_URL}/webhooks/{bot_id}/{name}`.
    WebhookReceived {
        name: String,
        #[serde(default)]
        signature_algorithm: WebhookSignatureAlgorithm,
        #[serde(default)]
        signature_header: String,
        #[serde(default)]
        timestamp_header: String,
    },
}

/// Signature verification algorithm checked on incoming HTTP webhook requests.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum WebhookSignatureAlgorithm {
    #[default]
    None,
    /// Hex-encoded HMAC-SHA256 over the raw request body (accepts optional `sha256=` prefix).
    HmacSha256Hex,
    /// Base64-encoded HMAC-SHA256 over the raw request body (accepts optional `sha256=` prefix).
    HmacSha256Base64,
    /// Timestamped HMAC-SHA256 over `{timestamp}.{body}` (`t=...,v1=...` or separate timestamp header).
    HmacSha256Timestamp,
}

/// How a trigger reaches the bot. Interactions arrive through Discord's
/// outgoing-interaction webhook; gateway events and schedules need a
/// connection held open by the runtime.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Transport {
    Interaction,
    Gateway,
    Schedule,
}

impl Trigger {
    #[must_use]
    pub const fn transport(&self) -> Transport {
        match self {
            Self::SlashCommand { .. }
            | Self::SlashSubcommand { .. }
            | Self::Autocomplete { .. }
            | Self::UserCommand { .. }
            | Self::MessageCommand { .. }
            | Self::ModalSubmit { .. }
            | Self::ButtonClick { .. }
            | Self::SelectMenu { .. }
            | Self::CustomEvent { .. }
            | Self::OnError {}
            | Self::WebhookReceived { .. } => Transport::Interaction,
            Self::MemberJoin {}
            | Self::MemberLeave {}
            | Self::MemberUpdate {}
            | Self::MemberBan {}
            | Self::MemberUnban {}
            | Self::MessageContains { .. }
            | Self::MessageCreate {}
            | Self::MessageEdit {}
            | Self::MessageDelete {}
            | Self::ReactionAdd { .. }
            | Self::ReactionRemove { .. }
            | Self::ThreadCreate {}
            | Self::ChannelCreate {}
            | Self::ChannelUpdate {}
            | Self::ChannelDelete {}
            | Self::RoleCreate {}
            | Self::RoleUpdate {}
            | Self::RoleDelete {}
            | Self::InviteCreate {}
            | Self::InviteDelete {}
            | Self::GuildScheduledEvent { .. }
            | Self::AuditLogEntryCreate {}
            | Self::StageInstanceEvent { .. }
            | Self::WebhooksUpdate {}
            | Self::GuildExpressionsUpdate { .. }
            | Self::AutoModExecution { .. }
            | Self::PollVoteAdd {}
            | Self::PollVoteRemove {}
            | Self::VoiceStateUpdate {}
            | Self::VoiceJoin { .. }
            | Self::VoiceLeave { .. }
            | Self::VoiceMove { .. } => Transport::Gateway,
            Self::RssItem { .. }
            | Self::Schedule { .. }
            | Self::AtTime { .. }
            | Self::Calendar { .. } => Transport::Schedule,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ScheduleUnit {
    Minutes,
    Hours,
    Days,
}

/// What each item of a list of warnings is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum WarningFormat {
    /// A line of text ready to show: number, date, moderator and reason.
    Lines,
    /// `{ number, reason, moderator_id, timestamp }`, to read or filter.
    Details,
}

/// The days a calendar trigger runs on.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum CalendarRepeat {
    /// Every day.
    Daily {},
    /// Some days of the week.
    Weekly { days: Vec<Weekday> },
    /// One day of the month, from 1 to 31: the last day of the months that are shorter.
    Monthly { day: u8 },
}

#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, JsonSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum Weekday {
    Monday,
    Tuesday,
    Wednesday,
    Thursday,
    Friday,
    Saturday,
    Sunday,
}

/// The Discord server scheduled-event lifecycle event a handler reacts to.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ScheduledEventKind {
    Create,
    Update,
    Delete,
    UserAdd,
    UserRemove,
}

/// The Discord stage instance lifecycle event a handler reacts to.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum StageEventKind {
    Create,
    Update,
    Delete,
}

/// The Discord server expressions event a handler reacts to.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ExpressionEventKind {
    Emojis,
    Stickers,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CommandOption {
    pub name: String,
    pub description: String,
    pub kind: OptionKind,
    #[serde(default)]
    pub required: bool,
    #[serde(default)]
    pub choices: Vec<CommandOptionChoiceSpec>,
    #[serde(default)]
    pub autocomplete: Vec<String>,
    /// Inclusive minimum accepted value for an integer or decimal option.
    #[serde(default)]
    pub min_value: Option<String>,
    /// Inclusive maximum accepted value for an integer or decimal option.
    #[serde(default)]
    pub max_value: Option<String>,
    /// Minimum number of characters accepted for a text option.
    #[serde(default)]
    pub min_length: Option<String>,
    /// Maximum number of characters accepted for a text option.
    #[serde(default)]
    pub max_length: Option<String>,
    /// Channel kinds presented for a channel option. An empty list permits all kinds.
    #[serde(default)]
    pub channel_types: Vec<ChannelFilter>,
    /// Attachment categories or dot-prefixed file extensions accepted by Discord.
    #[serde(default)]
    pub file_types: Vec<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub name_localizations: Localizations,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub description_localizations: Localizations,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CommandOptionChoiceSpec {
    pub name: String,
    pub value: String,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub name_localizations: Localizations,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum OptionKind {
    String,
    Integer,
    Number,
    Boolean,
    User,
    Channel,
    Role,
    Mentionable,
    Attachment,
}

/// One step of a handler. Message contents are templates: `{user}`,
/// `{option.NAME}`, `{selected}`, `{modal.ID}`, `{target}`, `{var:NAME}`,
/// `{member:NAME}` and `{server:NAME}` are replaced when the step runs.
/// Snowflake IDs are strings because JavaScript numbers cannot hold them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum Statement {
    /// Answer the command, message, or component interaction.
    Reply {
        #[serde(default)]
        content: String,
        #[serde(default)]
        ephemeral: bool,
        #[serde(default)]
        embeds: Vec<EmbedSpec>,
        #[serde(default)]
        components: Vec<ComponentRow>,
        #[serde(default)]
        poll: Option<PollSpec>,
        #[serde(default)]
        attachments: Vec<AttachmentSpec>,
    },
    /// Explicitly acknowledge an interaction before long-running work.
    DeferInteraction {
        #[serde(default)]
        ephemeral: bool,
    },
    /// Send an additional message through the current interaction webhook.
    FollowupInteraction {
        #[serde(default)]
        content: String,
        #[serde(default)]
        ephemeral: bool,
        #[serde(default)]
        embeds: Vec<EmbedSpec>,
        #[serde(default)]
        components: Vec<ComponentRow>,
        #[serde(default)]
        poll: Option<PollSpec>,
        #[serde(default)]
        attachments: Vec<AttachmentSpec>,
    },
    /// Send a message to a channel.
    SendMessage {
        channel_id: String,
        #[serde(default)]
        content: String,
        #[serde(default)]
        embeds: Vec<EmbedSpec>,
        #[serde(default)]
        components: Vec<ComponentRow>,
        #[serde(default)]
        poll: Option<PollSpec>,
        #[serde(default)]
        attachments: Vec<AttachmentSpec>,
        #[serde(default)]
        reply_to_message_id: Option<String>,
    },
    /// Send a plain message then delete it after the requested delay.
    SendTemporaryMessage {
        channel_id: String,
        content: String,
        delete_after_seconds: u32,
    },
    /// Fetch a source message then quote, copy, or forward it into a channel.
    TransferMessage {
        kind: MessageTransferKind,
        source_channel_id: String,
        message_id: String,
        destination_channel_id: String,
    },
    /// Edit the message whose button or select menu was clicked.
    UpdateMessage {
        #[serde(default)]
        content: String,
        #[serde(default)]
        embeds: Vec<EmbedSpec>,
        #[serde(default)]
        components: Vec<ComponentRow>,
    },
    /// Replace the original response created for the current interaction.
    EditOriginalInteractionResponse {
        #[serde(default)]
        content: String,
        #[serde(default)]
        embeds: Vec<EmbedSpec>,
        #[serde(default)]
        components: Vec<ComponentRow>,
    },
    /// Delete the original response created for the current interaction.
    DeleteOriginalInteractionResponse,
    /// Open a modal form as the initial response to an interaction.
    ShowModal {
        id: String,
        title: String,
        inputs: Vec<ModalInputSpec>,
    },
    /// Start a public thread attached to the triggering message.
    CreateThreadFromMessage {
        name: String,
        #[serde(default)]
        auto_archive_minutes: Option<u16>,
    },
    /// Create a standalone thread in a text or announcement channel.
    CreateThread {
        channel_id: String,
        name: String,
        #[serde(default)]
        private: bool,
        #[serde(default)]
        auto_archive_minutes: Option<u16>,
    },
    /// Create a post (thread with starter message) in a forum or media channel.
    CreateForumPost {
        channel_id: String,
        title: String,
        #[serde(default)]
        content: String,
        #[serde(default)]
        embeds: Vec<EmbedSpec>,
    },
    /// Create a new channel or category in the server.
    CreateChannel {
        name: String,
        kind: GuildChannelKind,
        #[serde(default)]
        category_id: Option<String>,
        #[serde(default)]
        topic: Option<String>,
        #[serde(default)]
        slowmode_seconds: Option<u16>,
    },
    /// Create a voice channel for the member who joined one, move them in it, and delete it
    /// once it is empty.
    CreateTemporaryVoice {
        name: String,
        #[serde(default)]
        category_id: Option<String>,
        /// How many members fit in it; absent for no limit.
        #[serde(default)]
        user_limit: Option<u16>,
    },
    /// Delete a channel or thread by ID.
    DeleteChannel {
        channel_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Update a role or member permission overwrite on a channel.
    SetChannelPermission {
        channel_id: String,
        target_kind: PermissionTargetKind,
        target_id: String,
        preset: ChannelPermissionPreset,
    },
    /// Rename, archive/unarchive, or lock/unlock a thread or forum post.
    UpdateThread {
        thread_id: String,
        #[serde(default)]
        name: Option<String>,
        #[serde(default)]
        archived: Option<bool>,
        #[serde(default)]
        locked: Option<bool>,
    },
    /// Make the bot join a thread.
    JoinThread { thread_id: String },
    /// Add a member to a thread.
    AddThreadMember {
        thread_id: String,
        member_id: String,
    },
    /// Remove a member from a thread.
    RemoveThreadMember {
        thread_id: String,
        member_id: String,
    },
    /// Pin a message in a channel.
    PinMessage {
        channel_id: String,
        message_id: String,
    },
    /// Unpin a message in a channel.
    UnpinMessage {
        channel_id: String,
        message_id: String,
    },
    /// Crosspost (publish) an announcement channel message.
    PublishMessage {
        channel_id: String,
        message_id: String,
    },
    /// Delete the most recent `count` messages in a channel (2 to 100).
    BulkDeleteMessages { channel_id: String, count: u8 },
    /// Give a role to the member who triggered the handler.
    AddRole { role_id: String },
    /// Take a role from the member who triggered the handler.
    RemoveRole { role_id: String },
    /// Prevent a member from communicating for the requested number of seconds.
    Timeout {
        /// A Discord member ID, or a template such as `{user.id}` or
        /// `{option.member}` for a user slash-command option.
        member_id: String,
        seconds: u32,
        #[serde(default)]
        reason: String,
    },
    /// Remove a member from the server.
    Kick {
        /// A Discord member ID, or a template such as `{user.id}` or
        /// `{option.member}` for a user slash-command option.
        member_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Ban a member from the server.
    Ban {
        /// A Discord member ID, or a template such as `{user.id}` or
        /// `{option.member}` for a user slash-command option.
        member_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Remove a ban for a user ID on the server.
    Unban {
        user_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Clear an active communication timeout from a member.
    RemoveTimeout {
        member_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Record a warning against a member of the server, by the member who triggered the run.
    /// The member must be one the event names: its author, its target, or an ID in what
    /// was typed or chosen.
    WarnMember {
        member_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Erase one warning of a member, from its number.
    RemoveWarning { member_id: String, number: Expr },
    /// Erase every warning of a member.
    ClearWarnings { member_id: String },
    /// Change or reset a member's server nickname.
    SetNickname {
        member_id: String,
        #[serde(default)]
        nickname: String,
        #[serde(default)]
        reason: String,
    },
    /// Mute, deafen, disconnect, or move a member in voice channels.
    ModerateVoice {
        member_id: String,
        action: VoiceModAction,
        #[serde(default)]
        channel_id: Option<String>,
        #[serde(default)]
        reason: String,
    },
    /// Add or remove a role on any specified member ID.
    SetMemberRole {
        action: RoleChangeAction,
        member_id: String,
        role_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Create a role in the server.
    CreateRole {
        name: String,
        #[serde(default)]
        color: Option<String>,
        #[serde(default)]
        hoist: bool,
        #[serde(default)]
        mentionable: bool,
        #[serde(default)]
        reason: String,
    },
    /// Update a role's display settings in the server.
    UpdateRole {
        role_id: String,
        name: String,
        #[serde(default)]
        color: Option<String>,
        #[serde(default)]
        hoist: bool,
        #[serde(default)]
        mentionable: bool,
        #[serde(default)]
        reason: String,
    },
    /// Move a role to a position in the server role list.
    SetRolePosition {
        role_id: String,
        position: u64,
        #[serde(default)]
        reason: String,
    },
    /// Update the current server's name and icon.
    UpdateGuild {
        #[serde(default)]
        name: String,
        /// A `data:image/...;base64,...` icon. Leave empty to keep the current icon.
        #[serde(default)]
        icon: String,
        #[serde(default)]
        reason: String,
    },
    /// Enable or configure the current server's public widget.
    UpdateGuildWidget {
        enabled: bool,
        #[serde(default)]
        channel_id: Option<String>,
        #[serde(default)]
        clear_channel: bool,
        #[serde(default)]
        reason: String,
    },
    /// Set or clear the current server's rules channel.
    UpdateGuildRulesChannel {
        #[serde(default)]
        channel_id: Option<String>,
        #[serde(default)]
        clear_channel: bool,
        #[serde(default)]
        reason: String,
    },
    /// Set or clear the current server's public updates channel.
    UpdateGuildPublicUpdatesChannel {
        #[serde(default)]
        channel_id: Option<String>,
        #[serde(default)]
        clear_channel: bool,
        #[serde(default)]
        reason: String,
    },
    /// Set or clear the current server's system channel.
    UpdateGuildSystemChannel {
        #[serde(default)]
        channel_id: Option<String>,
        #[serde(default)]
        clear_channel: bool,
        #[serde(default)]
        reason: String,
    },
    /// Delete a role from the server.
    DeleteRole {
        role_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Create a server sticker from a Base64-encoded file.
    CreateGuildSticker {
        name: String,
        description: String,
        tags: String,
        file_base64: String,
        #[serde(default)]
        reason: String,
    },
    /// Update a server sticker's metadata.
    UpdateGuildSticker {
        sticker_id: String,
        name: String,
        description: String,
        tags: String,
        #[serde(default)]
        reason: String,
    },
    /// Create a custom emoji in the server from an image data URI.
    CreateGuildEmoji {
        name: String,
        image: String,
        #[serde(default)]
        reason: String,
    },
    /// Delete a custom emoji from the server.
    DeleteGuildEmoji {
        emoji_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Rename a custom emoji in the server.
    UpdateGuildEmoji {
        emoji_id: String,
        name: String,
        #[serde(default)]
        reason: String,
    },
    /// Delete a sticker from the server.
    DeleteGuildSticker {
        sticker_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Create an AutoMod keyword blocking rule in the server.
    #[serde(rename = "create_automod_rule")]
    CreateAutoModRule {
        name: String,
        keywords: String,
        #[serde(default)]
        custom_message: String,
        #[serde(default)]
        alert_channel_id: Option<String>,
        #[serde(default)]
        reason: String,
    },
    /// Update an AutoMod rule's name and enabled state.
    #[serde(rename = "update_automod_rule")]
    UpdateAutoModRule {
        rule_id: String,
        name: String,
        enabled: bool,
        #[serde(default)]
        reason: String,
    },
    /// Delete an AutoMod rule from the server.
    #[serde(rename = "delete_automod_rule")]
    DeleteAutoModRule {
        rule_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Delete the message that triggered a message-contains handler.
    DeleteMessage {},
    /// Delete any message by channel ID and message ID.
    DeleteMessageById {
        channel_id: String,
        message_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Edit an existing bot message by channel ID and message ID.
    EditMessage {
        channel_id: String,
        message_id: String,
        #[serde(default)]
        content: String,
        #[serde(default)]
        embeds: Vec<EmbedSpec>,
        #[serde(default)]
        components: Vec<ComponentRow>,
    },
    /// Clear all reactions (or reactions for one emoji) from a message.
    ClearReactions {
        channel_id: String,
        message_id: String,
        #[serde(default)]
        emoji: Option<String>,
    },
    /// Remove one user's reaction for an emoji from a message.
    RemoveUserReaction {
        channel_id: String,
        message_id: String,
        user_id: String,
        emoji: String,
    },
    /// Immediately end an active poll on a message.
    EndPoll {
        channel_id: String,
        message_id: String,
    },
    /// Create an invite link for a channel.
    CreateInvite {
        channel_id: String,
        #[serde(default)]
        max_age_seconds: u32,
        #[serde(default)]
        max_uses: u16,
        #[serde(default)]
        temporary: bool,
        #[serde(default)]
        reason: String,
    },
    /// Delete or revoke an invite by its invite code.
    DeleteInvite {
        code: String,
        #[serde(default)]
        reason: String,
    },
    /// Create an external scheduled event on the server.
    CreateScheduledEvent {
        name: String,
        #[serde(default)]
        description: String,
        starts_in_minutes: u32,
        /// Optional Unix timestamp for an exact event start. When absent, the relative offset is used.
        #[serde(default)]
        starts_at: String,
        duration_minutes: u32,
        location: String,
        #[serde(default)]
        reason: String,
    },
    /// Update a scheduled event's name and optional description.
    UpdateScheduledEvent {
        event_id: String,
        name: String,
        #[serde(default)]
        description: String,
        #[serde(default)]
        reason: String,
    },
    /// Delete a scheduled event on the server.
    DeleteScheduledEvent {
        event_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Create a webhook in a channel; its ID is exposed as `{created.webhook.id}`.
    CreateWebhook {
        channel_id: String,
        name: String,
        #[serde(default)]
        reason: String,
    },
    /// Update a webhook's name and, optionally, move it to another channel.
    UpdateWebhook {
        webhook_id: String,
        name: String,
        #[serde(default)]
        channel_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Post a message through a webhook using an optional custom username, avatar URL, or thread ID.
    ExecuteWebhook {
        webhook_id: String,
        #[serde(default)]
        thread_id: String,
        #[serde(default)]
        username: String,
        #[serde(default)]
        avatar_url: String,
        #[serde(default)]
        content: String,
        #[serde(default)]
        embeds: Vec<EmbedSpec>,
    },
    /// Delete a webhook on the server.
    DeleteWebhook {
        webhook_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Start a live Stage instance in a Stage channel.
    CreateStageInstance {
        channel_id: String,
        topic: String,
        #[serde(default)]
        reason: String,
    },
    /// Update the topic of an active Stage instance.
    UpdateStageInstance {
        channel_id: String,
        topic: String,
        #[serde(default)]
        reason: String,
    },
    /// End an active Stage instance.
    DeleteStageInstance {
        channel_id: String,
        #[serde(default)]
        reason: String,
    },
    /// Update a channel's name, topic, or slowmode delay.
    UpdateChannel {
        channel_id: String,
        #[serde(default)]
        name: Option<String>,
        #[serde(default)]
        topic: Option<String>,
        #[serde(default)]
        slowmode_seconds: Option<u16>,
        #[serde(default)]
        reason: String,
    },
    /// Trigger the bot typing indicator in a channel.
    TriggerTyping { channel_id: String },
    /// Send a direct message to a member.
    DirectMessage {
        /// A Discord member ID, or a template such as `{user.id}` or
        /// `{option.member}` for a user slash-command option.
        member_id: String,
        content: String,
    },
    /// React to the triggering message with a unicode emoji or `name:id`.
    React { emoji: String },
    /// Write a diagnostic message to the bot runtime log without sending anything to Discord.
    DebugLog { message: String },
    /// Mark a path through a flow in the low-volume trace log.
    TraceBranch { label: String },
    /// Run actions and record how long their external effects take.
    MeasureDuration {
        label: String,
        actions: Vec<Statement>,
    },
    /// Increment a bot-local, persistent observability counter.
    IncrementMetric { name: String, by: Expr },
    /// Execute nested actions only for a percentage of matching runs.
    Sample {
        rate_percent: u8,
        actions: Vec<Statement>,
    },
    /// Send an operational alert to the bot owner. Usually placed in a catch branch.
    NotifyOwner { message: String },
    /// Run `then` when the condition holds, else `else`.
    If {
        condition: Expr,
        #[serde(rename = "then")]
        then_branch: Vec<Statement>,
        #[serde(default, rename = "else")]
        else_branch: Vec<Statement>,
    },
    /// Stop the current run with a descriptive error when `condition` is false.
    Assert { condition: Expr, message: Expr },
    /// Stop the current run with a caller-provided error message.
    Throw { message: Expr },
    /// Run a recovery branch when the protected actions fail at runtime.
    TryCatch {
        #[serde(rename = "try")]
        try_branch: Vec<Statement>,
        #[serde(rename = "catch")]
        catch_branch: Vec<Statement>,
        error_var: String,
    },
    /// Compare one value against ordered cases, with an optional default branch.
    Switch {
        value: Expr,
        cases: Vec<SwitchCase>,
        #[serde(default, rename = "default")]
        default_branch: Vec<Statement>,
    },
    /// Save a value under a fixed name.
    SetVariable {
        scope: Scope,
        name: String,
        value: Expr,
    },
    /// Store a persistent value under a name computed when the handler runs.
    SetStoredVariable {
        scope: Scope,
        name: Expr,
        value: Expr,
    },
    /// Store a persistent value that becomes unavailable after the given duration.
    SetVariableTtl {
        scope: Scope,
        name: String,
        value: Expr,
        ttl_seconds: Expr,
    },
    /// Add a number to a variable, which counts as 0 when it is not set.
    ChangeVariable {
        scope: Scope,
        name: String,
        by: Expr,
    },
    /// Atomically replace a stored value only when it exactly equals `expected`.
    /// `result_var` receives whether the write happened during this run.
    CompareAndSetVariable {
        scope: Scope,
        name: String,
        expected: Expr,
        value: Expr,
        result_var: String,
    },
    /// Remove a variable. A later read behaves as if it had never been set.
    DeleteVariable { scope: Scope, name: String },
    /// Add an item to a native list stored in a variable.
    AppendVariableList {
        scope: Scope,
        name: String,
        item: Expr,
        #[serde(default)]
        unique: bool,
    },
    /// Remove exactly matching items from a native list stored in a variable.
    RemoveVariableList {
        scope: Scope,
        name: String,
        item: Expr,
    },
    /// Set a field on an object stored in a variable, creating the object when absent.
    SetVariableObjectField {
        scope: Scope,
        name: String,
        key: Expr,
        value: Expr,
    },
    /// Run storage-only mutations as one atomic unit. If a mutation fails, every
    /// write made by this transaction is discarded.
    Transaction { actions: Vec<Statement> },
    /// Try to acquire a persistent mutex lease. `result_var` receives a unique
    /// release token, or `null` when the mutex is already held.
    AcquireMutex {
        scope: Scope,
        name: String,
        ttl_seconds: Expr,
        result_var: String,
    },
    /// Release a mutex only when `token` matches the lease acquired by this run.
    ReleaseMutex {
        scope: Scope,
        name: String,
        token: Expr,
    },
    /// Set one participant's score in a persistent, sorted-score collection.
    SetScore {
        scope: Scope,
        name: String,
        participant: Expr,
        score: Expr,
    },
    /// Add to one participant's score, which starts at zero.
    ChangeScore {
        scope: Scope,
        name: String,
        participant: Expr,
        by: Expr,
    },
    /// Enable or pause the feed declared by a new-item trigger.
    RssSubscription { url: String, enabled: bool },
    /// Read RSS or Atom and deliver the normalized feed to a named custom event.
    RssRead { url: String, event_name: String },
    /// Tell a WebSub hub to fetch a published topic.
    WebsubPublish { hub: String, url: String },
    /// Queue a durable custom event for an exact Unix timestamp.
    /// The created task ID is available as the `created_task_id` expression.
    ScheduleTask {
        timestamp: Expr,
        event_name: String,
        payload: Expr,
        result_scope: Scope,
        result_name: String,
    },
    /// Cancel a queued dynamic task by its ID.
    CancelTask { task_id: Expr },
    /// Pause this run.
    Wait { seconds: u32 },
    /// Wait in this execution until an exact Unix timestamp. Long-lived work
    /// should use `ScheduleTask` so it survives a runtime restart.
    WaitUntil { timestamp: Expr },
    /// Run a reusable subflow defined in `Program::subflows`.
    CallSubflow {
        name: String,
        #[serde(default)]
        arguments: Vec<Expr>,
    },
    /// Run every handler subscribed to a named in-process event with a native payload.
    EmitCustomEvent { name: String, payload: Expr },
    /// Exit the current reusable subflow and optionally expose a value to its caller.
    Return {
        #[serde(default)]
        value: Option<Expr>,
    },
    /// End the handler here.
    Stop {},
    /// Suggest choices for the option of an `autocomplete` trigger, at most 25 in all.
    /// `list` is a native list or a comma-separated text. An item that is an object is
    /// shown by its `name` and sends its `value`, or its name when it has none.
    Suggest {
        list: Expr,
        /// Keep only the choices whose name contains the typed text.
        #[serde(default = "default_true")]
        only_matching: bool,
    },
    /// Ask the person who started the run a question with two buttons, and end the run
    /// there: `then` or `else` runs after their click, within 15 minutes, with the
    /// options, target and local variables of this run. It is the last statement of
    /// its block.
    Confirm {
        content: String,
        #[serde(default)]
        ephemeral: bool,
        yes_label: String,
        no_label: String,
        /// Style of the "yes" button; the other one is grey.
        style: ButtonStyle,
        #[serde(default)]
        then: Vec<Statement>,
        #[serde(default, rename = "else")]
        otherwise: Vec<Statement>,
    },
    /// Reply with a list cut into pages. The person who started the run turns them with
    /// buttons for 15 minutes, without another run.
    Paginate {
        title: String,
        list: Expr,
        /// Items on each page, 1 to 25.
        per_page: u8,
        #[serde(default)]
        ephemeral: bool,
    },
    /// Repeat a block of statements up to 25 times.
    Repeat {
        count: Expr,
        #[serde(default)]
        index_var: Option<String>,
        #[serde(default, rename = "do")]
        body: Vec<Statement>,
    },
    /// Repeat a block of statements while a condition holds. The run fails when it
    /// still holds after `max_turns` turns, at most 25.
    While {
        condition: Expr,
        #[serde(default = "default_while_turns")]
        max_turns: u8,
        #[serde(default, rename = "do")]
        body: Vec<Statement>,
    },
    /// Iterate over a separator-delimited list (up to 25 items).
    ForEach {
        list: Expr,
        #[serde(default = "default_comma")]
        separator: String,
        item_var: String,
        #[serde(default, rename = "do")]
        body: Vec<Statement>,
    },
    /// Iterate over a native list without coercing its values to text.
    ForEachValue {
        list: Expr,
        item_var: String,
        #[serde(default)]
        index_var: Option<String>,
        #[serde(default, rename = "do")]
        body: Vec<Statement>,
    },
    /// Exit the nearest enclosing repeat or for-each loop early.
    Break {},
    /// Skip to the next iteration of the nearest enclosing loop.
    Continue {},
    /// Enforce a per-member, per-server, or local cooldown and optionally run a fallback branch when active.
    Cooldown {
        scope: Scope,
        key: String,
        seconds: Expr,
        #[serde(default)]
        on_cooldown: Vec<Statement>,
    },
    /// Run independent outbound actions concurrently. Their results cannot be consumed by
    /// later blocks, keeping branch ordering deterministic.
    Parallel {
        #[serde(default)]
        actions: Vec<Statement>,
    },
    /// Retry one safe outbound action after transient execution failures.
    Retry {
        attempts: u8,
        backoff_seconds: u8,
        #[serde(default)]
        actions: Vec<Statement>,
    },
    /// Fail a safe outbound action when it has not completed before the deadline.
    ActionTimeout {
        seconds: u8,
        #[serde(default)]
        actions: Vec<Statement>,
    },
    /// Replace a pending delayed custom event for this scoped key. The matching custom-event
    /// handler runs only after no newer debounce arrives during `seconds`.
    Debounce {
        scope: Scope,
        key: String,
        seconds: Expr,
        event_name: String,
        payload: Expr,
    },
    /// Send an outbound HTTPS request to an external JSON API and populate `{http.*}` placeholders.
    HttpRequest {
        method: HttpMethod,
        url: String,
        /// Newline-separated `name=value` pairs, encoded by the runtime.
        #[serde(default)]
        query: String,
        #[serde(default)]
        headers: String,
        /// Optional structured authentication, rendered at execution time.
        #[serde(default)]
        auth: Option<HttpAuth>,
        /// Retry transient transport and 429/5xx responses before exposing the result.
        #[serde(default)]
        retry: Option<HttpRetryPolicy>,
        /// Per-request network deadline in seconds. The runtime's default applies when omitted.
        #[serde(default)]
        timeout_seconds: Option<u8>,
        /// Fetch sequential numbered API pages and expose their JSON bodies as one list.
        #[serde(default)]
        pagination: Option<HttpPagination>,
        #[serde(default)]
        body: String,
        /// A native value serialized as JSON at runtime. It cannot be combined with `body`.
        #[serde(default)]
        json_body: Option<Expr>,
    },
    /// Read a Discord resource and expose the result to subsequent message templates as
    /// `{discord.read.json.PATH}`. This is deliberately a small REST primitive: higher-level
    /// behaviours such as lookup menus and leaderboards remain flows composed from it.
    DiscordRead {
        kind: DiscordReadKind,
        /// Resource ID, invite code, or the name to search for (depending on `kind`).
        #[serde(default)]
        identifier: String,
        /// Channel ID for message reads and effective-permission checks; second role ID for
        /// hierarchy comparisons.
        #[serde(default)]
        auxiliary_id: String,
        /// Zero-based attachment index, used only with the `attachment` read kind.
        #[serde(default)]
        attachment_index: u16,
        /// Maximum number of results for list and search reads (1 through 100).
        #[serde(default = "default_discord_read_limit")]
        limit: u16,
    },
    /// Send an HTTP response to an incoming webhook request.
    WebhookResponse {
        #[serde(default = "default_http_ok_status")]
        status: u16,
        #[serde(default)]
        headers: String,
        #[serde(default)]
        body: String,
        /// A native value serialized as JSON at runtime. It cannot be combined with `body`.
        #[serde(default)]
        json_body: Option<Expr>,
    },
}

const fn default_http_ok_status() -> u16 {
    200
}

/// One branch of a `switch` statement.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SwitchCase {
    pub value: Expr,
    #[serde(default, rename = "then")]
    pub then_branch: Vec<Statement>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum HttpMethod {
    Get,
    Post,
    Put,
    Patch,
    Delete,
}

const fn default_discord_read_limit() -> u16 {
    25
}

/// Low-level Discord REST reads available to a program.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum DiscordReadKind {
    Guild,
    Channel,
    Member,
    User,
    Role,
    Message,
    /// One attachment from a message. `attachment_index` selects it, starting at zero.
    Attachment,
    Invite,
    Emoji,
    Sticker,
    Channels,
    Members,
    Roles,
    Messages,
    Invites,
    Emojis,
    Stickers,
    FindChannel,
    FindMember,
    FindRole,
    MemberCount,
    OnlineMemberCount,
    ChannelPermissions,
    RoleHierarchy,
}

/// How a message is reproduced in another channel.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MessageTransferKind {
    Quote,
    Copy,
    Forward,
}

/// Authentication added to an outbound HTTP request without exposing it in a response.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum HttpAuth {
    Bearer { token: String },
    Basic { credentials: String },
}

/// Bounded retry policy for one outbound HTTP action.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HttpRetryPolicy {
    /// Total attempts, including the first request.
    pub attempts: u8,
    /// Initial retry pause. Each retry doubles it, up to the configured cap.
    pub backoff_seconds: u8,
}

/// Numbered-page request settings for an outbound HTTP action.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HttpPagination {
    /// Query parameter whose value is the current page number.
    pub page_parameter: String,
    /// First page number to request.
    #[serde(default = "default_http_page_start")]
    pub start_page: i64,
    /// Upper bound on pages fetched by this action.
    pub max_pages: u8,
    /// Stop early when a JSON list response is empty.
    #[serde(default)]
    pub stop_on_empty: bool,
}

const fn default_http_page_start() -> i64 {
    1
}

fn default_comma() -> String {
    ",".to_owned()
}

/// Where a variable lives.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum GuildChannelKind {
    Text,
    Voice,
    Announcement,
    Forum,
    Category,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum PermissionTargetKind {
    Role,
    Member,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ChannelPermissionPreset {
    AllowViewSend,
    DenyView,
    DenySend,
    AllowVoice,
    DenyVoice,
    Reset,
}

#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize, JsonSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum Scope {
    /// Only during this run of the handler.
    Local,
    /// Saved once for the bot, across every server.
    Bot,
    /// Saved once for the server (guild).
    Guild,
    /// Saved once for the current channel in its server.
    Channel,
    /// Saved for the member, in the server they triggered the handler in.
    Member,
    /// Saved for the Discord user, across every server.
    User,
    /// Saved for the current message in its server.
    Message,
    /// Backwards-compatible spelling for the guild scope in existing programs.
    /// Saved for the whole server.
    Server,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MathOp {
    Add,
    Subtract,
    Multiply,
    Divide,
    Modulo,
}

/// A unary operation on an exact decimal value.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum NumberUnaryOp {
    Abs,
    Round,
    Floor,
    Ceil,
    Sqrt,
    Log,
}

/// A binary operation on exact decimal values.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum NumberBinaryOp {
    Power,
    Min,
    Max,
    Percentage,
    PercentOf,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum CommandPermission {
    #[default]
    Everyone,
    ManageMessages,
    KickMembers,
    BanMembers,
    ModerateMembers,
    ManageChannels,
    ManageRoles,
    ManageGuild,
    Administrator,
}

impl CommandPermission {
    #[must_use]
    pub const fn is_everyone(&self) -> bool {
        matches!(self, Self::Everyone)
    }

    /// Discord permission bit corresponding to this preset (`0` means unrestricted).
    #[must_use]
    pub const fn discord_bit(self) -> u64 {
        match self {
            Self::Everyone => 0,
            Self::KickMembers => 1 << 1,
            Self::BanMembers => 1 << 2,
            Self::Administrator => 1 << 3,
            Self::ManageChannels => 1 << 4,
            Self::ManageGuild => 1 << 5,
            Self::ManageMessages => 1 << 13,
            Self::ManageRoles => 1 << 28,
            Self::ModerateMembers => 1 << 40,
        }
    }

    /// Returns whether a member permission bitmask satisfies this preset.
    #[must_use]
    pub const fn is_satisfied_by(self, bits: u64) -> bool {
        if self.is_everyone() {
            return true;
        }
        let admin = Self::Administrator.discord_bit();
        if (bits & admin) == admin {
            return true;
        }
        let required = self.discord_bit();
        (bits & required) == required
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum CompareOp {
    Equal,
    NotEqual,
    Less,
    LessOrEqual,
    Greater,
    GreaterOrEqual,
    Contains,
    StartsWith,
    EndsWith,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TextTransformOp {
    Length,
    Uppercase,
    Lowercase,
    Trim,
    Capitalize,
    TitleCase,
    Reverse,
    UrlEncode,
    UrlDecode,
    Base64Encode,
    Base64Decode,
    Sha256,
    EscapeMarkdown,
    EscapeMentions,
    StripMentions,
    StripMarkdown,
    SanitizeText,
    TruncateDiscordMessage,
    /// Turn HTML into Discord Markdown.
    HtmlToMarkdown,
    /// Turn Discord Markdown into HTML.
    MarkdownToHtml,
    /// Keep the text of HTML, without its tags.
    StripHtml,
    /// Read HTML entities, such as `&lt;` or `&#39;`.
    DecodeHtml,
    /// Write `&`, `<`, `>` and quotes as HTML entities.
    EscapeHtml,
    /// Keep lowercase letters and digits, with `-` between words.
    Slug,
    /// Write `é` as `e`.
    RemoveAccents,
    /// Write a name as `myKey`.
    CamelCase,
    /// Write a name as `my_key`.
    SnakeCase,
    /// Write a name as `my-key`.
    KebabCase,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum HashAlgorithm {
    Md5,
    Sha1,
    Sha256,
    Sha512,
    Crc32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum HmacAlgorithm {
    Sha256,
    Sha512,
}

/// How the bytes of a signature are written.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum SignatureEncoding {
    Hex,
    Base64,
}

/// What [`Expr::UrlPart`] reads in a web address.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum UrlPart {
    Domain,
    /// The path as the address writes it, from its first `/`.
    Path,
    /// What follows the last `/` of the path, decoded.
    LastSegment,
}

/// How the bytes of a text are written as digits or letters.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TextBase {
    Base2,
    Base8,
    Base10,
    Base16,
    Base32,
    Base58,
    Base64,
    /// Base 64 with `-` and `_`, and no `=`, as web addresses take it.
    Base64Url,
}

/// One of the replacements made by [`Expr::TextReplaceMany`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct TextReplacement {
    pub from: Expr,
    pub to: Expr,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TimestampStyle {
    Relative,
    ShortTime,
    LongTime,
    ShortDate,
    LongDate,
    ShortDateTime,
    LongDateTime,
}

/// A duration unit used by timestamp arithmetic. Timestamps are Unix seconds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum DateUnit {
    Seconds,
    Minutes,
    Hours,
    Days,
}

/// A calendar component read from a UTC Unix timestamp.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum DatePart {
    Day,
    Month,
    Year,
    Hour,
    Minute,
    Weekday,
}

/// A stable UTC representation for a Unix timestamp.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum DateFormat {
    Iso,
    Date,
    Time,
    DateTime,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TargetField {
    Id,
    Mention,
    Name,
    Content,
    AuthorId,
    AuthorMention,
}

/// Discord entity kind used to format a mention from an ID.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MentionKind {
    User,
    Channel,
    Role,
}

/// Normalized fields shared by RSS and Atom entry events.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum FeedField {
    Title,
    Link,
    Description,
    Published,
    Author,
    Id,
    Feed,
}

/// A value computed when the handler runs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum Expr {
    /// An explicit missing value.
    Null {},
    /// An empty native list.
    EmptyList {},
    /// An empty native object.
    EmptyObject {},
    /// A template, rendered like message contents.
    Text {
        value: String,
    },
    Number {
        value: i64,
    },
    /// An exact decimal literal. Kept as text at the JSON boundary so browser
    /// number parsing cannot change its value.
    Decimal {
        value: String,
    },
    Boolean {
        value: bool,
    },
    Variable {
        scope: Scope,
        name: String,
    },
    /// Return a stored value, or `fallback` only when the variable is absent.
    VariableDefault {
        scope: Scope,
        name: String,
        fallback: Box<Expr>,
    },
    /// List stored variable names in a persistent scope whose names begin with `prefix`.
    VariableKeys {
        scope: Scope,
        prefix: String,
    },
    /// Read a stored value using a name computed when the handler runs.
    StoredVariable {
        scope: Scope,
        name: Box<Expr>,
    },
    /// Read one participant's score, returning zero when it is absent.
    Score {
        scope: Scope,
        name: String,
        participant: Box<Expr>,
    },
    /// Return `{ id, score, rank }` entries ordered by score descending then ID.
    Scoreboard {
        scope: Scope,
        name: String,
        limit: u16,
    },
    /// How many warnings a member named by the event has on the server.
    WarningCount {
        member_id: String,
    },
    /// Native list of the warnings of a member named by the event, oldest first.
    Warnings {
        member_id: String,
        format: WarningFormat,
    },
    /// A slash command option, empty when it was not given.
    Option {
        name: String,
    },
    /// Value(s) chosen in a select menu trigger, empty when none.
    Selected {},
    /// A text input value submitted in a modal trigger.
    ModalField {
        id: String,
    },
    /// Native list of role IDs held by the member who triggered this run.
    MemberRoles {},
    /// Native list of CDN URLs attached to the triggering Discord message.
    MessageAttachmentUrls {},
    /// Native list of structured embeds attached to the triggering Discord message.
    MessageEmbeds {},
    /// Information about the right-clicked user or message in a context command.
    Target {
        field: TargetField,
    },
    /// Read a JSON path from the payload of the currently running custom event.
    CustomEventPayload {
        path: Box<Expr>,
    },
    /// The UUID of the most recently scheduled dynamic task in this run.
    CreatedTaskId {},
    /// Read a JSON path from the incoming webhook request payload (or raw body when path is empty).
    WebhookPayload {
        path: Box<Expr>,
    },
    /// Read an HTTP header from the incoming webhook request (case-insensitive).
    WebhookHeader {
        name: Box<Expr>,
    },
    /// Format a user, channel, or role mention from a Discord snowflake ID.
    Mention {
        kind: MentionKind,
        id: Box<Expr>,
    },
    /// Build a Discord message URL from guild, channel, and message IDs.
    MessageLink {
        guild_id: Box<Expr>,
        channel_id: Box<Expr>,
        message_id: Box<Expr>,
    },
    /// A whole number between `min` and `max`, both included.
    Random {
        min: Box<Expr>,
        max: Box<Expr>,
    },
    /// Generate a random version 4 UUID for correlation and record identifiers.
    GenerateUuid {},
    Math {
        op: MathOp,
        left: Box<Expr>,
        right: Box<Expr>,
    },
    NumberUnary {
        op: NumberUnaryOp,
        value: Box<Expr>,
    },
    NumberBinary {
        op: NumberBinaryOp,
        left: Box<Expr>,
        right: Box<Expr>,
    },
    Clamp {
        value: Box<Expr>,
        min: Box<Expr>,
        max: Box<Expr>,
    },
    MapRange {
        value: Box<Expr>,
        from_min: Box<Expr>,
        from_max: Box<Expr>,
        to_min: Box<Expr>,
        to_max: Box<Expr>,
    },
    RandomDecimal {
        min: Box<Expr>,
        max: Box<Expr>,
    },
    IsEven {
        value: Box<Expr>,
    },
    IsOdd {
        value: Box<Expr>,
    },
    IsNumber {
        value: Box<Expr>,
    },
    /// Check whether a value is a raw, non-zero Discord snowflake ID.
    IsDiscordId {
        value: Box<Expr>,
    },
    /// Check whether a value has a usable email-address shape.
    IsEmail {
        value: Box<Expr>,
    },
    /// Check whether a value is an absolute HTTP(S) URL.
    IsUrl {
        value: Box<Expr>,
    },
    Between {
        value: Box<Expr>,
        min: Box<Expr>,
        max: Box<Expr>,
        #[serde(default)]
        inclusive: bool,
    },
    Compare {
        op: CompareOp,
        left: Box<Expr>,
        right: Box<Expr>,
    },
    /// Check whether `text` has a match for the supplied regular expression.
    RegexMatches {
        text: Box<Expr>,
        pattern: Box<Expr>,
    },
    /// Return the first regular-expression match, or empty text when there is none.
    RegexFindFirst {
        text: Box<Expr>,
        pattern: Box<Expr>,
    },
    /// Return every full regular-expression match as a native list.
    RegexFindAll {
        text: Box<Expr>,
        pattern: Box<Expr>,
    },
    /// Replace every regular-expression match in `text`.
    RegexReplace {
        text: Box<Expr>,
        pattern: Box<Expr>,
        replacement: Box<Expr>,
    },
    /// Return a named capture from the first regular-expression match.
    RegexNamedGroup {
        text: Box<Expr>,
        pattern: Box<Expr>,
        group: Box<Expr>,
    },
    /// Whether `pattern` is a valid Rust regular expression.
    RegexIsValid {
        pattern: Box<Expr>,
    },
    And {
        left: Box<Expr>,
        right: Box<Expr>,
    },
    Or {
        left: Box<Expr>,
        right: Box<Expr>,
    },
    /// Whether exactly one value is truthy.
    Xor {
        left: Box<Expr>,
        right: Box<Expr>,
    },
    Not {
        value: Box<Expr>,
    },
    /// Whether the member who triggered the handler has the role.
    HasRole {
        role_id: String,
    },
    /// Whether the member who triggered the handler has at least one listed role.
    HasAnyRole {
        roles: Box<Expr>,
    },
    /// Whether the member who triggered the handler has every listed role.
    HasAllRoles {
        roles: Box<Expr>,
    },
    /// Whether the invoking member holds a guild permission (available on Discord interactions).
    HasPermission {
        permission: CommandPermission,
    },
    /// Whether Discord currently reports the triggering member as communication timed out.
    MemberIsTimedOut {},
    /// Age of the triggering Discord account in seconds, derived from its snowflake ID.
    UserAccountAge {},
    /// Age of the triggering member's current guild membership in seconds.
    MemberJoinAge {},
    /// Compute length or transform text (`uppercase`, `lowercase`, `trim`).
    TextOp {
        op: TextTransformOp,
        value: Box<Expr>,
    },
    /// Replace every occurrence of `from` with `to` in `text`.
    TextReplace {
        text: Box<Expr>,
        from: Box<Expr>,
        to: Box<Expr>,
    },
    TextReplaceFirst {
        text: Box<Expr>,
        from: Box<Expr>,
        to: Box<Expr>,
    },
    /// Make up to 30 replacements in one pass: what a replacement wrote is not replaced again, and
    /// the longest `from` wins where several match.
    TextReplaceMany {
        text: Box<Expr>,
        replacements: Vec<TextReplacement>,
    },
    /// Write the UTF-8 bytes of a text in a base.
    TextEncode {
        base: TextBase,
        value: Box<Expr>,
    },
    /// Read a text back from a base.
    TextDecode {
        base: TextBase,
        value: Box<Expr>,
    },
    /// Hash the UTF-8 bytes of a text, in lowercase hexadecimal.
    TextHash {
        algorithm: HashAlgorithm,
        value: Box<Expr>,
    },
    /// Sign a text with a key (HMAC). The key cannot be a `{secret:name}` placeholder.
    TextHmac {
        algorithm: HmacAlgorithm,
        encoding: SignatureEncoding,
        value: Box<Expr>,
        key: Box<Expr>,
    },
    /// The text between the first `start` and the next `end`, or an empty text when one is missing.
    /// An empty `start` is the beginning of the text, an empty `end` its end.
    TextBetween {
        text: Box<Expr>,
        start: Box<Expr>,
        end: Box<Expr>,
    },
    /// A part of a web address, or an empty text when the value is not one.
    UrlPart {
        part: UrlPart,
        value: Box<Expr>,
    },
    /// The first value of a parameter of a web address, or an empty text.
    UrlParameter {
        value: Box<Expr>,
        name: Box<Expr>,
    },
    /// Write a whole number given in base `from` in base `to`. Bases go from 2 to 36.
    NumberBase {
        value: Box<Expr>,
        from: Box<Expr>,
        to: Box<Expr>,
    },
    TextSubstring {
        text: Box<Expr>,
        start: Box<Expr>,
        length: Box<Expr>,
    },
    TextCharAt {
        text: Box<Expr>,
        index: Box<Expr>,
    },
    TextIndexOf {
        text: Box<Expr>,
        search: Box<Expr>,
    },
    TextTruncate {
        text: Box<Expr>,
        length: Box<Expr>,
        #[serde(default)]
        suffix: String,
    },
    TextPad {
        text: Box<Expr>,
        length: Box<Expr>,
        fill: Box<Expr>,
        #[serde(default)]
        end: bool,
    },
    TextRepeat {
        text: Box<Expr>,
        count: Box<Expr>,
    },
    ParseNumber {
        value: Box<Expr>,
        #[serde(default)]
        integer: bool,
    },
    /// Format a numeric value with comma grouping and a fixed number of decimal places.
    FormatNumber {
        value: Box<Expr>,
        decimals: Box<Expr>,
    },
    /// Parse an explicit text boolean: true, yes, 1, or on become true.
    ParseBoolean {
        value: Box<Expr>,
    },
    /// Split text into a native list. Empty separator is rejected at compile time.
    SplitText {
        text: Box<Expr>,
        #[serde(default = "default_comma")]
        separator: String,
    },
    /// Join a native list into text. Non-list values produce empty text.
    JoinList {
        list: Box<Expr>,
        #[serde(default = "default_comma")]
        separator: String,
    },
    /// Parse comma-separated values into a native list, honoring quoted fields.
    CsvParse {
        value: Box<Expr>,
    },
    /// Serialize a native list as comma-separated values, quoting fields when needed.
    CsvStringify {
        list: Box<Expr>,
    },
    ListFirst {
        list: Box<Expr>,
    },
    ListLast {
        list: Box<Expr>,
    },
    ListSlice {
        list: Box<Expr>,
        start: Box<Expr>,
        length: Box<Expr>,
    },
    ListReverse {
        list: Box<Expr>,
    },
    ListSort {
        list: Box<Expr>,
    },
    ListShuffle {
        list: Box<Expr>,
    },
    ListUnique {
        list: Box<Expr>,
    },
    ListFilterEmpty {
        list: Box<Expr>,
    },
    ListLengthNative {
        list: Box<Expr>,
    },
    ListContainsValue {
        list: Box<Expr>,
        item: Box<Expr>,
    },
    /// Count the exact matching items in a native list.
    ListCountValue {
        list: Box<Expr>,
        item: Box<Expr>,
    },
    ListIndexOf {
        list: Box<Expr>,
        item: Box<Expr>,
    },
    ListSet {
        list: Box<Expr>,
        index: Box<Expr>,
        item: Box<Expr>,
    },
    /// Append an item to a native list.
    ListAppendNative {
        list: Box<Expr>,
        item: Box<Expr>,
    },
    /// Combine two native lists without changing either input.
    ListConcat {
        left: Box<Expr>,
        right: Box<Expr>,
    },
    /// Remove every exact matching item from a native list.
    ListRemoveValue {
        list: Box<Expr>,
        item: Box<Expr>,
    },
    ListRemoveAt {
        list: Box<Expr>,
        index: Box<Expr>,
    },
    XmlParse {
        value: Box<Expr>,
    },
    XmlStringify {
        value: Box<Expr>,
    },
    RssParse {
        value: Box<Expr>,
    },
    RssField {
        path: FeedField,
    },
    /// Parse JSON into a native null, boolean, number, text, list or object.
    JsonParse {
        value: Box<Expr>,
    },
    JsonStringify {
        value: Box<Expr>,
    },
    /// Read a value from a native JSON list or object with a simple dot/index path.
    JsonPath {
        value: Box<Expr>,
        path: Box<Expr>,
    },
    ObjectCreate {
        key: Box<Expr>,
        value: Box<Expr>,
    },
    ObjectGet {
        object: Box<Expr>,
        key: Box<Expr>,
    },
    /// Whether an object has a field, including when its value is null.
    ObjectHasKey {
        object: Box<Expr>,
        key: Box<Expr>,
    },
    ObjectSet {
        object: Box<Expr>,
        key: Box<Expr>,
        value: Box<Expr>,
    },
    ObjectRemove {
        object: Box<Expr>,
        key: Box<Expr>,
    },
    ObjectKeys {
        object: Box<Expr>,
    },
    ObjectValues {
        object: Box<Expr>,
    },
    ObjectEntries {
        object: Box<Expr>,
    },
    /// Combine two objects; fields on the right replace fields on the left.
    ObjectMerge {
        left: Box<Expr>,
        right: Box<Expr>,
    },
    /// Pick a random entry from a comma-separated list of choices.
    RandomChoice {
        items: String,
    },
    /// Pick an item from a native list using matching positive integer weights.
    RandomChoiceWeighted {
        items: Box<Expr>,
        weights: Box<Expr>,
    },
    /// Format a Discord dynamic timestamp tag (`<t:UNIX:style>`) relative to now.
    DiscordTimestamp {
        offset_seconds: Box<Expr>,
        style: TimestampStyle,
    },
    /// The current Unix timestamp in seconds for this event/run.
    DateNow {},
    /// Parse an ISO-8601 timestamp (or `YYYY-MM-DD` in UTC) into Unix seconds.
    DateParseIso {
        value: Box<Expr>,
    },
    /// Create a UTC Unix timestamp from explicit calendar components.
    DateFromParts {
        year: Box<Expr>,
        month: Box<Expr>,
        day: Box<Expr>,
        hour: Box<Expr>,
        minute: Box<Expr>,
        second: Box<Expr>,
    },
    /// Create a Unix timestamp from local calendar components in an IANA timezone.
    DateFromPartsTimezone {
        year: Box<Expr>,
        month: Box<Expr>,
        day: Box<Expr>,
        hour: Box<Expr>,
        minute: Box<Expr>,
        second: Box<Expr>,
        timezone: Box<Expr>,
    },
    /// Add a number of seconds, minutes, hours, or days to a Unix timestamp.
    DateAdd {
        timestamp: Box<Expr>,
        amount: Box<Expr>,
        unit: DateUnit,
    },
    /// Return the signed whole-unit difference between two Unix timestamps.
    DateDifference {
        from: Box<Expr>,
        to: Box<Expr>,
        unit: DateUnit,
    },
    /// Read one UTC calendar component from a Unix timestamp. Weekday is Monday=1 through Sunday=7.
    DatePart {
        timestamp: Box<Expr>,
        part: DatePart,
    },
    /// Read a calendar component from a timestamp in an IANA timezone.
    DatePartTimezone {
        timestamp: Box<Expr>,
        timezone: Box<Expr>,
        part: DatePart,
    },
    /// Format a Unix timestamp in a stable UTC representation.
    DateFormat {
        timestamp: Box<Expr>,
        format: DateFormat,
    },
    /// Format a Unix timestamp after converting it to a fixed UTC offset in minutes.
    /// This deliberately uses an offset rather than an IANA zone, so the result is
    /// deterministic and does not silently depend on daylight-saving data.
    DateFormatOffset {
        timestamp: Box<Expr>,
        offset_minutes: Box<Expr>,
        format: DateFormat,
    },
    /// Format a Unix timestamp in an IANA timezone such as `Europe/Paris`.
    /// The timezone database supplies daylight-saving transitions.
    DateFormatTimezone {
        timestamp: Box<Expr>,
        timezone: Box<Expr>,
        format: DateFormat,
    },
    /// Return the UTC start or end timestamp for the day containing `timestamp`.
    DateBoundary {
        timestamp: Box<Expr>,
        #[serde(default)]
        end: bool,
    },
    /// Return the start or end timestamp for the local day containing `timestamp`.
    /// `timezone` must be an IANA name such as `Europe/Paris`.
    DateBoundaryTimezone {
        timestamp: Box<Expr>,
        timezone: Box<Expr>,
        #[serde(default)]
        end: bool,
    },
    /// Build a Discord dynamic timestamp tag from a Unix timestamp.
    DiscordTimestampAt {
        timestamp: Box<Expr>,
        style: TimestampStyle,
    },
    /// Inline ternary expression: returns `when_true` if `condition` holds, otherwise `when_false`.
    Ternary {
        condition: Box<Expr>,
        when_true: Box<Expr>,
        when_false: Box<Expr>,
    },
    /// Whether a local, member, or server variable has been assigned a value.
    VarExists {
        scope: Scope,
        name: String,
    },
    /// Whether a value renders to empty or whitespace-only text.
    IsEmpty {
        value: Box<Expr>,
    },
    /// Whether a value is not `null`; empty text remains defined.
    IsDefined {
        value: Box<Expr>,
    },
    /// Return the primitive runtime type: `null`, `boolean`, `integer`, `decimal`, `text`, `list`, or `object`.
    ValueType {
        value: Box<Expr>,
    },
    /// Count text characters, list items, or object fields; other values count as zero.
    ValueLength {
        value: Box<Expr>,
    },
    /// Whether both values have the same primitive runtime type.
    SameType {
        left: Box<Expr>,
        right: Box<Expr>,
    },
    /// Join two expression values into one text string.
    TextConcat {
        left: Box<Expr>,
        right: Box<Expr>,
    },
    /// Return `value` when non-empty after trimming, otherwise evaluate `fallback`.
    Coalesce {
        value: Box<Expr>,
        fallback: Box<Expr>,
    },
    /// Count trimmed non-empty items in a delimited list.
    ListLength {
        list: Box<Expr>,
        #[serde(default = "default_comma")]
        separator: String,
    },
    /// Return the 1-based item from a delimited list, or empty text when out of range.
    ListGet {
        list: Box<Expr>,
        #[serde(default = "default_comma")]
        separator: String,
        index: Box<Expr>,
    },
    /// Check whether a delimited list contains a trimmed item.
    ListContains {
        list: Box<Expr>,
        #[serde(default = "default_comma")]
        separator: String,
        item: Box<Expr>,
        #[serde(default)]
        case_sensitive: bool,
    },
    /// Append an item to a delimited list (optionally deduplicating).
    ListAppend {
        list: Box<Expr>,
        #[serde(default = "default_comma")]
        separator: String,
        item: Box<Expr>,
        #[serde(default)]
        unique: bool,
    },
    /// Remove matching items from a delimited list.
    ListRemove {
        list: Box<Expr>,
        #[serde(default = "default_comma")]
        separator: String,
        item: Box<Expr>,
        #[serde(default)]
        case_sensitive: bool,
    },
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EmbedSpec {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub author: Option<EmbedAuthorSpec>,
    #[serde(default)]
    pub footer: Option<EmbedFooterSpec>,
    #[serde(default)]
    pub thumbnail_url: Option<String>,
    #[serde(default)]
    pub image_url: Option<String>,
    #[serde(default)]
    pub fields: Vec<EmbedFieldSpec>,
    #[serde(default)]
    pub timestamp: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EmbedAuthorSpec {
    pub name: String,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub icon_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EmbedFooterSpec {
    pub text: String,
    #[serde(default)]
    pub icon_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EmbedFieldSpec {
    pub name: String,
    pub value: String,
    #[serde(default)]
    pub inline: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum EntitySelectKind {
    User,
    Role,
    Mentionable,
    Channel,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ChannelFilter {
    Text,
    Voice,
    Announcement,
    Forum,
    Stage,
    Category,
    Media,
}

/// One component of a message. Buttons and menus go below any message. With a
/// text, section, gallery, separator or container, the message becomes a layout:
/// its components show in order, its `content` first, without embeds nor poll.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum ComponentRow {
    /// Formatted text, as in the content of a message.
    Text {
        content: String,
    },
    /// Text with an image or a button on its right.
    Section {
        content: String,
        accessory: SectionAccessory,
    },
    /// 1 to 10 images shown together.
    Gallery {
        images: Vec<ImageSpec>,
    },
    /// Space between two components, with a line unless `line` is false.
    Separator {
        #[serde(default = "default_true")]
        line: bool,
        #[serde(default)]
        large: bool,
    },
    /// A box around other components, with an optional color on its side. It
    /// cannot hold another container.
    Container {
        #[serde(default)]
        color: Option<String>,
        #[serde(default)]
        spoiler: bool,
        components: Vec<ComponentRow>,
    },
    Buttons {
        buttons: Vec<ButtonSpec>,
    },
    SelectMenu {
        id: String,
        #[serde(default)]
        placeholder: Option<String>,
        #[serde(default)]
        min_values: Option<u8>,
        #[serde(default)]
        max_values: Option<u8>,
        #[serde(default)]
        disabled: bool,
        options: Vec<SelectOptionSpec>,
    },
    EntitySelectMenu {
        id: String,
        kind: EntitySelectKind,
        #[serde(default)]
        placeholder: Option<String>,
        #[serde(default)]
        min_values: Option<u8>,
        #[serde(default)]
        max_values: Option<u8>,
        #[serde(default)]
        disabled: bool,
        #[serde(default)]
        channel_types: Vec<ChannelFilter>,
    },
}

/// An image of a layout, by its address. The address may hold placeholders,
/// such as `{user.avatar}`; an image whose address comes out empty is left out.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ImageSpec {
    pub url: String,
    /// What the image shows, for those who cannot see it.
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub spoiler: bool,
}

/// What a section shows on the right of its text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum SectionAccessory {
    Image { image: ImageSpec },
    Button { button: ButtonSpec },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum ButtonSpec {
    Action {
        id: String,
        #[serde(default)]
        label: Option<String>,
        #[serde(default)]
        emoji: Option<String>,
        style: ButtonStyle,
        #[serde(default)]
        disabled: bool,
    },
    Link {
        url: String,
        #[serde(default)]
        label: Option<String>,
        #[serde(default)]
        emoji: Option<String>,
        #[serde(default)]
        disabled: bool,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ButtonStyle {
    Primary,
    Secondary,
    Success,
    Danger,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SelectOptionSpec {
    pub label: String,
    pub value: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub emoji: Option<String>,
    #[serde(default)]
    pub default: bool,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TextInputStyle {
    #[default]
    Short,
    Paragraph,
}

const fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ModalInputSpec {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub style: TextInputStyle,
    #[serde(default)]
    pub placeholder: Option<String>,
    #[serde(default = "default_true")]
    pub required: bool,
    #[serde(default)]
    pub min_length: Option<u16>,
    #[serde(default)]
    pub max_length: Option<u16>,
    #[serde(default)]
    pub value: Option<String>,
}

const fn default_poll_hours() -> u32 {
    24
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PollSpec {
    pub question: String,
    pub answers: Vec<PollAnswerSpec>,
    #[serde(default = "default_poll_hours")]
    pub duration_hours: u32,
    #[serde(default)]
    pub allow_multiselect: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PollAnswerSpec {
    pub text: String,
    #[serde(default)]
    pub emoji: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum VoiceModAction {
    Mute,
    Unmute,
    Deafen,
    Undeafen,
    Disconnect,
    Move,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum RoleChangeAction {
    Add,
    Remove,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AttachmentSpec {
    pub filename: String,
    /// The text of the file. Empty when the file is a canvas.
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub canvas: Option<CanvasUse>,
}

/// A canvas drawn for one message, with the values of that message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CanvasUse {
    pub id: String,
    /// By argument name. A missing one takes its default value.
    #[serde(default)]
    pub args: BTreeMap<String, Expr>,
    /// Shown as the large image of the first embed instead of below the message.
    #[serde(default)]
    pub in_embed: bool,
}
