import type { BotIntents, Handler, Program, Statement, Subflow, Trigger } from "../types.ts";
import { COMMAND_PERMISSION_LABELS } from "./simulate.ts";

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
    case "schedule":
    case "at_time":
    case "custom_event":
    case "webhook_received":
      return "schedules";
  }
}

/** Format a compact, user-readable badge label for any trigger variant. */
export function formatTriggerLabel(trigger: Trigger): string {
  const withPerm = (base: string, perm?: Trigger["type"] extends never ? never : string) =>
    perm && perm !== "everyone"
      ? `${base} [${COMMAND_PERMISSION_LABELS[perm as keyof typeof COMMAND_PERMISSION_LABELS] ?? perm}]`
      : base;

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
    case "custom_event":
      return `event: ${trigger.name}`;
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

function indexHandlers(handlers: Handler[]): Map<string, { label: string; signature: string }> {
  const counts = new Map<string, number>();
  const map = new Map<string, { label: string; signature: string }>();
  for (const handler of handlers) {
    const label = formatTriggerLabel(handler.trigger);
    const base = `${handler.trigger.type}:${label}`;
    const occ = counts.get(base) ?? 0;
    counts.set(base, occ + 1);
    map.set(`${base}#${occ}`, { label, signature: canonicalJson(handler) });
  }
  return map;
}

function indexSubflows(subflows: Subflow[] | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const subflow of subflows ?? []) {
    map.set(subflow.name, canonicalJson(subflow));
  }
  return map;
}

