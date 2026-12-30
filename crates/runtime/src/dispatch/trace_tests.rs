use disblock_program::{CompiledProgram, Program};
use serde_json::json;
use sqlx::PgPool;
use sqlx::types::Json;

use super::on_error_tests::slash_ban;
use crate::test_support::Harness;
use crate::trace::Step;

fn program(actions: &serde_json::Value) -> CompiledProgram {
    serde_json::from_value::<Program>(json!({"handlers": [
        {"trigger": {"type": "slash_command", "name": "ban", "description": "Ban"}, "actions": actions},
    ]}))
    .expect("program")
    .compile()
    .expect("compiles")
}

/// The actions the only run of `actions` was saved with, and whether it is in the log.
async fn traced(db: PgPool, actions: &serde_json::Value) -> (Vec<Step>, bool) {
    let harness = Harness::new(db.clone()).await;
    let program = program(actions);
    slash_ban(&harness.bot, &program).await;
    harness.recorded().await;
    let (Json(steps), logged) = sqlx::query_as("SELECT steps, logged FROM executions")
        .fetch_one(&db)
        .await
        .expect("run");
    (steps, logged)
}

#[sqlx::test(migrations = "../../migrations")]
async fn saves_each_action_of_a_run(db: PgPool) {
    let (steps, logged) = traced(
        db,
        &json!([
            {"type": "debug_log", "message": "Starting"},
            {"type": "measure_duration", "label": "notice", "actions": [
                {"type": "send_message", "channel_id": "333333333333333333", "content": "hello"},
            ]},
            {"type": "ban", "member_id": "222222222222222222"},
            {"type": "send_message", "channel_id": "333333333333333333", "content": "never"},
        ]),
    )
    .await;

    let shown: Vec<_> = steps
        .iter()
        .map(|step| {
            (
                step.kind.as_ref(),
                step.depth,
                step.failed,
                step.detail.as_deref(),
            )
        })
        .collect();
    assert_eq!(
        shown,
        [
            ("debug_log", 0, false, Some("Starting")),
            ("measure_duration", 0, false, Some("notice")),
            ("send_message", 1, false, None),
            ("ban", 0, true, None),
        ],
        "the run stops at the ban Discord refuses, and shows no message text"
    );
    assert!(logged);
    assert!(
        steps[1].ms >= steps[2].ms,
        "it holds the message it measures"
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_run_that_writes_no_line_stays_out_of_the_log(db: PgPool) {
    let (steps, logged) = traced(
        db,
        &json!([
            {"type": "send_message", "channel_id": "333333333333333333", "content": "hello"},
        ]),
    )
    .await;
    assert_eq!(steps.len(), 1);
    assert!(!logged);
}
