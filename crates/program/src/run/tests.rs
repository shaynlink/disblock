use crate::canvas::{Measure, Shape};
use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;

use crate::model::{MathOp, ModalInputSpec, Program};

use super::values::compare;
use super::*;

/// Always picks the highest number.
struct Highest;

impl Random for Highest {
    fn between(&mut self, _min: i64, max: i64) -> i64 {
        max
    }
}

fn program(json: &str) -> CompiledProgram {
    serde_json::from_str::<Program>(json)
        .expect("valid json")
        .compile()
        .expect("valid program")
}

fn context<'a>(options: &'a [(String, String)], roles: &'a [u64]) -> Context<'a> {
    Context {
        user_id: Some(42),
        user_name: Some("ada"),
        roles,
        guild_id: Some(7),
        channel_id: Some(9),
        message_id: Some(99),
        options,
        ..Context::default()
    }
}

fn run_slash(
    compiled: &CompiledProgram,
    name: &str,
    ctx: Context<'_>,
    saved: &SavedVariables,
) -> Execution {
    compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name },
                context: ctx,
            },
            saved,
            &mut Highest,
        )
        .pop()
        .expect("command matched")
}

#[test]
fn runs_the_matching_slash_command() {
    let compiled = program(
        r#"{"handlers":[
            {"trigger":{"type":"slash_command","name":"greet","description":"Greet someone",
              "options":[{"name":"who","description":"Who","kind":"user","required":true}]},
             "actions":[{"type":"reply","content":"Hello {option.who}!","ephemeral":true}]},
            {"trigger":{"type":"slash_command","name":"other","description":"Other"},
             "actions":[{"type":"reply","content":"no"}]}
        ]}"#,
    );
    let options = [("who".to_owned(), "<@1>".to_owned())];
    let execution = run_slash(
        &compiled,
        "greet",
        context(&options, &[]),
        &SavedVariables::default(),
    );
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("Hello <@1>!"),
            ephemeral: true,
        }]
    );
    assert_eq!(execution.trigger, "/greet");
    assert_eq!(execution.error, None);
}

#[test]
fn emits_redacted_observability_logs() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"debug","description":"Debug"},"actions":[{"type":"debug_log","message":"member={member:xp}, secret={server:token}"},{"type":"trace_branch","label":"premium-{server:token}"}]}]}"#,
    );
    let saved = SavedVariables {
        member: HashMap::from([("xp".to_owned(), Value::Number(7))]),
        server: HashMap::from([("token".to_owned(), Value::Text("never-log-this".to_owned()))]),
        ..SavedVariables::default()
    };

    let execution = run_slash(&compiled, "debug", context(&[], &[]), &saved);

    assert_eq!(
        execution.effects,
        vec![
            Effect::DebugLog {
                message: "member=7, secret=[server value redacted]".to_owned(),
            },
            Effect::TraceBranch {
                label: "premium-[server value redacted]".to_owned(),
            }
        ]
    );
}

#[test]
fn plans_observability_measurements_metrics_sampling_and_owner_alerts() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"observe","description":"Observe"},"actions":[
            {"type":"measure_duration","label":"send_notice","actions":[{"type":"reply","content":"done"}]},
            {"type":"increment_metric","name":"orders_processed","by":{"type":"number","value":2}},
            {"type":"sample","rate_percent":100,"actions":[{"type":"trace_branch","label":"sampled"}]},
            {"type":"notify_owner","message":"Flow failed: {var:error}"}
        ]}]}"#,
    );

    let execution = run_slash(
        &compiled,
        "observe",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(
        execution.effects,
        vec![
            Effect::MeasureDuration {
                label: "send_notice".to_owned(),
                effects: vec![Effect::Reply {
                    message: MessagePayload::text("done"),
                    ephemeral: false,
                }],
            },
            Effect::IncrementMetric {
                name: "orders_processed".to_owned(),
                by: 2,
            },
            Effect::TraceBranch {
                label: "sampled".to_owned(),
            },
            Effect::NotifyOwner {
                message: "Flow failed: ".to_owned(),
            },
        ]
    );
}

#[test]
fn plans_moderation_effects_for_a_user_command_option() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"moderate","description":"Moderate",
          "options":[{"name":"member","description":"Member","kind":"user","required":true}]},
         "actions":[
            {"type":"timeout","member_id":"{option.member}","seconds":600,"reason":"Rule violation"},
            {"type":"kick","member_id":"{option.member}","reason":"Escalated"},
            {"type":"ban","member_id":"{option.member}","reason":"Repeated violations"},
            {"type":"direct_message","member_id":"{option.member}","content":"You were moderated."}
         ]}]}"#,
    );
    let options = [("member".to_owned(), "<@!123456789012345678>".to_owned())];

    let execution = run_slash(
        &compiled,
        "moderate",
        context(&options, &[]),
        &SavedVariables::default(),
    );

    assert_eq!(
        execution.effects,
        vec![
            Effect::Timeout {
                member_id: 123_456_789_012_345_678,
                seconds: 600,
                reason: Some("Rule violation".to_owned()),
            },
            Effect::Kick {
                member_id: 123_456_789_012_345_678,
                reason: Some("Escalated".to_owned()),
            },
            Effect::Ban {
                member_id: 123_456_789_012_345_678,
                reason: Some("Repeated violations".to_owned()),
            },
            Effect::DirectMessage {
                member_id: 123_456_789_012_345_678,
                content: "You were moderated.".to_owned(),
            },
        ]
    );
    assert_eq!(execution.error, None);
}

#[test]
fn plans_deleting_the_matched_message() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"message_contains","pattern":"spam"},"actions":[
            {"type":"delete_message"},{"type":"direct_message","member_id":"123456789012345678","content":"Please do not spam."}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::Message {
                    content: "spam links",
                },
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("message matched");

    assert_eq!(
        execution.effects,
        vec![
            Effect::DeleteMessage,
            Effect::DirectMessage {
                member_id: 123_456_789_012_345_678,
                content: "Please do not spam.".to_owned(),
            },
        ]
    );
}

#[test]
fn branches_on_roles_and_sees_roles_it_adds() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"verify","description":"Verify"},"actions":[
            {"type":"if","condition":{"type":"has_role","role_id":"111111111111111111"},
             "then":[{"type":"reply","content":"Already verified"},{"type":"stop"}]},
            {"type":"add_role","role_id":"111111111111111111"},
            {"type":"if","condition":{"type":"has_role","role_id":"111111111111111111"},
             "then":[{"type":"reply","content":"Verified!"}],
             "else":[{"type":"reply","content":"unreachable"}]},
            {"type":"reply","content":"after"}
        ]}]}"#,
    );
    let saved = SavedVariables::default();

    let verified = run_slash(
        &compiled,
        "verify",
        context(&[], &[111_111_111_111_111_111]),
        &saved,
    );
    assert_eq!(
        verified.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("Already verified"),
            ephemeral: false
        }]
    );

    let fresh = run_slash(&compiled, "verify", context(&[], &[]), &saved);
    let replies: Vec<_> = fresh
        .effects
        .iter()
        .filter_map(|effect| match effect {
            Effect::Reply { message, .. } => message.content.as_deref(),
            _ => None,
        })
        .collect();
    assert_eq!(replies, ["Verified!", "after"]);
}

#[test]
fn checks_any_and_all_member_roles() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"roles","description":"Roles"},"actions":[
            {"type":"set_variable","scope":"local","name":"any","value":{"type":"has_any_role","roles":{"type":"split_text","text":{"type":"text","value":"111111111111111111,333333333333333333"},"separator":","}}},
            {"type":"set_variable","scope":"local","name":"all","value":{"type":"has_all_roles","roles":{"type":"split_text","text":{"type":"text","value":"111111111111111111,222222222222222222"},"separator":","}}},
            {"type":"set_variable","scope":"local","name":"missing","value":{"type":"has_all_roles","roles":{"type":"split_text","text":{"type":"text","value":"111111111111111111,333333333333333333"},"separator":","}}},
            {"type":"reply","content":"{var:any}/{var:all}/{var:missing}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "roles",
        context(&[], &[111_111_111_111_111_111, 222_222_222_222_222_222]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("yes/yes/no"),
            ephemeral: false,
        }]
    );
}

#[test]
fn distinguishes_null_from_an_empty_but_defined_value() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"null","description":"Null"},"actions":[
            {"type":"set_variable","scope":"local","name":"missing","value":{"type":"null"}},
            {"type":"set_variable","scope":"local","name":"empty","value":{"type":"text","value":""}},
            {"type":"set_variable","scope":"local","name":"has_missing","value":{"type":"is_defined","value":{"type":"variable","scope":"local","name":"missing"}}},
            {"type":"set_variable","scope":"local","name":"has_empty","value":{"type":"is_defined","value":{"type":"variable","scope":"local","name":"empty"}}},
            {"type":"reply","content":"{var:has_missing}/{var:has_empty}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "null",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("no/yes"),
            ephemeral: false,
        }]
    );
}

#[test]
fn creates_empty_native_collections() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"collections","description":"Collections"},"actions":[
            {"type":"set_variable","scope":"local","name":"list","value":{"type":"empty_list"}},
            {"type":"set_variable","scope":"local","name":"object","value":{"type":"empty_object"}},
            {"type":"reply","content":"{var:list}/{var:object}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "collections",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("[]/{}"),
            ephemeral: false,
        }]
    );
}

#[test]
fn appends_to_a_native_list() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"list","description":"List"},"actions":[
            {"type":"set_variable","scope":"local","name":"items","value":{"type":"list_append_native","list":{"type":"empty_list"},"item":{"type":"text","value":"first"}}},
            {"type":"reply","content":"{var:items}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "list",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text(r#"["first"]"#),
            ephemeral: false,
        }]
    );
}

#[test]
fn concatenates_native_lists() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"list","description":"List"},"actions":[
            {"type":"set_variable","scope":"local","name":"items","value":{"type":"list_concat","left":{"type":"json_parse","value":{"type":"text","value":"[\"first\",1]"}},"right":{"type":"json_parse","value":{"type":"text","value":"[true,\"last\"]"}}}},
            {"type":"reply","content":"{var:items}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "list",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text(r#"["first",1,true,"last"]"#),
            ephemeral: false,
        }]
    );
}

#[test]
fn counts_matching_native_list_values() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"count","description":"Count"},"actions":[
            {"type":"set_variable","scope":"local","name":"count","value":{"type":"list_count_value","list":{"type":"json_parse","value":{"type":"text","value":"[\"red\",\"blue\",\"red\"]"}},"item":{"type":"text","value":"red"}}},
            {"type":"reply","content":"{var:count}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "count",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("2"),
            ephemeral: false,
        }]
    );
}

#[test]
fn picks_a_weighted_native_list_value() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"weighted","description":"Weighted"},"actions":[
            {"type":"set_variable","scope":"local","name":"pick","value":{"type":"random_choice_weighted","items":{"type":"json_parse","value":{"type":"text","value":"[\"rare\",\"common\"]"}},"weights":{"type":"json_parse","value":{"type":"text","value":"[0,5]"}}}},
            {"type":"reply","content":"{var:pick}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "weighted",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("common"),
            ephemeral: false,
        }]
    );
}

#[test]
fn removes_all_matching_native_list_values() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"list","description":"List"},"actions":[
            {"type":"set_variable","scope":"local","name":"items","value":{"type":"list_remove_value","list":{"type":"json_parse","value":{"type":"text","value":"[\"first\",\"second\",\"first\"]"}},"item":{"type":"text","value":"first"}}},
            {"type":"reply","content":"{var:items}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "list",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text(r#"["second"]"#),
            ephemeral: false,
        }]
    );
}

#[test]
fn formats_discord_mentions_from_ids() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"mention","description":"Mention"},"actions":[
            {"type":"set_variable","scope":"local","name":"user","value":{"type":"mention","kind":"user","id":{"type":"text","value":"111111111111111111"}}},
            {"type":"set_variable","scope":"local","name":"channel","value":{"type":"mention","kind":"channel","id":{"type":"text","value":"222222222222222222"}}},
            {"type":"set_variable","scope":"local","name":"role","value":{"type":"mention","kind":"role","id":{"type":"text","value":"333333333333333333"}}},
            {"type":"reply","content":"{var:user}/{var:channel}/{var:role}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "mention",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text(
                "<@111111111111111111>/<#222222222222222222>/<@&333333333333333333>",
            ),
            ephemeral: false,
        }]
    );
}

#[test]
fn creates_a_discord_message_link() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"link","description":"Link"},"actions":[
            {"type":"set_variable","scope":"local","name":"link","value":{"type":"message_link","guild_id":{"type":"text","value":"111111111111111111"},"channel_id":{"type":"text","value":"222222222222222222"},"message_id":{"type":"text","value":"333333333333333333"}}},
            {"type":"reply","content":"{var:link}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "link",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text(
                "https://discord.com/channels/111111111111111111/222222222222222222/333333333333333333",
            ),
            ephemeral: false,
        }]
    );
}

#[test]
fn counts_with_saved_variables() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"message_contains","pattern":"gg"},"actions":[
            {"type":"change_variable","scope":"member","name":"xp","by":{"type":"random",
              "min":{"type":"number","value":5},"max":{"type":"number","value":10}}},
            {"type":"change_variable","scope":"server","name":"messages","by":{"type":"number","value":1}},
            {"type":"if","condition":{"type":"compare","op":"greater_or_equal",
               "left":{"type":"variable","scope":"member","name":"xp"},"right":{"type":"number","value":100}},
             "then":[{"type":"set_variable","scope":"local","name":"level","value":{"type":"math","op":"divide",
               "left":{"type":"variable","scope":"member","name":"xp"},"right":{"type":"number","value":100}}},
               {"type":"reply","content":"{user} reached level {var:level} with {member:xp} XP"}]}
        ]}]}"#,
    );
    let mut saved = SavedVariables::default();
    saved.member.insert("xp".to_owned(), Value::Number(95));

    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::Message {
                    content: "GG everyone",
                },
                context: context(&[], &[]),
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("message matched");

    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("<@42> reached level 1 with 105 XP"),
            ephemeral: false
        }]
    );
    assert_eq!(
        execution.writes,
        vec![
            VariableWrite {
                scope: Scope::Member,
                name: "xp".to_owned(),
                value: Some(Value::Number(105)),
                expires_at: None,
            },
            VariableWrite {
                scope: Scope::Server,
                name: "messages".to_owned(),
                value: Some(Value::Number(1)),
                expires_at: None,
            },
        ]
    );
}

#[test]
fn renders_every_persistent_variable_scope() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"message_contains","pattern":"scopes"},"actions":[
            {"type":"reply","content":"{bot:mode}|{guild:prefix}|{channel:topic}|{member:xp}|{user:color}|{message:stars}|{server:legacy}"}
        ]}]}"#,
    );
    let mut saved = SavedVariables::default();
    saved
        .bot
        .insert("mode".to_owned(), Value::Text("on".to_owned()));
    saved
        .guild
        .insert("prefix".to_owned(), Value::Text("!".to_owned()));
    saved
        .channel
        .insert("topic".to_owned(), Value::Text("help".to_owned()));
    saved.member.insert("xp".to_owned(), Value::Number(4));
    saved
        .user
        .insert("color".to_owned(), Value::Text("blue".to_owned()));
    saved.message.insert("stars".to_owned(), Value::Number(2));
    saved
        .server
        .insert("legacy".to_owned(), Value::Text("works".to_owned()));

    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::Message { content: "scopes" },
                context: context(&[], &[]),
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("message matched");

    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("on|!|help|4|blue|2|works"),
            ephemeral: false,
        }]
    );
}

#[test]
fn runs_only_the_first_matching_switch_case_or_default() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"message_contains","pattern":"switch"},"actions":[
            {"type":"switch","value":{"type":"variable","scope":"local","name":"mode"},"cases":[
                {"value":{"type":"number","value":1},"then":[{"type":"reply","content":"one"}]},
                {"value":{"type":"number","value":2},"then":[{"type":"reply","content":"two"}]},
                {"value":{"type":"number","value":2},"then":[{"type":"reply","content":"duplicate"}]}
            ],"default":[{"type":"reply","content":"other"}]}
        ]}]}"#,
    );

    let saved = SavedVariables::default();
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::Message { content: "switch" },
                context: context(&[], &[]),
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("message matched");
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("other"),
            ephemeral: false
        }]
    );

    let with_match = program(
        r#"{"handlers":[{"trigger":{"type":"message_contains","pattern":"switch"},"actions":[
            {"type":"set_variable","scope":"local","name":"mode","value":{"type":"number","value":2}},
            {"type":"switch","value":{"type":"variable","scope":"local","name":"mode"},"cases":[
                {"value":{"type":"number","value":1},"then":[{"type":"reply","content":"one"}]},
                {"value":{"type":"number","value":2},"then":[{"type":"reply","content":"two"}]},
                {"value":{"type":"number","value":2},"then":[{"type":"reply","content":"duplicate"}]}
            ],"default":[{"type":"reply","content":"other"}]}
        ]}]}"#,
    );
    let execution = with_match
        .handle(
            &Event {
                kind: EventKind::Message { content: "switch" },
                context: context(&[], &[]),
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("message matched");
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("two"),
            ephemeral: false
        }]
    );
}

#[test]
fn compares_text_and_numbers() {
    let text = |value: &str| Value::Text(value.to_owned());
    assert_eq!(
        compare(CompareOp::Equal, &text("10"), &Value::Number(10)),
        Ok(true)
    );
    assert_eq!(
        compare(CompareOp::Equal, &text("Yes"), &text("yes")),
        Ok(false)
    );
    assert_eq!(
        compare(CompareOp::Contains, &text("Hello World"), &text("world")),
        Ok(true)
    );
    assert_eq!(
        compare(CompareOp::Less, &text(""), &Value::Number(1)),
        Ok(true)
    );
    assert_eq!(
        compare(CompareOp::Greater, &text("abc"), &Value::Number(1)),
        Err(RunError::NotANumber("abc".to_owned()))
    );
}

#[test]
fn keeps_the_decimals_of_numbers() {
    let decimal = |value: &str| Value::Decimal(value.parse().expect("a decimal"));
    assert_eq!(
        compare(CompareOp::Equal, &decimal("1.2"), &decimal("1.7")),
        Ok(false)
    );
    assert_eq!(
        compare(
            CompareOp::Less,
            &Value::Text("1.2".to_owned()),
            &decimal("1.7")
        ),
        Ok(true)
    );
    assert_eq!(
        math(MathOp::Add, &decimal("1.5"), &Value::Number(1)),
        Ok(decimal("2.5"))
    );
    assert_eq!(
        math(MathOp::Divide, &Value::Number(7), &Value::Number(2)),
        Ok(Value::Number(3))
    );
    assert_eq!(
        math(MathOp::Modulo, &decimal("1.5"), &Value::Number(0)),
        Err(RunError::DivisionByZero)
    );
}

#[test]
fn plans_a_temporary_message() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"send_temporary_message","channel_id":"123456789012345678","content":"Welcome {user}!","delete_after_seconds":15}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::SendTemporaryMessage {
            channel_id: ChannelTarget::Id(123_456_789_012_345_678),
            message: MessagePayload::text("Welcome <@42>!"),
            delete_after_seconds: 15,
        }]
    );
}

#[test]
fn plans_removing_a_user_reaction() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"remove_user_reaction","channel_id":"123456789012345678","message_id":"222222222222222222","user_id":"420000000000000042","emoji":"👍"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::RemoveUserReaction {
            channel_id: ChannelTarget::Id(123_456_789_012_345_678),
            message_id: 222_222_222_222_222_222,
            user_id: 420_000_000_000_000_042,
            emoji: EmojiRef::Unicode("👍".to_owned()),
        }]
    );
}

#[test]
fn plans_an_updated_role() {
    let compiled = program(
        r##"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"update_role","role_id":"123456789012345678","name":"VIP {user.name}","color":"#22c55e","hoist":true,"mentionable":true,"reason":"promotion"}
        ]}]}"##,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::UpdateRole {
            role_id: RoleTarget::Id(123_456_789_012_345_678),
            name: "VIP ada".to_owned(),
            color: Some(0x22c55e),
            hoist: true,
            mentionable: true,
            reason: Some("promotion".to_owned()),
        }]
    );
}