/** Compare a baseline program (e.g. saved version) against a target program (e.g. current workspace). */
export function diffPrograms(baseline: Program, target: Program): ProgramDiff {
  const baseHandlers = indexHandlers(baseline.handlers);
  const targetHandlers = indexHandlers(target.handlers);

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

  const baseSubflows = indexSubflows(baseline.subflows);
  const targetSubflows = indexSubflows(target.subflows);
  const addedSubflows: string[] = [];
  const modifiedSubflows: string[] = [];
  const removedSubflows: string[] = [];

  for (const [name, sig] of targetSubflows) {
    const prev = baseSubflows.get(name);
    if (prev === undefined) {
      addedSubflows.push(name);
    } else if (prev !== sig) {
      modifiedSubflows.push(name);
    } else {
      unchangedCount += 1;
    }
  }
  for (const name of baseSubflows.keys()) {
    if (!targetSubflows.has(name)) {
      removedSubflows.push(name);
    }
  }

  const hasChanges =
    addedHandlers.length > 0 ||
    modifiedHandlers.length > 0 ||
    removedHandlers.length > 0 ||
    addedSubflows.length > 0 ||
    modifiedSubflows.length > 0 ||
    removedSubflows.length > 0;

  return {
    addedHandlers,
    modifiedHandlers,
    removedHandlers,
    addedSubflows,
    modifiedSubflows,
    removedSubflows,
    unchangedCount,
    hasChanges,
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
  bitmask: string;
  extraLabels: string[];
}

const BASE_PERMISSIONS = (1n << 6n) | (1n << 10n) | (1n << 11n) | (1n << 16n) | (1n << 28n);

/** Compute the Discord OAuth2 permissions bitmask and human labels required by a program. */
export function programRequiredPermissions(program: Program): RequiredPermissions {
  let mask = BASE_PERMISSIONS;
  const extras = new Set<string>();

  const grant = (bit: bigint, label?: string) => {
    mask |= bit;
    if (label) {
      extras.add(label);
    }
  };

  for (const handler of program.handlers) {
    if (handler.trigger.type === "audit_log_entry_create") {
      grant(1n << 7n, "View Audit Log");
    }
  }

  const visitStatements = (stmts: Statement[]) => {
    for (const stmt of stmts) {
      switch (stmt.type) {
        case "reply":
        case "followup_interaction":
        case "send_message":
          if (stmt.embeds && stmt.embeds.length > 0) {
            grant(1n << 14n, "Embed Links");
          }
          if (stmt.attachments && stmt.attachments.length > 0) {
            grant(1n << 15n, "Attach Files");
          }
          break;
        case "transfer_message":
          grant(1n << 10n, "View Channel");
          grant(1n << 11n, "Send Messages");
          break;
        case "update_message":
          if (stmt.embeds && stmt.embeds.length > 0) {
            grant(1n << 14n, "Embed Links");
          }
          break;
        case "create_thread":
        case "create_thread_from_message":
        case "create_forum_post":
        case "join_thread":
        case "update_thread":
        case "add_thread_member":
        case "remove_thread_member":
          grant(1n << 34n, "Manage Threads");
          grant(1n << 38n, "Send Messages in Threads");
          break;
        case "delete_message":
        case "delete_message_by_id":
        case "bulk_delete_messages":
        case "pin_message":
        case "unpin_message":
        case "publish_message":
        case "clear_reactions":
        case "remove_user_reaction":
          grant(1n << 13n, "Manage Messages");
          break;
        case "create_channel":
        case "delete_channel":
        case "update_channel":
        case "set_channel_permission":
          grant(1n << 4n, "Manage Channels");
          break;
        case "kick":
          grant(1n << 1n, "Kick Members");
          break;
        case "ban":
        case "unban":
          grant(1n << 2n, "Ban Members");
          break;
        case "timeout":
        case "remove_timeout":
          grant(1n << 40n, "Moderate Members");
          break;
        case "set_nickname":
          grant(1n << 27n, "Manage Nicknames");
          break;
        case "create_role":
        case "update_role":
        case "set_role_position":
        case "delete_role":
        case "set_member_role":
          grant(1n << 28n, "Manage Roles");
          break;
        case "moderate_voice":
          if (stmt.action === "mute" || stmt.action === "unmute") {
            grant(1n << 22n, "Mute Members");
          } else if (stmt.action === "deafen" || stmt.action === "undeafen") {
            grant(1n << 23n, "Deafen Members");
          } else {
            grant(1n << 24n, "Move Members");
          }
          break;
        case "create_webhook":
        case "update_webhook":
        case "execute_webhook":
        case "delete_webhook":
          grant(1n << 29n, "Manage Webhooks");
          break;
        case "create_invite":
          grant(1n << 0n, "Create Invite");
          break;
        case "delete_invite":
        case "update_guild":
        case "update_guild_widget":
        case "update_guild_rules_channel":
        case "update_guild_public_updates_channel":
        case "update_guild_system_channel":
          grant(1n << 5n, "Manage Server");
          break;
        case "create_guild_sticker":
        case "update_guild_sticker":
        case "create_guild_emoji":
        case "delete_guild_emoji":
        case "update_guild_emoji":
        case "delete_guild_sticker":
          grant(1n << 30n, "Manage Expressions");
          break;
        case "create_scheduled_event":
        case "delete_scheduled_event":
          grant(1n << 33n, "Manage Events");
          break;
        case "create_stage_instance":
        case "update_stage_instance":
        case "delete_stage_instance":
          grant(1n << 4n, "Manage Channels");
          grant(1n << 22n, "Mute Members");
          grant(1n << 24n, "Move Members");
          break;
        case "create_automod_rule":
          grant(1n << 5n, "Manage Server");
          break;
        case "if":
          visitStatements(stmt.then);
          visitStatements(stmt.else);
          break;
        case "repeat":
        case "for_each":
          visitStatements(stmt.do);
          break;
        default:
          break;
      }
    }
  };

  for (const handler of program.handlers) {
    visitStatements(handler.actions);
  }
  for (const subflow of program.subflows ?? []) {
    visitStatements(subflow.actions);
  }

  return {
    bitmask: mask.toString(),
    extraLabels: [...extras].sort(),
  };
}
