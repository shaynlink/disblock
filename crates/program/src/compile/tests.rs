use base64::Engine;

use crate::model::{
    ChannelFilter, CommandContext, CommandOptionChoiceSpec, EntitySelectKind, Handler,
    Localizations, ModalInputSpec, OptionKind, PollAnswerSpec, Program, TextInputStyle, Trigger,
};
use crate::run::EmojiRef;

use super::commands::option_char_count;
use super::parse::{decode_sticker_file, optional_guild_icon, parse_emoji, parse_id};
use super::*;

fn slash(name: &str, actions: Vec<Statement>) -> Handler {
    Handler {
        trigger: Trigger::SlashCommand {
            name: name.to_owned(),
            description: "A command".to_owned(),
            options: Vec::new(),
            default_permission: CommandPermission::Everyone,
            availability: CommandAvailability::default(),
        },
        actions,
    }
}

fn reply(content: &str) -> Statement {
    Statement::Reply {
        content: content.to_owned(),
        ephemeral: false,
        embeds: Vec::new(),
        components: Vec::new(),
        poll: None,
        attachments: Vec::new(),
    }
}

fn program(json: &str) -> Result<CompiledProgram, CompileError> {
    serde_json::from_str::<Program>(json)
        .expect("valid json")
        .compile()
}

#[test]
fn validates_discord_command_availability() {
    for (availability, expected) in [
        (r#""contexts":[]"#, "at least one Discord context"),
        (
            r#""integration_types":[]"#,
            "at least one Discord installation type",
        ),
        (
            r#""contexts":["private_channel"]"#,
            "PRIVATE_CHANNEL commands require USER_INSTALL",
        ),
    ] {
        let json = format!(
            r#"{{"handlers":[{{"trigger":{{"type":"slash_command","name":"open","description":"Open",{availability}}},"actions":[{{"type":"reply","content":"ok"}}]}}]}}"#
        );
        assert!(program(&json).unwrap_err().to_string().contains(expected));
    }
}

#[test]
fn validates_command_translations() {
    let slash = |translations: &str| {
        program(&format!(
            r#"{{"handlers":[{{"trigger":{{"type":"slash_command","name":"open","description":"Open",{translations}}},"actions":[{{"type":"reply","content":"ok"}}]}}]}}"#
        ))
    };
    slash(r#""name_localizations":{"fr":"ouvrir","hi":"खोलें","ja":"開く"},"description_localizations":{"fr":"Ouvrir"}"#)
        .expect("valid translations");
    for (translations, expected) in [
        (
            r#""name_localizations":{"fr-FR":"ouvrir"}"#,
            HandlerError::UnknownLocale("fr-FR".to_owned()),
        ),
        (
            r#""name_localizations":{"fr":"Ouvrir"}"#,
            HandlerError::InvalidNameLocalization("fr".to_owned()),
        ),
        (
            r#""name_localizations":{"fr":"ouvrir la porte"}"#,
            HandlerError::InvalidNameLocalization("fr".to_owned()),
        ),
        (
            r#""name_localizations":{"fr":""}"#,
            HandlerError::InvalidNameLocalization("fr".to_owned()),
        ),
        (
            r#""description_localizations":{"de":"   "}"#,
            HandlerError::InvalidDescriptionLocalization("de".to_owned()),
        ),
    ] {
        assert!(
            matches!(slash(translations), Err(CompileError::Handler { reason, .. }) if reason == expected),
            "{translations}"
        );
    }

    let menu = |translations: &str| {
        program(&format!(
            r#"{{"handlers":[{{"trigger":{{"type":"user_command","name":"Inspect User",{translations}}},"actions":[{{"type":"reply","content":"ok"}}]}}]}}"#
        ))
    };
    menu(r#""name_localizations":{"fr":"Inspecter le membre"}"#).expect("menu names keep spaces");
    assert!(matches!(
        menu(r#""description_localizations":{"fr":"Inspecter"}"#),
        Err(CompileError::Handler { reason, .. }) if reason == HandlerError::MenuDescriptionLocalization
    ));
}

#[test]
fn shares_availability_across_a_commands_subcommands() {
    let subcommand = |name: &str, availability: &str| {
        format!(
            r#"{{"trigger":{{"type":"slash_subcommand","command":"admin","subcommand":"{name}","description":"Run"{availability}}},"actions":[{{"type":"reply","content":"ok"}}]}}"#
        )
    };
    let dm = r#","contexts":["guild","bot_dm"]"#;
    let compiled = program(&format!(
        r#"{{"handlers":[{},{}]}}"#,
        subcommand("warn", dm),
        subcommand("kick", dm)
    ))
    .expect("matching availability");
    assert_eq!(
        compiled.commands()[0].availability.contexts,
        vec![CommandContext::Guild, CommandContext::BotDm]
    );

    assert!(matches!(
        program(&format!(
            r#"{{"handlers":[{},{}]}}"#,
            subcommand("warn", dm),
            subcommand("kick", "")
        )),
        Err(CompileError::Handler { reason, .. })
            if reason == HandlerError::ConflictingSubcommandAvailability("admin".to_owned())
    ));
}

#[test]
fn gathers_the_translations_subcommands_share() {
    let subcommand = |name: &str, translations: &str| {
        format!(
            r#"{{"trigger":{{"type":"slash_subcommand","command":"admin","group":"member","subcommand":"{name}","description":"Run"{translations}}},"actions":[{{"type":"reply","content":"ok"}}]}}"#
        )
    };
    let compile = |first: &str, second: &str| {
        program(&format!(
            r#"{{"handlers":[{},{}]}}"#,
            subcommand("warn", first),
            subcommand("kick", second)
        ))
    };
    let compiled = compile(
        r#","command_localizations":{"fr":"gestion"},"name_localizations":{"fr":"avertir"}"#,
        r#","command_localizations":{"fr":"gestion","de":"verwaltung"},"group_localizations":{"fr":"membre"}"#,
    )
    .expect("the subcommands agree");
    let command = &compiled.commands()[0];
    assert_eq!(
        command.availability.name_localizations,
        Localizations::from([
            ("de".to_owned(), "verwaltung".to_owned()),
            ("fr".to_owned(), "gestion".to_owned()),
        ])
    );
    let group = &command.groups[0];
    assert_eq!(group.name_localizations["fr"], "membre");
    assert_eq!(group.subcommands[0].name_localizations["fr"], "avertir");
    assert!(group.subcommands[1].name_localizations.is_empty());

    assert!(matches!(
        compile(
            r#","command_localizations":{"fr":"gestion"}"#,
            r#","command_localizations":{"fr":"admin"}"#,
        ),
        Err(CompileError::Handler { reason, .. })
            if reason == HandlerError::ConflictingLocalization("admin".to_owned(), "fr".to_owned())
    ));
    assert!(matches!(
        compile(r#","group_localizations":{"fr":"Un groupe"}"#, ""),
        Err(CompileError::Handler { reason, .. })
            if reason == HandlerError::InvalidNameLocalization("fr".to_owned())
    ));
}

#[test]
fn validates_option_and_choice_translations() {
    let option = |option: &str, choice: &str| {
        program(&format!(
            r#"{{"handlers":[{{"trigger":{{"type":"slash_command","name":"warn","description":"Warn","options":[{{"name":"reason","description":"Why","kind":"string"{option},"choices":[{{"name":"Spam","value":"spam"{choice}}}]}}]}},"actions":[{{"type":"reply","content":"ok"}}]}}]}}"#
        ))
    };
    option(
        r#","name_localizations":{"fr":"raison"},"description_localizations":{"fr":"Pourquoi"}"#,
        r#","name_localizations":{"fr":"Pourriel"}"#,
    )
    .expect("valid translations");
    for (option, expected) in [
        (
            option(r#","name_localizations":{"fr":"La raison"}"#, ""),
            HandlerError::InvalidNameLocalization("fr".to_owned()),
        ),
        (
            option(r#","description_localizations":{"fr":" "}"#, ""),
            HandlerError::InvalidDescriptionLocalization("fr".to_owned()),
        ),
        (
            option("", r#","name_localizations":{"fr":" "}"#),
            HandlerError::InvalidChoiceLocalization("fr".to_owned()),
        ),
        (
            option("", r#","name_localizations":{"xx":"Pourriel"}"#),
            HandlerError::UnknownLocale("xx".to_owned()),
        ),
    ] {
        assert!(matches!(option, Err(CompileError::Handler { reason, .. }) if reason == expected));
    }
}

#[test]
fn counts_only_the_longest_version_of_a_translated_text() {
    let option = |translation: usize| CommandOption {
        name: "a".to_owned(),
        description: "d".repeat(10),
        kind: OptionKind::String,
        required: false,
        choices: Vec::new(),
        autocomplete: Vec::new(),
        min_value: None,
        max_value: None,
        min_length: None,
        max_length: None,
        channel_types: Vec::new(),
        file_types: Vec::new(),
        name_localizations: Localizations::new(),
        description_localizations: Localizations::from([(
            "fr".to_owned(),
            "é".repeat(translation),
        )]),
    };
    assert_eq!(option_char_count(&option(4)), 11);
    assert_eq!(option_char_count(&option(40)), 41);
}

#[test]
fn reads_options_in_commands_available_outside_servers() {
    for trigger in [
        r#""type":"slash_command","name":"say","description":"Say""#,
        r#""type":"slash_subcommand","command":"say","subcommand":"it","description":"Say""#,
    ] {
        program(&format!(
            r#"{{"handlers":[{{"trigger":{{{trigger},"contexts":["bot_dm"],"integration_types":["user_install"],
                "options":[{{"name":"text","description":"Text","kind":"string","required":true}}]}},
                "actions":[{{"type":"set_variable","scope":"local","name":"x","value":{{"type":"option","name":"text"}}}}]}}]}}"#
        ))
        .expect(trigger);
    }
}

#[test]
fn rejects_server_actions_from_dm_or_user_installed_commands() {
    let program = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"role","description":"Role","contexts":["bot_dm"],"integration_types":["user_install"]},"actions":[{"type":"add_role","role_id":"123456789012345678"}]}]}"#,
    )
    .unwrap_err()
    .to_string();
    assert!(program.contains("`server action` cannot be used with a `slash command` trigger"));
}

#[test]
fn validates_guild_icon_data_uris() {
    assert_eq!(
        optional_guild_icon("data:image/png;base64,iVBORw0KGgo="),
        Ok(Some("data:image/png;base64,iVBORw0KGgo=".to_owned()))
    );
    assert_eq!(
        optional_guild_icon("https://example.com/icon.png"),
        Err(StepError::InvalidGuildIcon)
    );
    assert_eq!(
        optional_guild_icon("data:image/png;base64,not valid!"),
        Err(StepError::InvalidGuildIcon)
    );
}

#[test]
fn decodes_and_limits_sticker_files() {
    assert_eq!(decode_sticker_file("AQID"), Ok(vec![1, 2, 3]));
    assert_eq!(
        decode_sticker_file("not base64!"),
        Err(StepError::InvalidStickerFile)
    );
    let oversized =
        base64::engine::general_purpose::STANDARD.encode(vec![0_u8; MAX_STICKER_FILE_BYTES + 1]);
    assert_eq!(
        decode_sticker_file(&oversized),
        Err(StepError::StickerFileTooLarge)
    );
}

#[test]
fn compiles_a_valid_program() {
    let program = Program {
        handlers: vec![
            slash("hello", vec![reply("Hi {user}!")]),
            Handler {
                trigger: Trigger::MemberJoin {},
                actions: vec![Statement::AddRole {
                    role_id: "123456789012345678".to_owned(),
                }],
            },
        ],
        ..Program::default()
    };
    let compiled = program.compile().expect("valid program");
    assert_eq!(compiled.commands().len(), 1);
    assert!(!compiled.uses_saved_variables());
    assert_eq!(
        compiled.gateway_needs(),
        GatewayNeeds {
            members: true,
            ..GatewayNeeds::default()
        }
    );
}

#[test]
fn rejects_invalid_and_duplicate_names() {
    let program = Program {
        handlers: vec![slash("Hello", vec![reply("hi")])],
        ..Program::default()
    };
    assert_eq!(
        program.compile(),
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::InvalidName("Hello".to_owned()),
        })
    );

    let program = Program {
        handlers: vec![slash("hi", vec![reply("a")]), slash("hi", vec![reply("b")])],
        ..Program::default()
    };
    assert_eq!(
        program.compile(),
        Err(CompileError::Handler {
            handler: 1,
            reason: HandlerError::DuplicateCommand("hi".to_owned()),
        })
    );
}

