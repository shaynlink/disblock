//! Who is in which voice channel.
//!
//! Discord sends the whole state of a member at each change, even when they only mute
//! themself: only the channel they were in tells an arrival from the rest.

use std::collections::{BTreeMap, BTreeSet};

use twilight_model::gateway::event::Event;
use twilight_model::gateway::payload::incoming::GuildCreate;
use twilight_model::id::Id;
use twilight_model::id::marker::ChannelMarker;

/// The voice channel of each member, by server. A server is absent until Discord described it.
pub type Members = BTreeMap<u64, BTreeMap<u64, u64>>;

/// A member who connects to voice (`from` is empty), leaves it (`to` is empty) or goes to
/// another channel.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct VoiceChange {
    pub from: Option<Id<ChannelMarker>>,
    pub to: Option<Id<ChannelMarker>>,
}

/// The members in voice in the servers of one shard, kept from its events.
#[derive(Debug, Default)]
pub struct VoiceMembers {
    members: Members,
    /// Whether `members` changed since it was last stored.
    changed: bool,
}

impl VoiceMembers {
    /// Those stored with the session that the shard resumes.
    #[must_use]
    pub const fn stored(members: Members) -> Self {
        Self {
            members,
            changed: false,
        }
    }

    /// What to store, if it changed.
    #[must_use]
    pub fn unsaved(&self) -> Option<&Members> {
        self.changed.then_some(&self.members)
    }

    pub const fn mark_saved(&mut self) {
        self.changed = false;
    }

    /// The channels of a server where somebody is; `None` if Discord did not describe the
    /// server in this session.
    #[must_use]
    pub fn occupied(&self, guild_id: u64) -> Option<BTreeSet<u64>> {
        let members = self.members.get(&guild_id)?;
        Some(members.values().copied().collect())
    }

    /// The channel that the last member in it just left.
    #[must_use]
    pub fn emptied(&self, guild_id: u64, change: VoiceChange) -> Option<Id<ChannelMarker>> {
        let members = self.members.get(&guild_id)?;
        change
            .from
            .filter(|from| !members.values().any(|channel| *channel == from.get()))
    }

