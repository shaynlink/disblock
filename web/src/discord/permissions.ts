/**
 * Discord's permission flags, as `twilight_model::guild::Permissions` and Discord's API
 * documentation number them. One table for the public permission calculator, the bot invite
 * links and the permissions a program needs. No imports, so public pages read it alone.
 */
import { type Pair } from "../i18n/catalog.ts";

export type PermissionGroup = "general" | "membership" | "text" | "voice" | "events" | "advanced";

export const PERMISSION_GROUPS: readonly PermissionGroup[] = [
  "general",
  "membership",
  "text",
  "voice",
  "events",
  "advanced",
];

export interface PermissionFlag {
  /** The flag's name in Discord's API documentation. */
  key: string;
  /** The bit's position: the flag's value is `1n << bit`. */
  bit: number;
  group: PermissionGroup;
  label: Pair;
}

function flag(key: string, bit: number, group: PermissionGroup, en: string, fr: string) {
  return { key, bit, group, label: { en, fr } } satisfies PermissionFlag;
}

export const PERMISSION_FLAGS = [
  flag("CREATE_INSTANT_INVITE", 0, "membership", "Create Invite", "Créer une invitation"),
  flag("KICK_MEMBERS", 1, "membership", "Kick Members", "Expulser des membres"),
  flag("BAN_MEMBERS", 2, "membership", "Ban Members", "Bannir des membres"),
  flag("ADMINISTRATOR", 3, "advanced", "Administrator", "Administrateur"),
  flag("MANAGE_CHANNELS", 4, "general", "Manage Channels", "Gérer les salons"),
  flag("MANAGE_GUILD", 5, "general", "Manage Server", "Gérer le serveur"),
  flag("ADD_REACTIONS", 6, "text", "Add Reactions", "Ajouter des réactions"),
  flag("VIEW_AUDIT_LOG", 7, "general", "View Audit Log", "Voir les logs du serveur"),
  flag("PRIORITY_SPEAKER", 8, "voice", "Priority Speaker", "Voix prioritaire"),
  flag("STREAM", 9, "voice", "Video", "Vidéo"),
  flag("VIEW_CHANNEL", 10, "general", "View Channels", "Voir les salons"),
  flag("SEND_MESSAGES", 11, "text", "Send Messages", "Envoyer des messages"),
  flag("SEND_TTS_MESSAGES", 12, "text", "Send Text-to-Speech Messages", "Envoyer des messages TTS"),
  flag("MANAGE_MESSAGES", 13, "text", "Manage Messages", "Gérer les messages"),
  flag("EMBED_LINKS", 14, "text", "Embed Links", "Intégrer des liens"),
  flag("ATTACH_FILES", 15, "text", "Attach Files", "Joindre des fichiers"),
  flag("READ_MESSAGE_HISTORY", 16, "text", "Read Message History", "Voir les anciens messages"),
  flag(
    "MENTION_EVERYONE",
    17,
    "text",
    "Mention @everyone, @here and All Roles",
    "Mentionner @everyone, @here et tous les rôles",
  ),
  flag("USE_EXTERNAL_EMOJIS", 18, "text", "Use External Emojis", "Utiliser des émojis externes"),
  flag(
    "VIEW_GUILD_INSIGHTS",
    19,
    "general",
    "View Server Insights",
    "Voir les analyses du serveur",
  ),
  flag("CONNECT", 20, "voice", "Connect", "Se connecter"),
  flag("SPEAK", 21, "voice", "Speak", "Parler"),
  flag("MUTE_MEMBERS", 22, "voice", "Mute Members", "Rendre les membres muets"),
  flag("DEAFEN_MEMBERS", 23, "voice", "Deafen Members", "Mettre en sourdine des membres"),
  flag("MOVE_MEMBERS", 24, "voice", "Move Members", "Déplacer des membres"),
  flag("USE_VAD", 25, "voice", "Use Voice Activity", "Utiliser la détection de la voix"),
  flag("CHANGE_NICKNAME", 26, "membership", "Change Nickname", "Changer de pseudo"),
  flag("MANAGE_NICKNAMES", 27, "membership", "Manage Nicknames", "Gérer les pseudos"),
  flag("MANAGE_ROLES", 28, "general", "Manage Roles", "Gérer les rôles"),
  flag("MANAGE_WEBHOOKS", 29, "general", "Manage Webhooks", "Gérer les webhooks"),
  flag("MANAGE_GUILD_EXPRESSIONS", 30, "general", "Manage Expressions", "Gérer les expressions"),
  flag(
    "USE_APPLICATION_COMMANDS",
    31,
    "text",
    "Use Application Commands",
    "Utiliser les commandes de l'application",
  ),
  flag("REQUEST_TO_SPEAK", 32, "voice", "Request to Speak", "Demander à parler"),
  flag("MANAGE_EVENTS", 33, "events", "Manage Events", "Gérer les événements"),
  flag("MANAGE_THREADS", 34, "text", "Manage Threads and Posts", "Gérer les fils et les posts"),
  flag("CREATE_PUBLIC_THREADS", 35, "text", "Create Public Threads", "Créer des fils publics"),
  flag("CREATE_PRIVATE_THREADS", 36, "text", "Create Private Threads", "Créer des fils privés"),
  flag(
    "USE_EXTERNAL_STICKERS",
    37,
    "text",
    "Use External Stickers",
    "Utiliser des autocollants externes",
  ),
  flag(
    "SEND_MESSAGES_IN_THREADS",
    38,
    "text",
    "Send Messages in Threads and Posts",
    "Envoyer des messages dans les fils et les posts",
  ),
  flag("USE_EMBEDDED_ACTIVITIES", 39, "voice", "Use Activities", "Utiliser les Activités"),
  flag(
    "MODERATE_MEMBERS",
    40,
    "membership",
    "Timeout Members",
    "Exclure temporairement des membres",
  ),
  flag(
    "VIEW_CREATOR_MONETIZATION_ANALYTICS",
    41,
    "general",
    "View Server Subscription Insights",
    "Voir les analyses des abonnements au serveur",
  ),
  flag("USE_SOUNDBOARD", 42, "voice", "Use Soundboard", "Utiliser la soundboard"),
  flag("CREATE_GUILD_EXPRESSIONS", 43, "general", "Create Expressions", "Créer des expressions"),
  flag("CREATE_EVENTS", 44, "events", "Create Events", "Créer des événements"),
  flag("USE_EXTERNAL_SOUNDS", 45, "voice", "Use External Sounds", "Utiliser des sons externes"),
  flag("SEND_VOICE_MESSAGES", 46, "text", "Send Voice Messages", "Envoyer des messages vocaux"),
  flag("SEND_POLLS", 49, "text", "Create Polls", "Créer des sondages"),
  flag("USE_EXTERNAL_APPS", 50, "text", "Use External Apps", "Utiliser des applications externes"),
  flag("PIN_MESSAGES", 51, "text", "Pin Messages", "Épingler des messages"),
  flag("BYPASS_SLOWMODE", 52, "text", "Bypass Slowmode", "Ignorer le mode lent"),
] as const satisfies readonly PermissionFlag[];

