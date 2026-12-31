import type { ProgramCanvas } from "../canvas/canvas.ts";
import type {
  BotIntents,
  CommandPermission,
  Handler,
  Program,
  Statement,
  Subflow,
  Trigger,
} from "../types.ts";
import type { Locale } from "../i18n/locales.ts";
import { messageMediaIds } from "./messageMedia.ts";
import { nestedStatements } from "./nestedStatements.ts";
import { commandPermissionLabel } from "./simulate.ts";
import { triggerName } from "./triggerNames.ts";
import { sayIn } from "../lib/say.ts";
import {
  DISBLOCK_BOT_PERMISSIONS,
  type PermissionKey,
  fromBitfield,
  permissionValue,
} from "../discord/permissions.ts";
import { autocompleteCommand } from "./autocomplete.ts";
import { calendarLabel } from "./calendar.ts";

export type TriggerCategory =
  | "commands"
  | "interactions"
  | "messages"
  | "members"
  | "server"
  | "schedules";

/** Classify any Discord or schedule trigger into its overview summary bucket. */
export function categorizeTrigger(trigger: Trigger): TriggerCategory {
  switch (trigger.type) {
    case "slash_command":
    case "slash_subcommand":
    case "user_command":
    case "message_command":
    case "autocomplete":
      return "commands";
    case "button_click":
    case "select_menu":
    case "modal_submit":
      return "interactions";
    case "message_contains":
    case "message_create":
    case "message_edit":
    case "message_delete":
    case "reaction_add":
    case "reaction_remove":
    case "poll_vote_add":
    case "poll_vote_remove":
      return "messages";
    case "member_join":
    case "member_leave":
    case "member_update":
    case "member_ban":
    case "member_unban":
    case "voice_state_update":
    case "voice_join":
    case "voice_leave":
    case "voice_move":
      return "members";
    case "thread_create":
    case "channel_create":
    case "channel_update":
    case "channel_delete":
    case "role_create":
    case "role_update":
    case "role_delete":
    case "invite_create":
    case "invite_delete":
    case "guild_scheduled_event":
    case "audit_log_entry_create":
    case "stage_instance_event":
    case "webhooks_update":
    case "guild_expressions_update":
    case "automod_execution":
      return "server";
    case "rss_item":
    case "schedule":
    case "at_time":
    case "calendar":
    case "custom_event":
    case "on_error":
    case "webhook_received":
      return "schedules";
  }
}

/** Format a compact, user-readable badge label for any trigger variant. */
export function formatTriggerLabel(trigger: Trigger, locale: Locale): string {
  const withPerm = (base: string, perm?: Trigger["type"] extends never ? never : string) =>
    perm && perm !== "everyone"
      ? `${base} [${commandPermissionLabel(perm as CommandPermission, locale)}]`
      : base;

  if (locale !== "en") {
    return withPerm(
      triggerName(trigger, locale, sayIn(locale)),
      "default_permission" in trigger ? trigger.default_permission : undefined,
    );
  }
  switch (trigger.type) {
    case "slash_command":
      return withPerm(`/${trigger.name}`, trigger.default_permission);
    case "slash_subcommand":
      return trigger.group
        ? `/${trigger.command} ${trigger.group} ${trigger.subcommand}`
        : `/${trigger.command} ${trigger.subcommand}`;
    case "user_command":
      return withPerm(`user: ${trigger.name}`, trigger.default_permission);
    case "message_command":
      return withPerm(`msg: ${trigger.name}`, trigger.default_permission);
    case "modal_submit":
      return `modal: ${trigger.id}`;
    case "button_click":
      return `button: ${trigger.id}`;
    case "select_menu":
      return `menu: ${trigger.id}`;
    case "message_contains":
      return `contains "${trigger.pattern}"`;
    case "message_create":
      return "message create";
    case "message_edit":
      return "message edit";
    case "message_delete":
      return "message delete";
    case "reaction_add":
      return trigger.emoji ? `reaction + ${trigger.emoji}` : "reaction +";
    case "reaction_remove":
      return trigger.emoji ? `reaction - ${trigger.emoji}` : "reaction -";
    case "poll_vote_add":
      return "poll vote +";
    case "poll_vote_remove":
      return "poll vote -";
    case "member_join":
      return "member join";
    case "member_leave":
      return "member leave";
    case "member_update":
      return "member update";
    case "member_ban":
      return "member ban";
    case "member_unban":
      return "member unban";
    case "voice_state_update":
      return "voice update";
    case "voice_join":
      return trigger.channel_id ? `voice join ${trigger.channel_id}` : "voice join";
    case "voice_leave":
      return trigger.channel_id ? `voice leave ${trigger.channel_id}` : "voice leave";
    case "voice_move":
      return trigger.channel_id ? `voice switch ${trigger.channel_id}` : "voice switch";
    case "thread_create":
      return "thread create";
    case "channel_create":
      return "channel create";
    case "channel_update":
      return "channel update";
    case "channel_delete":
      return "channel delete";
    case "role_create":
      return "role create";
    case "role_update":
      return "role update";
    case "role_delete":
      return "role delete";
    case "invite_create":
      return "invite create";
    case "invite_delete":
      return "invite delete";
    case "guild_scheduled_event":
      return `event: ${trigger.kind}`;
    case "audit_log_entry_create":
      return "audit log";
    case "stage_instance_event":
      return `stage: ${trigger.kind}`;
    case "webhooks_update":
      return "webhooks update";
    case "guild_expressions_update":
      return `expressions: ${trigger.kind}`;
    case "automod_execution":
      return trigger.rule_id ? `automod (${trigger.rule_id})` : "automod";
    case "schedule":
      return `every ${trigger.interval} ${trigger.unit}`;
    case "at_time":
      return `at ${trigger.timestamp}`;
    case "calendar":
      return calendarLabel(trigger);
    case "rss_item":
      return `RSS item · ${trigger.url}`;
    case "custom_event":
      return `event: ${trigger.name}`;
    case "autocomplete":
      return `suggestions: ${autocompleteCommand(trigger)} ${trigger.option}`;
    case "on_error":
      return "failed run";
    case "webhook_received":
      return `webhook: ${trigger.name}`;
  }
}

