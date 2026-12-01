import type { BotIntents, Handler, Program, Subflow, Trigger } from "../types.ts";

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
    case "channel_delete":
    case "role_create":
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
      return "schedules";
  }
}

/** Format a compact, user-readable badge label for any trigger variant. */
export function formatTriggerLabel(trigger: Trigger): string {
  switch (trigger.type) {
    case "slash_command":
      return `/${trigger.name}`;
    case "slash_subcommand":
      return trigger.group
        ? `/${trigger.command} ${trigger.group} ${trigger.subcommand}`
        : `/${trigger.command} ${trigger.subcommand}`;
    case "user_command":
      return `user: ${trigger.name}`;
    case "message_command":
      return `msg: ${trigger.name}`;
    case "modal_submit":
      return `modal: ${trigger.id}`;
    case "button_click":
      return `button: ${trigger.id}`;
    case "select_menu":
      return `menu: ${trigger.id}`;
    case "message_contains":
      return `contains "${trigger.pattern}"`;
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
    case "channel_delete":
      return "channel delete";
    case "role_create":
      return "role create";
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
      case "message_edit":
        message_content = true;
        break;
      default:
        break;
    }
  }
  return { members, message_content };
}
