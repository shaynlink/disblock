//! Temporary voice channels, against a local stand-in for Discord.

use std::collections::BTreeSet;

use disblock_program::Program;
use serde_json::json;
use sqlx::PgPool;
use time::OffsetDateTime;
use twilight_model::voice::VoiceState;

use super::events::on_voice_state_update;
use super::*;
use crate::test_support::{Harness, sent};
use crate::voice::VoiceChange;

const GUILD: u64 = 700;
const LOBBY: u64 = 100_000_000_000_000_010;
const CATEGORY: u64 = 100_000_000_000_000_020;

/// The ID Discord gives to a channel created `seconds_ago`.
fn created(seconds_ago: i64) -> u64 {
    let ms = (OffsetDateTime::now_utc().unix_timestamp() - seconds_ago) * 1000 - 1_420_070_400_000;
    ms.cast_unsigned() << 22
}

fn channel(id: u64, name: &str, kind: u8) -> serde_json::Value {
    json!({"id": id.to_string(), "type": kind, "name": name, "guild_id": GUILD.to_string()})
}

/// Discord creates `channel_id` when asked for a channel.
fn creates(harness: &Harness, channel_id: u64) {
    harness.discord_answers(
        "POST /guilds/700/channels",
        201,
        channel(channel_id, "Room of ada", 2),
    );
}

/// A member arrives in the lobby of a bot that opens a room for them.
async fn arrive(harness: &Harness) {
    let program: Program = serde_json::from_value(json!({"handlers": [{
        "trigger": {"type": "voice_join", "channel_id": LOBBY.to_string()},
        "actions": [
            {
                "type": "create_temporary_voice", "name": "Room of {user.name}",
                "category_id": CATEGORY.to_string(), "user_limit": 4,
            },
            {
                "type": "send_message", "channel_id": "100000000000000099",
                "content": "opened {created.channel.id}",
            },
        ],
    }]}))
    .expect("program");
    let program = program.compile().expect("compiles");
    let state: VoiceState = serde_json::from_value(json!({
        "channel_id": LOBBY.to_string(),
        "guild_id": GUILD.to_string(), "user_id": "42", "session_id": "voice",
        "deaf": false, "mute": false, "self_deaf": false, "self_mute": false,
        "self_video": false, "suppress": false, "request_to_speak_timestamp": null,
        "member": {
            "user": {"id": "42", "username": "ada", "discriminator": "0", "avatar": null},
            "roles": [], "deaf": false, "mute": false, "flags": 0,
            "joined_at": "2026-01-01T00:00:00+00:00",
        },
    }))
    .expect("voice state");
    let change = VoiceChange {
        from: None,
        to: Some(Id::new(LOBBY)),
    };
    on_voice_state_update(&harness.bot, &program, &state, Some(change)).await;
}

fn requests(harness: &Harness) -> Vec<String> {
    sent(&harness.requests)
        .drain(..)
        .map(|(request, _)| request)
        .collect()
}

/// The recorded channels: their ID, or none for one whose creation is not confirmed.
async fn recorded(harness: &Harness) -> Vec<Option<i64>> {
    sqlx::query_scalar("SELECT channel_id FROM temporary_channels ORDER BY created_at")
        .fetch_all(&harness.db)
        .await
        .expect("channels")
}

/// Let time pass: every recorded channel is due.
async fn later(harness: &Harness) {
    sqlx::query("UPDATE temporary_channels SET check_after = now()")
        .execute(&harness.db)
        .await
        .expect("time passes");
}

/// The check made every minute, while somebody is in the `occupied` channels.
async fn sweep(harness: &Harness, occupied: &[u64]) {
    let occupied: BTreeSet<u64> = occupied.iter().copied().collect();
    let due = temporary_voice::due(&harness.db, harness.bot.environment_id)
        .await
        .expect("due");
    let unused = due
        .into_iter()
        .filter(|channel| channel.is_unused(&occupied))
        .map(|channel| (channel, occupied.clone()))
        .collect();
    temporary_voice::sweep(&harness.bot, unused).await;
}

#[sqlx::test(migrations = "../../migrations")]
async fn opens_a_room_for_a_member_and_deletes_it_once_empty(db: PgPool) {
    let harness = Harness::new(db).await;
    let room = created(0);
    creates(&harness, room);
    arrive(&harness).await;

    let requests_made: Vec<_> = sent(&harness.requests).drain(..).collect();
    let [create, moved, message] = &requests_made[..] else {
        panic!("{requests_made:?}");
    };
    assert_eq!(create.0, "POST /guilds/700/channels");
    assert_eq!(create.1["name"], "Room of ada");
    assert_eq!(create.1["type"], 2);
    assert_eq!(create.1["parent_id"], CATEGORY.to_string());
    assert_eq!(create.1["user_limit"], 4);
    assert_eq!(moved.0, "PATCH /guilds/700/members/42");
    assert_eq!(moved.1["channel_id"], room.to_string());
    assert_eq!(message.1["content"], format!("opened {room}"));
    assert_eq!(recorded(&harness).await, [Some(room.cast_signed())]);

    temporary_voice::emptied(&harness.bot, Id::new(LOBBY)).await;
    assert!(requests(&harness).is_empty(), "the lobby stays");
    temporary_voice::emptied(&harness.bot, Id::new(room)).await;
    assert_eq!(requests(&harness), [format!("DELETE /channels/{room}")]);
    assert!(recorded(&harness).await.is_empty());
}

