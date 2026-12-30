import type { Alert, Check, CheckResult, Occurrence } from "./types.ts";

const REMINDER_MS = 6 * 60 * 60 * 1000;
const FORGET_MS = 7 * 24 * 60 * 60 * 1000;
/** Runs a check may fail in a row before Slack hears that nobody is watching. */
const FAILURES_BEFORE_ALERT = 3;

interface OpenAlert {
  alert: Alert;
  runs: number;
  /** When Slack last heard about it; null while it waits for `after` runs. */
  notifiedAt: number | null;
}

export interface State {
  open: Record<string, OpenAlert>;
  /** Occurrences already announced, by when they were last reported. */
  seen: Record<string, number>;
  failures: Record<string, number>;
  lastSqlAt: number;
}

export type Message =
  | { kind: "opened" | "reminder" | "resolved"; alert: Alert }
  | { kind: "occurrence"; occurrence: Occurrence }
  | { kind: "started"; lines: string[] };

export type Outcome =
  | { check: Check; result: CheckResult | null }
  | { check: Check; error: string };

export function emptyState(): State {
  return { open: {}, seen: {}, failures: {}, lastSqlAt: 0 };
}

/**
 * Compares a run with what Slack already knows. On the very first run, past occurrences are
 * only remembered, and one message lists what each check measured.
 */
export function reconcile(
  previous: State | null,
  outcomes: Outcome[],
  now: number,
): { state: State; messages: Message[] } {
  const state = structuredClone(previous ?? emptyState());
  const messages: Message[] = [];
  const reported = new Map<string, Alert>();
  /** Checks whose silence about an alert proves nothing, as they did not run to the end. */
  const unknown = new Set<string>();
  /** "No longer watched" alerts of checks that had nothing to run this time. */
  const waiting = new Set<string>();
  const lines: string[] = [];

  for (const outcome of outcomes) {
    const { name, label, link } = outcome.check;
    if ("error" in outcome) {
      unknown.add(name);
      const failures = Math.min((state.failures[name] ?? 0) + 1, FAILURES_BEFORE_ALERT);
      state.failures[name] = failures;
      if (failures >= FAILURES_BEFORE_ALERT) {
        reported.set(`watch:${name}`, {
          key: `watch:${name}`,
          severity: "warning",
          title: `${label} n'est plus surveillé`,
          detail: `Le contrôle échoue : ${outcome.error}.`,
          link,
        });
      }
      lines.push(`${label} : contrôle impossible, ${outcome.error}`);
      continue;
    }
    if (outcome.result === null) {
      unknown.add(name);
      waiting.add(`watch:${name}`);
      lines.push(`${label} : en attente`);
      continue;
    }
    delete state.failures[name];
    lines.push(`${label} : ${outcome.result.summary}`);
    for (const alert of outcome.result.alerts) {
      reported.set(alert.key, alert);
    }
    for (const occurrence of outcome.result.occurrences ?? []) {
      if (!(occurrence.id in state.seen) && previous !== null) {
        messages.push({ kind: "occurrence", occurrence });
      }
      state.seen[occurrence.id] = refreshed(state.seen[occurrence.id], now);
    }
  }

  for (const alert of reported.values()) {
    const open = state.open[alert.key];
    const needed = alert.after ?? 1;
    const runs = Math.min((open?.runs ?? 0) + 1, needed);
    let notifiedAt = open?.notifiedAt ?? null;
    if (runs >= needed) {
      if (notifiedAt === null) {
        messages.push({ kind: "opened", alert });
        notifiedAt = now;
      } else if (alert.severity === "critical" && open?.alert.severity === "warning") {
        messages.push({ kind: "opened", alert });
        notifiedAt = now;
      } else if (alert.severity === "critical" && now - notifiedAt >= REMINDER_MS) {
        messages.push({ kind: "reminder", alert });
        notifiedAt = now;
      }
    }
    // Keep the values Slack was told, so that a moving number is not a state change.
    const known = open !== undefined && notifiedAt === open.notifiedAt ? open.alert : alert;
    state.open[alert.key] = { alert: known, runs, notifiedAt };
  }

  for (const [key, open] of Object.entries(state.open)) {
    const owner = key.slice(0, key.indexOf(":"));
    if (reported.has(key) || unknown.has(owner) || waiting.has(key)) {
      continue;
    }
    if (open.notifiedAt !== null) {
      messages.push({ kind: "resolved", alert: open.alert });
    }
    delete state.open[key];
  }

  for (const [id, at] of Object.entries(state.seen)) {
    if (now - at > FORGET_MS) {
      delete state.seen[id];
    }
  }
  if (previous === null) {
    messages.unshift({ kind: "started", lines });
  }
  return { state, messages };
}

/** Moves the date only once a day: KV's free plan allows a thousand writes a day. */
function refreshed(at: number | undefined, now: number): number {
  return at !== undefined && now - at < 24 * 60 * 60 * 1000 ? at : now;
}
