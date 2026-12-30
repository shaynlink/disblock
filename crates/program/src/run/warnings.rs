//! Warnings of members: read from what was loaded, changed in memory, saved with the run.

use std::collections::BTreeMap;

use crate::compile::MAX_WARNINGS_PER_MEMBER;
use crate::model::WarningFormat;
use crate::template::current_unix_seconds;
use crate::value::Value;

use super::values::number;
use super::{Random, RunError, Runner, SavedVariables};

/// One warning of a member on a server.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Warning {
    /// Names the warning among those of the member, from 1.
    pub number: u32,
    /// Who gave it. `None` when the bot did, because of what the member did.
    pub moderator_id: Option<u64>,
    pub reason: Option<String>,
    /// Unix timestamp.
    pub created_at: i64,
}

/// What a run changed in the warnings of one member: `removed` goes first, as a number
/// can be given again.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WarningWrite {
    pub member_id: u64,
    pub removed: Vec<u32>,
    pub added: Vec<Warning>,
}

impl Warning {
    /// `**#3** · <t:1767052800:d> · <@123> · the reason`
    fn line(&self) -> String {
        let mut line = format!("**#{}** · <t:{}:d>", self.number, self.created_at);
        if let Some(moderator) = self.moderator_id {
            line.push_str(&format!(" · <@{moderator}>"));
        }
        if let Some(reason) = &self.reason {
            line.push_str(" · ");
            line.push_str(&reason.split_whitespace().collect::<Vec<_>>().join(" "));
        }
        line
    }

    fn details(&self) -> Value {
        Value::Object(BTreeMap::from([
            ("number".to_owned(), Value::Number(self.number.into())),
            (
                "reason".to_owned(),
                Value::Text(self.reason.clone().unwrap_or_default()),
            ),
            (
                "moderator_id".to_owned(),
                self.moderator_id
                    .map_or(Value::Null(()), |id| Value::Text(id.to_string())),
            ),
            ("timestamp".to_owned(), Value::Number(self.created_at)),
        ]))
    }
}

impl SavedVariables {
    /// Bring the loaded warnings up to date with what a run changed.
    pub(super) fn apply_warnings(&mut self, writes: &[WarningWrite]) {
        for write in writes {
            let warnings = self.warnings.entry(write.member_id).or_default();
            warnings.retain(|warning| !write.removed.contains(&warning.number));
            warnings.extend(write.added.iter().cloned());
        }
    }
}

