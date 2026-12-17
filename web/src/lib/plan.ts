import type { BillingStatus, PlanLimits } from "../api.ts";
import type { AppCopy, AppLocale } from "./i18nCopy.ts";

/** Whether the bot is on Free; `false` until its plan is known. */
export function isFreePlan(billing: BillingStatus | null): boolean {
  return billing?.plan === "free";
}

/**
 * The end of the bot's gateway grace: a Free bot created before plans keeps
 * its gateway events until then. `null` once it has passed, or for a paid bot.
 */
export function gatewayGraceEnd(billing: BillingStatus | null, now: Date): Date | null {
  if (!isFreePlan(billing) || !billing?.gateway_grace_until) {
    return null;
  }
  const end = new Date(billing.gateway_grace_until);
  return end > now ? end : null;
}

/**
 * Whether the bot can save gateway triggers now: a paid plan, or Free within
 * its grace. `true` until the plan is known, since the server decides anyway.
 */
export function allowsGateway(billing: BillingStatus | null, now: Date): boolean {
  return !isFreePlan(billing) || gatewayGraceEnd(billing, now) !== null;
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

function numberLocale(locale: AppLocale): string {
  return locale === "fr" ? "fr-FR" : "en-GB";
}

/** `600` → "€6" in English, "6 €" in French; cents only when there are some. */
export function formatEuros(cents: number, locale: AppLocale): string {
  return new Intl.NumberFormat(numberLocale(locale), {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

/** `25000` → "25,000" in English, "25 000" in French. */
export function formatCount(count: number, locale: AppLocale): string {
  return new Intl.NumberFormat(numberLocale(locale)).format(count);
}

const BYTE_UNITS = ["kilobyte", "megabyte", "gigabyte"] as const;

/** `20000000` → "20 MB" in English, "20 Mo" in French. */
export function formatBytes(bytes: number, locale: AppLocale): string {
  const power = bytes >= 1e9 ? 3 : bytes >= 1e6 ? 2 : 1;
  const amount = bytes / 1_000 ** power;
  return new Intl.NumberFormat(numberLocale(locale), {
    style: "unit",
    unit: BYTE_UNITS[power - 1],
    maximumFractionDigits: amount < 10 ? 1 : 0,
  }).format(amount);
}

/** The images a plan's bot lets its account keep, as the plan cards and the pricing page say. */
export function cloudSpace({ cloud, price_month_cents }: PlanLimits, locale: AppLocale): string {
  const space = formatBytes(cloud.bytes, locale);
  return price_month_cents === 0 ? space : `+ ${space}`;
}

/** What a plan includes, as the plan cards list it. */
export function planFeatures(limits: PlanLimits, copy: AppCopy, locale: AppLocale): string[] {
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
    ...(limits.priority_support ? [features.prioritySupport] : []),
  ];
}
