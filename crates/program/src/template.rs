use std::borrow::Cow;
use std::collections::BTreeMap;

use crate::value::Value;

/// Discord's message content limit, in characters.
pub const MAX_MESSAGE_LEN: usize = 2000;
const DISCORD_EPOCH_UNIX_SECONDS: u64 = 1_420_070_400;

pub(crate) fn current_unix_seconds() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| i64::try_from(duration.as_secs()).unwrap_or(i64::MAX))
        .unwrap_or(0)
}

/// The built-in placeholders a text may contain between braces, by what gives
/// them a value. Capitals stand for a name the program or the sender chose.
pub const PLACEHOLDERS: [(&str, &[&str]); 18] = [
    ("any trigger", &["now.unix", "event.timestamp"]),
    (
        "events with a user",
        &[
            "user",
            "user.mention",
            "user.name",
            "user.tag",
            "user.id",
            "user.avatar",
            "user.is_bot",
            "user.created_timestamp",
        ],
    ),
    (
        "events in a server or channel",
        &[
            "server.id",
            "channel",
            "channel.id",
            "channel.name",
            "channel.type",
            "channel.topic",
            "channel.parent_id",
            "channel.nsfw",
        ],
    ),
    (
        "events on a message",
        &[
            "message.id",
            "message.content",
            "message.author",
            "message.author.id",
            "message.author.name",
            "message.author.tag",
            "message.author.avatar",
            "message.jump_url",
        ],
    ),
    (
        "commands, buttons, menus and modals",
        &[
            "interaction.context",
            "interaction.install",
            "interaction.bot_in_guild",
            "interaction.authorizing_guild",
            "interaction.authorizing_user",
        ],
    ),
    ("slash commands", &["option.NAME"]),
    ("select menus", &["selected"]),
    ("modals", &["modal.ID"]),
    (
        "user and message commands",
        &[
            "target",
            "target.mention",
            "target.id",
            "target.name",
            "target.content",
            "target.author",
            "target.author.id",
        ],
    ),
    (
        "reactions",
        &[
            "emoji",
            "reaction.emoji",
            "reaction.emoji.name",
            "reaction.emoji.id",
        ],
    ),
    ("roles", &["role", "role.id", "role.name"]),
    (
        "threads, invites, polls, stages and expressions",
        &[
            "thread.name",
            "invite.code",
            "poll.answer_id",
            "stage.topic",
            "expression.count",
        ],
    ),
    (
        "members who change voice channel",
        &["voice.previous_channel", "voice.previous_channel_id"],
    ),
    (
        "scheduled events",
        &["event.id", "event.name", "event.description"],
    ),
    (
        "AutoMod",
        &["automod.rule_id", "automod.keyword", "automod.content"],
    ),
    (
        "audit log entries",
        &["audit.action", "audit.target_id", "audit.reason"],
    ),
    ("failed runs", &["error.message", "error.trigger"]),
    (
        "webhooks",
        &[
            "webhook.name",
            "webhook.method",
            "webhook.body",
            "webhook.json.PATH",
            "webhook.header.NAME",
            "webhook.query.NAME",
        ],
    ),
];

