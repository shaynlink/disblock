//! The "read from Discord" block: fetches a resource and exposes it as JSON.

use std::collections::HashSet;

use disblock_program::{Bilingual, DiscordReadKind};
use twilight_model::guild::Permissions;
use twilight_model::id::Id;
use twilight_model::id::marker::{
    ChannelMarker, EmojiMarker, GuildMarker, MessageMarker, RoleMarker, StickerMarker, UserMarker,
};

use super::{describe, discord_id};

pub(super) fn discord_json<T: serde::Serialize>(value: T) -> Result<serde_json::Value, Bilingual> {
    serde_json::to_value(value).map_err(|error| {
        Bilingual::new(
            format!("could not serialize Discord response: {error}"),
            format!("impossible de convertir la réponse de Discord : {error}"),
        )
    })
}

pub(super) fn limit_discord_list(mut value: serde_json::Value, limit: u16) -> serde_json::Value {
    if let Some(items) = value.as_array_mut() {
        items.truncate(usize::from(limit));
    }
    value
}

pub(super) async fn perform_discord_read(
    http: &twilight_http::Client,
    guild_id: Id<GuildMarker>,
    kind: DiscordReadKind,
    identifier: &str,
    auxiliary_id: &str,
    attachment_index: u16,
    limit: u16,
) -> Result<serde_json::Value, Bilingual> {
    macro_rules! read_model {
        ($request:expr, $what:expr) => {{
            let (what, what_fr): (&str, &str) = $what;
            $request
                .await
                .map_err(|error| {
                    describe(
                        &error,
                        (&format!("read {what}"), &format!("lire {what_fr}")),
                    )
                })?
                .model()
                .await
                .map_err(|error| {
                    Bilingual::new(
                        format!("could not decode {what}: {error}"),
                        format!("impossible de lire {what_fr} : {error}"),
                    )
                })?
        }};
    }
    macro_rules! list_model {
        ($request:expr, $what:expr) => {{
            let model = read_model!($request, $what);
            limit_discord_list(discord_json(model)?, limit)
        }};
    }

    match kind {
        DiscordReadKind::Guild => {
            discord_json(read_model!(http.guild(guild_id), ("guild", "le serveur")))
        }
        DiscordReadKind::Channel => discord_json(read_model!(
            http.channel(discord_id::<ChannelMarker>(
                identifier,
                ("channel", "le salon")
            )?),
            ("channel", "le salon")
        )),
        DiscordReadKind::Member => discord_json(read_model!(
            http.guild_member(
                guild_id,
                discord_id::<UserMarker>(identifier, ("member", "le membre"))?
            ),
            ("member", "le membre")
        )),
        DiscordReadKind::User => discord_json(read_model!(
            http.user(discord_id::<UserMarker>(
                identifier,
                ("user", "l'utilisateur")
            )?),
            ("user", "l'utilisateur")
        )),
        DiscordReadKind::Role => discord_json(read_model!(
            http.role(
                guild_id,
                discord_id::<RoleMarker>(identifier, ("role", "le rôle"))?
            ),
            ("role", "le rôle")
        )),
        DiscordReadKind::Message => discord_json(read_model!(
            http.message(
                discord_id::<ChannelMarker>(auxiliary_id, ("channel", "le salon"))?,
                discord_id::<MessageMarker>(identifier, ("message", "le message"))?,
            ),
            ("message", "le message")
        )),
        DiscordReadKind::Attachment => {
            let message = read_model!(
                http.message(
                    discord_id::<ChannelMarker>(auxiliary_id, ("channel", "le salon"))?,
                    discord_id::<MessageMarker>(identifier, ("message", "le message"))?,
                ),
                ("message", "le message")
            );
            let attachment = message
                .attachments
                .get(usize::from(attachment_index))
                .ok_or_else(|| {
                    Bilingual::new(
                        format!("message has no attachment at index {attachment_index}"),
                        format!("le message n'a pas de fichier à l'index {attachment_index}"),
                    )
                })?;
            discord_json(attachment)
        }
        DiscordReadKind::Invite => discord_json(read_model!(
            http.invite(identifier).with_counts(),
            ("invite", "l'invitation")
        )),
        DiscordReadKind::Emoji => discord_json(read_model!(
            http.emoji(
                guild_id,
                discord_id::<EmojiMarker>(identifier, ("emoji", "l'emoji"))?
            ),
            ("emoji", "l'emoji")
        )),
        DiscordReadKind::Sticker => discord_json(read_model!(
            http.guild_sticker(
                guild_id,
                discord_id::<StickerMarker>(identifier, ("sticker", "l'autocollant"))?
            ),
            ("sticker", "l'autocollant")
        )),
        DiscordReadKind::Channels => Ok(list_model!(
            http.guild_channels(guild_id),
            ("channels", "les salons")
        )),
        DiscordReadKind::Members => Ok(list_model!(
            http.guild_members(guild_id).limit(limit),
            ("members", "les membres")
        )),
        DiscordReadKind::Roles => Ok(list_model!(http.roles(guild_id), ("roles", "les rôles"))),
        DiscordReadKind::Messages => Ok(list_model!(
            http.channel_messages(discord_id::<ChannelMarker>(
                auxiliary_id,
                ("channel", "le salon")
            )?)
            .limit(limit),
            ("messages", "les messages")
        )),
        DiscordReadKind::Invites => Ok(list_model!(
            http.guild_invites(guild_id),
            ("invites", "les invitations")
        )),
        DiscordReadKind::Emojis => Ok(list_model!(http.emojis(guild_id), ("emojis", "les emojis"))),
        DiscordReadKind::Stickers => Ok(list_model!(
            http.guild_stickers(guild_id),
            ("stickers", "les autocollants")
        )),
        DiscordReadKind::FindChannel => {
            let channels = read_model!(http.guild_channels(guild_id), ("channels", "les salons"));
            let found = channels.into_iter().find(|channel| {
                channel
                    .name
                    .as_deref()
                    .is_some_and(|name| name.eq_ignore_ascii_case(identifier))
            });
            Ok(serde_json::json!({ "found": found.is_some(), "value": found }))
        }
        DiscordReadKind::FindMember => {
            let members = read_model!(
                http.search_guild_members(guild_id, identifier).limit(limit),
                ("members", "les membres")
            );
            let found = members.into_iter().find(|member| {
                member
                    .nick
                    .as_deref()
                    .is_some_and(|name| name.eq_ignore_ascii_case(identifier))
                    || member.user.name.eq_ignore_ascii_case(identifier)
                    || member
                        .user
                        .global_name
                        .as_deref()
                        .is_some_and(|name| name.eq_ignore_ascii_case(identifier))
            });
            Ok(serde_json::json!({ "found": found.is_some(), "value": found }))
        }
        DiscordReadKind::FindRole => {
            let roles = read_model!(http.roles(guild_id), ("roles", "les rôles"));
            let found = roles
                .into_iter()
                .find(|role| role.name.eq_ignore_ascii_case(identifier));
            Ok(serde_json::json!({ "found": found.is_some(), "value": found }))
        }
        DiscordReadKind::MemberCount | DiscordReadKind::OnlineMemberCount => {
            let guild = read_model!(
                http.guild(guild_id).with_counts(true),
                ("guild counts", "le nombre de membres du serveur")
            );
            let count = if matches!(kind, DiscordReadKind::MemberCount) {
                guild.approximate_member_count
            } else {
                guild.approximate_presence_count
            };
            Ok(serde_json::json!({ "count": count.unwrap_or_default() }))
        }
        DiscordReadKind::ChannelPermissions => {
            let user_id = discord_id::<UserMarker>(identifier, ("member", "le membre"))?;
            let channel_id = discord_id::<ChannelMarker>(auxiliary_id, ("channel", "le salon"))?;
            let (member, channel, roles) = tokio::try_join!(
                async {
                    Ok::<_, Bilingual>(read_model!(
                        http.guild_member(guild_id, user_id),
                        ("member", "le membre")
                    ))
                },
                async {
                    Ok::<_, Bilingual>(read_model!(
                        http.channel(channel_id),
                        ("channel", "le salon")
                    ))
                },
                async {
                    Ok::<_, Bilingual>(read_model!(http.roles(guild_id), ("roles", "les rôles")))
                },
            )?;
            let member_roles: HashSet<u64> = member.roles.iter().map(|role| role.get()).collect();
            let mut permissions = roles
                .iter()
                .filter(|role| {
                    role.id.get() == guild_id.get() || member_roles.contains(&role.id.get())
                })
                .fold(Permissions::empty(), |all, role| all | role.permissions);
            if !permissions.contains(Permissions::ADMINISTRATOR)
                && let Some(overwrites) = channel.permission_overwrites.as_deref()
            {
                let apply =
                    |permissions: &mut Permissions, allow: Permissions, deny: Permissions| {
                        *permissions &= !deny;
                        *permissions |= allow;
                    };
                for overwrite in overwrites.iter().filter(|overwrite| matches!(overwrite.kind, twilight_model::channel::permission_overwrite::PermissionOverwriteType::Role) && overwrite.id.get() == guild_id.get()) {
                        apply(&mut permissions, overwrite.allow, overwrite.deny);
                    }
                let (allow, deny) = overwrites.iter().filter(|overwrite| matches!(overwrite.kind, twilight_model::channel::permission_overwrite::PermissionOverwriteType::Role) && member_roles.contains(&overwrite.id.get())).fold((Permissions::empty(), Permissions::empty()), |(allow, deny), overwrite| (allow | overwrite.allow, deny | overwrite.deny));
                apply(&mut permissions, allow, deny);
                for overwrite in overwrites.iter().filter(|overwrite| matches!(overwrite.kind, twilight_model::channel::permission_overwrite::PermissionOverwriteType::Member) && overwrite.id.get() == user_id.get()) {
                        apply(&mut permissions, overwrite.allow, overwrite.deny);
                    }
            }
            Ok(
                serde_json::json!({ "permissions": permissions.bits().to_string(), "administrator": permissions.contains(Permissions::ADMINISTRATOR) }),
            )
        }
        DiscordReadKind::RoleHierarchy => {
            let left = discord_id::<RoleMarker>(identifier, ("role", "le rôle"))?;
            let right = discord_id::<RoleMarker>(auxiliary_id, ("role", "le rôle"))?;
            let roles = read_model!(http.roles(guild_id), ("roles", "les rôles"));
            let left_position = roles
                .iter()
                .find(|role| role.id == left)
                .map(|role| role.position);
            let right_position = roles
                .iter()
                .find(|role| role.id == right)
                .map(|role| role.position);
            let comparison = match (left_position, right_position) {
                (Some(left), Some(right)) if left > right => "higher",
                (Some(left), Some(right)) if left < right => "lower",
                (Some(_), Some(_)) => "equal",
                _ => "not_found",
            };
            Ok(
                serde_json::json!({ "comparison": comparison, "higher": comparison == "higher", "left_position": left_position, "right_position": right_position }),
            )
        }
    }
}
