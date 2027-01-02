//! The checked program the runner executes: steps, expressions, compiled
//! messages and the matchers of each handler.

use std::collections::BTreeSet;
use std::sync::Arc;

use crate::canvas::Canvas;
use crate::model::{
    ButtonStyle, ChannelFilter, ChannelPermissionPreset, CommandPermission, CompareOp, DateFormat,
    DatePart, DateUnit, DiscordReadKind, EntitySelectKind, GuildChannelKind, HashAlgorithm,
    HmacAlgorithm, HttpAuth, HttpMethod, HttpPagination, HttpRetryPolicy, MathOp, MentionKind,
    MessageTransferKind, NumberBinaryOp, NumberUnaryOp, OptionKind, PermissionTargetKind,
    RoleChangeAction, Scope, SignatureEncoding, TargetField, TextBase, TextInputStyle,
    TextTransformOp, TimestampStyle, UrlPart, VoiceModAction, WarningFormat,
};
use crate::run::EmojiRef;

use super::{AtTimeSpec, CalendarSpec, OptionPath, ScheduleSpec};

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
    CreateTemporaryVoice {
        name: String,
        category_id: Option<String>,
        user_limit: Option<u16>,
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
        emoji: Option<CompiledEmoji>,
    },
    RemoveUserReaction {
        channel_id: String,
        message_id: String,
        user_id: String,
        emoji: CompiledEmoji,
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
    React(CompiledEmoji),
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
    WarnMember {
        member_id: String,
        reason: Option<String>,
    },
    RemoveWarning {
        member_id: String,
        number: Calc,
    },
    ClearWarnings {
        member_id: String,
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
    Suggest {
        list: Calc,
        only_matching: bool,
    },
    Confirm {
        /// Key of the branches in [`super::CompiledProgram::confirmations`].
        confirmation: String,
        message: CompiledMessage,
        ephemeral: bool,
        yes_label: String,
        no_label: String,
        style: ButtonStyle,
    },
    Paginate {
        title: String,
        list: Calc,
        per_page: u8,
        ephemeral: bool,
    },
    Repeat {
        count: Calc,
        index_var: Option<String>,
        body: Vec<Step>,
    },
    While {
        condition: Calc,
        max_turns: u8,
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
    /// Whether a component makes the whole message a layout.
    pub(crate) layout: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledPoll {
    pub(crate) question: String,
    pub(crate) answers: Vec<CompiledPollAnswer>,
    pub(crate) duration_hours: u32,
    pub(crate) allow_multiselect: bool,
}

/// An emoji an action sends: checked at compile time, or read from variables
/// when the action runs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum CompiledEmoji {
    Fixed(EmojiRef),
    Template(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledPollAnswer {
    pub(crate) text: String,
    pub(crate) emoji: Option<CompiledEmoji>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledAttachment {
    pub(crate) filename: String,
    pub(crate) content: CompiledAttachmentContent,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum CompiledAttachmentContent {
    Text(String),
    Canvas {
        canvas: Arc<Canvas>,
        args: Vec<(String, Calc)>,
        media: Arc<BTreeSet<String>>,
        in_embed: bool,
    },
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
    Text(String),
    Section {
        content: String,
        accessory: CompiledAccessory,
    },
    Gallery(Vec<CompiledImage>),
    Separator {
        line: bool,
        large: bool,
    },
    Container {
        color: Option<u32>,
        spoiler: bool,
        components: Vec<CompiledComponentRow>,
    },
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
pub(crate) struct CompiledImage {
    pub(crate) url: String,
    /// The images of the Cloud the program names: the only ones shown.
    pub(crate) media: Arc<BTreeSet<String>>,
    pub(crate) description: Option<String>,
    pub(crate) spoiler: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum CompiledAccessory {
    Image(CompiledImage),
    Button(CompiledButton),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum CompiledButton {
    Action {
        id: String,
        label: Option<String>,
        emoji: Option<CompiledEmoji>,
        style: ButtonStyle,
        disabled: bool,
    },
    Link {
        url: String,
        label: Option<String>,
        emoji: Option<CompiledEmoji>,
        disabled: bool,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompiledSelectOption {
    pub(crate) label: String,
    pub(crate) value: String,
    pub(crate) description: Option<String>,
    pub(crate) emoji: Option<CompiledEmoji>,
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
    WarningCount(String),
    Warnings(String, WarningFormat),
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
    TextReplaceMany(Box<Calc>, Vec<(Calc, Calc)>),
    TextEncode(TextBase, Box<Calc>),
    TextDecode(TextBase, Box<Calc>),
    TextHash(HashAlgorithm, Box<Calc>),
    TextHmac {
        algorithm: HmacAlgorithm,
        encoding: SignatureEncoding,
        value: Box<Calc>,
        key: Box<Calc>,
    },
    TextBetween {
        text: Box<Calc>,
        start: Box<Calc>,
        end: Box<Calc>,
    },
    UrlPart(UrlPart, Box<Calc>),
    UrlParameter(Box<Calc>, Box<Calc>),
    NumberBase {
        value: Box<Calc>,
        from: Box<Calc>,
        to: Box<Calc>,
    },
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
    XmlParse(Box<Calc>),
    XmlStringify(Box<Calc>),
    RssParse(Box<Calc>),
    RssField(&'static str),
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

/// What runs after the answer to a question, in the handler named `label`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Confirmation {
    pub(crate) label: String,
    pub(crate) yes: Vec<Step>,
    pub(crate) no: Vec<Step>,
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
pub(crate) struct VoiceMatcher {
    pub(crate) channel_id: Option<u64>,
    pub(crate) handler: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct AutoModMatcher {
    pub(crate) rule_id: Option<u64>,
    pub(crate) handler: usize,
}

/// The handler that suggests the choices of a slash command option.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct AutocompleteEntry {
    pub command: String,
    pub group: Option<String>,
    pub subcommand: Option<String>,
    pub option: String,
    pub kind: OptionKind,
    pub handler: usize,
}

impl AutocompleteEntry {
    pub fn is_for(&self, path: &OptionPath<'_>) -> bool {
        self.command == path.command
            && self.group.as_deref() == path.group
            && self.subcommand.as_deref() == path.subcommand
            && self.option == path.option
    }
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CalendarEntry {
    pub(crate) spec: CalendarSpec,
    pub(crate) handler: usize,
}
