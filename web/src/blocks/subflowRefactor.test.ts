import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import { generateProgram } from "./generate.ts";
import { canExtractToSubflow, extractChainToSubflow } from "./subflowRefactor.ts";
import { validateWorkspace } from "./validate.ts";

beforeAll(() => {
  registerBlocks();
});

describe("subflowRefactor", () => {
  it("extracts an action chain into subflow_def and replaces it inline with subflow_call", () => {
    const workspace = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(
      {
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "slash_command",
              x: 40,
              y: 40,
              fields: { NAME: "warn", DESCRIPTION: "Warn a user" },
              inputs: {
                ACTIONS: {
                  block: {
                    type: "reply",
                    fields: { CONTENT: "Logged warning.", EPHEMERAL: true },
                    next: {
                      block: {
                        type: "send_message",
                        fields: { CHANNEL_ID: "{channel.id}", CONTENT: "Audit: {user}" },
                        next: {
                          block: {
                            type: "flow_wait",
                            fields: { SECONDS: 5 },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          ],
        },
      },
      workspace,
    );

    const trigger = workspace.getTopBlocks(true)[0]!;
    expect(canExtractToSubflow(trigger)).toBe(false);

    const firstAction = trigger.getInputTargetBlock("ACTIONS")!;
    const secondAction = firstAction.getNextBlock()!;
    expect(canExtractToSubflow(secondAction)).toBe(true);

    const extracted = extractChainToSubflow(workspace, secondAction, "Audit Helper");
    expect(extracted).not.toBeNull();
    expect(extracted?.subflowBlock.getFieldValue("NAME")).toBe("audit-helper");
    expect(extracted?.callBlock.getFieldValue("NAME")).toBe("audit-helper");

    const issues = validateWorkspace(workspace).filter((item) => item.severity === "error");
    expect(issues).toEqual([]);

    const program = generateProgram(workspace);
    expect(program.handlers).toHaveLength(1);
    expect(program.handlers[0]?.actions.map((step) => step.type)).toEqual([
      "reply",
      "call_subflow",
    ]);
    expect(program.subflows).toHaveLength(1);
    expect(program.subflows?.[0]?.name).toBe("audit-helper");
    expect(program.subflows?.[0]?.actions.map((step) => step.type)).toEqual([
      "send_message",
      "wait",
    ]);

    workspace.dispose();
  });
});
