use std::collections::{BTreeMap, HashMap};

use disblock_program::{
    CommandOption, CommandPermission, ContextCommandKind, ContextCommandSpec, French,
    Localizations, OptionKind, SlashCommandSpec, SlashSubcommandSpec,
};
use serde::{Deserialize, Serialize};
use thiserror::Error;
use twilight_model::application::command::{
    Command, CommandOption as TwilightCommandOption, CommandType,
};
use twilight_model::application::interaction::InteractionContextType;
use twilight_model::channel::ChannelType;
use twilight_model::guild::Permissions;
use twilight_model::id::Id;
use twilight_model::id::marker::GuildMarker;
use twilight_model::oauth::{
    Application, ApplicationIntegrationMap, ApplicationIntegrationType,
    ApplicationIntegrationTypeConfig, InstallParams,
};
use twilight_util::builder::command::{
    AttachmentBuilder, BooleanBuilder, ChannelBuilder, CommandBuilder, IntegerBuilder,
    MentionableBuilder, NumberBuilder, RoleBuilder, StringBuilder, SubCommandBuilder,
    SubCommandGroupBuilder, UserBuilder,
};

fn apply_default_permissions(
    builder: CommandBuilder,
    permission: CommandPermission,
) -> CommandBuilder {
    if permission.is_everyone() {
        builder
    } else {
        builder
            .default_member_permissions(Permissions::from_bits_truncate(permission.discord_bit()))
    }
}

/// Discord command payloads for a program's slash and context menu commands.
pub fn build(specs: &[SlashCommandSpec], context_specs: &[ContextCommandSpec]) -> Vec<Command> {
    let mut commands: Vec<Command> = specs
        .iter()
        .map(|spec| {
            let mut builder = apply_default_permissions(
                command_builder(
                    CommandBuilder::new(&spec.name, &spec.description, CommandType::ChatInput),
                    &spec.availability,
                ),
                spec.default_permission,
            );

            for option in &spec.options {
                builder =
                    builder.option(build_option(option, spec.suggested.contains(&option.name)));
            }
            for sub in &spec.subcommands {
                builder = builder.option(build_subcommand(sub));
            }
            for group in &spec.groups {
                let mut group_builder =
                    SubCommandGroupBuilder::new(&group.name, &group.description);
                if !group.name_localizations.is_empty() {
                    group_builder =
                        group_builder.name_localizations(group.name_localizations.clone());
                }
                for sub in &group.subcommands {
                    group_builder = group_builder.subcommands([build_subcommand(sub)]);
                }
                builder = builder.option(group_builder);
            }

            builder.build()
        })
        .collect();

    for spec in context_specs {
        let kind = match spec.kind {
            ContextCommandKind::User => CommandType::User,
            ContextCommandKind::Message => CommandType::Message,
        };
        let builder = apply_default_permissions(
            command_builder(
                CommandBuilder::new(&spec.name, "", kind),
                &spec.availability,
            ),
            spec.default_permission,
        );
        commands.push(builder.build());
    }

    commands
}

/// Most distinct servers one environment registers commands in: each one is a
/// separate bulk overwrite on every deployment.
pub const MAX_TARGET_GUILDS: usize = 25;

/// Identifies an application command independently of Discord's generated ID.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct CommandKey {
    pub kind: CommandType,
    pub name: String,
}

impl CommandKey {
    #[must_use]
    pub fn from_command(command: &Command) -> Self {
        Self {
            kind: command.kind,
            name: command.name.clone(),
        }
    }
}

/// The servers each command is registered in instead of globally.
pub type GuildTargets = HashMap<CommandKey, Vec<Id<GuildMarker>>>;

/// How Disblock stores a command type.
#[must_use]
pub const fn kind_slug(kind: CommandType) -> &'static str {
    match kind {
        CommandType::ChatInput => "chat_input",
        CommandType::User => "user",
        CommandType::Message => "message",
        _ => "other",
    }
}

/// The command type a stored slug names, if Disblock registers that type.
#[must_use]
pub fn parse_kind(slug: &str) -> Option<CommandType> {
    match slug {
        "chat_input" => Some(CommandType::ChatInput),
        "user" => Some(CommandType::User),
        "message" => Some(CommandType::Message),
        _ => None,
    }
}

/// Why a command cannot be registered in the servers it targets.
#[derive(Debug, Error, PartialEq, Eq)]
pub enum TargetError {
    #[error(
        "`{0}` targets servers, but server commands only run inside those servers: \
         keep only the server context and the server installation, or make it global again"
    )]
    NotGuildOnly(String),
    #[error("commands can target at most {MAX_TARGET_GUILDS} servers per environment")]
    TooManyGuilds,
}

