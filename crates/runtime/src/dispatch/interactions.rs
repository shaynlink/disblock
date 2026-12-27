//! Slash commands, context menus, components, modals and autocomplete: the
//! context of each interaction and its first response.

use std::sync::atomic::Ordering;

use disblock_program::{CompiledProgram, Event, EventKind};
use twilight_model::application::command::CommandType;
use twilight_model::application::interaction::application_command::{
    CommandDataOption, CommandOptionValue,
};
use twilight_model::application::interaction::modal::ModalInteractionComponent;
use twilight_model::application::interaction::{Interaction, InteractionData, InteractionType};
use twilight_model::channel::message::component::ComponentType;
use twilight_model::id::Id;
use twilight_model::id::marker::{ChannelMarker, MessageMarker, UserMarker};

use crate::BotContext;
use crate::interaction_ack::InteractionAck;

use super::reply::{InteractionReply, Reply, ReplyState};
use super::{
    FAILURE_NOTICE, HELD_NOTICE, RATE_LIMIT_NOTICE, SERVER_LIMIT_NOTICE, Target, admit_run,
    apply_interaction_channel_context, apply_interaction_install_context,
    apply_message_author_context, autocomplete_response, context_for, display_name,
    message_embed_values, plan, record_failure, render_option, role_ids, run,
};

