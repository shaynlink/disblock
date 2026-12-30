//! Version and capability metadata shared by the editor and the server.

/// Current wire format accepted by the bot program API.
pub const PROGRAM_VERSION: u8 = 2;

/// Checked-in Discord capability registry. The web client imports the same JSON file.
pub const CAPABILITY_REGISTRY_JSON: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../discord-capabilities.json"
));

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Transport, Trigger};

    /// Editor block type of a trigger, where it differs from the trigger's tag.
    fn block_type(tag: &str) -> &str {
        match tag {
            "select_menu" => "select_menu_trigger",
            other => other,
        }
    }

    #[test]
    fn trigger_transports_match_the_registry() {
        let registry: serde_json::Value = serde_json::from_str(CAPABILITY_REGISTRY_JSON).unwrap();
        let transport_of = |block: &str| {
            registry["capabilities"]
                .as_array()
                .unwrap()
                .iter()
                .find(|capability| {
                    capability["blocks"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .any(|candidate| candidate == block)
                })
                .and_then(|capability| capability["transport"].as_str())
                .unwrap_or_else(|| panic!("{block} is not in the capability registry"))
                .to_owned()
        };
        let triggers = [
            r#"{"type":"slash_command","name":"a","description":"a"}"#,
            r#"{"type":"slash_subcommand","command":"a","subcommand":"b","description":"b"}"#,
            r#"{"type":"user_command","name":"a"}"#,
            r#"{"type":"message_command","name":"a"}"#,
            r#"{"type":"modal_submit","id":"a"}"#,
            r#"{"type":"button_click","id":"a"}"#,
            r#"{"type":"select_menu","id":"a"}"#,
            r#"{"type":"rss_item","url":"https://disblock.org/blog/changelog/rss.xml","websub":true}"#,
            r#"{"type":"member_join"}"#,
            r#"{"type":"member_leave"}"#,
            r#"{"type":"member_update"}"#,
            r#"{"type":"member_ban"}"#,
            r#"{"type":"member_unban"}"#,
            r#"{"type":"message_contains","pattern":"a"}"#,
            r#"{"type":"message_edit"}"#,
            r#"{"type":"message_delete"}"#,
            r#"{"type":"reaction_add"}"#,
            r#"{"type":"reaction_remove"}"#,
            r#"{"type":"thread_create"}"#,
            r#"{"type":"channel_create"}"#,
            r#"{"type":"channel_delete"}"#,
            r#"{"type":"role_create"}"#,
            r#"{"type":"role_delete"}"#,
            r#"{"type":"invite_create"}"#,
            r#"{"type":"invite_delete"}"#,
            r#"{"type":"guild_scheduled_event","kind":"create"}"#,
            r#"{"type":"audit_log_entry_create"}"#,
            r#"{"type":"stage_instance_event","kind":"create"}"#,
            r#"{"type":"webhooks_update"}"#,
            r#"{"type":"guild_expressions_update","kind":"emojis"}"#,
            r#"{"type":"automod_execution"}"#,
            r#"{"type":"poll_vote_add"}"#,
            r#"{"type":"poll_vote_remove"}"#,
            r#"{"type":"voice_state_update"}"#,
            r#"{"type":"voice_join"}"#,
            r#"{"type":"voice_leave"}"#,
            r#"{"type":"voice_move"}"#,
            r#"{"type":"schedule","interval":5,"unit":"minutes"}"#,
        ];
        for json in triggers {
            let trigger: Trigger = serde_json::from_str(json).unwrap_or_else(|error| {
                panic!("{json}: {error}");
            });
            let tag = serde_json::to_value(&trigger).unwrap()["type"]
                .as_str()
                .unwrap()
                .to_owned();
            let expected = match transport_of(block_type(&tag)).as_str() {
                "interaction" => Transport::Interaction,
                "gateway" => Transport::Gateway,
                "runtime" => Transport::Schedule,
                other => panic!("{tag}: unexpected transport {other}"),
            };
            assert_eq!(trigger.transport(), expected, "{tag}");
        }
    }

    #[test]
    fn registry_matches_the_program_version_and_has_unique_ids() {
        let registry: serde_json::Value = serde_json::from_str(CAPABILITY_REGISTRY_JSON).unwrap();
        assert_eq!(registry["program_version"], PROGRAM_VERSION);
        let capabilities = registry["capabilities"].as_array().unwrap();
        assert!(!capabilities.is_empty());
        let mut ids = std::collections::HashSet::new();
        for capability in capabilities {
            assert!(ids.insert(capability["id"].as_str().unwrap()));
            assert!(!capability["blocks"].as_array().unwrap().is_empty());
        }
    }
}