impl French for TargetError {
    fn french(&self) -> String {
        match self {
            Self::NotGuildOnly(name) => format!(
                "`{name}` vise des serveurs, mais une commande de serveur ne fonctionne que dans ces serveurs : \
                 gardez uniquement le contexte serveur et l'installation par serveur, ou rendez-la globale"
            ),
            Self::TooManyGuilds => format!(
                "les commandes peuvent viser au plus {MAX_TARGET_GUILDS} serveurs par environnement"
            ),
        }
    }
}

/// Whether Discord accepts the command as a server command: those are never
/// available in DMs nor installed by a user.
#[must_use]
pub fn is_guild_only(command: &Command) -> bool {
    command
        .contexts
        .as_deref()
        .is_some_and(|contexts| contexts == [InteractionContextType::Guild])
        && command
            .integration_types
            .as_deref()
            .is_none_or(|types| types == [ApplicationIntegrationType::GuildInstall])
}

/// Commands ready for Discord's global and guild bulk-overwrite endpoints.
#[derive(Debug, Default)]
pub struct CommandRegistration {
    pub global: Vec<Command>,
    pub per_guild: BTreeMap<Id<GuildMarker>, Vec<Command>>,
}

/// Split commands by their guild targets. A command with no target stays
/// global; a targeted command is never also global. Targets of commands the
/// program no longer has are ignored, so they apply again if it brings the
/// command back.
pub fn partition(
    commands: Vec<Command>,
    targets: &GuildTargets,
) -> Result<CommandRegistration, TargetError> {
    let mut registration = CommandRegistration::default();
    for command in commands {
        match targets.get(&CommandKey::from_command(&command)) {
            Some(guilds) if !guilds.is_empty() => {
                if !is_guild_only(&command) {
                    return Err(TargetError::NotGuildOnly(display_name(&command)));
                }
                for guild_id in guilds {
                    registration
                        .per_guild
                        .entry(*guild_id)
                        .or_default()
                        .push(command.clone());
                }
            }
            _ => registration.global.push(command),
        }
    }
    if registration.per_guild.len() > MAX_TARGET_GUILDS {
        return Err(TargetError::TooManyGuilds);
    }
    Ok(registration)
}

/// Where an application can be installed: its Developer Portal "Installation"
/// settings, or what a program's commands need from them.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Installation {
    /// Added to servers (`GUILD_INSTALL`).
    pub guild_install: bool,
    /// Added by users to their account (`USER_INSTALL`).
    pub user_install: bool,
}

impl Installation {
    /// What the application accepts. One that states nothing accepts server
    /// installs only, Discord's default for a new application.
    #[must_use]
    pub fn of(application: &Application) -> Self {
        application.integration_types_config.as_ref().map_or(
            Self {
                guild_install: true,
                user_install: false,
            },
            |config| Self {
                guild_install: config.guild.is_some(),
                user_install: config.user.is_some(),
            },
        )
    }

    /// What `commands` need the application to accept. A command that states
    /// no installation type is a server command.
    #[must_use]
    pub fn required_by(commands: &[Command]) -> Self {
        commands.iter().fold(Self::default(), |required, command| {
            let types = command
                .integration_types
                .as_deref()
                .unwrap_or(&[ApplicationIntegrationType::GuildInstall]);
            Self {
                guild_install: required.guild_install
                    || types.contains(&ApplicationIntegrationType::GuildInstall),
                user_install: required.user_install
                    || types.contains(&ApplicationIntegrationType::UserInstall),
            }
        })
    }
}

/// Why Discord would refuse a program's commands for this application.
#[derive(Debug, Error, PartialEq, Eq)]
pub enum InstallationError {
    #[error(
        "`{0}` can be installed by users, but this environment's Discord application does not \
         allow user installation: turn it on in the environment's installation settings"
    )]
    UserInstallOff(String),
    #[error(
        "`{0}` can be installed in servers, but this environment's Discord application does not \
         allow server installation: turn it on in the environment's installation settings"
    )]
    GuildInstallOff(String),
}

impl French for InstallationError {
    fn french(&self) -> String {
        match self {
            Self::UserInstallOff(name) => format!(
                "`{name}` peut être installée par des utilisateurs, mais l'application Discord de cet environnement \
                 ne le permet pas : activez-le dans les réglages d'installation de l'environnement"
            ),
            Self::GuildInstallOff(name) => format!(
                "`{name}` peut être installée dans des serveurs, mais l'application Discord de cet environnement \
                 ne le permet pas : activez-le dans les réglages d'installation de l'environnement"
            ),
        }
    }
}