export type PermissionKey = (typeof PERMISSION_FLAGS)[number]["key"];

const FLAGS_BY_KEY = new Map<string, PermissionFlag>(
  PERMISSION_FLAGS.map((permission) => [permission.key, permission]),
);

/** The flag of a permission, by its API name. */
export function permissionFlag(key: PermissionKey): PermissionFlag {
  const permission = FLAGS_BY_KEY.get(key);
  if (!permission) {
    throw new Error(`Unknown Discord permission ${key}`);
  }
  return permission;
}

/** The value of one permission: `1n << bit`. */
export function permissionValue(key: PermissionKey): bigint {
  return 1n << BigInt(permissionFlag(key).bit);
}

/** The bitfield of a set of permissions. */
export function toBitfield(keys: Iterable<PermissionKey>): bigint {
  let bitfield = 0n;
  for (const key of keys) {
    bitfield |= permissionValue(key);
  }
  return bitfield;
}

/** The permissions a bitfield holds, in the table's order. Unknown bits are left out. */
export function fromBitfield(bitfield: bigint): PermissionKey[] {
  return PERMISSION_FLAGS.filter(
    (permission) => (bitfield & (1n << BigInt(permission.bit))) !== 0n,
  ).map((permission) => permission.key);
}

/** The bits of a bitfield that match no known permission. */
export function unknownBits(bitfield: bigint): bigint {
  return bitfield & ~toBitfield(PERMISSION_FLAGS.map((permission) => permission.key));
}

/**
 * A permission integer as Discord writes it, a string of decimal digits. Null when the text
 * is not a non-negative whole number.
 */
export function parseBitfield(text: string): bigint | null {
  const value = text.trim();
  return /^\d{1,20}$/.test(value) ? BigInt(value) : null;
}

/**
 * What every Disblock bot asks for when it is added: View Channels, Send Messages, Add
 * Reactions, Read Message History and Manage Roles. A program adds what its blocks need.
 */
export const DISBLOCK_BOT_PERMISSIONS = toBitfield([
  "ADD_REACTIONS",
  "VIEW_CHANNEL",
  "SEND_MESSAGES",
  "READ_MESSAGE_HISTORY",
  "MANAGE_ROLES",
]);

export type OAuthScope = "bot" | "applications.commands";

export const OAUTH_SCOPES: readonly OAuthScope[] = ["bot", "applications.commands"];

/** Discord's link to add an application to a server, with the permissions it asks for. */
export function inviteUrl({
  clientId,
  permissions,
  scopes = OAUTH_SCOPES,
  guildId,
}: {
  clientId: string;
  permissions: bigint;
  scopes?: readonly OAuthScope[];
  guildId?: string;
}): string {
  const params = new URLSearchParams({ client_id: clientId, scope: scopes.join(" ") });
  if (scopes.includes("bot")) {
    params.set("permissions", permissions.toString());
  }
  if (guildId) {
    params.set("guild_id", guildId);
    params.set("disable_guild_select", "true");
  }
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}
