import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import { generateProgram } from "./generate.ts";
import { blockSnippets, insertSnippet } from "./snippets.ts";
import { insertTemplate } from "./templateInsert.ts";
import { botTemplates } from "./templates.ts";

beforeAll(() => {
  registerBlocks();
});

type Fields = Record<string, unknown>;

/** Every statement of a program, in the order it runs, whatever block it is nested in. */
function statements(value: unknown): Fields[] {
  if (Array.isArray(value)) {
    return value.flatMap(statements);
  }
  if (!value || typeof value !== "object") {
    return [];
  }
  const node = value as Fields;
  return [
    ...(typeof node.type === "string" ? [node] : []),
    ...Object.values(node).flatMap(statements),
  ];
}

/** For each channel a program creates, whether it is then hidden from `@everyone`. */
function createdChannelsHidden(workspace: Blockly.Workspace): boolean[] {
  return generateProgram(workspace).handlers.flatMap((handler) => {
    const steps = statements(handler.actions);
    return steps.flatMap((step, index) => {
      if (step.type !== "create_channel") {
        return [];
      }
      const rest = steps.slice(index + 1);
      const next = rest.findIndex((other) => other.type === "create_channel");
      return [
        (next === -1 ? rest : rest.slice(0, next)).some(
          (other) =>
            other.type === "set_channel_permission" &&
            other.channel_id === "{created.channel.id}" &&
            other.target_kind === "role" &&
            other.target_id === "{server.id}" &&
            other.preset === "deny_view",
        ),
      ];
    });
  });
}

const CASES = [
  ...botTemplates("en").map((template) => ({
    name: `template ${template.id}`,
    texts: [template.name, template.summary, ...template.highlights],
    insert: (workspace: Blockly.Workspace) => {
      insertTemplate(workspace, template, {}, "replace");
    },
  })),
  ...blockSnippets("en").map((snippet) => ({
    name: `snippet ${snippet.id}`,
    texts: [snippet.title, snippet.description],
    insert: (workspace: Blockly.Workspace) => {
      const trigger = Blockly.serialization.blocks.append(
        { type: "slash_command", fields: { NAME: "test", DESCRIPTION: "Test command" } },
        workspace,
      );
      insertSnippet(workspace, snippet, trigger);
    },
  })),
].map(({ insert, ...item }) => ({
  ...item,
  channelsHidden: () => {
    const workspace = new Blockly.Workspace();
    insert(workspace);
    const hidden = createdChannelsHidden(workspace);
    workspace.dispose();
    return hidden;
  },
}));

describe("channels called private", () => {
  const callsItPrivate = CASES.filter(({ texts }) =>
    /\b(private|hidden)\b/i.test(texts.join("\n")),
  );

  it("are hidden from @everyone by the blocks that create them", () => {
    const channels = callsItPrivate
      .map(({ name, channelsHidden }) => [name, channelsHidden()] as const)
      .filter(([, hidden]) => hidden.length > 0);
    expect(Object.fromEntries(channels)).toEqual({
      "template dynamic_tickets": [true],
      "snippet ticket_channel": [true],
    });
  });
});
