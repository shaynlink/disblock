//! Runs that stop on a question and go on from the click that answers it, maybe in
//! another process: what is kept in between, and how the run starts again.

use std::borrow::Cow;
use std::collections::{BTreeMap, HashMap};

use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};

use crate::template::Context;
use crate::value::Value;

/// What a run that asked for a confirmation needs to go on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PausedRun {
    /// Names the branches to choose from: a program that no longer has these exact
    /// branches in the same handler cannot go on with this run.
    pub(crate) confirmation: String,
    locals: BTreeMap<String, ExactValue>,
    pub(crate) cooldown_remaining: i64,
    pub(crate) cooldown_until: i64,
    context: SavedContext,
}

impl PausedRun {
    pub(crate) fn new(
        confirmation: String,
        locals: &HashMap<String, Value>,
        (cooldown_remaining, cooldown_until): (i64, i64),
        context: &Context<'_>,
    ) -> Self {
        Self {
            confirmation,
            locals: locals
                .iter()
                .map(|(name, value)| (name.clone(), ExactValue::from(value)))
                .collect(),
            cooldown_remaining,
            cooldown_until,
            context: SavedContext::from(context),
        }
    }

    pub(crate) fn locals(&self) -> HashMap<String, Value> {
        self.locals
            .iter()
            .map(|(name, value)| (name.clone(), Value::from(value)))
            .collect()
    }

    /// The event that started the run. Its roles and permissions, which may have
    /// changed since, are left for the caller to fill in from the click.
    #[must_use]
    pub fn context(&self) -> Context<'_> {
        self.context.borrow()
    }
}

/// A [`Value`] that is read back as it was written. The JSON of a value itself is the
/// one people see, where the text `007` and the number 7 can be mistaken.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum ExactValue {
    Null,
    Bool(bool),
    Number(i64),
    Decimal(Decimal),
    Text(String),
    List(Vec<Self>),
    Object(BTreeMap<String, Self>),
}

impl From<&Value> for ExactValue {
    fn from(value: &Value) -> Self {
        match value {
            Value::Null(()) => Self::Null,
            Value::Bool(value) => Self::Bool(*value),
            Value::Number(number) => Self::Number(*number),
            Value::Decimal(number) => Self::Decimal(*number),
            Value::Text(text) => Self::Text(text.clone()),
            Value::List(items) => Self::List(items.iter().map(Self::from).collect()),
            Value::Object(entries) => Self::Object(
                entries
                    .iter()
                    .map(|(key, value)| (key.clone(), Self::from(value)))
                    .collect(),
            ),
        }
    }
}

impl From<&ExactValue> for Value {
    fn from(value: &ExactValue) -> Self {
        match value {
            ExactValue::Null => Self::Null(()),
            ExactValue::Bool(value) => Self::Bool(*value),
            ExactValue::Number(number) => Self::Number(*number),
            ExactValue::Decimal(number) => Self::Decimal(*number),
            ExactValue::Text(text) => Self::Text(text.clone()),
            ExactValue::List(items) => Self::List(items.iter().map(Self::from).collect()),
            ExactValue::Object(entries) => Self::Object(
                entries
                    .iter()
                    .map(|(key, value)| (key.clone(), Self::from(value)))
                    .collect(),
            ),
        }
    }
}

/// The fields of a [`Context`] that interactions fill in, except the roles and
/// permissions of the member.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
struct SavedContext {
    user_id: Option<u64>,
    user_name: Option<String>,
    user_tag: Option<String>,
    user_avatar: Option<String>,
    user_is_bot: Option<bool>,
    member_joined_at: Option<i64>,
    interaction_context: Option<String>,
    interaction_install: Option<String>,
    bot_in_guild: Option<bool>,
    authorizing_guild_id: Option<u64>,
    authorizing_user_id: Option<u64>,
    guild_id: Option<u64>,
    channel_id: Option<u64>,
    channel_name: Option<String>,
    channel_kind: Option<String>,
    channel_topic: Option<String>,
    channel_parent_id: Option<u64>,
    channel_nsfw: Option<bool>,
    message_id: Option<u64>,
    options: Vec<(String, String)>,
    selected: Option<String>,
    modal_fields: Vec<(String, String)>,
    target_id: Option<u64>,
    target_mention: Option<String>,
    target_name: Option<String>,
    target_content: Option<String>,
    target_author_id: Option<u64>,
    message_content: Option<String>,
    message_author_id: Option<u64>,
    message_author_name: Option<String>,
    message_author_tag: Option<String>,
    message_author_avatar: Option<String>,
    message_attachment_urls: Vec<String>,
    message_embeds: Vec<BTreeMap<String, Value>>,
}

