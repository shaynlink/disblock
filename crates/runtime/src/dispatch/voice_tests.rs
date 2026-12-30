//! Voice triggers, against a local stand-in for Discord.

use disblock_program::Program;
use serde_json::json;
use sqlx::PgPool;
use twilight_model::voice::VoiceState;

use super::events::on_voice_state_update;
use super::*;
use crate::test_support::{Harness, sent};

const LOBBY: u64 = 100_000_000_000_000_010;
const ROOM: u64 = 100_000_000_000_000_011;

/// A bot that says which triggers ran, about which channels.
fn program() -> CompiledProgram {
    let say = |trigger: &str, channel: Option<u64>, name: &str| {
        json!({
            "trigger": {"type": trigger, "channel_id": channel.map(|id| id.to_string())},
            "actions": [{
                "type": "send_message", "channel_id": "100000000000000099",
                "content": format!("{name} {{channel.id}}"),
            }],
        })
    };
    let program: Program = serde_json::from_value(json!({"handlers": [
        say("voice_join", None, "arrives in"),
        say("voice_join", Some(ROOM), "enters"),
        say("voice_leave", None, "disconnects from"),
        say("voice_leave", Some(LOBBY), "leaves"),
        say("voice_move", None, "goes from {voice.previous_channel_id} to"),
        say("voice_move", Some(LOBBY), "comes back to"),
    ]}))
    .expect("program");
    program.compile().expect("compiles")
}

fn state(channel: Option<u64>, bot: bool) -> VoiceState {
    serde_json::from_value(json!({
        "channel_id": channel.map(|id| id.to_string()),
        "guild_id": "700", "user_id": "42", "session_id": "voice",
        "deaf": false, "mute": false, "self_deaf": false, "self_mute": false,
        "self_video": false, "suppress": false, "request_to_speak_timestamp": null,
        "member": {
            "user": {
                "id": "42", "username": "ada", "discriminator": "0", "avatar": null, "bot": bot,
            },
            "roles": [], "deaf": false, "mute": false, "flags": 0,
            "joined_at": "2026-01-01T00:00:00+00:00",
        },
    }))
    .expect("voice state")
}

fn said(harness: &Harness) -> Vec<String> {
    let mut messages: Vec<String> = sent(&harness.requests)
        .drain(..)
        .filter_map(|(_, body)| body["content"].as_str().map(str::to_owned))
        .collect();
    messages.sort();
    messages
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_change_of_channel_runs_the_triggers_of_both_channels(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = program();
    let go = async |from: Option<u64>, to: Option<u64>| {
        let change = VoiceChange {
            from: from.map(Id::new),
            to: to.map(Id::new),
        };
        on_voice_state_update(&harness.bot, &program, &state(to, false), Some(change)).await;
        said(&harness)
    };

    assert_eq!(go(None, Some(LOBBY)).await, [format!("arrives in {LOBBY}")]);
    assert_eq!(
        go(Some(LOBBY), Some(ROOM)).await,
        [
            format!("enters {ROOM}"),
            format!("goes from {LOBBY} to {ROOM}"),
            format!("leaves {LOBBY}"),
        ]
    );
    assert_eq!(
        go(Some(ROOM), Some(LOBBY)).await,
        [
            format!("comes back to {LOBBY}"),
            format!("goes from {ROOM} to {LOBBY}"),
        ]
    );
    assert_eq!(
        go(Some(LOBBY), None).await,
        [
            format!("disconnects from {LOBBY}"),
            format!("leaves {LOBBY}"),
        ]
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn muting_and_bots_run_nothing(db: PgPool) {
    let harness = Harness::new(db).await;
    let program = program();
    on_voice_state_update(&harness.bot, &program, &state(Some(ROOM), false), None).await;
    let arrival = VoiceChange {
        from: None,
        to: Some(Id::new(ROOM)),
    };
    on_voice_state_update(
        &harness.bot,
        &program,
        &state(Some(ROOM), true),
        Some(arrival),
    )
    .await;
    assert_eq!(said(&harness), Vec::<String>::new());
    assert_eq!(harness.recorded().await, []);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_run_is_recorded_with_its_server(db: PgPool) {
    let harness = Harness::new(db.clone()).await;
    let change = VoiceChange {
        from: None,
        to: Some(Id::new(LOBBY)),
    };
    let arrival = state(Some(LOBBY), false);
    on_voice_state_update(&harness.bot, &program(), &arrival, Some(change)).await;
    harness.recorded().await;
    let servers: Vec<Option<i64>> = sqlx::query_scalar("SELECT guild_id FROM executions")
        .fetch_all(&db)
        .await
        .expect("executions");
    assert_eq!(servers, [Some(700)]);
}
