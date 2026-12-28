//! Suggestions a handler computes, from Discord's interaction to the answer.

use disblock_core::guards::Settings;
use disblock_program::{Program, Scope};
use serde_json::json;
use sqlx::PgPool;
use twilight_model::http::interaction::InteractionResponse;

use super::on_error_tests::{Harness, sent};
use super::*;

const SHOP: &str = r#"{"handlers":[
    {"trigger":{"type":"slash_command","name":"buy","description":"Buy","options":[
        {"name":"item","description":"Item","kind":"string","required":true},
        {"name":"color","description":"Color","kind":"string","autocomplete":["Red","Blue"]}]},
     "actions":[{"type":"reply","content":"{option.item}"}]},
    {"trigger":{"type":"autocomplete","command":"buy","option":"item"},
     "actions":[
        {"type":"suggest","list":{"type":"variable","scope":"guild","name":"shop"}},
        {"type":"if","condition":{"type":"compare","op":"equal",
            "left":{"type":"option","name":"item"},"right":{"type":"text","value":"boom"}},
         "then":[{"type":"throw","message":{"type":"text","value":"no luck"}}]}]}
]}"#;

fn shop() -> CompiledProgram {
    serde_json::from_str::<Program>(SHOP)
        .expect("program")
        .compile()
        .expect("compiles")
}

fn typing(option: &str, typed: &str) -> Interaction {
    serde_json::from_value(json!({
        "id": "5", "application_id": "1", "type": 4, "token": "interaction", "version": 1,
        "guild_id": "10", "authorizing_integration_owners": {"0": "10"}, "context": 0,
        "entitlements": [], "locale": "fr", "attachment_size_limit": 10485760,
        "member": {
            "user": {"id": "42", "username": "ada", "discriminator": "0", "avatar": null},
            "roles": [], "permissions": "0", "joined_at": "2024-01-01T00:00:00+00:00",
            "deaf": false, "mute": false, "flags": 0
        },
        "data": {"id": "7", "name": "buy", "type": 1,
                 "options": [{"name": option, "type": 3, "value": typed, "focused": true}]}
    }))
    .expect("interaction")
}

async fn stock(harness: &Harness, items: &[&str]) {
    let items = items
        .iter()
        .map(|item| Value::Text((*item).to_owned()))
        .collect();
    variables::save(
        &harness.db,
        harness.bot.environment_id,
        Some(10),
        Some(42),
        &[VariableWrite {
            scope: Scope::Guild,
            name: "shop".to_owned(),
            value: Some(Value::List(items)),
            expires_at: None,
        }],
    )
    .await
    .expect("saved");
}

fn names(response: Option<InteractionResponse>) -> Vec<String> {
    response
        .expect("a response")
        .data
        .expect("data")
        .choices
        .expect("choices")
        .into_iter()
        .map(|choice| choice.name)
        .collect()
}

#[sqlx::test(migrations = "../../migrations")]
async fn suggests_the_shop_of_the_server_by_http_and_by_the_gateway(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = shop();
    stock(&harness, &["Sword", "Shield", "Potion"]).await;

    let response = autocomplete_response(&harness.bot, &program, &typing("item", "S")).await;
    assert_eq!(names(response), ["Sword", "Shield"]);

    on_interaction(&harness.bot, &program, typing("item", "po"), None).await;
    {
        let requests = sent(&harness.requests);
        assert_eq!(requests.len(), 1, "{requests:?}");
        assert_eq!(requests[0].0, "POST /interactions/5/interaction/callback");
        assert_eq!(
            requests[0].1,
            json!({"type": 8, "data": {"choices": [{"name": "Potion", "value": "Potion"}]}})
        );
    }

    let used: Option<i32> =
        sqlx::query_scalar("SELECT executions FROM bot_execution_usage WHERE bot_id = $1")
            .bind(harness.bot.id)
            .fetch_optional(&harness.db)
            .await
            .expect("usage");
    assert_eq!(used, None, "suggestions are not executions");
    assert!(harness.recorded().await.is_empty());
}

#[sqlx::test(migrations = "../../migrations")]
async fn reads_variables_while_a_run_holds_their_lock(db: PgPool) {
    let harness = Harness::new(db).await;
    stock(&harness, &["Sword"]).await;
    let mut run = harness.db.begin().await.expect("transaction");
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(format!("variables:{}", harness.bot.environment_id))
        .execute(&mut *run)
        .await
        .expect("lock");

    let program = shop();
    let interaction = typing("item", "");
    let response = tokio::time::timeout(
        Duration::from_secs(5),
        autocomplete_response(&harness.bot, &program, &interaction),
    )
    .await
    .expect("does not wait for the run");
    assert_eq!(names(response), ["Sword"]);
}

#[sqlx::test(migrations = "../../migrations")]
async fn has_its_own_limit_and_logs_one_failure_a_minute(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = shop();
    stock(&harness, &["Boomerang"]).await;
    let minute = || OffsetDateTime::now_utc().unix_timestamp().div_euclid(60);
    let started = minute();
    for _ in 0..3 {
        let response = autocomplete_response(&harness.bot, &program, &typing("item", "boom")).await;
        assert_eq!(
            names(response),
            ["Boomerang"],
            "what came before the failure"
        );
    }

    let limit = Settings::DEFAULT.executions_per_minute(false);
    for later in [minute(), minute() + 1] {
        for _ in 0..limit {
            harness.bot.admit_suggestions(later);
        }
    }
    assert!(!harness.bot.admit_suggestions(minute() + 1));
    assert_eq!(harness.bot.admit_run(minute()), RateDecision::Allowed);
    assert!(!harness.bot.held.load(Ordering::Relaxed));

    // A fixed list costs nothing: it stays available.
    let fixed = autocomplete_response(&harness.bot, &program, &typing("color", "r")).await;
    assert_eq!(names(fixed), ["Red"]);

    let ended = minute();
    let recorded = harness.recorded().await;
    assert!((1..=1 + ended - started).contains(&i64::try_from(recorded.len()).expect("count")));
    assert_eq!(recorded[0].0, "suggestions for \"item\" of /buy");
    assert!(
        recorded[0]
            .1
            .as_deref()
            .is_some_and(|error| error.contains("no luck"))
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_held_bot_suggests_nothing(db: PgPool) {
    let harness = Harness::new(db).await;
    stock(&harness, &["Sword"]).await;
    harness.bot.held.store(true, Ordering::Relaxed);
    let response = autocomplete_response(&harness.bot, &shop(), &typing("item", "")).await;
    assert!(names(response).is_empty());
}