/// Discord only registers a command whose installation types the
/// application accepts: name the first one it would refuse.
pub fn check_installation(
    commands: &[Command],
    installation: Installation,
) -> Result<(), InstallationError> {
    for command in commands {
        let required = Installation::required_by(std::slice::from_ref(command));
        if required.user_install && !installation.user_install {
            return Err(InstallationError::UserInstallOff(display_name(command)));
        }
        if required.guild_install && !installation.guild_install {
            return Err(InstallationError::GuildInstallOff(display_name(command)));
        }
    }
    Ok(())
}

/// The `integration_types_config` that makes the application accept
/// `wanted`. A context it keeps keeps its install settings untouched; a
/// context it starts accepting gets the settings Discord's own install link
/// needs, unless the application installs through its own URL.
#[must_use]
pub fn installation_config(
    current: Option<&ApplicationIntegrationMap<ApplicationIntegrationTypeConfig>>,
    custom_install_url: bool,
    wanted: Installation,
) -> ApplicationIntegrationMap<ApplicationIntegrationTypeConfig> {
    let added = |scopes: &[&str]| ApplicationIntegrationTypeConfig {
        oauth2_install_params: (!custom_install_url).then(|| InstallParams {
            permissions: Permissions::empty(),
            scopes: scopes.iter().map(|&scope| scope.to_owned()).collect(),
        }),
    };
    ApplicationIntegrationMap {
        guild: wanted.guild_install.then(|| {
            current
                .and_then(|config| config.guild.clone())
                .unwrap_or_else(|| added(&["applications.commands", "bot"]))
        }),
        user: wanted.user_install.then(|| {
            current
                .and_then(|config| config.user.clone())
                .unwrap_or_else(|| added(&["applications.commands"]))
        }),
    }
}

/// How the dashboard names a command: `/name` for slash commands.
#[must_use]
pub fn display_name(command: &Command) -> String {
    if command.kind == CommandType::ChatInput {
        format!("/{}", command.name)
    } else {
        command.name.clone()
    }
}

fn command_builder(
    builder: CommandBuilder,
    availability: &disblock_program::CommandAvailability,
) -> CommandBuilder {
    let contexts = availability.contexts.iter().map(|context| match context {
        disblock_program::CommandContext::Guild => InteractionContextType::Guild,
        disblock_program::CommandContext::BotDm => InteractionContextType::BotDm,
        disblock_program::CommandContext::PrivateChannel => InteractionContextType::PrivateChannel,
    });
    let integration_types = availability
        .integration_types
        .iter()
        .map(|kind| match kind {
            disblock_program::CommandIntegrationType::GuildInstall => {
                ApplicationIntegrationType::GuildInstall
            }
            disblock_program::CommandIntegrationType::UserInstall => {
                ApplicationIntegrationType::UserInstall
            }
        });
    let builder = builder
        .contexts(contexts)
        .integration_types(integration_types)
        .nsfw(availability.nsfw);
    let builder = if availability.name_localizations.is_empty() {
        builder
    } else {
        builder.name_localizations(availability.name_localizations.clone())
    };
    if availability.description_localizations.is_empty() {
        builder
    } else {
        builder.description_localizations(availability.description_localizations.clone())
    }
}

fn build_subcommand(spec: &SlashSubcommandSpec) -> SubCommandBuilder {
    let mut builder = SubCommandBuilder::new(&spec.name, &spec.description);
    if !spec.name_localizations.is_empty() {
        builder = builder.name_localizations(spec.name_localizations.clone());
    }
    if !spec.description_localizations.is_empty() {
        builder = builder.description_localizations(spec.description_localizations.clone());
    }
    spec.options.iter().fold(builder, |sub, option| {
        sub.option(build_option(option, spec.suggested.contains(&option.name)))
    })
}

/// Translations as Discord's payload holds them: left out when there are none.
fn localized(localizations: &Localizations) -> Option<HashMap<String, String>> {
    (!localizations.is_empty()).then(|| localizations.clone().into_iter().collect())
}

fn build_option(option: &CommandOption, suggested: bool) -> TwilightCommandOption {
    let mut built = build_untranslated_option(option, suggested);
    built.name_localizations = localized(&option.name_localizations);
    built.description_localizations = localized(&option.description_localizations);
    for choice in built.choices.iter_mut().flatten() {
        choice.name_localizations = option
            .choices
            .iter()
            .find(|spec| spec.name == choice.name)
            .and_then(|spec| localized(&spec.name_localizations));
    }
    built
}

