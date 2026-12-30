//! Compiling a program's handlers: their triggers, slash and context commands,
//! components, reactions and schedules.

use std::collections::{BTreeSet, HashMap, HashSet};
use std::sync::Arc;

use crate::canvas::{Canvas, MAX_CANVASES};
use crate::model::{
    CalendarRepeat, CommandAvailability, CommandOption, CommandPermission, Handler, Localizations,
    OptionKind, Program, ScheduleUnit, Subflow, Trigger, WebhookSignatureAlgorithm, Weekday,
};
use crate::run::{EmojiRef, is_known_timezone};

use super::commands::{
    CommandShape, check_description, check_localizations, check_name, check_name_localizations,
    check_options, check_subflow_parameters, slash_command_char_count,
};
use super::messages::check_component_id;
use super::parse::{
    parse_emoji, parse_id, validate_webhook_header, validate_webhook_timestamp_header,
};
use super::{
    AtTimeEntry, AtTimeSpec, AutoModMatcher, AutocompleteEntry, CalendarEntry, CalendarSpec,
    Checker, CompileError, CompileFailure, CompiledHandler, CompiledProgram, ContextCommandKind,
    ContextCommandSpec, ErrorLocation, HandlerError, MAX_COMMAND_TOTAL_LEN, MAX_COMMANDS,
    MAX_CONTEXT_COMMANDS, MAX_HANDLERS, MAX_NAME_LEN, MAX_OPTIONS, MAX_PATTERN_LEN,
    MAX_SCHEDULE_SECONDS, MAX_SCHEDULES, MAX_SUBFLOWS, MAX_WEBHOOKS, MessageMatcher, OptionPath,
    ReactionMatcher, ScheduleEntry, ScheduleSpec, SlashCommandSpec, SlashSubcommandGroupSpec,
    SlashSubcommandSpec, Step, TriggerKind, VoiceMatcher, WebhookSpec,
};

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

        let canvases = self.check_canvases()?;

        let feed_urls: HashSet<&str> = self
            .handlers
            .iter()
            .filter_map(|handler| match &handler.trigger {
                Trigger::RssItem { url, .. } => Some(url.as_str()),
                _ => None,
            })
            .collect();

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
                label: &subflow.name,
                subflow: Some(index),
                trigger: TriggerKind::SubflowStandalone,
                options: &[],
                subflows: &subflows,
                subflow_stack: vec![index],
                steps: 0,
                loop_depth: 0,
                can_show_modal: true,
                feed_urls: &feed_urls,
                custom_event_names: &custom_event_names,
                canvases: &canvases,
                saved: BTreeSet::new(),
                warnings: false,
                warned_members: BTreeSet::new(),
                confirmations: HashMap::new(),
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
                Trigger::RssItem { .. }
                    | Trigger::Schedule { .. }
                    | Trigger::AtTime { .. }
                    | Trigger::Calendar { .. }
            ) && compiled.scheduled_triggers() == MAX_SCHEDULES
                && overflow_schedule.is_none()
            {
                overflow_schedule = Some(index);
            }
            compile_handler(
                &mut compiled,
                index,
                &self.handlers,
                &subflows,
                &feed_urls,
                &custom_event_names,
                &canvases,
            )?;
        }

        mark_suggested_options(&mut compiled);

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
        if compiled.scheduled_triggers() > MAX_SCHEDULES {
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

    fn check_canvases(&self) -> Result<HashMap<&str, Arc<Canvas>>, CompileFailure> {
        let failure = |index, error| CompileFailure {
            error,
            location: Box::new(ErrorLocation {
                canvas: Some(index),
                ..ErrorLocation::default()
            }),
        };
        if self.canvases.len() > MAX_CANVASES {
            return Err(failure(MAX_CANVASES, CompileError::TooManyCanvases));
        }
        let mut canvases = HashMap::with_capacity(self.canvases.len());
        for (index, canvas) in self.canvases.iter().enumerate() {
            canvas.check().map_err(|reason| {
                let name = canvas.name.clone();
                failure(index, CompileError::Canvas { name, reason })
            })?;
            let known = canvases.insert(canvas.id.as_str(), Arc::new(canvas.clone()));
            if known.is_some() {
                return Err(failure(
                    index,
                    CompileError::DuplicateCanvas(canvas.id.clone()),
                ));
            }
        }
        Ok(canvases)
    }
}

