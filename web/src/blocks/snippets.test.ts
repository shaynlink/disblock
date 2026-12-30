import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import { generateProgram } from "./generate.ts";
import { blockSnippets, insertSnippet } from "./snippets.ts";
import { validateWorkspace } from "./validate.ts";

beforeAll(() => {
  registerBlocks();
});

/** The roles only the bot's owner can choose: the editor asks for each one left empty. */
const ROLES_TO_CHOOSE: Record<string, number> = { ticket_channel: 2 };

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
      expect(
        issues.map((issue) => issue.message),
        `Errors for snippet ${snippet.id}`,
      ).toEqual(Array(ROLES_TO_CHOOSE[snippet.id] ?? 0).fill("Target ID cannot be empty."));

      const program = generateProgram(workspace);
      expect(program.handlers).toHaveLength(1);
      expect(program.handlers[0]?.actions.length).toBeGreaterThan(0);

      workspace.dispose();
    }
  });

  it("hides the ticket channel from everyone, without shutting the bot or the staff out", () => {
    const workspace = new Blockly.Workspace();
    const trigger = Blockly.serialization.blocks.append(
      { type: "slash_command", fields: { NAME: "ticket", DESCRIPTION: "Open a ticket" } },
      workspace,
    );
    const snippet = blockSnippets("en").find((item) => item.id === "ticket_channel")!;
    insertSnippet(workspace, snippet, trigger);

    const actions = generateProgram(workspace).handlers[0]!.actions;
    const access = { type: "set_channel_permission", channel_id: "{created.channel.id}" };
    expect(actions[0]?.type).toBe("create_channel");
    expect(actions.slice(1, 5)).toEqual([
      { ...access, target_kind: "role", target_id: "", preset: "allow_view_send" },
      { ...access, target_kind: "role", target_id: "{server.id}", preset: "deny_view" },
      { ...access, target_kind: "member", target_id: "{user.id}", preset: "allow_view_send" },
      { ...access, target_kind: "role", target_id: "", preset: "allow_view_send" },
    ]);
    expect(actions.slice(5).map((action) => action.type)).toEqual(["send_message"]);
    workspace.dispose();
  });
});
