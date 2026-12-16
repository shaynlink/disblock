//! Limits on slash command names, descriptions, options and choices.

use std::collections::HashSet;
use std::sync::LazyLock;

use regex::Regex;

use crate::model::{
    CommandAvailability, CommandOption, CommandOptionChoiceSpec, Localizations, OptionKind, Subflow,
};

use super::{
    DISCORD_LOCALES, HandlerError, MAX_ATTACHMENT_FILE_TYPES, MAX_CHOICE_NAME_LEN,
    MAX_CHOICE_VALUE_LEN, MAX_CHOICES, MAX_DESCRIPTION_LEN, MAX_INTEGER_OPTION_VALUE, MAX_NAME_LEN,
    MAX_NUMBER_OPTION_VALUE, MAX_OPTION_STRING_LENGTH, MAX_OPTIONS, MAX_SUBFLOW_PARAMETERS,
    MIN_INTEGER_OPTION_VALUE, SlashCommandSpec, SlashSubcommandSpec,
};

pub(super) fn check_name(name: &str) -> Result<(), HandlerError> {
    let valid = !name.is_empty()
        && name.len() <= MAX_NAME_LEN
        && name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_');
    if valid {
        Ok(())
    } else {
        Err(HandlerError::InvalidName(name.to_owned()))
    }
}

/// The characters Discord accepts in a translated slash command name.
static LOCALIZED_NAME: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[-_'\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$")
        .expect("the localized name pattern compiles")
});

/// The kind of command a name belongs to: menu commands keep capitals and
/// spaces, and have no description.
#[derive(Clone, Copy)]
pub(super) enum CommandShape {
    Slash,
    Menu,
}

fn check_locales(localizations: &Localizations) -> Result<(), HandlerError> {
    match localizations
        .keys()
        .find(|locale| !DISCORD_LOCALES.contains(&locale.as_str()))
    {
        Some(locale) => Err(HandlerError::UnknownLocale(locale.clone())),
        None => Ok(()),
    }
}

/// Discord refuses the whole command list over one bad translation, so each
/// is checked here: a known locale, and a name Discord takes.
pub(super) fn check_name_localizations(
    names: &Localizations,
    shape: CommandShape,
) -> Result<(), HandlerError> {
    check_locales(names)?;
    for (locale, name) in names {
        let valid = match shape {
            // A letter with a lowercase form must be written in it.
            CommandShape::Slash => LOCALIZED_NAME.is_match(name) && name.to_lowercase() == *name,
            CommandShape::Menu => !name.trim().is_empty() && name.chars().count() <= MAX_NAME_LEN,
        };
        if !valid {
            return Err(HandlerError::InvalidNameLocalization(locale.clone()));
        }
    }
    Ok(())
}

pub(super) fn check_description_localizations(
    descriptions: &Localizations,
) -> Result<(), HandlerError> {
    check_locales(descriptions)?;
    for (locale, description) in descriptions {
        if check_description(description).is_err() {
            return Err(HandlerError::InvalidDescriptionLocalization(locale.clone()));
        }
    }
    Ok(())
}

pub(super) fn check_localizations(
    availability: &CommandAvailability,
    shape: CommandShape,
) -> Result<(), HandlerError> {
    if matches!(shape, CommandShape::Menu) && !availability.description_localizations.is_empty() {
        return Err(HandlerError::MenuDescriptionLocalization);
    }
    check_name_localizations(&availability.name_localizations, shape)?;
    check_description_localizations(&availability.description_localizations)
}

pub(super) fn check_subflow_parameters(subflow: &Subflow) -> Result<(), HandlerError> {
    if subflow.parameters.len() > MAX_SUBFLOW_PARAMETERS {
        return Err(HandlerError::InvalidSubflowParameters(subflow.name.clone()));
    }
    let mut seen = HashSet::new();
    for parameter in &subflow.parameters {
        let valid = !parameter.is_empty()
            && parameter.len() <= MAX_NAME_LEN
            && parameter
                .bytes()
                .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_');
        if !valid || !seen.insert(parameter) {
            return Err(HandlerError::InvalidSubflowParameters(subflow.name.clone()));
        }
    }
    Ok(())
}

pub(super) fn check_description(description: &str) -> Result<(), HandlerError> {
    let length = description.chars().count();
    if length == 0 || length > MAX_DESCRIPTION_LEN || description.trim().is_empty() {
        Err(HandlerError::InvalidDescription)
    } else {
        Ok(())
    }
}

/// What a text counts for in a command's size: Discord only counts its
/// longest version, translations included.
fn longest(text: &str, localizations: &Localizations) -> usize {
    localizations
        .values()
        .map(String::as_str)
        .chain([text])
        .map(|version| version.chars().count())
        .max()
        .unwrap_or_default()
}

pub(super) fn option_char_count(option: &CommandOption) -> usize {
    longest(&option.name, &option.name_localizations)
        + longest(&option.description, &option.description_localizations)
        + option
            .choices
            .iter()
            .map(|choice| {
                longest(&choice.name, &choice.name_localizations)
                    + if option.kind == OptionKind::String {
                        choice.value.chars().count()
                    } else {
                        0
                    }
            })
            .sum::<usize>()
}