pub(super) fn handler_failure(
    handler: usize,
    option: Option<usize>,
    reason: HandlerError,
) -> CompileFailure {
    CompileFailure {
        error: CompileError::Handler { handler, reason },
        location: Box::new(match option {
            Some(opt) => ErrorLocation::option(handler, opt),
            None => ErrorLocation::handler(handler),
        }),
    }
}

pub(super) fn subflow_failure(subflow: usize, reason: HandlerError) -> CompileFailure {
    CompileFailure {
        error: CompileError::Subflow { subflow, reason },
        location: Box::new(ErrorLocation::subflow(subflow)),
    }
}

pub(super) fn compile_handler(
    compiled: &mut CompiledProgram,
    index: usize,
    handlers: &[Handler],
    subflows: &HashMap<&str, (usize, &Subflow)>,
    feed_urls: &HashSet<&str>,
    custom_event_names: &HashSet<&str>,
    canvases: &HashMap<&str, Arc<Canvas>>,
) -> Result<(), CompileFailure> {
    let handler = &handlers[index];
    let (kind, label, options) = compile_trigger(compiled, index, handlers)?;
    if handler.actions.is_empty() {
        return Err(handler_failure(index, None, HandlerError::NoActions));
    }
    let mut checker = Checker {
        handler: index,
        label: &label,
        subflow: None,
        trigger: kind,
        options,
        subflows,
        subflow_stack: Vec::new(),
        steps: 0,
        loop_depth: 0,
        can_show_modal: kind.can_open_modal(),
        feed_urls,
        custom_event_names,
        canvases,
        saved: BTreeSet::new(),
        warnings: false,
        warned_members: BTreeSet::new(),
        confirmations: HashMap::new(),
        step_refs: Vec::new(),
        expr_path: Vec::new(),
        embed_loc: None,
        component_loc: None,
    };
    let steps = checker.block(&handler.actions, 0)?;
    compiled.dynamic_tasks |= steps_use_dynamic_tasks(&steps)
        || checker.confirmations.values().any(|confirmation| {
            steps_use_dynamic_tasks(&confirmation.yes) || steps_use_dynamic_tasks(&confirmation.no)
        });
    compiled.saved.extend(checker.saved);
    compiled.warnings |= checker.warnings;
    compiled.warned_members.extend(checker.warned_members);
    compiled.confirmations.extend(checker.confirmations);
    compiled.handlers.push(CompiledHandler { label, steps });
    Ok(())
}

