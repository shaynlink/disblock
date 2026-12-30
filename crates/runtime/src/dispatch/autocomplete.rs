//! The choices offered while a member types in an option: a fixed list, or the ones a
//! handler computes. Discord wants them at once, in the first response.

use std::sync::atomic::Ordering;

use disblock_program::{CompiledProgram, French, OptionPath, SavedVariables, Suggestion};
use time::OffsetDateTime;
use twilight_model::application::command::{
    CommandOptionChoice, CommandOptionChoiceValue, CommandOptionType,
};
use twilight_model::application::interaction::application_command::{
    CommandData, CommandOptionValue,
};
use twilight_model::application::interaction::{Interaction, InteractionData};
use twilight_model::http::interaction::InteractionResponse;
use twilight_util::builder::interaction_response::AutocompleteBuilder;

use crate::{BotContext, variables};

use super::interactions::split_command_options;
use super::{
    ThreadRandom, apply_interaction_channel_context, apply_interaction_install_context,
    apply_interaction_member_context, context_for, record_failure, render_option, role_ids,
};

/// The most choices Discord accepts.
const MAX_CHOICES: usize = 25;

pub(super) async fn on_autocomplete(
    bot: &BotContext,
    program: &CompiledProgram,
    interaction: &Interaction,
) {
    let Some(response) = autocomplete_response(bot, program, interaction).await else {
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

/// Discord's autocomplete response, which it does not allow to defer. `None` when the
/// interaction does not say which option is being typed.
pub async fn autocomplete_response(
    bot: &BotContext,
    program: &CompiledProgram,
    interaction: &Interaction,
) -> Option<InteractionResponse> {
    let InteractionData::ApplicationCommand(data) = interaction.data.as_ref()? else {
        return None;
    };
    let (group, subcommand, options) = split_command_options(&data.options);
    let (option, typed, kind) = options.iter().find_map(|option| match &option.value {
        CommandOptionValue::Focused(typed, kind) => {
            Some((option.name.as_str(), typed.as_str(), *kind))
        }
        _ => None,
    })?;
    let path = OptionPath {
        command: &data.name,
        group,
        subcommand,
        option,
    };
    let suggestions = if program.suggests(&path) {
        computed_suggestions(bot, program, interaction, data, &path).await
    } else {
        fixed_suggestions(program, &path, typed)
    };
    let choices: Vec<CommandOptionChoice> = suggestions
        .into_iter()
        .filter_map(|suggestion| choice(suggestion, kind))
        .take(MAX_CHOICES)
        .collect();
    Some(AutocompleteBuilder::new(choices).build())
}

fn choice(suggestion: Suggestion, kind: CommandOptionType) -> Option<CommandOptionChoice> {
    let Suggestion { name, value } = suggestion;
    let value = match kind {
        CommandOptionType::Integer => {
            CommandOptionChoiceValue::Integer(value.trim().parse::<i64>().ok()?)
        }
        CommandOptionType::Number => {
            CommandOptionChoiceValue::Number(value.trim().parse::<f64>().ok()?)
        }
        _ => CommandOptionChoiceValue::String(value),
    };
    Some(CommandOptionChoice {
        name,
        name_localizations: None,
        value,
    })
}

fn fixed_suggestions(
    program: &CompiledProgram,
    path: &OptionPath<'_>,
    typed: &str,
) -> Vec<Suggestion> {
    let typed = typed.to_lowercase();
    program
        .autocomplete_choices(path)
        .iter()
        .filter(|item| item.to_lowercase().contains(&typed))
        .map(|item| Suggestion {
            name: item.clone(),
            value: item.clone(),
        })
        .collect()
}

/// Run the handler of the option. A bot that may not run offers nothing: there is no
/// room for a notice in the list.
async fn computed_suggestions(
    bot: &BotContext,
    program: &CompiledProgram,
    interaction: &Interaction,
    data: &CommandData,
    path: &OptionPath<'_>,
) -> Vec<Suggestion> {
    let minute = OffsetDateTime::now_utc().unix_timestamp().div_euclid(60);
    if bot.held.load(Ordering::Relaxed)
        || bot.over_server_limit.load(Ordering::Relaxed)
        || !bot.admit_suggestions(minute)
    {
        return Vec::new();
    }
    let Some(user) = interaction.author() else {
        return Vec::new();
    };
    let roles = interaction
        .member
        .as_ref()
        .map(|member| role_ids(&member.roles))
        .unwrap_or_default();
    let (_, _, options) = split_command_options(&data.options);
    let options: Vec<(String, String)> = options
        .iter()
        .filter_map(|option| {
            let value = match &option.value {
                CommandOptionValue::Focused(typed, _) => typed.clone(),
                value => render_option(value, data.resolved.as_ref())?,
            };
            Some((option.name.clone(), value))
        })
        .collect();
    let channel = interaction.channel.as_ref();
    let mut context = context_for(
        user,
        &roles,
        interaction.guild_id,
        channel.map(|channel| channel.id),
        None,
        &options,
        None,
    );
    apply_interaction_member_context(&mut context, interaction);
    apply_interaction_install_context(&mut context, interaction);
    apply_interaction_channel_context(&mut context, channel);

    let saved = if program.uses_saved_variables() || program.uses_warnings() {
        let read = variables::read(
            &bot.db,
            bot.environment_id,
            variables::VariableContext {
                guild_id: context.guild_id,
                user_id: context.user_id,
                channel_id: context.channel_id,
                message_id: None,
            },
            &program.members_to_load(&context, None),
        )
        .await;
        match read {
            Ok(saved) => saved,
            Err(error) => {
                tracing::error!(bot = %bot.id, %error, "failed to load variables");
                return Vec::new();
            }
        }
    } else {
        SavedVariables::default()
    };
    let Some(suggestions) = program.suggest(path, &context, &saved, &mut ThreadRandom) else {
        return Vec::new();
    };
    if let Some(error) = suggestions.error
        && bot.admit_suggestion_failure(minute)
    {
        record_failure(
            bot,
            context.guild_id,
            &suggestions.trigger,
            error.bilingual(),
        );
    }
    suggestions.choices
}