pub(super) fn subcommand_char_count(sub: &SlashSubcommandSpec) -> usize {
    longest(&sub.name, &sub.name_localizations)
        + longest(&sub.description, &sub.description_localizations)
        + sub.options.iter().map(option_char_count).sum::<usize>()
}

pub(super) fn slash_command_char_count(cmd: &SlashCommandSpec) -> usize {
    longest(&cmd.name, &cmd.availability.name_localizations)
        + longest(
            &cmd.description,
            &cmd.availability.description_localizations,
        )
        + cmd.options.iter().map(option_char_count).sum::<usize>()
        + cmd
            .subcommands
            .iter()
            .map(subcommand_char_count)
            .sum::<usize>()
        + cmd
            .groups
            .iter()
            .map(|group| {
                longest(&group.name, &group.name_localizations)
                    + group.description.chars().count()
                    + group
                        .subcommands
                        .iter()
                        .map(subcommand_char_count)
                        .sum::<usize>()
            })
            .sum::<usize>()
}

pub(super) fn check_options(options: &[CommandOption]) -> Result<(), (usize, HandlerError)> {
    if options.len() > MAX_OPTIONS {
        return Err((MAX_OPTIONS, HandlerError::TooManyOptions));
    }
    let mut seen = HashSet::with_capacity(options.len());
    let mut optional_seen = false;
    for (index, option) in options.iter().enumerate() {
        check_name(&option.name).map_err(|reason| (index, reason))?;
        check_description(&option.description).map_err(|reason| (index, reason))?;
        check_name_localizations(&option.name_localizations, CommandShape::Slash)
            .map_err(|reason| (index, reason))?;
        check_description_localizations(&option.description_localizations)
            .map_err(|reason| (index, reason))?;
        if !seen.insert(option.name.as_str()) {
            return Err((index, HandlerError::DuplicateOption(option.name.clone())));
        }
        if option.required && optional_seen {
            return Err((
                index,
                HandlerError::RequiredAfterOptional(option.name.clone()),
            ));
        }
        check_option_choices_and_autocomplete(option).map_err(|reason| (index, reason))?;
        check_option_constraints(option).map_err(|reason| (index, reason))?;
        optional_seen |= !option.required;
    }
    Ok(())
}

pub(super) fn check_option_constraints(option: &CommandOption) -> Result<(), HandlerError> {
    let has_value_bounds = option.min_value.is_some() || option.max_value.is_some();
    let has_length_bounds = option.min_length.is_some() || option.max_length.is_some();

    if has_value_bounds && !matches!(option.kind, OptionKind::Integer | OptionKind::Number) {
        return Err(HandlerError::UnsupportedOptionConstraint(
            option.name.clone(),
            "minimum and maximum values for integer or decimal options",
        ));
    }
    if has_length_bounds && option.kind != OptionKind::String {
        return Err(HandlerError::UnsupportedOptionConstraint(
            option.name.clone(),
            "minimum and maximum lengths for text options",
        ));
    }
    if !option.channel_types.is_empty() && option.kind != OptionKind::Channel {
        return Err(HandlerError::UnsupportedOptionConstraint(
            option.name.clone(),
            "channel type filters for channel options",
        ));
    }
    if !option.file_types.is_empty() && option.kind != OptionKind::Attachment {
        return Err(HandlerError::UnsupportedOptionConstraint(
            option.name.clone(),
            "attachment type filters for attachment options",
        ));
    }

    match option.kind {
        OptionKind::Integer => {
            let min = option
                .min_value
                .as_deref()
                .map(|value| parse_integer_option_bound(value, option, "minimum value"))
                .transpose()?;
            let max = option
                .max_value
                .as_deref()
                .map(|value| parse_integer_option_bound(value, option, "maximum value"))
                .transpose()?;
            if min.zip(max).is_some_and(|(min, max)| min > max) {
                return Err(HandlerError::InvalidOptionConstraintBounds(
                    option.name.clone(),
                    "value",
                ));
            }
        }
        OptionKind::Number => {
            let min = option
                .min_value
                .as_deref()
                .map(|value| parse_number_option_bound(value, option, "minimum value"))
                .transpose()?;
            let max = option
                .max_value
                .as_deref()
                .map(|value| parse_number_option_bound(value, option, "maximum value"))
                .transpose()?;
            if min.zip(max).is_some_and(|(min, max)| min > max) {
                return Err(HandlerError::InvalidOptionConstraintBounds(
                    option.name.clone(),
                    "value",
                ));
            }
        }
        OptionKind::String => {
            let min = option
                .min_length
                .as_deref()
                .map(|value| parse_string_option_bound(value, option, "minimum length", true))
                .transpose()?;
            let max = option
                .max_length
                .as_deref()
                .map(|value| parse_string_option_bound(value, option, "maximum length", false))
                .transpose()?;
            if min.zip(max).is_some_and(|(min, max)| min > max) {
                return Err(HandlerError::InvalidOptionConstraintBounds(
                    option.name.clone(),
                    "length",
                ));
            }
        }
        OptionKind::Attachment => {
            if option.file_types.len() > MAX_ATTACHMENT_FILE_TYPES {
                return Err(HandlerError::TooManyAttachmentFileTypes(
                    option.name.clone(),
                ));
            }
            let mut seen = HashSet::with_capacity(option.file_types.len());
            for file_type in &option.file_types {
                let trimmed = file_type.trim();
                let is_category = matches!(trimmed, "image" | "video" | "audio");
                let is_extension = trimmed.starts_with('.')
                    && trimmed.len() > 1
                    && !trimmed.contains(char::is_whitespace)
                    && !trimmed.contains(['/', '\\']);
                if !(is_category || is_extension) || !seen.insert(trimmed) {
                    return Err(HandlerError::InvalidOptionConstraint(
                        option.name.clone(),
                        "attachment type filter",
                    ));
                }
            }
        }
        _ => {}
    }

    Ok(())
}

