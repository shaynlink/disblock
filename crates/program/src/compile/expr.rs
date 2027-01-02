//! Type checking of expressions into `Calc`.

use crate::model::{Expr, Scope, TextReplacement};
use crate::template::MAX_MESSAGE_LEN;

use super::messages::check_component_id;
use super::parse::parse_id;
use super::{
    Calc, Checker, MAX_EXPR_DEPTH, MAX_RANDOM_CHOICE_ITEMS, MAX_TEXT_REPLACEMENTS, StepError,
    TriggerKind, check_separator,
};

impl Checker<'_> {
    pub(super) fn in_expr<T>(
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

    /// A member whose warnings the program reads or changes, on the server of the event.
    pub(super) fn warned_member(
        &mut self,
        action: &'static str,
        member_id: &str,
    ) -> Result<String, StepError> {
        if !self.trigger.has_guild() {
            return Err(StepError::NotAvailable {
                action,
                trigger: self.trigger.name(),
            });
        }
        self.warnings = true;
        self.warned_members.extend(parse_id(member_id.trim()).ok());
        self.member_id(member_id)
    }

    pub(super) fn expr(&mut self, expr: &Expr, depth: usize) -> Result<Calc, StepError> {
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
            Expr::WarningCount { member_id } => {
                Calc::WarningCount(self.warned_member("warning count", member_id)?)
            }
            Expr::Warnings { member_id, format } => {
                Calc::Warnings(self.warned_member("warnings", member_id)?, *format)
            }
            Expr::Option { name } => {
                if !matches!(
                    self.trigger,
                    TriggerKind::Slash
                        | TriggerKind::SlashWithoutGuild
                        | TriggerKind::SlashSubcommand
                        | TriggerKind::Autocomplete
                        | TriggerKind::AutocompleteWithoutGuild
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
                    TriggerKind::RssItem
                        | TriggerKind::CustomEvent
                        | TriggerKind::SubflowStandalone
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
            Expr::TextReplaceMany { text, replacements } => {
                if !(1..=MAX_TEXT_REPLACEMENTS).contains(&replacements.len()) {
                    return Err(StepError::InvalidReplacements);
                }
                Calc::TextReplaceMany(
                    self.boxed(0, text, next)?,
                    replacements
                        .iter()
                        .enumerate()
                        .map(|(index, TextReplacement { from, to })| {
                            Ok((
                                *self.boxed(1 + 2 * index, from, next)?,
                                *self.boxed(2 + 2 * index, to, next)?,
                            ))
                        })
                        .collect::<Result<_, StepError>>()?,
                )
            }
            Expr::TextEncode { base, value } => {
                Calc::TextEncode(*base, self.boxed(0, value, next)?)
            }
            Expr::TextDecode { base, value } => {
                Calc::TextDecode(*base, self.boxed(0, value, next)?)
            }
            Expr::TextHash { algorithm, value } => {
                Calc::TextHash(*algorithm, self.boxed(0, value, next)?)
            }
            Expr::TextHmac {
                algorithm,
                encoding,
                value,
                key,
            } => Calc::TextHmac {
                algorithm: *algorithm,
                encoding: *encoding,
                value: self.boxed(0, value, next)?,
                key: self.boxed(1, key, next)?,
            },
            Expr::TextBetween { text, start, end } => Calc::TextBetween {
                text: self.boxed(0, text, next)?,
                start: self.boxed(1, start, next)?,
                end: self.boxed(2, end, next)?,
            },
            Expr::UrlPart { part, value } => Calc::UrlPart(*part, self.boxed(0, value, next)?),
            Expr::UrlParameter { value, name } => {
                Calc::UrlParameter(self.boxed(0, value, next)?, self.boxed(1, name, next)?)
            }
            Expr::NumberBase { value, from, to } => Calc::NumberBase {
                value: self.boxed(0, value, next)?,
                from: self.boxed(1, from, next)?,
                to: self.boxed(2, to, next)?,
            },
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
            Expr::XmlParse { value } => Calc::XmlParse(self.boxed(0, value, next)?),
            Expr::XmlStringify { value } => Calc::XmlStringify(self.boxed(0, value, next)?),
            Expr::RssParse { value } => Calc::RssParse(self.boxed(0, value, next)?),
            Expr::RssField { path } => {
                if !matches!(
                    self.trigger,
                    TriggerKind::RssItem | TriggerKind::SubflowStandalone
                ) {
                    return Err(StepError::NotAvailable {
                        action: "RSS item field",
                        trigger: self.trigger.name(),
                    });
                }
                Calc::RssField(match path {
                    crate::FeedField::Title => "title",
                    crate::FeedField::Link => "link",
                    crate::FeedField::Description => "description",
                    crate::FeedField::Published => "published",
                    crate::FeedField::Author => "author",
                    crate::FeedField::Id => "id",
                    crate::FeedField::Feed => "feed",
                })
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

    pub(super) fn boxed(
        &mut self,
        slot: usize,
        expr: &Expr,
        depth: usize,
    ) -> Result<Box<Calc>, StepError> {
        self.in_expr(slot, |this| this.expr(expr, depth))
            .map(Box::new)
    }
}
