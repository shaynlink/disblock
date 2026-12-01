import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import {
  analyzeWorkspace,
  createMissingTargetBlock,
  findHandlerIndexForTriggerBlock,
} from "./workspaceAnalysis.ts";

beforeAll(() => {
  registerBlocks();
});

describe("workspaceAnalysis", () => {
  it("lists handlers, subflows, variables, and detects missing button/subflow targets", () => {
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
              fields: { NAME: "ticket", DESCRIPTION: "Open ticket" },
              inputs: {
                ACTIONS: {
                  block: {
                    type: "variable_change",
                    fields: { SCOPE: "server", NAME: "ticket_count" },
                    inputs: { BY: { block: { type: "value_number", fields: { NUM: 1 } } } },
                    next: {
                      block: {
                        type: "reply_rich",
                        fields: { CONTENT: "Ticket #{server:ticket_count} by {member:alias}" },
                        inputs: {
                          COMPONENTS: {
                            block: {
                              type: "component_button",
                              fields: { LABEL: "Close", STYLE: "danger", ID: "close_ticket" },
                            },
                          },
                        },
                        next: {
                          block: {
                            type: "subflow_call",
                            fields: { NAME: "audit_log" },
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

    const outline = analyzeWorkspace(workspace);
    expect(outline.handlers).toHaveLength(1);
    expect(outline.handlers[0]?.label).toBe("/ticket");
    expect(outline.handlers[0]?.actionCount).toBe(3);

    expect(findHandlerIndexForTriggerBlock(workspace, outline.handlers[0]!.blockId)).toBe(0);

    expect(outline.variables.map((item) => `${item.scope}:${item.name}`)).toEqual([
      "member:alias",
      "server:ticket_count",
    ]);
    expect(outline.orphans).toHaveLength(2);
    expect(outline.orphans.map((item) => item.kind)).toEqual([
      "missing_button_handler",
      "missing_subflow_def",
    ]);

    const createdButton = createMissingTargetBlock(
      workspace,
      "missing_button_handler",
      "close_ticket",
    );
    expect(createdButton.type).toBe("button_click");
    createMissingTargetBlock(workspace, "missing_subflow_def", "audit_log");

    const updated = analyzeWorkspace(workspace);
    expect(updated.orphans).toHaveLength(0);
    expect(updated.subflows[0]?.callerCount).toBe(1);

    workspace.dispose();
  });
});
