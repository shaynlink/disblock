import type { Locale } from "../../../i18n/locales.ts";
import { formatLocale } from "../../../lib/plan.ts";
import type { AnalyticsRange, RunFigures, RunStep } from "../../../types.ts";

export const RANGES: ReadonlyArray<{ value: AnalyticsRange; days: number }> = [
  { value: "24h", days: 1 },
  { value: "7d", days: 7 },
  { value: "30d", days: 30 },
  { value: "90d", days: 90 },
];

const DEFAULT_RANGE: AnalyticsRange = "7d";

/** The range an address asks for, when it is one and the plan keeps that much history. */
export function rangeOf(requested: string | null, historyDays: number | null): AnalyticsRange {
  const range = RANGES.find(({ value }) => value === requested);
  return range && (historyDays === null || range.days <= historyDays) ? range.value : DEFAULT_RANGE;
}

/** `85` → "85 ms", `1240` → "1.2s", in the units of the language. */
export function formatDuration(ms: number, locale: Locale): string {
  const [value, unit, digits] =
    ms < 1000
      ? ([ms, "millisecond", 0] as const)
      : ms < 60_000
        ? ([ms / 1000, "second", 1] as const)
        : ([ms / 60_000, "minute", 1] as const);
  return new Intl.NumberFormat(formatLocale(locale), {
    style: "unit",
    unit,
    // English writes "secs" and "mins" otherwise.
    unitDisplay: unit === "millisecond" ? "short" : "narrow",
    maximumFractionDigits: digits,
  }).format(value);
}

/** The share of runs that failed, from 0 to 100. */
export function errorRate({ runs, failed }: Pick<RunFigures, "runs" | "failed">): number {
  return runs === 0 ? 0 : (failed / runs) * 100;
}

/** How much a figure moved, from -1 for all of it; `null` when there was nothing before. */
export function change(now: number | null, before: number | null): number | null {
  return now === null || before === null || before === 0 ? null : (now - before) / before;
}

/** `0.12` → "+12%", in the language's way. */
export function formatChange(ratio: number, locale: Locale): string {
  return new Intl.NumberFormat(formatLocale(locale), {
    style: "percent",
    maximumFractionDigits: 0,
    signDisplay: "exceptZero",
  }).format(ratio);
}

/** Round values from zero to at least `max`, for an axis of about `count` lines. */
export function axisTicks(max: number, count = 4): number[] {
  const rough = Math.max(max, 1) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, ([1, 2, 5, 10].find((base) => base * power >= rough) ?? 10) * power);
  const ticks = [0];
  while (ticks[ticks.length - 1] < max || ticks.length < 2) {
    ticks.push(step * ticks.length);
  }
  return ticks;
}

/** Indexes of about `count` evenly spaced labels, the first one included. */
export function labelIndexes(points: number, count: number): number[] {
  const every = Math.max(1, Math.ceil(points / Math.max(1, count)));
  return Array.from({ length: Math.ceil(points / every) }, (_, index) => index * every);
}

/** Runs of neighbouring values: a line breaks where a step has none. */
export function segments(values: ReadonlyArray<number | null>): number[][] {
  const found: number[][] = [];
  values.forEach((value, index) => {
    if (value === null) return;
    const last = found[found.length - 1];
    if (last && last[last.length - 1] === index - 1) last.push(index);
    else found.push([index]);
  });
  return found;
}

/** Where a step stands on its run's time line, in percent. */
export function stepSpan(step: RunStep, totalMs: number): { left: number; width: number } {
  const total = Math.max(totalMs, 1);
  const left = Math.min(100, (step.at_ms / total) * 100);
  return { left, width: Math.min(100 - left, (step.ms / total) * 100) };
}

/** How long a trace lasts: a run also saves variables, before its actions. */
export function traceLength(durationMs: number, steps: readonly RunStep[]): number {
  return Math.max(durationMs, ...steps.map((step) => step.at_ms + step.ms), 1);
}