#[test]
fn plans_a_role_position_update() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"set_role_position","role_id":"123456789012345678","position":5,"reason":"priority"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::SetRolePosition {
            role_id: RoleTarget::Id(123_456_789_012_345_678),
            position: 5,
            reason: Some("priority".to_owned()),
        }]
    );
}

#[test]
fn plans_an_updated_guild() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"update_guild","name":"Community of {user.name}","icon":"data:image/png;base64,iVBORw0KGgo=","reason":"rebrand"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::UpdateGuild {
            name: Some("Community of ada".to_owned()),
            icon: Some("data:image/png;base64,iVBORw0KGgo=".to_owned()),
            reason: Some("rebrand".to_owned()),
        }]
    );
}

#[test]
fn plans_an_updated_guild_widget() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"update_guild_widget","enabled":true,"channel_id":"123456789012345678","reason":"community setup"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::UpdateGuildWidget {
            enabled: true,
            channel_id: Some(ChannelTarget::Id(123_456_789_012_345_678)),
            clear_channel: false,
            reason: Some("community setup".to_owned()),
        }]
    );
}

#[test]
fn plans_an_updated_guild_rules_channel() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"update_guild_rules_channel","channel_id":"123456789012345678","reason":"community setup"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::UpdateGuildRulesChannel {
            channel_id: Some(ChannelTarget::Id(123_456_789_012_345_678)),
            clear_channel: false,
            reason: Some("community setup".to_owned()),
        }]
    );
}

#[test]
fn plans_an_updated_guild_public_updates_channel() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"update_guild_public_updates_channel","channel_id":"123456789012345678","reason":"community setup"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::UpdateGuildPublicUpdatesChannel {
            channel_id: Some(ChannelTarget::Id(123_456_789_012_345_678)),
            clear_channel: false,
            reason: Some("community setup".to_owned()),
        }]
    );
}

#[test]
fn plans_an_updated_guild_system_channel() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"update_guild_system_channel","channel_id":"123456789012345678","reason":"welcomer setup"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::UpdateGuildSystemChannel {
            channel_id: Some(ChannelTarget::Id(123_456_789_012_345_678)),
            clear_channel: false,
            reason: Some("welcomer setup".to_owned()),
        }]
    );
}

#[test]
fn plans_deleting_a_guild_sticker() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"delete_guild_sticker","sticker_id":"123456789012345678","reason":"outdated"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::DeleteGuildSticker {
            sticker_id: StickerTarget::Id(123_456_789_012_345_678),
            reason: Some("outdated".to_owned()),
        }]
    );
}

#[test]
fn plans_deleting_a_guild_emoji() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"delete_guild_emoji","emoji_id":"123456789012345678","reason":"outdated"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::DeleteGuildEmoji {
            emoji_id: EmojiTarget::Id(123_456_789_012_345_678),
            reason: Some("outdated".to_owned()),
        }]
    );
}

#[test]
fn plans_creating_a_guild_emoji() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"create_guild_emoji","name":"party_{user.name}","image":"data:image/png;base64,iVBORw0KGgo=","reason":"celebration"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::CreateGuildEmoji {
            name: "party_ada".to_owned(),
            image: "data:image/png;base64,iVBORw0KGgo=".to_owned(),
            reason: Some("celebration".to_owned()),
        }]
    );
}

#[test]
fn plans_creating_a_guild_sticker() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"create_guild_sticker","name":"party_{user.name}","description":"Celebrate {user.name}","tags":"party,celebrate","file_base64":"AQID","reason":"celebration"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::CreateGuildSticker {
            name: "party_ada".to_owned(),
            description: "Celebrate ada".to_owned(),
            tags: "party,celebrate".to_owned(),
            file: vec![1, 2, 3],
            reason: Some("celebration".to_owned()),
        }]
    );
}

#[test]
fn chains_created_expression_targets() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"create_guild_emoji","name":"party","image":"data:image/png;base64,iVBORw0KGgo="},
            {"type":"update_guild_emoji","emoji_id":"{created.emoji.id}","name":"renamed"},
            {"type":"create_guild_sticker","name":"party","description":"Celebrate","tags":"party","file_base64":"AQID"},
            {"type":"delete_guild_sticker","sticker_id":"{created.sticker.id}"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert!(matches!(
        execution.effects.as_slice(),
        [
            Effect::CreateGuildEmoji { .. },
            Effect::UpdateGuildEmoji {
                emoji_id: EmojiTarget::LastCreated,
                ..
            },
            Effect::CreateGuildSticker { .. },
            Effect::DeleteGuildSticker {
                sticker_id: StickerTarget::LastCreated,
                ..
            }
        ]
    ));
}

#[test]
fn plans_updating_a_guild_sticker() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"update_guild_sticker","sticker_id":"123456789012345678","name":"party_{user.name}","description":"Celebrate {user.name}","tags":"party,celebrate","reason":"renamed"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::UpdateGuildSticker {
            sticker_id: StickerTarget::Id(123_456_789_012_345_678),
            name: "party_ada".to_owned(),
            description: "Celebrate ada".to_owned(),
            tags: "party,celebrate".to_owned(),
            reason: Some("renamed".to_owned()),
        }]
    );
}

#[test]
fn plans_updating_a_guild_emoji() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"update_guild_emoji","emoji_id":"123456789012345678","name":"party_{user.name}","reason":"renamed"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::UpdateGuildEmoji {
            emoji_id: EmojiTarget::Id(123_456_789_012_345_678),
            name: "party_ada".to_owned(),
            reason: Some("renamed".to_owned()),
        }]
    );
}

#[test]
fn plans_automod_rule_updates_and_deletion() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"update_automod_rule","rule_id":"123456789012345678","name":"Blocked {user.name}","enabled":false,"reason":"maintenance"},
            {"type":"delete_automod_rule","rule_id":"222222222222222222","reason":"obsolete"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![
            Effect::UpdateAutoModRule {
                rule_id: 123_456_789_012_345_678,
                name: "Blocked ada".to_owned(),
                enabled: false,
                reason: Some("maintenance".to_owned()),
            },
            Effect::DeleteAutoModRule {
                rule_id: 222_222_222_222_222_222,
                reason: Some("obsolete".to_owned()),
            },
        ]
    );
}

#[test]
fn plans_an_updated_scheduled_event() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"member_join"},"actions":[
            {"type":"update_scheduled_event","event_id":"123456789012345678","name":"Town Hall {user.name}","description":"Updated schedule","reason":"agenda changed"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::MemberJoin,
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("member join matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::UpdateScheduledEvent {
            event_id: ScheduledEventTarget::Id(123_456_789_012_345_678),
            name: "Town Hall ada".to_owned(),
            description: Some("Updated schedule".to_owned()),
            reason: Some("agenda changed".to_owned()),
        }]
    );
}

#[test]
fn plans_original_interaction_response_actions() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"status","description":"Status"},"actions":[
            {"type":"edit_original_interaction_response","content":"Ready for {user.name}","embeds":[{"title":"Status"}]},
            {"type":"delete_original_interaction_response"}
        ]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "status" },
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("slash command matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![
            Effect::EditOriginalInteractionResponse {
                message: MessagePayload {
                    content: Some("Ready for ada".to_owned()),
                    embeds: vec![RenderedEmbed {
                        title: Some("Status".to_owned()),
                        description: None,
                        color: None,
                        url: None,
                        author: None,
                        footer: None,
                        image_url: None,
                        thumbnail_url: None,
                        fields: vec![],
                        timestamp: false,
                    }],
                    components: vec![],
                    poll: None,
                    attachments: vec![],
                    layout: false,
                },
            },
            Effect::DeleteOriginalInteractionResponse,
        ]
    );
}

#[test]
fn plans_an_explicit_interaction_defer() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"slow","description":"Slow"},"actions":[
            {"type":"defer_interaction","ephemeral":true},
            {"type":"reply","content":"Done"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "slow",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert!(matches!(
        execution.effects.as_slice(),
        [
            Effect::DeferInteraction { ephemeral: true },
            Effect::Reply { .. }
        ]
    ));
}

#[test]
fn keeps_effects_planned_before_an_error() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"split","description":"Split"},"actions":[
            {"type":"reply","content":"Computing…"},
            {"type":"wait","seconds":2},
            {"type":"set_variable","scope":"local","name":"x","value":{"type":"math","op":"divide",
              "left":{"type":"number","value":1},"right":{"type":"number","value":0}}},
            {"type":"reply","content":"never"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "split",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(
        execution.effects,
        vec![
            Effect::Reply {
                message: MessagePayload::text("Computing…"),
                ephemeral: false
            },
            Effect::Wait { seconds: 2 },
        ]
    );
    assert_eq!(execution.error, Some(RunError::DivisionByZero));
}

#[test]
fn stops_a_run_when_an_assertion_fails() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"check","description":"Check"},"actions":[
            {"type":"reply","content":"Checking…"},
            {"type":"assert","condition":{"type":"boolean","value":false},"message":{"type":"text","value":"Missing moderator role"}},
            {"type":"reply","content":"unreachable"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "check",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("Checking…"),
            ephemeral: false,
        }]
    );
    assert_eq!(
        execution.error,
        Some(RunError::AssertionFailed(
            "Missing moderator role".to_owned()
        ))
    );
}

#[test]
fn stops_a_run_when_a_flow_throws_an_error() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"abort","description":"Abort"},"actions":[
            {"type":"throw","message":{"type":"text","value":"Upstream API rejected the request"}},
            {"type":"reply","content":"unreachable"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "abort",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert!(execution.effects.is_empty());
    assert_eq!(
        execution.error,
        Some(RunError::Thrown(
            "Upstream API rejected the request".to_owned()
        ))
    );
}

#[test]
fn catches_a_flow_error_and_exposes_its_message_locally() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"recover","description":"Recover"},"actions":[
            {"type":"try_catch","try":[
                {"type":"throw","message":{"type":"text","value":"no quota"}}
            ],"catch":[
                {"type":"reply","content":"Recovered: {var:problem}"}
            ],"error_var":"problem"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "recover",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("Recovered: thrown error: no quota"),
            ephemeral: false,
        }]
    );
}

#[test]
fn reports_primitive_value_types_and_compares_them() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"types","description":"Types"},"actions":[
            {"type":"set_variable","scope":"local","name":"kind","value":{"type":"value_type","value":{"type":"decimal","value":"1.50"}}},
            {"type":"set_variable","scope":"local","name":"same","value":{"type":"same_type","left":{"type":"number","value":1},"right":{"type":"number","value":2}}},
            {"type":"reply","content":"{var:kind}/{var:same}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "types",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("decimal/yes"),
            ephemeral: false,
        }]
    );
}

#[test]
fn parses_and_formats_utc_timestamps() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"dates","description":"Dates"},"actions":[
            {"type":"set_variable","scope":"local","name":"parsed","value":{"type":"date_parse_iso","value":{"type":"text","value":"2024-01-01T23:30:00Z"}}},
            {"type":"set_variable","scope":"local","name":"tomorrow","value":{"type":"date_add","timestamp":{"type":"variable","scope":"local","name":"parsed"},"amount":{"type":"number","value":1},"unit":"days"}},
            {"type":"set_variable","scope":"local","name":"date","value":{"type":"date_format","timestamp":{"type":"variable","scope":"local","name":"tomorrow"},"format":"date"}},
            {"type":"set_variable","scope":"local","name":"india_time","value":{"type":"date_format_offset","timestamp":{"type":"variable","scope":"local","name":"parsed"},"offset_minutes":{"type":"number","value":330},"format":"date_time"}},
            {"type":"set_variable","scope":"local","name":"weekday","value":{"type":"date_part","timestamp":{"type":"variable","scope":"local","name":"tomorrow"},"part":"weekday"}},
            {"type":"set_variable","scope":"local","name":"difference","value":{"type":"date_difference","from":{"type":"variable","scope":"local","name":"parsed"},"to":{"type":"variable","scope":"local","name":"tomorrow"},"unit":"hours"}},
            {"type":"set_variable","scope":"local","name":"discord","value":{"type":"discord_timestamp_at","timestamp":{"type":"variable","scope":"local","name":"tomorrow"},"style":"long_date_time"}},
            {"type":"reply","content":"{var:date}/{var:india_time}/{var:weekday}/{var:difference}/{var:discord}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "dates",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text(
                "2024-01-02/2024-01-02 05:00:00 UTC+05:30/2/24/<t:1704238200:F>"
            ),
            ephemeral: false,
        }]
    );
}

#[test]
fn creates_utc_timestamps_from_calendar_parts() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"parts","description":"Parts"},"actions":[
            {"type":"set_variable","scope":"local","name":"timestamp","value":{"type":"date_from_parts","year":{"type":"number","value":2024},"month":{"type":"number","value":2},"day":{"type":"number","value":29},"hour":{"type":"number","value":12},"minute":{"type":"number","value":34},"second":{"type":"number","value":56}}},
            {"type":"reply","content":"{var:timestamp}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "parts",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("1709210096"),
            ephemeral: false,
        }]
    );
}

#[test]
fn rejects_invalid_utc_date_parts() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"parts","description":"Parts"},"actions":[
            {"type":"set_variable","scope":"local","name":"timestamp","value":{"type":"date_from_parts","year":{"type":"number","value":2024},"month":{"type":"number","value":2},"day":{"type":"number","value":30},"hour":{"type":"number","value":0},"minute":{"type":"number","value":0},"second":{"type":"number","value":0}}}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "parts",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, Some(RunError::InvalidDateParts));
}

#[test]
fn creates_timestamps_from_local_timezone_parts() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"parts","description":"Parts"},"actions":[
            {"type":"set_variable","scope":"local","name":"timestamp","value":{"type":"date_from_parts_timezone","year":{"type":"number","value":2024},"month":{"type":"number","value":1},"day":{"type":"number","value":1},"hour":{"type":"number","value":0},"minute":{"type":"number","value":0},"second":{"type":"number","value":0},"timezone":{"type":"text","value":"Europe/Paris"}}},
            {"type":"reply","content":"{var:timestamp}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "parts",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("1704063600"),
            ephemeral: false,
        }]
    );
}

#[test]
fn rejects_nonexistent_local_timezone_times() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"parts","description":"Parts"},"actions":[
            {"type":"set_variable","scope":"local","name":"timestamp","value":{"type":"date_from_parts_timezone","year":{"type":"number","value":2024},"month":{"type":"number","value":3},"day":{"type":"number","value":31},"hour":{"type":"number","value":2},"minute":{"type":"number","value":30},"second":{"type":"number","value":0},"timezone":{"type":"text","value":"Europe/Paris"}}}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "parts",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, Some(RunError::NonexistentLocalDateTime));
}

#[test]
fn rejects_utc_offsets_outside_the_supported_range() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"offset","description":"Offset"},"actions":[
            {"type":"set_variable","scope":"local","name":"formatted","value":{"type":"date_format_offset","timestamp":{"type":"number","value":1704067200},"offset_minutes":{"type":"number","value":841},"format":"time"}}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "offset",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, Some(RunError::InvalidUtcOffset));
}

#[test]
fn formats_iana_timezones_across_daylight_saving_transitions() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"timezone","description":"Timezone"},"actions":[
            {"type":"set_variable","scope":"local","name":"winter","value":{"type":"date_format_timezone","timestamp":{"type":"number","value":1704067200},"timezone":{"type":"text","value":"Europe/Paris"},"format":"date_time"}},
            {"type":"set_variable","scope":"local","name":"summer","value":{"type":"date_format_timezone","timestamp":{"type":"number","value":1719792000},"timezone":{"type":"text","value":"Europe/Paris"},"format":"date_time"}},
            {"type":"reply","content":"{var:winter}/{var:summer}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "timezone",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text(
                "2024-01-01 01:00:00 UTC+01:00/2024-07-01 02:00:00 UTC+02:00"
            ),
            ephemeral: false,
        }]
    );
}

#[test]
fn knows_utc_as_a_time_zone() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"utc","description":"UTC"},"actions":[
            {"type":"set_variable","scope":"local","name":"date","value":{"type":"date_format_timezone","timestamp":{"type":"number","value":1719792000},"timezone":{"type":"text","value":"UTC"},"format":"date_time"}},
            {"type":"reply","content":"{var:date}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "utc",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("2024-07-01 00:00:00 UTC"),
            ephemeral: false,
        }]
    );
}

#[test]
fn reads_iana_calendar_parts_in_local_time() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"parts","description":"Parts"},"actions":[
            {"type":"set_variable","scope":"local","name":"hour","value":{"type":"date_part_timezone","timestamp":{"type":"number","value":1711845000},"timezone":{"type":"text","value":"Europe/Paris"},"part":"hour"}},
            {"type":"set_variable","scope":"local","name":"weekday","value":{"type":"date_part_timezone","timestamp":{"type":"number","value":1711845000},"timezone":{"type":"text","value":"Europe/Paris"},"part":"weekday"}},
            {"type":"reply","content":"{var:hour}/{var:weekday}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "parts",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("1/7"),
            ephemeral: false,
        }]
    );
}

#[test]
fn rejects_unknown_iana_timezones() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"timezone","description":"Timezone"},"actions":[
            {"type":"set_variable","scope":"local","name":"formatted","value":{"type":"date_format_timezone","timestamp":{"type":"number","value":1704067200},"timezone":{"type":"text","value":"Mars/Olympus"},"format":"time"}}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "timezone",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(
        execution.error,
        Some(RunError::InvalidTimezone("Mars/Olympus".to_owned()))
    );
}

#[test]
fn compares_and_sets_a_persistent_value_once() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"claim","description":"Claim"},"actions":[
            {"type":"compare_and_set_variable","scope":"member","name":"count","expected":{"type":"number","value":4},"value":{"type":"number","value":5},"result_var":"claimed"},
            {"type":"compare_and_set_variable","scope":"member","name":"count","expected":{"type":"number","value":4},"value":{"type":"number","value":6},"result_var":"stale"},
            {"type":"reply","content":"{var:claimed}/{var:stale}/{member:count}"}
        ]}]}"#,
    );
    let mut saved = SavedVariables::default();
    saved.member.insert("count".to_owned(), Value::Number(4));
    let execution = run_slash(&compiled, "claim", context(&[], &[]), &saved);
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("yes/no/5"),
            ephemeral: false,
        }]
    );
    assert_eq!(
        execution.writes,
        vec![VariableWrite {
            scope: Scope::Member,
            name: "count".to_owned(),
            value: Some(Value::Number(5)),
            expires_at: None,
        }]
    );
}

#[test]
fn stores_a_persistent_value_with_a_ttl() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"verify","description":"Verify"},"actions":[
            {"type":"set_variable_ttl","scope":"member","name":"code","value":{"type":"text","value":"123456"},"ttl_seconds":{"type":"number","value":300}}
        ]}]}"#,
    );
    let event = Event {
        kind: EventKind::SlashCommand { name: "verify" },
        context: Context {
            now_unix: Some(1_700_000_000),
            ..Context::default()
        },
    };
    let execution = compiled
        .handle(&event, &SavedVariables::default(), &mut Highest)
        .pop()
        .expect("command matched");
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.writes,
        vec![VariableWrite {
            scope: Scope::Member,
            name: "code".to_owned(),
            value: Some(Value::Text("123456".to_owned())),
            expires_at: Some(1_700_000_300),
        }]
    );
}

#[test]
fn lists_persistent_variable_keys_by_prefix() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"tickets","description":"Tickets"},"actions":[
            {"type":"set_variable","scope":"member","name":"ticket_open","value":{"type":"number","value":1}},
            {"type":"set_variable","scope":"member","name":"keys","value":{"type":"variable_keys","scope":"member","prefix":"ticket_"}}
        ]}]}"#,
    );
    let mut saved = SavedVariables::default();
    saved
        .member
        .insert("ticket_closed".to_owned(), Value::Number(2));
    saved
        .member
        .insert("profile".to_owned(), Value::Text("ignored".to_owned()));
    let execution = run_slash(&compiled, "tickets", context(&[], &[]), &saved);
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.writes,
        vec![
            VariableWrite {
                scope: Scope::Member,
                name: "keys".to_owned(),
                value: Some(Value::List(vec![
                    Value::Text("ticket_closed".to_owned()),
                    Value::Text("ticket_open".to_owned()),
                ])),
                expires_at: None,
            },
            VariableWrite {
                scope: Scope::Member,
                name: "ticket_open".to_owned(),
                value: Some(Value::Number(1)),
                expires_at: None,
            },
        ]
    );
}