export interface ProgramDiff {
  addedHandlers: string[];
  modifiedHandlers: string[];
  removedHandlers: string[];
  addedSubflows: string[];
  modifiedSubflows: string[];
  removedSubflows: string[];
  addedCanvases: string[];
  modifiedCanvases: string[];
  removedCanvases: string[];
  unchangedCount: number;
  hasChanges: boolean;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entryValue]) => entryValue !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

function indexHandlers(
  handlers: Handler[],
  locale: Locale,
): Map<string, { label: string; signature: string }> {
  const counts = new Map<string, number>();
  const map = new Map<string, { label: string; signature: string }>();
  for (const handler of handlers) {
    const label = formatTriggerLabel(handler.trigger, locale);
    const base = `${handler.trigger.type}:${label}`;
    const occ = counts.get(base) ?? 0;
    counts.set(base, occ + 1);
    map.set(`${base}#${occ}`, { label, signature: canonicalJson(handler) });
  }
  return map;
}

interface NameChanges {
  added: string[];
  modified: string[];
  removed: string[];
  unchanged: number;
}

/** Compares the parts of two programs that go by a name. */
function compareByName(
  baseline: readonly (Subflow | ProgramCanvas)[] = [],
  target: readonly (Subflow | ProgramCanvas)[] = [],
): NameChanges {
  const signatures = new Map(baseline.map((part) => [part.name, canonicalJson(part)]));
  const names = new Set(target.map((part) => part.name));
  const changes: NameChanges = {
    added: [],
    modified: [],
    removed: [...signatures.keys()].filter((name) => !names.has(name)),
    unchanged: 0,
  };
  for (const part of target) {
    const before = signatures.get(part.name);
    if (before === undefined) {
      changes.added.push(part.name);
    } else if (before !== canonicalJson(part)) {
      changes.modified.push(part.name);
    } else {
      changes.unchanged += 1;
    }
  }
  return changes;
}

/** Compare a baseline program (e.g. saved version) against a target program (e.g. current workspace). */
export function diffPrograms(baseline: Program, target: Program, locale: Locale): ProgramDiff {
  const baseHandlers = indexHandlers(baseline.handlers, locale);
  const targetHandlers = indexHandlers(target.handlers, locale);

  const addedHandlers: string[] = [];
  const modifiedHandlers: string[] = [];
  const removedHandlers: string[] = [];
  let unchangedCount = 0;

  for (const [key, entry] of targetHandlers) {
    const prev = baseHandlers.get(key);
    if (!prev) {
      addedHandlers.push(entry.label);
    } else if (prev.signature !== entry.signature) {
      modifiedHandlers.push(entry.label);
    } else {
      unchangedCount += 1;
    }
  }
  for (const [key, entry] of baseHandlers) {
    if (!targetHandlers.has(key)) {
      removedHandlers.push(entry.label);
    }
  }

  const subflows = compareByName(baseline.subflows, target.subflows);
  const canvases = compareByName(baseline.canvases, target.canvases);
  const changes = {
    addedHandlers,
    modifiedHandlers,
    removedHandlers,
    addedSubflows: subflows.added,
    modifiedSubflows: subflows.modified,
    removedSubflows: subflows.removed,
    addedCanvases: canvases.added,
    modifiedCanvases: canvases.modified,
    removedCanvases: canvases.removed,
  };
  return {
    ...changes,
    unchangedCount: unchangedCount + subflows.unchanged + canvases.unchanged,
    hasChanges: Object.values(changes).some((names) => names.length > 0),
  };
}

/** Detect which privileged Discord Gateway intents a compiled program requires. */
export function programRequiredIntents(program: Program): BotIntents {
  let members = false;
  let message_content = false;
  for (const handler of program.handlers) {
    switch (handler.trigger.type) {
      case "member_join":
      case "member_leave":
      case "member_update":
        members = true;
        break;
      case "message_contains":
      case "message_create":
      case "message_edit":
        message_content = true;
        break;
      default:
        break;
    }
  }
  return { members, message_content };
}

