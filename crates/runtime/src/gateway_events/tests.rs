//! The events the runtime asks the gateway for, against what triggers need.

use std::sync::Arc;

use disblock_program::{CompiledProgram, Program};
use serde_json::{Value, json};
use sqlx::PgPool;
use twilight_gateway::{EventTypeFlags, Message};
use twilight_model::gateway::event::Event;

use super::read;
use crate::test_support::{Harness, loaded, sent};
use crate::{EVENTS, dispatch};

/// The event the runtime reads from a message of the gateway.
fn received(message: &Value) -> Option<Event> {
    read(Message::Text(message.to_string()), EVENTS).expect("a message Discord sends")
}

/// A bot that only sends `content` when `trigger` happens.
fn program(trigger: &Value, content: &str) -> CompiledProgram {
    serde_json::from_value::<Program>(json!({"handlers": [{
        "trigger": trigger,
        "actions": [{"type": "send_message", "channel_id": "333333333333333333",
                     "content": content}],
    }]}))
    .expect("program")
    .compile()
    .expect("compiles")
}

/// What Discord sends for `trigger`, or `None` when no gateway event runs it.
fn events_of(trigger: &str) -> Option<EventTypeFlags> {
    Some(match trigger {
        "slash_command" | "slash_subcommand" | "autocomplete" | "user_command"
        | "message_command" | "modal_submit" | "button_click" | "select_menu" => {
            EventTypeFlags::INTERACTION_CREATE
        }
        "member_join" => EventTypeFlags::MEMBER_ADD,
        "member_leave" => EventTypeFlags::MEMBER_REMOVE,
        "member_update" => EventTypeFlags::MEMBER_UPDATE,
        "member_ban" => EventTypeFlags::BAN_ADD,
        "member_unban" => EventTypeFlags::BAN_REMOVE,
        "message_contains" | "message_create" => EventTypeFlags::MESSAGE_CREATE,
        "message_edit" => EventTypeFlags::MESSAGE_UPDATE,
        "message_delete" => EventTypeFlags::MESSAGE_DELETE,
        "reaction_add" => EventTypeFlags::REACTION_ADD,
        "reaction_remove" => EventTypeFlags::REACTION_REMOVE,
        "thread_create" => EventTypeFlags::THREAD_CREATE,
        "channel_create" => EventTypeFlags::CHANNEL_CREATE,
        "channel_update" => EventTypeFlags::CHANNEL_UPDATE,
        "channel_delete" => EventTypeFlags::CHANNEL_DELETE,
        "role_create" => EventTypeFlags::ROLE_CREATE,
        "role_update" => EventTypeFlags::ROLE_UPDATE,
        "role_delete" => EventTypeFlags::ROLE_DELETE,
        "invite_create" => EventTypeFlags::INVITE_CREATE,
        "invite_delete" => EventTypeFlags::INVITE_DELETE,
        "guild_scheduled_event" => EventTypeFlags::GUILD_SCHEDULED_EVENTS,
        "audit_log_entry_create" => EventTypeFlags::GUILD_AUDIT_LOG_ENTRY_CREATE,
        "stage_instance_event" => EventTypeFlags::STAGE_INSTANCE_CREATE
            .union(EventTypeFlags::STAGE_INSTANCE_UPDATE)
            .union(EventTypeFlags::STAGE_INSTANCE_DELETE),
        "webhooks_update" => EventTypeFlags::WEBHOOKS_UPDATE,
        "guild_expressions_update" => {
            EventTypeFlags::GUILD_EMOJIS_UPDATE.union(EventTypeFlags::GUILD_STICKERS_UPDATE)
        }
        "automod_execution" => EventTypeFlags::AUTO_MODERATION_ACTION_EXECUTION,
        "poll_vote_add" => EventTypeFlags::MESSAGE_POLL_VOTE_ADD,
        "poll_vote_remove" => EventTypeFlags::MESSAGE_POLL_VOTE_REMOVE,
        "voice_state_update" | "voice_join" | "voice_leave" | "voice_move" => {
            EventTypeFlags::VOICE_STATE_UPDATE
        }
        "schedule" | "at_time" | "calendar" | "rss_item" | "custom_event" | "on_error"
        | "webhook_received" => {
            return None;
        }
        other => panic!("say which gateway event runs the trigger {other}"),
    })
}

#[test]
fn every_trigger_has_its_events_read() {
    let schema: Value = serde_json::from_str(include_str!(
        "../../../program/fixtures/program_schema.json"
    ))
    .expect("schema");
    let triggers: Vec<&str> = schema["$defs"]["Trigger"]["oneOf"]
        .as_array()
        .expect("triggers")
        .iter()
        .map(|trigger| {
            trigger["properties"]["type"]["const"]
                .as_str()
                .expect("trigger type")
        })
        .collect();
    let ignored: Vec<&str> = triggers
        .into_iter()
        .filter(|trigger| events_of(trigger).is_some_and(|events| !EVENTS.contains(events)))
        .collect();
    assert_eq!(ignored, Vec::<&str>::new(), "triggers that never run");
}

