import type { BillingStatus } from "../api.ts";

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
