//! Confirmations and pages, from the command to the clicks, against a local stand-in
//! for Discord.

use disblock_program::Program;
use serde_json::{Value as Json, json};
use sqlx::PgPool;

use super::notices::Notice;
use super::*;
use crate::test_support::{Harness, sent};

/// `/ban` asks before `yes` or `no`.
fn asking(yes: &Json, no: &Json) -> CompiledProgram {
    compile(&json!([
        {"type": "set_variable", "scope": "local", "name": "why", "value": {"type": "text", "value": "007"}},
        {"type": "confirm", "content": "Ban them?", "yes_label": "Ban", "no_label": "Keep",
         "style": "danger", "then": yes, "else": no},
    ]))
}

fn banning() -> CompiledProgram {
    asking(
        &json!([
            {"type": "reply", "content": "{option.who} is out: {var:why}", "ephemeral": true},
            {"type": "ban", "member_id": "222222222222222222"},
        ]),
        &json!([]),
    )
}

fn compile(actions: &Json) -> CompiledProgram {
    serde_json::from_value::<Program>(json!({"handlers": [
        {"trigger": {"type": "slash_command", "name": "ban", "description": "Ban", "options": [
            {"name": "who", "description": "Who", "kind": "string"}]},
         "actions": actions},
    ]}))
    .expect("program")
    .compile()
    .expect("compiles")
}

fn interaction(kind: u8, user: &str, data: &Json) -> Interaction {
    serde_json::from_value(json!({
        "id": "5", "application_id": "1", "type": kind, "token": "interaction", "version": 1,
        "guild_id": "10", "authorizing_integration_owners": {"0": "10"}, "context": 0,
        "entitlements": [], "locale": "fr", "attachment_size_limit": 10_485_760,
        "member": {
            "user": {"id": user, "username": "ada", "discriminator": "0", "avatar": null},
            "roles": [], "permissions": "0", "joined_at": "2024-01-01T00:00:00+00:00",
            "deaf": false, "mute": false, "flags": 0
        },
        "data": data
    }))
    .expect("interaction")
}

async fn command(harness: &Harness, program: &CompiledProgram) -> Json {
    let data = json!({"id": "7", "name": "ban", "type": 1,
        "options": [{"name": "who", "type": 3, "value": "Bob"}]});
    on_interaction(&harness.bot, program, interaction(2, "42", &data), None).await;
    let mut requests = take(harness);
    assert_eq!(requests.len(), 1, "{requests:?}");
    requests.remove(0).1["data"].take()
}

async fn click(harness: &Harness, program: &CompiledProgram, user: &str, button: &Json) {
    let data = json!({"component_type": 2, "custom_id": button["custom_id"], "values": []});
    on_interaction(&harness.bot, program, interaction(3, user, &data), None).await;
}

fn take(harness: &Harness) -> Vec<(String, Json)> {
    std::mem::take(&mut *sent(&harness.requests))
}

fn buttons(message: &Json) -> &Vec<Json> {
    message["components"][0]["components"]
        .as_array()
        .expect("buttons")
}

async fn executions_used(harness: &Harness) -> i32 {
    sqlx::query_scalar("SELECT executions FROM bot_execution_usage WHERE bot_id = $1")
        .bind(harness.bot.id)
        .fetch_one(&harness.db)
        .await
        .expect("usage")
}

/// The units are reserved in two places: with the variables a program saves, and alone.
#[sqlx::test(migrations = "../../migrations")]
async fn a_large_canvas_takes_more_of_the_quota(db: PgPool) {
    let harness = Harness::new(db).await;
    let draw = json!({"type": "reply", "content": "Here", "attachments": [
        {"filename": "photo.webp", "canvas": {"id": "photo"}}]});
    let count = json!({"type": "set_variable", "scope": "guild", "name": "drawn",
        "value": {"type": "number", "value": 1}});
    let data = json!({"id": "7", "name": "draw", "type": 1, "options": []});
    for (actions, used) in [(json!([draw]), 2), (json!([count, draw]), 4)] {
        let program = serde_json::from_value::<Program>(json!({
            "canvases": [{"id": "photo", "name": "Photo", "width": 1000, "height": 600}],
            "handlers": [{
                "trigger": {"type": "slash_command", "name": "draw", "description": "Draw"},
                "actions": actions,
            }],
        }))
        .expect("program")
        .compile()
        .expect("compiles");
        on_interaction(&harness.bot, &program, interaction(2, "42", &data), None).await;
        assert_eq!(executions_used(&harness).await, used);
    }
}