    /// Follow an event, in the order Discord sent it, and tell which change of channel it is.
    pub fn follow(&mut self, event: &Event) -> Option<VoiceChange> {
        match event {
            // A new session: Discord describes each server again.
            Event::Ready(_) => {
                self.members.clear();
                self.changed = true;
            }
            Event::GuildCreate(guild) => {
                if let GuildCreate::Available(guild) = &**guild {
                    let members = guild
                        .voice_states
                        .iter()
                        .filter_map(|state| Some((state.user_id.get(), state.channel_id?.get())))
                        .collect();
                    self.members.insert(guild.id.get(), members);
                    self.changed = true;
                }
            }
            // The bot left the server, or an outage hides it until its next `GUILD_CREATE`.
            Event::GuildDelete(guild) => {
                self.changed |= self.members.remove(&guild.id.get()).is_some();
            }
            Event::VoiceStateUpdate(state) => {
                let members = self.members.get_mut(&state.guild_id?.get())?;
                let user = state.user_id.get();
                let from = match state.channel_id {
                    Some(channel) => members.insert(user, channel.get()),
                    None => members.remove(&user),
                };
                let change = VoiceChange {
                    from: from.and_then(Id::new_checked),
                    to: state.channel_id,
                };
                if change.from != change.to {
                    self.changed = true;
                    return Some(change);
                }
            }
            _ => {}
        }
        None
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use serde_json::json;
    use twilight_gateway::{EventTypeFlags, parse};

    use super::*;

    pub(crate) const GUILD: u64 = 700;
    const MEMBER: u64 = 42;

    /// An event as Discord sends it.
    fn event(name: &str, data: &serde_json::Value) -> Event {
        let text = json!({"op": 0, "s": 1, "t": name, "d": data}).to_string();
        parse(text, EventTypeFlags::all())
            .expect("event")
            .expect("known event")
            .into()
    }

    fn state(member: u64, channel: Option<u64>, muted: bool) -> serde_json::Value {
        json!({
            "channel_id": channel.map(|id| id.to_string()),
            "user_id": member.to_string(),
            "session_id": "voice",
            "deaf": false, "mute": false, "self_deaf": false, "self_mute": muted,
            "self_video": false, "suppress": false, "request_to_speak_timestamp": null,
        })
    }

    /// The description of a server, with who is in which channel.
    pub(crate) fn server(members: &[(u64, u64)]) -> Event {
        let states: Vec<_> = members
            .iter()
            .map(|(member, channel)| state(*member, Some(*channel), false))
            .collect();
        event(
            "GUILD_CREATE",
            &json!({
                "id": GUILD.to_string(), "name": "server", "owner_id": "1", "unavailable": false,
                "afk_channel_id": null, "afk_timeout": 300, "application_id": null,
                "banner": null, "default_message_notifications": 0, "description": null,
                "discovery_splash": null, "emojis": [], "explicit_content_filter": 0,
                "features": [], "icon": null, "joined_at": "2026-01-01T00:00:00+00:00",
                "large": false, "member_count": 2, "mfa_level": 0, "nsfw_level": 0,
                "preferred_locale": "en-US", "premium_progress_bar_enabled": false,
                "premium_subscription_count": 0, "premium_tier": 0, "roles": [],
                "rules_channel_id": null, "splash": null, "system_channel_flags": 0,
                "system_channel_id": null, "vanity_url_code": null, "verification_level": 0,
                "public_updates_channel_id": null, "voice_states": states,
            }),
        )
    }

    /// What Discord sends when a member moves, or mutes themself in place.
    pub(crate) fn voice(member: u64, channel: Option<u64>, muted: bool) -> Event {
        let mut state = state(member, channel, muted);
        state["guild_id"] = json!(GUILD.to_string());
        event("VOICE_STATE_UPDATE", &state)
    }

    fn change(from: Option<u64>, to: Option<u64>) -> Option<VoiceChange> {
        Some(VoiceChange {
            from: from.map(Id::new),
            to: to.map(Id::new),
        })
    }

    #[test]
    fn tells_a_change_of_channel_from_the_rest() {
        let mut members = VoiceMembers::default();
        assert_eq!(members.follow(&server(&[(7, 10)])), None);

        assert_eq!(
            members.follow(&voice(MEMBER, Some(10), false)),
            change(None, Some(10))
        );
        assert_eq!(members.follow(&voice(MEMBER, Some(10), true)), None);
        assert_eq!(
            members.follow(&voice(MEMBER, Some(11), true)),
            change(Some(10), Some(11))
        );
        assert_eq!(
            members.follow(&voice(MEMBER, None, false)),
            change(Some(11), None)
        );
        assert_eq!(members.follow(&voice(MEMBER, None, false)), None);
        // There before the bot.
        assert_eq!(members.follow(&voice(7, Some(10), true)), None);
        assert_eq!(
            members.follow(&voice(7, None, true)),
            change(Some(10), None)
        );
    }

    #[test]
    fn a_server_it_knows_nothing_of_triggers_nothing() {
        let mut members = VoiceMembers::default();
        assert_eq!(members.follow(&voice(MEMBER, Some(10), true)), None);

        members.follow(&server(&[]));
        members.follow(&event(
            "GUILD_DELETE",
            &json!({"id": GUILD.to_string(), "unavailable": true}),
        ));
        assert_eq!(members.follow(&voice(MEMBER, Some(10), true)), None);
        // The outage ends: members who came during it are not arrivals.
        members.follow(&server(&[(MEMBER, 10)]));
        assert_eq!(members.follow(&voice(MEMBER, Some(10), true)), None);
    }

    #[test]
    fn tells_the_channel_that_its_last_member_left() {
        let mut members = VoiceMembers::default();
        assert_eq!(members.occupied(GUILD), None);
        members.follow(&server(&[(MEMBER, 10), (7, 10), (8, 11)]));
        assert_eq!(members.occupied(GUILD), Some(BTreeSet::from([10, 11])));

        let mut leaves = |member, to| {
            let change = members
                .follow(&voice(member, to, false))
                .expect("a change of channel");
            members.emptied(GUILD, change)
        };
        assert_eq!(leaves(MEMBER, None), None);
        assert_eq!(leaves(7, Some(11)), Some(Id::new(10)));
        assert_eq!(leaves(MEMBER, Some(10)), None);
        assert_eq!(leaves(8, None), None);
        assert_eq!(leaves(7, None), Some(Id::new(11)));
        assert_eq!(members.occupied(GUILD), Some(BTreeSet::from([10])));
    }

    #[test]
    fn a_member_who_mutes_themself_changes_nothing_to_store() {
        let mut members = VoiceMembers::default();
        members.follow(&server(&[(MEMBER, 10)]));
        assert!(members.unsaved().is_some());
        members.mark_saved();
        members.follow(&voice(MEMBER, Some(10), true));
        assert_eq!(members.unsaved(), None);
        members.follow(&voice(MEMBER, Some(11), true));
        assert!(members.unsaved().is_some());
    }
}
