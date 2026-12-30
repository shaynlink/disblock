import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import {
  buildComponentsMessageBlockState,
  buildRichMessageBlockState,
  buildSlashCommandBlockStates,
  discordTimestampToken,
} from "./embedBuilder.ts";
import { generateProgram } from "./generate.ts";
import { validateWorkspace } from "./validate.ts";
import { sayIn } from "../lib/say.ts";

beforeAll(() => {
  registerBlocks();
});

describe("embedBuilder", () => {
  it("formats Discord dynamic timestamps and generates valid rich message blocks", () => {
    expect(discordTimestampToken(1700000000.9, "R")).toBe("<t:1700000000:R>");

    const workspace = new Blockly.Workspace();
    const richState = buildRichMessageBlockState(
      {
        actionKind: "send_rich_message",
        channelId: "{channel.id}",
        ephemeral: false,
        content: "Announcement for {user}",
        title: "Server Update",
        titleUrl: "https://example.com/update",
        description: "Starts <t:1700000000:R>",
        color: "#5865f2",
        timestamp: true,
        authorName: "Admin Team",
        authorUrl: "",
        authorIconUrl: "https://example.com/team.png",
        footerText: "Version 2.0",
        footerIconUrl: "",
        thumbnailUrl: "https://example.com/thumb.png",
        imageUrl: "https://example.com/banner.png",
        fields: [
          { name: "Status", value: "Live", inline: true },
          { name: "Channel", value: "{channel}", inline: true },
        ],
        buttons: [{ label: "Acknowledge", style: "success", id: "ack_update" }],
      },
      sayIn("en"),
    );

    Blockly.serialization.workspaces.load(
      {
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "slash_command",
              x: 40,
              y: 40,
              fields: { NAME: "announce", DESCRIPTION: "Post update" },
              inputs: { ACTIONS: { block: richState } },
            },
          ],
        },
      },
      workspace,
    );

    const errors = validateWorkspace(workspace).filter((issue) => issue.severity === "error");
    expect(errors).toEqual([]);

    const program = generateProgram(workspace);
    const stmt = program.handlers[0]?.actions[0];
    expect(stmt?.type).toBe("send_message");
    if (stmt?.type === "send_message") {
      expect(stmt.embeds).toHaveLength(1);
      expect(stmt.embeds?.[0]?.title).toBe("Server Update");
      expect(stmt.embeds?.[0]?.url).toBe("https://example.com/update");
      expect(stmt.embeds?.[0]?.author?.icon_url).toBe("https://example.com/team.png");
      expect(stmt.embeds?.[0]?.color).toBe("#5865F2");
      expect(stmt.embeds?.[0]?.fields).toHaveLength(2);
      expect(stmt.components?.[0]?.type).toBe("buttons");
    }

    workspace.dispose();
  });

  it("builds valid component message blocks and slash command blocks", () => {
    const workspace = new Blockly.Workspace();
    const messageState = buildComponentsMessageBlockState(
      {
        content: "Pick one:",
        rows: [
          {
            type: "buttons",
            buttons: [
              { type: "action", id: "ok", label: "OK", style: "primary", disabled: false },
              { type: "link", url: "https://disblock.org", label: "Site", disabled: false },
            ],
          },
          {
            type: "buttons",
            buttons: [
              { type: "action", id: "second", label: "Second", style: "danger", disabled: false },
            ],
          },
          {
            type: "select_menu",
            id: "menu",
            placeholder: "Choose",
            min_values: 1,
            max_values: 1,
            disabled: false,
            options: [{ label: "A", value: "a", default: false }],
          },
        ],
      },
      sayIn("en"),
    );
    const commandStates = buildSlashCommandBlockStates(
      {
        kind: "slash_command",
        name: "warn",
        description: "Warn a member",
        default_permission: "kick_members",
        options: [
          {
            name: "reason",
            description: "Why",
            kind: "string",
            required: false,
            choices: [{ name: "Spam", value: "spam" }],
            min_length: "2",
            max_length: "80",
          },
        ],
      },
      sayIn("en"),
    );
    commandStates[0]!.inputs!.ACTIONS = { block: messageState };
    Blockly.serialization.workspaces.load(
      {
        blocks: {
          languageVersion: 0,
          blocks: [{ ...commandStates[0]!, x: 40, y: 40 }],
        },
      },
      workspace,
    );

    const errors = validateWorkspace(workspace).filter((issue) => issue.severity === "error");
    expect(errors).toEqual([]);

    const program = generateProgram(workspace);
    expect(program.handlers[0]?.trigger).toMatchObject({
      type: "slash_command",
      name: "warn",
      default_permission: "kick_members",
    });
    const reply = program.handlers[0]?.actions[0];
    expect(reply?.type).toBe("reply");
    if (reply?.type === "reply") {
      expect(reply.components).toHaveLength(3);
    }

    workspace.dispose();
  });
});