#[test]
fn reads_a_persistent_variable_from_a_computed_name() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"ticket","description":"Ticket"},"actions":[
            {"type":"set_variable","scope":"member","name":"ticket_open","value":{"type":"number","value":8}},
            {"type":"set_variable","scope":"member","name":"current_ticket","value":{"type":"stored_variable","scope":"member","name":{"type":"text","value":"ticket_open"}}}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "ticket",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.writes,
        vec![
            VariableWrite {
                scope: Scope::Member,
                name: "current_ticket".to_owned(),
                value: Some(Value::Number(8)),
                expires_at: None,
            },
            VariableWrite {
                scope: Scope::Member,
                name: "ticket_open".to_owned(),
                value: Some(Value::Number(8)),
                expires_at: None,
            },
        ]
    );
}

#[test]
fn stores_a_persistent_value_under_a_computed_name() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"ticket","description":"Ticket"},"actions":[
            {"type":"set_stored_variable","scope":"member","name":{"type":"text","value":"ticket_42"},"value":{"type":"number","value":8}}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "ticket",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.writes,
        vec![VariableWrite {
            scope: Scope::Member,
            name: "ticket_42".to_owned(),
            value: Some(Value::Number(8)),
            expires_at: None,
        }]
    );
}

#[test]
fn reads_native_object_values_entries_and_merges() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"objects","description":"Objects"},"actions":[
            {"type":"set_variable","scope":"local","name":"source","value":{"type":"json_parse","value":{"type":"text","value":"{\"b\":2,\"a\":1}"}}},
            {"type":"set_variable","scope":"local","name":"keys","value":{"type":"object_keys","object":{"type":"variable","scope":"local","name":"source"}}},
            {"type":"set_variable","scope":"local","name":"values","value":{"type":"object_values","object":{"type":"variable","scope":"local","name":"source"}}},
            {"type":"set_variable","scope":"local","name":"entries","value":{"type":"object_entries","object":{"type":"variable","scope":"local","name":"source"}}},
            {"type":"set_variable","scope":"local","name":"merged","value":{"type":"object_merge","left":{"type":"variable","scope":"local","name":"source"},"right":{"type":"json_parse","value":{"type":"text","value":"{\"b\":9,\"c\":3}"}}}},
            {"type":"reply","content":"{var:keys}/{var:values}/{var:entries}/{var:merged}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "objects",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text(
                "[\"a\",\"b\"]/[1,2]/[{\"key\":\"a\",\"value\":1},{\"key\":\"b\",\"value\":2}]/{\"a\":1,\"b\":9,\"c\":3}",
            ),
            ephemeral: false,
        }]
    );
}

#[test]
fn reads_a_native_value_through_a_simple_json_path() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"json","description":"JSON"},"actions":[
            {"type":"set_variable","scope":"local","name":"source","value":{"type":"json_parse","value":{"type":"text","value":"{\"profile\":{\"roles\":[\"reader\",\"moderator\"]}}"}}},
            {"type":"set_variable","scope":"local","name":"role","value":{"type":"json_path","value":{"type":"variable","scope":"local","name":"source"},"path":{"type":"text","value":"$.profile.roles[1]"}}},
            {"type":"set_variable","scope":"local","name":"missing","value":{"type":"json_path","value":{"type":"variable","scope":"local","name":"source"},"path":{"type":"text","value":"profile.roles[4]"}}},
            {"type":"reply","content":"{var:role}/{var:missing}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "json",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("moderator/"),
            ephemeral: false,
        }]
    );
}

#[test]
fn distinguishes_a_null_object_field_from_a_missing_field() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"object","description":"Object"},"actions":[
            {"type":"set_variable","scope":"local","name":"source","value":{"type":"json_parse","value":{"type":"text","value":"{\"verified\":null}"}}},
            {"type":"set_variable","scope":"local","name":"present","value":{"type":"object_has_key","object":{"type":"variable","scope":"local","name":"source"},"key":{"type":"text","value":"verified"}}},
            {"type":"set_variable","scope":"local","name":"missing","value":{"type":"object_has_key","object":{"type":"variable","scope":"local","name":"source"},"key":{"type":"text","value":"role"}}},
            {"type":"reply","content":"{var:present}/{var:missing}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "object",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("yes/no"),
            ephemeral: false,
        }]
    );
}

#[test]
fn encodes_and_decodes_base64_text() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"base64","description":"Base64"},"actions":[
            {"type":"set_variable","scope":"local","name":"encoded","value":{"type":"text_op","op":"base64_encode","value":{"type":"text","value":"Hello 👋"}}},
            {"type":"set_variable","scope":"local","name":"decoded","value":{"type":"text_op","op":"base64_decode","value":{"type":"variable","scope":"local","name":"encoded"}}},
            {"type":"reply","content":"{var:encoded}/{var:decoded}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "base64",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("SGVsbG8g8J+Riw==/Hello 👋"),
            ephemeral: false,
        }]
    );
}

#[test]
fn escapes_discord_mentions_without_removing_them() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"safe","description":"Safe"},"actions":[
            {"type":"set_variable","scope":"local","name":"safe","value":{"type":"text_op","op":"escape_mentions","value":{"type":"text","value":"@everyone and <@123456789012345678>"}}},
            {"type":"reply","content":"{var:safe}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "safe",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("@\u{200b}everyone and <@\u{200b}123456789012345678>"),
            ephemeral: false,
        }]
    );
}

#[test]
fn sanitizes_controls_and_clamps_text_to_discord_message_limit() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"clean","description":"Clean"},"actions":[
            {"type":"set_variable","scope":"local","name":"clean","value":{"type":"text_op","op":"sanitize_text","value":{"type":"text","value":"  hello\u0000\nworld\u0007  "}}},
            {"type":"set_variable","scope":"local","name":"short","value":{"type":"text_op","op":"truncate_discord_message","value":{"type":"text_repeat","text":{"type":"text","value":"x"},"count":{"type":"number","value":2001}}}},
            {"type":"set_variable","scope":"local","name":"length","value":{"type":"value_length","value":{"type":"variable","scope":"local","name":"short"}}},
            {"type":"reply","content":"{var:clean}/{var:length}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "clean",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("hello\nworld/2000"),
            ephemeral: false,
        }]
    );
}

#[test]
fn rejects_invalid_base64_text() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"base64","description":"Base64"},"actions":[
            {"type":"set_variable","scope":"local","name":"decoded","value":{"type":"text_op","op":"base64_decode","value":{"type":"text","value":"not base64!"}}}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "base64",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, Some(RunError::InvalidBase64));
}

#[test]
fn hashes_text_with_sha256() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"hash","description":"Hash"},"actions":[
            {"type":"set_variable","scope":"local","name":"digest","value":{"type":"text_op","op":"sha256","value":{"type":"text","value":"hello"}}},
            {"type":"reply","content":"{var:digest}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "hash",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text(
                "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
            ),
            ephemeral: false,
        }]
    );
}

#[test]
fn generates_a_version_four_uuid() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"uuid","description":"UUID"},"actions":[
            {"type":"set_variable","scope":"local","name":"id","value":{"type":"generate_uuid"}},
            {"type":"reply","content":"{var:id}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "uuid",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("ffffffff-ffff-4fff-bfff-ffffffffffff"),
            ephemeral: false,
        }]
    );
}

#[test]
fn parses_explicit_boolean_text() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"boolean","description":"Boolean"},"actions":[
            {"type":"set_variable","scope":"local","name":"enabled","value":{"type":"parse_boolean","value":{"type":"text","value":" YES "}}},
            {"type":"set_variable","scope":"local","name":"disabled","value":{"type":"parse_boolean","value":{"type":"text","value":"maybe"}}},
            {"type":"reply","content":"{var:enabled}/{var:disabled}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "boolean",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("yes/no"),
            ephemeral: false,
        }]
    );
}

#[test]
fn counts_native_value_lengths() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"length","description":"Length"},"actions":[
            {"type":"set_variable","scope":"local","name":"text","value":{"type":"value_length","value":{"type":"text","value":"Ada👋"}}},
            {"type":"set_variable","scope":"local","name":"list","value":{"type":"value_length","value":{"type":"json_parse","value":{"type":"text","value":"[1,2]"}}}},
            {"type":"set_variable","scope":"local","name":"object","value":{"type":"value_length","value":{"type":"json_parse","value":{"type":"text","value":"{\"a\":1,\"b\":2,\"c\":3}"}}}},
            {"type":"set_variable","scope":"local","name":"number","value":{"type":"value_length","value":{"type":"number","value":12}}},
            {"type":"reply","content":"{var:text}/{var:list}/{var:object}/{var:number}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "length",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("4/2/3/0"),
            ephemeral: false,
        }]
    );
}

#[test]
fn formats_numbers_with_grouping_and_fixed_decimals() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"format","description":"Format"},"actions":[
            {"type":"set_variable","scope":"local","name":"price","value":{"type":"format_number","value":{"type":"decimal","value":"-12345.678"},"decimals":{"type":"number","value":2}}},
            {"type":"set_variable","scope":"local","name":"count","value":{"type":"format_number","value":{"type":"number","value":1200},"decimals":{"type":"number","value":0}}},
            {"type":"reply","content":"{var:price}/{var:count}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "format",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("-12,345.68/1,200"),
            ephemeral: false,
        }]
    );
}

#[test]
fn finds_utc_day_boundaries() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"day","description":"Day"},"actions":[
            {"type":"set_variable","scope":"local","name":"timestamp","value":{"type":"date_parse_iso","value":{"type":"text","value":"2024-01-01T23:30:00Z"}}},
            {"type":"set_variable","scope":"local","name":"start","value":{"type":"date_boundary","timestamp":{"type":"variable","scope":"local","name":"timestamp"},"end":false}},
            {"type":"set_variable","scope":"local","name":"end","value":{"type":"date_boundary","timestamp":{"type":"variable","scope":"local","name":"timestamp"},"end":true}},
            {"type":"reply","content":"{var:start}/{var:end}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "day",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("1704067200/1704153599"),
            ephemeral: false,
        }]
    );
}

#[test]
fn finds_local_day_boundaries_across_daylight_saving_time() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"day","description":"Day"},"actions":[
            {"type":"set_variable","scope":"local","name":"start","value":{"type":"date_boundary_timezone","timestamp":{"type":"number","value":1711845000},"timezone":{"type":"text","value":"Europe/Paris"},"end":false}},
            {"type":"set_variable","scope":"local","name":"end","value":{"type":"date_boundary_timezone","timestamp":{"type":"number","value":1711845000},"timezone":{"type":"text","value":"Europe/Paris"},"end":true}},
            {"type":"reply","content":"{var:start}/{var:end}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "day",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("1711839600/1711922399"),
            ephemeral: false,
        }]
    );
}

#[test]
fn matches_regular_expressions() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
            {"type":"set_variable","scope":"local","name":"matches","value":{"type":"regex_matches","text":{"type":"text","value":"hello 42"},"pattern":{"type":"text","value":"^hello \\d+$"}}},
            {"type":"set_variable","scope":"local","name":"misses","value":{"type":"regex_matches","text":{"type":"text","value":"hello xx"},"pattern":{"type":"text","value":"^hello \\d+$"}}},
            {"type":"reply","content":"{var:matches}/{var:misses}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "regex",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("yes/no"),
            ephemeral: false,
        }]
    );
}

#[test]
fn rejects_invalid_regular_expressions() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
            {"type":"set_variable","scope":"local","name":"matches","value":{"type":"regex_matches","text":{"type":"text","value":"hello"},"pattern":{"type":"text","value":"("}}}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "regex",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, Some(RunError::InvalidRegex));
}

#[test]
fn finds_the_first_regular_expression_match() {
    let compiled = program(
        r##"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
            {"type":"set_variable","scope":"local","name":"first","value":{"type":"regex_find_first","text":{"type":"text","value":"Ticket #42, then #99"},"pattern":{"type":"text","value":"#\\d+"}}},
            {"type":"set_variable","scope":"local","name":"missing","value":{"type":"regex_find_first","text":{"type":"text","value":"no ticket"},"pattern":{"type":"text","value":"#\\d+"}}},
            {"type":"reply","content":"{var:first}/{var:missing}"}
        ]}]}"##,
    );
    let execution = run_slash(
        &compiled,
        "regex",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("#42/"),
            ephemeral: false,
        }]
    );
}

#[test]
fn finds_all_regular_expression_matches() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
            {"type":"set_variable","scope":"local","name":"matches","value":{"type":"regex_find_all","text":{"type":"text","value":"Ticket 42, then 99"},"pattern":{"type":"text","value":"\\d+"}}},
            {"type":"reply","content":"{var:matches}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "regex",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text(r#"["42","99"]"#),
            ephemeral: false,
        }]
    );
}

#[test]
fn replaces_all_regular_expression_matches() {
    let compiled = program(
        r##"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
            {"type":"set_variable","scope":"local","name":"masked","value":{"type":"regex_replace","text":{"type":"text","value":"Ticket 42, then 99"},"pattern":{"type":"text","value":"\\d+"},"replacement":{"type":"text","value":"#"}}},
            {"type":"reply","content":"{var:masked}"}
        ]}]}"##,
    );
    let execution = run_slash(
        &compiled,
        "regex",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("Ticket #, then #"),
            ephemeral: false,
        }]
    );
}

#[test]
fn extracts_a_named_regular_expression_group() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
            {"type":"set_variable","scope":"local","name":"ticket","value":{"type":"regex_named_group","text":{"type":"text","value":"Ticket 42"},"pattern":{"type":"text","value":"Ticket (?P<id>\\d+)"},"group":{"type":"text","value":"id"}}},
            {"type":"reply","content":"{var:ticket}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "regex",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("42"),
            ephemeral: false,
        }]
    );
}

#[test]
fn validates_regular_expression_patterns() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"regex","description":"Regex"},"actions":[
            {"type":"set_variable","scope":"local","name":"valid","value":{"type":"regex_is_valid","pattern":{"type":"text","value":"\\d+"}}},
            {"type":"set_variable","scope":"local","name":"invalid","value":{"type":"regex_is_valid","pattern":{"type":"text","value":"("}}},
            {"type":"reply","content":"{var:valid}/{var:invalid}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "regex",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("yes/no"),
            ephemeral: false,
        }]
    );
}

#[test]
fn validates_raw_discord_snowflake_ids() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"id","description":"ID"},"actions":[
            {"type":"set_variable","scope":"local","name":"valid","value":{"type":"is_discord_id","value":{"type":"text","value":"123456789012345678"}}},
            {"type":"set_variable","scope":"local","name":"mention","value":{"type":"is_discord_id","value":{"type":"text","value":"<@123456789012345678>"}}},
            {"type":"set_variable","scope":"local","name":"zero","value":{"type":"is_discord_id","value":{"type":"text","value":"000000000000000000"}}},
            {"type":"reply","content":"{var:valid}/{var:mention}/{var:zero}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "id",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("yes/no/no"),
            ephemeral: false,
        }]
    );
}

#[test]
fn validates_email_address_shapes() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"email","description":"Email"},"actions":[
            {"type":"set_variable","scope":"local","name":"valid","value":{"type":"is_email","value":{"type":"text","value":"ada+bot@example.co.uk"}}},
            {"type":"set_variable","scope":"local","name":"domain","value":{"type":"is_email","value":{"type":"text","value":"ada@example"}}},
            {"type":"set_variable","scope":"local","name":"label","value":{"type":"is_email","value":{"type":"text","value":"ada@-example.com"}}},
            {"type":"reply","content":"{var:valid}/{var:domain}/{var:label}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "email",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("yes/no/no"),
            ephemeral: false,
        }]
    );
}

#[test]
fn validates_http_url_shapes() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"url","description":"URL"},"actions":[
            {"type":"set_variable","scope":"local","name":"valid","value":{"type":"is_url","value":{"type":"text","value":"https://example.com/path?q=1"}}},
            {"type":"set_variable","scope":"local","name":"protocol","value":{"type":"is_url","value":{"type":"text","value":"ftp://example.com"}}},
            {"type":"set_variable","scope":"local","name":"credentials","value":{"type":"is_url","value":{"type":"text","value":"https://user@example.com"}}},
            {"type":"reply","content":"{var:valid}/{var:protocol}/{var:credentials}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "url",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("yes/no/no"),
            ephemeral: false,
        }]
    );
}

#[test]
fn rejects_an_invalid_computed_variable_name() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"ticket","description":"Ticket"},"actions":[
            {"type":"set_variable","scope":"member","name":"current_ticket","value":{"type":"stored_variable","scope":"member","name":{"type":"text","value":"Ticket Open"}}}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "ticket",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(
        execution.error,
        Some(RunError::InvalidVariableName("Ticket Open".to_owned()))
    );
}

#[test]
fn runs_button_and_select_menu_triggers_with_rich_messages() {
    let compiled = program(
        r##"{"handlers":[
            {"trigger":{"type":"button_click","id":"claim"},
             "actions":[
                {"type":"update_message","content":"","embeds":[{"title":"Claimed by {user.name}","color":"#22C55E","fields":[{"name":"User","value":"{user}","inline":true}]}],
                 "components":[{"type":"buttons","buttons":[{"type":"action","id":"claim","label":"Claimed","style":"secondary","disabled":true}]}]},
                {"type":"reply","content":"All yours, {user}!","ephemeral":true}
             ]},
            {"trigger":{"type":"select_menu","id":"role_menu"},
             "actions":[
                {"type":"if","condition":{"type":"compare","op":"equal","left":{"type":"selected"},"right":{"type":"text","value":"vip"}},
                 "then":[{"type":"add_role","role_id":"111111111111111111"}]},
                {"type":"reply","content":"Picked {selected}","ephemeral":true}
             ]}
        ]}"##,
    );
    let saved = SavedVariables::default();

    let button_exec = compiled
        .handle(
            &Event {
                kind: EventKind::ButtonClick { id: "claim" },
                context: context(&[], &[]),
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("button matched");
    assert_eq!(button_exec.trigger, "button \"claim\"");
    assert_eq!(button_exec.error, None);
    assert_eq!(button_exec.effects.len(), 2);
    match &button_exec.effects[0] {
        Effect::UpdateMessage { message } => {
            assert_eq!(message.content, None);
            assert_eq!(message.embeds[0].title.as_deref(), Some("Claimed by ada"));
            assert_eq!(message.embeds[0].color, Some(0x0022_C55E));
            assert_eq!(message.embeds[0].fields[0].value, "<@42>");
        }
        other => panic!("unexpected first effect: {other:?}"),
    }

    let mut select_ctx = context(&[], &[]);
    select_ctx.selected = Some("vip");
    let select_exec = compiled
        .handle(
            &Event {
                kind: EventKind::SelectMenu { id: "role_menu" },
                context: select_ctx,
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("select menu matched");
    assert_eq!(select_exec.trigger, "select menu \"role_menu\"");
    assert_eq!(
        select_exec.effects,
        vec![
            Effect::AddRole {
                role_id: 111_111_111_111_111_111
            },
            Effect::Reply {
                message: MessagePayload::text("Picked vip"),
                ephemeral: true
            }
        ]
    );
}

#[test]
fn rejects_unknown_fields() {
    let result = serde_json::from_str::<Program>(
        r#"{"handlers":[{"trigger":{"type":"member_join","extra":1},"actions":[]}]}"#,
    );
    assert!(result.is_err());
}

#[test]
fn runs_member_leave_and_schedule_handlers() {
    let compiled = program(
        r#"{"handlers":[
            {"trigger":{"type":"member_leave"},
             "actions":[{"type":"send_message","channel_id":"123456789012345678","content":"Goodbye {user.name}"}]},
            {"trigger":{"type":"schedule","interval":15,"unit":"minutes"},
             "actions":[{"type":"set_variable","scope":"local","name":"n","value":{"type":"number","value":3}},
                        {"type":"send_message","channel_id":"123456789012345678","content":"Tick {var:n}"}]}
        ]}"#,
    );
    let saved = SavedVariables::default();

    let leave = compiled
        .handle(
            &Event {
                kind: EventKind::MemberLeave,
                context: context(&[], &[]),
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("member leave matched");
    assert_eq!(leave.trigger, "member leave");
    assert_eq!(
        leave.effects,
        vec![Effect::SendMessage {
            channel_id: ChannelTarget::Id(123_456_789_012_345_678),
            message: MessagePayload::text("Goodbye ada"),
            reply_to_message_id: None,
        }]
    );

    let schedule_ctx = Context::default();
    let schedule = compiled
        .handle(
            &Event {
                kind: EventKind::Schedule {
                    interval: 15,
                    unit: ScheduleUnit::Minutes,
                },
                context: schedule_ctx,
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("schedule matched");
    assert_eq!(schedule.trigger, "every 15 minutes");
    assert_eq!(
        schedule.effects,
        vec![Effect::SendMessage {
            channel_id: ChannelTarget::Id(123_456_789_012_345_678),
            message: MessagePayload::text("Tick 3"),
            reply_to_message_id: None,
        }]
    );
}

#[test]
fn runs_one_shot_timestamp_handlers() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"at_time","timestamp":1800000000},"actions":[{"type":"send_message","channel_id":"123456789012345678","content":"Once"}]}]}"#,
    );
    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::AtTime {
                    timestamp: 1_800_000_000,
                },
                context: Context::default(),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("timestamp trigger matched");
    assert_eq!(execution.trigger, "at 1800000000");
    assert_eq!(
        execution.effects,
        vec![Effect::SendMessage {
            channel_id: ChannelTarget::Id(123_456_789_012_345_678),
            message: MessagePayload::text("Once"),
            reply_to_message_id: None,
        }]
    );
}