pub(super) async fn on_interaction(
    bot: &BotContext,
    program: &CompiledProgram,
    interaction: Interaction,
    ack: Option<InteractionAck>,
) {
    let Some(user) = interaction
        .member
        .as_ref()
        .and_then(|member| member.user.as_ref())
        .or(interaction.user.as_ref())
    else {
        return;
    };
    let roles = interaction
        .member
        .as_ref()
        .map(|member| role_ids(&member.roles))
        .unwrap_or_default();
    let permissions = interaction
        .member
        .as_ref()
        .and_then(|member| member.permissions)
        .map_or(0, |perms| perms.bits());
    let member_timeout_until = interaction
        .member
        .as_ref()
        .and_then(|member| member.communication_disabled_until.as_ref())
        .map(|timestamp| timestamp.as_secs());
    let member_joined_at = interaction
        .member
        .as_ref()
        .and_then(|member| member.joined_at.as_ref())
        .map(|timestamp| timestamp.as_secs());
    let message_attachment_urls: Vec<_> = interaction
        .message
        .as_ref()
        .map(|message| {
            message
                .attachments
                .iter()
                .map(|attachment| attachment.url.clone())
                .collect()
        })
        .unwrap_or_default();
    let message_embeds = interaction
        .message
        .as_ref()
        .map(|message| message_embed_values(&message.embeds))
        .unwrap_or_default();
    let message_author = interaction.message.as_ref().map(|message| &message.author);
    let channel_id = interaction.channel.as_ref().map(|c| c.id);

    match (interaction.kind, &interaction.data) {
        (InteractionType::ApplicationCommand, Some(InteractionData::ApplicationCommand(data))) => {
            match data.kind {
                CommandType::ChatInput => {
                    let (group, subcommand, leaf_options) = split_command_options(&data.options);
                    let options: Vec<(String, String)> = leaf_options
                        .iter()
                        .filter_map(|option| {
                            render_option(&option.value, data.resolved.as_ref())
                                .map(|value| (option.name.clone(), value))
                        })
                        .collect();
                    let mut context = context_for(
                        user,
                        &roles,
                        interaction.guild_id,
                        channel_id,
                        None,
                        &options,
                        None,
                    );
                    context.permissions = permissions;
                    context.member_timeout_until = member_timeout_until;
                    context.member_joined_at = member_joined_at;
                    context.message_attachment_urls = &message_attachment_urls;
                    context.message_embeds = &message_embeds;
                    apply_interaction_install_context(&mut context, &interaction);
                    apply_interaction_channel_context(&mut context, interaction.channel.as_ref());
                    if let Some(author) = message_author {
                        apply_message_author_context(&mut context, author);
                    }
                    let kind = match subcommand {
                        Some(sub) => EventKind::SlashSubcommand {
                            command: &data.name,
                            group,
                            subcommand: sub,
                        },
                        None => EventKind::SlashCommand { name: &data.name },
                    };
                    let label = match (group, subcommand) {
                        (Some(grp), Some(sub)) => format!("/{} {} {}", data.name, grp, sub),
                        (None, Some(sub)) => format!("/{} {}", data.name, sub),
                        _ => format!("/{}", data.name),
                    };
                    run_interaction(
                        bot,
                        program,
                        &Event { kind, context },
                        interaction_target(&interaction, user.id),
                        interaction_reply(&interaction, false, None, ack),
                        &label,
                        "This command is not available anymore.",
                    )
                    .await;
                }
                CommandType::User => {
                    let target_id = data.target_id.map(|id| id.get());
                    let target_mention = target_id.map(|id| format!("<@{id}>"));
                    let target_name =
                        data.target_id
                            .map(|id| id.cast::<UserMarker>())
                            .and_then(|uid| {
                                data.resolved
                                    .as_ref()
                                    .and_then(|res| res.users.get(&uid))
                                    .map(|u| display_name(u).to_owned())
                            });
                    let mut context = context_for(
                        user,
                        &roles,
                        interaction.guild_id,
                        channel_id,
                        None,
                        &[],
                        None,
                    );
                    context.permissions = permissions;
                    context.member_timeout_until = member_timeout_until;
                    context.member_joined_at = member_joined_at;
                    context.message_attachment_urls = &message_attachment_urls;
                    context.message_embeds = &message_embeds;
                    apply_interaction_install_context(&mut context, &interaction);
                    apply_interaction_channel_context(&mut context, interaction.channel.as_ref());
                    if let Some(author) = message_author {
                        apply_message_author_context(&mut context, author);
                    }
                    context.target_id = target_id;
                    context.target_mention = target_mention.as_deref();
                    context.target_name = target_name.as_deref();
                    run_interaction(
                        bot,
                        program,
                        &Event {
                            kind: EventKind::UserCommand { name: &data.name },
                            context,
                        },
                        interaction_target(&interaction, user.id),
                        interaction_reply(&interaction, false, None, ack),
                        &format!("user menu \"{}\"", data.name),
                        "This command is not available anymore.",
                    )
                    .await;
                }
                CommandType::Message => {
                    let target_msg = data
                        .target_id
                        .map(|id| id.cast::<MessageMarker>())
                        .and_then(|mid| data.resolved.as_ref().and_then(|r| r.messages.get(&mid)));
                    let target_id = data.target_id.map(|id| id.get());
                    let target_author_id = target_msg.map(|m| m.author.id.get());
                    let target_name = target_msg.map(|m| display_name(&m.author));
                    let target_content = target_msg.map(|m| m.content.as_str());
                    let target_mention = target_author_id.map(|id| format!("<@{id}>"));
                    let mut context = context_for(
                        user,
                        &roles,
                        interaction.guild_id,
                        channel_id,
                        target_id.and_then(Id::new_checked),
                        &[],
                        None,
                    );
                    context.permissions = permissions;
                    context.member_timeout_until = member_timeout_until;
                    context.member_joined_at = member_joined_at;
                    context.message_attachment_urls = &message_attachment_urls;
                    context.message_embeds = &message_embeds;
                    apply_interaction_install_context(&mut context, &interaction);
                    apply_interaction_channel_context(&mut context, interaction.channel.as_ref());
                    if let Some(author) = message_author {
                        apply_message_author_context(&mut context, author);
                    }
                    context.target_id = target_id;
                    context.target_mention = target_mention.as_deref();
                    context.target_name = target_name;
                    context.target_content = target_content;
                    context.target_author_id = target_author_id;
                    if let Some(message) = target_msg {
                        apply_message_author_context(&mut context, &message.author);
                    }
                    run_interaction(
                        bot,
                        program,
                        &Event {
                            kind: EventKind::MessageCommand { name: &data.name },
                            context,
                        },
                        interaction_target(&interaction, user.id),
                        interaction_reply(&interaction, false, None, ack),
                        &format!("message menu \"{}\"", data.name),
                        "This command is not available anymore.",
                    )
                    .await;
                }
                _ => {}
            }
        }
        (
            InteractionType::ApplicationCommandAutocomplete,
            Some(InteractionData::ApplicationCommand(_)),
        ) => {
            on_autocomplete(bot, program, &interaction).await;
        }
        (InteractionType::MessageComponent, Some(InteractionData::MessageComponent(data))) => {
            let selected = data.values.join(", ");
            let (kind, selected_ref, label, missing) = match data.component_type {
                ComponentType::Button => (
                    EventKind::ButtonClick {
                        id: &data.custom_id,
                    },
                    None,
                    format!("button \"{}\"", data.custom_id),
                    "This button is not available anymore.",
                ),
                ComponentType::TextSelectMenu
                | ComponentType::UserSelectMenu
                | ComponentType::RoleSelectMenu
                | ComponentType::MentionableSelectMenu
                | ComponentType::ChannelSelectMenu => (
                    EventKind::SelectMenu {
                        id: &data.custom_id,
                    },
                    Some(selected.as_str()),
                    format!("select menu \"{}\"", data.custom_id),
                    "This menu is not available anymore.",
                ),
                _ => return,
            };
            let source_message = interaction.message.as_ref().map(|m| (m.channel_id, m.id));
            let mut context = context_for(
                user,
                &roles,
                interaction.guild_id,
                channel_id,
                source_message.map(|(_, id)| id),
                &[],
                selected_ref,
            );
            context.permissions = permissions;
            context.member_timeout_until = member_timeout_until;
            context.member_joined_at = member_joined_at;
            context.message_attachment_urls = &message_attachment_urls;
            context.message_embeds = &message_embeds;
            apply_interaction_channel_context(&mut context, interaction.channel.as_ref());
            if let Some(author) = message_author {
                apply_message_author_context(&mut context, author);
            }
            run_interaction(
                bot,
                program,
                &Event { kind, context },
                interaction_target(&interaction, user.id),
                interaction_reply(&interaction, true, source_message, ack),
                &label,
                missing,
            )
            .await;
        }
        (InteractionType::ModalSubmit, Some(InteractionData::ModalSubmit(data))) => {
            let modal_fields = extract_modal_fields(&data.components);
            let mut context = context_for(
                user,
                &roles,
                interaction.guild_id,
                channel_id,
                interaction.message.as_ref().map(|m| m.id),
                &[],
                None,
            );
            context.permissions = permissions;
            context.member_timeout_until = member_timeout_until;
            context.member_joined_at = member_joined_at;
            context.message_attachment_urls = &message_attachment_urls;
            context.message_embeds = &message_embeds;
            apply_interaction_channel_context(&mut context, interaction.channel.as_ref());
            if let Some(author) = message_author {
                apply_message_author_context(&mut context, author);
            }
            context.modal_fields = &modal_fields;
            run_interaction(
                bot,
                program,
                &Event {
                    kind: EventKind::ModalSubmit {
                        id: &data.custom_id,
                    },
                    context,
                },
                interaction_target(&interaction, user.id),
                interaction_reply(&interaction, false, None, ack),
                &format!("modal \"{}\"", data.custom_id),
                "This form is not available anymore.",
            )
            .await;
        }
        _ => {}
    }
}

