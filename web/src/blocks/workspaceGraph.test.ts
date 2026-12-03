import { Database } from "@liliadb/wasm";
import * as Blockly from "blockly";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import {
  analyzeWorkspace,
  handlerNodeId,
  subflowNodeId,
  variableNodeId,
} from "./workspaceAnalysis.ts";
import { syncWorkspaceGraph, triggersUsing, workspaceUsage } from "./workspaceGraph.ts";

const BOT_ID = "22222222-2222-2222-2222-222222222222";
let db: Database;

beforeAll(async () => {
  registerBlocks();
  db = await Database.open({ path: ":memory:", vfs: "memory" });
});

afterAll(async () => {
  await db.close();
});

function workspaceWith(ticketCallsAudit: boolean): Blockly.Workspace {
  const workspace = new Blockly.Workspace();
  const audit = { block: { type: "subflow_call", fields: { NAME: "audit_log" } } };
  Blockly.serialization.workspaces.load(
    {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            id: "ticket",
            x: 40,
            y: 40,
            fields: { NAME: "ticket", DESCRIPTION: "Open ticket" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_change",
                  fields: { SCOPE: "server", NAME: "ticket_count" },
                  inputs: { BY: { block: { type: "value_number", fields: { NUM: 1 } } } },
                  ...(ticketCallsAudit ? { next: audit } : {}),
                },
              },
            },
          },
          {
            type: "subflow_def",
            id: "audit",
            x: 40,
            y: 300,
            fields: { NAME: "audit_log" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "server", NAME: "audit_count" },
                  inputs: { VALUE: { block: { type: "value_number", fields: { NUM: 0 } } } },
                },
              },
            },
          },
          {
            type: "button_click",
            id: "close",
            x: 40,
            y: 500,
            fields: { ID: "close_ticket" },
            inputs: {
              ACTIONS: {
                block: { type: "reply", fields: { CONTENT: "Closed by {member:alias}" } },
              },
            },
          },
        ],
      },
    },
    workspace,
  );
  return workspace;
}

describe("workspace graph", () => {
  it("links trigger and subflow stacks to the subflows and variables they use", () => {
    const outline = analyzeWorkspace(workspaceWith(true));
    expect(outline.links).toEqual(
      expect.arrayContaining([
        { from: "handler:ticket", to: "var:server:ticket_count", kind: "writes" },
        { from: "handler:ticket", to: "subflow:audit_log", kind: "calls" },
        { from: "subflow:audit_log", to: "var:server:audit_count", kind: "writes" },
        { from: "handler:close", to: "var:member:alias", kind: "reads" },
      ]),
    );
    expect(outline.links).toHaveLength(4);
  });

  it("finds the triggers using a node through subflow calls", async () => {
    const usage = await workspaceUsage(db, BOT_ID, analyzeWorkspace(workspaceWith(true)));
    expect(usage.get(subflowNodeId("audit_log"))).toEqual(["ticket"]);
    expect(usage.get(variableNodeId("server", "audit_count"))).toEqual(["ticket"]);
    expect(usage.get(variableNodeId("member", "alias"))).toEqual(["close"]);
  });

  it("replaces the stored graph when the workspace changes", async () => {
    await syncWorkspaceGraph(db, BOT_ID, analyzeWorkspace(workspaceWith(true)));
    await syncWorkspaceGraph(db, BOT_ID, analyzeWorkspace(workspaceWith(false)));
    expect(await triggersUsing(db, BOT_ID, variableNodeId("server", "audit_count"))).toEqual([]);
    expect(await triggersUsing(db, BOT_ID, variableNodeId("server", "ticket_count"))).toEqual([
      "ticket",
    ]);
    expect(await triggersUsing(db, BOT_ID, handlerNodeId("ticket"))).toEqual(["ticket"]);
  });
});