#[test]
fn locates_errors_inside_branches() {
    let error = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"wait","seconds":1},
            {"type":"if","condition":{"type":"boolean","value":true},
             "then":[{"type":"reply","content":"welcome"}]}
        ]}]}"#,
    )
    .expect_err("reply is not available on member join");
    assert_eq!(
        error.to_string(),
        "trigger #1: step 2 › then › step 1: `reply` cannot be used with a `member join` trigger"
    );
}

#[test]
fn checks_variables_options_and_waits() {
    let bad_variable = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"set_variable","scope":"member","name":"Bad Name","value":{"type":"number","value":1}}
        ]}]}"#,
    );
    assert!(matches!(
        bad_variable,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::InvalidVariableName(_),
                ..
            },
            ..
        })
    ));

    let unknown_option = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"say","description":"Say"},"actions":[
            {"type":"set_variable","scope":"local","name":"x","value":{"type":"option","name":"text"}}
        ]}]}"#,
    );
    assert!(matches!(
        unknown_option,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::UnknownOption(_),
                ..
            },
            ..
        })
    ));

    let local_compare_and_set = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"compare_and_set_variable","scope":"local","name":"count","expected":{"type":"number","value":0},"value":{"type":"number","value":1},"result_var":"updated"}
        ]}]}"#,
    );
    assert!(matches!(
        local_compare_and_set,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::AtomicVariableMustBePersistent,
                ..
            },
            ..
        })
    ));

    let local_ttl = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"set_variable_ttl","scope":"local","name":"code","value":{"type":"text","value":"123456"},"ttl_seconds":{"type":"number","value":60}}
        ]}]}"#,
    );
    assert!(matches!(
        local_ttl,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::TtlVariableMustBePersistent,
                ..
            },
            ..
        })
    ));

    let local_variable_keys = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"set_variable","scope":"member","name":"keys","value":{"type":"variable_keys","scope":"local","prefix":"ticket_"}}
        ]}]}"#,
    );
    assert!(matches!(
        local_variable_keys,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::VariableKeysMustBePersistent,
                ..
            },
            ..
        })
    ));

    let local_computed_variable = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"set_variable","scope":"member","name":"value","value":{"type":"stored_variable","scope":"local","name":{"type":"text","value":"ticket_1"}}}
        ]}]}"#,
    );
    assert!(matches!(
        local_computed_variable,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::StoredVariableMustBePersistent,
                ..
            },
            ..
        })
    ));

    let local_computed_write = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"set_stored_variable","scope":"local","name":{"type":"text","value":"ticket_1"},"value":{"type":"number","value":1}}
        ]}]}"#,
    );
    assert!(matches!(
        local_computed_write,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::SetStoredVariableMustBePersistent,
                ..
            },
            ..
        })
    ));

    let long_wait = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[{"type":"wait","seconds":301}]}]}"#,
    );
    assert!(matches!(
        long_wait,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::InvalidWait,
                ..
            },
            ..
        })
    ));

    let bad_timeout = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"timeout","member_id":"123456789012345678","seconds":2419201}
        ]}]}"#,
    );
    assert!(matches!(
        bad_timeout,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::InvalidTimeout,
                ..
            },
            ..
        })
    ));

    let delete_from_command = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"clean","description":"Clean"},"actions":[
            {"type":"delete_message"}
        ]}]}"#,
    );
    assert!(matches!(
        delete_from_command,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::NotAvailable {
                    action: "delete message",
                    ..
                },
                ..
            },
            ..
        })
    ));
}

#[test]
fn detects_saved_variables_in_steps_and_templates() {
    let in_step = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"change_variable","scope":"server","name":"joins","by":{"type":"number","value":1}}
        ]}]}"#,
    )
    .expect("valid");
    assert!(in_step.uses_saved_variables());

    let in_template = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"xp","description":"XP"},"actions":[
            {"type":"reply","content":"You have {member:xp} XP"}
        ]}]}"#,
    )
    .expect("valid");
    assert!(in_template.uses_saved_variables());
    assert_eq!(in_template.saved_variable_count(), 1);
}

#[test]
fn limits_nesting() {
    let mut statement = reply("deep");
    for _ in 0..=MAX_NESTING {
        statement = Statement::If {
            condition: Expr::Boolean { value: true },
            then_branch: vec![statement],
            else_branch: Vec::new(),
        };
    }
    let program = Program {
        handlers: vec![slash("deep", vec![statement])],
        ..Program::default()
    };
    assert!(matches!(
        program.compile(),
        Err(CompileError::Handler {
            reason: HandlerError::TooDeep,
            ..
        })
    ));
}

#[test]
fn rejects_required_option_after_optional_one() {
    let option = |name: &str, required| CommandOption {
        name: name.to_owned(),
        description: "An option".to_owned(),
        kind: OptionKind::String,
        required,
        choices: Vec::new(),
        autocomplete: Vec::new(),
        min_value: None,
        max_value: None,
        min_length: None,
        max_length: None,
        channel_types: Vec::new(),
        file_types: Vec::new(),
        name_localizations: Localizations::new(),
        description_localizations: Localizations::new(),
    };
    let program = Program {
        handlers: vec![Handler {
            trigger: Trigger::SlashCommand {
                name: "say".to_owned(),
                description: "Say something".to_owned(),
                options: vec![option("a", false), option("b", true)],
                default_permission: CommandPermission::Everyone,
                availability: CommandAvailability::default(),
            },
            actions: vec![reply("{option.a}")],
        }],
        ..Program::default()
    };
    assert_eq!(
        program.compile(),
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::RequiredAfterOptional("b".to_owned()),
        })
    );
}

#[test]
fn validates_discord_option_constraints() {
    let program: Program = serde_json::from_str(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"configure","description":"Configure the bot","options":[{"name":"title","description":"A title","kind":"string","min_length":"2","max_length":"64"},{"name":"count","description":"A count","kind":"integer","min_value":"1","max_value":"10"},{"name":"ratio","description":"A ratio","kind":"number","min_value":"-1.5","max_value":"3.5"},{"name":"destination","description":"A channel","kind":"channel","channel_types":["text","forum","stage","category","media"]},{"name":"file","description":"A file","kind":"attachment","file_types":["image",".pdf"]}]},"actions":[{"type":"reply","content":"Done"}]}]}"#,
    )
    .expect("valid program");
    assert!(program.compile().is_ok());

    let invalid: Program = serde_json::from_str(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"configure","description":"Configure the bot","options":[{"name":"count","description":"A count","kind":"integer","min_value":"10","max_value":"1"}]},"actions":[{"type":"reply","content":"Done"}]}]}"#,
    )
    .expect("valid JSON");
    assert!(matches!(
        invalid.compile(),
        Err(CompileError::Handler {
            reason: HandlerError::InvalidOptionConstraintBounds(_, "value"),
            ..
        })
    ));
}

#[test]
fn enforces_choice_lengths_and_command_total_characters() {
    let make_choice = |name: String, value: String| CommandOptionChoiceSpec {
        name,
        value,
        name_localizations: Localizations::new(),
    };
    let make_option = |name: &str, choices: Vec<CommandOptionChoiceSpec>| CommandOption {
        name: name.to_owned(),
        description: "d".repeat(100),
        kind: OptionKind::String,
        required: false,
        choices,
        autocomplete: Vec::new(),
        min_value: None,
        max_value: None,
        min_length: None,
        max_length: None,
        channel_types: Vec::new(),
        file_types: Vec::new(),
        name_localizations: Localizations::new(),
        description_localizations: Localizations::new(),
    };

    // Choice name over 100 chars fails.
    let too_long_choice_name = Program {
        handlers: vec![Handler {
            trigger: Trigger::SlashCommand {
                name: "cmd".to_owned(),
                description: "desc".to_owned(),
                options: vec![make_option(
                    "opt",
                    vec![make_choice(
                        "a".repeat(MAX_CHOICE_NAME_LEN + 1),
                        "v".to_owned(),
                    )],
                )],
                default_permission: CommandPermission::Everyone,
                availability: CommandAvailability::default(),
            },
            actions: vec![reply("ok")],
        }],
        ..Program::default()
    };
    assert!(matches!(
        too_long_choice_name.compile(),
        Err(CompileError::Handler {
            reason: HandlerError::InvalidChoice(_, _),
            ..
        })
    ));

    // Choice value over 100 chars fails.
    let too_long_choice_value = Program {
        handlers: vec![Handler {
            trigger: Trigger::SlashCommand {
                name: "cmd".to_owned(),
                description: "desc".to_owned(),
                options: vec![make_option(
                    "opt",
                    vec![make_choice(
                        "ok".to_owned(),
                        "v".repeat(MAX_CHOICE_VALUE_LEN + 1),
                    )],
                )],
                default_permission: CommandPermission::Everyone,
                availability: CommandAvailability::default(),
            },
            actions: vec![reply("ok")],
        }],
        ..Program::default()
    };
    assert!(matches!(
        too_long_choice_value.compile(),
        Err(CompileError::Handler {
            reason: HandlerError::InvalidChoice(_, _),
            ..
        })
    ));

    // Total characters across command, options and choices > 4000 fails.
    // 1 option with 20 choices of (name 100 + value 100) = 4000 chars + option(3 + 100) + cmd(3 + 4) > 4000.
    let big_choices: Vec<_> = (0..20)
        .map(|i| make_choice(format!("{i:0>100}"), "v".repeat(100)))
        .collect();
    let over_total = Program {
        handlers: vec![Handler {
            trigger: Trigger::SlashCommand {
                name: "cmd".to_owned(),
                description: "desc".to_owned(),
                options: vec![make_option("opt", big_choices)],
                default_permission: CommandPermission::Everyone,
                availability: CommandAvailability::default(),
            },
            actions: vec![reply("ok")],
        }],
        ..Program::default()
    };
    assert_eq!(
        over_total.compile(),
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::CommandTooLong("cmd".to_owned()),
        })
    );

    // Exactly 4000 characters succeeds.
    let exact_choices: Vec<_> = (0..19)
        .map(|i| make_choice(format!("{i:0>100}"), "v".repeat(100)))
        .collect();
    // 19 * 200 = 3800; option name(3) + desc(100) = 103; command name(3) + desc(94) = 97 -> 4000 total.
    let exact_total = Program {
        handlers: vec![Handler {
            trigger: Trigger::SlashCommand {
                name: "cmd".to_owned(),
                description: "d".repeat(94),
                options: vec![make_option("opt", exact_choices)],
                default_permission: CommandPermission::Everyone,
                availability: CommandAvailability::default(),
            },
            actions: vec![reply("ok")],
        }],
        ..Program::default()
    };
    assert!(exact_total.compile().is_ok());
}

#[test]
fn parses_ids_and_emojis() {
    assert_eq!(parse_id("123456789012345678"), Ok(123_456_789_012_345_678));
    assert!(parse_id("12").is_err());
    assert!(parse_id("abc").is_err());

    assert_eq!(parse_emoji("👍"), Ok(EmojiRef::Unicode("👍".to_owned())));
    let custom = EmojiRef::Custom {
        name: "party".to_owned(),
        id: 123_456_789_012_345_678,
        animated: false,
    };
    assert_eq!(parse_emoji("party:123456789012345678"), Ok(custom.clone()));
    assert_eq!(
        parse_emoji("<:party:123456789012345678>"),
        Ok(custom.clone())
    );
    assert_eq!(
        parse_emoji("<a:party:123456789012345678>"),
        Ok(EmojiRef::Custom {
            name: "party".to_owned(),
            id: 123_456_789_012_345_678,
            animated: true,
        })
    );
    assert_eq!(parse_emoji("1️⃣"), Ok(EmojiRef::Unicode("1️⃣".to_owned())));
    assert!(parse_emoji("1").is_err());
    assert!(parse_emoji("thumbs up").is_err());
}