pub(super) fn steps_use_dynamic_tasks(steps: &[Step]) -> bool {
    steps.iter().any(|step| match step {
        Step::ScheduleTask { .. } | Step::RssRead { .. } => true,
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
        | Step::While { body, .. }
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

pub(super) fn compile_trigger<'a>(
    compiled: &mut CompiledProgram,
    index: usize,
    handlers: &'a [Handler],
) -> Result<(TriggerKind, String, &'a [CommandOption]), CompileFailure> {
    let at_trigger = |reason| handler_failure(index, None, reason);
    Ok(match &handlers[index].trigger {
        Trigger::SlashCommand {
            name,
            description,
            options,
            default_permission,
            availability,
        } => {
            validate_command_availability(availability, CommandShape::Slash).map_err(at_trigger)?;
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
            command_localizations,
            group_localizations,
            availability,
        } => {
            validate_command_availability(availability, CommandShape::Slash).map_err(at_trigger)?;
            let label = compile_subcommand_trigger(
                compiled,
                index,
                SubcommandTrigger {
                    command,
                    group: group.as_deref(),
                    subcommand,
                    description,
                    options,
                    command_localizations,
                    group_localizations,
                    availability,
                },
            )?;
            (
                command_trigger_kind(TriggerKind::SlashSubcommand, availability),
                label,
                options.as_slice(),
            )
        }
        Trigger::Autocomplete {
            command,
            group,
            subcommand,
            option,
        } => {
            let path = OptionPath {
                command,
                group: group.as_deref(),
                subcommand: subcommand.as_deref(),
                option,
            };
            compile_autocomplete_trigger(compiled, index, handlers, &path).map_err(at_trigger)?
        }
        Trigger::UserCommand {
            name,
            default_permission,
            availability,
        } => {
            validate_command_availability(availability, CommandShape::Menu).map_err(at_trigger)?;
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
            validate_command_availability(availability, CommandShape::Menu).map_err(at_trigger)?;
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
        Trigger::VoiceJoin { channel_id } => {
            let (matcher, label) =
                compile_voice_trigger(index, channel_id.as_deref(), TriggerKind::VoiceJoin)
                    .map_err(at_trigger)?;
            compiled.voice_join.push(matcher);
            (TriggerKind::VoiceJoin, label, &[])
        }
        Trigger::VoiceLeave { channel_id } => {
            let (matcher, label) =
                compile_voice_trigger(index, channel_id.as_deref(), TriggerKind::VoiceLeave)
                    .map_err(at_trigger)?;
            compiled.voice_leave.push(matcher);
            (TriggerKind::VoiceLeave, label, &[])
        }
        Trigger::VoiceMove { channel_id } => {
            let (matcher, label) =
                compile_voice_trigger(index, channel_id.as_deref(), TriggerKind::VoiceMove)
                    .map_err(at_trigger)?;
            compiled.voice_move.push(matcher);
            (TriggerKind::VoiceMove, label, &[])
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
            (TriggerKind::Schedule, spec.label(), &[])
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
        Trigger::Calendar {
            hour,
            minute,
            timezone,
            repeat,
        } => {
            let spec = parse_calendar(*hour, *minute, timezone, repeat).map_err(at_trigger)?;
            let label = spec.label();
            compiled.calendars.push(CalendarEntry {
                spec,
                handler: index,
            });
            (TriggerKind::Schedule, label, &[])
        }
        Trigger::RssItem { url, websub } => {
            if url.contains(['{', '}', '#'])
                || url.trim() != url
                || super::validate_http_url_template(url).is_err()
                || compiled
                    .feeds
                    .insert(url.clone(), (*websub, index))
                    .is_some()
            {
                return Err(at_trigger(HandlerError::InvalidFeed));
            }
            (
                TriggerKind::RssItem,
                format!("RSS item #{}", index + 1),
                &[],
            )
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
        Trigger::OnError {} => {
            if compiled.on_error.replace(index).is_some() {
                return Err(at_trigger(HandlerError::DuplicateOnError));
            }
            (TriggerKind::OnError, "failed run".to_owned(), &[])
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

pub(super) fn compile_slash_trigger(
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
        suggested: BTreeSet::new(),
    });
    Ok(())
}

/// Check that the option exists and has no list yet. The handler reads the
/// options of its command, wherever that command is in the program.
fn compile_autocomplete_trigger<'a>(
    compiled: &mut CompiledProgram,
    index: usize,
    handlers: &'a [Handler],
    path: &OptionPath<'_>,
) -> Result<(TriggerKind, String, &'a [CommandOption]), HandlerError> {
    let command = [Some(path.command), path.group, path.subcommand]
        .into_iter()
        .flatten()
        .collect::<Vec<_>>()
        .join(" ");
    let found = handlers.iter().find_map(|handler| match &handler.trigger {
        Trigger::SlashCommand {
            name,
            options,
            availability,
            ..
        } if name == path.command && path.group.is_none() && path.subcommand.is_none() => {
            Some((options.as_slice(), availability))
        }
        Trigger::SlashSubcommand {
            command,
            group,
            subcommand,
            options,
            availability,
            ..
        } if command == path.command
            && group.as_deref() == path.group
            && Some(subcommand.as_str()) == path.subcommand =>
        {
            Some((options.as_slice(), availability))
        }
        _ => None,
    });
    let Some((options, availability)) = found else {
        return Err(HandlerError::UnknownAutocompleteCommand(command));
    };
    let Some(option) = options.iter().find(|option| option.name == path.option) else {
        return Err(HandlerError::UnknownAutocompleteOption {
            command,
            option: path.option.to_owned(),
        });
    };
    if !matches!(
        option.kind,
        OptionKind::String | OptionKind::Integer | OptionKind::Number
    ) {
        return Err(HandlerError::ChoicesUnsupported(option.name.clone()));
    }
    if !option.choices.is_empty() || !option.autocomplete.is_empty() {
        return Err(HandlerError::AutocompleteAlreadyListed(option.name.clone()));
    }
    if compiled
        .autocompletes
        .iter()
        .any(|entry| entry.is_for(path))
    {
        return Err(HandlerError::DuplicateAutocomplete(option.name.clone()));
    }
    compiled.autocompletes.push(AutocompleteEntry {
        command: path.command.to_owned(),
        group: path.group.map(str::to_owned),
        subcommand: path.subcommand.map(str::to_owned),
        option: option.name.clone(),
        kind: option.kind,
        handler: index,
    });
    Ok((
        command_trigger_kind(TriggerKind::Autocomplete, availability),
        format!("suggestions for \"{}\" of /{command}", option.name),
        options,
    ))
}

/// Mark the options whose suggestions a handler computes, for Discord to ask for them.
fn mark_suggested_options(compiled: &mut CompiledProgram) {
    for entry in &compiled.autocompletes {
        let Some(command) = compiled
            .commands
            .iter_mut()
            .find(|command| command.name == entry.command)
        else {
            continue;
        };
        let suggested = match (&entry.group, &entry.subcommand) {
            (_, None) => Some(&mut command.suggested),
            (None, Some(name)) => command
                .subcommands
                .iter_mut()
                .find(|subcommand| &subcommand.name == name)
                .map(|subcommand| &mut subcommand.suggested),
            (Some(group), Some(name)) => command
                .groups
                .iter_mut()
                .find(|candidate| &candidate.name == group)
                .and_then(|group| {
                    group
                        .subcommands
                        .iter_mut()
                        .find(|subcommand| &subcommand.name == name)
                })
                .map(|subcommand| &mut subcommand.suggested),
        };
        if let Some(suggested) = suggested {
            suggested.insert(entry.option.clone());
        }
    }
}

pub(super) fn validate_command_availability(
    availability: &CommandAvailability,
    shape: CommandShape,
) -> Result<(), HandlerError> {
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
    check_localizations(availability, shape)
}

pub(super) fn command_trigger_kind(
    kind: TriggerKind,
    availability: &CommandAvailability,
) -> TriggerKind {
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
        // A subcommand reads its options as a top-level command does.
        TriggerKind::Slash | TriggerKind::SlashSubcommand => TriggerKind::SlashWithoutGuild,
        TriggerKind::Autocomplete => TriggerKind::AutocompleteWithoutGuild,
        TriggerKind::UserCommand => TriggerKind::UserCommandWithoutGuild,
        TriggerKind::MessageCommand => TriggerKind::MessageCommandWithoutGuild,
        _ => kind,
    }
}

/// Whether two commands are available in the same places, whatever their
/// translations.
fn same_placement(a: &CommandAvailability, b: &CommandAvailability) -> bool {
    a.contexts == b.contexts && a.integration_types == b.integration_types && a.nsfw == b.nsfw
}

/// Adds the translations one subcommand states for a name it shares with
/// others. Two different translations into one language have no right answer.
fn merge_localizations(
    name: &str,
    shared: &mut Localizations,
    stated: &Localizations,
) -> Result<(), HandlerError> {
    for (locale, text) in stated {
        let kept = shared.entry(locale.clone()).or_insert_with(|| text.clone());
        if kept != text {
            return Err(HandlerError::ConflictingLocalization(
                name.to_owned(),
                locale.clone(),
            ));
        }
    }
    Ok(())
}

/// A subcommand trigger's fields, as the program states them.
struct SubcommandTrigger<'a> {
    command: &'a str,
    group: Option<&'a str>,
    subcommand: &'a str,
    description: &'a str,
    options: &'a [CommandOption],
    command_localizations: &'a Localizations,
    group_localizations: &'a Localizations,
    availability: &'a CommandAvailability,
}

fn compile_subcommand_trigger(
    compiled: &mut CompiledProgram,
    index: usize,
    trigger: SubcommandTrigger<'_>,
) -> Result<String, CompileFailure> {
    let SubcommandTrigger {
        command,
        group,
        subcommand,
        description,
        options,
        command_localizations,
        group_localizations,
        availability,
    } = trigger;
    let at_trigger = |reason| handler_failure(index, None, reason);
    check_name(command).map_err(at_trigger)?;
    let group = group.map(str::trim).filter(|s| !s.is_empty());
    if let Some(group_name) = group {
        check_name(group_name).map_err(at_trigger)?;
    }
    check_name(subcommand).map_err(at_trigger)?;
    check_name_localizations(command_localizations, CommandShape::Slash).map_err(at_trigger)?;
    check_name_localizations(group_localizations, CommandShape::Slash).map_err(at_trigger)?;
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
        Some(existing) if !same_placement(&existing.availability, availability) => {
            return Err(at_trigger(HandlerError::ConflictingSubcommandAvailability(
                command.to_owned(),
            )));
        }
        Some(existing) => existing,
        None => {
            compiled.commands.push(SlashCommandSpec {
                name: command.to_owned(),
                description: format!("{command} commands"),
                options: Vec::new(),
                suggested: BTreeSet::new(),
                subcommands: Vec::new(),
                groups: Vec::new(),
                default_permission: CommandPermission::Everyone,
                availability: CommandAvailability {
                    name_localizations: Localizations::new(),
                    description_localizations: Localizations::new(),
                    ..availability.clone()
                },
            });
            compiled
                .commands
                .last_mut()
                .expect("just pushed command spec")
        }
    };
    merge_localizations(
        command,
        &mut cmd.availability.name_localizations,
        command_localizations,
    )
    .map_err(at_trigger)?;

    let sub_spec = SlashSubcommandSpec {
        name: subcommand.to_owned(),
        description: description.to_owned(),
        options: options.to_vec(),
        suggested: BTreeSet::new(),
        name_localizations: availability.name_localizations.clone(),
        description_localizations: availability.description_localizations.clone(),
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
                merge_localizations(
                    group_name,
                    &mut existing_group.name_localizations,
                    group_localizations,
                )
                .map_err(at_trigger)?;
                existing_group.subcommands.push(sub_spec);
            } else {
                if cmd.subcommands.len() + cmd.groups.len() >= MAX_OPTIONS {
                    return Err(at_trigger(HandlerError::TooManySubcommands));
                }
                cmd.groups.push(SlashSubcommandGroupSpec {
                    name: group_name.to_owned(),
                    name_localizations: group_localizations.clone(),
                    description: format!("{group_name} commands"),
                    subcommands: vec![sub_spec],
                });
            }
        }
    }

    Ok(full_label)
}

/// The channel a voice trigger waits for, if any, and its label in the activity.
fn compile_voice_trigger(
    handler: usize,
    channel_id: Option<&str>,
    kind: TriggerKind,
) -> Result<(VoiceMatcher, String), HandlerError> {
    let channel_id = channel_id
        .map(str::trim)
        .filter(|id| !id.is_empty())
        .map(|raw| parse_id(raw).map_err(|_| HandlerError::InvalidVoiceChannelId(raw.to_owned())))
        .transpose()?;
    let label = channel_id.map_or_else(
        || kind.name().to_owned(),
        |id| format!("{} {id}", kind.name()),
    );
    Ok((
        VoiceMatcher {
            channel_id,
            handler,
        },
        label,
    ))
}

pub(super) fn compile_component_trigger<'a>(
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

pub(super) fn push_reaction_handler(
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

pub(super) fn optional_trigger_emoji(
    value: Option<&str>,
) -> Result<Option<EmojiRef>, HandlerError> {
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

pub(super) fn optional_trigger_message_id(
    value: Option<&str>,
) -> Result<Option<u64>, HandlerError> {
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

pub(super) fn reaction_label(
    verb: &str,
    emoji: Option<&EmojiRef>,
    message_id: Option<u64>,
) -> String {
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

pub(super) fn parse_schedule(
    interval: u32,
    unit: ScheduleUnit,
) -> Result<ScheduleSpec, HandlerError> {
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

fn parse_calendar(
    hour: u8,
    minute: u8,
    timezone: &str,
    repeat: &CalendarRepeat,
) -> Result<CalendarSpec, HandlerError> {
    if hour > 23 || minute > 59 {
        return Err(HandlerError::InvalidCalendarTime);
    }
    let timezone = timezone.trim();
    if !is_known_timezone(timezone) {
        return Err(HandlerError::InvalidCalendarTimezone(timezone.to_owned()));
    }
    let repeat = match repeat {
        CalendarRepeat::Daily {} => CalendarRepeat::Daily {},
        CalendarRepeat::Weekly { days } if days.is_empty() => {
            return Err(HandlerError::NoCalendarWeekday);
        }
        CalendarRepeat::Weekly { days } => {
            let days: BTreeSet<_> = days.iter().copied().collect();
            CalendarRepeat::Weekly {
                days: days.into_iter().collect(),
            }
        }
        CalendarRepeat::Monthly { day } if !(1..=31).contains(day) => {
            return Err(HandlerError::InvalidCalendarDay);
        }
        CalendarRepeat::Monthly { day } => CalendarRepeat::Monthly { day: *day },
    };
    Ok(CalendarSpec {
        hour,
        minute,
        timezone: timezone.to_owned(),
        repeat,
    })
}

impl ScheduleSpec {
    /// How the activity log names the trigger. The runtime also stores its last
    /// run under this name: changing it makes every interval start over.
    #[must_use]
    pub fn label(self) -> String {
        let Self { interval, unit } = self;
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
}

impl CalendarSpec {
    /// How the activity log names the trigger. The runtime also stores its last
    /// run under this name.
    #[must_use]
    pub fn label(&self) -> String {
        let days = match &self.repeat {
            CalendarRepeat::Daily {} => "every day".to_owned(),
            CalendarRepeat::Weekly { days } => {
                let names: Vec<_> = days.iter().map(|day| day.short_name()).collect();
                format!("every {}", names.join(", "))
            }
            CalendarRepeat::Monthly { day } => format!("every month on day {day}"),
        };
        format!(
            "{days} at {:02}:{:02} ({})",
            self.hour, self.minute, self.timezone
        )
    }
}

impl Weekday {
    const fn short_name(self) -> &'static str {
        match self {
            Self::Monday => "Mon",
            Self::Tuesday => "Tue",
            Self::Wednesday => "Wed",
            Self::Thursday => "Thu",
            Self::Friday => "Fri",
            Self::Saturday => "Sat",
            Self::Sunday => "Sun",
        }
    }
}
