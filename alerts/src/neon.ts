import { getJson, list, record, text } from "./http.ts";
import type { Alert, CheckResult, Config, Occurrence } from "./types.ts";

const API = "https://console.neon.tech/api/v2/projects";
const GIB = 1024 ** 3;
const STORAGE_WARNING_BYTES = 5 * GIB;
/** Compute hours since the start of the billing period: Launch bills each of them. */
const COMPUTE_WARNING_HOURS = 200;
const OPERATION_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface NeonState {
  result: CheckResult;
  /** Whether production's compute runs right now, so that a query would not wake it. */
  productionActive: boolean;
}

/** Reads Neon's management API only: none of these calls wakes a compute. */
export async function checkNeon(config: Config, now: number): Promise<NeonState> {
  const base = `${API}/${config.neonProjectId}`;
  const authorization = `Bearer ${config.neonApiKey}`;
  const [project, branches, endpoints, operations] = await Promise.all([
    getJson(base, authorization),
    getJson(`${base}/branches`, authorization),
    getJson(`${base}/endpoints`, authorization),
    getJson(`${base}/operations?limit=50`, authorization),
  ]);
  const branchList = list(record(branches).branches);
  const defaultBranch = branchList.find((branch) => branch.default === true);
  const production = list(record(endpoints).endpoints).find(
    (endpoint) => endpoint.branch_id === defaultBranch?.id && endpoint.type === "read_write",
  );
  return {
    result: neonResult({
      project: record(record(project).project),
      branches: branchList,
      production,
      operations: list(record(operations).operations),
      now,
    }),
    productionActive: production?.current_state === "active",
  };
}

export function neonResult(input: {
  project: Record<string, unknown>;
  branches: Record<string, unknown>[];
  production: Record<string, unknown> | undefined;
  operations: Record<string, unknown>[];
  now: number;
}): CheckResult {
  const link = `https://console.neon.tech/app/projects/${text(input.project.id)}`;
  const alerts: Alert[] = [];

  if (input.production === undefined || input.production.disabled === true) {
    alerts.push({
      key: "neon:endpoint",
      severity: "critical",
      title: "La base de production n'a plus de compute utilisable",
      detail: "L'API ne peut plus lire ni écrire ses données.",
      link,
      after: 2,
    });
  }
  const bytes = input.branches.reduce((sum, branch) => sum + Number(branch.logical_size ?? 0), 0);
  if (bytes >= STORAGE_WARNING_BYTES) {
    alerts.push({
      key: "neon:storage",
      severity: "warning",
      title: `Neon stocke ${(bytes / GIB).toFixed(1)} Go`,
      detail: "Le stockage est facturé : vérifie les tables qui grossissent.",
      link,
    });
  }
  const hours = Number(input.project.compute_time_seconds ?? 0) / 3600;
  if (hours >= COMPUTE_WARNING_HOURS) {
    alerts.push({
      key: "neon:compute",
      severity: "warning",
      title: `Neon a consommé ${Math.round(hours)} h de compute ce mois-ci`,
      detail: "Une requête régulière empêche peut-être la base de se mettre en veille.",
      link,
    });
  }

  const occurrences: Occurrence[] = input.operations
    .filter(
      (operation) =>
        operation.status === "failed" &&
        input.now - Date.parse(text(operation.created_at)) < OPERATION_WINDOW_MS,
    )
    .map((operation) => ({
      id: `neon:operation:${text(operation.id)}`,
      severity: "warning",
      title: "Une opération Neon a échoué",
      detail: text(operation.action),
      link: `${link}/operations`,
    }));

  return {
    alerts,
    occurrences,
    summary: `${(bytes / 1024 ** 2).toFixed(0)} Mo, ${Math.round(hours)} h de compute ce mois-ci`,
  };
}
