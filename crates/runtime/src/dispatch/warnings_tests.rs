//! Warnings of members, from the commands to the database.

use disblock_program::Program;
use serde_json::{Value as Json, json};
use sqlx::PgPool;

use super::*;
use crate::test_support::{Harness, sent};

const MEMBER: &str = "222222222222222222";

/// `/warn` tells the count and times the member out at the third, `/unwarn` erases one.
fn program() -> CompiledProgram {
    let count = json!({"type": "warning_count", "member_id": "{option.who}"});
    let options = |second: &str, kind: &str| {
        json!([{"name": "who", "description": "Who", "kind": "user", "required": true},
               {"name": second, "description": "Which", "kind": kind, "required": true}])
    };
    serde_json::from_value::<Program>(json!({"handlers": [
        {"trigger": {"type": "slash_command", "name": "warn", "description": "Warn",
                     "options": options("reason", "string")},
         "actions": [
            {"type": "warn_member", "member_id": "{option.who}", "reason": "{option.reason}"},
            {"type": "set_variable", "scope": "local", "name": "count", "value": count},
            {"type": "reply", "content": "warnings: {var:count}", "ephemeral": true},
            {"type": "if",
             "condition": {"type": "compare", "op": "equal", "left": count,
                           "right": {"type": "number", "value": 3}},
             "then": [{"type": "timeout", "member_id": "{option.who}", "seconds": 600}],
             "else": []}]},
        {"trigger": {"type": "slash_command", "name": "unwarn", "description": "Unwarn",
                     "options": options("number", "integer")},
         "actions": [
            {"type": "remove_warning", "member_id": "{option.who}",
             "number": {"type": "option", "name": "number"}},
            {"type": "set_variable", "scope": "local", "name": "count", "value": count},
            {"type": "reply", "content": "left: {var:count}", "ephemeral": true}]},
    ]}))
    .expect("program")
    .compile()
    .expect("compiles")
}

/// The moderator `user` runs `/name who:<member> second:value` on the server `guild`.
async fn command(harness: &Harness, guild: &str, user: &str, name: &str, second: &Json) {
    let interaction = serde_json::from_value(json!({
        "id": "5", "application_id": "1", "type": 2, "token": "interaction", "version": 1,
        "guild_id": guild, "authorizing_integration_owners": {"0": guild}, "context": 0,
        "entitlements": [], "locale": "fr", "attachment_size_limit": 10_485_760,
        "member": {
            "user": {"id": user, "username": "ada", "discriminator": "0", "avatar": null},
            "roles": [], "permissions": "0", "joined_at": "2024-01-01T00:00:00+00:00",
            "deaf": false, "mute": false, "flags": 0
        },
        "data": {"id": "7", "name": name, "type": 1, "options": [
            {"name": "who", "type": 6, "value": MEMBER}, second]}
    }))
    .expect("interaction");
    on_interaction(&harness.bot, &program(), interaction, None).await;
}

fn reason(text: &str) -> Json {
    json!({"name": "reason", "type": 3, "value": text})
}

fn number(value: u8) -> Json {
    json!({"name": "number", "type": 4, "value": value})
}

/// The replies and the timeouts since the last call.
fn outcome(harness: &Harness) -> (Vec<String>, usize) {
    let requests = std::mem::take(&mut *sent(&harness.requests));
    let mut replies: Vec<String> = requests
        .iter()
        .filter_map(|(_, body)| body["data"]["content"].as_str().map(str::to_owned))
        .collect();
    replies.sort();
    let timeouts = requests
        .iter()
        .filter(|(request, _)| request.starts_with("PATCH /guilds/"))
        .count();
    (replies, timeouts)
}

async fn stored(harness: &Harness) -> Vec<(i64, i32, i64, String)> {
    sqlx::query_as(
        "SELECT guild_id, number, moderator_id, reason FROM member_warnings
         ORDER BY guild_id, number",
    )
    .fetch_all(&harness.db)
    .await
    .expect("warnings")
}

#[sqlx::test(migrations = "../../migrations")]
async fn moderators_who_warn_a_member_at_once_are_all_counted(db: PgPool) {
    let harness = Harness::new(db).await;
    command(&harness, "10", "41", "warn", &reason("first")).await;
    assert_eq!(outcome(&harness), (vec!["warnings: 1".to_owned()], 0));

    let (left, right) = (reason("left"), reason("right"));
    tokio::join!(
        command(&harness, "10", "42", "warn", &left),
        command(&harness, "10", "43", "warn", &right),
    );
    assert_eq!(
        outcome(&harness),
        (vec!["warnings: 2".to_owned(), "warnings: 3".to_owned()], 1),
        "each counts the other, and only the third one punishes"
    );
    let mut given: Vec<_> = stored(&harness)
        .await
        .into_iter()
        .map(|(_, number, moderator, reason)| (moderator, reason, number))
        .collect();
    given.sort_unstable();
    let mut numbers: Vec<i32> = given.iter().map(|(.., number)| *number).collect();
    numbers.sort_unstable();
    assert_eq!(numbers, [1, 2, 3]);
    let given: Vec<_> = given
        .iter()
        .map(|(moderator, reason, _)| (*moderator, reason.as_str()))
        .collect();
    assert_eq!(given, [(41, "first"), (42, "left"), (43, "right")]);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_warning_is_erased_by_its_number_on_its_server_only(db: PgPool) {
    let harness = Harness::new(db).await;
    for guild in ["10", "11"] {
        for text in ["one", "two"] {
            command(&harness, guild, "41", "warn", &reason(text)).await;
        }
    }
    outcome(&harness);

    command(&harness, "10", "41", "unwarn", &number(1)).await;
    assert_eq!(outcome(&harness).0, ["left: 1"]);
    command(&harness, "10", "41", "unwarn", &number(1)).await;
    assert_ne!(outcome(&harness).0, ["left: 1"], "it is gone already");

    let left: Vec<_> = stored(&harness)
        .await
        .into_iter()
        .map(|(guild, number, _, reason)| (guild, number, reason))
        .collect();
    assert_eq!(
        left,
        [
            (10, 2, "two".to_owned()),
            (11, 1, "one".to_owned()),
            (11, 2, "two".to_owned()),
        ]
    );
}
