import { getJson, list, record } from "./http.ts";
import type { Alert, CheckResult, Config } from "./types.ts";

/**
 * The metrics behind Fly's managed Grafana (fly-metrics.net), read from the same Prometheus:
 * that Grafana runs with alerting turned off, so no rule can live there.
 */
export const flyQueries = {
  up: (app: string) => `count(fly_instance_up{app="${app}"} == 1)`,
  memory: (app: string) =>
    `max(100 * (1 - fly_instance_memory_mem_available{app="${app}"} / fly_instance_memory_mem_total{app="${app}"}))`,
  load: (app: string) => `max(fly_instance_load_average{app="${app}",minutes="5"})`,
  throttle: (app: string) => `sum(increase(fly_instance_cpu_throttle{app="${app}"}[10m]))`,
  oom: (app: string) => `max(max_over_time(fly_instance_exit_oom{app="${app}"}[10m]))`,
  exit: (app: string) => `max(max_over_time(fly_instance_exit_code{app="${app}"}[10m]))`,
  errors: (app: string) =>
    `sum(increase(fly_edge_http_responses_count{app="${app}",status=~"5.."}[10m]))`,
  requests: (app: string) => `sum(increase(fly_edge_http_responses_count{app="${app}"}[10m]))`,
  latency: (app: string) =>
    `histogram_quantile(0.95, sum by (le) (increase(fly_edge_http_response_time_seconds_bucket{app="${app}"}[10m])))`,
};

/** Null when Prometheus has no sample, which for most of these means "nothing happened". */
export type FlyMetrics = Record<keyof typeof flyQueries, number | null>;

export async function checkFly(config: Config): Promise<CheckResult> {
  const names = Object.keys(flyQueries) as (keyof typeof flyQueries)[];
  const values = await Promise.all(
    names.map((name) => query(config, flyQueries[name](config.flyApp))),
  );
  const metrics = Object.fromEntries(names.map((name, i) => [name, values[i]])) as FlyMetrics;
  return {
    alerts: flyAlerts(metrics, config.flyApp),
    summary: `${metrics.up ?? 0} machine active, mémoire ${Math.round(metrics.memory ?? 0)} %`,
  };
}

async function query(config: Config, expression: string): Promise<number | null> {
  const url = new URL(`https://api.fly.io/prometheus/${config.flyOrg}/api/v1/query`);
  url.searchParams.set("query", expression);
  const body = record(await getJson(url, flyAuthorization(config.flyToken)));
  if (body.status !== "success") {
    throw new Error("api.fly.io a refusé une requête de métriques");
  }
  const sample = list(record(body.data).result)[0]?.value;
  const value = Array.isArray(sample) ? Number(sample[1]) : Number.NaN;
  return Number.isFinite(value) ? value : null;
}

/** Tokens from `fly tokens create` have their own scheme; older ones are bearer tokens. */
export function flyAuthorization(token: string): string {
  if (token.startsWith("FlyV1 ")) {
    return token;
  }
  return token.startsWith("fm2_") ? `FlyV1 ${token}` : `Bearer ${token}`;
}

export function flyAlerts(metrics: FlyMetrics, app: string): Alert[] {
  const link = `https://fly-metrics.net/d/fly-app/fly-app?var-app=${app}`;
  const machines = `https://fly.io/apps/${app}/machines`;
  const alerts: Alert[] = [];
  const add = (name: string, alert: Omit<Alert, "key" | "link">, to = link) =>
    alerts.push({ key: `fly:${name}`, link: to, ...alert });

  const up = metrics.up ?? 0;
  if (up === 0) {
    add(
      "down",
      {
        severity: "critical",
        title: `Aucune machine ${app} active`,
        detail: "Les bots sont déconnectés de Discord.",
        after: 2,
      },
      machines,
    );
  }
  // A deploy briefly overlaps two machines, so this waits longer than the others.
  if (up > 1) {
    add(
      "duplicate",
      {
        severity: "critical",
        title: `${up} machines ${app} tournent en même temps`,
        detail: "Chaque événement Discord est traité plusieurs fois. Il en faut exactement une.",
        after: 4,
      },
      machines,
    );
  }
  if ((metrics.oom ?? 0) > 0) {
    add("oom", {
      severity: "critical",
      title: `${app} a manqué de mémoire`,
      detail: "Fly a tué la machine (OOM), puis l'a relancée.",
    });
  } else if ((metrics.exit ?? 0) > 0) {
    add("exit", {
      severity: "critical",
      title: `${app} a planté`,
      detail: `Le serveur s'est arrêté avec le code ${metrics.exit}.`,
    });
  }
  const memory = metrics.memory ?? 0;
  if (memory >= 80) {
    add("memory", {
      severity: memory >= 92 ? "critical" : "warning",
      title: `Mémoire de ${app} à ${Math.round(memory)} %`,
      detail: "À 100 %, Fly tue la machine et tous les bots se déconnectent.",
      after: 2,
    });
  }
  // Counters are in centiseconds: 3000 is 30 s of stalled CPU in 10 minutes.
  const throttled = (metrics.throttle ?? 0) / 100;
  if (throttled >= 30 || (metrics.load ?? 0) >= 1.5) {
    add("cpu", {
      severity: "warning",
      title: `CPU de ${app} saturé`,
      detail: `Charge ${(metrics.load ?? 0).toFixed(2)} pour 1 vCPU, bridé ${Math.round(throttled)} s sur 10 min.`,
      after: 2,
    });
  }
  const requests = metrics.requests ?? 0;
  const errors = Math.round(metrics.errors ?? 0);
  if (errors >= 5 && errors / requests >= 0.02) {
    add("errors", {
      severity: errors / requests >= 0.2 ? "critical" : "warning",
      title: `${errors} erreurs 5xx sur ${app}`,
      detail: `${Math.round((100 * errors) / requests)} % des ${Math.round(requests)} requêtes des 10 dernières minutes.`,
    });
  }
  const latency = metrics.latency ?? 0;
  if (latency >= 2 && requests >= 20) {
    add("latency", {
      severity: "warning",
      title: `${app} répond lentement`,
      detail: `95 % des requêtes prennent jusqu'à ${latency.toFixed(1)} s (normal : 0,3 s).`,
      after: 2,
    });
  }
  return alerts;
}