#[test]
fn validates_rich_messages_and_component_triggers() {
    let rich = program(
        r##"{"handlers":[
            {"trigger":{"type":"slash_command","name":"panel","description":"Panel"},
             "actions":[
                {"type":"reply","content":"","embeds":[{"title":"Rules","description":"Be nice","color":"#5865F2","fields":[{"name":"Rule 1","value":"Respect","inline":true}]}],
                 "components":[
                    {"type":"buttons","buttons":[{"type":"action","id":"accept","label":"Accept","style":"success","emoji":"✅"}]},
                    {"type":"select_menu","id":"color","placeholder":"Pick color","options":[{"label":"Red","value":"red"},{"label":"Blue","value":"blue"}]}
                 ]}
             ]},
            {"trigger":{"type":"button_click","id":"accept"},"actions":[{"type":"reply","content":"Accepted","ephemeral":true},{"type":"update_message","content":"Updated"}]},
            {"trigger":{"type":"select_menu","id":"color"},"actions":[{"type":"set_variable","scope":"member","name":"color","value":{"type":"selected"}},{"type":"reply","content":"{selected}"}]}
        ]}"##,
    )
    .expect("valid rich program");
    assert!(rich.uses_saved_variables());
    assert_eq!(rich.gateway_needs(), GatewayNeeds::default());

    assert!(program(
        r#"{"handlers":[{"trigger":{"type":"button_click","id":"a"},"actions":[{"type":"reply","content":""}]}]}"#
    ).is_err());

    assert!(program(
        r#"{"handlers":[{"trigger":{"type":"button_click","id":"a"},"actions":[{"type":"reply","content":"x","components":[{"type":"buttons","buttons":[{"type":"action","id":"same","label":"1","style":"primary"},{"type":"action","id":"same","label":"2","style":"secondary"}]}]}]}]}"#
    ).is_err());

    assert!(
        program(
            r#"{"handlers":[
            {"trigger":{"type":"button_click","id":"a"},"actions":[{"type":"reply","content":"1"}]},
            {"trigger":{"type":"button_click","id":"a"},"actions":[{"type":"reply","content":"2"}]}
        ]}"#
        )
        .is_err()
    );

    assert!(program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"x","description":"x"},"actions":[{"type":"update_message","content":"no"}]}]}"#
    ).is_err());

    assert!(program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[{"type":"edit_original_interaction_response","content":"no"}]}]}"#
    ).is_err());

    assert!(program(
        r#"{"handlers":[{"trigger":{"type":"button_click","id":"a"},"actions":[{"type":"reply","content":"{selected}","components":[]}]}]}"#
    ).is_ok());

    assert!(program(
        r#"{"handlers":[{"trigger":{"type":"button_click","id":"a"},"actions":[{"type":"set_variable","scope":"local","name":"v","value":{"type":"selected"}}]}]}"#
    ).is_err());
}

#[test]
fn diagnoses_nested_step_and_expression_locations() {
    let nested_expr = serde_json::from_str::<Program>(
        r#"{"handlers":[
            {"trigger":{"type":"slash_command","name":"ok","description":"ok"},"actions":[{"type":"reply","content":"hi"}]},
            {"trigger":{"type":"member_join"},"actions":[
                {"type":"wait","seconds":1},
                {"type":"if","condition":{"type":"boolean","value":true},
                 "then":[
                    {"type":"if","condition":{"type":"and","left":{"type":"boolean","value":true},"right":{"type":"has_role","role_id":"bad"}},
                     "then":[{"type":"stop"}]}
                 ]}
            ]}
        ]}"#,
    )
    .unwrap()
    .compile_diagnosed()
    .expect_err("invalid role id in nested expr");
    assert_eq!(
        *nested_expr.location,
        ErrorLocation {
            handler: 1,
            subflow: None,
            canvas: None,
            option: None,
            steps: vec![
                StepRef {
                    index: 1,
                    branch: Some(Branch::Then),
                    case: None,
                },
                StepRef {
                    index: 0,
                    branch: None,
                    case: None,
                },
            ],
            expr: vec![0, 1],
            embed: None,
            component: None,
        }
    );

    let bad_option = serde_json::from_str::<Program>(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"p","description":"p",
            "options":[
                {"name":"first","description":"ok","kind":"string","required":false},
                {"name":"second","description":"ok","kind":"string","required":true}
            ]},"actions":[{"type":"reply","content":"hi"}]}]}"#,
    )
    .unwrap()
    .compile_diagnosed()
    .expect_err("required after optional");
    assert_eq!(*bad_option.location, ErrorLocation::option(0, 1));
}

#[test]
fn locates_errors_inside_switch_cases() {
    let diagnose = |second_case: &str, second_action: &str, default: &str| {
        serde_json::from_str::<Program>(&format!(
            r#"{{"handlers":[{{"trigger":{{"type":"member_join"}},"actions":[
                {{"type":"switch","value":{{"type":"text","value":"a"}},
                 "cases":[
                    {{"value":{{"type":"text","value":"a"}},"then":[{{"type":"stop"}}]}},
                    {{"value":{second_case},"then":[{second_action}]}}
                 ],
                 "default":[{default}]}}
            ]}}]}}"#
        ))
        .unwrap()
        .compile_diagnosed()
        .expect_err("the switch holds an error")
    };
    let text = r#"{"type":"text","value":"b"}"#;
    let stop = r#"{"type":"stop"}"#;
    let reply = r#"{"type":"reply","content":"welcome"}"#;
    let switch = |branch, case| StepRef {
        index: 0,
        branch,
        case,
    };
    let action = StepRef {
        index: 0,
        branch: None,
        case: None,
    };

    let in_case = diagnose(text, reply, stop);
    assert_eq!(
        in_case.location.steps,
        [switch(Some(Branch::Then), Some(1)), action]
    );
    assert_eq!(
        in_case.error.to_string(),
        "trigger #1: step 1 › case 2 › step 1: `reply` cannot be used with a `member join` trigger"
    );

    let in_value = diagnose(r#"{"type":"has_role","role_id":"bad"}"#, stop, stop);
    assert_eq!(in_value.location.steps, [switch(None, Some(1))]);
    assert_eq!(in_value.location.expr, [0]);

    let in_default = diagnose(text, stop, reply);
    assert_eq!(
        in_default.location.steps,
        [switch(Some(Branch::Else), None), action]
    );
}

#[test]
fn diagnoses_embed_and_component_locations() {
    let embed_part = serde_json::from_str::<Program>(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"p","description":"p"},"actions":[
            {"type":"reply","content":"","embeds":[
                {"title":"A","fields":[{"name":"k","value":"v"},{"name":"","value":"x"}]}
            ]}
        ]}]}"#,
    )
    .unwrap()
    .compile_diagnosed()
    .expect_err("empty field name");
    assert_eq!(
        *embed_part.location,
        ErrorLocation {
            handler: 0,
            subflow: None,
            canvas: None,
            option: None,
            steps: vec![StepRef {
                index: 0,
                branch: None,
                case: None,
            }],
            expr: Vec::new(),
            embed: Some(EmbedLocation {
                index: 0,
                part: Some(EmbedPart::Field { index: 1 }),
            }),
            component: None,
        }
    );

    let select_opt = serde_json::from_str::<Program>(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"p","description":"p"},"actions":[
            {"type":"reply","content":"pick","components":[
                {"type":"select_menu","id":"m","options":[{"label":"A","value":"same"},{"label":"B","value":"same"}]}
            ]}
        ]}]}"#,
    )
    .unwrap()
    .compile_diagnosed()
    .expect_err("duplicate option value");
    assert_eq!(
        *select_opt.location,
        ErrorLocation {
            handler: 0,
            subflow: None,
            canvas: None,
            option: None,
            steps: vec![StepRef {
                index: 0,
                branch: None,
                case: None,
            }],
            expr: Vec::new(),
            embed: None,
            component: Some(ComponentLocation {
                row: 0,
                child: None,
                button: None,
                option: Some(1),
            }),
        }
    );
}

#[test]
fn compiles_member_leave_reactions_and_schedules() {
    let program = Program {
        handlers: vec![
            Handler {
                trigger: Trigger::MemberLeave {},
                actions: vec![Statement::SendMessage {
                    channel_id: "123456789012345678".to_owned(),
                    content: "Bye {user.name}".to_owned(),
                    embeds: Vec::new(),
                    components: Vec::new(),
                    poll: None,
                    attachments: Vec::new(),
                    reply_to_message_id: None,
                }],
            },
            Handler {
                trigger: Trigger::ReactionAdd {
                    emoji: Some("👍".to_owned()),
                    message_id: Some("123456789012345679".to_owned()),
                },
                actions: vec![Statement::AddRole {
                    role_id: "123456789012345680".to_owned(),
                }],
            },
            Handler {
                trigger: Trigger::ReactionRemove {
                    emoji: Some("<:star:123456789012345681>".to_owned()),
                    message_id: None,
                },
                actions: vec![Statement::React {
                    emoji: "👀".to_owned(),
                }],
            },
            Handler {
                trigger: Trigger::Schedule {
                    interval: 2,
                    unit: ScheduleUnit::Hours,
                },
                actions: vec![Statement::SendMessage {
                    channel_id: "123456789012345678".to_owned(),
                    content: "Hourly check".to_owned(),
                    embeds: Vec::new(),
                    components: Vec::new(),
                    poll: None,
                    attachments: Vec::new(),
                    reply_to_message_id: None,
                }],
            },
        ],
        ..Program::default()
    };

    let compiled = program.compile().expect("new event triggers compile");
    assert_eq!(
        compiled.gateway_needs(),
        GatewayNeeds {
            members: true,
            reactions: true,
            ..GatewayNeeds::default()
        }
    );
    assert_eq!(
        compiled.schedules(),
        vec![ScheduleSpec {
            interval: 2,
            unit: ScheduleUnit::Hours
        }]
    );
}

#[test]
fn compiles_unfiltered_message_and_update_triggers() {
    let compiled = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"message_create"},"actions":[{"type":"stop"}]},
                {"trigger":{"type":"channel_update"},"actions":[{"type":"stop"}]},
                {"trigger":{"type":"role_update"},"actions":[{"type":"stop"}]}
            ]
        }"#,
    )
    .expect("new primitive triggers compile");
    assert_eq!(
        compiled.gateway_needs(),
        GatewayNeeds {
            servers: true,
            messages: true,
            ..GatewayNeeds::default()
        }
    );
}

#[test]
fn compiles_one_shot_unix_timestamp_triggers() {
    let compiled = Program {
        handlers: vec![Handler {
            trigger: Trigger::AtTime {
                timestamp: 1_800_000_000,
            },
            actions: vec![Statement::Stop {}],
        }],
        ..Program::default()
    }
    .compile()
    .expect("one-shot trigger compiles");
    assert_eq!(
        compiled.at_times(),
        vec![AtTimeSpec {
            timestamp: 1_800_000_000,
        }]
    );

    let invalid = Program {
        handlers: vec![Handler {
            trigger: Trigger::AtTime { timestamp: 0 },
            actions: vec![Statement::Stop {}],
        }],
        ..Program::default()
    }
    .compile_diagnosed()
    .expect_err("zero timestamp is invalid");
    assert!(matches!(invalid.error, CompileError::Handler { .. }));
}

#[test]
fn validates_reaction_triggers_and_schedules() {
    let bad_emoji = Program {
        handlers: vec![Handler {
            trigger: Trigger::ReactionAdd {
                emoji: Some("thumbsup".to_owned()),
                message_id: None,
            },
            actions: vec![reply("hi")],
        }],
        ..Program::default()
    };
    assert_eq!(
        bad_emoji.compile(),
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::InvalidEmoji("thumbsup".to_owned()),
        })
    );

    let bad_message_id = Program {
        handlers: vec![Handler {
            trigger: Trigger::ReactionRemove {
                emoji: None,
                message_id: Some("not-an-id".to_owned()),
            },
            actions: vec![reply("hi")],
        }],
        ..Program::default()
    };
    assert_eq!(
        bad_message_id.compile(),
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::InvalidMessageId("not-an-id".to_owned()),
        })
    );

    let bad_schedule = Program {
        handlers: vec![Handler {
            trigger: Trigger::Schedule {
                interval: 31,
                unit: ScheduleUnit::Days,
            },
            actions: vec![Statement::Stop {}],
        }],
        ..Program::default()
    };
    assert_eq!(
        bad_schedule.compile(),
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::InvalidSchedule,
        })
    );
}