pub(super) fn parse_integer_option_bound(
    value: &str,
    option: &CommandOption,
    name: &'static str,
) -> Result<i64, HandlerError> {
    let parsed = value
        .trim()
        .parse::<i64>()
        .ok()
        .filter(|value| (MIN_INTEGER_OPTION_VALUE..=MAX_INTEGER_OPTION_VALUE).contains(value));
    parsed.ok_or_else(|| HandlerError::InvalidOptionConstraint(option.name.clone(), name))
}

pub(super) fn parse_number_option_bound(
    value: &str,
    option: &CommandOption,
    name: &'static str,
) -> Result<f64, HandlerError> {
    let parsed = value
        .trim()
        .parse::<f64>()
        .ok()
        .filter(|value| value.is_finite() && value.abs() <= MAX_NUMBER_OPTION_VALUE);
    parsed.ok_or_else(|| HandlerError::InvalidOptionConstraint(option.name.clone(), name))
}

pub(super) fn parse_string_option_bound(
    value: &str,
    option: &CommandOption,
    name: &'static str,
    allows_zero: bool,
) -> Result<u16, HandlerError> {
    let parsed = value
        .trim()
        .parse::<u16>()
        .ok()
        .filter(|value| *value <= MAX_OPTION_STRING_LENGTH && (allows_zero || *value > 0));
    parsed.ok_or_else(|| HandlerError::InvalidOptionConstraint(option.name.clone(), name))
}

pub(super) fn check_option_choices_and_autocomplete(
    option: &CommandOption,
) -> Result<(), HandlerError> {
    let supports_choices = matches!(
        option.kind,
        OptionKind::String | OptionKind::Integer | OptionKind::Number
    );
    if (!option.choices.is_empty() || !option.autocomplete.is_empty()) && !supports_choices {
        return Err(HandlerError::ChoicesUnsupported(option.name.clone()));
    }
    if !option.choices.is_empty() && !option.autocomplete.is_empty() {
        return Err(HandlerError::ChoicesAndAutocompleteConflict(
            option.name.clone(),
        ));
    }
    if option.choices.len() > MAX_CHOICES || option.autocomplete.len() > MAX_CHOICES {
        return Err(HandlerError::TooManyChoices(option.name.clone()));
    }
    for CommandOptionChoiceSpec {
        name,
        value,
        name_localizations,
    } in &option.choices
    {
        let name_len = name.chars().count();
        if name_len == 0 || name_len > MAX_CHOICE_NAME_LEN || name.trim().is_empty() {
            return Err(HandlerError::InvalidChoice(
                option.name.clone(),
                name.clone(),
            ));
        }
        validate_choice_value(option.kind, &option.name, value)?;
        check_locales(name_localizations)?;
        for (locale, name) in name_localizations {
            if name.trim().is_empty() || name.chars().count() > MAX_CHOICE_NAME_LEN {
                return Err(HandlerError::InvalidChoiceLocalization(locale.clone()));
            }
        }
    }
    for suggestion in &option.autocomplete {
        validate_choice_value(option.kind, &option.name, suggestion)?;
    }
    Ok(())
}

pub(super) fn validate_choice_value(
    kind: OptionKind,
    option_name: &str,
    value: &str,
) -> Result<(), HandlerError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(HandlerError::InvalidChoice(
            option_name.to_owned(),
            value.to_owned(),
        ));
    }
    match kind {
        OptionKind::String => {
            if value.chars().count() > MAX_CHOICE_VALUE_LEN {
                return Err(HandlerError::InvalidChoice(
                    option_name.to_owned(),
                    value.to_owned(),
                ));
            }
        }
        OptionKind::Integer => {
            if trimmed.parse::<i64>().is_err() {
                return Err(HandlerError::InvalidChoice(
                    option_name.to_owned(),
                    value.to_owned(),
                ));
            }
        }
        OptionKind::Number => {
            let Ok(parsed) = trimmed.parse::<f64>() else {
                return Err(HandlerError::InvalidChoice(
                    option_name.to_owned(),
                    value.to_owned(),
                ));
            };
            if !parsed.is_finite() {
                return Err(HandlerError::InvalidChoice(
                    option_name.to_owned(),
                    value.to_owned(),
                ));
            }
        }
        _ => {}
    }
    Ok(())
}
