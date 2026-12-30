import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import { generateProgram } from "./generate.ts";
import { blockSnippets, insertSnippet } from "./snippets.ts";
import { validateWorkspace } from "./validate.ts";

beforeAll(() => {
  registerBlocks();
});

describe("blockSnippets", () => {
  it("inserts and generates valid Disblock programs inside a trigger", () => {
    for (const snippet of blockSnippets("en")) {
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
                fields: { NAME: "test_cmd", DESCRIPTION: "Test command" },
              },
            ],
          },
        },
        workspace,
      );

      const trigger = workspace.getTopBlocks(true)[0]!;
      insertSnippet(workspace, snippet, trigger);

      const issues = validateWorkspace(workspace).filter((issue) => issue.severity === "error");
      expect(issues, `Errors for snippet ${snippet.id}`).toEqual([]);

      const program = generateProgram(workspace);
      expect(program.handlers).toHaveLength(1);
      expect(program.handlers[0]?.actions.length).toBeGreaterThan(0);

      workspace.dispose();
    }
  });
});