#[test]
fn rejects_incompatible_actions_and_vars_on_new_triggers() {
    let leave_role = Program {
        handlers: vec![Handler {
            trigger: Trigger::MemberLeave {},
            actions: vec![Statement::AddRole {
                role_id: "123456789012345678".to_owned(),
            }],
        }],
        ..Program::default()
    };
    assert!(matches!(
        leave_role.compile(),
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::NotAvailable {
                    action: "add role",
                    trigger: "member leave"
                },
                ..
            },
            ..
        })
    ));

    let remove_has_role = Program {
        handlers: vec![Handler {
            trigger: Trigger::ReactionRemove {
                emoji: None,
                message_id: None,
            },
            actions: vec![Statement::If {
                condition: Expr::HasRole {
                    role_id: "123456789012345678".to_owned(),
                },
                then_branch: vec![Statement::Stop {}],
                else_branch: Vec::new(),
            }],
        }],
        ..Program::default()
    };
    assert!(matches!(
        remove_has_role.compile(),
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::NotAvailable {
                    action: "role check",
                    trigger: "reaction removed"
                },
                ..
            },
            ..
        })
    ));

    let schedule_saved_var = Program {
        handlers: vec![Handler {
            trigger: Trigger::Schedule {
                interval: 5,
                unit: ScheduleUnit::Minutes,
            },
            actions: vec![Statement::SetVariable {
                scope: Scope::Server,
                name: "count".to_owned(),
                value: Expr::Number { value: 1 },
            }],
        }],
        ..Program::default()
    };
    assert!(matches!(
        schedule_saved_var.compile(),
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::NotAvailable {
                    action: "saved variable",
                    trigger: "scheduled task"
                },
                ..
            },
            ..
        })
    ));
}

#[test]
fn compiles_subcommands_context_commands_modals_polls_and_threads() {
    let program = Program {
        handlers: vec![
            Handler {
                trigger: Trigger::SlashSubcommand {
                    command: "admin".to_owned(),
                    group: Some("user".to_owned()),
                    subcommand: "warn".to_owned(),
                    description: "Warn a member".to_owned(),
                    options: vec![CommandOption {
                        name: "severity".to_owned(),
                        description: "Severity".to_owned(),
                        kind: OptionKind::String,
                        required: true,
                        choices: vec![CommandOptionChoiceSpec {
                            name: "Low".to_owned(),
                            value: "low".to_owned(),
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
                    command_localizations: Localizations::new(),
                    group_localizations: Localizations::new(),
                    availability: CommandAvailability::default(),
                },
                actions: vec![Statement::ShowModal {
                    id: "warn_modal".to_owned(),
                    title: "Warn details".to_owned(),
                    inputs: vec![ModalInputSpec {
                        id: "reason".to_owned(),
                        label: "Reason".to_owned(),
                        style: TextInputStyle::Paragraph,
                        placeholder: Some("Explain why".to_owned()),
                        required: true,
                        min_length: Some(3),
                        max_length: Some(200),
                        value: None,
                    }],
                }],
            },
            Handler {
                trigger: Trigger::ModalSubmit {
                    id: "warn_modal".to_owned(),
                },
                actions: vec![Statement::Reply {
                    content: "Submitted: {modal.reason}".to_owned(),
                    ephemeral: true,
                    embeds: Vec::new(),
                    components: vec![ComponentRow::EntitySelectMenu {
                        id: "pick_channel".to_owned(),
                        kind: EntitySelectKind::Channel,
                        placeholder: Some("Pick channel".to_owned()),
                        min_values: Some(1),
                        max_values: Some(1),
                        disabled: false,
                        channel_types: vec![ChannelFilter::Text],
                    }],
                    poll: None,
                    attachments: vec![AttachmentSpec {
                        filename: "log.txt".to_owned(),
                        content: "Warned by {user.name}".to_owned(),
                        canvas: None,
                    }],
                }],
            },
            Handler {
                trigger: Trigger::UserCommand {
                    name: "Inspect Member".to_owned(),
                    default_permission: CommandPermission::Everyone,
                    availability: CommandAvailability::default(),
                },
                actions: vec![reply("User {target} ({target.id})")],
            },
            Handler {
                trigger: Trigger::MessageCommand {
                    name: "Create Poll Thread".to_owned(),
                    default_permission: CommandPermission::Everyone,
                    availability: CommandAvailability::default(),
                },
                actions: vec![
                    Statement::CreateThreadFromMessage {
                        name: "Discussion".to_owned(),
                        auto_archive_minutes: Some(1440),
                    },
                    Statement::Reply {
                        content: "".to_owned(),
                        ephemeral: false,
                        embeds: Vec::new(),
                        components: Vec::new(),
                        poll: Some(PollSpec {
                            question: "Agree?".to_owned(),
                            answers: vec![
                                PollAnswerSpec {
                                    text: "Yes".to_owned(),
                                    emoji: Some("👍".to_owned()),
                                },
                                PollAnswerSpec {
                                    text: "No".to_owned(),
                                    emoji: None,
                                },
                            ],
                            duration_hours: 24,
                            allow_multiselect: false,
                        }),
                        attachments: Vec::new(),
                    },
                ],
            },
            Handler {
                trigger: Trigger::AutoModExecution { rule_id: None },
                actions: vec![Statement::SendMessage {
                    channel_id: "123456789012345678".to_owned(),
                    content: "AutoMod hit: {automod.keyword}".to_owned(),
                    embeds: Vec::new(),
                    components: Vec::new(),
                    poll: None,
                    attachments: Vec::new(),
                    reply_to_message_id: None,
                }],
            },
        ],
        ..Program::default()
    };

    let compiled = program.compile().expect("new features compile");
    assert_eq!(compiled.commands().len(), 1);
    assert_eq!(compiled.commands()[0].groups.len(), 1);
    assert_eq!(compiled.context_commands().len(), 2);
    assert!(compiled.gateway_needs().automod);

    // Modal after reply must fail.
    let modal_after_reply = Program {
        handlers: vec![slash(
            "bad",
            vec![
                reply("first"),
                Statement::ShowModal {
                    id: "m".to_owned(),
                    title: "Title".to_owned(),
                    inputs: vec![ModalInputSpec {
                        id: "f".to_owned(),
                        label: "Field".to_owned(),
                        style: TextInputStyle::Short,
                        placeholder: None,
                        required: true,
                        min_length: None,
                        max_length: None,
                        value: None,
                    }],
                },
            ],
        )],
        ..Program::default()
    };
    assert!(matches!(
        modal_after_reply.compile(),
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::ModalNotFirstResponse,
                ..
            },
            ..
        })
    ));

    let defer_after_reply = Program {
        handlers: vec![slash(
            "bad-defer",
            vec![
                reply("first"),
                Statement::DeferInteraction { ephemeral: false },
            ],
        )],
        ..Program::default()
    };
    assert!(matches!(
        defer_after_reply.compile(),
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::DeferNotFirstResponse,
                ..
            },
            ..
        })
    ));
}

#[test]
fn compiles_and_validates_reusable_subflows() {
    let valid = program(
        r#"{
            "subflows":[
                {"name":"audit_log","actions":[
                    {"type":"send_message","channel_id":"123456789012345678","content":"Action by {user}: {var:reason}"}
                ]},
                {"name":"warn_member","actions":[
                    {"type":"set_variable","scope":"local","name":"reason","value":{"type":"text","value":"warned"}},
                    {"type":"call_subflow","name":"audit_log"}
                ]}
            ],
            "handlers":[
                {"trigger":{"type":"slash_command","name":"warn","description":"Warn"},"actions":[
                    {"type":"call_subflow","name":"warn_member"},
                    {"type":"reply","content":"Done"}
                ]}
            ]
        }"#,
    );
    assert!(valid.is_ok());

    let cycle = program(
        r#"{
            "subflows":[
                {"name":"a","actions":[{"type":"call_subflow","name":"b"}]},
                {"name":"b","actions":[{"type":"call_subflow","name":"a"}]}
            ],
            "handlers":[]
        }"#,
    );
    assert!(matches!(
        cycle,
        Err(CompileError::Subflow {
            subflow: 0,
            reason: HandlerError::Step {
                reason: StepError::SubflowCycle(_),
                ..
            },
        })
    ));

    let unknown = program(
        r#"{
            "subflows":[],
            "handlers":[
                {"trigger":{"type":"member_join"},"actions":[{"type":"call_subflow","name":"missing"}]}
            ]
        }"#,
    );
    assert!(matches!(
        unknown,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::UnknownSubflow(_),
                ..
            },
        })
    ));

    let incompatible = program(
        r#"{
            "subflows":[
                {"name":"say_hi","actions":[{"type":"reply","content":"hi"}]}
            ],
            "handlers":[
                {"trigger":{"type":"schedule","interval":5,"unit":"minutes"},"actions":[{"type":"call_subflow","name":"say_hi"}]}
            ]
        }"#,
    );
    assert!(matches!(
        incompatible,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::NotAvailable {
                    action: "reply",
                    ..
                },
                ..
            },
        })
    ));
}

#[test]
fn compiles_and_validates_channel_triggers_and_actions() {
    let valid = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"channel_create"},
                    "actions":[
                        {"type":"create_channel","name":"ticket-{user.name}","kind":"text","category_id":"123456789012345678","topic":"Support for {user}","slowmode_seconds":10},
                        {"type":"set_channel_permission","channel_id":"{created.channel.id}","target_kind":"role","target_id":"123456789012345678","preset":"deny_view"},
                        {"type":"send_message","channel_id":"{created.channel.id}","content":"Created {created.channel} from {channel.name}"},
                        {"type":"update_thread","thread_id":"123456789012345678","archived":true,"locked":true},
                        {"type":"delete_channel","channel_id":"{created.channel.id}","reason":"cleanup"}
                    ]
                },
                {
                    "trigger":{"type":"channel_delete"},
                    "actions":[
                        {"type":"send_message","channel_id":"123456789012345678","content":"Deleted #{channel.name}"}
                    ]
                }
            ]
        }"#,
    );
    assert!(valid.is_ok(), "unexpected error: {valid:?}");

    let scheduled_create = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"schedule","interval":5,"unit":"minutes"},"actions":[
                    {"type":"create_channel","name":"scheduled","kind":"text"}
                ]}
            ]
        }"#,
    );
    assert!(matches!(
        scheduled_create,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::NotAvailable {
                    action: "create channel",
                    ..
                },
                ..
            },
        })
    ));

    let bad_slowmode = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"channel_create"},"actions":[
                    {"type":"create_channel","name":"slow","kind":"text","slowmode_seconds":21601}
                ]}
            ]
        }"#,
    );
    assert!(matches!(
        bad_slowmode,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::InvalidSlowmode,
                ..
            },
        })
    ));

    let empty_thread_update = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"channel_create"},"actions":[
                    {"type":"update_thread","thread_id":"123456789012345678"}
                ]}
            ]
        }"#,
    );
    assert!(matches!(
        empty_thread_update,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::EmptyThreadUpdate,
                ..
            },
        })
    ));
}

#[test]
fn compiles_and_validates_moderation_roles_and_automod() {
    let valid = program(
        r##"{
            "handlers":[
                {
                    "trigger":{"type":"role_create"},
                    "actions":[
                        {"type":"create_role","name":"VIP-{role.name}","color":"#3b82f6","hoist":true,"mentionable":true,"reason":"vip tier"},
                        {"type":"set_member_role","action":"add","member_id":"123456789012345678","role_id":"{created.role.id}"},
                        {"type":"set_nickname","member_id":"123456789012345678","nickname":"VIP Ada"},
                        {"type":"moderate_voice","member_id":"123456789012345678","action":"move","channel_id":"222222222222222222"},
                        {"type":"remove_timeout","member_id":"123456789012345678"},
                        {"type":"unban","user_id":"123456789012345678"},
                        {"type":"create_automod_rule","name":"Block scam links","keywords":"free nitro, gift link","custom_message":"Not allowed","alert_channel_id":"333333333333333333"},
                        {"type":"delete_role","role_id":"{created.role.id}"}
                    ]
                },
                {
                    "trigger":{"type":"role_delete"},
                    "actions":[
                        {"type":"send_message","channel_id":"123456789012345678","content":"Role {role.id} deleted"}
                    ]
                }
            ]
        }"##,
    );
    assert!(valid.is_ok(), "unexpected error: {valid:?}");

    let missing_move_channel = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"member_join"},"actions":[
                    {"type":"moderate_voice","member_id":"{user.id}","action":"move"}
                ]}
            ]
        }"#,
    );
    assert!(matches!(
        missing_move_channel,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::MissingVoiceChannel,
                ..
            },
        })
    ));

    let empty_keywords = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"role_create"},"actions":[
                    {"type":"create_automod_rule","name":"Empty","keywords":" , "}
                ]}
            ]
        }"#,
    );
    assert!(matches!(
        empty_keywords,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::InvalidAutoModKeywords,
                ..
            },
        })
    ));
}

