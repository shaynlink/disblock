/** The analytics of the mock bot: made-up runs, and the server's answers computed from them. */
import type {
  AnalyticsRange,
  BotAnalytics,
  BotHealth,
  BotStatus,
  ExecutionEntry,
  RunFigures,
  RunLogEntry,
  RunPage,
  RunStep,
  RunTrace,
} from "./types.ts";

const PAGE_SIZE = 50;
const RUNS = 900;
const HOUR_MS = 3_600_000;
const LOG_KINDS = ["debug_log", "trace_branch", "measure_duration"];

const RANGES: Record<AnalyticsRange, { points: number; stepMs: number }> = {
  "24h": { points: 24, stepMs: HOUR_MS },
  "7d": { points: 28, stepMs: 6 * HOUR_MS },
  "30d": { points: 30, stepMs: 24 * HOUR_MS },
  "90d": { points: 90, stepMs: 24 * HOUR_MS },
};

/** The same numbers at each load, so screens can be compared. */
function randomizer(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

const REFUSED = {
  error: "could not add the role: Missing Permissions (HTTP 403)",
  error_fr: "impossible de donner le rôle : Missing Permissions (HTTP 403)",
};
const TIMED_OUT = {
  error: "action timed out after 3 seconds",
  error_fr: "l'action a dépassé 3 secondes",
};

/** The steps of a run, one after the other but for those another one holds. */
function stepsOf(kind: number, random: () => number, failed: boolean): RunStep[] {
  const took = (base: number) => Math.round(base * (0.6 + random()));
  if (kind === 0) {
    const reply = took(90);
    return [{ kind: "reply", at_ms: 1, ms: reply }];
  }
  if (kind === 1) {
    const channel = took(210);
    const message = took(110);
    return [
      { kind: "trace_branch", at_ms: 1, ms: 0, detail: "new ticket" },
      { kind: "measure_duration", at_ms: 1, ms: channel + message, detail: "open ticket" },
      { kind: "create_channel", depth: 1, at_ms: 1, ms: channel },
      { kind: "send_message", depth: 1, at_ms: 1 + channel, ms: message },
      { kind: "increment_metric", at_ms: 1 + channel + message, ms: 3, detail: "tickets +1" },
      { kind: "reply", at_ms: 4 + channel + message, ms: took(80) },
    ];
  }
  if (kind === 2) {
    const role = took(120);
    const steps: RunStep[] = [
      { kind: "add_role", at_ms: 2, ms: role, failed: failed || undefined },
    ];
    if (!failed) steps.push({ kind: "send_message", at_ms: 2 + role, ms: took(100) });
    return steps;
  }
  const request = failed ? 3000 : took(640);
  const steps: RunStep[] = [
    { kind: "action_timeout", at_ms: 1, ms: request, failed: failed || undefined },
    {
      kind: "http_request",
      depth: 1,
      at_ms: 1,
      ms: request,
      failed: failed || undefined,
      detail: "api.example.com",
    },
  ];
  if (!failed) {
    steps.push(
      { kind: "debug_log", at_ms: 1 + request, ms: 0, detail: "stock=42" },
      { kind: "send_message", at_ms: 1 + request, ms: took(100) },
    );
  }
  return steps;
}

const TRIGGERS = ["/hello", "/ticket", "member join", "every 1 hour"];

/** When the page was opened: its runs stay in place while it is. */
const OPENED_AT = Date.now();

function madeUpRuns(now: number, firstId: number): RunTrace[] {
  const random = randomizer(20_261_230);
  let at = now;
  return Array.from({ length: RUNS }, (_, index) => {
    at -= random() * random() * 3 * HOUR_MS;
    const pick = random();
    const kind = pick < 0.45 ? 0 : pick < 0.7 ? 1 : pick < 0.88 ? 2 : 3;
    const error = random() < 0.06 ? (kind === 2 ? REFUSED : kind === 3 ? TIMED_OUT : null) : null;
    const steps = stepsOf(kind, random, error !== null);
    return {
      id: firstId + RUNS - index,
      trigger: TRIGGERS[kind],
      success: error === null,
      error: error?.error ?? null,
      error_fr: error?.error_fr ?? null,
      duration_ms: Math.max(...steps.map((step) => step.at_ms + step.ms)) + 2,
      created_at: new Date(at).toISOString(),
      steps,
    };
  });
}

function percentile(sorted: readonly number[], share: number): number | null {
  if (sorted.length === 0) return null;
  const rank = (sorted.length - 1) * share;
  const below = sorted[Math.floor(rank)];
  return below + (sorted[Math.ceil(rank)] - below) * (rank % 1);
}

function figures(runs: readonly ExecutionEntry[]): RunFigures {
  const durations = runs.map((run) => run.duration_ms).sort((a, b) => a - b);
  return {
    runs: runs.length,
    failed: runs.filter((run) => !run.success).length,
    p50_ms: percentile(durations, 0.5),
    p95_ms: percentile(durations, 0.95),
    p99_ms: percentile(durations, 0.99),
  };
}

function grouped<T>(items: readonly T[], key: (item: T) => string): Array<[string, T[]]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return [...groups];
}

