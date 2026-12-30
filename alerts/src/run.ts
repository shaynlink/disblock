import { checkFly } from "./fly.ts";
import { checkNeon } from "./neon.ts";
import { checkPostgres, SQL_INTERVAL_MS } from "./postgres.ts";
import { checkSentry } from "./sentry.ts";
import { checkStripe } from "./stripe.ts";
import { reconcile } from "./state.ts";
import type { Message, Outcome, State } from "./state.ts";
import type { Check, Config } from "./types.ts";

export async function runChecks(
  config: Config,
  previous: State | null,
  now: number,
): Promise<{ state: State; messages: Message[] }> {
  const neonLink = `https://console.neon.tech/app/projects/${config.neonProjectId}/monitoring`;
  const neonState = checkNeon(config, now);
  let sqlRan = false;
  const checks: Check[] = [
    {
      name: "fly",
      label: "Fly",
      link: `https://fly.io/apps/${config.flyApp}`,
      run: () => checkFly(config),
    },
    {
      name: "sentry",
      label: "Sentry",
      link: `https://${config.sentryOrg}.sentry.io/issues/`,
      run: () => checkSentry(config, now),
    },
    {
      name: "neon",
      label: "Neon",
      link: neonLink,
      run: async () => (await neonState).result,
    },
  ];
  const { monitorDatabaseUrl, stripeKey } = config;
  if (stripeKey !== undefined) {
    checks.push({
      name: "stripe",
      label: "Stripe",
      link: "https://dashboard.stripe.com/webhooks",
      run: () => checkStripe(stripeKey, now),
    });
  }
  if (monitorDatabaseUrl !== undefined) {
    checks.push({
      name: "postgres",
      label: "Postgres",
      link: neonLink,
      run: async () => {
        const due = now - (previous?.lastSqlAt ?? 0) >= SQL_INTERVAL_MS;
        const active = await neonState.then(
          (neon) => neon.productionActive,
          () => false,
        );
        if (!due || !active) {
          return null;
        }
        sqlRan = true;
        return checkPostgres(monitorDatabaseUrl, neonLink);
      },
    });
  }

  const outcomes = await Promise.all(checks.map(outcomeOf));
  const { state, messages } = reconcile(previous, outcomes, now);
  if (sqlRan) {
    state.lastSqlAt = now;
  }
  return { state, messages };
}

async function outcomeOf(check: Check): Promise<Outcome> {
  try {
    return { check, result: await check.run() };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    const reason = error instanceof Error ? error.message : "erreur inconnue";
    return { check, error: timedOut ? "délai dépassé" : reason };
  }
}