#[test]
fn compiles_and_validates_invites_events_polls_and_messages() {
    let valid = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"invite_delete"},
                    "actions":[
                        {"type":"create_invite","channel_id":"123456789012345678","max_age_seconds":3600,"max_uses":5,"temporary":true},
                        {"type":"send_message","channel_id":"123456789012345678","content":"Invite {created.invite.url} replacing {invite.code}"},
                        {"type":"delete_invite","code":"{created.invite.code}","reason":"expired"}
                    ]
                },
                {
                    "trigger":{"type":"poll_vote_remove"},
                    "actions":[
                        {"type":"clear_reactions","channel_id":"{channel.id}","message_id":"{message.id}","emoji":"👍"},
                        {"type":"edit_message","channel_id":"{channel.id}","message_id":"{message.id}","content":"Updated"},
                        {"type":"end_poll","channel_id":"{channel.id}","message_id":"{message.id}"},
                        {"type":"delete_message_by_id","channel_id":"{channel.id}","message_id":"{message.id}"},
                        {"type":"create_scheduled_event","name":"Community Q&A","description":"AMA","starts_in_minutes":60,"duration_minutes":90,"location":"Discord Stage"},
                        {"type":"delete_scheduled_event","event_id":"{created.event.id}"}
                    ]
                }
            ]
        }"#,
    )
    .expect("valid Lot 3 program");

    assert_eq!(
        valid.gateway_needs(),
        GatewayNeeds {
            invites: true,
            polls: true,
            ..GatewayNeeds::default()
        }
    );

    let bad_age = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"invite_delete"},"actions":[
                    {"type":"create_invite","channel_id":"123456789012345678","max_age_seconds":700000,"max_uses":0}
                ]}
            ]
        }"#,
    );
    assert!(matches!(
        bad_age,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::InvalidInviteAge,
                ..
            },
        })
    ));

    let bad_timing = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"poll_vote_remove"},"actions":[
                    {"type":"create_scheduled_event","name":"Party","starts_in_minutes":0,"duration_minutes":30,"location":"Stage"}
                ]}
            ]
        }"#,
    );
    assert!(matches!(
        bad_timing,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::InvalidEventTiming,
                ..
            },
        })
    ));
}

#[test]
fn compiles_and_validates_webhooks_stage_audit_and_channel_updates() {
    let valid = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"audit_log_entry_create"},
                    "actions":[
                        {"type":"create_webhook","channel_id":"123456789012345678","name":"AuditRelay","reason":"setup"},
                        {"type":"execute_webhook","webhook_id":"{created.webhook.id}","username":"Watcher","avatar_url":"https://example.com/avatar.png","content":"{audit.action} on {audit.target_id}: {audit.reason} by {user}"},
                        {"type":"delete_webhook","webhook_id":"{created.webhook.id}","reason":"cleanup"}
                    ]
                },
                {
                    "trigger":{"type":"stage_instance_event","kind":"create"},
                    "actions":[
                        {"type":"update_stage_instance","channel_id":"{channel.id}","topic":"Updated: {stage.topic}","reason":"clarify"},
                        {"type":"delete_stage_instance","channel_id":"{channel.id}"}
                    ]
                },
                {
                    "trigger":{"type":"webhooks_update"},
                    "actions":[
                        {"type":"trigger_typing","channel_id":"{channel.id}"},
                        {"type":"update_channel","channel_id":"{channel.id}","name":"hook-alerts","topic":"Webhook logs","slowmode_seconds":5}
                    ]
                },
                {
                    "trigger":{"type":"guild_expressions_update","kind":"emojis"},
                    "actions":[
                        {"type":"create_stage_instance","channel_id":"123456789012345678","topic":"Emoji review ({expression.count})"}
                    ]
                }
            ]
        }"#,
    )
    .expect("valid Lot 4 program");

    assert_eq!(
        valid.gateway_needs(),
        GatewayNeeds {
            servers: true,
            moderation: true,
            webhooks: true,
            expressions: true,
            ..GatewayNeeds::default()
        }
    );

    let empty_channel_update = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"webhooks_update"},"actions":[
                    {"type":"update_channel","channel_id":"{channel.id}"}
                ]}
            ]
        }"#,
    );
    assert!(matches!(
        empty_channel_update,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::EmptyChannelUpdate,
                ..
            },
        })
    ));

    let bad_webhook_avatar = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"webhooks_update"},"actions":[
                    {"type":"execute_webhook","webhook_id":"123456789012345678","avatar_url":"ftp://example.com/x.png","content":"hi"}
                ]}
            ]
        }"#,
    );
    assert!(matches!(
        bad_webhook_avatar,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::InvalidUrl(_),
                ..
            },
        })
    ));

    let schedule_stage_disallowed = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"schedule","interval":5,"unit":"minutes"},"actions":[
                    {"type":"create_stage_instance","channel_id":"123456789012345678","topic":"Town Hall"}
                ]}
            ]
        }"#,
    );
    assert!(matches!(
        schedule_stage_disallowed,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::NotAvailable { .. },
                ..
            },
        })
    ));
}

#[test]
fn compiles_and_validates_advanced_text_choice_and_timestamp_expressions() {
    let valid = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"message_contains","pattern":"!fmt","case_sensitive":false},
                    "actions":[
                        {"type":"set_variable","scope":"local","name":"len","value":{"type":"text_op","op":"length","value":{"type":"text","value":"abc"}}},
                        {"type":"set_variable","scope":"local","name":"clean","value":{"type":"text_replace","text":{"type":"text","value":"hi {member:nick}"},"from":{"type":"text","value":"hi"},"to":{"type":"text","value":"hello"}}},
                        {"type":"set_variable","scope":"local","name":"pick","value":{"type":"random_choice","items":"alpha, {server:bonus}, gamma"}},
                        {"type":"set_variable","scope":"local","name":"ts","value":{"type":"discord_timestamp","offset_seconds":{"type":"number","value":300},"style":"relative"}},
                        {"type":"if","condition":{"type":"compare","op":"starts_with","left":{"type":"text","value":"Hello World"},"right":{"type":"text","value":"hello"}},"then":[
                            {"type":"reply","content":"{var:len} / {var:clean} / {var:pick} / {var:ts}"}
                        ],"else":[]}
                    ]
                }
            ]
        }"#,
    )
    .expect("valid Lot 5 program");

    assert!(valid.uses_saved_variables());

    let empty_choices = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"member_join"},"actions":[
                    {"type":"set_variable","scope":"local","name":"pick","value":{"type":"random_choice","items":" , , "}}
                ]}
            ]
        }"#,
    );
    assert!(matches!(
        empty_choices,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::InvalidRandomChoices,
                ..
            },
        })
    ));
}

#[test]
fn compiles_and_validates_loops_break_continue_and_logic_exprs() {
    let valid = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"message_contains","pattern":"!loop","case_sensitive":false},
                    "actions":[
                        {"type":"repeat","count":{"type":"number","value":5},"index_var":"i","do":[
                            {"type":"if","condition":{"type":"compare","op":"equal","left":{"type":"variable","scope":"local","name":"i"},"right":{"type":"number","value":2}},"then":[{"type":"continue"}],"else":[]},
                            {"type":"if","condition":{"type":"compare","op":"equal","left":{"type":"variable","scope":"local","name":"i"},"right":{"type":"number","value":4}},"then":[{"type":"break"}],"else":[]},
                            {"type":"reply","content":"Step {var:i}"}
                        ]},
                        {"type":"for_each","list":{"type":"text","value":"a, b, c"},"separator":",","item_var":"entry","do":[
                            {"type":"set_variable","scope":"local","name":"label","value":{"type":"ternary","condition":{"type":"is_empty","value":{"type":"variable","scope":"local","name":"missing"}},"when_true":{"type":"text_concat","left":{"type":"text","value":"item="},"right":{"type":"coalesce","value":{"type":"variable","scope":"local","name":"entry"},"fallback":{"type":"text","value":"none"}}},"when_false":{"type":"text","value":"set"}}},
                            {"type":"if","condition":{"type":"var_exists","scope":"member","name":"vip"},"then":[{"type":"reply","content":"{var:label}"}],"else":[]}
                        ]}
                    ]
                }
            ]
        }"#,
    )
    .expect("valid Lot 6 program");

    assert!(valid.uses_saved_variables());

    let break_outside = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"member_join"},"actions":[{"type":"break"}]}
            ]
        }"#,
    );
    assert!(matches!(
        break_outside,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::BreakOutsideLoop,
                ..
            },
        })
    ));

    let continue_outside = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"member_join"},"actions":[{"type":"continue"}]}
            ]
        }"#,
    );
    assert!(matches!(
        continue_outside,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::ContinueOutsideLoop,
                ..
            },
        })
    ));

    let return_outside = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"member_join"},"actions":[{"type":"return"}]}
            ]
        }"#,
    );
    assert!(matches!(
        return_outside,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::ReturnOutsideSubflow,
                ..
            },
        })
    ));
}

#[test]
fn compiles_native_iteration_bounded_wrappers_and_durable_debounce() {
    let valid = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"message_contains","pattern":"!flow","case_sensitive":false},
                    "actions":[
                        {"type":"for_each_value","list":{"type":"json_parse","value":{"type":"text","value":"[1,\"two\"]"}},"item_var":"item","index_var":"index","do":[
                            {"type":"debug_log","message":"{var:index}:{var:item}"}
                        ]},
                        {"type":"parallel","actions":[
                            {"type":"http_request","method":"get","url":"https://api.example.com/a"},
                            {"type":"debug_log","message":"fanout"}
                        ]},
                        {"type":"retry","attempts":3,"backoff_seconds":2,"actions":[
                            {"type":"http_request","method":"get","url":"https://api.example.com/retry"}
                        ]},
                        {"type":"action_timeout","seconds":10,"actions":[
                            {"type":"trigger_typing","channel_id":"{channel.id}"}
                        ]},
                        {"type":"debounce","scope":"member","key":"typing","seconds":{"type":"number","value":5},"event_name":"after_typing","payload":{"type":"empty_object"}}
                    ]
                },
                {"trigger":{"type":"custom_event","name":"after_typing"},"actions":[
                    {"type":"debug_log","message":"settled"}
                ]}
            ]
        }"#,
    )
    .expect("valid flow primitives");
    assert!(valid.uses_dynamic_tasks());

    let post_retry = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"retry","attempts":2,"backoff_seconds":1,"actions":[
                {"type":"http_request","method":"post","url":"https://api.example.com/write"}
            ]}
        ]}]}"#,
    );
    assert!(matches!(
        post_retry,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::InvalidWrappedAction,
                ..
            },
            ..
        })
    ));

    let duplicate_locals = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"for_each_value","list":{"type":"empty_list"},"item_var":"item","index_var":"item","do":[]}
        ]}]}"#,
    );
    assert!(matches!(
        duplicate_locals,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::DuplicateNativeForEachLocal,
                ..
            },
            ..
        })
    ));

    let local_debounce = program(
        r#"{"handlers":[
            {"trigger":{"type":"member_join"},"actions":[
                {"type":"debounce","scope":"local","key":"typing","seconds":{"type":"number","value":5},"event_name":"after","payload":{"type":"empty_object"}}
            ]},
            {"trigger":{"type":"custom_event","name":"after"},"actions":[{"type":"debug_log","message":"ok"}]}
        ]}"#,
    );
    assert!(matches!(
        local_debounce,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::DebounceMustBePersistent,
                ..
            },
            ..
        })
    ));
}

#[test]
fn compiles_and_validates_cooldown_list_ops_and_webhook_thread_id() {
    let valid = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"slash_command","name":"daily","description":"Daily","options":[]},
                    "actions":[
                        {
                            "type":"cooldown",
                            "scope":"member",
                            "key":"daily",
                            "seconds":{"type":"number","value":300},
                            "on_cooldown":[
                                {"type":"reply","content":"Wait {cooldown.remaining}s ({cooldown.until})","ephemeral":true},
                                {"type":"stop"}
                            ]
                        },
                        {"type":"set_variable","scope":"member","name":"bag","value":{"type":"list_append","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"gem"},"unique":true}},
                        {"type":"set_variable","scope":"member","name":"bag","value":{"type":"list_remove","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"coal"},"case_sensitive":false}},
                        {"type":"if","condition":{"type":"list_contains","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"GEM"},"case_sensitive":false},"then":[
                            {"type":"execute_webhook","webhook_id":"123456789012345678","thread_id":"{created.channel.id}","content":"Size={var:cnt}"},
                            {"type":"reply","content":"Item1"}
                        ],"else":[]},
                        {"type":"set_variable","scope":"local","name":"cnt","value":{"type":"list_length","list":{"type":"variable","scope":"member","name":"bag"},"separator":","}},
                        {"type":"set_variable","scope":"local","name":"first","value":{"type":"list_get","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","index":{"type":"number","value":1}}}
                    ]
                }
            ]
        }"#,
    )
    .expect("valid Lot 8 program");

    assert!(valid.uses_saved_variables());

    let schedule_cooldown = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"schedule","interval":5,"unit":"minutes"},"actions":[
                    {"type":"cooldown","scope":"server","key":"sync","seconds":{"type":"number","value":60},"on_cooldown":[]}
                ]}
            ]
        }"#,
    );
    assert!(matches!(
        schedule_cooldown,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::NotAvailable { .. },
                ..
            },
        })
    ));
}