/// What a handler knows about the event that triggered it.
#[derive(Debug, Clone, Default)]
pub struct Context<'a> {
    pub user_id: Option<u64>,
    pub user_name: Option<&'a str>,
    /// Stable Discord account tag, preserving a legacy discriminator when present.
    pub user_tag: Option<Cow<'a, str>>,
    /// CDN URL for the triggering user's avatar, including Discord's default avatar fallback.
    pub user_avatar: Option<Cow<'a, str>>,
    /// Whether the triggering account is a Discord bot, when Discord supplied a user object.
    pub user_is_bot: Option<bool>,
    /// Roles of the member, when the event happened in a server.
    pub roles: &'a [u64],
    /// Unix timestamp at which Discord's communication timeout expires for the current member.
    pub member_timeout_until: Option<i64>,
    /// Unix timestamp at which the current member joined the server.
    pub member_joined_at: Option<i64>,
    /// Member guild permissions bitset reported by Discord interactions.
    pub permissions: u64,
    /// Discord interaction surface: `guild`, `bot_dm`, or `private_channel`.
    pub interaction_context: Option<&'a str>,
    /// How the app was installed for this interaction.
    pub interaction_install: Option<&'a str>,
    /// Whether the interaction was authorized through a guild installation.
    pub bot_in_guild: Option<bool>,
    pub authorizing_guild_id: Option<u64>,
    pub authorizing_user_id: Option<u64>,
    pub guild_id: Option<u64>,
    pub channel_id: Option<u64>,
    /// Discord channel kind (for example `GuildText` or `GuildForum`) when supplied by the event.
    pub channel_kind: Option<&'a str>,
    /// Channel topic when Discord supplied the full channel object.
    pub channel_topic: Option<&'a str>,
    /// Parent category or thread channel ID when supplied by Discord.
    pub channel_parent_id: Option<u64>,
    /// Whether Discord marks the channel as NSFW, when supplied by the event.
    pub channel_nsfw: Option<bool>,
    /// Message ID when the event happened on a message (message, component, reaction).
    pub message_id: Option<u64>,
    /// Slash command options as `(name, rendered value)`.
    pub options: &'a [(String, String)],
    /// Selected value(s) when triggered by a select menu.
    pub selected: Option<&'a str>,
    /// Emoji rendered as text (`👍` or `<:name:id>`) when triggered by a reaction.
    pub emoji: Option<&'a str>,
    /// Emoji name or Unicode glyph from the reaction event.
    pub reaction_emoji_name: Option<&'a str>,
    /// Custom emoji ID from the reaction event. Unicode emoji have no Discord ID.
    pub reaction_emoji_id: Option<u64>,
    /// Modal text input values as `(custom_id, value)`.
    pub modal_fields: &'a [(String, String)],
    /// Right-clicked target ID (user ID for user command, message ID for message command).
    pub target_id: Option<u64>,
    /// Target mention string (`<@id>` for user command).
    pub target_mention: Option<&'a str>,
    /// Target display name (for user command) or author name (for message command).
    pub target_name: Option<&'a str>,
    /// Target message content (for message command).
    pub target_content: Option<&'a str>,
    /// Target message author ID (for message command).
    pub target_author_id: Option<u64>,
    /// Text content on a message event (e.g. edited message).
    pub message_content: Option<&'a str>,
    /// Author of the message that caused this event, when Discord supplied a message.
    pub message_author_id: Option<u64>,
    pub message_author_name: Option<&'a str>,
    pub message_author_tag: Option<Cow<'a, str>>,
    pub message_author_avatar: Option<Cow<'a, str>>,
    /// CDN URLs for attachments on the triggering message.
    pub message_attachment_urls: &'a [String],
    /// Structured embeds on the triggering message, represented as native objects.
    pub message_embeds: &'a [BTreeMap<String, Value>],
    /// Name of a created or deleted channel.
    pub channel_name: Option<&'a str>,
    /// ID of a created or deleted role.
    pub role_id: Option<u64>,
    /// Name of a created role.
    pub role_name: Option<&'a str>,
    /// Name of a newly created thread.
    pub thread_name: Option<&'a str>,
    /// Code of a newly created invite.
    pub invite_code: Option<&'a str>,
    /// ID of the AutoMod rule that executed.
    pub automod_rule_id: Option<u64>,
    /// Keyword matched by AutoMod.
    pub automod_keyword: Option<&'a str>,
    /// Content flagged by AutoMod.
    pub automod_content: Option<&'a str>,
    /// Poll answer ID voted for.
    pub poll_answer_id: Option<u8>,
    /// ID of the scheduled event that changed.
    pub scheduled_event_id: Option<u64>,
    /// Name of the scheduled event, absent for subscriber-only events.
    pub scheduled_event_name: Option<&'a str>,
    /// Description of the scheduled event, absent for subscriber-only events.
    pub scheduled_event_description: Option<&'a str>,
    /// Audit log action type name (e.g. `member_kick`, `channel_update`).
    pub audit_action: Option<&'a str>,
    /// Target ID of an audit log entry, if present.
    pub audit_target_id: Option<&'a str>,
    /// Moderator reason supplied in an audit log entry.
    pub audit_reason: Option<&'a str>,
    /// Topic of a Stage instance that started, changed, or ended.
    pub stage_topic: Option<&'a str>,
    /// The voice channel a member comes from, when they go to another one.
    pub voice_previous_channel_id: Option<u64>,
    /// Total number of emojis or stickers on the server after an update.
    pub expression_count: Option<usize>,
    /// Why the run that this one follows failed, without the secrets it used.
    pub error_message: Option<&'a str>,
    /// Trigger of the run that failed, as the activity log names it.
    pub error_trigger: Option<&'a str>,
    /// Name of the incoming webhook endpoint that triggered this run.
    pub webhook_name: Option<&'a str>,
    /// HTTP method of the incoming webhook request (e.g. `POST`).
    pub webhook_method: Option<&'a str>,
    /// Raw UTF-8 body of the incoming webhook request.
    pub webhook_body: Option<&'a str>,
    /// Parsed JSON payload of the incoming webhook request, when the body is valid JSON.
    pub webhook_json: Option<&'a Value>,
    /// Safe HTTP headers from the incoming webhook request as `(name, value)` pairs.
    pub webhook_headers: &'a [(String, String)],
    /// URL query parameters from the incoming webhook request as `(name, value)` pairs.
    pub webhook_query: &'a [(String, String)],
    /// Optional fixed Unix timestamp in seconds (primarily for deterministic tests).
    pub now_unix: Option<i64>,
}