pub(super) fn split_command_options(
    options: &[CommandDataOption],
) -> (Option<&str>, Option<&str>, &[CommandDataOption]) {
    match options.first() {
        Some(CommandDataOption {
            name,
            value: CommandOptionValue::SubCommand(inner),
        }) => (None, Some(name.as_str()), inner.as_slice()),
        Some(CommandDataOption {
            name: group_name,
            value: CommandOptionValue::SubCommandGroup(group_inner),
        }) => match group_inner.first() {
            Some(CommandDataOption {
                name: sub_name,
                value: CommandOptionValue::SubCommand(inner),
            }) => (
                Some(group_name.as_str()),
                Some(sub_name.as_str()),
                inner.as_slice(),
            ),
            _ => (Some(group_name.as_str()), None, options),
        },
        _ => (None, None, options),
    }
}

pub(super) async fn on_autocomplete(
    bot: &BotContext,
    program: &CompiledProgram,
    interaction: &Interaction,
) {
    let Some(response) = autocomplete_response(program, interaction) else {
        return;
    };
    if let Err(error) = bot
        .http
        .interaction(bot.application_id)
        .create_response(interaction.id, &interaction.token, &response)
        .await
    {
        tracing::warn!(bot = %bot.id, %error, "failed to answer autocomplete");
    }
}