#[test]
fn compiles_command_permissions_and_rejects_has_permission_on_gateway_events() {
    let valid = program(
        r#"{
            "handlers": [
                {
                    "trigger": {
                        "type": "slash_command",
                        "name": "purge",
                        "description": "Delete recent messages",
                        "options": [],
                        "default_permission": "manage_messages"
                    },
                    "actions": [
                        {
                            "type": "if",
                            "condition": {"type": "has_permission", "permission": "manage_messages"},
                            "then": [{"type": "reply", "content": "Allowed", "ephemeral": true}],
                            "else": [{"type": "reply", "content": "Denied", "ephemeral": true}]
                        }
                    ]
                },
                {
                    "trigger": {
                        "type": "user_command",
                        "name": "Warn Member",
                        "default_permission": "moderate_members"
                    },
                    "actions": [{"type": "reply", "content": "Warned"}]
                }
            ]
        }"#,
    )
    .expect("valid command permissions");

    assert_eq!(
        valid.commands()[0].default_permission,
        CommandPermission::ManageMessages
    );
    assert_eq!(
        valid.context_commands()[0].default_permission,
        CommandPermission::ModerateMembers
    );

    let gateway_err = program(
        r#"{
            "handlers": [
                {
                    "trigger": {"type": "message_contains", "pattern": "hi"},
                    "actions": [
                        {
                            "type": "if",
                            "condition": {"type": "has_permission", "permission": "manage_messages"},
                            "then": [{"type": "stop"}],
                            "else": []
                        }
                    ]
                }
            ]
        }"#,
    );
    assert!(matches!(
        gateway_err,
        Err(CompileError::Handler {
            handler: 0,
            reason: HandlerError::Step {
                reason: StepError::NotAvailable {
                    action: "permission check",
                    ..
                },
                ..
            },
        })
    ));
}

#[test]
fn compiles_and_validates_http_requests() {
    let valid = program(
        r#"{
            "handlers": [
                {
                    "trigger": {"type": "slash_command", "name": "weather", "description": "Get weather", "options": []},
                    "actions": [
                        {
                            "type": "http_request",
                            "method": "post",
                            "url": "https://api.example.com/v1/weather",
                            "query": "city={option.city}\nunits=metric",
                            "headers": "Authorization: Bearer {server.api_key}\nContent-Type: application/json",
                            "body": "{\"city\":\"{option.city}\"}"
                        },
                        {
                            "type": "reply",
                            "content": "Status {http.status}: {http.json.current.temp_c}"
                        }
                    ]
                }
            ]
        }"#,
    )
    .expect("valid http request");
    assert!(matches!(
        &valid.handlers[0].steps[0],
        Step::HttpRequest {
            method: HttpMethod::Post,
            query,
            headers,
            body: Some(_),
            ..
        } if query.len() == 2 && headers.len() == 2
    ));

    let http_err = program(
        r#"{
            "handlers": [
                {
                    "trigger": {"type": "slash_command", "name": "bad", "description": "Bad", "options": []},
                    "actions": [
                        {"type": "http_request", "method": "get", "url": "http://api.example.com/test"}
                    ]
                }
            ]
        }"#,
    );
    assert!(matches!(
        http_err,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::InvalidHttpUrl(_),
                ..
            },
            ..
        })
    ));

    let localhost_err = program(
        r#"{
            "handlers": [
                {
                    "trigger": {"type": "slash_command", "name": "bad", "description": "Bad", "options": []},
                    "actions": [
                        {"type": "http_request", "method": "get", "url": "https://localhost:8080/secret"}
                    ]
                }
            ]
        }"#,
    );
    assert!(matches!(
        localhost_err,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::InvalidHttpUrl(_),
                ..
            },
            ..
        })
    ));

    let host_header_err = program(
        r#"{
            "handlers": [
                {
                    "trigger": {"type": "slash_command", "name": "bad", "description": "Bad", "options": []},
                    "actions": [
                        {
                            "type": "http_request",
                            "method": "get",
                            "url": "https://api.example.com/data",
                            "headers": "Host: evil.example"
                        }
                    ]
                }
            ]
        }"#,
    );
    assert!(matches!(
        host_header_err,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::InvalidHttpHeader(_),
                ..
            },
            ..
        })
    ));
}

#[test]
fn compiles_and_validates_incoming_webhooks() {
    let valid = program(
        r#"{
            "handlers": [
                {
                    "trigger": {
                        "type": "webhook_received",
                        "name": "github_push",
                        "signature_algorithm": "hmac_sha256_hex",
                        "signature_header": "X-Hub-Signature-256"
                    },
                    "actions": [
                        {
                            "type": "set_variable",
                            "scope": "bot",
                            "name": "last_repo",
                            "value": {"type": "webhook_payload", "path": {"type": "text", "value": "repository.full_name"}}
                        },
                        {
                            "type": "set_variable",
                            "scope": "local",
                            "name": "delivery",
                            "value": {"type": "webhook_header", "name": {"type": "text", "value": "x-github-delivery"}}
                        },
                        {
                            "type": "send_message",
                            "channel_id": "123456789012345678",
                            "content": "Push from {webhook.json.sender.login} ({webhook.header.x-github-event})"
                        },
                        {
                            "type": "webhook_response",
                            "status": 202,
                            "headers": "X-Handled-By: disblock",
                            "json_body": {"type": "object_create", "key": {"type": "text", "value": "ok"}, "value": {"type": "boolean", "value": true}}
                        }
                    ]
                }
            ]
        }"#,
    )
    .expect("valid webhook");

    assert_eq!(valid.gateway_needs(), GatewayNeeds::default());
    assert_eq!(valid.webhooks().len(), 1);
    assert_eq!(valid.webhooks()[0].name, "github_push");
    assert_eq!(
        valid.webhooks()[0].signature_algorithm,
        WebhookSignatureAlgorithm::HmacSha256Hex
    );
    assert_eq!(valid.webhooks()[0].signature_header, "x-hub-signature-256");

    let duplicate = program(
        r#"{
            "handlers": [
                {"trigger": {"type": "webhook_received", "name": "orders"}, "actions": [{"type": "debug_log", "message": "a"}]},
                {"trigger": {"type": "webhook_received", "name": "orders"}, "actions": [{"type": "debug_log", "message": "b"}]}
            ]
        }"#,
    );
    assert!(matches!(
        duplicate,
        Err(CompileError::Handler {
            handler: 1,
            reason: HandlerError::DuplicateWebhook(_),
        })
    ));

    let missing_sig_header = program(
        r#"{
            "handlers": [
                {
                    "trigger": {
                        "type": "webhook_received",
                        "name": "stripe",
                        "signature_algorithm": "hmac_sha256_timestamp",
                        "signature_header": ""
                    },
                    "actions": [{"type": "debug_log", "message": "ok"}]
                }
            ]
        }"#,
    );
    assert!(matches!(
        missing_sig_header,
        Err(CompileError::Handler {
            reason: HandlerError::InvalidWebhookSignatureHeader(_),
            ..
        })
    ));

    let guild_var_err = program(
        r#"{
            "handlers": [
                {
                    "trigger": {"type": "webhook_received", "name": "orders"},
                    "actions": [
                        {"type": "set_variable", "scope": "guild", "name": "count", "value": {"type": "number", "value": 1}}
                    ]
                }
            ]
        }"#,
    );
    assert!(matches!(
        guild_var_err,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::NotAvailable {
                    action: "saved variable",
                    ..
                },
                ..
            },
            ..
        })
    ));

    let response_outside_webhook = program(
        r#"{
            "handlers": [
                {
                    "trigger": {"type": "slash_command", "name": "ping", "description": "Ping", "options": []},
                    "actions": [{"type": "webhook_response", "status": 200, "body": "ok"}]
                }
            ]
        }"#,
    );
    assert!(matches!(
        response_outside_webhook,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::NotAvailable {
                    action: "webhook response",
                    ..
                },
                ..
            },
            ..
        })
    ));

    let bad_status = program(
        r#"{
            "handlers": [
                {
                    "trigger": {"type": "webhook_received", "name": "orders"},
                    "actions": [{"type": "webhook_response", "status": 99, "body": "no"}]
                }
            ]
        }"#,
    );
    assert!(matches!(
        bad_status,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::InvalidWebhookStatus(99),
                ..
            },
            ..
        })
    ));

    for header in [
        "Set-Cookie",
        "content-security-policy",
        "X-Content-Type-Options",
    ] {
        let reserved = program(&format!(
            r#"{{
                "handlers": [
                    {{
                        "trigger": {{"type": "webhook_received", "name": "orders"}},
                        "actions": [{{"type": "webhook_response", "status": 200, "headers": "{header}: x", "body": "ok"}}]
                    }}
                ]
            }}"#
        ));
        assert!(
            matches!(
                reserved,
                Err(CompileError::Handler {
                    reason: HandlerError::Step {
                        reason: StepError::InvalidHttpHeader(_),
                        ..
                    },
                    ..
                })
            ),
            "{header} must be refused on a webhook response"
        );
    }
}

fn canvas_program() -> serde_json::Value {
    serde_json::json!({
        "canvases": [{
            "id": "rank", "name": "Rank", "width": 400, "height": 100,
            "args": [{ "name": "xp", "kind": "number", "default": "{member:xp}" }],
            "elements": [{
                "x": 0, "y": 0, "width": "4 * xp", "height": 100,
                "fill": { "type": "solid", "color": "#5865F2" },
                "shape": { "type": "rectangle" }
            }]
        }],
        "handlers": [{
            "trigger": { "type": "slash_command", "name": "rank", "description": "Rank" },
            "actions": [{
                "type": "reply",
                "attachments": [{
                    "filename": "rank.webp",
                    "canvas": { "id": "rank", "args": { "xp": { "type": "number", "value": 4 } } }
                }]
            }]
        }]
    })
}

fn canvas_failure(change: impl FnOnce(&mut serde_json::Value)) -> CompileFailure {
    let mut program = canvas_program();
    change(&mut program);
    let program: Program = serde_json::from_value(program).expect("valid program JSON");
    program.compile_diagnosed().expect_err("invalid program")
}

fn canvas_use_error(change: impl FnOnce(&mut serde_json::Value)) -> StepError {
    let failure = canvas_failure(|program| {
        change(&mut program["handlers"][0]["actions"][0]["attachments"][0]);
    });
    match failure.error {
        CompileError::Handler {
            reason: HandlerError::Step { reason, .. },
            ..
        } => reason,
        other => panic!("unexpected error: {other:?}"),
    }
}

#[test]
fn accepts_a_canvas_as_the_whole_reply() {
    let program: Program = serde_json::from_value(canvas_program()).expect("valid program JSON");
    program.compile().expect("an image is enough to reply");
}

#[test]
fn refuses_canvases_the_bot_could_not_draw() {
    let failure = canvas_failure(|it| it["canvases"][0]["width"] = 5_000.into());
    assert_eq!(
        failure.error,
        CompileError::Canvas {
            name: "Rank".to_owned(),
            reason: CanvasError::InvalidSize
        }
    );
    assert_eq!(failure.location.canvas, Some(0));

    let twice = canvas_failure(|it| {
        let canvas = it["canvases"][0].clone();
        it["canvases"] = vec![canvas; 2].into();
    });
    assert_eq!(
        twice.error,
        CompileError::DuplicateCanvas("rank".to_owned())
    );
}

#[test]
fn refuses_canvas_uses_that_do_not_match() {
    assert_eq!(
        canvas_use_error(|it| it["canvas"]["id"] = "gone".into()),
        StepError::UnknownCanvas("gone".to_owned())
    );
    assert_eq!(
        canvas_use_error(|it| {
            it["canvas"]["args"] = serde_json::json!({ "level": { "type": "null" } });
        }),
        StepError::UnknownCanvasArg("level".to_owned())
    );
    assert_eq!(
        canvas_use_error(|it| it["filename"] = "rank.png".into()),
        StepError::InvalidFilename("rank.png".to_owned())
    );
    assert_eq!(
        canvas_use_error(|it| it["content"] = "text".into()),
        StepError::CanvasWithContent
    );
    assert_eq!(
        canvas_use_error(|it| it["canvas"]["in_embed"] = true.into()),
        StepError::InvalidCanvasEmbed
    );
    let too_many = canvas_failure(|it| {
        let files = &mut it["handlers"][0]["actions"][0]["attachments"];
        *files = vec![files[0].clone(); 5].into();
    });
    assert!(
        too_many.error.to_string().contains("at most 4 images"),
        "{too_many}"
    );
}

