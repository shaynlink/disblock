import { Database } from "@liliadb/wasm";
import * as Blockly from "blockly";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import { botTemplates, type TemplateBlockState } from "./templates.ts";
import { analyzeWorkspace } from "./workspaceAnalysis.ts";
import { syncWorkspaceGraph } from "./workspaceGraph.ts";
import { type WorkspaceInsight, workspaceInsights } from "./workspaceInsights.ts";

const BOT_TEMPLATES = botTemplates("en");

const BOT_ID = "33333333-3333-3333-3333-333333333333";
let db: Database;

beforeAll(async () => {
  registerBlocks();
  db = await Database.open({ path: ":memory:", vfs: "memory" });
});

afterAll(async () => {
  await db.close();
});

function load(blocks: TemplateBlockState[]): Blockly.Workspace {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks } }, workspace);
  return workspace;
}

async function insightsOf(workspace: Blockly.Workspace): Promise<WorkspaceInsight[]> {
  const outline = analyzeWorkspace(workspace);
  await syncWorkspaceGraph(db, BOT_ID, outline);
  return workspaceInsights(db, BOT_ID, outline);
}

const number = (value: number): { block: TemplateBlockState } => ({
  block: { type: "value_number", fields: { NUM: value } },
});

function command(name: string, actions?: TemplateBlockState): TemplateBlockState {
  return {
    type: "slash_command",
    fields: { NAME: name, DESCRIPTION: name },
    ...(actions ? { inputs: { ACTIONS: { block: actions } } } : {}),
  };
}

function subflow(name: string, actions?: TemplateBlockState): TemplateBlockState {
  return {
    type: "subflow_def",
    fields: { NAME: name },
    ...(actions ? { inputs: { ACTIONS: { block: actions } } } : {}),
  };
}

const call = (name: string, next?: TemplateBlockState): TemplateBlockState => ({
  type: "subflow_call",
  fields: { NAME: name },
  ...(next ? { next: { block: next } } : {}),
});

const reply = (content: string): TemplateBlockState => ({
  type: "reply",
  fields: { CONTENT: content },
});

describe("workspace insights", () => {
  it("reports subflows no trigger reaches, even through other subflows", async () => {
    const insights = await insightsOf(
      load([
        command("ping", call("greet")),
        subflow("greet", reply("Hi")),
        subflow("orphan", call("helper")),
        subflow("helper", reply("Unused")),
      ]),
    );
    const unreachable = insights.filter((item) => item.kind === "unreachable_subflow");
    expect(unreachable.map((item) => [item.name, item.calledOnlyByUnreachable])).toEqual([
      ["orphan", false],
      ["helper", true],
    ]);
  });

  it("ignores triggers that are disabled when it looks for reachable subflows", async () => {
    const workspace = load([command("ping", call("greet")), subflow("greet", reply("Hi"))]);
    const trigger = workspace.getTopBlocks(true).find((block) => block.type === "slash_command")!;
    trigger.setDisabledReason(true, "manually_disabled");
    const insights = await insightsOf(workspace);
    expect(insights).toContainEqual(
      expect.objectContaining({ kind: "unreachable_subflow", name: "greet" }),
    );
  });

  it("reports variables written and never read, and read and never written", async () => {
    const insights = await insightsOf(
      load([
        command("count", {
          type: "variable_change",
          fields: { SCOPE: "server", NAME: "uses" },
          inputs: { BY: number(1) },
          next: { block: reply("Your level is {member:level}") },
        }),
      ]),
    );
    expect(
      insights.map((item) => item.kind === "unreachable_subflow" || [item.kind, item.name]),
    ).toEqual([
      ["variable_never_written", "level"],
      ["variable_never_read", "uses"],
    ]);
  });

  it("accepts a variable only checked for existence, and loop variables", async () => {
    const insights = await insightsOf(
      load([
        command("check", {
          type: "logic_if_only",
          inputs: {
            CONDITION: {
              block: { type: "logic_var_exists", fields: { SCOPE: "member", NAME: "verified" } },
            },
          },
          next: {
            block: {
              type: "flow_repeat",
              fields: { INDEX_VAR: "i" },
              inputs: { COUNT: number(3) },
            },
          },
        }),
      ]),
    );
    expect(insights).toEqual([]);
  });

  it("finds nothing to report in any template", async () => {
    for (const template of BOT_TEMPLATES) {
      const workspace = load(template.build({}).blocks.blocks);
      expect(await insightsOf(workspace), template.id).toEqual([]);
    }
  });
});
