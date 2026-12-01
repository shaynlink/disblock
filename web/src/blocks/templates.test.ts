import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks, starterWorkspace } from "./blocks.ts";
import { generateProgramWithMap } from "./generate.ts";
import { simulateHandler } from "./simulate.ts";
import { BOT_TEMPLATES, hasCustomWorkspaceBlocks, insertTemplate } from "./templates.ts";
import { validateWorkspace } from "./validate.ts";

beforeAll(() => {
  registerBlocks();
});

const SAMPLE_IDS: Record<string, string> = {
  channelId: "123456789012345678",
  roleId: "123456789012345679",
  emoji: "🔔",
  messageId: "123456789012345680",
  modRoleId: "123456789012345681",
  logChannelId: "123456789012345682",
  blockedWord: "spamlink",
  staffChannelId: "123456789012345683",
  staffRoleId: "123456789012345684",
  categoryId: "123456789012345685",
  blockedWords: "free nitro, scam link",
  alertChannelId: "123456789012345686",
  inviteChannelId: "123456789012345687",
  webhookId: "123456789012345688",
  stageChannelId: "123456789012345689",
  announceChannelId: "123456789012345690",
};

describe("ready-made bot templates", () => {
  it("provides all starter and Lot 1-5 templates", () => {
    expect(BOT_TEMPLATES.map((template) => template.id)).toEqual([
      "welcome",
      "levels",
      "reaction_roles",
      "moderation",
      "tickets",
      "dynamic_tickets",
      "automod_shield",
      "event_invites",
      "webhook_audit_relay",
      "stage_host_manager",
      "smart_drop_formatter",
      "logic_flow_toolkit",
      "daily_bag_quest",
    ]);
  });

  it.each(BOT_TEMPLATES)("loads and generates valid program blocks for $id", (template) => {
    const workspace = new Blockly.Workspace();
    const first = insertTemplate(workspace, template, SAMPLE_IDS, "replace");
    expect(first).not.toBeNull();

    const { program, map } = generateProgramWithMap(workspace);
    expect(program.handlers.length).toBeGreaterThan(0);
    expect(map.handlers).toHaveLength(program.handlers.length);
    expect(validateWorkspace(workspace)).toEqual([]);
  });

  it("appends templates below existing blocks without overwriting them", () => {
    const workspace = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(starterWorkspace, workspace);
    expect(hasCustomWorkspaceBlocks(workspace)).toBe(false);

    const welcome = BOT_TEMPLATES.find((item) => item.id === "welcome");
    const reactionRoles = BOT_TEMPLATES.find((item) => item.id === "reaction_roles");
    expect(welcome).toBeDefined();
    expect(reactionRoles).toBeDefined();
    if (!welcome || !reactionRoles) {
      return;
    }

    insertTemplate(workspace, welcome, SAMPLE_IDS, "append");
    expect(hasCustomWorkspaceBlocks(workspace)).toBe(true);
    insertTemplate(workspace, reactionRoles, SAMPLE_IDS, "append");

    const { program } = generateProgramWithMap(workspace);
    const triggerTypes = program.handlers.map((handler) => handler.trigger.type);
    expect(triggerTypes).toEqual([
      "slash_command",
      "member_join",
      "member_leave",
      "slash_command",
      "reaction_add",
      "reaction_remove",
    ]);
  });

  it("simulates smart_drop_formatter /drop and /shout handlers cleanly", () => {
    const template = BOT_TEMPLATES.find((item) => item.id === "smart_drop_formatter")!;
    const workspace = new Blockly.Workspace();
    insertTemplate(workspace, template, SAMPLE_IDS, "replace");
    const { program, map } = generateProgramWithMap(workspace);

    const dropRun = simulateHandler(
      program,
      0,
      {
        userName: "alice",
        userId: "100",
        channelId: "111",
        channelName: "general",
        roleIds: [],
        options: { prize: "  nitro boost  " },
        variables: {},
      },
      map,
    );
    expect(dropRun.error).toBeNull();
    expect(dropRun.messages).toHaveLength(2);
    expect(dropRun.messages[0]?.content).toMatch(
      /^🎲 \*\*NITRO BOOST\*\* drop! Tier: `Legendary` — ends <t:\d+:R> \|\|Bonus roll by @alice\|\|$/,
    );

    const shoutRun = simulateHandler(
      program,
      1,
      {
        userName: "alice",
        userId: "100",
        channelId: "111",
        channelName: "general",
        roleIds: [],
        options: { text: "urgent maintenance now" },
        variables: {},
      },
      map,
    );
    expect(shoutRun.error).toBeNull();
    expect(shoutRun.messages[0]?.content).toBe("🚨 **urgent 👏 maintenance 👏 now** (`22` chars)");
  });

  it("simulates logic_flow_toolkit /checklist and /rank handlers cleanly", () => {
    const template = BOT_TEMPLATES.find((item) => item.id === "logic_flow_toolkit")!;
    const workspace = new Blockly.Workspace();
    insertTemplate(workspace, template, SAMPLE_IDS, "replace");
    const { program, map } = generateProgramWithMap(workspace);

    const checklistRun = simulateHandler(
      program,
      0,
      {
        userName: "alice",
        userId: "100",
        channelId: "111",
        channelName: "general",
        roleIds: [],
        options: {},
        variables: {},
      },
      map,
    );
    expect(checklistRun.error).toBeNull();
    expect(checklistRun.messages).toHaveLength(1);
    expect(checklistRun.messages[0]?.content).toBe(
      "**Checklist**\n• Design\n• Build\n• Ship\n\nActive slots: `1, 3`",
    );

    const rankRun = simulateHandler(
      program,
      1,
      {
        userName: "alice",
        userId: "100",
        channelId: "111",
        channelName: "general",
        roleIds: [],
        options: { bonus: "30" },
        variables: {},
      },
      map,
    );
    expect(rankRun.error).toBeNull();
    expect(rankRun.messages[0]?.content).toBe("@alice is now **Silver** (`30` pts)");
  });

  it("simulates daily_bag_quest /daily cooldown and /use inventory management cleanly", () => {
    const template = BOT_TEMPLATES.find((item) => item.id === "daily_bag_quest")!;
    const workspace = new Blockly.Workspace();
    insertTemplate(workspace, template, SAMPLE_IDS, "replace");
    const { program, map } = generateProgramWithMap(workspace);

    const firstDaily = simulateHandler(
      program,
      0,
      {
        userName: "alice",
        userId: "100",
        channelId: "111",
        channelName: "general",
        roleIds: [],
        options: {},
        variables: {},
      },
      map,
    );
    expect(firstDaily.error).toBeNull();
    expect(firstDaily.messages[0]?.content).toBe("🎒 Found **Ruby**! Bag (`1` item(s)): `Ruby`");

    const savedVars: Record<string, string | number | boolean> = {};
    for (const w of firstDaily.variableWrites) {
      savedVars[`${w.scope}:${w.name}`] = w.value;
    }

    const secondDaily = simulateHandler(
      program,
      0,
      {
        userName: "alice",
        userId: "100",
        channelId: "111",
        channelName: "general",
        roleIds: [],
        options: {},
        variables: savedVars,
      },
      map,
    );
    expect(secondDaily.error).toBeNull();
    expect(secondDaily.messages[0]?.ephemeral).toBe(true);
    expect(secondDaily.messages[0]?.content).toMatch(
      /^⏳ Already claimed! Come back <t:\d+:R> \(`\d+s` left\)\.$/,
    );

    const useMiss = simulateHandler(
      program,
      1,
      {
        userName: "alice",
        userId: "100",
        channelId: "111",
        channelName: "general",
        roleIds: [],
        options: { item: "Sword" },
        variables: savedVars,
      },
      map,
    );
    expect(useMiss.error).toBeNull();
    expect(useMiss.messages[0]?.ephemeral).toBe(true);
    expect(useMiss.messages[0]?.content).toBe("❌ Item not in bag. Next slot: `Ruby`");

    const useHit = simulateHandler(
      program,
      1,
      {
        userName: "alice",
        userId: "100",
        channelId: "111",
        channelName: "general",
        roleIds: [],
        options: { item: "ruby" },
        variables: savedVars,
      },
      map,
    );
    expect(useHit.error).toBeNull();
    expect(useHit.messages[0]?.content).toBe("✨ Used **ruby** (`0` item(s) left).");
  });
});