#[test]
fn a_program_has_one_handler_for_failed_runs() {
    let handler =
        |action: &str| format!(r#"{{"trigger":{{"type":"on_error"}},"actions":[{action}]}}"#);
    let compile = |handlers: &[String]| {
        serde_json::from_str::<Program>(&format!(r#"{{"handlers":[{}]}}"#, handlers.join(",")))
            .expect("valid json")
            .compile()
    };
    let reply = handler(r#"{"type":"reply","content":"{error.message}","ephemeral":true}"#);
    let compiled = compile(std::slice::from_ref(&reply)).expect("compiles");
    assert!(compiled.handles_errors());
    // It needs no gateway session, so it stays available on Free.
    assert_eq!(compiled.gateway_needs(), GatewayNeeds::default());

    let twice = compile(&[reply.clone(), reply]).expect_err("only one");
    assert!(
        twice
            .to_string()
            .contains("only one trigger for failed runs")
    );
    // What answers the failed run may not be a first response anymore.
    assert!(compile(&[handler(r#"{"type":"defer_interaction","ephemeral":true}"#)]).is_err());
}

#[test]
fn checks_the_turns_of_a_while_loop() {
    let compile = |turns: u32| {
        serde_json::from_str::<Program>(&format!(
            r#"{{"handlers":[{{"trigger":{{"type":"member_join"}},"actions":[
                {{"type":"while","condition":{{"type":"boolean","value":true}},"max_turns":{turns},"do":[{{"type":"break"}}]}}
            ]}}]}}"#
        ))
        .expect("valid json")
        .compile()
    };
    assert!(compile(1).is_ok());
    assert!(compile(25).is_ok());
    for turns in [0, 26] {
        let error = compile(turns).expect_err("out of range").to_string();
        assert!(error.contains("between 1 and 25 turns"), "{error}");
    }
}

/// `/shop buy` with an option of each kind, and a handler with `trigger` and `actions`.
fn with_suggestions(trigger: &str, actions: &str) -> Result<CompiledProgram, CompileError> {
    program(&format!(
        r#"{{"handlers":[
            {{"trigger":{{"type":"autocomplete",{trigger}}},"actions":[{actions}]}},
            {{"trigger":{{"type":"slash_subcommand","command":"shop","subcommand":"buy","description":"Buy","options":[
                {{"name":"item","description":"Item","kind":"string"}},
                {{"name":"color","description":"Color","kind":"string","autocomplete":["red"]}},
                {{"name":"who","description":"Who","kind":"user"}}]}},
             "actions":[{{"type":"reply","content":"Done"}}]}}]}}"#
    ))
}

const ITEM: &str = r#""command":"shop","subcommand":"buy","option":"item""#;
const SUGGEST: &str = r#"{"type":"suggest","list":{"type":"option","name":"item"}}"#;

#[test]
fn checks_the_option_an_autocomplete_trigger_names() {
    let compiled = with_suggestions(ITEM, SUGGEST).expect("compiles");
    let subcommand = &compiled.commands()[0].subcommands[0];
    assert_eq!(Vec::from_iter(&subcommand.suggested), ["item"]);
    assert_eq!(
        compiled.handlers[0].label,
        "suggestions for \"item\" of /shop buy"
    );

    let reason = |trigger: &str| match with_suggestions(trigger, SUGGEST) {
        Err(CompileError::Handler { reason, .. }) => reason,
        other => panic!("{other:?}"),
    };
    assert_eq!(
        reason(r#""command":"shop","option":"item""#),
        HandlerError::UnknownAutocompleteCommand("shop".to_owned())
    );
    assert_eq!(
        reason(r#""command":"shop","subcommand":"buy","option":"price""#),
        HandlerError::UnknownAutocompleteOption {
            command: "shop buy".to_owned(),
            option: "price".to_owned(),
        }
    );
    assert_eq!(
        reason(r#""command":"shop","subcommand":"buy","option":"who""#),
        HandlerError::ChoicesUnsupported("who".to_owned())
    );
    assert_eq!(
        reason(r#""command":"shop","subcommand":"buy","option":"color""#),
        HandlerError::AutocompleteAlreadyListed("color".to_owned())
    );

    let twice = program(&format!(
        r#"{{"handlers":[
            {{"trigger":{{"type":"slash_command","name":"buy","description":"Buy","options":[{{"name":"item","description":"Item","kind":"string"}}]}},"actions":[{{"type":"reply","content":"Done"}}]}},
            {{"trigger":{{"type":"autocomplete","command":"buy","option":"item"}},"actions":[{SUGGEST}]}},
            {{"trigger":{{"type":"autocomplete","command":"buy","option":"item"}},"actions":[{SUGGEST}]}}]}}"#
    ));
    assert!(matches!(
        twice,
        Err(CompileError::Handler { handler: 2, reason: HandlerError::DuplicateAutocomplete(option) }) if option == "item"
    ));
}

#[test]
fn suggestions_only_read() {
    let step_error = |actions: &str| match with_suggestions(ITEM, actions) {
        Err(CompileError::Handler {
            reason: HandlerError::Step { reason, .. },
            ..
        }) => Some(reason),
        Ok(_) => None,
        other => panic!("{other:?}"),
    };
    for refused in [
        r#"{"type":"reply","content":"Hi"}"#,
        r#"{"type":"wait","seconds":1}"#,
        r#"{"type":"set_variable","scope":"guild","name":"shop","value":{"type":"text","value":"a"}}"#,
        r#"{"type":"if","condition":{"type":"boolean","value":true},"then":[{"type":"notify_owner","message":"typed"}]}"#,
    ] {
        assert_eq!(
            step_error(refused),
            Some(StepError::SuggestionsOnlyRead),
            "{refused}"
        );
    }
    assert_eq!(
        step_error(&format!(
            r#"{{"type":"set_variable","scope":"local","name":"shop","value":{{"type":"variable","scope":"guild","name":"shop"}}}},{SUGGEST}"#
        )),
        None
    );

    let elsewhere = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[{"type":"suggest","list":{"type":"text","value":"a"}}]}]}"#,
    );
    assert!(matches!(
        elsewhere,
        Err(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::NotAvailable {
                    action: "suggest choices",
                    ..
                },
                ..
            },
            ..
        })
    ));
}

fn calendar(trigger: &str) -> Result<CompiledProgram, CompileError> {
    serde_json::from_str::<Program>(&format!(
        r#"{{"handlers":[{{"trigger":{{"type":"calendar",{trigger}}},"actions":[{{"type":"debug_log","message":"run"}}]}}]}}"#
    ))
    .expect("valid json")
    .compile()
}