#[test]
fn plans_durable_dynamic_tasks_and_wait_until() {
    let compiled = program(
        r#"{"handlers":[
            {"trigger":{"type":"slash_command","name":"remind","description":"Remind"},"actions":[
                {"type":"schedule_task","timestamp":{"type":"number","value":1700000020},"event_name":"reminder_due","payload":{"type":"object_create","key":{"type":"text","value":"channel"},"value":{"type":"text","value":"123"}},"result_scope":"bot","result_name":"reminder_task"},
                {"type":"cancel_task","task_id":{"type":"created_task_id"}},
                {"type":"wait_until","timestamp":{"type":"number","value":1700000005}}
            ]},
            {"trigger":{"type":"custom_event","name":"reminder_due"},"actions":[
                {"type":"debug_log","message":"due"}
            ]}
        ]}"#,
    );
    assert!(compiled.uses_dynamic_tasks());
    let execution = run_slash(
        &compiled,
        "remind",
        Context {
            now_unix: Some(1_700_000_000),
            ..Context::default()
        },
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![
            Effect::ScheduleTask {
                timestamp: 1_700_000_020,
                event_name: "reminder_due".to_owned(),
                payload: Value::Object(BTreeMap::from([(
                    "channel".to_owned(),
                    Value::Text("123".to_owned()),
                )])),
                result_scope: Scope::Bot,
                result_name: "reminder_task".to_owned(),
            },
            Effect::CancelTask {
                task_id: TaskTarget::LastCreated,
            },
            Effect::WaitUntil {
                timestamp: 1_700_000_005,
            },
        ]
    );
}

#[test]
fn runs_reaction_add_and_remove_handlers() {
    let compiled = program(
        r#"{"handlers":[
            {"trigger":{"type":"reaction_add","emoji":"👍","message_id":"123456789012345679"},
             "actions":[{"type":"add_role","role_id":"111111111111111111"},{"type":"reply","content":"Reacted {emoji} on {message.id}"}]},
            {"trigger":{"type":"reaction_remove"},
             "actions":[{"type":"remove_role","role_id":"111111111111111111"}]}
        ]}"#,
    );
    let saved = SavedVariables::default();
    let mut reaction_ctx = context(&[], &[]);
    reaction_ctx.message_id = Some(123_456_789_012_345_679);
    reaction_ctx.emoji = Some("👍");

    let wrong_msg = compiled.handle(
        &Event {
            kind: EventKind::ReactionAdd {
                emoji: EventEmoji::Unicode("👍"),
                message_id: 999,
            },
            context: reaction_ctx.clone(),
        },
        &saved,
        &mut Highest,
    );
    assert!(wrong_msg.is_empty());

    let reaction_add = compiled
        .handle(
            &Event {
                kind: EventKind::ReactionAdd {
                    emoji: EventEmoji::Unicode("👍"),
                    message_id: 123_456_789_012_345_679,
                },
                context: reaction_ctx.clone(),
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("reaction add matched");
    assert_eq!(
        reaction_add.effects,
        vec![
            Effect::AddRole {
                role_id: 111_111_111_111_111_111,
            },
            Effect::Reply {
                message: MessagePayload::text("Reacted 👍 on 123456789012345679"),
                ephemeral: false,
            },
        ]
    );

    let reaction_remove = compiled
        .handle(
            &Event {
                kind: EventKind::ReactionRemove {
                    emoji: EventEmoji::Custom { id: 555 },
                    message_id: 999,
                },
                context: reaction_ctx,
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("reaction remove matched wildcard");
    assert_eq!(
        reaction_remove.effects,
        vec![Effect::RemoveRole {
            role_id: 111_111_111_111_111_111,
        }]
    );
}

#[test]
fn runs_modals_subcommands_context_commands_and_dynamic_ids() {
    let compiled = program(
        r#"{"handlers":[
            {"trigger":{"type":"slash_subcommand","command":"ticket","subcommand":"open","description":"Open a ticket"},
             "actions":[{"type":"show_modal","id":"ticket_form","title":"New ticket for {user.name}",
                         "inputs":[{"id":"topic","label":"Topic","style":"short","required":true}]}]},
            {"trigger":{"type":"modal_submit","id":"ticket_form"},
             "actions":[
                {"type":"set_variable","scope":"local","name":"t","value":{"type":"modal_field","id":"topic"}},
                {"type":"reply","content":"Ticket created: {var:t}","ephemeral":true}
             ]},
            {"trigger":{"type":"select_menu","id":"role_picker"},
             "actions":[{"type":"add_role","role_id":"{selected}"}]}
        ]}"#,
    );
    let saved = SavedVariables::default();

    let sub_exec = compiled
        .handle(
            &Event {
                kind: EventKind::SlashSubcommand {
                    command: "ticket",
                    group: None,
                    subcommand: "open",
                },
                context: context(&[], &[]),
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("subcommand matched");
    assert_eq!(
        sub_exec.effects,
        vec![Effect::ShowModal {
            id: "ticket_form".to_owned(),
            title: "New ticket for ada".to_owned(),
            inputs: vec![RenderedModalInput {
                id: "topic".to_owned(),
                label: "Topic".to_owned(),
                style: TextInputStyle::Short,
                placeholder: None,
                required: true,
                min_length: None,
                max_length: None,
                value: None,
            }],
        }]
    );

    let modal_fields = [("topic".to_owned(), "Billing help".to_owned())];
    let mut modal_ctx = context(&[], &[]);
    modal_ctx.modal_fields = &modal_fields;
    let modal_exec = compiled
        .handle(
            &Event {
                kind: EventKind::ModalSubmit { id: "ticket_form" },
                context: modal_ctx,
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("modal matched");
    assert_eq!(
        modal_exec.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("Ticket created: Billing help"),
            ephemeral: true,
        }]
    );

    let mut select_ctx = context(&[], &[]);
    select_ctx.selected = Some("123456789012345678");
    let role_exec = compiled
        .handle(
            &Event {
                kind: EventKind::SelectMenu { id: "role_picker" },
                context: select_ctx,
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("select menu matched");
    assert_eq!(
        role_exec.effects,
        vec![Effect::AddRole {
            role_id: 123_456_789_012_345_678
        }]
    );

    let _ = ModalInputSpec {
        id: "x".to_owned(),
        label: "x".to_owned(),
        style: TextInputStyle::Short,
        placeholder: None,
        required: true,
        min_length: None,
        max_length: None,
        value: None,
    };
}

#[test]
fn runs_scheduled_event_handlers_with_event_placeholders() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"guild_scheduled_event","kind":"create"},"actions":[{"type":"send_message","channel_id":"123456789012345678","content":"{event.name}: {event.description} ({event.id})"}]}]}"#,
    );
    let mut ctx = context(&[], &[]);
    ctx.scheduled_event_id = Some(55);
    ctx.scheduled_event_name = Some("Town Hall");
    ctx.scheduled_event_description = Some("Quarterly update");

    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::GuildScheduledEvent {
                    kind: ScheduledEventKind::Create,
                },
                context: ctx,
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("scheduled event matched");

    assert_eq!(
        execution.effects,
        vec![Effect::SendMessage {
            channel_id: ChannelTarget::Id(123_456_789_012_345_678),
            message: MessagePayload::text("Town Hall: Quarterly update (55)"),
            reply_to_message_id: None,
        }]
    );
}

#[test]
fn executes_reusable_subflows_with_shared_local_state() {
    let compiled = program(
        r#"{
            "subflows":[
                {"name":"add_badge","actions":[
                    {"type":"add_role","role_id":"123456789012345678"},
                    {"type":"set_variable","scope":"local","name":"status","value":{"type":"text","value":"badged"}}
                ]}
            ],
            "handlers":[
                {"trigger":{"type":"slash_command","name":"verify","description":"Verify"},"actions":[
                    {"type":"call_subflow","name":"add_badge"},
                    {"type":"reply","content":"Status: {var:status}","ephemeral":true}
                ]}
            ]
        }"#,
    );

    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "verify" },
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("slash command matched");

    assert_eq!(
        execution.effects,
        vec![
            Effect::AddRole {
                role_id: 123_456_789_012_345_678
            },
            Effect::Reply {
                message: MessagePayload::text("Status: badged"),
                ephemeral: true
            }
        ]
    );
}

#[test]
fn returns_from_a_subflow_without_stopping_its_caller() {
    let compiled = program(
        r#"{
            "subflows":[{"name":"guard","actions":[
                {"type":"reply","content":"before return"},
                {"type":"return"},
                {"type":"reply","content":"unreachable"}
            ]}],
            "handlers":[{"trigger":{"type":"slash_command","name":"run","description":"Run"},"actions":[
                {"type":"call_subflow","name":"guard"},
                {"type":"reply","content":"after return"}
            ]}]
        }"#,
    );

    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "run" },
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("slash command matched");
    let replies: Vec<_> = execution
        .effects
        .into_iter()
        .filter_map(|effect| match effect {
            Effect::Reply { message, .. } => message.content,
            _ => None,
        })
        .collect();
    assert_eq!(replies, ["before return", "after return"]);
}

#[test]
fn binds_typed_subflow_arguments_without_leaking_local_parameters() {
    let compiled = program(
        r#"{
            "subflows":[{"name":"announce","parameters":["name","count"],"actions":[
                {"type":"reply","content":"{var:name} has {var:count}"}
            ]}],
            "handlers":[{"trigger":{"type":"slash_command","name":"run","description":"Run"},"actions":[
                {"type":"set_variable","scope":"local","name":"name","value":{"type":"text","value":"caller"}},
                {"type":"call_subflow","name":"announce","arguments":[
                    {"type":"text","value":"Ada"},{"type":"number","value":3}
                ]},
                {"type":"reply","content":"back to {var:name}"}
            ]}]
        }"#,
    );

    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "run" },
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("slash command matched");
    let replies: Vec<_> = execution
        .effects
        .into_iter()
        .filter_map(|effect| match effect {
            Effect::Reply { message, .. } => message.content,
            _ => None,
        })
        .collect();
    assert_eq!(replies, ["Ada has 3", "back to caller"]);
}

#[test]
fn exposes_a_subflow_return_value_to_the_caller() {
    let compiled = program(
        r#"{
            "subflows":[{"name":"identity","parameters":["value"],"actions":[
                {"type":"return","value":{"type":"variable","scope":"local","name":"value"}}
            ]}],
            "handlers":[{"trigger":{"type":"slash_command","name":"run","description":"Run"},"actions":[
                {"type":"call_subflow","name":"identity","arguments":[{"type":"number","value":7}]},
                {"type":"reply","content":"result={var:result}"}
            ]}]
        }"#,
    );

    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "run" },
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("slash command matched");
    let replies: Vec<_> = execution
        .effects
        .into_iter()
        .filter_map(|effect| match effect {
            Effect::Reply { message, .. } => message.content,
            _ => None,
        })
        .collect();
    assert_eq!(replies, ["result=7"]);
}

#[test]
fn runs_unfiltered_message_handlers_in_program_order() {
    let compiled = program(
        r#"{
            "handlers":[
                {"trigger":{"type":"message_contains","pattern":"ping"},"actions":[{"type":"send_message","channel_id":"123456789012345678","content":"matched"}]},
                {"trigger":{"type":"message_create"},"actions":[{"type":"send_message","channel_id":"123456789012345678","content":"every {message.content}"}]}
            ]
        }"#,
    );
    let context = Context {
        message_content: Some("ping"),
        ..Context::default()
    };
    let executions = compiled.handle(
        &Event {
            kind: EventKind::Message { content: "ping" },
            context,
        },
        &SavedVariables::default(),
        &mut Highest,
    );
    let messages: Vec<_> = executions
        .into_iter()
        .flat_map(|execution| execution.effects)
        .filter_map(|effect| match effect {
            Effect::SendMessage { message, .. } => message.content,
            _ => None,
        })
        .collect();
    assert_eq!(messages, ["matched", "every ping"]);
}

