import { getJson, list, record, text } from "./http.ts";
import type { Alert, CheckResult, Config, Occurrence } from "./types.ts";

const SPIKE_ERRORS_PER_HOUR = 100;

export async function checkSentry(config: Config, now: number): Promise<CheckResult> {
  const authorization = `Bearer ${config.sentryToken}`;
  const organization = `${config.sentryBaseUrl}/api/0/organizations/${config.sentryOrg}`;
  const stats = (parameters: Record<string, string>) => {
    const url = new URL(`${organization}/stats_v2/`);
    url.search = new URLSearchParams({
      field: "sum(quantity)",
      category: "error",
      outcome: "accepted",
      ...parameters,
    }).toString();
    return getJson(url, authorization);
  };
  const issues = async (project: string, query: string) => {
    const url = new URL(
      `${config.sentryBaseUrl}/api/0/projects/${config.sentryOrg}/${project}/issues/`,
    );
    url.search = new URLSearchParams({
      query,
      statsPeriod: "24h",
      environment: "production",
    }).toString();
    return list(await getJson(url, authorization));
  };

  const [perProject, lastHour, period] = await Promise.all([
    Promise.all(
      config.sentryProjects.map(async (project) => ({
        project,
        fresh: await issues(project, "is:unresolved firstSeen:-1h"),
        regressed: await issues(project, "is:unresolved is:regressed"),
      })),
    ),
    stats({ statsPeriod: "1h", interval: "1h" }),
    stats({
      start: periodStart(now, config.sentryPeriodDay).toISOString(),
      end: new Date(now).toISOString(),
      interval: "1d",
    }),
  ]);

  const errorsLastHour = total(lastHour);
  const errorsInPeriod = total(period);
  return {
    alerts: sentryAlerts(errorsLastHour, errorsInPeriod, config),
    occurrences: perProject.flatMap(({ project, fresh, regressed }) => [
      ...fresh.map((issue) => occurrence("new", project, issue)),
      ...regressed.map((issue) => occurrence("regressed", project, issue)),
    ]),
    summary: `${errorsLastHour} erreurs sur 1 h, ${errorsInPeriod}/${config.sentryErrorQuota} du quota`,
  };
}

/** The latest date at or before `now` that falls on the billing day, in UTC. */
export function periodStart(now: number, day: number): Date {
  const date = new Date(now);
  const month = date.getUTCDate() >= day ? date.getUTCMonth() : date.getUTCMonth() - 1;
  return new Date(Date.UTC(date.getUTCFullYear(), month, day));
}

function total(stats: unknown): number {
  return list(record(stats).groups).reduce(
    (sum, group) => sum + Number(record(group.totals)["sum(quantity)"] ?? 0),
    0,
  );
}

function occurrence(
  kind: "new" | "regressed",
  project: string,
  issue: Record<string, unknown>,
): Occurrence {
  const heading = kind === "new" ? "Nouvelle erreur" : "Erreur de retour";
  const level = text(issue.level);
  return {
    id: `sentry:${kind}:${text(issue.id)}`,
    severity: level === "fatal" ? "critical" : "warning",
    title: `${heading} dans ${project}`,
    detail: `${text(issue.title)} (${text(issue.count)} fois, ${text(issue.userCount)} utilisateurs)`,
    link: text(issue.permalink),
  };
}

export function sentryAlerts(
  errorsLastHour: number,
  errorsInPeriod: number,
  config: Pick<Config, "sentryOrg" | "sentryErrorQuota">,
): Alert[] {
  const base = `https://${config.sentryOrg}.sentry.io`;
  const alerts: Alert[] = [];
  if (errorsLastHour >= SPIKE_ERRORS_PER_HOUR) {
    alerts.push({
      key: "sentry:spike",
      severity: "critical",
      title: `Pic d'erreurs : ${errorsLastHour} en une heure`,
      detail: "Compte tous les projets Sentry de l'organisation.",
      link: `${base}/issues/?statsPeriod=1h`,
    });
  }
  const share = errorsInPeriod / config.sentryErrorQuota;
  if (share >= 0.8) {
    alerts.push({
      key: "sentry:quota",
      severity: share >= 1 ? "critical" : "warning",
      title: `Quota d'erreurs Sentry à ${Math.round(share * 100)} %`,
      detail: `${errorsInPeriod} sur ${config.sentryErrorQuota}. Au-delà, Sentry ignore les erreurs.`,
      link: `${base}/settings/billing/overview/`,
    });
  }
  return alerts;
}
