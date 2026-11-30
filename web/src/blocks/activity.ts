import type { ExecutionEntry, Program, Trigger } from "../types.ts";
import { triggerLabel } from "./preview.ts";

export type ExecutionStatusFilter = "all" | "success" | "failed";

export interface ExecutionStats {
  total: number;
  successCount: number;
  failedCount: number;
  successRate: number;
  avgDurationMs: number;
  p95DurationMs: number;
  distinctTriggers: string[];
}

export interface ExecutionFilterState {
  status: ExecutionStatusFilter;
  query: string;
  trigger: string;
}

/** Compute aggregate counts and latency metrics for an execution list. */
export function computeExecutionStats(entries: readonly ExecutionEntry[]): ExecutionStats {
  const total = entries.length;
  if (total === 0) {
    return {
      total: 0,
      successCount: 0,
      failedCount: 0,
      successRate: 0,
      avgDurationMs: 0,
      p95DurationMs: 0,
      distinctTriggers: [],
    };
  }

  let successCount = 0;
  let durationSum = 0;
  const durations: number[] = [];
  const triggerSet = new Set<string>();

  for (const entry of entries) {
    if (entry.success) {
      successCount += 1;
    }
    const ms = Math.max(0, entry.duration_ms);
    durationSum += ms;
    durations.push(ms);
    triggerSet.add(entry.trigger);
  }

  durations.sort((a, b) => a - b);
  const p95Index = Math.min(durations.length - 1, Math.ceil(durations.length * 0.95) - 1);

  return {
    total,
    successCount,
    failedCount: total - successCount,
    successRate: Math.round((successCount / total) * 100),
    avgDurationMs: Math.round(durationSum / total),
    p95DurationMs: durations[p95Index] ?? 0,
    distinctTriggers: Array.from(triggerSet).sort((a, b) => a.localeCompare(b)),
  };
}

/** Filter executions by outcome status, exact trigger name, and search query. */
export function filterExecutions(
  entries: readonly ExecutionEntry[],
  filter: ExecutionFilterState,
): ExecutionEntry[] {
  const query = filter.query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (filter.status === "success" && !entry.success) {
      return false;
    }
    if (filter.status === "failed" && entry.success) {
      return false;
    }
    if (filter.trigger !== "all" && entry.trigger !== filter.trigger) {
      return false;
    }
    if (!query) {
      return true;
    }
    const hay = `${entry.trigger} ${entry.error ?? ""} #${entry.id}`.toLowerCase();
    return hay.includes(query);
  });
}

function normalizeLabel(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[“”"']/g, "")
    .replace(/\s+/g, " ");
}

function serverTriggerLabel(trigger: Trigger): string {
  switch (trigger.type) {
    case "slash_command":
      return `/${trigger.name}`;
    case "slash_subcommand":
      return trigger.group
        ? `/${trigger.command} ${trigger.group} ${trigger.subcommand}`
        : `/${trigger.command} ${trigger.subcommand}`;
    case "user_command":
      return trigger.name;
    case "message_command":
      return trigger.name;
    case "modal_submit":
      return `modal ${trigger.id}`;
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
    case "message_contains":
      return `message containing "${trigger.pattern}"`;
    case "message_edit":
      return "message edited";
    case "message_delete":
      return "message deleted";
    case "reaction_add":
      return "reaction added";
    case "reaction_remove":
      return "reaction removed";
    case "thread_create":
      return "thread created";
    case "channel_create":
      return "channel created";
    case "channel_delete":
      return "channel deleted";
    case "role_create":
      return "role created";
    case "role_delete":
      return "role deleted";
    case "invite_create":
      return "invite created";
    case "invite_delete":
      return "invite deleted";
    case "guild_scheduled_event":
      return `scheduled event ${trigger.kind}`;
    case "audit_log_entry_create":
      return "audit log entry created";
    case "stage_instance_event":
      return `stage instance ${trigger.kind}`;
    case "webhooks_update":
      return "webhooks updated";
    case "guild_expressions_update":
      return `server ${trigger.kind} updated`;
    case "automod_execution":
      return trigger.rule_id ? `automod rule ${trigger.rule_id}` : "automod execution";
    case "poll_vote_add":
      return "poll vote added";
    case "poll_vote_remove":
      return "poll vote removed";
    case "voice_state_update":
      return "voice state update";
    case "button_click":
      return `button ${trigger.id}`;
    case "select_menu":
      return `select menu ${trigger.id}`;
    case "schedule":
      return `every ${trigger.interval} ${trigger.unit}`;
  }
}

/**
 * Find the handler index in `program` matching an execution log's `trigger` string.
 * Returns `null` when the handler no longer exists in the saved program.
 */
export function findHandlerIndexByTriggerLabel(
  program: Program,
  executionTrigger: string,
): number | null {
  const target = normalizeLabel(executionTrigger);
  if (!target || program.handlers.length === 0) {
    return null;
  }

  for (let i = 0; i < program.handlers.length; i += 1) {
    const trigger = program.handlers[i]!.trigger;
    if (
      normalizeLabel(serverTriggerLabel(trigger)) === target ||
      normalizeLabel(triggerLabel(trigger)) === target
    ) {
      return i;
    }
  }

  for (let i = 0; i < program.handlers.length; i += 1) {
    const label = normalizeLabel(serverTriggerLabel(program.handlers[i]!.trigger));
    if (label && (target.includes(label) || label.includes(target))) {
      return i;
    }
  }

  return null;
}