#[test]
fn runs_channel_events_and_created_channel_chaining() {
    let compiled = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"channel_create"},
                    "actions":[
                        {"type":"send_message","channel_id":"123456789012345678","content":"Created {channel} (#{channel.name})"}
                    ]
                },
                {
                    "trigger":{"type":"channel_delete"},
                    "actions":[
                        {"type":"send_message","channel_id":"123456789012345678","content":"Deleted #{channel.name} ({channel.id})"}
                    ]
                },
                {
                    "trigger":{"type":"channel_update"},
                    "actions":[
                        {"type":"send_message","channel_id":"123456789012345678","content":"Updated #{channel.name}"}
                    ]
                },
                {
                    "trigger":{"type":"slash_command","name":"ticket","description":"Open a ticket"},
                    "actions":[
                        {"type":"create_channel","name":"ticket-{user.name}","kind":"text","category_id":"222222222222222222","topic":"Owner {user}","slowmode_seconds":5},
                        {"type":"set_channel_permission","channel_id":"{created.channel.id}","target_kind":"member","target_id":"{user.id}","preset":"allow_view_send"},
                        {"type":"send_message","channel_id":"{created.channel.id}","content":"Welcome to {created.channel}"},
                        {"type":"update_thread","thread_id":"{created.channel.id}","name":"ticket-renamed","archived":true},
                        {"type":"delete_channel","channel_id":"{created.channel.id}","reason":"closed"}
                    ]
                }
            ]
        }"#,
    );

    let mut channel_ctx = Context {
        channel_id: Some(777),
        channel_name: Some("general"),
        ..Context::default()
    };
    let created = compiled
        .handle(
            &Event {
                kind: EventKind::ChannelCreate,
                context: channel_ctx.clone(),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("channel create matched");
    assert_eq!(
        created.effects,
        vec![Effect::SendMessage {
            channel_id: ChannelTarget::Id(123_456_789_012_345_678),
            message: MessagePayload::text("Created <#777> (#general)"),
            reply_to_message_id: None,
        }]
    );

    channel_ctx.channel_name = Some("old-chat");
    let deleted = compiled
        .handle(
            &Event {
                kind: EventKind::ChannelDelete,
                context: channel_ctx,
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("channel delete matched");
    assert_eq!(
        deleted.effects,
        vec![Effect::SendMessage {
            channel_id: ChannelTarget::Id(123_456_789_012_345_678),
            message: MessagePayload::text("Deleted #old-chat (777)"),
            reply_to_message_id: None,
        }]
    );

    let updated = compiled
        .handle(
            &Event {
                kind: EventKind::ChannelUpdate,
                context: Context {
                    channel_id: Some(777),
                    channel_name: Some("new-chat"),
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("channel update matched");
    assert_eq!(
        updated.effects,
        vec![Effect::SendMessage {
            channel_id: ChannelTarget::Id(123_456_789_012_345_678),
            message: MessagePayload::text("Updated #new-chat"),
            reply_to_message_id: None,
        }]
    );

    let mut slash_ctx = context(&[], &[]);
    slash_ctx.user_id = Some(420_000_000_000_000_042);
    let slash = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "ticket" },
                context: slash_ctx,
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("slash command matched");
    assert_eq!(
        slash.effects,
        vec![
            Effect::CreateChannel {
                name: "ticket-ada".to_owned(),
                kind: crate::GuildChannelKind::Text,
                category_id: Some(ChannelTarget::Id(222_222_222_222_222_222)),
                topic: Some("Owner <@420000000000000042>".to_owned()),
                slowmode_seconds: Some(5),
            },
            Effect::SetChannelPermission {
                channel_id: ChannelTarget::LastCreated,
                target_kind: crate::PermissionTargetKind::Member,
                target_id: 420_000_000_000_000_042,
                preset: crate::ChannelPermissionPreset::AllowViewSend,
            },
            Effect::SendMessage {
                channel_id: ChannelTarget::LastCreated,
                message: MessagePayload::text("Welcome to {created.channel}"),
                reply_to_message_id: None,
            },
            Effect::UpdateThread {
                thread_id: ChannelTarget::LastCreated,
                name: Some("ticket-renamed".to_owned()),
                archived: Some(true),
                locked: None,
            },
            Effect::DeleteChannel {
                channel_id: ChannelTarget::LastCreated,
                reason: Some("closed".to_owned()),
            },
        ]
    );
}

#[test]
fn runs_role_events_moderation_and_automod() {
    let compiled = program(
        r##"{
            "handlers":[
                {
                    "trigger":{"type":"role_create"},
                    "actions":[
                        {"type":"send_message","channel_id":"123456789012345678","content":"New role {role} (#{role.name}, {role.id})"}
                    ]
                },
                {
                    "trigger":{"type":"role_delete"},
                    "actions":[
                        {"type":"send_message","channel_id":"123456789012345678","content":"Deleted role {role.id}"}
                    ]
                },
                {
                    "trigger":{"type":"role_update"},
                    "actions":[
                        {"type":"send_message","channel_id":"123456789012345678","content":"Updated role {role.name}"}
                    ]
                },
                {
                    "trigger":{"type":"slash_command","name":"mod","description":"Moderation suite"},
                    "actions":[
                        {"type":"create_role","name":"Muted-{user.name}","color":"#ef4444","hoist":true,"mentionable":false,"reason":"auto"},
                        {"type":"set_member_role","action":"add","member_id":"{user.id}","role_id":"{created.role.id}"},
                        {"type":"send_message","channel_id":"123456789012345678","content":"Assigned {created.role} ({created.role.id})"},
                        {"type":"set_nickname","member_id":"{user.id}","nickname":"[Muted] {user.name}"},
                        {"type":"moderate_voice","member_id":"{user.id}","action":"mute"},
                        {"type":"remove_timeout","member_id":"{user.id}"},
                        {"type":"unban","user_id":"123456789012345678","reason":"appeal"},
                        {"type":"create_automod_rule","name":"Anti-scam","keywords":"free nitro, gift","custom_message":"Scam blocked","alert_channel_id":"222222222222222222"},
                        {"type":"delete_role","role_id":"{created.role.id}"}
                    ]
                }
            ]
        }"##,
    );

    let role_ctx = Context {
        role_id: Some(999_000_000_000_000_001),
        role_name: Some("Moderators"),
        ..Context::default()
    };
    let created = compiled
        .handle(
            &Event {
                kind: EventKind::RoleCreate,
                context: role_ctx,
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("role create matched");
    assert_eq!(
        created.effects,
        vec![Effect::SendMessage {
            channel_id: ChannelTarget::Id(123_456_789_012_345_678),
            message: MessagePayload::text(
                "New role <@&999000000000000001> (#Moderators, 999000000000000001)"
            ),
            reply_to_message_id: None,
        }]
    );

    let deleted = compiled
        .handle(
            &Event {
                kind: EventKind::RoleDelete,
                context: Context {
                    role_id: Some(999_000_000_000_000_001),
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("role delete matched");
    assert_eq!(
        deleted.effects,
        vec![Effect::SendMessage {
            channel_id: ChannelTarget::Id(123_456_789_012_345_678),
            message: MessagePayload::text("Deleted role 999000000000000001"),
            reply_to_message_id: None,
        }]
    );

    let updated = compiled
        .handle(
            &Event {
                kind: EventKind::RoleUpdate,
                context: Context {
                    role_id: Some(999_000_000_000_000_001),
                    role_name: Some("Admins"),
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("role update matched");
    assert_eq!(
        updated.effects,
        vec![Effect::SendMessage {
            channel_id: ChannelTarget::Id(123_456_789_012_345_678),
            message: MessagePayload::text("Updated role Admins"),
            reply_to_message_id: None,
        }]
    );

    let mut slash_ctx = context(&[], &[]);
    slash_ctx.user_id = Some(420_000_000_000_000_042);
    let slash = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "mod" },
                context: slash_ctx,
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("slash matched");
    assert_eq!(
        slash.effects,
        vec![
            Effect::CreateRole {
                name: "Muted-ada".to_owned(),
                color: Some(0xef4444),
                hoist: true,
                mentionable: false,
                reason: Some("auto".to_owned()),
            },
            Effect::SetMemberRole {
                action: crate::RoleChangeAction::Add,
                member_id: 420_000_000_000_000_042,
                role_id: RoleTarget::LastCreated,
                reason: None,
            },
            Effect::SendMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message: MessagePayload::text("Assigned {created.role} ({created.role.id})"),
                reply_to_message_id: None,
            },
            Effect::SetNickname {
                member_id: 420_000_000_000_000_042,
                nickname: Some("[Muted] ada".to_owned()),
                reason: None,
            },
            Effect::ModerateVoice {
                member_id: 420_000_000_000_000_042,
                action: crate::VoiceModAction::Mute,
                channel_id: None,
                reason: None,
            },
            Effect::RemoveTimeout {
                member_id: 420_000_000_000_000_042,
                reason: None,
            },
            Effect::Unban {
                user_id: 123_456_789_012_345_678,
                reason: Some("appeal".to_owned()),
            },
            Effect::CreateAutoModRule {
                name: "Anti-scam".to_owned(),
                keywords: vec!["free nitro".to_owned(), "gift".to_owned()],
                custom_message: Some("Scam blocked".to_owned()),
                alert_channel_id: Some(ChannelTarget::Id(222_222_222_222_222_222)),
                reason: None,
            },
            Effect::DeleteRole {
                role_id: RoleTarget::LastCreated,
                reason: None,
            },
        ]
    );
}

#[test]
fn runs_invites_scheduled_events_polls_and_message_edits() {
    let compiled = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"invite_delete"},
                    "actions":[
                        {"type":"create_invite","channel_id":"123456789012345678","max_age_seconds":3600,"max_uses":3,"temporary":true,"reason":"regen"},
                        {"type":"send_message","channel_id":"123456789012345678","content":"New invite {created.invite.url} (old {invite.code})"},
                        {"type":"delete_invite","code":"{created.invite.code}"}
                    ]
                },
                {
                    "trigger":{"type":"poll_vote_remove"},
                    "actions":[
                        {"type":"clear_reactions","channel_id":"{channel.id}","message_id":"{message.id}","emoji":"🔥"},
                        {"type":"edit_message","channel_id":"{channel.id}","message_id":"{message.id}","content":"Edited vote #{poll.answer_id}"},
                        {"type":"end_poll","channel_id":"{channel.id}","message_id":"{message.id}"},
                        {"type":"delete_message_by_id","channel_id":"{channel.id}","message_id":"{message.id}","reason":"cleanup"},
                        {"type":"create_scheduled_event","name":"Town Hall","description":"Live Q&A","starts_in_minutes":30,"duration_minutes":60,"location":"Stage"},
                        {"type":"delete_scheduled_event","event_id":"{created.event.id}"}
                    ]
                }
            ]
        }"#,
    );

    let invite_del = compiled
        .handle(
            &Event {
                kind: EventKind::InviteDelete,
                context: Context {
                    guild_id: Some(10),
                    channel_id: Some(123_456_789_012_345_678),
                    invite_code: Some("old123"),
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("invite_delete matched");
    assert_eq!(
        invite_del.effects,
        vec![
            Effect::CreateInvite {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                max_age_seconds: 3600,
                max_uses: 3,
                temporary: true,
                reason: Some("regen".to_owned()),
            },
            Effect::SendMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message: MessagePayload::text("New invite {created.invite.url} (old old123)"),
                reply_to_message_id: None,
            },
            Effect::DeleteInvite {
                code: InviteTarget::LastCreated,
                reason: None,
            },
        ]
    );

    let poll_rm = compiled
        .handle(
            &Event {
                kind: EventKind::PollVoteRemove,
                context: Context {
                    user_id: Some(42),
                    guild_id: Some(10),
                    channel_id: Some(123_456_789_012_345_678),
                    message_id: Some(222_222_222_222_222_222),
                    poll_answer_id: Some(2),
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("poll_vote_remove matched");
    assert_eq!(
        poll_rm.effects,
        vec![
            Effect::ClearReactions {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message_id: 222_222_222_222_222_222,
                emoji: Some(EmojiRef::Unicode("🔥".to_owned())),
            },
            Effect::EditMessage {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message_id: 222_222_222_222_222_222,
                message: MessagePayload::text("Edited vote #2"),
            },
            Effect::EndPoll {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message_id: 222_222_222_222_222_222,
            },
            Effect::DeleteMessageById {
                channel_id: ChannelTarget::Id(123_456_789_012_345_678),
                message_id: 222_222_222_222_222_222,
                reason: Some("cleanup".to_owned()),
            },
            Effect::CreateScheduledEvent {
                name: "Town Hall".to_owned(),
                description: Some("Live Q&A".to_owned()),
                starts_in_minutes: 30,
                starts_at: None,
                duration_minutes: 60,
                location: "Stage".to_owned(),
                reason: None,
            },
            Effect::DeleteScheduledEvent {
                event_id: ScheduledEventTarget::LastCreated,
                reason: None,
            },
        ]
    );
}

#[test]
fn plans_scheduled_events_at_an_exact_future_timestamp() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"event","description":"Event"},"actions":[
            {"type":"create_scheduled_event","name":"Town Hall","starts_in_minutes":60,"starts_at":"1710000180","duration_minutes":30,"location":"Stage"}
        ]}]}"#,
    );
    let mut ctx = context(&[], &[]);
    ctx.now_unix = Some(1_710_000_000);
    let execution = run_slash(&compiled, "event", ctx, &SavedVariables::default());
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::CreateScheduledEvent {
            name: "Town Hall".to_owned(),
            description: None,
            starts_in_minutes: 60,
            starts_at: Some(1_710_000_180),
            duration_minutes: 30,
            location: "Stage".to_owned(),
            reason: None,
        }]
    );
}

#[test]
fn runs_audit_stage_webhook_and_expression_handlers() {
    let program = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"audit_log_entry_create"},
                    "actions":[
                        {"type":"create_webhook","channel_id":"111111111111111111","name":"AuditBot"},
                        {"type":"update_webhook","webhook_id":"{created.webhook.id}","name":"Audit Relay","channel_id":"222222222222222222","reason":"rename"},
                        {"type":"execute_webhook","webhook_id":"{created.webhook.id}","username":"ModLog","avatar_url":"https://example.com/icon.png","content":"{audit.action} ({audit.target_id}) - {audit.reason} by {user.id}"},
                        {"type":"delete_webhook","webhook_id":"{created.webhook.id}","reason":"done"}
                    ]
                },
                {
                    "trigger":{"type":"stage_instance_event","kind":"update"},
                    "actions":[
                        {"type":"create_stage_instance","channel_id":"{channel.id}","topic":"Live: {stage.topic}"},
                        {"type":"update_stage_instance","channel_id":"{channel.id}","topic":"Q&A"},
                        {"type":"delete_stage_instance","channel_id":"{channel.id}","reason":"ended"}
                    ]
                },
                {
                    "trigger":{"type":"guild_expressions_update","kind":"stickers"},
                    "actions":[
                        {"type":"trigger_typing","channel_id":"111111111111111111"},
                        {"type":"update_channel","channel_id":"111111111111111111","name":"stickers-{expression.count}","topic":"Total stickers: {expression.count}","slowmode_seconds":15}
                    ]
                }
            ]
        }"#,
    );

    let audit_exec = program
        .handle(
            &Event {
                kind: EventKind::AuditLogEntryCreate,
                context: Context {
                    user_id: Some(77),
                    audit_action: Some("member_ban_add"),
                    audit_target_id: Some("999"),
                    audit_reason: Some("spam"),
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("audit matched");
    assert_eq!(
        audit_exec.effects,
        vec![
            Effect::CreateWebhook {
                channel_id: ChannelTarget::Id(111_111_111_111_111_111),
                name: "AuditBot".to_owned(),
                reason: None,
            },
            Effect::UpdateWebhook {
                webhook_id: WebhookTarget::LastCreated,
                name: "Audit Relay".to_owned(),
                channel_id: Some(ChannelTarget::Id(222_222_222_222_222_222)),
                reason: Some("rename".to_owned()),
            },
            Effect::ExecuteWebhook {
                webhook_id: WebhookTarget::LastCreated,
                thread_id: None,
                username: Some("ModLog".to_owned()),
                avatar_url: Some("https://example.com/icon.png".to_owned()),
                message: MessagePayload::text("member_ban_add (999) - spam by 77"),
            },
            Effect::DeleteWebhook {
                webhook_id: WebhookTarget::LastCreated,
                reason: Some("done".to_owned()),
            },
        ]
    );

    let stage_exec = program
        .handle(
            &Event {
                kind: EventKind::StageInstanceEvent {
                    kind: StageEventKind::Update,
                },
                context: Context {
                    channel_id: Some(222_222_222_222_222_222),
                    stage_topic: Some("AMA"),
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("stage matched");
    assert_eq!(
        stage_exec.effects,
        vec![
            Effect::CreateStageInstance {
                channel_id: ChannelTarget::Id(222_222_222_222_222_222),
                topic: "Live: AMA".to_owned(),
                reason: None,
            },
            Effect::UpdateStageInstance {
                channel_id: ChannelTarget::Id(222_222_222_222_222_222),
                topic: "Q&A".to_owned(),
                reason: None,
            },
            Effect::DeleteStageInstance {
                channel_id: ChannelTarget::Id(222_222_222_222_222_222),
                reason: Some("ended".to_owned()),
            },
        ]
    );

    let expr_exec = program
        .handle(
            &Event {
                kind: EventKind::GuildExpressionsUpdate {
                    kind: ExpressionEventKind::Stickers,
                },
                context: Context {
                    expression_count: Some(12),
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("expressions matched");
    assert_eq!(
        expr_exec.effects,
        vec![
            Effect::TriggerTyping {
                channel_id: ChannelTarget::Id(111_111_111_111_111_111),
            },
            Effect::UpdateChannel {
                channel_id: ChannelTarget::Id(111_111_111_111_111_111),
                name: Some("stickers-12".to_owned()),
                topic: Some("Total stickers: 12".to_owned()),
                slowmode_seconds: Some(15),
                reason: None,
            },
        ]
    );
}

#[test]
fn evaluates_advanced_text_choice_prefix_suffix_and_timestamp_expressions() {
    let compiled = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"message_contains","pattern":"!check","case_sensitive":false},
                    "actions":[
                        {"type":"set_variable","scope":"local","name":"trimmed","value":{"type":"text_op","op":"trim","value":{"type":"text","value":"  Ada Lovelace  "}}},
                        {"type":"set_variable","scope":"local","name":"upper","value":{"type":"text_op","op":"uppercase","value":{"type":"variable","scope":"local","name":"trimmed"}}},
                        {"type":"set_variable","scope":"local","name":"lower","value":{"type":"text_op","op":"lowercase","value":{"type":"variable","scope":"local","name":"upper"}}},
                        {"type":"set_variable","scope":"local","name":"len","value":{"type":"text_op","op":"length","value":{"type":"variable","scope":"local","name":"trimmed"}}},
                        {"type":"set_variable","scope":"local","name":"replaced","value":{"type":"text_replace","text":{"type":"variable","scope":"local","name":"trimmed"},"from":{"type":"text","value":"Ada"},"to":{"type":"text","value":"Grace"}}},
                        {"type":"set_variable","scope":"local","name":"choice","value":{"type":"random_choice","items":"one, two, {user.name}"}},
                        {"type":"set_variable","scope":"local","name":"ts","value":{"type":"discord_timestamp","offset_seconds":{"type":"number","value":120},"style":"relative"}},
                        {"type":"if","condition":{"type":"and","left":{"type":"compare","op":"starts_with","left":{"type":"variable","scope":"local","name":"replaced"},"right":{"type":"text","value":"grace"}},"right":{"type":"compare","op":"ends_with","left":{"type":"variable","scope":"local","name":"lower"},"right":{"type":"text","value":"lovelace"}}},"then":[
                            {"type":"reply","content":"{var:len}|{var:upper}|{var:lower}|{var:replaced}|{var:choice}|{var:ts}"}
                        ],"else":[]}
                    ]
                }
            ]
        }"#,
    );

    let exec = compiled
        .handle(
            &Event {
                kind: EventKind::Message { content: "!check" },
                context: Context {
                    user_name: Some("Babbage"),
                    now_unix: Some(1_700_000_000),
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("matched");
    assert_eq!(
        exec.effects,
        vec![Effect::Reply {
            message: MessagePayload::text(
                "12|ADA LOVELACE|ada lovelace|Grace Lovelace|Babbage|<t:1700000120:R>"
            ),
            ephemeral: false,
        }]
    );
}

#[test]
fn runs_repeat_foreach_break_continue_ternary_coalesce_concat_and_var_exists() {
    let compiled = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"message_contains","pattern":"!loop","case_sensitive":false},
                    "actions":[
                        {"type":"set_variable","scope":"local","name":"acc","value":{"type":"text","value":""}},
                        {"type":"repeat","count":{"type":"number","value":5},"index_var":"i","do":[
                            {"type":"if","condition":{"type":"compare","op":"equal","left":{"type":"variable","scope":"local","name":"i"},"right":{"type":"number","value":2}},"then":[{"type":"continue"}],"else":[]},
                            {"type":"if","condition":{"type":"compare","op":"equal","left":{"type":"variable","scope":"local","name":"i"},"right":{"type":"number","value":4}},"then":[{"type":"break"}],"else":[]},
                            {"type":"set_variable","scope":"local","name":"acc","value":{"type":"text_concat","left":{"type":"variable","scope":"local","name":"acc"},"right":{"type":"variable","scope":"local","name":"i"}}}
                        ]},
                        {"type":"for_each","list":{"type":"text","value":"alpha |  | beta"},"separator":"|","item_var":"tag","do":[
                            {"type":"set_variable","scope":"local","name":"acc","value":{"type":"text_concat","left":{"type":"variable","scope":"local","name":"acc"},"right":{"type":"text_concat","left":{"type":"text","value":":"},"right":{"type":"variable","scope":"local","name":"tag"}}}}
                        ]},
                        {"type":"set_variable","scope":"local","name":"status","value":{"type":"ternary","condition":{"type":"and","left":{"type":"var_exists","scope":"local","name":"acc"},"right":{"type":"is_empty","value":{"type":"variable","scope":"local","name":"unset"}}},"when_true":{"type":"coalesce","value":{"type":"text","value":" "},"fallback":{"type":"text","value":"READY"}},"when_false":{"type":"text","value":"FAIL"}}},
                        {"type":"reply","content":"{var:acc}/{var:status}"}
                    ]
                }
            ]
        }"#,
    );

    let exec = compiled
        .handle(
            &Event {
                kind: EventKind::Message { content: "!loop" },
                context: Context::default(),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("matched");
    assert_eq!(
        exec.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("13:alpha:beta/READY"),
            ephemeral: false,
        }]
    );
}

#[test]
fn runs_native_iteration_and_plans_bounded_flow_wrappers() {
    let compiled = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"message_contains","pattern":"!flow","case_sensitive":false},
                    "actions":[
                        {"type":"set_variable","scope":"local","name":"acc","value":{"type":"text","value":""}},
                        {"type":"for_each_value","list":{"type":"json_parse","value":{"type":"text","value":"[7,\"x\"]"}},"item_var":"entry","index_var":"index","do":[
                            {"type":"set_variable","scope":"local","name":"acc","value":{"type":"text_concat","left":{"type":"variable","scope":"local","name":"acc"},"right":{"type":"text_concat","left":{"type":"variable","scope":"local","name":"index"},"right":{"type":"variable","scope":"local","name":"entry"}}}}
                        ]},
                        {"type":"reply","content":"{var:acc}"},
                        {"type":"parallel","actions":[
                            {"type":"http_request","method":"get","url":"https://api.example.com/a"},
                            {"type":"debug_log","message":"fanout"}
                        ]},
                        {"type":"retry","attempts":3,"backoff_seconds":2,"actions":[
                            {"type":"http_request","method":"get","url":"https://api.example.com/retry"}
                        ]},
                        {"type":"action_timeout","seconds":10,"actions":[
                            {"type":"trigger_typing","channel_id":"123456789012345678"}
                        ]},
                        {"type":"debounce","scope":"member","key":"typing","seconds":{"type":"number","value":5},"event_name":"after_typing","payload":{"type":"empty_object"}}
                    ]
                },
                {"trigger":{"type":"custom_event","name":"after_typing"},"actions":[{"type":"debug_log","message":"settled"}]}
            ]
        }"#,
    );

    let execution = compiled
        .handle(
            &Event {
                kind: EventKind::Message { content: "!flow" },
                context: context(&[], &[]),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("matched");
    assert_eq!(execution.error, None);
    assert!(matches!(
        execution.effects.first(),
        Some(Effect::Reply {
            message,
            ephemeral: false,
        }) if message.content.as_deref() == Some("071x")
    ));
    assert!(matches!(
        execution.effects.get(1),
        Some(Effect::Parallel { effects }) if effects.len() == 2
    ));
    assert!(matches!(
        execution.effects.get(2),
        Some(Effect::Retry {
            attempts: 3,
            backoff_seconds: 2,
            effect,
        }) if matches!(effect.as_ref(), Effect::HttpRequest { .. })
    ));
    assert!(matches!(
        execution.effects.get(3),
        Some(Effect::ActionTimeout { seconds: 10, effect })
            if matches!(effect.as_ref(), Effect::TriggerTyping { .. })
    ));
    assert!(matches!(
        execution.effects.get(4),
        Some(Effect::Debounce {
            scope: Scope::Member,
            scope_id,
            key,
            seconds: 5,
            event_name,
            ..
        }) if scope_id == "7:42" && key == "typing" && event_name == "after_typing"
    ));
}

#[test]
fn runs_cooldown_list_ops_and_webhook_thread_id() {
    let compiled = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"slash_command","name":"daily","description":"Daily","options":[]},
                    "actions":[
                        {
                            "type":"cooldown",
                            "scope":"member",
                            "key":"daily",
                            "seconds":{"type":"number","value":120},
                            "on_cooldown":[
                                {"type":"reply","content":"Cooldown {cooldown.remaining}s ({cooldown.until})","ephemeral":true},
                                {"type":"stop"}
                            ]
                        },
                        {"type":"set_variable","scope":"member","name":"bag","value":{"type":"list_append","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"gem"},"unique":true}},
                        {"type":"set_variable","scope":"member","name":"bag","value":{"type":"list_append","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"coin"},"unique":true}},
                        {"type":"set_variable","scope":"member","name":"bag","value":{"type":"list_remove","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"GEM"},"case_sensitive":false}},
                        {"type":"set_variable","scope":"local","name":"len","value":{"type":"list_length","list":{"type":"variable","scope":"member","name":"bag"},"separator":","}},
                        {"type":"set_variable","scope":"local","name":"first","value":{"type":"list_get","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","index":{"type":"number","value":1}}},
                        {"type":"set_variable","scope":"local","name":"has","value":{"type":"list_contains","list":{"type":"variable","scope":"member","name":"bag"},"separator":",","item":{"type":"text","value":"coin"},"case_sensitive":true}},
                        {"type":"execute_webhook","webhook_id":"123456789012345678","thread_id":"987654321098765432","content":"{var:first}#{var:len}#{var:has}"}
                    ]
                }
            ]
        }"#,
    );

    let first = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "daily" },
                context: Context {
                    now_unix: Some(1_700_000_000),
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("matched");
    assert_eq!(
        first.effects,
        vec![Effect::ExecuteWebhook {
            webhook_id: WebhookTarget::Id(123_456_789_012_345_678),
            thread_id: Some(ChannelTarget::Id(987_654_321_098_765_432)),
            username: None,
            avatar_url: None,
            message: MessagePayload::text("coin#1#yes"),
        }]
    );
    assert!(first.writes.iter().any(|w| {
        w.scope == Scope::Member
            && w.name == "__cd_daily"
            && w.value == Some(Value::Number(1_700_000_120))
    }));

    let mut saved = SavedVariables::default();
    for w in first.writes {
        if w.scope == Scope::Member {
            saved
                .member
                .insert(w.name, w.value.expect("member cooldown value"));
        }
    }

    let second = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "daily" },
                context: Context {
                    now_unix: Some(1_700_000_030),
                    ..Context::default()
                },
            },
            &saved,
            &mut Highest,
        )
        .pop()
        .expect("matched");
    assert_eq!(
        second.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("Cooldown 90s (<t:1700000120:R>)"),
            ephemeral: true,
        }]
    );
}

