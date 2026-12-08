/** Colours, option lists and extension names the block definitions share. */

// The design system's `block-*` tokens: every colour keeps white labels at 4.5:1 or more.
export const TRIGGER_COLOUR = "#5450d6";
export const OPTION_COLOUR = "#c2337a";
export const ACTION_COLOUR = "#1b7f45";
export const EMBED_COLOUR = "#2b63d9";
export const COMPONENT_COLOUR = "#c25412";
export const THREAD_COLOUR = "#0f7f78";
export const ROLE_COLOUR = "#9a6100";
export const MODERATION_COLOUR = "#cc3333";
export const LOGIC_COLOUR = "#1873b8";
export const VALUE_COLOUR = "#0c7a86";
export const VARIABLE_COLOUR = "#8b45c7";
export const FLOW_COLOUR = "#5c6570";

export const PLACEHOLDERS =
  "Placeholders: {user}, {user.name}, {user.tag}, {user.id}, {user.avatar}, {user.is_bot}, {user.created_timestamp}, {channel}, {channel.name}, {channel.type}, {channel.topic}, {channel.parent_id}, {channel.nsfw}, {role}, {role.id}, {role.name}, {created.channel}, {created.channel.id}, {created.role}, {created.role.id}, {created.emoji.id}, {created.sticker.id}, {created.invite.url}, {created.invite.code}, {created.event.id}, {created.webhook.id}, {created.task.id}, {http.status}, {http.ok}, {http.body}, {http.json.PATH}, {http.header.NAME}, {discord.read.json.PATH}, {discord.read.count}, {discord.read.found}, {webhook.name}, {webhook.method}, {webhook.body}, {webhook.json.PATH}, {webhook.header.NAME}, {webhook.query.NAME}, {message.id}, {message.author}, {message.author.id}, {message.author.name}, {message.author.tag}, {message.author.avatar}, {message.jump_url}, {reaction.emoji}, {reaction.emoji.name}, {reaction.emoji.id}, {server.id}, {event.id}, {event.name}, {event.description}, {event.timestamp}, {audit.action}, {audit.target_id}, {audit.reason}, {stage.topic}, {expression.count}, {emoji}, {option.NAME}, {selected}, {modal.ID}, {target}, {target.id}, {secret:NAME}, {var:NAME}, {bot:NAME}, {guild:NAME}, {channel:NAME}, {member:NAME}, {user:NAME}, {message:NAME}";
export const NAME_EXTENSION = "disblock_name_field";
export const SUBCOMMAND_EXTENSION = "disblock_subcommand_fields";
export const VARIABLE_EXTENSION = "disblock_variable_field";

export const SCOPES = [
  ["this run's", "local"],
  ["bot global", "bot"],
  ["server's (guild)", "guild"],
  ["channel's", "channel"],
  ["member's", "member"],
  ["user's (global)", "user"],
  ["message's", "message"],
  ["server's (legacy)", "server"],
];

export const HTTP_METHODS = [
  ["GET", "get"],
  ["POST", "post"],
  ["PUT", "put"],
  ["PATCH", "patch"],
  ["DELETE", "delete"],
];
export const DISCORD_READ_KINDS = [
  ["current server", "guild"],
  ["channel by ID", "channel"],
  ["member by ID", "member"],
  ["user by ID", "user"],
  ["role by ID", "role"],
  ["message by ID", "message"],
  ["attachment from message", "attachment"],
  ["invite by code", "invite"],
  ["emoji by ID", "emoji"],
  ["sticker by ID", "sticker"],
  ["list channels", "channels"],
  ["list members", "members"],
  ["list roles", "roles"],
  ["list messages", "messages"],
  ["list invites", "invites"],
  ["list emojis", "emojis"],
  ["list stickers", "stickers"],
  ["find channel by name", "find_channel"],
  ["find member by name", "find_member"],
  ["find role by name", "find_role"],
  ["member count", "member_count"],
  ["online member count", "online_member_count"],
  ["effective channel permissions", "channel_permissions"],
  ["compare role hierarchy", "role_hierarchy"],
];

export const ARCHIVE_DURATIONS = [
  ["1 hour", "60"],
  ["24 hours", "1440"],
  ["3 days", "4320"],
  ["1 week", "10080"],
];

export const COMMAND_PERMISSION_OPTIONS = [
  ["Everyone", "EVERYONE"],
  ["Manage Messages", "MANAGE_MESSAGES"],
  ["Kick Members", "KICK_MEMBERS"],
  ["Ban Members", "BAN_MEMBERS"],
  ["Moderate Members (Timeout)", "MODERATE_MEMBERS"],
  ["Manage Channels", "MANAGE_CHANNELS"],
  ["Manage Roles", "MANAGE_ROLES"],
  ["Manage Server", "MANAGE_GUILD"],
  ["Administrator", "ADMINISTRATOR"],
] as const;

export const COMMAND_CONTEXT_OPTIONS = [
  ["Server only", "guild"],
  ["DM only", "bot_dm"],
  ["Server + DM", "guild_bot_dm"],
  ["Everywhere", "guild_bot_dm_private_channel"],
] as const;

export const COMMAND_INSTALLATION_OPTIONS = [
  ["Server install", "guild_install"],
  ["User install", "user_install"],
  ["Both installs", "guild_install_user_install"],
] as const;