/// Members whose warnings one run may use.
pub(crate) const MAX_NAMED_MEMBERS: usize = 32;

/// Every Discord ID written in `text`, alone or in a mention.
fn ids_in(text: &str) -> impl Iterator<Item = u64> {
    text.split(|character: char| !character.is_ascii_digit())
        .filter(|digits| (17..=20).contains(&digits.len()))
        .filter_map(|digits| digits.parse().ok())
}

impl Context<'_> {
    /// IDs of the members this event names, the surest first: its author and target, then
    /// the IDs in what was typed or chosen and in the text of the message. `payload` is the
    /// one of a custom event. Some IDs may be of something else than a member.
    pub(crate) fn named_members(&self, payload: Option<&Value>) -> Vec<u64> {
        let payload = payload.map(Value::to_string);
        let typed = |fields: &'_ [(String, String)]| {
            fields
                .iter()
                .flat_map(|(_, value)| ids_in(value))
                .collect::<Vec<_>>()
        };
        let mut named = Vec::new();
        for id in [
            self.user_id,
            self.target_id,
            self.target_author_id,
            self.message_author_id,
        ]
        .into_iter()
        .flatten()
        .chain(typed(self.options))
        .chain(self.selected.into_iter().flat_map(ids_in))
        .chain(typed(self.modal_fields))
        .chain(payload.iter().flat_map(|text| ids_in(text)))
        .chain(self.audit_target_id.into_iter().flat_map(ids_in))
        .chain(self.message_content.into_iter().flat_map(ids_in))
        .chain(self.target_content.into_iter().flat_map(ids_in))
        {
            if named.len() == MAX_NAMED_MEMBERS {
                break;
            }
            if !named.contains(&id) {
                named.push(id);
            }
        }
        named
    }

    /// Value of a built-in placeholder such as `user`, `option.NAME`, `modal.ID` or `selected`.
    pub(crate) fn builtin(&self, key: &str) -> Option<String> {
        match key {
            "user" | "user.mention" => self.user_id.map(|id| format!("<@{id}>")),
            "user.name" => self.user_name.map(str::to_owned),
            "user.tag" => self.user_tag.as_deref().map(str::to_owned),
            "user.id" => self.user_id.map(|id| id.to_string()),
            "user.avatar" => self.user_avatar.as_deref().map(str::to_owned),
            "user.is_bot" => self.user_is_bot.map(|is_bot| is_bot.to_string()),
            "user.created_timestamp" => self
                .user_id
                .map(|id| discord_snowflake_timestamp(id).to_string()),
            "interaction.context" => self.interaction_context.map(str::to_owned),
            "interaction.install" => self.interaction_install.map(str::to_owned),
            "interaction.bot_in_guild" => self.bot_in_guild.map(|value| value.to_string()),
            "interaction.authorizing_guild" => self.authorizing_guild_id.map(|id| id.to_string()),
            "interaction.authorizing_user" => self.authorizing_user_id.map(|id| id.to_string()),
            "server.id" => self.guild_id.map(|id| id.to_string()),
            "channel" => self.channel_id.map(|id| format!("<#{id}>")),
            "channel.id" => self.channel_id.map(|id| id.to_string()),
            "channel.name" => self.channel_name.map(str::to_owned),
            "channel.type" => self.channel_kind.map(str::to_owned),
            "channel.topic" => self.channel_topic.map(str::to_owned),
            "channel.parent_id" => self.channel_parent_id.map(|id| id.to_string()),
            "channel.nsfw" => self.channel_nsfw.map(|nsfw| nsfw.to_string()),
            "role" => self.role_id.map(|id| format!("<@&{id}>")),
            "role.id" => self.role_id.map(|id| id.to_string()),
            "role.name" => self.role_name.map(str::to_owned),
            "message.id" => self.message_id.map(|id| id.to_string()),
            "message.content" => self.message_content.map(str::to_owned),
            "message.author" => self.message_author_id.map(|id| format!("<@{id}>")),
            "message.author.id" => self.message_author_id.map(|id| id.to_string()),
            "message.author.name" => self.message_author_name.map(str::to_owned),
            "message.author.tag" => self.message_author_tag.as_deref().map(str::to_owned),
            "message.author.avatar" => self.message_author_avatar.as_deref().map(str::to_owned),
            "message.jump_url" => self.guild_id.zip(self.channel_id).zip(self.message_id).map(
                |((guild_id, channel_id), message_id)| {
                    format!("https://discord.com/channels/{guild_id}/{channel_id}/{message_id}")
                },
            ),
            "selected" => self.selected.map(str::to_owned),
            "emoji" => self.emoji.map(str::to_owned),
            "reaction.emoji" => self.emoji.map(str::to_owned),
            "reaction.emoji.name" => self.reaction_emoji_name.map(str::to_owned),
            "reaction.emoji.id" => self.reaction_emoji_id.map(|id| id.to_string()),
            "target" | "target.mention" => self.target_mention.map(str::to_owned),
            "target.id" => self.target_id.map(|id| id.to_string()),
            "target.name" => self.target_name.map(str::to_owned),
            "target.content" => self.target_content.map(str::to_owned),
            "target.author" => self.target_author_id.map(|id| format!("<@{id}>")),
            "target.author.id" => self.target_author_id.map(|id| id.to_string()),
            "thread.name" => self.thread_name.map(str::to_owned),
            "invite.code" => self.invite_code.map(str::to_owned),
            "automod.rule_id" => self.automod_rule_id.map(|id| id.to_string()),
            "automod.keyword" => self.automod_keyword.map(str::to_owned),
            "automod.content" => self.automod_content.map(str::to_owned),
            "poll.answer_id" => self.poll_answer_id.map(|id| id.to_string()),
            "event.id" => self.scheduled_event_id.map(|id| id.to_string()),
            "event.name" => self.scheduled_event_name.map(str::to_owned),
            "event.description" => self.scheduled_event_description.map(str::to_owned),
            "audit.action" => self.audit_action.map(str::to_owned),
            "audit.target_id" => self.audit_target_id.map(str::to_owned),
            "audit.reason" => self.audit_reason.map(str::to_owned),
            "stage.topic" => self.stage_topic.map(str::to_owned),
            "voice.previous_channel" => self.voice_previous_channel_id.map(|id| format!("<#{id}>")),
            "voice.previous_channel_id" => self.voice_previous_channel_id.map(|id| id.to_string()),
            "expression.count" => self.expression_count.map(|count| count.to_string()),
            "error.message" => self.error_message.map(str::to_owned),
            "error.trigger" => self.error_trigger.map(str::to_owned),
            "webhook.name" => self.webhook_name.map(str::to_owned),
            "webhook.method" => self.webhook_method.map(str::to_owned),
            "webhook.body" => self.webhook_body.map(str::to_owned),
            "event.timestamp" => Some(
                self.now_unix
                    .unwrap_or_else(current_unix_seconds)
                    .to_string(),
            ),
            "now.unix" => Some(
                self.now_unix
                    .unwrap_or_else(current_unix_seconds)
                    .to_string(),
            ),
            _ => {
                if let Some(name) = key.strip_prefix("option.") {
                    return Some(self.option(name).unwrap_or_default().to_owned());
                }
                if let Some(id) = key.strip_prefix("modal.") {
                    return Some(self.modal_field(id).unwrap_or_default().to_owned());
                }
                if let Some(path) = key.strip_prefix("webhook.json.") {
                    if path.is_empty() || path.chars().any(char::is_whitespace) {
                        return None;
                    }
                    let rendered = self
                        .webhook_json
                        .map(|json| format_webhook_json_value(&json.lookup_path(path)))
                        .unwrap_or_default();
                    return Some(rendered);
                }
                if let Some(name) = key.strip_prefix("webhook.header.") {
                    if !is_valid_header_key(name) {
                        return None;
                    }
                    return Some(self.webhook_header(name).unwrap_or_default().to_owned());
                }
                if let Some(name) = key.strip_prefix("webhook.query.") {
                    if name.is_empty() || name.chars().any(char::is_whitespace) {
                        return None;
                    }
                    return Some(self.webhook_query(name).unwrap_or_default().to_owned());
                }
                None
            }
        }
    }

    pub(crate) fn webhook_header(&self, name: &str) -> Option<&str> {
        self.webhook_headers
            .iter()
            .find(|(header, _)| header.eq_ignore_ascii_case(name))
            .map(|(_, value)| value.as_str())
    }

    pub(crate) fn webhook_query(&self, name: &str) -> Option<&str> {
        self.webhook_query
            .iter()
            .find(|(param, _)| param == name)
            .map(|(_, value)| value.as_str())
    }

    pub(crate) fn option(&self, name: &str) -> Option<&str> {
        self.options
            .iter()
            .find(|(option, _)| option == name)
            .map(|(_, value)| value.as_str())
    }

    pub(crate) fn modal_field(&self, id: &str) -> Option<&str> {
        self.modal_fields
            .iter()
            .find(|(field, _)| field == id)
            .map(|(_, value)| value.as_str())
    }
}