#[test]
fn evaluates_has_permission_and_admin_override() {
    let compiled = program(
        r#"{
            "handlers":[
                {
                    "trigger":{"type":"slash_command","name":"purge","description":"Purge","options":[]},
                    "actions":[
                        {
                            "type":"if",
                            "condition":{"type":"has_permission","permission":"manage_messages"},
                            "then":[{"type":"reply","content":"Cleaned"}],
                            "else":[{"type":"reply","content":"Missing Manage Messages","ephemeral":true}]
                        }
                    ]
                }
            ]
        }"#,
    );

    let no_perms = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "purge" },
                context: Context {
                    permissions: 0,
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("matched");
    assert_eq!(
        no_perms.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("Missing Manage Messages"),
            ephemeral: true,
        }]
    );

    let mod_perms = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "purge" },
                context: Context {
                    permissions: crate::model::CommandPermission::ManageMessages.discord_bit(),
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("matched");
    assert_eq!(
        mod_perms.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("Cleaned"),
            ephemeral: false,
        }]
    );

    let admin_perms = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "purge" },
                context: Context {
                    permissions: crate::model::CommandPermission::Administrator.discord_bit(),
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("matched");
    assert_eq!(
        admin_perms.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("Cleaned"),
            ephemeral: false,
        }]
    );
}

#[test]
fn plans_http_request_and_enforces_https_and_limit() {
    let compiled = program(
        r#"{
            "handlers": [
                {
                    "trigger": {
                        "type": "slash_command",
                        "name": "fetch",
                        "description": "Fetch API",
                        "options": [{"name": "endpoint", "description": "URL", "kind": "string", "required": true}]
                    },
                    "actions": [
                        {
                            "type": "http_request",
                            "method": "post",
                            "url": "{option.endpoint}",
                            "query": "name={user.name}\nempty=",
                            "headers": "X-User: {user.name}",
                            "auth": {"type": "bearer", "token": "secret-token"},
                            "body": "{\"who\":\"{user.name}\"}"
                        },
                        {"type": "reply", "content": "Temp: {http.json.temp}"}
                    ]
                },
                {
                    "trigger": {"type": "slash_command", "name": "burst", "description": "Burst", "options": []},
                    "actions": [
                        {"type": "http_request", "method": "get", "url": "https://api.example.com/1"},
                        {"type": "http_request", "method": "get", "url": "https://api.example.com/2"},
                        {"type": "http_request", "method": "get", "url": "https://api.example.com/3"},
                        {"type": "http_request", "method": "get", "url": "https://api.example.com/4"}
                    ]
                }
            ]
        }"#,
    );

    let ok = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "fetch" },
                context: Context {
                    user_name: Some("Alice"),
                    options: &[(
                        "endpoint".to_owned(),
                        "https://api.example.com/v1/user".to_owned(),
                    )],
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("matched");
    assert_eq!(ok.error, None);
    assert_eq!(
        ok.effects,
        vec![
            Effect::HttpRequest {
                method: crate::HttpMethod::Post,
                url: "https://api.example.com/v1/user".to_owned(),
                query: vec![
                    ("name".to_owned(), "Alice".to_owned()),
                    ("empty".to_owned(), String::new()),
                ],
                headers: vec![
                    ("X-User".to_owned(), "Alice".to_owned()),
                    ("Authorization".to_owned(), "Bearer secret-token".to_owned()),
                ],
                retry: None,
                timeout_seconds: None,
                pagination: None,
                body: Some("{\"who\":\"Alice\"}".to_owned()),
            },
            Effect::Reply {
                message: MessagePayload::text("Temp: {http.json.temp}"),
                ephemeral: false,
            },
        ]
    );

    let insecure = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "fetch" },
                context: Context {
                    user_name: Some("Alice"),
                    options: &[(
                        "endpoint".to_owned(),
                        "http://api.example.com/insecure".to_owned(),
                    )],
                    ..Context::default()
                },
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("matched");
    assert_eq!(insecure.error, Some(RunError::InvalidHttpUrl));
    assert!(insecure.effects.is_empty());

    let burst = compiled
        .handle(
            &Event {
                kind: EventKind::SlashCommand { name: "burst" },
                context: Context::default(),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
        .pop()
        .expect("matched");
    assert_eq!(burst.error, Some(RunError::TooManyHttpRequests));
    assert_eq!(burst.effects.len(), 3);
}

#[test]
fn serializes_native_http_json_bodies_and_sets_content_type() {
    let compiled = program(
        r#"{
            "handlers":[{
              "trigger":{"type":"slash_command","name":"json","description":"JSON","options":[]},
              "actions":[{
                "type":"http_request",
                "method":"post",
                "url":"https://api.example.com/events",
                "headers":"X-Trace: {user.name}",
                "json_body":{"type":"object_create","key":{"type":"text","value":"event"},"value":{"type":"text","value":"member_join"}}
              }]
            }]
        }"#,
    );
    let execution = run_slash(
        &compiled,
        "json",
        Context {
            user_name: Some("Ada"),
            ..Context::default()
        },
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::HttpRequest {
            method: crate::HttpMethod::Post,
            url: "https://api.example.com/events".to_owned(),
            query: Vec::new(),
            headers: vec![
                ("X-Trace".to_owned(), "Ada".to_owned()),
                ("Content-Type".to_owned(), "application/json".to_owned()),
            ],
            retry: None,
            timeout_seconds: None,
            pagination: None,
            body: Some(r#"{"event":"member_join"}"#.to_owned()),
        }]
    );
}

#[test]
fn plans_bounded_http_retry_timeout_and_pagination() {
    let compiled = program(
        r#"{
            "handlers":[{
                "trigger":{"type":"slash_command","name":"pages","description":"Pages","options":[]},
                "actions":[{
                    "type":"http_request",
                    "method":"get",
                    "url":"https://api.example.com/items",
                    "timeout_seconds":12,
                    "retry":{"attempts":3,"backoff_seconds":2},
                    "pagination":{"page_parameter":"page","start_page":0,"max_pages":4,"stop_on_empty":true}
                }]
            }]
        }"#,
    );
    let execution = run_slash(
        &compiled,
        "pages",
        Context::default(),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::HttpRequest {
            method: crate::HttpMethod::Get,
            url: "https://api.example.com/items".to_owned(),
            query: Vec::new(),
            headers: Vec::new(),
            retry: Some(crate::HttpRetryPolicy {
                attempts: 3,
                backoff_seconds: 2,
            }),
            timeout_seconds: Some(12),
            pagination: Some(crate::HttpPagination {
                page_parameter: "page".to_owned(),
                start_page: 0,
                max_pages: 4,
                stop_on_empty: true,
            }),
            body: None,
        }]
    );
}

#[test]
fn plans_discord_reads_with_rendered_ids() {
    let compiled = program(
        r#"{
            "handlers":[{
              "trigger":{"type":"slash_command","name":"lookup","description":"Lookup","options":[{"name":"member","description":"Member","kind":"user","required":true}]},
              "actions":[
                {"type":"discord_read","kind":"channel_permissions","identifier":"{option.member}","auxiliary_id":"123456789012345678","limit":25},
                {"type":"discord_read","kind":"find_role","identifier":"Moderator","limit":5}
              ]
            }]
        }"#,
    );
    let execution = run_slash(
        &compiled,
        "lookup",
        Context {
            options: &[("member".to_owned(), "987654321098765432".to_owned())],
            ..Context::default()
        },
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![
            Effect::DiscordRead {
                kind: DiscordReadKind::ChannelPermissions,
                identifier: "987654321098765432".to_owned(),
                auxiliary_id: "123456789012345678".to_owned(),
                attachment_index: 0,
                limit: 25,
            },
            Effect::DiscordRead {
                kind: DiscordReadKind::FindRole,
                identifier: "Moderator".to_owned(),
                auxiliary_id: String::new(),
                attachment_index: 0,
                limit: 5,
            },
        ]
    );
}

#[test]
fn plans_interaction_followups_message_transfers_and_attachment_reads() {
    let compiled = program(
        r#"{
            "handlers":[{
              "trigger":{"type":"slash_command","name":"share","description":"Share","options":[]},
              "actions":[
                {"type":"followup_interaction","content":"Copied.","ephemeral":true},
                {"type":"transfer_message","kind":"forward","source_channel_id":"123456789012345678","message_id":"234567890123456789","destination_channel_id":"345678901234567890"},
                {"type":"discord_read","kind":"attachment","identifier":"234567890123456789","auxiliary_id":"123456789012345678","attachment_index":2,"limit":25}
              ]
            }]
        }"#,
    );
    let execution = run_slash(
        &compiled,
        "share",
        Context::default(),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![
            Effect::FollowupInteraction {
                message: MessagePayload::text("Copied."),
                ephemeral: true,
            },
            Effect::TransferMessage {
                kind: crate::MessageTransferKind::Forward,
                source_channel_id: ChannelTarget::Id(123456789012345678),
                message_id: 234567890123456789,
                destination_channel_id: ChannelTarget::Id(345678901234567890),
            },
            Effect::DiscordRead {
                kind: DiscordReadKind::Attachment,
                identifier: "234567890123456789".to_owned(),
                auxiliary_id: "123456789012345678".to_owned(),
                attachment_index: 2,
                limit: 25,
            },
        ]
    );
}

#[test]
fn evaluates_exact_numeric_and_text_utility_expressions() {
    let compiled = program(
        r#"{
            "handlers":[{
              "trigger":{"type":"slash_command","name":"utility","description":"Utility","options":[]},
              "actions":[
                {"type":"set_variable","scope":"member","name":"clamped","value":{"type":"clamp","value":{"type":"decimal","value":"12.50"},"min":{"type":"number","value":0},"max":{"type":"number","value":10}}},
                {"type":"set_variable","scope":"member","name":"percent","value":{"type":"number_binary","op":"percentage","left":{"type":"number","value":1},"right":{"type":"number","value":4}}},
                {"type":"set_variable","scope":"member","name":"title","value":{"type":"text_op","op":"title_case","value":{"type":"text","value":"hello DISBLOCK"}}},
                {"type":"set_variable","scope":"member","name":"piece","value":{"type":"text_substring","text":{"type":"text","value":"abcdef"},"start":{"type":"number","value":2},"length":{"type":"number","value":3}}},
                {"type":"set_variable","scope":"member","name":"clean","value":{"type":"text_op","op":"escape_markdown","value":{"type":"text","value":"*safe*"}}}
              ]
            }]
        }"#,
    );
    let execution = run_slash(
        &compiled,
        "utility",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert!(execution.writes.iter().any(|write| {
        write.name == "clamped"
            && write
                .value
                .as_ref()
                .is_some_and(|value| value.to_string() == "10")
    }));
    assert!(execution.writes.iter().any(|write| {
        write.name == "percent"
            && write
                .value
                .as_ref()
                .is_some_and(|value| value.to_string() == "25")
    }));
    assert!(execution.writes.iter().any(|write| write.name == "title"
        && write.value == Some(Value::Text("Hello Disblock".to_owned()))));
    assert!(
        execution.writes.iter().any(
            |write| write.name == "piece" && write.value == Some(Value::Text("cde".to_owned()))
        )
    );
    assert!(
        execution.writes.iter().any(|write| write.name == "clean"
            && write.value == Some(Value::Text("\\*safe\\*".to_owned())))
    );
}

#[test]
fn checks_whether_the_current_member_timeout_is_active() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"timeout","description":"Timeout","options":[]},"actions":[{"type":"set_variable","scope":"local","name":"active","value":{"type":"member_is_timed_out"}},{"type":"reply","content":"{var:active}"}]}]}"#,
    );
    let active = run_slash(
        &compiled,
        "timeout",
        Context {
            member_timeout_until: Some(101),
            now_unix: Some(100),
            ..Context::default()
        },
        &SavedVariables::default(),
    );
    let expired = run_slash(
        &compiled,
        "timeout",
        Context {
            member_timeout_until: Some(100),
            now_unix: Some(100),
            ..Context::default()
        },
        &SavedVariables::default(),
    );
    assert_eq!(
        active.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("yes"),
            ephemeral: false,
        }]
    );
    assert_eq!(
        expired.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("no"),
            ephemeral: false,
        }]
    );
}

#[test]
fn calculates_the_current_user_account_age_from_its_snowflake() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"age","description":"Age","options":[]},"actions":[{"type":"set_variable","scope":"local","name":"age","value":{"type":"user_account_age"}},{"type":"reply","content":"{var:age}"}]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "age",
        Context {
            user_id: Some(4_194_304_000),
            now_unix: Some(1_420_070_501),
            ..Context::default()
        },
        &SavedVariables::default(),
    );
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("100"),
            ephemeral: false,
        }]
    );
}

#[test]
fn calculates_the_current_member_join_age() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"joined","description":"Joined","options":[]},"actions":[{"type":"set_variable","scope":"local","name":"age","value":{"type":"member_join_age"}},{"type":"reply","content":"{var:age}"}]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "joined",
        Context {
            member_joined_at: Some(100),
            now_unix: Some(150),
            ..Context::default()
        },
        &SavedVariables::default(),
    );
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("50"),
            ephemeral: false,
        }]
    );
}

#[test]
fn reads_urls_from_triggering_message_attachments() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"attachment","description":"Attachment","options":[]},"actions":[{"type":"set_variable","scope":"local","name":"url","value":{"type":"list_first","list":{"type":"message_attachment_urls"}}},{"type":"reply","content":"{var:url}"}]}]}"#,
    );
    let urls = vec!["https://cdn.discordapp.com/attachments/example.png".to_owned()];
    let execution = run_slash(
        &compiled,
        "attachment",
        Context {
            message_attachment_urls: &urls,
            ..Context::default()
        },
        &SavedVariables::default(),
    );
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("https://cdn.discordapp.com/attachments/example.png"),
            ephemeral: false,
        }]
    );
}

#[test]
fn evaluates_exclusive_or() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"xor","description":"Exclusive or"},"actions":[
            {"type":"if","condition":{"type":"xor","left":{"type":"boolean","value":true},"right":{"type":"boolean","value":false}},"then":[{"type":"reply","content":"exactly one"}],"else":[{"type":"reply","content":"other"}]}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "xor",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("exactly one"),
            ephemeral: false,
        }]
    );
}

#[test]
fn emits_custom_events_synchronously_with_native_payloads() {
    let compiled = program(
        r#"{"handlers":[
            {"trigger":{"type":"custom_event","name":"member_verified"},"actions":[
                {"type":"set_variable","scope":"local","name":"rank","value":{"type":"custom_event_payload","path":{"type":"text","value":"profile.rank"}}}
            ]},
            {"trigger":{"type":"slash_command","name":"verify","description":"Verify","options":[]},"actions":[
                {"type":"emit_custom_event","name":"member_verified","payload":{"type":"json_parse","value":{"type":"text","value":"{\"profile\":{\"rank\":7}}"}}},
                {"type":"reply","content":"rank={var:rank}"}
            ]}
        ]}"#,
    );
    let execution = run_slash(
        &compiled,
        "verify",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("rank=7"),
            ephemeral: false,
        }]
    );
}

#[test]
fn reads_structured_embeds_from_the_triggering_message() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"embed","description":"Embed","options":[]},"actions":[{"type":"set_variable","scope":"local","name":"title","value":{"type":"object_get","object":{"type":"list_first","list":{"type":"message_embeds"}},"key":{"type":"text","value":"title"}}},{"type":"reply","content":"{var:title}"}]}]}"#,
    );
    let embeds = vec![BTreeMap::from([(
        "title".to_owned(),
        Value::Text("Welcome".to_owned()),
    )])];
    let execution = run_slash(
        &compiled,
        "embed",
        Context {
            message_embeds: &embeds,
            ..Context::default()
        },
        &SavedVariables::default(),
    );
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("Welcome"),
            ephemeral: false,
        }]
    );
}

