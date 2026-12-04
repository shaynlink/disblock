import type { Database } from "@liliadb/wasm";
import type { Scope } from "../types.ts";
import { type WorkspaceOutline, handlerNodeId, subflowNodeId } from "./workspaceAnalysis.ts";
import { reachableFrom } from "./workspaceGraph.ts";

/**
 * Checks that need the whole dependency graph rather than one block: run after the graph
 * is stored in LiliaDB, they never block a save. A subflow that calls itself is already an
 * error of `validateWorkspace`, so it is not repeated here.
 */
export type WorkspaceInsight =
  | {
      kind: "unreachable_subflow";
      name: string;
      blockIds: string[];
      /** True when some subflow calls it, but none of those is reached by a trigger either. */
      calledOnlyByUnreachable: boolean;
    }
  | { kind: "variable_never_read"; scope: Scope; name: string; blockIds: string[] }
  | { kind: "variable_never_written"; scope: Scope; name: string; blockIds: string[] };

/**
 * The graph's insights, from the stored graph (`syncWorkspaceGraph` must have run for this
 * outline): subflows no enabled trigger reaches through any chain of calls, variables written
 * and never read, and variables read and never written. A variable only checked with "exists"
 * is not reported, nor one only named by a loop.
 */
export async function workspaceInsights(
  db: Database,
  botId: string,
  outline: WorkspaceOutline,
): Promise<WorkspaceInsight[]> {
  const insights: WorkspaceInsight[] = [];

  const enabledSubflows = outline.subflows.filter(
    (subflow) => !subflow.disabled && subflow.name !== "(unnamed subflow)",
  );
  if (enabledSubflows.length > 0) {
    const starts = outline.handlers
      .filter((handler) => !handler.disabled)
      .map((handler) => handlerNodeId(handler.blockId));
    const reached = new Set<string>(
      starts.length > 0 ? await reachableFrom(db, botId, starts) : [],
    );
    for (const subflow of enabledSubflows) {
      if (reached.has(subflowNodeId(subflow.name))) {
        continue;
      }
      insights.push({
        kind: "unreachable_subflow",
        name: subflow.name,
        blockIds: [subflow.blockId],
        calledOnlyByUnreachable: subflow.callerCount > 0,
      });
    }
  }

  for (const variable of outline.variables) {
    const realReads = variable.reads - variable.checks;
    const realWrites = variable.writes - variable.loopWrites;
    if (variable.reads === 0 && realWrites > 0) {
      insights.push({
        kind: "variable_never_read",
        scope: variable.scope,
        name: variable.name,
        blockIds: variable.blockIds,
      });
    } else if (variable.writes === 0 && realReads > 0) {
      insights.push({
        kind: "variable_never_written",
        scope: variable.scope,
        name: variable.name,
        blockIds: variable.blockIds,
      });
    }
  }
  return insights;
}