export interface RequiredPermissions {
  bitmask: bigint;
  /** The permissions the program needs beyond `DISBLOCK_BOT_PERMISSIONS`, in Discord's order. */
  extra: PermissionKey[];
}

/** Compute the Discord OAuth2 permissions a program needs. */
export function programRequiredPermissions(program: Program): RequiredPermissions {
  let mask = DISBLOCK_BOT_PERMISSIONS;
  let extra = 0n;

  const grant = (key: PermissionKey) => {
    const value = permissionValue(key);
    mask |= value;
    extra |= value;
  };

  for (const handler of program.handlers) {
    if (handler.trigger.type === "audit_log_entry_create") {
      grant("VIEW_AUDIT_LOG");
    }
  }

  const visitStatements = (stmts: Statement[]) => {
    for (const stmt of stmts) {
      switch (stmt.type) {
        case "reply":
        case "followup_interaction":
        case "send_message":
          if (stmt.embeds && stmt.embeds.length > 0) {
            grant("EMBED_LINKS");
          }
          if (stmt.attachments?.length || messageMediaIds(stmt).size > 0) {
            grant("ATTACH_FILES");
          }
          break;
        case "transfer_message":
          grant("VIEW_CHANNEL");
          grant("SEND_MESSAGES");
          break;
        case "update_message":
          if (stmt.embeds && stmt.embeds.length > 0) {
            grant("EMBED_LINKS");
          }
          if (messageMediaIds(stmt).size > 0) {
            grant("ATTACH_FILES");
          }
          break;
        case "create_thread":
        case "create_thread_from_message":
        case "create_forum_post":
        case "join_thread":
        case "update_thread":
        case "add_thread_member":
        case "remove_thread_member":
          grant("MANAGE_THREADS");
          grant("SEND_MESSAGES_IN_THREADS");
          break;
        case "delete_message":
        case "delete_message_by_id":
        case "bulk_delete_messages":
        case "pin_message":
        case "unpin_message":
        case "publish_message":
        case "clear_reactions":
        case "remove_user_reaction":
          grant("MANAGE_MESSAGES");
          break;
        case "create_channel":
        case "delete_channel":
        case "update_channel":
        case "set_channel_permission":
          grant("MANAGE_CHANNELS");
          break;
        case "create_temporary_voice":
          grant("MANAGE_CHANNELS");
          grant("CONNECT");
          grant("MOVE_MEMBERS");
          break;
        case "kick":
          grant("KICK_MEMBERS");
          break;
        case "ban":
        case "unban":
          grant("BAN_MEMBERS");
          break;
        case "timeout":
        case "remove_timeout":
          grant("MODERATE_MEMBERS");
          break;
        case "set_nickname":
          grant("MANAGE_NICKNAMES");
          break;
        case "create_role":
        case "update_role":
        case "set_role_position":
        case "delete_role":
        case "set_member_role":
          grant("MANAGE_ROLES");
          break;
        case "moderate_voice":
          if (stmt.action === "mute" || stmt.action === "unmute") {
            grant("MUTE_MEMBERS");
          } else if (stmt.action === "deafen" || stmt.action === "undeafen") {
            grant("DEAFEN_MEMBERS");
          } else {
            grant("MOVE_MEMBERS");
          }
          break;
        case "create_webhook":
        case "update_webhook":
        case "execute_webhook":
        case "delete_webhook":
          grant("MANAGE_WEBHOOKS");
          break;
        case "create_invite":
          grant("CREATE_INSTANT_INVITE");
          break;
        case "delete_invite":
        case "update_guild":
        case "update_guild_widget":
        case "update_guild_rules_channel":
        case "update_guild_public_updates_channel":
        case "update_guild_system_channel":
          grant("MANAGE_GUILD");
          break;
        case "create_guild_sticker":
        case "update_guild_sticker":
        case "create_guild_emoji":
        case "delete_guild_emoji":
        case "update_guild_emoji":
        case "delete_guild_sticker":
          grant("MANAGE_GUILD_EXPRESSIONS");
          break;
        case "create_scheduled_event":
        case "delete_scheduled_event":
          grant("MANAGE_EVENTS");
          break;
        case "create_stage_instance":
        case "update_stage_instance":
        case "delete_stage_instance":
          grant("MANAGE_CHANNELS");
          grant("MUTE_MEMBERS");
          grant("MOVE_MEMBERS");
          break;
        case "create_automod_rule":
          grant("MANAGE_GUILD");
          break;
        case "paginate":
          grant("EMBED_LINKS");
          break;
        default:
          break;
      }
      nestedStatements(stmt).forEach(visitStatements);
    }
  };

  for (const handler of program.handlers) {
    visitStatements(handler.actions);
  }
  for (const subflow of program.subflows ?? []) {
    visitStatements(subflow.actions);
  }

  return { bitmask: mask, extra: fromBitfield(extra) };
}