async fn waiting(harness: &Harness) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM pending_interactions")
        .fetch_one(&harness.db)
        .await
        .expect("count")
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_ban_confirmed_twice_after_a_restart_applies_once(db: PgPool) {
    let harness = Harness::new(db).await;
    let question = command(&harness, &banning()).await;
    assert_eq!(question["content"], "Ban them?");
    let [yes, no] = buttons(&question).as_slice() else {
        panic!("{question}");
    };
    assert_eq!((&yes["label"], &yes["style"]), (&json!("Ban"), &json!(4)));
    assert_eq!((&no["label"], &no["style"]), (&json!("Keep"), &json!(2)));
    assert_eq!(executions_used(&harness).await, 1);

    let harness = harness.restarted().await;
    let program = banning();
    tokio::join!(
        click(&harness, &program, "42", yes),
        click(&harness, &program, "42", yes),
        click(&harness, &program, "42", no),
    );
    let requests = take(&harness);
    let bans = requests
        .iter()
        .filter(|(request, _)| request.contains("/bans/"))
        .count();
    let closed: Vec<_> = requests
        .iter()
        .filter(|(_, body)| body["type"] == 7)
        .collect();
    assert_eq!(closed.len(), 1, "one click got the question: {requests:?}");
    let chosen_yes = buttons(&closed[0].1["data"])[0]["style"] == 4;
    assert_eq!(bans, usize::from(chosen_yes), "{requests:?}");
    let refused = requests
        .iter()
        .filter(|(_, body)| body["data"]["content"] == Notice::Expired.text(Some("fr")))
        .count();
    assert_eq!(refused, 2);
    assert_eq!(executions_used(&harness).await, 2);
    assert_eq!(waiting(&harness).await, 0);
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_answer_closes_the_question_then_runs_its_branch(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = banning();
    let question = command(&harness, &program).await;
    click(&harness, &program, "42", &buttons(&question)[0]).await;
    let requests = take(&harness);

    assert_eq!(requests[0].0, "POST /interactions/5/interaction/callback");
    assert_eq!(requests[0].1["type"], 7);
    assert_eq!(requests[0].1["data"].get("content"), None, "the text stays");
    for button in buttons(&requests[0].1["data"]) {
        assert_eq!(button["disabled"], true);
    }
    assert!(requests[1].0.starts_with("POST /webhooks/1/interaction?"));
    assert_eq!(requests[1].1["content"], "Bob is out: 007");
    assert_eq!(requests[1].1["flags"], 64);
    assert!(requests[2].0.contains("/bans/222222222222222222"));

    // The stand-in refuses bans: the failure is recorded under the command.
    let recorded = harness.recorded().await;
    assert_eq!(recorded.len(), 2);
    assert_eq!(recorded[1].0, "/ban");
    assert!(recorded[1].1.is_some());
}

#[sqlx::test(migrations = "../../migrations")]
async fn only_the_person_asked_can_answer(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = banning();
    let question = command(&harness, &program).await;
    let buttons = buttons(&question);
    click(&harness, &program, "43", &buttons[0]).await;
    let requests = take(&harness);
    assert_eq!(requests.len(), 1, "{requests:?}");
    assert_eq!(
        requests[0].1["data"]["content"],
        Notice::NotYours.text(Some("fr"))
    );
    assert_eq!(requests[0].1["data"]["flags"], 64);
    assert_eq!(executions_used(&harness).await, 1);

    click(&harness, &program, "42", &buttons[1]).await;
    let requests = take(&harness);
    assert_eq!(requests.len(), 1, "nothing to do for a no: {requests:?}");
    assert_eq!(requests[0].1["type"], 7);
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_old_question_or_a_changed_command_does_nothing(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = banning();
    let question = command(&harness, &program).await;
    let changed = asking(&json!([{"type": "reply", "content": "Hi"}]), &json!([]));
    click(&harness, &changed, "42", &buttons(&question)[0]).await;
    let requests = take(&harness);
    assert_eq!(requests.len(), 2, "{requests:?}");
    assert_eq!(requests[0].1["type"], 7);
    assert_eq!(requests[1].1["content"], Notice::Changed.text(Some("fr")));

    let question = command(&harness, &program).await;
    sqlx::query("UPDATE pending_interactions SET expires_at = now()")
        .execute(&harness.db)
        .await
        .expect("expire");
    click(&harness, &program, "42", &buttons(&question)[0]).await;
    let requests = take(&harness);
    assert_eq!(requests.len(), 1, "{requests:?}");
    assert_eq!(
        requests[0].1["data"]["content"],
        Notice::Expired.text(Some("fr"))
    );
    assert_eq!(executions_used(&harness).await, 2);

    assert_eq!(waiting(&harness).await, 1);
    crate::pending::delete_expired(&harness.db)
        .await
        .expect("purge");
    assert_eq!(waiting(&harness).await, 0);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_held_bot_keeps_the_question(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = banning();
    let question = command(&harness, &program).await;
    harness.bot.held.store(true, Ordering::Relaxed);
    click(&harness, &program, "42", &buttons(&question)[0]).await;
    assert_eq!(
        take(&harness)[0].1["data"]["content"],
        Notice::Held.text(Some("fr"))
    );
    assert_eq!(waiting(&harness).await, 1);
}

#[sqlx::test(migrations = "../../migrations")]
async fn pages_turn_without_an_execution(db: PgPool) {
    let harness = Harness::new(db).await;
    harness.bot.watermark.store(true, Ordering::Relaxed);
    let program = compile(&json!([
        {"type": "paginate", "title": "Top", "per_page": 2,
         "list": {"type": "text", "value": "Ada, Grace, Linus, Ken, Edsger"}},
    ]));
    let embed = |message: &Json| message["embeds"][0].clone();
    let first = command(&harness, &program).await;
    assert_eq!(embed(&first)["title"], "Top");
    assert_eq!(embed(&first)["description"], "Ada\nGrace");
    let labels: Vec<_> = buttons(&first)
        .iter()
        .map(|button| (button["label"].clone(), button["disabled"] == true))
        .collect();
    assert_eq!(
        labels,
        [
            (json!("◀"), true),
            (json!("1 / 3"), true),
            (json!("▶"), false)
        ]
    );

    // The program is gone, the pages are not.
    let harness = harness.restarted().await;
    harness.bot.watermark.store(true, Ordering::Relaxed);
    let empty = CompiledProgram::default();
    click(&harness, &empty, "42", &buttons(&first)[2]).await;
    let second = take(&harness).remove(0).1;
    assert_eq!(second["type"], 7);
    assert_eq!(embed(&second["data"])["description"], "Linus\nKen");
    assert_eq!(
        embed(&second["data"])["footer"]["text"],
        "Made with Disblock"
    );
    click(&harness, &empty, "42", &buttons(&second["data"])[2]).await;
    let last = take(&harness).remove(0).1;
    assert_eq!(embed(&last["data"])["description"], "Edsger");
    assert_eq!(buttons(&last["data"])[2]["disabled"], true);

    click(&harness, &empty, "43", &buttons(&second["data"])[0]).await;
    assert_eq!(
        take(&harness)[0].1["data"]["content"],
        Notice::NotYours.text(Some("fr"))
    );
    assert_eq!(executions_used(&harness).await, 1);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_single_page_has_no_button(db: PgPool) {
    let harness = Harness::new(db).await;
    for (list, text) in [("Ada, Grace", "Ada\nGrace"), ("", "—")] {
        let program = compile(&json!([
            {"type": "paginate", "title": "Top", "per_page": 2, "list": {"type": "text", "value": list}},
        ]));
        let message = command(&harness, &program).await;
        assert_eq!(message["embeds"][0]["description"], text);
        assert!(message["components"].as_array().is_none_or(Vec::is_empty));
    }
    assert_eq!(waiting(&harness).await, 0);
}

#[test]
fn a_waiting_run_keeps_what_it_created_but_no_token() {
    let created = RunCreatedState {
        channel: Some(Id::new(3)),
        webhook: Some((Id::new(4), Some("secret".to_owned()))),
        http_response: Some(HttpResponseState {
            status: 200,
            ok: true,
            body: "nul \0".to_owned(),
            json: None,
            headers: Vec::new(),
        }),
        ..RunCreatedState::default()
    };
    let json = serde_json::to_string(&created).expect("json");
    assert!(!json.contains("secret"));
    let read: RunCreatedState = serde_json::from_str(&json).expect("state");
    assert_eq!(read.channel, created.channel);
    assert_eq!(read.webhook, Some((Id::new(4), None)));
    assert_eq!(
        read.http_response.map(|response| response.body).as_deref(),
        Some("nul \0")
    );
}