impl<R: Random> Runner<'_, R> {
    /// The member that `template` names, and their warnings so far in this run.
    pub(super) fn warnings(&self, template: &str) -> Result<(u64, &[Warning]), RunError> {
        if self.context.guild_id.is_none() {
            return Err(RunError::WarningsWithoutServer);
        }
        let member_id = self.member_id(template)?;
        self.changed_warnings
            .get(&member_id)
            .or_else(|| self.saved.warnings.get(&member_id))
            .map(|warnings| (member_id, warnings.as_slice()))
            .ok_or(RunError::WarnedMemberNotNamed)
    }

    pub(super) fn warning_list(
        &mut self,
        template: &str,
        format: WarningFormat,
    ) -> Result<Value, RunError> {
        let (_, warnings) = self.warnings(template)?;
        let list: Vec<Value> = warnings
            .iter()
            .map(|warning| match format {
                WarningFormat::Lines => Value::Text(warning.line()),
                WarningFormat::Details => warning.details(),
            })
            .collect();
        let list = Value::List(list);
        self.spend_storage(&list)?;
        Ok(list)
    }

    pub(super) fn warn_member(
        &mut self,
        template: &str,
        reason: Option<&str>,
    ) -> Result<(), RunError> {
        let (member_id, warnings) = self.warnings(template)?;
        if warnings.len() >= MAX_WARNINGS_PER_MEMBER {
            return Err(RunError::TooManyWarnings);
        }
        let mut warnings = warnings.to_vec();
        warnings.push(Warning {
            number: warnings
                .last()
                .map_or(0, |last| last.number)
                .checked_add(1)
                .ok_or(RunError::Overflow)?,
            // The author of a message that breaks a rule does not warn themselves.
            moderator_id: self.context.user_id.filter(|id| *id != member_id),
            // PostgreSQL refuses this character.
            reason: self
                .render_optional(reason, 512)
                .map(|reason| reason.replace('\0', "")),
            created_at: self.context.now_unix.unwrap_or_else(current_unix_seconds),
        });
        self.change_warnings(member_id, warnings)
    }

    pub(super) fn remove_warning(
        &mut self,
        template: &str,
        wanted: &Value,
    ) -> Result<(), RunError> {
        let wanted = number(wanted)?;
        let (member_id, warnings) = self.warnings(template)?;
        let kept: Vec<Warning> = warnings
            .iter()
            .filter(|warning| i64::from(warning.number) != wanted)
            .cloned()
            .collect();
        if kept.len() == warnings.len() {
            return Err(RunError::UnknownWarning(wanted));
        }
        self.change_warnings(member_id, kept)
    }

    pub(super) fn clear_warnings(&mut self, template: &str) -> Result<(), RunError> {
        let (member_id, _) = self.warnings(template)?;
        self.change_warnings(member_id, Vec::new())
    }

    /// The whole list is copied at each change: a loop pays for it.
    fn change_warnings(&mut self, member_id: u64, warnings: Vec<Warning>) -> Result<(), RunError> {
        self.spend(warnings.len())?;
        self.changed_warnings.insert(member_id, warnings);
        Ok(())
    }

    /// What this run changed, compared with what was loaded.
    pub(super) fn warning_writes(&self) -> Vec<WarningWrite> {
        self.changed_warnings
            .iter()
            .filter_map(|(member_id, after)| {
                let before = self
                    .saved
                    .warnings
                    .get(member_id)
                    .map_or(&[][..], Vec::as_slice);
                let removed: Vec<u32> = before
                    .iter()
                    .filter(|warning| !after.contains(warning))
                    .map(|warning| warning.number)
                    .collect();
                let added: Vec<Warning> = after
                    .iter()
                    .filter(|warning| !before.contains(warning))
                    .cloned()
                    .collect();
                (!removed.is_empty() || !added.is_empty()).then_some(WarningWrite {
                    member_id: *member_id,
                    removed,
                    added,
                })
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{Value as Json, json};

    use super::*;
    use crate::compile::CompiledProgram;
    use crate::model::Program;
    use crate::run::{Effect, Event, EventKind, Execution};
    use crate::template::Context;

    const MODERATOR: u64 = 111_111_111_111_111_111;
    const MEMBER: u64 = 222_222_222_222_222_222;
    const NOW: i64 = 1_767_052_800;

    struct Lowest;

    impl Random for Lowest {
        fn between(&mut self, min: i64, _max: i64) -> i64 {
            min
        }
    }

    fn compile(handlers: &Json) -> CompiledProgram {
        serde_json::from_value::<Program>(json!({ "handlers": handlers }))
            .expect("program")
            .compile()
            .expect("compiles")
    }

    fn on_message(actions: &Json) -> Json {
        json!({"trigger": {"type": "message_create"}, "actions": actions})
    }

    fn warnings(count: u32) -> Vec<Warning> {
        (1..=count)
            .map(|number| Warning {
                number,
                moderator_id: Some(MODERATOR),
                reason: Some(format!("reason {number}")),
                created_at: NOW,
            })
            .collect()
    }

    /// What the runtime would load for this event, when the member already has `count`.
    fn loaded(program: &CompiledProgram, context: &Context<'_>, count: u32) -> SavedVariables {
        SavedVariables {
            warnings: program
                .members_to_load(context, None)
                .into_iter()
                .map(|id| {
                    (
                        id,
                        if id == MEMBER {
                            warnings(count)
                        } else {
                            Vec::new()
                        },
                    )
                })
                .collect(),
            ..SavedVariables::default()
        }
    }

    /// A moderator writes `text`.
    fn message(text: &str) -> Context<'_> {
        Context {
            user_id: Some(MODERATOR),
            guild_id: Some(7),
            message_content: Some(text),
            now_unix: Some(NOW),
            ..Context::default()
        }
    }

    fn run(handlers: &Json, context: Context<'_>, count: u32) -> Vec<Execution> {
        let program = compile(handlers);
        assert!(program.uses_warnings());
        assert_eq!(program.saved_variable_count(), 0, "plans do not cap them");
        let saved = loaded(&program, &context, count);
        let event = Event {
            kind: EventKind::Message {
                content: context.message_content.unwrap_or_default(),
            },
            context,
        };
        program.handle(&event, &saved, &mut Lowest)
    }

    /// Run `actions` when a moderator mentions the member, who already has `count`.
    fn run_one(actions: &Json, count: u32) -> Execution {
        let text = format!("!warn <@{MEMBER}>");
        run(&json!([on_message(actions)]), message(&text), count)
            .pop()
            .expect("matched")
    }

    fn sent(execution: &Execution) -> Vec<String> {
        execution
            .effects
            .iter()
            .filter_map(|effect| match effect {
                Effect::SendMessage { message, .. } => message.content.clone(),
                _ => None,
            })
            .collect()
    }

    fn say(value: &Json) -> Json {
        json!([
            {"type": "set_variable", "scope": "local", "name": "said", "value": value},
            {"type": "send_message", "channel_id": "333333333333333333", "content": "{var:said}"},
        ])
    }

    fn count() -> Json {
        json!({"type": "warning_count", "member_id": MEMBER.to_string()})
    }

    fn joined(blocks: &[Json]) -> Json {
        blocks
            .iter()
            .flat_map(|block| block.as_array().cloned().unwrap_or(vec![block.clone()]))
            .collect()
    }

    fn warn(reason: &str) -> Json {
        json!({"type": "warn_member", "member_id": MEMBER.to_string(), "reason": reason})
    }

    #[test]
    fn a_run_counts_the_warning_it_gives() {
        let execution = run_one(
            &json!([
                warn("spam"),
                {"type": "if",
                 "condition": {"type": "compare", "op": "equal", "left": count(),
                               "right": {"type": "number", "value": 3}},
                 "then": [{"type": "kick", "member_id": MEMBER.to_string()}], "else": []},
            ]),
            2,
        );
        assert_eq!(execution.error, None);
        assert!(matches!(
            execution.effects[..],
            [Effect::Kick {
                member_id: MEMBER,
                ..
            }]
        ));
        assert_eq!(
            execution.warnings,
            [WarningWrite {
                member_id: MEMBER,
                removed: Vec::new(),
                added: vec![Warning {
                    number: 3,
                    moderator_id: Some(MODERATOR),
                    reason: Some("spam".to_owned()),
                    created_at: NOW,
                }],
            }]
        );
    }

    #[test]
    fn two_handlers_of_one_event_give_different_numbers() {
        let text = format!("<@{MEMBER}>");
        let handler = on_message(&joined(&[warn("twice"), say(&count())]));
        let executions = run(&json!([handler, handler]), message(&text), 1);
        let numbers: Vec<u32> = executions
            .iter()
            .flat_map(|execution| &execution.warnings[0].added)
            .map(|warning| warning.number)
            .collect();
        assert_eq!(numbers, [2, 3]);
        assert_eq!(sent(&executions[0]), ["2"]);
        assert_eq!(sent(&executions[1]), ["3"]);
    }

    #[test]
    fn lists_warnings_as_lines_or_details() {
        let list = |format: &str| json!({"type": "warnings", "member_id": MEMBER.to_string(), "format": format});
        let execution = run_one(
            &joined(&[
                warn(" several \n lines "),
                say(&json!({"type": "join_list", "list": list("lines"), "separator": "\n"})),
                json!({"type": "for_each_value", "list": list("details"), "item_var": "item",
                       "index_var": "position", "do": [
                    {"type": "send_message", "channel_id": "333333333333333333",
                     "content": "{var:item}"}]}),
            ]),
            1,
        );
        assert_eq!(execution.error, None);
        let said = sent(&execution);
        assert_eq!(
            said[0],
            format!(
                "**#1** · <t:{NOW}:d> · <@{MODERATOR}> · reason 1\n\
                 **#2** · <t:{NOW}:d> · <@{MODERATOR}> · several lines"
            )
        );
        let details: Json = serde_json::from_str(&said[1]).expect("an object");
        assert_eq!(
            details,
            json!({"number": 1, "reason": "reason 1", "timestamp": NOW,
                   "moderator_id": MODERATOR.to_string()})
        );
    }

    #[test]
    fn erases_one_or_every_warning() {
        let erase = |number: i64| {
            json!({"type": "remove_warning", "member_id": MEMBER.to_string(),
                   "number": {"type": "number", "value": number}})
        };
        let one = run_one(&joined(&[erase(2), say(&count())]), 3);
        assert_eq!(sent(&one), ["2"]);
        assert_eq!(one.warnings[0].removed, [2]);

        let missing = run_one(&json!([erase(9)]), 3);
        assert_eq!(missing.error, Some(RunError::UnknownWarning(9)));
        assert!(missing.warnings.is_empty());

        let all = json!({"type": "clear_warnings", "member_id": MEMBER.to_string()});
        let replaced = run_one(&json!([all, warn("new")]), 2);
        assert_eq!(replaced.warnings[0].removed, [1, 2]);
        assert_eq!(replaced.warnings[0].added[0].number, 1);
    }

    #[test]
    fn a_failed_transaction_gives_no_warning() {
        let execution = run_one(
            &joined(&[
                json!({"type": "try_catch", "error_var": "why",
                       "try": [{"type": "transaction", "actions": [
                           warn("lost"),
                           {"type": "remove_warning", "member_id": MEMBER.to_string(),
                            "number": {"type": "number", "value": 50}},
                       ]}],
                       "catch": []}),
                say(&count()),
            ]),
            1,
        );
        assert_eq!(execution.error, None);
        assert_eq!(sent(&execution), ["1"]);
        assert!(execution.warnings.is_empty());
    }

    #[test]
    fn refuses_a_member_the_event_does_not_name_and_a_list_without_end() {
        let handlers = json!([on_message(&json!([
            {"type": "warn_member", "member_id": "{message.content}"}
        ]))]);
        let program = compile(&handlers);
        let text = MEMBER.to_string();
        let event = Event {
            kind: EventKind::Message { content: &text },
            context: message(&text),
        };
        let refused = program.handle(&event, &SavedVariables::default(), &mut Lowest);
        assert_eq!(refused[0].error, Some(RunError::WarnedMemberNotNamed));

        let full = run_one(&json!([warn("one more")]), 100);
        assert_eq!(full.error, Some(RunError::TooManyWarnings));
    }

    #[test]
    fn a_member_warned_for_their_own_message_has_no_moderator() {
        let context = Context {
            user_id: Some(MEMBER),
            ..message("bad word")
        };
        let handlers = json!([on_message(&json!([
            {"type": "warn_member", "member_id": "{user.id}"}
        ]))]);
        let executions = run(&handlers, context, 0);
        let added = &executions[0].warnings[0].added[0];
        assert_eq!((added.moderator_id, added.reason.as_deref()), (None, None));
    }

    #[test]
    fn loads_the_members_that_are_typed_chosen_or_set_in_a_block() {
        let program = compile(&json!([on_message(&json!([warn("")]))]));
        let options = [("who".to_owned(), "444444444444444444".to_owned())];
        let fields = [(
            "why".to_owned(),
            "see <@!555555555555555555>, not 12".to_owned(),
        )];
        let payload = Value::Object(BTreeMap::from([(
            "member".to_owned(),
            Value::Text("777777777777777777".to_owned()),
        )]));
        let context = Context {
            user_id: Some(MODERATOR),
            target_id: Some(MODERATOR),
            options: &options,
            selected: Some("666666666666666666,444444444444444444"),
            modal_fields: &fields,
            ..Context::default()
        };
        assert_eq!(
            program.members_to_load(&context, Some(&payload)),
            [
                MODERATOR,
                444_444_444_444_444_444,
                666_666_666_666_666_666,
                555_555_555_555_555_555,
                777_777_777_777_777_777,
                MEMBER,
            ]
        );
        let unused = compile(&json!([on_message(&json!([
            {"type": "kick", "member_id": MEMBER.to_string()}
        ]))]));
        assert!(unused.members_to_load(&context, None).is_empty());
    }

    #[test]
    fn warnings_need_a_server_and_can_only_be_read_while_typing() {
        let refused = |handlers: Json| {
            serde_json::from_value::<Program>(json!({ "handlers": handlers }))
                .expect("program")
                .compile()
                .expect_err("refused")
                .to_string()
        };
        let schedule = json!({"type": "schedule", "interval": 1, "unit": "hours"});
        for actions in [json!([warn("")]), say(&count())] {
            let error = refused(json!([{"trigger": schedule, "actions": actions}]));
            assert!(error.contains("cannot be used with"), "{error}");
        }
        let command = json!({"trigger": {"type": "slash_command", "name": "unwarn",
            "description": "Unwarn", "options": [
                {"name": "number", "description": "Which", "kind": "string"}]},
            "actions": [{"type": "reply", "content": "ok"}]});
        let typing = |actions: Json| {
            json!({"trigger": {"type": "autocomplete", "command": "unwarn", "option": "number"},
                   "actions": actions})
        };
        refused(json!([command, typing(json!([warn("")]))]));
        let list = json!({"type": "warnings", "member_id": "{user.id}", "format": "lines"});
        compile(&json!([
            command,
            typing(json!([
                {"type": "suggest", "list": list, "only_matching": true}
            ]))
        ]));
    }
}
