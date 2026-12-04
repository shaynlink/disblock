import type { BatchOperation, Database, JsonValue } from "@liliadb/wasm";
import {
  type OutlineNodeId,
  type WorkspaceOutline,
  handlerNodeId,
  subflowNodeId,
  variableNodeId,
} from "./workspaceAnalysis.ts";

/**
 * The bot's dependency graph in the LiliaDB graph model: trigger stacks call
 * subflows, and both read or write variables. Graph reachability then answers
 * "which triggers end up using this subflow or variable", through any chain of calls.
 */

const MANIFEST_SPACE = "workspace_graphs";

function graphName(botId: string): string {
  return `workspace:${botId}`;
}

function parseNodeList(value: JsonValue | undefined): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value) || !Array.isArray(value.nodes)) {
    return [];
  }
  return value.nodes.filter((node): node is string => typeof node === "string");
}

/** Replaces the stored graph of a bot with the outline's, in one transaction. */
export async function syncWorkspaceGraph(
  db: Database,
  botId: string,
  outline: WorkspaceOutline,
): Promise<void> {
  const graph = graphName(botId);
  const nodes = new Map<OutlineNodeId, { kind: string; metadata: JsonValue }>();
  for (const handler of outline.handlers) {
    nodes.set(handlerNodeId(handler.blockId), {
      kind: "handler",
      metadata: { label: handler.label, blockId: handler.blockId },
    });
  }
  for (const subflow of outline.subflows) {
    nodes.set(subflowNodeId(subflow.name), {
      kind: "subflow",
      metadata: { name: subflow.name, blockId: subflow.blockId },
    });
  }
  for (const variable of outline.variables) {
    nodes.set(variableNodeId(variable.scope, variable.name), {
      kind: "variable",
      metadata: { scope: variable.scope, name: variable.name },
    });
  }
  // A call to a subflow that has no definition yet still links its callers.
  for (const link of outline.links) {
    for (const id of [link.from, link.to]) {
      if (!nodes.has(id)) {
        nodes.set(id, { kind: id.slice(0, id.indexOf(":")), metadata: { missing: true } });
      }
    }
  }

  const previous = parseNodeList((await db.json.get(MANIFEST_SPACE, botId))?.value);
  const operations: BatchOperation[] = previous.map((id) => ({
    model: "graph_delete_node",
    graph,
    id,
  }));
  for (const [id, node] of nodes) {
    operations.push({
      model: "graph_set_node",
      graph,
      id,
      kind: node.kind,
      metadata: node.metadata,
    });
  }
  for (const link of outline.links) {
    operations.push({
      model: "graph_add_edge",
      graph,
      source: link.from,
      target: link.to,
      kind: link.kind,
    });
  }
  operations.push({
    model: "json_put",
    space: MANIFEST_SPACE,
    id: botId,
    value: { nodes: [...nodes.keys()] },
  });
  await db.batch(operations);
}

/** Block ids of the trigger stacks that reach a node, directly or through subflows. */
export async function triggersUsing(
  db: Database,
  botId: string,
  node: OutlineNodeId,
): Promise<string[]> {
  const reached = await db.graph.reachability(graphName(botId), [node], {
    direction: "incoming",
  });
  const prefix = "handler:";
  return reached.filter((id) => id.startsWith(prefix)).map((id) => id.slice(prefix.length));
}

/** Every node the given nodes lead to through calls, reads and writes, themselves included. */
export async function reachableFrom(
  db: Database,
  botId: string,
  starts: readonly OutlineNodeId[],
): Promise<string[]> {
  return db.graph.reachability(graphName(botId), [...starts], { direction: "outgoing" });
}

/**
 * Stores the outline's graph, then maps every subflow and variable node to the
 * block ids of the triggers that use it.
 */
export async function workspaceUsage(
  db: Database,
  botId: string,
  outline: WorkspaceOutline,
): Promise<Map<OutlineNodeId, string[]>> {
  await syncWorkspaceGraph(db, botId, outline);
  return usageFromGraph(db, botId, outline);
}

/**
 * Maps every subflow and variable node to the block ids of the triggers that use it, from
 * the stored graph (`syncWorkspaceGraph` must have run for this outline).
 */
export async function usageFromGraph(
  db: Database,
  botId: string,
  outline: WorkspaceOutline,
): Promise<Map<OutlineNodeId, string[]>> {
  const targets: OutlineNodeId[] = [
    ...new Set([
      ...outline.subflows.map((subflow) => subflowNodeId(subflow.name)),
      ...outline.variables.map((variable) => variableNodeId(variable.scope, variable.name)),
    ]),
  ];
  const usage = await Promise.all(
    targets.map(async (node) => [node, await triggersUsing(db, botId, node)] as const),
  );
  return new Map(usage);
}