impl From<&Context<'_>> for SavedContext {
    fn from(context: &Context<'_>) -> Self {
        let owned = |text: Option<&str>| text.map(str::to_owned);
        Self {
            user_id: context.user_id,
            user_name: owned(context.user_name),
            user_tag: owned(context.user_tag.as_deref()),
            user_avatar: owned(context.user_avatar.as_deref()),
            user_is_bot: context.user_is_bot,
            member_joined_at: context.member_joined_at,
            interaction_context: owned(context.interaction_context),
            interaction_install: owned(context.interaction_install),
            bot_in_guild: context.bot_in_guild,
            authorizing_guild_id: context.authorizing_guild_id,
            authorizing_user_id: context.authorizing_user_id,
            guild_id: context.guild_id,
            channel_id: context.channel_id,
            channel_name: owned(context.channel_name),
            channel_kind: owned(context.channel_kind),
            channel_topic: owned(context.channel_topic),
            channel_parent_id: context.channel_parent_id,
            channel_nsfw: context.channel_nsfw,
            message_id: context.message_id,
            options: context.options.to_vec(),
            selected: owned(context.selected),
            modal_fields: context.modal_fields.to_vec(),
            target_id: context.target_id,
            target_mention: owned(context.target_mention),
            target_name: owned(context.target_name),
            target_content: owned(context.target_content),
            target_author_id: context.target_author_id,
            message_content: owned(context.message_content),
            message_author_id: context.message_author_id,
            message_author_name: owned(context.message_author_name),
            message_author_tag: owned(context.message_author_tag.as_deref()),
            message_author_avatar: owned(context.message_author_avatar.as_deref()),
            message_attachment_urls: context.message_attachment_urls.to_vec(),
            message_embeds: context.message_embeds.to_vec(),
        }
    }
}

impl SavedContext {
    fn borrow(&self) -> Context<'_> {
        Context {
            user_id: self.user_id,
            user_name: self.user_name.as_deref(),
            user_tag: self.user_tag.as_deref().map(Cow::Borrowed),
            user_avatar: self.user_avatar.as_deref().map(Cow::Borrowed),
            user_is_bot: self.user_is_bot,
            member_joined_at: self.member_joined_at,
            interaction_context: self.interaction_context.as_deref(),
            interaction_install: self.interaction_install.as_deref(),
            bot_in_guild: self.bot_in_guild,
            authorizing_guild_id: self.authorizing_guild_id,
            authorizing_user_id: self.authorizing_user_id,
            guild_id: self.guild_id,
            channel_id: self.channel_id,
            channel_name: self.channel_name.as_deref(),
            channel_kind: self.channel_kind.as_deref(),
            channel_topic: self.channel_topic.as_deref(),
            channel_parent_id: self.channel_parent_id,
            channel_nsfw: self.channel_nsfw,
            message_id: self.message_id,
            options: &self.options,
            selected: self.selected.as_deref(),
            modal_fields: &self.modal_fields,
            target_id: self.target_id,
            target_mention: self.target_mention.as_deref(),
            target_name: self.target_name.as_deref(),
            target_content: self.target_content.as_deref(),
            target_author_id: self.target_author_id,
            message_content: self.message_content.as_deref(),
            message_author_id: self.message_author_id,
            message_author_name: self.message_author_name.as_deref(),
            message_author_tag: self.message_author_tag.as_deref().map(Cow::Borrowed),
            message_author_avatar: self.message_author_avatar.as_deref().map(Cow::Borrowed),
            message_attachment_urls: &self.message_attachment_urls,
            message_embeds: &self.message_embeds,
            ..Context::default()
        }
    }
}
