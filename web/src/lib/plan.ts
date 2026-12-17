import { LOCALE_META, type Locale } from "../i18n/locales.ts";
import { PLAN_GRID, gridLimits } from "../data/planGrid.ts";
import type { BillingStatus, Plan, PlanLimits } from "../api.ts";
import type { AppCopy } from "./i18nCopy.ts";

/** Whether the bot is on Free; `false` until its plan is known. */
export function isFreePlan(billing: BillingStatus | null): boolean {
  return billing?.plan === "free";
}

/** Whether `plan` leaves out events and schedules; `false` until it is known. */
export function lacksGateway(plan: Plan | null): boolean {
  return plan !== null && !gridLimits(plan).gateway;
}

/**
 * The end of the bot's gateway grace: a bot created before plans keeps its
 * gateway events until then. `null` once it has passed, or when the plan
 * includes them.
 */
export function gatewayGraceEnd(billing: BillingStatus | null, now: Date): Date | null {
  if (!billing?.gateway_grace_until || billing.limits.gateway) {
    return null;
  }
  const end = new Date(billing.gateway_grace_until);
  return end > now ? end : null;
}

/**
 * Whether the bot can save gateway triggers now: its plan includes them, or it
 * is within its grace. `true` until the plan is known, since the server decides anyway.
 */
export function allowsGateway(billing: BillingStatus | null, now: Date): boolean {
  return billing === null || billing.limits.gateway || gatewayGraceEnd(billing, now) !== null;
}

/**
 * Whether the bot is out of runs and may not buy more: another block of
 * executions would pass the monthly credit cap its owner set.
 */
export function creditCapReached(billing: BillingStatus): boolean {
  const cap = billing.monthly_credit_cap_cents;
  return (
    cap !== null &&
    billing.executions_this_month >= billing.limits.monthly_executions + billing.extra_executions &&
    billing.credits_spent_cents + PLAN_GRID.credits.block_cents > cap
  );
}

/** `"2.50"` or `"2,50"` → 250 cents; `null` when the server would refuse that cap. */
export function parseCreditCap(euros: string): number | null {
  const value = euros.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(value)) {
    return null;
  }
  const cents = Math.round(Number(value) * 100);
  const { block_cents: step, max_cap_cents: max } = PLAN_GRID.credits;
  return cents <= max && cents % step === 0 ? cents : null;
}

/** The bot's server count and its plan's cap, when it is over that cap. */
export function serverLimitExceeded(
  billing: BillingStatus | null,
): { servers: number; limit: number } | null {
  const servers = billing?.approximate_guild_count;
  const limit = billing?.limits.max_guilds;
  if (servers == null || limit == null || servers <= limit) {
    return null;
  }
  return { servers, limit };
}

/** The formatting locale of dates and numbers: British English keeps Discord's day-first dates. */
export function formatLocale(locale: Locale): string {
  return LOCALE_META[locale].intl;
}

/** `600` → "€6" in English, "6 €" in French; cents only when there are some. */
export function formatEuros(cents: number, locale: Locale): string {
  return new Intl.NumberFormat(formatLocale(locale), {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

/** `25000` → "25,000" in English, "25 000" in French. */
export function formatCount(count: number, locale: Locale): string {
  return new Intl.NumberFormat(formatLocale(locale)).format(count);
}

/** `33.5` → "33.5%" in English, "33,5 %" in French. */
export function formatPercent(percent: number, locale: Locale): string {
  return new Intl.NumberFormat(formatLocale(locale), {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(percent / 100);
}

/** `2026-12-04` → "4 Dec" in English, "4 déc." in French. */
export function formatUtcDay(isoDay: string, locale: Locale): string {
  return new Intl.DateTimeFormat(formatLocale(locale), {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${isoDay}T00:00:00Z`));
}

const BYTE_UNITS = ["kilobyte", "megabyte", "gigabyte"] as const;

/** `20000000` → "20 MB" in English, "20 Mo" in French. */
export function formatBytes(bytes: number, locale: Locale): string {
  const power = bytes >= 1e9 ? 3 : bytes >= 1e6 ? 2 : 1;
  const amount = bytes / 1_000 ** power;
  return new Intl.NumberFormat(formatLocale(locale), {
    style: "unit",
    unit: BYTE_UNITS[power - 1],
    maximumFractionDigits: amount < 10 ? 1 : 0,
  }).format(amount);
}

/** The images a plan's bot lets its account keep, as the plan cards and the pricing page say. */
export function cloudSpace({ cloud, price_month_cents }: PlanLimits, locale: Locale): string {
  const space = formatBytes(cloud.bytes, locale);
  return price_month_cents === 0 ? space : `+ ${space}`;
}

/** What a plan includes, as the plan cards list it. */
export function planFeatures(limits: PlanLimits, copy: AppCopy, locale: Locale): string[] {
  const features = copy.billing.features;
  const count = (value: number) => formatCount(value, locale);
  return [
    features.runs(count(limits.monthly_executions)),
    limits.gateway ? features.gateway : features.interactionsOnly,
    limits.max_guilds == null
      ? features.unlimitedServers
      : features.servers(count(limits.max_guilds)),
    limits.saved_variables == null
      ? features.unlimitedVariables
      : features.variables(count(limits.saved_variables)),
    features.history(count(limits.history_days)),
    limits.versions == null
      ? features.unlimitedVersions
      : features.versions(count(limits.versions)),
    features.cloud(cloudSpace(limits, locale)),
    ...(limits.presence ? [features.presence] : []),
    ...(limits.watermark ? [] : [features.noWatermark]),
    limits.outgoing_webhooks === 1
      ? features.outgoingWebhook
      : features.outgoingWebhooks(count(limits.outgoing_webhooks)),
    ...(limits.priority_support ? [features.prioritySupport] : []),
  ];
}