#[test]
fn evaluates_native_list_object_and_json_expressions() {
    let compiled = program(
        r#"{
            "handlers":[{
              "trigger":{"type":"slash_command","name":"collections","description":"Collections","options":[]},
              "actions":[
                {"type":"set_variable","scope":"member","name":"items","value":{"type":"list_unique","list":{"type":"json_parse","value":{"type":"text","value":"[1,2,2,null]"}}}},
                {"type":"set_variable","scope":"member","name":"slice","value":{"type":"list_slice","list":{"type":"split_text","text":{"type":"text","value":"alpha,beta,gamma"},"separator":","},"start":{"type":"number","value":1},"length":{"type":"number","value":2}}},
                {"type":"set_variable","scope":"member","name":"mode","value":{"type":"object_get","object":{"type":"object_set","object":{"type":"object_create","key":{"type":"text","value":"mode"},"value":{"type":"text","value":"draft"}},"key":{"type":"text","value":"mode"},"value":{"type":"text","value":"strict"}},"key":{"type":"text","value":"mode"}}},
                {"type":"set_variable","scope":"member","name":"json","value":{"type":"json_stringify","value":{"type":"object_create","key":{"type":"text","value":"ok"},"value":{"type":"boolean","value":true}}}}
              ]
            }]
        }"#,
    );
    let execution = run_slash(
        &compiled,
        "collections",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert!(execution.writes.iter().any(|write| {
        write.name == "items"
            && write.value
                == Some(Value::List(vec![
                    Value::Number(1),
                    Value::Number(2),
                    Value::Null(()),
                ]))
    }));
    assert!(execution.writes.iter().any(|write| {
        write.name == "slice"
            && write.value
                == Some(Value::List(vec![
                    Value::Text("beta".to_owned()),
                    Value::Text("gamma".to_owned()),
                ]))
    }));
    assert!(execution.writes.iter().any(|write| {
        write.name == "mode" && write.value == Some(Value::Text("strict".to_owned()))
    }));
    assert!(execution.writes.iter().any(|write| {
        write.name == "json" && write.value == Some(Value::Text(r#"{"ok":true}"#.to_owned()))
    }));
}

#[test]
fn parses_and_serializes_csv_values() {
    let compiled = program(
        r#"{
            "handlers":[{
              "trigger":{"type":"slash_command","name":"csv","description":"CSV","options":[]},
              "actions":[
                {"type":"set_variable","scope":"member","name":"parsed","value":{"type":"csv_parse","value":{"type":"text","value":"alpha,\"bravo,charlie\",\"delta\"\"echo\"\nfoxtrot"}}},
                {"type":"set_variable","scope":"member","name":"serialized","value":{"type":"csv_stringify","list":{"type":"json_parse","value":{"type":"text","value":"[\"alpha\",\"bravo,charlie\",\"delta\\\"echo\",\"line\\nbreak\"]"}}}}
              ]
            }]
        }"#,
    );
    let execution = run_slash(
        &compiled,
        "csv",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert!(execution.writes.iter().any(|write| {
        write.name == "parsed"
            && write.value
                == Some(Value::List(vec![
                    Value::Text("alpha".to_owned()),
                    Value::Text("bravo,charlie".to_owned()),
                    Value::Text("delta\"echo".to_owned()),
                    Value::Text("foxtrot".to_owned()),
                ]))
    }));
    assert!(execution.writes.iter().any(|write| {
        write.name == "serialized"
            && write.value
                == Some(Value::Text(
                    "alpha,\"bravo,charlie\",\"delta\"\"echo\",\"line\nbreak\"".to_owned(),
                ))
    }));
}

#[test]
fn mutates_and_deletes_stored_collections_atomically_in_one_plan() {
    let compiled = program(
        r#"{
            "handlers":[{
              "trigger":{"type":"slash_command","name":"storage","description":"Storage","options":[]},
              "actions":[
                {"type":"set_variable","scope":"member","name":"defaulted","value":{"type":"variable_default","scope":"member","name":"missing","fallback":{"type":"text","value":"fresh"}}},
                {"type":"append_variable_list","scope":"member","name":"bag","item":{"type":"text","value":"ruby"},"unique":true},
                {"type":"append_variable_list","scope":"member","name":"bag","item":{"type":"text","value":"ruby"},"unique":true},
                {"type":"remove_variable_list","scope":"member","name":"bag","item":{"type":"text","value":"old"}},
                {"type":"set_variable_object_field","scope":"member","name":"profile","key":{"type":"text","value":"rank"},"value":{"type":"number","value":3}},
                {"type":"delete_variable","scope":"member","name":"obsolete"}
              ]
            }]
        }"#,
    );
    let mut saved = SavedVariables::default();
    saved.member.insert(
        "bag".to_owned(),
        Value::List(vec![Value::Text("old".to_owned())]),
    );
    saved.member.insert("obsolete".to_owned(), Value::Null(()));

    let execution = run_slash(&compiled, "storage", context(&[], &[]), &saved);
    assert_eq!(execution.error, None);
    assert!(execution.writes.iter().any(|write| {
        write.name == "defaulted" && write.value == Some(Value::Text("fresh".to_owned()))
    }));
    assert!(execution.writes.iter().any(|write| {
        write.name == "bag"
            && write.value == Some(Value::List(vec![Value::Text("ruby".to_owned())]))
    }));
    assert!(execution.writes.iter().any(|write| {
        write.name == "profile"
            && write.value
                == Some(Value::Object(BTreeMap::from([(
                    "rank".to_owned(),
                    Value::Number(3),
                )])))
    }));
    assert!(
        execution
            .writes
            .iter()
            .any(|write| write.name == "obsolete" && write.value.is_none())
    );
}

#[test]
fn executes_incoming_webhook_with_payload_headers_bot_vars_and_response() {
    let compiled = program(
        r#"{
            "handlers":[{
              "trigger":{"type":"webhook_received","name":"orders","signature_algorithm":"none"},
              "actions":[
                {"type":"set_variable","scope":"bot","name":"last_order","value":{"type":"webhook_payload","path":{"type":"text","value":"order.id"}}},
                {"type":"set_variable","scope":"local","name":"sig_type","value":{"type":"webhook_header","name":{"type":"text","value":"X-Custom-Event"}}},
                {"type":"send_message","channel_id":"123456789012345678","content":"[{webhook.method}] {webhook.name}: {webhook.json.order.items.0.sku} ({var:sig_type}) ?src={webhook.query.source}"},
                {"type":"webhook_response","status":201,"headers":"X-Processed: true","json_body":{"type":"object_create","key":{"type":"text","value":"order"},"value":{"type":"webhook_payload","path":{"type":"text","value":"order.id"}}}}
              ]
            }]
        }"#,
    );
    let payload = Value::Object(BTreeMap::from([(
        "order".to_owned(),
        Value::Object(BTreeMap::from([
            ("id".to_owned(), Value::Text("ord_42".to_owned())),
            (
                "items".to_owned(),
                Value::List(vec![Value::Object(BTreeMap::from([(
                    "sku".to_owned(),
                    Value::Text("PRO-1M".to_owned()),
                )]))]),
            ),
        ])),
    )]));
    let headers = vec![("x-custom-event".to_owned(), "order.created".to_owned())];
    let query = vec![("source".to_owned(), "checkout".to_owned())];
    let mut rng = Highest;
    let executions = compiled.handle(
        &Event {
            kind: EventKind::Webhook { name: "orders" },
            context: Context {
                webhook_name: Some("orders"),
                webhook_method: Some("POST"),
                webhook_body: Some(r#"{"order":{"id":"ord_42"}}"#),
                webhook_json: Some(&payload),
                webhook_headers: &headers,
                webhook_query: &query,
                ..Context::default()
            },
        },
        &SavedVariables::default(),
        &mut rng,
    );
    assert_eq!(executions.len(), 1);
    let execution = &executions[0];
    assert_eq!(execution.error, None);
    assert!(execution.writes.iter().any(|write| {
        write.scope == Scope::Bot
            && write.name == "last_order"
            && write.value == Some(Value::Text("ord_42".to_owned()))
    }));
    assert_eq!(
        execution.effects,
        vec![
            Effect::SendMessage {
                channel_id: ChannelTarget::Id(123456789012345678),
                message: MessagePayload::text(
                    "[POST] orders: PRO-1M (order.created) ?src=checkout"
                ),
                reply_to_message_id: None,
            },
            Effect::WebhookResponse {
                status: 201,
                headers: vec![
                    ("X-Processed".to_owned(), "true".to_owned()),
                    ("Content-Type".to_owned(), "application/json".to_owned()),
                ],
                body: Some(r#"{"order":"ord_42"}"#.to_owned()),
            },
        ]
    );
}

#[test]
fn scores_are_updated_and_ranked_deterministically() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"rank","description":"Rank"},"actions":[
            {"type":"set_score","scope":"guild","name":"xp","participant":{"type":"text","value":"bob"},"score":{"type":"number","value":10}},
            {"type":"change_score","scope":"guild","name":"xp","participant":{"type":"text","value":"alice"},"by":{"type":"number","value":12}},
            {"type":"set_variable","scope":"local","name":"board","value":{"type":"scoreboard","scope":"guild","name":"xp","limit":10}},
            {"type":"reply","content":"{var:board}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "rank",
        context(&[], &[]),
        &SavedVariables::default(),
    );

    assert_eq!(execution.error, None);
    assert!(execution.writes.iter().any(|write| {
        write.scope == Scope::Guild
            && write.name == "xp"
            && write.value
                == Some(Value::Object(BTreeMap::from([
                    ("alice".to_owned(), Value::Number(12)),
                    ("bob".to_owned(), Value::Number(10)),
                ])))
    }));
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text(
                r#"[{"id":"alice","rank":1,"score":12},{"id":"bob","rank":2,"score":10}]"#,
            ),
            ephemeral: false,
        }]
    );
}

#[test]
fn mutex_release_requires_its_acquisition_token() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"lock","description":"Lock"},"actions":[
            {"type":"acquire_mutex","scope":"guild","name":"counting","ttl_seconds":{"type":"number","value":30},"result_var":"token"},
            {"type":"release_mutex","scope":"guild","name":"counting","token":{"type":"variable","scope":"local","name":"token"}}
        ]}]}"#,
    );

    let released = run_slash(
        &compiled,
        "lock",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(released.error, None);
    assert_eq!(
        released.writes,
        vec![VariableWrite {
            scope: Scope::Guild,
            name: "__mutex_counting".to_owned(),
            value: None,
            expires_at: None,
        }]
    );

    let mut saved = SavedVariables::default();
    saved.guild.insert(
        "__mutex_counting".to_owned(),
        Value::Text("other-token".to_owned()),
    );
    let busy = run_slash(&compiled, "lock", context(&[], &[]), &saved);
    assert_eq!(busy.error, None);
    assert!(busy.writes.is_empty());
}

#[test]
fn storage_transaction_rolls_back_its_own_writes_on_failure() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"atomic","description":"Atomic"},"actions":[
            {"type":"set_variable","scope":"guild","name":"before","value":{"type":"number","value":1}},
            {"type":"transaction","actions":[
                {"type":"set_variable","scope":"guild","name":"inside","value":{"type":"number","value":2}},
                {"type":"change_score","scope":"guild","name":"xp","participant":{"type":"text","value":"alice"},"by":{"type":"text","value":"not-a-number"}}
            ]}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "atomic",
        context(&[], &[]),
        &SavedVariables::default(),
    );

    assert!(matches!(execution.error, Some(RunError::NotANumber(_))));
    assert_eq!(
        execution.writes,
        vec![VariableWrite {
            scope: Scope::Guild,
            name: "before".to_owned(),
            value: Some(Value::Number(1)),
            expires_at: None,
        }]
    );
}

#[test]
fn reads_button_and_reaction_emojis_from_variables() {
    let compiled = program(
        r#"{"handlers":[
            {"trigger":{"type":"slash_command","name":"poll","description":"Poll",
              "options":[{"name":"emoji","description":"Emoji","kind":"string"}]},
             "actions":[
               {"type":"reply","content":"Vote","components":[{"type":"buttons","buttons":[
                 {"type":"action","id":"vote","label":"Vote","emoji":"{option.emoji}","style":"primary"}
               ]}]},
               {"type":"clear_reactions","channel_id":"123456789012345678",
                "message_id":"222222222222222222","emoji":"{option.emoji}"}
             ]}
        ]}"#,
    );
    let run = |emoji: &str| {
        let options = [("emoji".to_owned(), emoji.to_owned())];
        run_slash(
            &compiled,
            "poll",
            context(&options, &[]),
            &SavedVariables::default(),
        )
    };
    let button_emoji = |execution: &Execution| match &execution.effects[0] {
        Effect::Reply { message, .. } => match &message.components[0] {
            RenderedComponentRow::Buttons(buttons) => match &buttons[0] {
                RenderedButton::Action { emoji, .. } => emoji.clone(),
                other => panic!("unexpected button: {other:?}"),
            },
            other => panic!("unexpected row: {other:?}"),
        },
        other => panic!("unexpected effect: {other:?}"),
    };

    let custom = run("<:party:123456789012345678>");
    let expected = EmojiRef::Custom {
        name: "party".to_owned(),
        id: 123_456_789_012_345_678,
        animated: false,
    };
    assert_eq!(custom.error, None);
    assert_eq!(button_emoji(&custom), Some(expected.clone()));
    assert!(matches!(
        &custom.effects[1],
        Effect::ClearReactions { emoji: Some(emoji), .. } if *emoji == expected
    ));

    // A button goes without its emoji; clearing reactions must not clear them all.
    let empty = run("");
    assert_eq!(button_emoji(&empty), None);
    assert_eq!(empty.effects.len(), 1);
    assert_eq!(empty.error, Some(RunError::EmptyField("emoji")));

    let text = run("party");
    assert!(text.effects.is_empty());
    assert_eq!(text.error, Some(RunError::InvalidEmoji("party".to_owned())));
}

#[test]
fn gives_a_canvas_its_arguments() {
    let compiled = program(
        r##"{"canvases":[{"id":"rank","name":"Rank","width":600,"height":200,
            "args":[
                {"name":"xp","kind":"number"},
                {"name":"name","kind":"text","default":"{user.name}"}
            ],
            "elements":[
                {"x":0,"y":0,"width":"6 * xp","height":20,"shape":{"type":"rectangle"}},
                {"x":0,"y":40,"width":400,"height":50,"shape":{"type":"text","text":"Well done {name}","size":30}}
            ]}],
        "handlers":[{"trigger":{"type":"slash_command","name":"rank","description":"Rank"},"actions":[{"type":"reply",
            "embeds":[{"title":"Rank"}],
            "attachments":[{"filename":"rank.webp","canvas":{"id":"rank","in_embed":true,"args":{
                "xp":{"type":"variable","scope":"member","name":"xp"}
            }}}]}]}]}"##,
    );
    let execution = run_slash(
        &compiled,
        "rank",
        Context {
            user_name: Some("Ada"),
            ..Context::default()
        },
        &SavedVariables {
            member: HashMap::from([("xp".to_owned(), Value::Number(40))]),
            ..SavedVariables::default()
        },
    );
    assert_eq!(execution.error, None);
    let [Effect::Reply { message, .. }] = execution.effects.as_slice() else {
        panic!("one reply: {:?}", execution.effects);
    };
    assert_eq!(
        message.embeds[0].image_url.as_deref(),
        Some("attachment://rank.webp")
    );
    let AttachmentContent::Canvas(call) = &message.attachments[0].content else {
        panic!("a canvas: {:?}", message.attachments);
    };
    let drawn = call.resolve();
    assert_eq!(drawn.elements[0].width, Measure::Fixed(240));
    let Shape::Text { text, .. } = &drawn.elements[1].shape else {
        panic!("a text: {drawn:?}");
    };
    assert_eq!(text, "Well done Ada");
}

#[test]
fn counts_the_units_of_large_canvases_wherever_they_are_sent() {
    let units = |actions: serde_json::Value| {
        let canvas = |id: &str, width: u32, height: u32| serde_json::json!({"id": id, "name": id, "width": width, "height": height});
        let compiled = program(
            &serde_json::json!({
                "canvases": [canvas("card", 1024, 400), canvas("photo", 1280, 720), canvas("poster", 2048, 2048)],
                "handlers": [{
                    "trigger": {"type": "slash_command", "name": "draw", "description": "Draw"},
                    "actions": actions,
                }],
            })
            .to_string(),
        );
        let execution = run_slash(
            &compiled,
            "draw",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(execution.error, None);
        execution.units()
    };
    let send = |kind: &str, canvases: &[&str]| {
        let attachments: Vec<_> = canvases
            .iter()
            .enumerate()
            .map(|(index, id)| serde_json::json!({"filename": format!("{index}.webp"), "canvas": {"id": id}}))
            .collect();
        serde_json::json!({"type": kind, "content": "Here", "attachments": attachments})
    };
    assert_eq!(
        units(serde_json::json!([{"type": "reply", "content": "Hi"}])),
        1
    );
    assert_eq!(
        units(serde_json::json!([send("reply", &["card", "card"])])),
        1
    );
    assert_eq!(units(serde_json::json!([send("reply", &["photo"])])), 2);
    assert_eq!(
        units(serde_json::json!([send(
            "reply",
            &["card", "photo", "poster"]
        )])),
        4
    );
    assert_eq!(
        units(serde_json::json!([
            {"type": "reply", "content": "Hi"},
            {"type": "measure_duration", "label": "draw", "actions": [send("followup_interaction", &["poster"])]},
        ])),
        3
    );
}

/// A program whose `/loop` runs `body` inside `depth` loops of 25 turns.
fn nested_loops(depth: usize, body: &str) -> CompiledProgram {
    let mut actions = body.to_owned();
    for _ in 0..depth {
        actions = format!(
            r#"{{"type":"repeat","count":{{"type":"number","value":25}},"do":[{actions}]}}"#
        );
    }
    program(&format!(
        r#"{{"handlers":[{{"trigger":{{"type":"slash_command","name":"loop","description":"Loop"}},
            "actions":[{actions}]}}]}}"#
    ))
}

fn run_loop(compiled: &CompiledProgram) -> Execution {
    run_slash(
        compiled,
        "loop",
        context(&[], &[]),
        &SavedVariables::default(),
    )
}

const ADD_ONE: &str =
    r#"{"type":"change_variable","scope":"local","name":"n","by":{"type":"number","value":1}}"#;

#[test]
fn ends_nested_loops_that_run_too_many_steps() {
    assert_eq!(run_loop(&nested_loops(2, ADD_ONE)).error, None);
    assert_eq!(
        run_loop(&nested_loops(7, ADD_ONE)).error,
        Some(RunError::TooMuchWork)
    );
}

#[test]
fn a_try_block_cannot_catch_the_end_of_a_run_that_does_too_much() {
    let inner = format!(
        r#"{{"type":"repeat","count":{{"type":"number","value":25}},"do":[{{"type":"repeat","count":{{"type":"number","value":25}},"do":[{ADD_ONE}]}}]}}"#
    );
    let guarded =
        format!(r#"{{"type":"try_catch","try":[{inner}],"catch":[],"error_var":"error"}}"#);
    assert_eq!(
        run_loop(&nested_loops(1, &guarded)).error,
        Some(RunError::TooMuchWork)
    );
}

#[test]
fn ends_a_run_whose_list_doubles_on_each_turn() {
    let list = r#"{"type":"variable","scope":"local","name":"l"}"#;
    let double = format!(
        r#"{{"type":"set_variable","scope":"local","name":"l","value":{{"type":"list_concat","left":{list},"right":{list}}}}}"#
    );
    let compiled = program(&format!(
        r#"{{"handlers":[{{"trigger":{{"type":"slash_command","name":"loop","description":"Loop"}},"actions":[
            {{"type":"set_variable","scope":"local","name":"l","value":{{"type":"json_parse","value":{{"type":"text","value":"[1]"}}}}}},
            {{"type":"repeat","count":{{"type":"number","value":25}},"do":[{double}]}}
        ]}}]}}"#
    ));
    assert_eq!(run_loop(&compiled).error, Some(RunError::TooMuchWork));
}

#[test]
fn scores_of_a_large_server_fit_in_a_full_loop() {
    let scores = (0..5_000_u64)
        .map(|member| {
            (
                format!("{}", 100_000_000_000_000_000 + member),
                Value::Number(5),
            )
        })
        .collect();
    let compiled = nested_loops(
        1,
        r#"{"type":"change_score","scope":"guild","name":"xp","participant":{"type":"text","value":"42"},"by":{"type":"number","value":1}}"#,
    );
    let saved = SavedVariables {
        guild: HashMap::from([("xp".to_owned(), Value::Object(scores))]),
        ..SavedVariables::default()
    };
    let execution = run_slash(&compiled, "loop", context(&[], &[]), &saved);
    assert_eq!(execution.error, None);
}

/// `/loop` counts in `n` while it is below `goal`, for `max_turns` at most.
fn count_while(goal: u32, max_turns: u32, before: &str) -> CompiledProgram {
    program(&format!(
        r#"{{"handlers":[{{"trigger":{{"type":"slash_command","name":"loop","description":"Loop"}},"actions":[
            {{"type":"set_variable","scope":"local","name":"n","value":{{"type":"number","value":0}}}},
            {{"type":"while","max_turns":{max_turns},"condition":{{"type":"compare","op":"less","left":{{"type":"variable","scope":"local","name":"n"}},"right":{{"type":"number","value":{goal}}}}},"do":[{before}{ADD_ONE}]}},
            {{"type":"reply","content":"{{var:n}}"}}
        ]}}]}}"#
    ))
}

#[test]
fn a_while_loop_runs_until_its_condition_is_false() {
    let reply = |text: &str| {
        vec![Effect::Reply {
            message: MessagePayload::text(text),
            ephemeral: false,
        }]
    };
    for (goal, max_turns) in [(0, 5), (3, 5), (5, 5)] {
        let execution = run_loop(&count_while(goal, max_turns, ""));
        assert_eq!(execution.error, None);
        assert_eq!(execution.effects, reply(&goal.to_string()));
    }
    let left = run_loop(&count_while(5, 5, r#"{"type":"break"},"#));
    assert_eq!((left.error, left.effects), (None, reply("0")));
}

#[test]
fn a_while_loop_still_true_after_its_last_turn_fails() {
    let execution = run_loop(&count_while(6, 5, ""));
    assert_eq!(execution.error, Some(RunError::WhileNotOver(5)));
    assert_eq!(execution.effects, vec![]);
}

/// What `/pick` suggests for its option `item`, of this kind, with these actions.
fn suggest(kind: &str, typed: &str, actions: &str, saved: &SavedVariables) -> Suggestions {
    let program = program(&format!(
        r#"{{"handlers":[
            {{"trigger":{{"type":"slash_command","name":"pick","description":"Pick","options":[{{"name":"item","description":"Item","kind":"{kind}"}}]}},"actions":[{{"type":"reply","content":"Done"}}]}},
            {{"trigger":{{"type":"autocomplete","command":"pick","option":"item"}},"actions":[{actions}]}}]}}"#
    ));
    let path = OptionPath {
        command: "pick",
        group: None,
        subcommand: None,
        option: "item",
    };
    assert!(program.suggests(&path));
    let options = [("item".to_owned(), typed.to_owned())];
    program
        .suggest(&path, &context(&options, &[]), saved, &mut Highest)
        .expect("a handler suggests")
}

