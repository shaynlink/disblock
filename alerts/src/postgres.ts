import { neon } from "@neondatabase/serverless";

import type { Alert, CheckResult } from "./types.ts";

/**
 * The compute sleeps after five idle minutes and is billed while awake, so SQL runs once an
 * hour, and only when the compute is already up.
 */
export const SQL_INTERVAL_MS = 60 * 60 * 1000;

export interface PostgresMetrics {
  connections: number;
  max_connections: number;
  blocked: number;
  longest_transaction_seconds: number;
  oldest_xid_age: number;
}

const METRICS_SQL = `
  SELECT
    (SELECT count(*) FROM pg_stat_activity WHERE backend_type = 'client backend')::float8
      AS connections,
    current_setting('max_connections')::float8 AS max_connections,
    (SELECT count(*) FROM pg_stat_activity
      WHERE cardinality(pg_blocking_pids(pid)) > 0
        AND state_change < now() - interval '30 seconds')::float8 AS blocked,
    (SELECT coalesce(max(extract(epoch FROM now() - xact_start)), 0) FROM pg_stat_activity
      WHERE backend_type = 'client backend' AND pid <> pg_backend_pid())::float8
      AS longest_transaction_seconds,
    (SELECT max(age(datfrozenxid)) FROM pg_database)::float8 AS oldest_xid_age`;

export async function checkPostgres(databaseUrl: string, link: string): Promise<CheckResult> {
  const sql = neon(databaseUrl, { fetchOptions: { signal: AbortSignal.timeout(15_000) } });
  let rows: Record<string, unknown>[];
  try {
    rows = await sql.query(METRICS_SQL);
  } catch {
    // The driver's messages can quote the connection string.
    throw new Error("Postgres a refusé la requête de contrôle");
  }
  const row = rows[0] as unknown as PostgresMetrics;
  return {
    alerts: postgresAlerts(row, link),
    summary: `${row.connections}/${row.max_connections} connexions`,
  };
}

export function postgresAlerts(metrics: PostgresMetrics, link: string): Alert[] {
  const alerts: Alert[] = [];
  const share = metrics.connections / metrics.max_connections;
  if (share >= 0.8) {
    alerts.push({
      key: "postgres:connections",
      severity: share >= 0.95 ? "critical" : "warning",
      title: `Postgres utilise ${Math.round(share * 100)} % de ses connexions`,
      detail: `${metrics.connections} sur ${metrics.max_connections}. Au-delà, l'API est refusée.`,
      link,
    });
  }
  if (metrics.blocked > 0) {
    alerts.push({
      key: "postgres:locks",
      severity: "warning",
      title: "Des requêtes Postgres sont bloquées",
      detail: `${metrics.blocked} attendent un verrou depuis plus de 30 s.`,
      link,
    });
  }
  if (metrics.longest_transaction_seconds >= 300) {
    alerts.push({
      key: "postgres:transaction",
      severity: "warning",
      title: "Une transaction Postgres reste ouverte",
      detail: `Depuis ${Math.round(metrics.longest_transaction_seconds / 60)} min : elle retient des verrous et bloque le nettoyage.`,
      link,
    });
  }
  if (metrics.oldest_xid_age >= 1_000_000_000) {
    alerts.push({
      key: "postgres:wraparound",
      severity: "critical",
      title: "Postgres approche de la limite de transactions",
      detail: "Le VACUUM ne suit plus : la base finira par refuser les écritures.",
      link,
    });
  }
  return alerts;
}