pub(super) fn extract_modal_fields(
    components: &[ModalInteractionComponent],
) -> Vec<(String, String)> {
    let mut fields = Vec::new();
    for component in components {
        match component {
            ModalInteractionComponent::ActionRow(row) => {
                fields.extend(extract_modal_fields(&row.components));
            }
            ModalInteractionComponent::Label(label) => {
                fields.extend(extract_modal_fields(std::slice::from_ref(
                    label.component.as_ref(),
                )));
            }
            ModalInteractionComponent::TextInput(input) => {
                fields.push((input.custom_id.clone(), input.value.clone()));
            }
            ModalInteractionComponent::StringSelect(select) => {
                fields.push((select.custom_id.clone(), select.values.join(", ")));
            }
            ModalInteractionComponent::UserSelect(select) => {
                let joined = select
                    .values
                    .iter()
                    .map(|id| id.get().to_string())
                    .collect::<Vec<_>>()
                    .join(", ");
                fields.push((select.custom_id.clone(), joined));
            }
            ModalInteractionComponent::RoleSelect(select) => {
                let joined = select
                    .values
                    .iter()
                    .map(|id| id.get().to_string())
                    .collect::<Vec<_>>()
                    .join(", ");
                fields.push((select.custom_id.clone(), joined));
            }
            ModalInteractionComponent::MentionableSelect(select) => {
                let joined = select
                    .values
                    .iter()
                    .map(|id| id.get().to_string())
                    .collect::<Vec<_>>()
                    .join(", ");
                fields.push((select.custom_id.clone(), joined));
            }
            ModalInteractionComponent::ChannelSelect(select) => {
                let joined = select
                    .values
                    .iter()
                    .map(|id| id.get().to_string())
                    .collect::<Vec<_>>()
                    .join(", ");
                fields.push((select.custom_id.clone(), joined));
            }
            _ => {}
        }
    }
    fields
}

pub(super) fn interaction_target(interaction: &Interaction, user_id: Id<UserMarker>) -> Target {
    Target {
        guild_id: interaction.guild_id,
        user_id: Some(user_id),
    }
}

pub(super) fn interaction_reply(
    interaction: &Interaction,
    is_component: bool,
    source_message: Option<(Id<ChannelMarker>, Id<MessageMarker>)>,
    ack: Option<InteractionAck>,
) -> Reply<'_> {
    Reply::Interaction(InteractionReply {
        id: interaction.id,
        token: &interaction.token,
        is_component,
        source_message,
        original_is_source: false,
        state: ReplyState::Pending,
        answered: false,
        ack,
    })
}

pub(super) async fn run_interaction(
    bot: &BotContext,
    program: &CompiledProgram,
    event: &Event<'_>,
    target: Target,
    mut reply: Reply<'_>,
    trigger_label: &str,
    missing_notice: &str,
) {
    if bot.held.load(Ordering::Relaxed) {
        reply.finish(bot, Some(HELD_NOTICE)).await;
        return;
    }
    if bot.over_server_limit.load(Ordering::Relaxed) {
        reply.finish(bot, Some(SERVER_LIMIT_NOTICE)).await;
        return;
    }
    let minute = match admit_run(bot) {
        Ok(minute) => minute,
        Err(error) => {
            reply.finish(bot, Some(RATE_LIMIT_NOTICE)).await;
            record_failure(bot, trigger_label, error);
            return;
        }
    };
    let planned = plan(bot, program, event, minute).await;
    let executions = match planned {
        Ok(executions) => executions,
        Err(error) => {
            reply.finish(bot, Some(FAILURE_NOTICE)).await;
            record_failure(bot, trigger_label, error);
            return;
        }
    };
    let Some(execution) = executions.into_iter().next() else {
        // Discord still shows a command or component from an older message.
        reply.finish(bot, Some(missing_notice)).await;
        return;
    };
    run(bot, program, execution, &event.context, target, reply).await;
}