#[test]
fn a_server_trigger_alone_connects_the_bot() {
    let alone = [
        json!({"type": "thread_create"}),
        json!({"type": "channel_create"}),
        json!({"type": "channel_update"}),
        json!({"type": "channel_delete"}),
        json!({"type": "role_create"}),
        json!({"type": "role_update"}),
        json!({"type": "role_delete"}),
        json!({"type": "stage_instance_event", "kind": "create"}),
        json!({"type": "webhooks_update"}),
        json!({"type": "guild_expressions_update", "kind": "stickers"}),
    ];
    let offline: Vec<Value> = alone
        .into_iter()
        .filter(|trigger| !loaded(program(trigger, "sent")).needs_gateway_worker())
        .collect();
    assert_eq!(offline, Vec::<Value>::new(), "bots left without a gateway");
    let command = json!({"type": "slash_command", "name": "ping", "description": "Ping"});
    assert!(!loaded(program(&command, "sent")).needs_gateway_worker());
}

#[test]
fn a_lost_or_resumed_session_reaches_the_runtime() {
    let lost = received(&json!({"op": 9, "d": false, "s": null, "t": null}));
    assert!(matches!(lost, Some(Event::GatewayInvalidateSession(false))));
    let resumed = received(&json!({"op": 0, "d": {}, "s": 7, "t": "RESUMED"}));
    assert!(matches!(resumed, Some(Event::Resumed)));
}

#[test]
fn an_event_nobody_asked_for_is_skipped() {
    for name in ["GUILD_STICKERS_UPDATE", "WEBHOOKS_UPDATE"] {
        let message = json!({"op": 0, "s": 1, "t": name,
            "d": {"guild_id": "10", "channel_id": "20", "stickers": []}});
        let event = read(Message::Text(message.to_string()), EventTypeFlags::READY);
        assert!(matches!(event, Ok(None)), "{name}: {event:?}");
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn server_events_run_their_trigger(db: PgPool) {
    let stage = json!({
        "id": "50", "guild_id": "10", "channel_id": "20", "privacy_level": 2,
        "topic": "Questions", "discoverable_disabled": false, "guild_scheduled_event_id": null,
    });
    let cases = [
        (
            json!({"type": "channel_update"}),
            "CHANNEL_UPDATE",
            json!({"id": "20", "guild_id": "10", "type": 0, "name": "general", "position": 1}),
        ),
        (
            json!({"type": "role_update"}),
            "GUILD_ROLE_UPDATE",
            json!({"guild_id": "10", "role": {
                "id": "30", "name": "Staff", "color": 0, "hoist": false, "managed": false,
                "colors": {"primary_color": 0, "secondary_color": null, "tertiary_color": null},
                "mentionable": false, "permissions": "0", "position": 1, "flags": 0,
            }}),
        ),
        (
            json!({"type": "audit_log_entry_create"}),
            "GUILD_AUDIT_LOG_ENTRY_CREATE",
            json!({"id": "40", "guild_id": "10", "user_id": "42", "target_id": "43",
                   "action_type": 22, "reason": "spam"}),
        ),
        (
            json!({"type": "stage_instance_event", "kind": "create"}),
            "STAGE_INSTANCE_CREATE",
            stage.clone(),
        ),
        (
            json!({"type": "stage_instance_event", "kind": "update"}),
            "STAGE_INSTANCE_UPDATE",
            stage.clone(),
        ),
        (
            json!({"type": "stage_instance_event", "kind": "delete"}),
            "STAGE_INSTANCE_DELETE",
            stage,
        ),
        (
            json!({"type": "webhooks_update"}),
            "WEBHOOKS_UPDATE",
            json!({"guild_id": "10", "channel_id": "20"}),
        ),
        (
            json!({"type": "guild_expressions_update", "kind": "emojis"}),
            "GUILD_EMOJIS_UPDATE",
            json!({"guild_id": "10", "emojis": []}),
        ),
        (
            json!({"type": "guild_expressions_update", "kind": "stickers"}),
            "GUILD_STICKERS_UPDATE",
            json!({"guild_id": "10", "stickers": []}),
        ),
    ];

    let Harness { bot, requests, .. } = Harness::new(db).await;
    let bot = Arc::new(bot);
    let mut silent = Vec::new();
    for (trigger, name, data) in cases {
        if let Some(event) = received(&json!({"op": 0, "s": 1, "t": name, "d": data})) {
            dispatch::handle(
                Arc::clone(&bot),
                Arc::new(program(&trigger, name)),
                event,
                None,
            )
            .await;
        }
        let messages: Vec<Value> = std::mem::take(&mut *sent(&requests))
            .into_iter()
            .map(|(_, body)| body["content"].clone())
            .collect();
        if messages != [json!(name)] {
            silent.push((name, messages));
        }
    }
    assert!(silent.is_empty(), "not run exactly once: {silent:?}");
}
