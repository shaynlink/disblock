import type {
  BotPresence,
  BotUsageStats,
  DailyUsagePoint,
  ExecutionEntry,
  Program,
  Trigger,
  TriggerUsageStat,
} from "../types.ts";
import type { Locale } from "../i18n/locales.ts";
import { triggerLabel } from "./preview.ts";
import { loggedTriggerName } from "./triggerNames.ts";
import { sayIn } from "../lib/say.ts";
import { autocompleteLabel } from "./autocomplete.ts";
import { calendarLabel } from "./calendar.ts";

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
  locale: Locale = "en",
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
    const hay =
      `${entry.trigger} ${loggedTriggerLabel(entry.trigger, locale)} ${entry.error ?? ""} ${entry.error_fr ?? ""} #${entry.id}`.toLowerCase();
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

export function serverTriggerLabel(trigger: Trigger): string {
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
      return `message contains "${trigger.pattern}"`;
    case "message_create":
      return "message created";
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
    case "channel_update":
      return "channel updated";
    case "channel_delete":
      return "channel deleted";
    case "role_create":
      return "role created";
    case "role_update":
      return "role updated";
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
    case "voice_join":
      return trigger.channel_id ? `voice join ${trigger.channel_id}` : "voice join";
    case "voice_leave":
      return trigger.channel_id ? `voice leave ${trigger.channel_id}` : "voice leave";
    case "voice_move":
      return trigger.channel_id ? `voice move ${trigger.channel_id}` : "voice move";
    case "button_click":
      return `button ${trigger.id}`;
    case "select_menu":
      return `select menu ${trigger.id}`;
    case "schedule":
      return `every ${trigger.interval} ${trigger.unit}`;
    case "at_time":
      return `at ${trigger.timestamp}`;
    case "calendar":
      return calendarLabel(trigger);
    case "rss_item":
      return `RSS item · ${trigger.url}`;
    case "custom_event":
      return `custom event ${trigger.name}`;
    case "autocomplete":
      return autocompleteLabel(trigger);
    case "on_error":
      return "failed run";
    case "webhook_received":
      return `webhook ${trigger.name}`;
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
      (trigger.type === "rss_item" && target === `rss item #${i + 1}`) ||
      normalizeLabel(serverTriggerLabel(trigger)) === target ||
      normalizeLabel(triggerLabel(trigger, "en")) === target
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

/** An execution's trigger as the logs name it, in the reader's language. */
export function loggedTriggerLabel(label: string, locale: Locale): string {
  return locale === "en" ? label : loggedTriggerName(label, locale, sayIn(locale));
}

/** Human-readable label for a configured Discord presence activity. */
export function formatPresenceActivity(presence: BotPresence, locale: Locale): string | null {
  const say = sayIn(locale);
  const text = presence.activity_text.trim();
  if (presence.activity_type === "none" || !text) {
    return null;
  }
  switch (presence.activity_type) {
    case "playing":
      return say("Playing {text}", "Joue à {text}", { text });
    case "listening":
      return say("Listening to {text}", "Écoute {text}", { text });
    case "watching":
      return say("Watching {text}", "Regarde {text}", { text });
    case "competing":
      return say("Competing in {text}", "Participe à {text}", { text });
    case "custom":
      return text;
  }
}

/** Aggregate daily series and per-trigger usage stats over a UTC window. */
export function computeUsageStatsFromEntries(
  entries: readonly ExecutionEntry[],
  days = 14,
  now = new Date(),
): BotUsageStats {
  const clampedDays = Math.min(30, Math.max(7, Math.round(days)));
  const utcToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayMs = 86_400_000;
  const startMs = utcToday.getTime() - (clampedDays - 1) * dayMs;

  const dayMap = new Map<
    string,
    { total: number; success: number; failed: number; durationSum: number }
  >();
  const triggerMap = new Map<string, { total: number; failed: number; durationSum: number }>();

  let totalRuns = 0;
  let successRuns = 0;
  let failedRuns = 0;
  let durationSum = 0;

  for (const entry of entries) {
    const ts = Date.parse(entry.created_at);
    if (!Number.isFinite(ts) || ts < startMs) {
      continue;
    }
    const dayKey = new Date(ts).toISOString().slice(0, 10);
    const ms = Math.max(0, entry.duration_ms);

    totalRuns += 1;
    durationSum += ms;
    if (entry.success) {
      successRuns += 1;
    } else {
      failedRuns += 1;
    }

    const dayBucket = dayMap.get(dayKey) ?? { total: 0, success: 0, failed: 0, durationSum: 0 };
    dayBucket.total += 1;
    dayBucket.success += entry.success ? 1 : 0;
    dayBucket.failed += entry.success ? 0 : 1;
    dayBucket.durationSum += ms;
    dayMap.set(dayKey, dayBucket);

    const trigBucket = triggerMap.get(entry.trigger) ?? { total: 0, failed: 0, durationSum: 0 };
    trigBucket.total += 1;
    trigBucket.failed += entry.success ? 0 : 1;
    trigBucket.durationSum += ms;
    triggerMap.set(entry.trigger, trigBucket);
  }

  const daily: DailyUsagePoint[] = [];
  for (let offset = 0; offset < clampedDays; offset += 1) {
    const dayKey = new Date(startMs + offset * dayMs).toISOString().slice(0, 10);
    const bucket = dayMap.get(dayKey);
    daily.push({
      day: dayKey,
      total_runs: bucket?.total ?? 0,
      success_runs: bucket?.success ?? 0,
      failed_runs: bucket?.failed ?? 0,
      avg_duration_ms:
        bucket && bucket.total > 0 ? Math.round(bucket.durationSum / bucket.total) : 0,
    });
  }

  const by_trigger: TriggerUsageStat[] = Array.from(triggerMap.entries())
    .map(([trigger, bucket]) => ({
      trigger,
      total_runs: bucket.total,
      failed_runs: bucket.failed,
      error_rate: bucket.total > 0 ? Math.round((bucket.failed / bucket.total) * 100) : 0,
      avg_duration_ms: bucket.total > 0 ? Math.round(bucket.durationSum / bucket.total) : 0,
    }))
    .sort((a, b) => b.total_runs - a.total_runs || a.trigger.localeCompare(b.trigger))
    .slice(0, 12);

  return {
    days: clampedDays,
    total_runs: totalRuns,
    success_runs: successRuns,
    failed_runs: failedRuns,
    error_rate: totalRuns > 0 ? Math.round((failedRuns / totalRuns) * 100) : 0,
    avg_duration_ms: totalRuns > 0 ? Math.round(durationSum / totalRuns) : 0,
    daily,
    by_trigger,
  };
}