#[sqlx::test(migrations = "../../migrations")]
async fn deletes_the_room_of_a_member_who_cannot_be_moved(db: PgPool) {
    let harness = Harness::new(db).await;
    let room = created(0);
    creates(&harness, room);
    harness.discord_answers(
        "PATCH /guilds/700/members/42",
        400,
        json!({"code": 40032, "message": "Target user is not connected to voice."}),
    );
    arrive(&harness).await;
    assert_eq!(
        requests(&harness),
        [
            "POST /guilds/700/channels".to_owned(),
            "PATCH /guilds/700/members/42".to_owned(),
            format!("DELETE /channels/{room}"),
        ]
    );
    assert!(recorded(&harness).await.is_empty());
    let (_, error) = harness.recorded().await.remove(0);
    let error = error.expect("the run failed");
    assert!(error.contains("not connected to voice"), "{error}");
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_restart_deletes_the_rooms_emptied_meanwhile(db: PgPool) {
    let harness = Harness::new(db).await;
    let (empty, used) = (created(90), created(80));
    for room in [empty, used] {
        creates(&harness, room);
        arrive(&harness).await;
    }
    let harness = harness.restarted().await;
    requests(&harness);

    sweep(&harness, &[]).await;
    assert!(requests(&harness).is_empty(), "too recent to be checked");
    later(&harness).await;
    sweep(&harness, &[used]).await;
    assert_eq!(requests(&harness), [format!("DELETE /channels/{empty}")]);
    assert_eq!(recorded(&harness).await, [Some(used.cast_signed())]);
}

#[sqlx::test(migrations = "../../migrations")]
async fn finds_the_room_whose_creation_was_not_confirmed(db: PgPool) {
    let harness = Harness::new(db).await;
    // The stand-in answers `{}`: the ID of the created channel is lost.
    arrive(&harness).await;
    assert_eq!(recorded(&harness).await, [None]);
    let (room, old) = (created(0), created(3600));
    harness.discord_answers(
        "GET /guilds/700/channels",
        200,
        json!([
            channel(old, "Room of ada", 2),
            channel(room - 2, "Room of ada", 0),
            channel(room - 1, "Another room", 2),
            channel(room, "Room of ada", 2),
        ]),
    );
    requests(&harness);
    later(&harness).await;
    sweep(&harness, &[]).await;
    assert_eq!(
        requests(&harness),
        [
            "GET /guilds/700/channels".to_owned(),
            format!("DELETE /channels/{room}"),
        ]
    );
    assert!(recorded(&harness).await.is_empty());

    // It was used in the meantime: it is recorded, for its last member to leave.
    arrive(&harness).await;
    later(&harness).await;
    requests(&harness);
    sweep(&harness, &[room]).await;
    assert_eq!(requests(&harness), ["GET /guilds/700/channels"]);
    assert_eq!(recorded(&harness).await, [Some(room.cast_signed())]);
}

#[sqlx::test(migrations = "../../migrations")]
async fn forgets_a_room_discord_did_not_create(db: PgPool) {
    let harness = Harness::new(db).await;
    harness.discord_answers(
        "POST /guilds/700/channels",
        403,
        json!({"code": 50013, "message": "Missing Permissions"}),
    );
    arrive(&harness).await;
    assert!(recorded(&harness).await.is_empty(), "refused");

    harness.discord_answers("POST /guilds/700/channels", 500, json!({}));
    harness.discord_answers("GET /guilds/700/channels", 200, json!([]));
    arrive(&harness).await;
    assert_eq!(recorded(&harness).await, [None], "maybe created");
    later(&harness).await;
    sweep(&harness, &[]).await;
    assert!(recorded(&harness).await.is_empty(), "not found");
}

#[sqlx::test(migrations = "../../migrations")]
async fn tries_again_to_delete_a_room(db: PgPool) {
    let harness = Harness::new(db).await;
    let room = created(0);
    creates(&harness, room);
    arrive(&harness).await;
    let deletion = format!("DELETE /channels/{room}");
    harness.discord_answers(
        &deletion,
        403,
        json!({"code": 50013, "message": "Missing Permissions"}),
    );
    temporary_voice::emptied(&harness.bot, Id::new(room)).await;
    requests(&harness);
    sweep(&harness, &[]).await;
    assert!(requests(&harness).is_empty(), "not at once");
    assert_eq!(recorded(&harness).await.len(), 1);

    // Someone deleted it by hand.
    harness.discord_answers(
        &deletion,
        404,
        json!({"code": 10003, "message": "Unknown Channel"}),
    );
    later(&harness).await;
    sweep(&harness, &[]).await;
    assert_eq!(requests(&harness), [deletion]);
    assert!(recorded(&harness).await.is_empty());
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_server_has_a_limited_number_of_rooms(db: PgPool) {
    let harness = Harness::new(db).await;
    sqlx::query(
        "INSERT INTO temporary_channels (id, environment_id, guild_id, channel_id)
         SELECT gen_random_uuid(), $1, $2, n FROM generate_series(1, 50) AS n",
    )
    .bind(harness.bot.environment_id)
    .bind(GUILD.cast_signed())
    .execute(&harness.db)
    .await
    .expect("rooms");
    arrive(&harness).await;
    assert!(requests(&harness).is_empty());

    temporary_voice::left_guild(&harness.bot, Id::new(GUILD)).await;
    assert!(recorded(&harness).await.is_empty(), "the bot left");
    let (_, error) = harness.recorded().await.remove(0);
    let error = error.expect("the run failed");
    assert!(error.contains("already has 50"), "{error}");
}