function overview(
  runs: readonly RunTrace[],
  range: AnalyticsRange,
  now: number,
  historyDays: number,
): BotAnalytics {
  const { points, stepMs } = RANGES[range];
  const start = Math.floor(now / stepMs) * stepMs - (points - 1) * stepMs;
  const span = points * stepMs;
  const time = (run: ExecutionEntry) => new Date(run.created_at).getTime();
  const inside = runs.filter((run) => time(run) >= start);
  const before = runs.filter((run) => time(run) >= start - span && time(run) < now - span);
  const steps = inside
    .flatMap((run) => run.steps ?? [])
    .filter((step) => step.kind !== "debug_log" && step.kind !== "trace_branch");
  return {
    step_seconds: stepMs / 1000,
    totals: figures(inside),
    previous: start - span < now - historyDays * 24 * HOUR_MS ? null : figures(before),
    series: Array.from({ length: points }, (_, index) => {
      const from = start + index * stepMs;
      return {
        at: new Date(from).toISOString(),
        ...figures(inside.filter((run) => time(run) >= from && time(run) < from + stepMs)),
      };
    }),
    triggers: grouped(inside, (run) => run.trigger)
      .map(([trigger, group]) => ({ trigger, ...figures(group) }))
      .sort((a, b) => b.runs - a.runs)
      .slice(0, 10),
    errors: grouped(
      inside.filter((run) => run.error !== null),
      (run) => run.error ?? "",
    )
      .map(([error, group]) => ({
        error,
        error_fr: group[0].error_fr,
        count: group.length,
        last_seen: group[0].created_at,
      }))
      .sort((a, b) => b.count - a.count),
    actions: grouped(steps, (step) => step.kind)
      .map(([kind, group]) => ({
        kind,
        count: group.length,
        failed: group.filter((step) => step.failed).length,
        p95_ms:
          percentile(
            group.map((step) => step.ms).sort((a, b) => a - b),
            0.95,
          ) ?? 0,
      }))
      .sort((a, b) => b.p95_ms - a.p95_ms)
      .slice(0, 10),
    counters: [{ name: "tickets", value: 1284, updated_at: new Date(now).toISOString() }],
  };
}

function pageOf<T extends { id: number }>(items: readonly T[], before: string | null): RunPage<T> {
  const from = before === null ? 0 : items.findIndex((item) => item.id === Number(before)) + 1;
  return { items: items.slice(from, from + PAGE_SIZE), more: items.length > from + PAGE_SIZE };
}

/** An address under `/bots/:id/analytics`, as the server answers it. */
export function analyticsAnswer(
  /** What follows `analytics`, such as `/runs?status=failed`. */
  address: string,
  known: readonly ExecutionEntry[],
  bot: { status: BotStatus; token_rejected: boolean; historyDays: number },
): BotAnalytics | BotHealth | RunPage<ExecutionEntry> | RunPage<RunLogEntry> | RunTrace {
  const [path, search = ""] = address.split("?");
  const query = new URLSearchParams(search);
  const now = Date.now();
  // The test environment has only just been tried.
  const everything = madeUpRuns(OPENED_AT, Math.max(...known.map((run) => run.id)));
  const runs = query.get("environment") === "test" ? everything.slice(0, 12) : everything;
  const text = (query.get("q") ?? "").toLowerCase();
  const holds = (...parts: Array<string | null | undefined>) =>
    parts.some((part) => part?.toLowerCase().includes(text));

  if (path === "/health") {
    const lastHour = runs.filter((run) => now - new Date(run.created_at).getTime() < HOUR_MS);
    const online = bot.status === "online";
    return {
      status: bot.status,
      status_detail: null,
      status_detail_fr: null,
      token_rejected: bot.token_rejected,
      deployed_version: 2,
      gateway_connections: online ? 1 : 0,
      gateway_event_at: online ? new Date(now - 4000).toISOString() : null,
      last_run_at: runs[0].created_at,
      last_failure_at: runs.find((run) => !run.success)?.created_at ?? null,
      hour_runs: lastHour.length,
      hour_failed: lastHour.filter((run) => !run.success).length,
      pending_tasks: 3,
    };
  }
  if (path === "/runs") {
    const status = query.get("status") ?? "all";
    const found: ExecutionEntry[] = runs
      .filter((run) => status === "all" || run.success === (status === "success"))
      .filter((run) => holds(run.trigger, run.error, run.error_fr));
    if (query.get("sort") === "slowest") {
      found.sort((a, b) => b.duration_ms - a.duration_ms || b.id - a.id);
    }
    return pageOf(found, query.get("before"));
  }
  if (path === "/logs") {
    const found = runs
      .map(({ steps, ...run }) => ({
        ...run,
        lines: (steps ?? []).filter((step) => LOG_KINDS.includes(step.kind)),
      }))
      .filter((run) => !run.success || (run.lines.length > 0 && query.get("errors") !== "true"))
      .filter((run) =>
        holds(run.trigger, run.error, run.error_fr, ...run.lines.map((line) => line.detail)),
      );
    return pageOf(found, query.get("before"));
  }
  if (path.startsWith("/runs/")) {
    const run = runs.find(({ id }) => id === Number(path.slice("/runs/".length)));
    if (!run) throw new Error("not found");
    return run;
  }
  const range = query.get("range") as AnalyticsRange | null;
  return overview(runs, range && range in RANGES ? range : "7d", now, bot.historyDays);
}