fn suggested(suggestions: &Suggestions) -> Vec<(&str, &str)> {
    suggestions
        .choices
        .iter()
        .map(|choice| (choice.name.as_str(), choice.value.as_str()))
        .collect()
}

/// The next `count` runs of a calendar trigger, as UTC dates.
fn calendar_runs(trigger: &str, after: &str, count: usize) -> Vec<String> {
    let compiled = program(&format!(
        r#"{{"handlers":[{{"trigger":{{"type":"calendar",{trigger}}},"actions":[{{"type":"debug_log","message":"run"}}]}}]}}"#
    ));
    let spec = compiled.calendars()[0].clone();
    let mut at = OffsetDateTime::parse(after, &Rfc3339)
        .expect("a date")
        .unix_timestamp();
    (0..count)
        .map(|_| {
            at = spec.next_after(at).expect("a next run");
            OffsetDateTime::from_unix_timestamp(at)
                .expect("a date")
                .format(&Rfc3339)
                .expect("formats")
        })
        .collect()
}

#[test]
fn suggests_the_matching_items_of_a_saved_list() {
    let item = |name: &str, value: &str| {
        Value::Object(BTreeMap::from([
            ("name".to_owned(), Value::Text(name.to_owned())),
            ("value".to_owned(), Value::Text(value.to_owned())),
        ]))
    };
    let saved = SavedVariables {
        guild: HashMap::from([(
            "shop".to_owned(),
            Value::List(vec![
                item("Iron sword", "sword_1"),
                Value::Text("Shield".to_owned()),
                Value::Text("Wooden Sword".to_owned()),
                item("Iron sword", "sword_2"),
            ]),
        )]),
        ..SavedVariables::default()
    };
    let shop = r#""list":{"type":"variable","scope":"guild","name":"shop"}"#;
    let matching = suggest(
        "string",
        "SWORD",
        &format!(r#"{{"type":"suggest",{shop}}}"#),
        &saved,
    );
    assert_eq!(matching.error, None);
    assert_eq!(
        suggested(&matching),
        [("Iron sword", "sword_1"), ("Wooden Sword", "Wooden Sword")]
    );
    let all = suggest(
        "string",
        "SWORD",
        &format!(r#"{{"type":"suggest",{shop},"only_matching":false}}"#),
        &saved,
    );
    assert_eq!(all.choices.len(), 3, "a name is offered once");

    let unset = suggest(
        "string",
        "",
        &format!(r#"{{"type":"suggest",{shop}}}"#),
        &SavedVariables::default(),
    );
    assert_eq!((unset.choices.len(), unset.error), (0, None));
}

#[test]
fn suggests_only_what_discord_accepts() {
    let saved = SavedVariables::default();
    let list =
        |text: &str| format!(r#"{{"type":"suggest","list":{{"type":"text","value":"{text}"}}}}"#);
    let numbers = suggest("integer", "", &list("5, five, 1.5, , 50"), &saved);
    assert_eq!(suggested(&numbers), [("5", "5"), ("50", "50")]);

    let long = "a".repeat(101);
    assert_eq!(
        suggest("string", "", &list(&long), &saved).choices.len(),
        0,
        "a cut value would be another one"
    );

    let items: Vec<String> = (0..20).map(|index| format!("a{index}")).collect();
    let others: Vec<String> = (0..20).map(|index| format!("b{index}")).collect();
    let both = format!("{},{}", list(&items.join(",")), list(&others.join(",")));
    let full = suggest("string", "", &both, &saved);
    assert_eq!(full.choices.len(), 25);
    assert_eq!(full.choices[24].name, "b4");

    let wrong = suggest(
        "string",
        "",
        &format!(
            r#"{},{{"type":"suggest","list":{{"type":"boolean","value":true}}}}"#,
            list("kept")
        ),
        &saved,
    );
    assert_eq!(suggested(&wrong), [("kept", "kept")]);
    assert_eq!(wrong.error, Some(RunError::InvalidSuggestions));
}

#[test]
fn a_calendar_keeps_its_local_time_when_the_clocks_change() {
    let daily = r#""hour":9,"minute":0,"timezone":"Europe/Paris","repeat":{"type":"daily"}"#;
    assert_eq!(
        calendar_runs(daily, "2027-03-27T00:00:00Z", 2),
        ["2027-03-27T08:00:00Z", "2027-03-28T07:00:00Z"]
    );
    assert_eq!(
        calendar_runs(daily, "2027-10-30T00:00:00Z", 2),
        ["2027-10-30T07:00:00Z", "2027-10-31T08:00:00Z"]
    );

    // 02:30 does not exist in Paris on March 28: it runs at 03:00, and once.
    let half_past_two =
        r#""hour":2,"minute":30,"timezone":"Europe/Paris","repeat":{"type":"daily"}"#;
    assert_eq!(
        calendar_runs(half_past_two, "2027-03-27T12:00:00Z", 2),
        ["2027-03-28T01:00:00Z", "2027-03-29T00:30:00Z"]
    );
    // It happens twice on October 31: only the first one runs.
    assert_eq!(
        calendar_runs(half_past_two, "2027-10-30T12:00:00Z", 2),
        ["2027-10-31T00:30:00Z", "2027-11-01T01:30:00Z"]
    );
}

#[test]
fn a_calendar_runs_on_the_chosen_days() {
    // December 27, 2026 is a Sunday.
    assert_eq!(
        calendar_runs(
            r#""hour":8,"minute":0,"timezone":"UTC","repeat":{"type":"weekly","days":["monday","thursday"]}"#,
            "2026-12-27T10:00:00Z",
            3,
        ),
        [
            "2026-12-28T08:00:00Z",
            "2026-12-31T08:00:00Z",
            "2027-01-04T08:00:00Z"
        ]
    );
    assert_eq!(
        calendar_runs(
            r#""hour":8,"minute":0,"timezone":"UTC","repeat":{"type":"monthly","day":31}"#,
            "2028-01-31T08:00:00Z",
            3,
        ),
        [
            "2028-02-29T08:00:00Z",
            "2028-03-31T08:00:00Z",
            "2028-04-30T08:00:00Z"
        ]
    );
    // The day is the one of the time zone: this Monday starts on Sunday in UTC.
    assert_eq!(
        calendar_runs(
            r#""hour":1,"minute":0,"timezone":"Asia/Tokyo","repeat":{"type":"weekly","days":["monday"]}"#,
            "2026-12-27T00:00:00Z",
            1,
        ),
        ["2026-12-27T16:00:00Z"]
    );
}

/// `/ban who` keeps a few values, then asks before `yes` or `no` runs.
fn asking(yes: &str, no: &str) -> CompiledProgram {
    program(&format!(
        r#"{{"handlers":[{{"trigger":{{"type":"slash_command","name":"ban","description":"Ban","options":[{{"name":"who","description":"Who","kind":"user"}}]}},"actions":[
            {{"type":"set_variable","scope":"local","name":"code","value":{{"type":"text","value":"007"}}}},
            {{"type":"set_variable","scope":"local","name":"price","value":{{"type":"decimal","value":"1.50"}}}},
            {{"type":"if","condition":{{"type":"boolean","value":true}},"then":[
                {{"type":"confirm","content":"Ban {{option.who}}?","ephemeral":true,"yes_label":"Ban {{option.who}}","no_label":"Keep","style":"danger","then":[{yes}],"else":[{no}]}}]}},
            {{"type":"reply","content":"after"}}]}}]}}"#
    ))
}

fn question(execution: &Execution) -> PausedRun {
    assert_eq!(execution.error, None);
    match execution.effects.as_slice() {
        [Effect::Confirm { run, .. }] => {
            // As the runtime does between the question and the click.
            let kept = serde_json::to_string(run).expect("json");
            serde_json::from_str(&kept).expect("run")
        }
        effects => panic!("{effects:?}"),
    }
}

fn replies(execution: &Execution) -> Vec<&str> {
    execution
        .effects
        .iter()
        .filter_map(|effect| match effect {
            Effect::Reply { message, .. } => message.content.as_deref(),
            _ => None,
        })
        .collect()
}

#[test]
fn a_confirmation_goes_on_with_what_the_run_knew() {
    let compiled = asking(
        r#"{"type":"if","condition":{"type":"has_role","role_id":"222222222222222222"},"then":[{"type":"reply","content":"{option.who} {var:code} {var:price} {user.name}"}]}"#,
        r#"{"type":"reply","content":"kept"}"#,
    );
    let saved = SavedVariables::default();
    let options = [("who".to_owned(), "<@1>".to_owned())];
    let asked = run_slash(&compiled, "ban", context(&options, &[]), &saved);
    let [
        Effect::Confirm {
            message,
            ephemeral,
            yes_label,
            no_label,
            style,
            ..
        },
    ] = asked.effects.as_slice()
    else {
        panic!("the run ends with the question: {:?}", asked.effects);
    };
    assert_eq!(message.content.as_deref(), Some("Ban <@1>?"));
    assert_eq!(
        (ephemeral, yes_label.as_str(), no_label.as_str(), style),
        (&true, "Ban <@1>", "Keep", &ButtonStyle::Danger)
    );

    let paused = question(&asked);
    let answer = |confirmed, roles: &[u64]| {
        let context = Context {
            roles,
            ..paused.context()
        };
        compiled
            .resume(&paused, confirmed, &context, &saved, &mut Highest)
            .expect("same program")
    };
    // The roles are the ones of the click.
    assert!(replies(&answer(true, &[])).is_empty());
    let yes = answer(true, &[222_222_222_222_222_222]);
    assert_eq!(yes.trigger, "/ban");
    assert_eq!(replies(&yes), ["<@1> 007 1.5 ada"]);
    assert_eq!(replies(&answer(false, &[])), ["kept"]);
}

#[test]
fn a_changed_command_does_not_go_on() {
    let paused = question(&run_slash(
        &asking(r#"{"type":"reply","content":"a"}"#, ""),
        "ban",
        context(&[], &[]),
        &SavedVariables::default(),
    ));
    assert!(asking(r#"{"type":"reply","content":"a"}"#, "").can_resume(&paused));
    for changed in [
        asking(r#"{"type":"reply","content":"b"}"#, ""),
        asking(
            r#"{"type":"reply","content":"a"}"#,
            r#"{"type":"reply","content":"a"}"#,
        ),
    ] {
        assert!(!changed.can_resume(&paused));
        assert_eq!(
            changed.resume(
                &paused,
                true,
                &paused.context(),
                &SavedVariables::default(),
                &mut Highest
            ),
            None
        );
    }
}

#[test]
fn a_confirmation_can_follow_another_one() {
    let compiled = asking(
        r#"{"type":"set_variable","scope":"local","name":"code","value":{"type":"text","value":"8"}},{"type":"confirm","content":"Sure?","yes_label":"Yes","no_label":"No","style":"primary","then":[{"type":"reply","content":"{option.who} {var:code}"}]}"#,
        "",
    );
    let saved = SavedVariables::default();
    let options = [("who".to_owned(), "<@1>".to_owned())];
    let first = question(&run_slash(&compiled, "ban", context(&options, &[]), &saved));
    let again = compiled
        .resume(&first, true, &first.context(), &saved, &mut Highest)
        .expect("same program");
    let second = question(&again);
    let done = compiled
        .resume(&second, true, &second.context(), &saved, &mut Highest)
        .expect("same program");
    assert_eq!(replies(&done), ["<@1> 8"]);
}

fn paginate(list: &str, per_page: u8) -> Execution {
    let compiled = program(&format!(
        r#"{{"handlers":[{{"trigger":{{"type":"slash_command","name":"top","description":"Top"}},"actions":[
            {{"type":"paginate","title":"Top of {{user.name}}","list":{list},"per_page":{per_page}}},
            {{"type":"reply","content":"after"}}]}}]}}"#
    ));
    run_slash(
        &compiled,
        "top",
        context(&[], &[]),
        &SavedVariables::default(),
    )
}

#[test]
fn pages_show_the_items_of_a_list() {
    let execution = paginate(r#"{"type":"text","value":"Ada, Grace,,  Linus "}"#, 2);
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects[0],
        Effect::Paginate {
            title: "Top of ada".to_owned(),
            items: ["Ada", "Grace", "Linus"].map(str::to_owned).to_vec(),
            per_page: 2,
            ephemeral: false,
        }
    );
    assert_eq!(replies(&execution), ["after"]);

    // A full page fits in one embed.
    let long = "a".repeat(900);
    let execution = paginate(&format!(r#"{{"type":"text","value":"{long},{long}"}}"#), 25);
    let Effect::Paginate { items, .. } = &execution.effects[0] else {
        panic!("{:?}", execution.effects);
    };
    assert!((items[0].len() + 1) * 25 <= 4096);
    assert_eq!(
        paginate(r#"{"type":"number","value":3}"#, 2).error,
        Some(RunError::InvalidPages)
    );
}

#[test]
fn rss_events_have_native_fields_and_http_actions() {
    let url = "https://disblock.org/blog/changelog/rss.xml";
    let compiled = program(
        r#"{"handlers":[
      {"trigger":{"type":"rss_item","url":"https://disblock.org/blog/changelog/rss.xml","websub":true},
       "actions":[{"type":"set_variable","scope":"local","name":"article","value":{"type":"rss_field","path":"link"}},
                  {"type":"websub_publish","hub":"https://hub.example.org/","url":"{var:article}"},
                  {"type":"rss_read","url":"https://example.org/rss.xml","event_name":"loaded"}]},
      {"trigger":{"type":"custom_event","name":"loaded"},"actions":[{"type":"debug_log","message":"done"}]}
    ]}"#,
    );
    assert_eq!(compiled.feeds().collect::<Vec<_>>(), vec![(url, true)]);
    assert!(compiled.uses_dynamic_tasks());
    let payload = crate::feeds::parse_feed(
        "<rss><channel><item><link>https://example.org/new</link></item></channel></rss>",
    )
    .unwrap()
    .items
    .remove(0);
    let run = |url| {
        compiled.handle(
            &Event {
                kind: EventKind::RssItem {
                    url,
                    payload: &payload,
                },
                context: Context::default(),
            },
            &SavedVariables::default(),
            &mut Highest,
        )
    };
    assert!(run("https://elsewhere.org/").is_empty());
    assert_eq!(
        run(url)[0].effects,
        vec![
            Effect::WebsubPublish {
                hub: "https://hub.example.org/".into(),
                url: "https://example.org/new".into()
            },
            Effect::RssRead {
                url: "https://example.org/rss.xml".into(),
                event_name: "loaded".into()
            }
        ]
    );
}

#[test]
fn converts_text_with_one_block_each() {
    let compiled = program(
        r#"{"handlers":[{"trigger":{"type":"slash_command","name":"convert","description":"Convert"},"actions":[
            {"type":"set_variable","scope":"local","name":"page","value":{"type":"text","value":"<p>{user.name} &amp; co</p><ul><li>a</li></ul>"}},
            {"type":"set_variable","scope":"local","name":"message","value":{"type":"text_op","op":"html_to_markdown","value":{"type":"variable","scope":"local","name":"page"}}},
            {"type":"set_variable","scope":"local","name":"replaced","value":{"type":"text_replace_many","text":{"type":"text","value":"<p>a</p>"},"replacements":[
                {"from":{"type":"text","value":"<p>"},"to":{"type":"text","value":""}},
                {"from":{"type":"text","value":"</p>"},"to":{"type":"number","value":1}}
            ]}},
            {"type":"set_variable","scope":"local","name":"encoded","value":{"type":"text_encode","base":"base64_url","value":{"type":"text","value":"Hi"}}},
            {"type":"set_variable","scope":"local","name":"decoded","value":{"type":"text_decode","base":"base16","value":{"type":"text","value":"4869"}}},
            {"type":"set_variable","scope":"local","name":"number","value":{"type":"number_base","value":{"type":"number","value":255},"from":{"type":"number","value":10},"to":{"type":"number","value":16}}},
            {"type":"reply","content":"{var:message}/{var:replaced}/{var:encoded}/{var:decoded}/{var:number}"}
        ]}]}"#,
    );
    let execution = run_slash(
        &compiled,
        "convert",
        context(&[], &[]),
        &SavedVariables::default(),
    );
    assert_eq!(execution.error, None);
    assert_eq!(
        execution.effects,
        vec![Effect::Reply {
            message: MessagePayload::text("ada & co\n- a/a1/SGk/Hi/FF"),
            ephemeral: false,
        }]
    );
}

#[test]
fn replaces_in_texts_as_long_as_an_embed_shows() {
    for expr in [
        r#""type":"text_replace","from":{"type":"text","value":"a"},"to":{"type":"text","value":"b"}"#,
        r#""type":"text_replace_first","from":{"type":"text","value":"z"},"to":{"type":"text","value":"b"}"#,
        r#""type":"regex_replace","pattern":{"type":"text","value":"a"},"replacement":{"type":"text","value":"b"}"#,
        r#""type":"text_replace_many","replacements":[{"from":{"type":"text","value":"a"},"to":{"type":"text","value":"b"}}]"#,
    ] {
        let compiled = program(&format!(
            r#"{{"handlers":[{{"trigger":{{"type":"slash_command","name":"long","description":"Long","options":[{{"name":"text","description":"Text","kind":"string"}}]}},"actions":[
                {{"type":"set_variable","scope":"local","name":"out","value":{{"type":"text_op","op":"length","value":{{{expr},"text":{{"type":"option","name":"text"}}}}}}}},
                {{"type":"reply","content":"{{var:out}}"}}
            ]}}]}}"#
        ));
        let execution = run_slash(
            &compiled,
            "long",
            context(&[("text".to_owned(), "a".repeat(5_000))], &[]),
            &SavedVariables::default(),
        );
        assert_eq!(
            execution.effects,
            vec![Effect::Reply {
                message: MessagePayload::text("4096"),
                ephemeral: false,
            }],
            "{expr}"
        );
    }
}

#[test]
fn hashes_and_reads_text_with_one_block_each() {
    let run = |expr: &str| {
        let compiled = program(&format!(
            r#"{{"handlers":[{{"trigger":{{"type":"slash_command","name":"read","description":"Read"}},"actions":[
                {{"type":"set_variable","scope":"local","name":"out","value":{expr}}},
                {{"type":"reply","content":"{{var:out}}"}}
            ]}}]}}"#
        ));
        let execution = run_slash(
            &compiled,
            "read",
            context(&[], &[]),
            &SavedVariables::default(),
        );
        (execution.effects, execution.error)
    };
    for (expr, expected) in [
        (
            r#"{"type":"text_hash","algorithm":"crc32","value":{"type":"text","value":"Hi"}}"#,
            "4d170e0e",
        ),
        (
            r#"{"type":"text_op","op":"slug","value":{"type":"text","value":"Été 2027 !"}}"#,
            "ete-2027",
        ),
        (
            r#"{"type":"text_between","text":{"type":"text","value":"<b>{user.name}</b>"},"start":{"type":"text","value":"<b>"},"end":{"type":"text","value":"</b>"}}"#,
            "ada",
        ),
        (
            r#"{"type":"url_part","part":"last_segment","value":{"type":"text","value":"https://example.org/blog/v0-4-0"}}"#,
            "v0-4-0",
        ),
        (
            r#"{"type":"url_parameter","value":{"type":"text","value":"https://example.org/?page=2"},"name":{"type":"text","value":"page"}}"#,
            "2",
        ),
    ] {
        let (effects, error) = run(expr);
        assert_eq!(error, None, "{expr}");
        assert_eq!(
            effects,
            vec![Effect::Reply {
                message: MessagePayload::text(expected),
                ephemeral: false,
            }],
            "{expr}"
        );
    }
    let (effects, error) = run(
        r#"{"type":"text_hmac","algorithm":"sha256","encoding":"hex","value":{"type":"text","value":"a"},"key":{"type":"text","value":"{secret:api_key}"}}"#,
    );
    assert!(effects.is_empty());
    assert!(error.is_some());
}
