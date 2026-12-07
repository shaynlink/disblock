import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import type { TemplateBlockState } from "./templates.ts";
import { renameVariable } from "./variableRefactor.ts";
import { analyzeWorkspace } from "./workspaceAnalysis.ts";

beforeAll(() => {
  registerBlocks();
});

function load(blocks: TemplateBlockState[]): Blockly.Workspace {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks } }, workspace);
  return workspace;
}

/** Blockly fires events on the next tick: wait for them to reach the undo stack. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function workspaceWithPoints(): Blockly.Workspace {
  return load([
    {
      type: "slash_command",
      fields: { NAME: "claim", DESCRIPTION: "Claim points" },
      inputs: {
        ACTIONS: {
          block: {
            type: "variable_change",
            fields: { SCOPE: "member", NAME: "points" },
            inputs: { BY: { block: { type: "value_number", fields: { NUM: 5 } } } },
            next: {
              block: {
                type: "reply",
                fields: { CONTENT: "You have {member:points} points ({server:points} in all)." },
                next: {
                  block: {
                    type: "variable_set",
                    fields: { SCOPE: "server", NAME: "points" },
                    inputs: {
                      VALUE: {
                        block: {
                          type: "variable_get",
                          fields: { SCOPE: "member", NAME: "points" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    {
      type: "slash_command",
      fields: { NAME: "check", DESCRIPTION: "Check" },
      inputs: {
        ACTIONS: {
          block: {
            type: "logic_if_only",
            inputs: {
              CONDITION: {
                block: { type: "logic_var_exists", fields: { SCOPE: "member", NAME: "points" } },
              },
            },
          },
        },
      },
    },
  ]);
}

function variableNames(workspace: Blockly.Workspace): string[] {
  return analyzeWorkspace(workspace).variables.map(
    (variable) => `${variable.scope}:${variable.name}`,
  );
}

describe("renameVariable", () => {
  it("renames the blocks and placeholders of one scope and leaves the others", () => {
    const workspace = workspaceWithPoints();
    const result = renameVariable(workspace, "member", "points", "coins");
    expect(result).toEqual({ ok: true, blocks: 4, placeholders: 1 });
    expect(variableNames(workspace)).toEqual(["member:coins", "server:points"]);
    const reply = workspace.getAllBlocks(false).find((block) => block.type === "reply")!;
    expect(reply.getFieldValue("CONTENT")).toBe(
      "You have {member:coins} points ({server:points} in all).",
    );
  });

  it("renames a loop's variable and its {var:…} placeholders", () => {
    const workspace = load([
      {
        type: "slash_command",
        fields: { NAME: "count", DESCRIPTION: "Count" },
        inputs: {
          ACTIONS: {
            block: {
              type: "flow_repeat",
              fields: { INDEX_VAR: "i" },
              inputs: {
                COUNT: { block: { type: "value_number", fields: { NUM: 3 } } },
                DO: { block: { type: "reply", fields: { CONTENT: "Step {var:i}" } } },
              },
            },
          },
        },
      },
    ]);
    expect(renameVariable(workspace, "local", "i", "step")).toEqual({
      ok: true,
      blocks: 2,
      placeholders: 1,
    });
    expect(variableNames(workspace)).toEqual(["local:step"]);
  });

  it("tracks and renames both native for-each locals", () => {
    const workspace = load([
      {
        type: "slash_command",
        fields: { NAME: "iterate", DESCRIPTION: "Iterate" },
        inputs: {
          ACTIONS: {
            block: {
              type: "flow_for_each_value",
              fields: { ITEM_VAR: "item", INDEX_VAR: "index" },
              inputs: {
                LIST: { block: { type: "value_empty_list" } },
                DO: { block: { type: "reply", fields: { CONTENT: "{var:item}:{var:index}" } } },
              },
            },
          },
        },
      },
    ]);

    expect(variableNames(workspace)).toEqual(["local:index", "local:item"]);
    expect(renameVariable(workspace, "local", "index", "position")).toEqual({
      ok: true,
      blocks: 2,
      placeholders: 1,
    });
    expect(variableNames(workspace)).toEqual(["local:item", "local:position"]);
  });

  it("is undone in one step", async () => {
    const workspace = workspaceWithPoints();
    await settle();
    workspace.clearUndo();
    renameVariable(workspace, "member", "points", "coins");
    await settle();
    workspace.undo(false);
    await settle();
    expect(variableNames(workspace)).toEqual(["member:points", "server:points"]);
  });

  it("refuses an invalid, unchanged or taken name and changes nothing", () => {
    const workspace = workspaceWithPoints();
    expect(renameVariable(workspace, "member", "points", "Big Coins!")).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(renameVariable(workspace, "member", "points", "points")).toEqual({
      ok: false,
      reason: "unchanged",
    });
    renameVariable(workspace, "server", "points", "total");
    expect(renameVariable(workspace, "member", "points", "total")).toEqual({
      ok: true,
      blocks: 4,
      placeholders: 1,
    });
    expect(renameVariable(workspace, "member", "total", "total")).toEqual({
      ok: false,
      reason: "unchanged",
    });
    const taken = load([
      {
        type: "slash_command",
        fields: { NAME: "a", DESCRIPTION: "a" },
        inputs: {
          ACTIONS: {
            block: {
              type: "reply",
              fields: { CONTENT: "{member:points} {member:coins}" },
            },
          },
        },
      },
    ]);
    expect(renameVariable(taken, "member", "points", "coins")).toEqual({
      ok: false,
      reason: "taken",
    });
    expect(variableNames(taken)).toEqual(["member:coins", "member:points"]);
  });
});