#[test]
fn compiles_calendar_triggers() {
    let labels = |trigger: &str| {
        calendar(trigger)
            .expect("compiles")
            .calendars()
            .into_iter()
            .map(CalendarSpec::label)
            .collect::<Vec<_>>()
    };
    assert_eq!(
        labels(r#""hour":9,"minute":5,"timezone":" Europe/Paris ","repeat":{"type":"daily"}"#),
        ["every day at 09:05 (Europe/Paris)"]
    );
    assert_eq!(
        labels(
            r#""hour":0,"minute":0,"timezone":"UTC","repeat":{"type":"weekly","days":["friday","monday","friday"]}"#
        ),
        ["every Mon, Fri at 00:00 (UTC)"]
    );
    assert_eq!(
        labels(r#""hour":23,"minute":59,"timezone":"UTC","repeat":{"type":"monthly","day":31}"#),
        ["every month on day 31 at 23:59 (UTC)"]
    );
}

#[test]
fn refuses_calendar_triggers_that_never_run() {
    for (trigger, reason) in [
        (
            r#""hour":24,"minute":0,"timezone":"UTC","repeat":{"type":"daily"}"#,
            "between 00:00 and 23:59",
        ),
        (
            r#""hour":9,"minute":60,"timezone":"UTC","repeat":{"type":"daily"}"#,
            "between 00:00 and 23:59",
        ),
        (
            r#""hour":9,"minute":0,"timezone":"Paris","repeat":{"type":"daily"}"#,
            "`Paris` is not a time zone",
        ),
        (
            r#""hour":9,"minute":0,"timezone":"UTC","repeat":{"type":"weekly","days":[]}"#,
            "at least one day of the week",
        ),
        (
            r#""hour":9,"minute":0,"timezone":"UTC","repeat":{"type":"monthly","day":32}"#,
            "between 1 and 31",
        ),
    ] {
        let error = calendar(trigger).expect_err("refused").to_string();
        assert!(error.contains(reason), "{error}");
    }
}

/// Compiles a reply of `/p` whose fields are `message`.
fn reply_error(message: serde_json::Value) -> Option<CompileFailure> {
    let mut reply = message;
    reply["type"] = "reply".into();
    serde_json::from_value::<Program>(serde_json::json!({"handlers": [{
        "trigger": {"type": "slash_command", "name": "p", "description": "p"},
        "actions": [reply],
    }]}))
    .expect("program")
    .compile_diagnosed()
    .err()
}

#[test]
fn accepts_a_layout_without_content() {
    let error = reply_error(serde_json::json!({"components": [
        {"type": "container", "color": "#5865F2", "components": [
            {"type": "text", "content": "# Rules"},
            {"type": "separator"},
            {"type": "section", "content": "Hello {user}", "accessory":
                {"type": "image", "image": {"url": "{user.avatar}"}}},
            {"type": "section", "content": "Read more", "accessory":
                {"type": "button", "button": {"type": "link", "url": "https://disblock.org", "label": "Open"}}},
            {"type": "buttons", "buttons": [{"type": "action", "id": "ok", "label": "OK", "style": "primary"}]},
        ]},
        {"type": "gallery", "images": [{"url": "https://disblock.org/a.png", "description": "A"}]},
    ]}));
    assert!(error.is_none(), "{error:?}");
}

#[test]
fn refuses_what_discord_refuses_in_a_layout() {
    let text = |length: usize| serde_json::json!({"type": "text", "content": "t".repeat(length)});
    let separators = |count: usize| vec![serde_json::json!({"type": "separator"}); count];
    let image = serde_json::json!({"url": "https://disblock.org/a.png"});
    for (message, reason) in [
        (
            serde_json::json!({"components": [text(1)], "embeds": [{"title": "A"}]}),
            StepError::LayoutWithEmbedsOrPoll,
        ),
        (
            serde_json::json!({"components": [text(1)],
                "poll": {"question": "Q", "answers": [{"text": "A"}, {"text": "B"}]}}),
            StepError::LayoutWithEmbedsOrPoll,
        ),
        (
            serde_json::json!({"components": separators(41)}),
            StepError::TooManyLayoutComponents,
        ),
        (
            serde_json::json!({"content": "c", "components": separators(40)}),
            StepError::TooManyLayoutComponents,
        ),
        (
            serde_json::json!({"components": [{"type": "container", "components": separators(40)}]}),
            StepError::TooManyLayoutComponents,
        ),
        (
            serde_json::json!({"content": "c", "components": [text(2000), text(2000)]}),
            StepError::LayoutTextTooLong,
        ),
        (
            serde_json::json!({"components": [{"type": "container", "components": []}]}),
            StepError::InvalidContainer,
        ),
        (
            serde_json::json!({"components": [{"type": "gallery", "images": []}]}),
            StepError::InvalidGallery,
        ),
        (
            serde_json::json!({"components": [{"type": "gallery", "images": vec![image; 11]}]}),
            StepError::InvalidGallery,
        ),
        (
            serde_json::json!({"components": [{"type": "gallery", "images": [{"url": "a.png"}]}]}),
            StepError::InvalidUrl("a.png".to_owned()),
        ),
    ] {
        let error = reply_error(message).expect("refused");
        assert!(
            error.error.to_string().contains(&reason.to_string()),
            "{} instead of {reason}",
            error.error
        );
    }
    assert!(reply_error(serde_json::json!({"components": separators(40)})).is_none());
}

#[test]
fn locates_an_error_inside_a_container() {
    let error = reply_error(serde_json::json!({"components": [
        {"type": "separator"},
        {"type": "container", "components": [
            {"type": "text", "content": "Pick"},
            {"type": "container", "components": [{"type": "separator"}]},
        ]},
    ]}))
    .expect("a container in a container");
    assert_eq!(
        error.location.component,
        Some(ComponentLocation {
            row: 1,
            child: Some(1),
            button: None,
            option: None,
        })
    );
    let duplicate = reply_error(serde_json::json!({"components": [
        {"type": "buttons", "buttons": [{"type": "action", "id": "ok", "label": "OK", "style": "primary"}]},
        {"type": "container", "components": [
            {"type": "section", "content": "Again", "accessory":
                {"type": "button", "button": {"type": "action", "id": "ok", "label": "OK", "style": "primary"}}},
        ]},
    ]}))
    .expect("the same button id twice");
    assert_eq!(
        duplicate.location.component,
        Some(ComponentLocation {
            row: 1,
            child: Some(0),
            button: Some(0),
            option: None,
        })
    );
}

const CONFIRM: &str = r#"{"type":"confirm","content":"Sure?","yes_label":"Yes","no_label":"No","style":"danger","then":[{"type":"reply","content":"Done"}]}"#;

fn step_failure(trigger: &str, actions: &str) -> Option<(StepError, ErrorLocation)> {
    let failure = serde_json::from_str::<Program>(&format!(
        r#"{{"handlers":[{{"trigger":{trigger},"actions":[{actions}]}}]}}"#
    ))
    .expect("json")
    .compile_diagnosed()
    .err()?;
    match failure.error {
        CompileError::Handler {
            reason: HandlerError::Step { reason, .. },
            ..
        } => Some((reason, *failure.location)),
        error => panic!("{error:?}"),
    }
}

#[test]
fn a_confirmation_ends_its_block() {
    let slash = r#"{"type":"slash_command","name":"ban","description":"Ban"}"#;
    let error = |actions: &str| step_failure(slash, actions).map(|(error, _)| error);
    assert_eq!(error(CONFIRM), None);
    assert_eq!(
        error(&format!(
            r#"{CONFIRM},{{"type":"reply","content":"after"}}"#
        )),
        Some(StepError::ConfirmNotLast)
    );
    // The branches run after the loop, and after the first response.
    let with_branch = |branch: &str| {
        format!(
            r#"{{"type":"repeat","count":{{"type":"number","value":2}},"do":[{{"type":"confirm","content":"Sure?","yes_label":"Yes","no_label":"No","style":"danger","else":[{branch}]}}]}}"#
        )
    };
    assert_eq!(
        error(&with_branch(r#"{"type":"reply","content":"ok"}"#)),
        None
    );
    assert!(error(&with_branch(r#"{"type":"break"}"#)).is_some());
    assert_eq!(
        error(&with_branch(
            r#"{"type":"show_modal","id":"m","title":"M","inputs":[]}"#
        )),
        Some(StepError::ModalNotFirstResponse)
    );

    let (_, location) = step_failure(
        slash,
        r#"{"type":"confirm","content":"Sure?","yes_label":"Yes","no_label":"No","style":"danger","else":[{"type":"reply","content":"ok"},{"type":"wait","seconds":0}]}"#,
    )
    .expect("fails");
    assert_eq!(
        location.steps,
        [
            StepRef {
                index: 0,
                branch: Some(Branch::Else),
                case: None,
            },
            StepRef {
                index: 1,
                branch: None,
                case: None,
            }
        ]
    );
}

#[test]
fn questions_and_pages_need_a_person_to_click() {
    let pages = |per_page: u8| {
        format!(
            r#"{{"type":"paginate","title":"Top","list":{{"type":"text","value":"a"}},"per_page":{per_page}}}"#
        )
    };
    for action in [CONFIRM, &pages(10)] {
        assert!(matches!(
            step_failure(r#"{"type":"member_join"}"#, action),
            Some((StepError::NotAvailable { .. }, _))
        ));
        assert_eq!(
            step_failure(r#"{"type":"button_click","id":"go"}"#, action),
            None
        );
    }
    for per_page in [0, 26] {
        assert_eq!(
            step_failure(r#"{"type":"button_click","id":"go"}"#, &pages(per_page))
                .map(|(error, _)| error),
            Some(StepError::InvalidPageItems)
        );
    }
}

#[test]
fn the_ids_of_disblock_are_reserved() {
    let reply = r#"{"type":"reply","content":"a","components":[{"type":"buttons","buttons":[{"type":"action","id":"disblock:x:yes","label":"A","style":"primary"}]}]}"#;
    assert_eq!(
        step_failure(r#"{"type":"button_click","id":"go"}"#, reply).map(|(error, _)| error),
        Some(StepError::InvalidComponentId("disblock:x:yes".to_owned()))
    );
}

#[test]
fn a_task_scheduled_after_an_answer_is_known() {
    let program = program(&format!(
        r#"{{"handlers":[{{"trigger":{{"type":"slash_command","name":"ban","description":"Ban"}},"actions":[{}]}},
            {{"trigger":{{"type":"custom_event","name":"later"}},"actions":[{{"type":"debug_log","message":"later"}}]}}]}}"#,
        CONFIRM.replace(
            r#"{"type":"reply","content":"Done"}"#,
            r#"{"type":"schedule_task","timestamp":{"type":"number","value":9999999999},"event_name":"later","payload":{"type":"text","value":""},"result_scope":"guild","result_name":"task"}"#
        )
    ))
    .expect("compiles");
    assert!(program.dynamic_tasks);
}

#[test]
fn a_voice_trigger_takes_a_channel_or_any() {
    let compile = |channel: serde_json::Value| {
        let program: Program = serde_json::from_value(serde_json::json!({"handlers": [{
            "trigger": {"type": "voice_join", "channel_id": channel}, "actions": [{"type": "stop"}],
        }]}))
        .expect("program");
        program.compile()
    };
    for channel in [
        serde_json::Value::Null,
        serde_json::json!(" "),
        serde_json::json!("123456789012345678"),
    ] {
        let compiled = compile(channel).expect("compiles");
        assert!(compiled.gateway_needs().voice_states);
    }
    let error = compile(serde_json::json!("general")).expect_err("not an ID");
    assert!(
        error
            .to_string()
            .contains("`general` is not a valid voice channel ID"),
        "{error}"
    );
}

#[test]
fn a_temporary_voice_channel_needs_a_member_who_joins_voice() {
    let compile = |trigger: serde_json::Value, user_limit: Option<u16>| {
        let program: Program = serde_json::from_value(serde_json::json!({"handlers": [{
            "trigger": trigger,
            "actions": [{
                "type": "create_temporary_voice", "name": "Room of {user.name}",
                "user_limit": user_limit,
            }],
        }]}))
        .expect("program");
        program.compile().map_err(|error| error.to_string())
    };
    let join = || serde_json::json!({"type": "voice_join", "channel_id": "123456789012345678"});
    compile(join(), None).expect("compiles");
    compile(join(), Some(99)).expect("compiles");
    for limit in [0, 100] {
        let error = compile(join(), Some(limit)).expect_err("out of range");
        assert!(error.contains("1 to 99 members"), "{error}");
    }
    for trigger in ["voice_move", "voice_leave", "member_join"] {
        let error = compile(serde_json::json!({"type": trigger}), None).expect_err("not in voice");
        assert!(error.contains("create temporary voice channel"), "{error}");
    }
}

#[test]
fn subscriptions_need_a_static_unique_trigger_and_reader_needs_a_result_handler() {
    use serde_json::json;
    let feed = |url: &str| json!({"trigger":{"type":"rss_item","url":url,"websub":true},"actions":[{"type":"debug_log","message":"news"}]});
    let action = |step| json!({"trigger":{"type":"member_join"},"actions":[step]});
    let url = "https://example.org/news.xml";
    for handlers in [
        vec![feed("http://example.org")],
        vec![feed("https://localhost/feed")],
        vec![feed("https://example.org/{var:url}")],
        vec![feed(url), feed(url)],
        vec![action(
            json!({"type":"rss_subscription","url":url,"enabled":false}),
        )],
        vec![action(
            json!({"type":"rss_read","url":url,"event_name":"missing"}),
        )],
        vec![action(
            json!({"type":"websub_publish","url":url,"hub":"https://example.org/{secret:key}"}),
        )],
        vec![action(
            json!({"type":"set_variable","scope":"local","name":"title","value":{"type":"rss_field","path":"title"}}),
        )],
    ] {
        let program: Program = serde_json::from_value(json!({"handlers":handlers})).unwrap();
        assert!(program.compile().is_err(), "{handlers:?}");
    }
}

const CLOUD_IMAGE: &str = "0b9a3c52-7d4e-4f7a-9c1d-2e5f60718293";

fn compile_embeds(embeds: serde_json::Value) -> Result<CompiledProgram, CompileFailure> {
    serde_json::from_value::<Program>(serde_json::json!({
        "handlers": [{
            "trigger": { "type": "slash_command", "name": "hi", "description": "Hi" },
            "actions": [{ "type": "reply", "content": "", "embeds": embeds }]
        }]
    }))
    .expect("a program")
    .compile_diagnosed()
}

#[test]
fn embeds_show_images_of_the_cloud() {
    let image = format!("media:{CLOUD_IMAGE}");
    compile_embeds(serde_json::json!([{
        "image_url": image,
        "thumbnail_url": image,
        "author": { "name": "A", "icon_url": image },
        "footer": { "text": "F", "icon_url": image }
    }]))
    .expect("a valid program");

    for refused in [
        serde_json::json!([{ "image_url": "media:unknown" }]),
        // An image is not a page to open.
        serde_json::json!([{ "title": "A", "url": image }]),
    ] {
        compile_embeds(refused).expect_err("an invalid address");
    }
}

#[test]
fn counts_the_images_of_embeds_as_files() {
    let embeds = |images: usize| {
        let image = |at: usize| format!("media:{at:08}{}", &CLOUD_IMAGE[8..]);
        (0..images)
            .map(|at| serde_json::json!({ "image_url": image(at / 2), "thumbnail_url": image(at) }))
            .collect::<Vec<_>>()
    };
    compile_embeds(embeds(10).into()).expect("ten files");
    let mut too_many = embeds(10);
    too_many[0]["author"] =
        serde_json::json!({ "name": "A", "icon_url": format!("media:{}", CLOUD_IMAGE) });
    let failure = compile_embeds(too_many.into()).expect_err("eleven files");
    assert!(matches!(
        failure.error,
        CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::TooManyMessageFiles,
                ..
            },
            ..
        }
    ));
}

#[test]
fn layouts_show_images_of_the_cloud() {
    let image =
        |at: usize| serde_json::json!({"url": format!("media:{at:08}{}", &CLOUD_IMAGE[8..])});
    let gallery = |images: std::ops::Range<usize>| serde_json::json!({"type": "gallery", "images": images.map(image).collect::<Vec<_>>()});
    let section = |at: usize| {
        serde_json::json!({"type": "section", "content": "A", "accessory":
            {"type": "image", "image": image(at)}})
    };
    let error = |components: serde_json::Value| {
        reply_error(serde_json::json!({"components": components})).map(|failure| failure.error)
    };
    // The section shows an image of the gallery again: it is sent once.
    assert_eq!(
        error(
            serde_json::json!([{"type": "container", "components": [gallery(0..10), section(9)]}])
        ),
        None
    );
    assert!(matches!(
        error(serde_json::json!([gallery(0..10), section(10)])),
        Some(CompileError::Handler {
            reason: HandlerError::Step {
                reason: StepError::TooManyMessageFiles,
                ..
            },
            ..
        })
    ));
}

#[test]
fn replace_all_takes_one_to_thirty_replacements() {
    let compiled = |count: usize| {
        let replacement =
            r#"{"from":{"type":"text","value":"a"},"to":{"type":"text","value":"b"}}"#;
        let replacements = vec![replacement; count].join(",");
        let source = format!(
            r#"{{"handlers":[{{"trigger":{{"type":"slash_command","name":"r","description":"R"}},"actions":[{{"type":"set_variable","scope":"local","name":"out","value":{{"type":"text_replace_many","text":{{"type":"text","value":"a"}},"replacements":[{replacements}]}}}}]}}]}}"#
        );
        serde_json::from_str::<Program>(&source)
            .expect("a program")
            .compile()
    };
    assert!(compiled(0).is_err());
    assert!(compiled(1).is_ok());
    assert!(compiled(30).is_ok());
    assert!(compiled(31).is_err());
}
