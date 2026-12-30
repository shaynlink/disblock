//! The handler for failed runs, against a local stand-in for Discord.

use disblock_program::Program;
use serde_json::json;
use sqlx::PgPool;

use super::reply::{InteractionReply, ReplyState};
use super::*;
use crate::test_support::{Harness, Requests, sent};

const TARGET: Target = Target {
    guild_id: Some(Id::new(10)),
    user_id: Some(Id::new(42)),
};

/// `/ban` tries to ban the member, and `on_error` runs `actions`.
fn program(actions: &serde_json::Value) -> CompiledProgram {
    serde_json::from_value::<Program>(json!({"handlers": [
        {"trigger": {"type": "slash_command", "name": "ban", "description": "Ban"},
         "actions": [{"type": "ban", "member_id": "222222222222222222"}]},
        {"trigger": {"type": "on_error"}, "actions": actions},
    ]}))
    .expect("program")
    .compile()
    .expect("compiles")
}

pub(super) async fn slash_ban(bot: &BotContext, program: &CompiledProgram) {
    let event = Event {
        kind: EventKind::SlashCommand { name: "ban" },
        context: Context {
            user_id: Some(42),
            guild_id: Some(10),
            channel_id: Some(20),
            ..Context::default()
        },
    };
    let reply = Reply::Interaction(InteractionReply {
        id: Id::new(5),
        token: "interaction",
        is_component: false,
        source_message: None,
        original_is_source: false,
        source_is_layout: false,
        reply_is_layout: false,
        state: ReplyState::Pending,
        answered: false,
        ack: None,
        locale: None,
    });
    interactions::run_interaction(
        bot,
        program,
        &event,
        TARGET,
        reply,
        "/ban",
        Notice::MissingCommand,
    )
    .await;
}

fn contents(requests: &Requests) -> Vec<(String, String)> {
    sent(requests)
        .iter()
        .filter_map(|(request, body)| {
            let content = body["content"].as_str()?;
            Some((request.clone(), content.to_owned()))
        })
        .collect()
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_ban_discord_refuses_runs_the_handler_once(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = program(&json!([
        {"type": "send_message", "channel_id": "333333333333333333",
         "content": "{error.trigger} by {user.id} in {channel.id}: {error.message}"},
        {"type": "reply", "content": "I could not ban them.", "ephemeral": true},
        {"type": "ban", "member_id": "222222222222222222"},
    ]));
    slash_ban(&harness.bot, &program).await;

    let bans = sent(&harness.requests)
        .iter()
        .filter(|(request, _)| request.contains("/bans/"))
        .count();
    assert_eq!(bans, 2, "one for the command, one for its handler");
    let messages = contents(&harness.requests);
    assert_eq!(messages.len(), 2, "{messages:?}");
    assert_eq!(messages[0].0, "POST /channels/333333333333333333/messages");
    assert!(
        messages[0]
            .1
            .starts_with("/ban by 42 in 20: could not ban the member"),
        "{}",
        messages[0].1
    );
    // The handler's reply stands in for the usual notice.
    assert_eq!(messages[1].1, "I could not ban them.");

    let recorded = harness.recorded().await;
    let triggers: Vec<_> = recorded
        .iter()
        .map(|(trigger, error)| (trigger.as_str(), error.is_some()))
        .collect();
    assert_eq!(triggers, [("/ban", true), ("failed run", true)]);
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_usual_notice_stays_when_the_handler_does_not_reply(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = program(&json!([
        {"type": "send_message", "channel_id": "333333333333333333", "content": "{error.trigger}"},
    ]));
    slash_ban(&harness.bot, &program).await;

    let contents: Vec<_> = contents(&harness.requests)
        .into_iter()
        .map(|(_, content)| content)
        .collect();
    assert_eq!(contents, ["/ban", Notice::Failure.text(None)]);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_reply_with_nobody_to_answer_is_skipped(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = serde_json::from_value::<Program>(json!({"handlers": [
        {"trigger": {"type": "schedule", "interval": 1, "unit": "hours"},
         "actions": [{"type": "throw", "message": {"type": "text", "value": "no luck"}}]},
        {"trigger": {"type": "on_error"}, "actions": [
            {"type": "reply", "content": "Sorry!"},
            {"type": "send_message", "channel_id": "333333333333333333", "content": "{error.message}"},
        ]},
    ]}))
    .expect("program")
    .compile()
    .expect("compiles");
    on_timer(&harness.bot, &program, &Timer::of(&program)[0]).await;

    let messages = contents(&harness.requests);
    assert_eq!(messages.len(), 1, "{messages:?}");
    assert!(messages[0].1.contains("no luck"), "{}", messages[0].1);
    let recorded = harness.recorded().await;
    assert_eq!(recorded.len(), 2);
    assert_eq!(recorded[1], ("failed run".to_owned(), None));
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_handler_counts_as_an_execution_and_stops_with_the_quota(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = program(&json!([
        {"type": "send_message", "channel_id": "333333333333333333", "content": "{error.trigger}"},
    ]));
    slash_ban(&harness.bot, &program).await;
    let used: i32 =
        sqlx::query_scalar("SELECT executions FROM bot_execution_usage WHERE bot_id = $1")
            .bind(harness.bot.id)
            .fetch_one(&harness.db)
            .await
            .expect("usage");
    assert_eq!(used, 2);

    // One execution left: the command takes it.
    sqlx::query("UPDATE bot_execution_usage SET executions = $2 WHERE bot_id = $1")
        .bind(harness.bot.id)
        .bind(disblock_core::plans::Plan::Free.limits().monthly_executions - 1)
        .execute(&harness.db)
        .await
        .expect("usage");
    sent(&harness.requests).clear();
    slash_ban(&harness.bot, &program).await;
    let contents = contents(&harness.requests);
    assert_eq!(contents.len(), 1, "{contents:?}");
    assert_eq!(contents[0].1, Notice::Failure.text(None));
}
