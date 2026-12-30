/** Option lists and extension names the block definitions share. */

export const NAME_EXTENSION = "disblock_name_field";
export const SUBCOMMAND_EXTENSION = "disblock_subcommand_fields";
export const VARIABLE_EXTENSION = "disblock_variable_field";
/** Keeps the translations of a block's texts with the block. */
export const TRANSLATIONS_MUTATOR = "disblock_translations";
/** Keeps the languages shown on a command up to date. */
export const TRANSLATIONS_SUMMARY_EXTENSION = "disblock_translations_summary";
export const OPTION_KIND_EXTENSION = "disblock_option_kind";
export const CALENDAR_EXTENSION = "disblock_calendar";

/** Read after a variable's name: "points of this member". */
export const SCOPES = [
  ["this run", "local"],
  ["the whole bot", "bot"],
  ["this server", "guild"],
  ["this channel", "channel"],
  ["this member", "member"],
  ["this user (everywhere)", "user"],
  ["this message", "message"],
  ["this server (old)", "server"],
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
  ["the channel's default time", "default"],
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
  ["DM + other people's DMs", "bot_dm_private_channel"],
  ["Server + other people's DMs", "guild_private_channel"],
  ["Other people's DMs only", "private_channel"],
] as const;

export const COMMAND_INSTALLATION_OPTIONS = [
  ["Server install", "guild_install"],
  ["User install", "user_install"],
  ["Both installs", "guild_install_user_install"],
] as const;
