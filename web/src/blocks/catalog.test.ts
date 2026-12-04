import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks, starterWorkspace } from "./blocks.ts";
import {
  duplicateSelectedBlock,
  getBlockCatalog,
  getBlockCategories,
  insertCatalogBlock,
  listWorkspaceBlocks,
  searchBlockCatalog,
  toggleSelectedBlockEnabled,
} from "./catalog.ts";
import { generateProgram } from "./generate.ts";

beforeAll(() => {
  registerBlocks();
});

function workspaceFrom(state: object): Blockly.Workspace {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(state, workspace);
  return workspace;
}

describe("block catalog", () => {
  it("indexes every toolbox category and preserves pre-wired toolbox blocks", () => {
    const categories = getBlockCategories();
    expect(categories).toContain("Interactions");
    expect(categories).toContain("Gateway Events");
    expect(categories).toContain("Organisation");
    expect(categories).toContain("API Messages");
    expect(categories).toContain("Interactions · Components");

    const catalog = getBlockCatalog();
    const poll = catalog.find((entry) => entry.type === "message_poll");
    expect(poll).toBeDefined();
    expect(poll?.toolboxState.inputs?.ANSWERS).toBeDefined();
    expect(poll?.description).not.toContain("Placeholders:");
    expect(catalog.some((entry) => entry.type === "editor_comment")).toBe(true);
  });

  it("ranks block search matches by label, type, category, and tooltip", () => {
    const replyMatches = searchBlockCatalog("reply");
    expect(replyMatches[0]?.type).toBe("reply");
    expect(replyMatches.some((item) => item.type === "reply_rich")).toBe(true);

    const moderationMatches = searchBlockCatalog("ban", "API Moderation");
    expect(moderationMatches.map((item) => item.type)).toEqual(["ban_member", "unban_user"]);

    const scheduledMatches = searchBlockCatalog("scheduled event");
    expect(scheduledMatches[0]?.type).toBe("guild_scheduled_event");
  });
});

describe("workspace insertion and shortcuts", () => {
  it("inserts and auto-connects compatible blocks onto the selected block", () => {
    const workspace = workspaceFrom(starterWorkspace);
    const trigger = workspace.getTopBlocks(true)[0];
    expect(trigger).toBeDefined();

    const sendEntry = getBlockCatalog().find((item) => item.type === "send_message")!;
    const inserted = insertCatalogBlock(workspace, sendEntry, trigger);
    expect(inserted.type).toBe("send_message");

    const program = generateProgram(workspace);
    expect(program.handlers[0]?.actions).toHaveLength(2);
    expect(program.handlers[0]?.actions[1]).toMatchObject({ type: "send_message" });
  });

  it("inserts embeds directly into a selected rich message", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            fields: { NAME: "card", DESCRIPTION: "Card" },
            inputs: {
              ACTIONS: {
                block: { type: "reply_rich", fields: { CONTENT: "Hi", EPHEMERAL: false } },
              },
            },
          },
        ],
      },
    });
    const richBlock = workspace.getBlocksByType("reply_rich", false)[0];
    const embedEntry = getBlockCatalog().find((item) => item.type === "embed")!;
    insertCatalogBlock(workspace, embedEntry, richBlock);

    const program = generateProgram(workspace);
    expect(program.handlers[0]?.actions[0]).toMatchObject({
      type: "reply",
      embeds: [{ title: "Title" }],
    });
  });

  it("duplicates a statement block inline and preserves remaining siblings", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            fields: { NAME: "hello", DESCRIPTION: "Hello" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply",
                  fields: { CONTENT: "First", EPHEMERAL: false },
                  next: {
                    block: {
                      type: "flow_stop",
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    const firstReply = workspace.getBlocksByType("reply", false)[0];
    const copy = duplicateSelectedBlock(workspace, firstReply);
    expect(copy).not.toBeNull();
    expect(copy?.id).not.toBe(firstReply.id);

    const program = generateProgram(workspace);
    expect(program.handlers[0]?.actions.map((a) => a.type)).toEqual(["reply", "reply", "stop"]);
  });

  it("toggles enabled state on the selected block", () => {
    const workspace = workspaceFrom(starterWorkspace);
    const reply = workspace.getBlocksByType("reply", false)[0];

    expect(reply.isEnabled()).toBe(true);
    expect(toggleSelectedBlockEnabled(workspace, reply)).toBe(true);
    expect(reply.isEnabled()).toBe(false);
    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([]);

    expect(toggleSelectedBlockEnabled(workspace, reply)).toBe(true);
    expect(reply.isEnabled()).toBe(true);
    expect(generateProgram(workspace).handlers[0]?.actions).toHaveLength(1);
  });

  it("lists workspace blocks with triggers prioritized first", () => {
    const workspace = workspaceFrom(starterWorkspace);
    const items = listWorkspaceBlocks(workspace);
    expect(items[0]).toMatchObject({
      type: "slash_command",
      label: "/ping",
      isTrigger: true,
    });
    expect(items[1]).toMatchObject({
      type: "reply",
      isTrigger: false,
    });
  });
});