pub(crate) fn discord_snowflake_timestamp(id: u64) -> i64 {
    i64::try_from(DISCORD_EPOCH_UNIX_SECONDS + (id >> 22) / 1_000).unwrap_or(i64::MAX)
}

fn is_valid_header_key(name: &str) -> bool {
    !name.is_empty()
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
}

fn format_webhook_json_value(value: &Value) -> String {
    match value {
        Value::Null(()) => String::new(),
        Value::Bool(flag) => flag.to_string(),
        Value::Number(number) => number.to_string(),
        Value::Decimal(decimal) => decimal.normalize().to_string(),
        Value::Text(text) => text.clone(),
        Value::List(_) | Value::Object(_) => value.to_string(),
    }
}

/// Replace `{placeholders}` that `lookup` knows, leave the others untouched,
/// and cut the result to Discord's message limit.
#[cfg(test)]
pub(crate) fn render(template: &str, lookup: impl Fn(&str) -> Option<String>) -> String {
    render_max(template, MAX_MESSAGE_LEN, lookup)
}

/// Replace `{placeholders}` that `lookup` knows, leave the others untouched,
/// and cut the result to `max_chars` characters.
pub(crate) fn render_max(
    template: &str,
    max_chars: usize,
    lookup: impl Fn(&str) -> Option<String>,
) -> String {
    let mut output = String::with_capacity(template.len());
    let mut rest = template;

    while let Some(start) = rest.find('{') {
        output.push_str(&rest[..start]);
        let after = &rest[start + 1..];
        let replacement = after
            .find(['}', '{'])
            .filter(|&end| after.as_bytes()[end] == b'}')
            .and_then(|end| lookup(&after[..end]).map(|value| (value, end)));

        if let Some((value, end)) = replacement {
            output.push_str(&value);
            rest = &after[end + 1..];
        } else {
            output.push('{');
            rest = after;
        }
    }
    output.push_str(rest);

    match output.char_indices().nth(max_chars) {
        Some((cut, _)) => output[..cut].to_owned(),
        None => output,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn context(options: &[(String, String)]) -> Context<'_> {
        Context {
            user_id: Some(42),
            user_name: Some("ada"),
            roles: &[],
            guild_id: Some(7),
            channel_id: Some(9),
            message_id: Some(11),
            options,
            ..Context::default()
        }
    }

    #[test]
    fn renders_known_placeholders() {
        let options = [("who".to_owned(), "world".to_owned())];
        let modal_fields = [("reason".to_owned(), "because".to_owned())];
        let mut ctx = context(&options);
        ctx.selected = Some("blue");
        ctx.emoji = Some("👍");
        ctx.modal_fields = &modal_fields;
        ctx.target_id = Some(99);
        ctx.target_mention = Some("<@99>");
        assert_eq!(
            render(
                "Hi {user} ({user.name}) in {channel} on {message.id} ({message.jump_url}), hello {option.who}! Picked {selected} {emoji} [{modal.reason}] -> {target}",
                |key| ctx.builtin(key)
            ),
            "Hi <@42> (ada) in <#9> on 11 (https://discord.com/channels/7/9/11), hello world! Picked blue 👍 [because] -> <@99>"
        );
    }

    #[test]
    fn every_listed_placeholder_exists() {
        let text = Some("text");
        let context = Context {
            user_id: Some(1),
            user_name: text,
            user_tag: Some(Cow::Borrowed("tag")),
            user_avatar: Some(Cow::Borrowed("avatar")),
            user_is_bot: Some(false),
            interaction_context: text,
            interaction_install: text,
            bot_in_guild: Some(true),
            authorizing_guild_id: Some(1),
            authorizing_user_id: Some(1),
            guild_id: Some(1),
            channel_id: Some(1),
            channel_kind: text,
            channel_topic: text,
            channel_parent_id: Some(1),
            channel_nsfw: Some(false),
            channel_name: text,
            message_id: Some(1),
            message_content: text,
            message_author_id: Some(1),
            message_author_name: text,
            message_author_tag: Some(Cow::Borrowed("tag")),
            message_author_avatar: Some(Cow::Borrowed("avatar")),
            selected: text,
            emoji: text,
            reaction_emoji_name: text,
            reaction_emoji_id: Some(1),
            target_id: Some(1),
            target_mention: text,
            target_name: text,
            target_content: text,
            target_author_id: Some(1),
            role_id: Some(1),
            role_name: text,
            thread_name: text,
            invite_code: text,
            automod_rule_id: Some(1),
            automod_keyword: text,
            automod_content: text,
            poll_answer_id: Some(1),
            scheduled_event_id: Some(1),
            scheduled_event_name: text,
            scheduled_event_description: text,
            audit_action: text,
            audit_target_id: text,
            audit_reason: text,
            stage_topic: text,
            voice_previous_channel_id: Some(1),
            expression_count: Some(1),
            error_message: text,
            error_trigger: text,
            webhook_name: text,
            webhook_method: text,
            webhook_body: text,
            ..Context::default()
        };
        for name in PLACEHOLDERS.iter().flat_map(|(_, names)| *names) {
            assert!(context.builtin(name).is_some(), "{name}");
        }
    }

    #[test]
    fn keeps_unknown_and_unbalanced_braces() {
        let ctx = context(&[]);
        let lookup = |key: &str| ctx.builtin(key);
        assert_eq!(render("{nope} {user", lookup), "{nope} {user");
        assert_eq!(render("{{user}}", lookup), "{<@42>}");
        assert_eq!(render("{option.missing}|{modal.missing}|", lookup), "||");
    }

    #[test]
    fn renders_the_event_timestamp() {
        let mut ctx = context(&[]);
        ctx.now_unix = Some(1_735_689_600);
        assert_eq!(
            render("{event.timestamp}", |key| ctx.builtin(key)),
            "1735689600"
        );
    }

    #[test]
    fn renders_interaction_installation_context() {
        let mut ctx = context(&[]);
        ctx.interaction_context = Some("private_channel");
        ctx.interaction_install = Some("user_install");
        ctx.bot_in_guild = Some(false);
        ctx.authorizing_user_id = Some(42);
        assert_eq!(
            render(
                "{interaction.context}|{interaction.install}|{interaction.bot_in_guild}|{interaction.authorizing_user}",
                |key| ctx.builtin(key),
            ),
            "private_channel|user_install|false|42"
        );
    }

    #[test]
    fn renders_reaction_emoji_context() {
        let mut ctx = context(&[]);
        ctx.emoji = Some("<a:wave:123>");
        ctx.reaction_emoji_name = Some("wave");
        ctx.reaction_emoji_id = Some(123);
        assert_eq!(
            render(
                "{reaction.emoji}|{reaction.emoji.name}|{reaction.emoji.id}",
                |key| { ctx.builtin(key) }
            ),
            "<a:wave:123>|wave|123"
        );
    }

    #[test]
    fn renders_user_bot_state_and_creation_timestamp() {
        let mut ctx = context(&[]);
        ctx.user_id = Some(4_194_304_000);
        ctx.user_is_bot = Some(true);
        assert_eq!(
            render("{user.is_bot}|{user.created_timestamp}", |key| ctx
                .builtin(key)),
            "true|1420070401"
        );
    }

    #[test]
    fn renders_the_user_avatar_url() {
        let mut ctx = context(&[]);
        ctx.user_avatar = Some(Cow::Borrowed(
            "https://cdn.discordapp.com/embed/avatars/0.png",
        ));
        assert_eq!(
            render("{user.avatar}", |key| ctx.builtin(key)),
            "https://cdn.discordapp.com/embed/avatars/0.png"
        );
    }

    #[test]
    fn renders_the_user_tag() {
        let mut ctx = context(&[]);
        ctx.user_tag = Some(Cow::Borrowed("ada#0042"));
        assert_eq!(render("{user.tag}", |key| ctx.builtin(key)), "ada#0042");
    }

    #[test]
    fn renders_current_channel_metadata() {
        let mut ctx = context(&[]);
        ctx.channel_kind = Some("GuildForum");
        ctx.channel_topic = Some("Project updates");
        ctx.channel_parent_id = Some(17);
        ctx.channel_nsfw = Some(true);
        assert_eq!(
            render(
                "{channel.type}|{channel.topic}|{channel.parent_id}|{channel.nsfw}",
                |key| ctx.builtin(key),
            ),
            "GuildForum|Project updates|17|true"
        );
    }

    #[test]
    fn renders_the_source_message_author() {
        let mut ctx = context(&[]);
        ctx.message_author_id = Some(77);
        ctx.message_author_name = Some("ada");
        ctx.message_author_tag = Some(Cow::Borrowed("ada#0042"));
        ctx.message_author_avatar =
            Some(Cow::Borrowed("https://cdn.discordapp.com/avatars/77/a.png"));
        assert_eq!(
            render(
                "{message.author}|{message.author.id}|{message.author.name}|{message.author.tag}|{message.author.avatar}",
                |key| ctx.builtin(key),
            ),
            "<@77>|77|ada|ada#0042|https://cdn.discordapp.com/avatars/77/a.png"
        );
    }

    #[test]
    fn truncates_to_the_message_limit() {
        let long = "é".repeat(MAX_MESSAGE_LEN + 10);
        assert_eq!(render(&long, |_| None).chars().count(), MAX_MESSAGE_LEN);
    }
}