fn build_untranslated_option(option: &CommandOption, suggested: bool) -> TwilightCommandOption {
    let (name, description) = (&option.name, &option.description);
    let has_autocomplete = suggested || !option.autocomplete.is_empty();
    match option.kind {
        OptionKind::String => {
            let mut builder = StringBuilder::new(name, description).required(option.required);
            if let Some(min) = option
                .min_length
                .as_deref()
                .and_then(|value| value.trim().parse::<u16>().ok())
            {
                builder = builder.min_length(min);
            }
            if let Some(max) = option
                .max_length
                .as_deref()
                .and_then(|value| value.trim().parse::<u16>().ok())
            {
                builder = builder.max_length(max);
            }
            if has_autocomplete {
                builder = builder.autocomplete(true);
            } else if !option.choices.is_empty() {
                builder = builder.choices(
                    option
                        .choices
                        .iter()
                        .map(|choice| (choice.name.as_str(), choice.value.as_str())),
                );
            }
            builder.build()
        }
        OptionKind::Integer => {
            let mut builder = IntegerBuilder::new(name, description).required(option.required);
            if let Some(min) = option
                .min_value
                .as_deref()
                .and_then(|value| value.trim().parse::<i64>().ok())
            {
                builder = builder.min_value(min);
            }
            if let Some(max) = option
                .max_value
                .as_deref()
                .and_then(|value| value.trim().parse::<i64>().ok())
            {
                builder = builder.max_value(max);
            }
            if has_autocomplete {
                builder = builder.autocomplete(true);
            } else if !option.choices.is_empty() {
                let choices: Vec<(&str, i64)> = option
                    .choices
                    .iter()
                    .filter_map(|choice| {
                        choice
                            .value
                            .trim()
                            .parse::<i64>()
                            .ok()
                            .map(|val| (choice.name.as_str(), val))
                    })
                    .collect();
                builder = builder.choices(choices);
            }
            builder.build()
        }
        OptionKind::Number => {
            let mut builder = NumberBuilder::new(name, description).required(option.required);
            if let Some(min) = option
                .min_value
                .as_deref()
                .and_then(|value| value.trim().parse::<f64>().ok())
                .filter(|value| value.is_finite())
            {
                builder = builder.min_value(min);
            }
            if let Some(max) = option
                .max_value
                .as_deref()
                .and_then(|value| value.trim().parse::<f64>().ok())
                .filter(|value| value.is_finite())
            {
                builder = builder.max_value(max);
            }
            if has_autocomplete {
                builder = builder.autocomplete(true);
            } else if !option.choices.is_empty() {
                let choices: Vec<(&str, f64)> = option
                    .choices
                    .iter()
                    .filter_map(|choice| {
                        choice
                            .value
                            .trim()
                            .parse::<f64>()
                            .ok()
                            .filter(|val| val.is_finite())
                            .map(|val| (choice.name.as_str(), val))
                    })
                    .collect();
                builder = builder.choices(choices);
            }
            builder.build()
        }
        OptionKind::Boolean => BooleanBuilder::new(name, description)
            .required(option.required)
            .build(),
        OptionKind::User => UserBuilder::new(name, description)
            .required(option.required)
            .build(),
        OptionKind::Channel => {
            let mut builder = ChannelBuilder::new(name, description).required(option.required);
            if !option.channel_types.is_empty() {
                builder =
                    builder.channel_types(option.channel_types.iter().map(|filter| match filter {
                        disblock_program::ChannelFilter::Text => ChannelType::GuildText,
                        disblock_program::ChannelFilter::Voice => ChannelType::GuildVoice,
                        disblock_program::ChannelFilter::Announcement => {
                            ChannelType::GuildAnnouncement
                        }
                        disblock_program::ChannelFilter::Forum => ChannelType::GuildForum,
                        disblock_program::ChannelFilter::Stage => ChannelType::GuildStageVoice,
                        disblock_program::ChannelFilter::Category => ChannelType::GuildCategory,
                        disblock_program::ChannelFilter::Media => ChannelType::GuildMedia,
                    }));
            }
            builder.build()
        }
        OptionKind::Role => RoleBuilder::new(name, description)
            .required(option.required)
            .build(),
        OptionKind::Mentionable => MentionableBuilder::new(name, description)
            .required(option.required)
            .build(),
        OptionKind::Attachment => {
            let mut builder = AttachmentBuilder::new(name, description).required(option.required);
            if !option.file_types.is_empty() {
                builder = builder.file_types(option.file_types.iter().map(String::as_str));
            }
            builder.build()
        }
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use super::*;
    use disblock_program::{CommandOption, CommandOptionChoiceSpec, SlashSubcommandGroupSpec};
    use twilight_model::application::command::{CommandOptionType, CommandOptionValue};

    #[test]
    fn preserves_discord_command_availability_payload() {
        let availability = disblock_program::CommandAvailability {
            contexts: vec![
                disblock_program::CommandContext::BotDm,
                disblock_program::CommandContext::PrivateChannel,
            ],
            integration_types: vec![disblock_program::CommandIntegrationType::UserInstall],
            nsfw: true,
            name_localizations: [("fr".to_owned(), "Ouvrir".to_owned())]
                .into_iter()
                .collect(),
            description_localizations: [("fr".to_owned(), "Ouvre ceci".to_owned())]
                .into_iter()
                .collect(),
        };
        let specs = [SlashCommandSpec {
            suggested: BTreeSet::new(),
            name: "open".to_owned(),
            description: "Open this".to_owned(),
            options: Vec::new(),
            subcommands: Vec::new(),
            groups: Vec::new(),
            default_permission: CommandPermission::Everyone,
            availability,
        }];

        let command = build(&specs, &[]).pop().expect("command");
        assert_eq!(
            command.contexts,
            Some(vec![
                InteractionContextType::BotDm,
                InteractionContextType::PrivateChannel
            ])
        );
        assert_eq!(
            command.integration_types,
            Some(vec![ApplicationIntegrationType::UserInstall])
        );
        assert_eq!(command.nsfw, Some(true));
        assert_eq!(
            command
                .name_localizations
                .as_ref()
                .and_then(|values| values.get("fr")),
            Some(&"Ouvrir".to_owned())
        );
    }

    #[test]
    fn registers_the_translations_of_every_text() {
        let program: disblock_program::Program = serde_json::from_str(
            r#"{"handlers":[{"trigger":{
                "type":"slash_subcommand","command":"admin","group":"member","subcommand":"warn",
                "description":"Warn a member",
                "command_localizations":{"fr":"gestion"},
                "group_localizations":{"fr":"membre"},
                "name_localizations":{"fr":"avertir"},
                "description_localizations":{"fr":"Avertir un membre"},
                "options":[{
                    "name":"level","description":"How serious","kind":"integer","required":true,
                    "name_localizations":{"fr":"niveau"},
                    "description_localizations":{"fr":"Gravité"},
                    "choices":[
                        {"name":"Low","value":"1","name_localizations":{"fr":"Faible"}},
                        {"name":"High","value":"2"}
                    ]
                }]
            },"actions":[{"type":"reply","content":"ok"}]}]}"#,
        )
        .expect("valid JSON");
        let compiled = program.compile().expect("valid program");
        let command = build(compiled.commands(), &[]).pop().expect("command");
        let french = |localizations: &Option<HashMap<String, String>>| {
            localizations
                .as_ref()
                .and_then(|texts| texts.get("fr"))
                .cloned()
        };
        assert_eq!(
            french(&command.name_localizations).as_deref(),
            Some("gestion")
        );
        assert_eq!(command.description_localizations, None);
        let group = &command.options[0];
        assert_eq!(french(&group.name_localizations).as_deref(), Some("membre"));
        let subcommand = &group.options.as_ref().expect("subcommands")[0];
        assert_eq!(
            french(&subcommand.name_localizations).as_deref(),
            Some("avertir")
        );
        assert_eq!(
            french(&subcommand.description_localizations).as_deref(),
            Some("Avertir un membre")
        );
        let option = &subcommand.options.as_ref().expect("options")[0];
        assert_eq!(
            french(&option.name_localizations).as_deref(),
            Some("niveau")
        );
        assert_eq!(
            french(&option.description_localizations).as_deref(),
            Some("Gravité")
        );
        let choices = option.choices.as_ref().expect("choices");
        assert_eq!(
            french(&choices[0].name_localizations).as_deref(),
            Some("Faible")
        );
        assert_eq!(choices[1].name_localizations, None);
    }

    #[test]
    fn registers_every_supported_discord_option_kind() {
        let specs = [SlashCommandSpec {
            suggested: BTreeSet::new(),
            name: "configure".to_owned(),
            description: "Configure the bot".to_owned(),
            options: [
                ("text", OptionKind::String),
                ("whole", OptionKind::Integer),
                ("decimal", OptionKind::Number),
                ("enabled", OptionKind::Boolean),
                ("member", OptionKind::User),
                ("channel", OptionKind::Channel),
                ("role", OptionKind::Role),
                ("mention", OptionKind::Mentionable),
                ("file", OptionKind::Attachment),
            ]
            .into_iter()
            .map(|(name, kind)| CommandOption {
                name: name.to_owned(),
                description: format!("Select a {name}"),
                kind,
                required: false,
                choices: Vec::new(),
                autocomplete: Vec::new(),
                min_value: match kind {
                    OptionKind::Integer => Some("-5".to_owned()),
                    OptionKind::Number => Some("-1.5".to_owned()),
                    _ => None,
                },
                max_value: match kind {
                    OptionKind::Integer => Some("10".to_owned()),
                    OptionKind::Number => Some("3.5".to_owned()),
                    _ => None,
                },
                min_length: (kind == OptionKind::String).then(|| "2".to_owned()),
                max_length: (kind == OptionKind::String).then(|| "32".to_owned()),
                channel_types: if kind == OptionKind::Channel {
                    vec![
                        disblock_program::ChannelFilter::Text,
                        disblock_program::ChannelFilter::Forum,
                    ]
                } else {
                    Vec::new()
                },
                file_types: if kind == OptionKind::Attachment {
                    vec!["image".to_owned(), ".pdf".to_owned()]
                } else {
                    Vec::new()
                },
                name_localizations: Localizations::new(),
                description_localizations: Localizations::new(),
            })
            .collect(),
            subcommands: Vec::new(),
            groups: Vec::new(),
            default_permission: CommandPermission::Everyone,
            availability: disblock_program::CommandAvailability::default(),
        }];

        let commands = build(&specs, &[]);
        assert_eq!(
            commands[0]
                .options
                .iter()
                .map(|option| option.kind)
                .collect::<Vec<_>>(),
            vec![
                CommandOptionType::String,
                CommandOptionType::Integer,
                CommandOptionType::Number,
                CommandOptionType::Boolean,
                CommandOptionType::User,
                CommandOptionType::Channel,
                CommandOptionType::Role,
                CommandOptionType::Mentionable,
                CommandOptionType::Attachment,
            ],
        );
        assert_eq!(commands[0].options[0].min_length, Some(2));
        assert_eq!(commands[0].options[0].max_length, Some(32));
        assert_eq!(
            commands[0].options[1].min_value,
            Some(CommandOptionValue::Integer(-5))
        );
        assert_eq!(
            commands[0].options[1].max_value,
            Some(CommandOptionValue::Integer(10))
        );
        assert_eq!(
            commands[0].options[2].min_value,
            Some(CommandOptionValue::Number(-1.5))
        );
        assert_eq!(
            commands[0].options[2].max_value,
            Some(CommandOptionValue::Number(3.5))
        );
        assert_eq!(
            commands[0].options[5].channel_types,
            Some(vec![ChannelType::GuildText, ChannelType::GuildForum])
        );
        assert_eq!(
            commands[0].options[8].file_types,
            Some(vec!["image".to_owned(), ".pdf".to_owned()])
        );
    }

    #[test]
    fn registers_subcommands_choices_autocomplete_and_context_commands() {
        let specs = [SlashCommandSpec {
            suggested: BTreeSet::new(),
            name: "admin".to_owned(),
            description: "admin commands".to_owned(),
            options: Vec::new(),
            subcommands: vec![SlashSubcommandSpec {
                suggested: BTreeSet::new(),
                name: "ping".to_owned(),
                description: "Ping".to_owned(),
                name_localizations: Localizations::new(),
                description_localizations: Localizations::new(),
                options: vec![CommandOption {
                    name: "mode".to_owned(),
                    description: "Mode".to_owned(),
                    kind: OptionKind::String,
                    required: false,
                    choices: vec![CommandOptionChoiceSpec {
                        name: "Fast".to_owned(),
                        value: "fast".to_owned(),
                        name_localizations: Localizations::new(),
                    }],
                    autocomplete: Vec::new(),
                    min_value: None,
                    max_value: None,
                    min_length: None,
                    max_length: None,
                    channel_types: Vec::new(),
                    file_types: Vec::new(),
                    name_localizations: Localizations::new(),
                    description_localizations: Localizations::new(),
                }],
            }],
            groups: vec![SlashSubcommandGroupSpec {
                name: "user".to_owned(),
                name_localizations: Localizations::new(),
                description: "user commands".to_owned(),
                subcommands: vec![SlashSubcommandSpec {
                    suggested: BTreeSet::new(),
                    name: "lookup".to_owned(),
                    description: "Lookup user".to_owned(),
                    name_localizations: Localizations::new(),
                    description_localizations: Localizations::new(),
                    options: vec![CommandOption {
                        name: "tag".to_owned(),
                        description: "Tag".to_owned(),
                        kind: OptionKind::String,
                        required: false,
                        choices: Vec::new(),
                        autocomplete: vec!["vip".to_owned(), "mod".to_owned()],
                        min_value: None,
                        max_value: None,
                        min_length: None,
                        max_length: None,
                        channel_types: Vec::new(),
                        file_types: Vec::new(),
                        name_localizations: Localizations::new(),
                        description_localizations: Localizations::new(),
                    }],
                }],
            }],
            default_permission: CommandPermission::ManageMessages,
            availability: disblock_program::CommandAvailability::default(),
        }];
        let context_specs = [
            ContextCommandSpec {
                name: "Inspect User".to_owned(),
                kind: ContextCommandKind::User,
                default_permission: CommandPermission::ModerateMembers,
                availability: disblock_program::CommandAvailability::default(),
            },
            ContextCommandSpec {
                name: "Bookmark".to_owned(),
                kind: ContextCommandKind::Message,
                default_permission: CommandPermission::Everyone,
                availability: disblock_program::CommandAvailability::default(),
            },
        ];

        let commands = build(&specs, &context_specs);
        assert_eq!(commands.len(), 3);
        assert_eq!(commands[0].kind, CommandType::ChatInput);
        assert_eq!(
            commands[0].default_member_permissions,
            Some(Permissions::MANAGE_MESSAGES)
        );
        assert_eq!(commands[0].options.len(), 2);
        assert_eq!(commands[0].options[0].kind, CommandOptionType::SubCommand);
        assert_eq!(
            commands[0].options[1].kind,
            CommandOptionType::SubCommandGroup
        );
        assert_eq!(commands[1].kind, CommandType::User);
        assert_eq!(
            commands[1].default_member_permissions,
            Some(Permissions::MODERATE_MEMBERS)
        );
        assert_eq!(commands[1].description, "");
        assert_eq!(commands[2].kind, CommandType::Message);
        assert_eq!(commands[2].default_member_permissions, None);
        assert_eq!(commands[2].description, "");
    }

    fn slash(name: &str, availability: disblock_program::CommandAvailability) -> Command {
        let specs = [SlashCommandSpec {
            suggested: BTreeSet::new(),
            name: name.to_owned(),
            description: format!("Run {name}"),
            options: Vec::new(),
            subcommands: Vec::new(),
            groups: Vec::new(),
            default_permission: CommandPermission::Everyone,
            availability,
        }];
        build(&specs, &[]).pop().expect("command")
    }

    fn key(name: &str) -> CommandKey {
        CommandKey {
            kind: CommandType::ChatInput,
            name: name.to_owned(),
        }
    }

    fn guild(id: u64) -> Id<GuildMarker> {
        Id::new(id)
    }

    #[test]
    fn registers_targeted_commands_only_in_their_servers() {
        let commands = vec![
            slash("ping", disblock_program::CommandAvailability::default()),
            slash("admin", disblock_program::CommandAvailability::default()),
        ];
        let targets: GuildTargets = [
            (key("admin"), vec![guild(1), guild(2)]),
            // The deployed version has no `/gone`: its target waits for it.
            (key("gone"), vec![guild(3)]),
        ]
        .into_iter()
        .collect();

        let registration = partition(commands, &targets).expect("partition");
        let global: Vec<&str> = registration
            .global
            .iter()
            .map(|command| command.name.as_str())
            .collect();
        assert_eq!(global, vec!["ping"]);
        assert_eq!(
            registration.per_guild.keys().copied().collect::<Vec<_>>(),
            vec![guild(1), guild(2)]
        );
        for commands in registration.per_guild.values() {
            assert_eq!(commands.len(), 1);
            assert_eq!(commands[0].name, "admin");
        }
    }

    #[test]
    fn refuses_server_targets_on_commands_discord_runs_outside_servers() {
        let in_dms = disblock_program::CommandAvailability {
            contexts: vec![
                disblock_program::CommandContext::Guild,
                disblock_program::CommandContext::BotDm,
            ],
            ..disblock_program::CommandAvailability::default()
        };
        let user_installed = disblock_program::CommandAvailability {
            integration_types: vec![
                disblock_program::CommandIntegrationType::GuildInstall,
                disblock_program::CommandIntegrationType::UserInstall,
            ],
            ..disblock_program::CommandAvailability::default()
        };
        for availability in [in_dms, user_installed] {
            let command = slash("help", availability);
            assert!(!is_guild_only(&command));
            let targets: GuildTargets = [(key("help"), vec![guild(1)])].into_iter().collect();
            assert_eq!(
                partition(vec![command.clone()], &targets).err(),
                Some(TargetError::NotGuildOnly("/help".to_owned()))
            );
            // Without targets, the same command stays global.
            assert_eq!(
                partition(vec![command], &GuildTargets::new())
                    .expect("global")
                    .global
                    .len(),
                1
            );
        }
    }

    #[test]
    fn caps_the_servers_one_environment_targets() {
        let commands = vec![slash(
            "admin",
            disblock_program::CommandAvailability::default(),
        )];
        let within: GuildTargets = [(
            key("admin"),
            (1..=MAX_TARGET_GUILDS as u64).map(guild).collect(),
        )]
        .into_iter()
        .collect();
        assert!(partition(commands.clone(), &within).is_ok());

        let beyond: GuildTargets = [(
            key("admin"),
            (1..=MAX_TARGET_GUILDS as u64 + 1).map(guild).collect(),
        )]
        .into_iter()
        .collect();
        assert_eq!(
            partition(commands, &beyond).err(),
            Some(TargetError::TooManyGuilds)
        );
    }

    #[test]
    fn stores_command_kinds_as_slugs() {
        for kind in [
            CommandType::ChatInput,
            CommandType::User,
            CommandType::Message,
        ] {
            assert_eq!(parse_kind(kind_slug(kind)), Some(kind));
        }
        assert_eq!(parse_kind("other"), None);
    }

    fn availability(
        integration_types: Vec<disblock_program::CommandIntegrationType>,
    ) -> disblock_program::CommandAvailability {
        disblock_program::CommandAvailability {
            integration_types,
            ..disblock_program::CommandAvailability::default()
        }
    }

    #[test]
    fn requires_the_installation_types_the_commands_declare() {
        use disblock_program::CommandIntegrationType::{GuildInstall, UserInstall};
        assert_eq!(Installation::required_by(&[]), Installation::default());

        let server = slash("ban", availability(vec![GuildInstall]));
        let anywhere = slash("roll", availability(vec![GuildInstall, UserInstall]));
        assert_eq!(
            Installation::required_by(&[server.clone(), anywhere.clone()]),
            Installation {
                guild_install: true,
                user_install: true,
            }
        );

        let servers_only = Installation {
            guild_install: true,
            user_install: false,
        };
        assert_eq!(
            check_installation(std::slice::from_ref(&server), servers_only),
            Ok(())
        );
        assert_eq!(
            check_installation(&[server.clone(), anywhere], servers_only),
            Err(InstallationError::UserInstallOff("/roll".to_owned()))
        );
        let users_only = Installation {
            guild_install: false,
            user_install: true,
        };
        assert_eq!(
            check_installation(&[server], users_only),
            Err(InstallationError::GuildInstallOff("/ban".to_owned()))
        );
    }

    #[test]
    fn keeps_the_install_settings_of_the_contexts_the_application_keeps() {
        let guild_settings = ApplicationIntegrationTypeConfig {
            oauth2_install_params: Some(InstallParams {
                permissions: Permissions::BAN_MEMBERS | Permissions::SEND_MESSAGES,
                scopes: vec!["applications.commands".to_owned(), "bot".to_owned()],
            }),
        };
        let current = ApplicationIntegrationMap {
            guild: Some(guild_settings.clone()),
            user: None,
        };
        let both = Installation {
            guild_install: true,
            user_install: true,
        };

        let config = installation_config(Some(&current), false, both);
        assert_eq!(config.guild, Some(guild_settings.clone()));
        assert_eq!(
            config.user,
            Some(ApplicationIntegrationTypeConfig {
                oauth2_install_params: Some(InstallParams {
                    permissions: Permissions::empty(),
                    scopes: vec!["applications.commands".to_owned()],
                }),
            })
        );
        assert_eq!(
            serde_json::to_value(&config).expect("json")["1"],
            serde_json::json!({
                "oauth2_install_params": { "permissions": "0", "scopes": ["applications.commands"] }
            })
        );

        // An application installed through its own URL takes no link settings.
        let custom = installation_config(Some(&current), true, both);
        assert_eq!(
            custom.user,
            Some(ApplicationIntegrationTypeConfig {
                oauth2_install_params: None,
            })
        );

        // A context the application stops accepting leaves the map.
        let servers_only = installation_config(
            Some(&config),
            false,
            Installation {
                guild_install: true,
                user_install: false,
            },
        );
        assert_eq!(servers_only.guild, Some(guild_settings));
        assert_eq!(servers_only.user, None);
        assert_eq!(
            serde_json::to_value(&servers_only).expect("json").get("1"),
            None
        );
    }

    #[test]
    fn asks_for_suggestions_a_handler_computes() {
        let program: disblock_program::Program = serde_json::from_str(
            r#"{"handlers":[
                {"trigger":{"type":"slash_subcommand","command":"shop","group":"items","subcommand":"buy","description":"Buy","options":[
                    {"name":"item","description":"Item","kind":"string"},
                    {"name":"count","description":"Count","kind":"integer"}]},
                 "actions":[{"type":"reply","content":"Done"}]},
                {"trigger":{"type":"autocomplete","command":"shop","group":"items","subcommand":"buy","option":"item"},
                 "actions":[{"type":"suggest","list":{"type":"text","value":"a"}}]}]}"#,
        )
        .expect("program");
        let compiled = program.compile().expect("compiles");
        let command = build(compiled.commands(), &[]).pop().expect("command");
        let command = serde_json::to_value(command).expect("json");
        let options = &command["options"][0]["options"][0]["options"];
        assert_eq!(options[0]["autocomplete"], true);
        assert_ne!(options[1]["autocomplete"], true);
    }
}
