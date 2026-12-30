import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { Program, Statement, Trigger } from "../types.ts";
import { registerBlocks, starterWorkspace } from "./blocks.ts";
import { requiresPaidPlan } from "./discordCapabilities.ts";
import { generateProgramWithMap } from "./generate.ts";
import { type SimValue, simulateHandler } from "./simulate.ts";
import { hasCustomWorkspaceBlocks } from "./catalog.ts";
import { insertTemplate } from "./templateInsert.ts";
import { SUPPORTED_LOCALES } from "../i18n/locales.ts";
import { botTemplates, type BotTemplate } from "./templates.ts";
import { validateWorkspace } from "./validate.ts";

const BOT_TEMPLATES = botTemplates("en");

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
  botRoleId: "123456789012345694",
  categoryId: "123456789012345685",
  blockedWords: "free nitro, scam link",
  alertChannelId: "123456789012345686",
  inviteChannelId: "123456789012345687",
  webhookId: "123456789012345688",
  stageChannelId: "123456789012345689",
  announceChannelId: "123456789012345690",
  reportChannelId: "123456789012345691",
  docsUrl: "https://disblock.example/docs/getting-started",
  docsUrlFr: "https://disblock.example/fr/docs/getting-started",
  statusUrl: "https://status.disblock.example/",
  lobbyChannelId: "123456789012345695",
  role1: "123456789012345691",
  role2: "123456789012345692",
  role3: "123456789012345693",
};

/** Saved variables of a Free bot (`plans.rs`). */
const FREE_SAVED_VARIABLES = 5;

/**
 * The member and server variables a program keeps, counted as the server's
 * compiler does: variable blocks, cooldown keys and `{member:…}` /
 * `{server:…}` placeholders in any text.
 */
function savedVariables(program: Program): Set<string> {
  const saved = new Set<string>();
  const visit = (value: unknown): void => {
    if (typeof value === "string") {
      for (const match of value.matchAll(/\{(member|server):([^{}]+)\}/g)) {
        saved.add(`${match[1]}:${match[2]}`);
      }
    } else if (Array.isArray(value)) {
      value.forEach(visit);
    } else if (value && typeof value === "object") {
      const node = value as Record<string, unknown>;
      if (node.scope === "member" || node.scope === "server") {
        const name = node.type === "cooldown" ? node.key : node.name;
        if (typeof name === "string") {
          saved.add(`${node.scope}:${name}`);
        }
      }
      Object.values(node).forEach(visit);
    }
  };
  visit(program);
  return saved;
}

function templateProgram(template: BotTemplate) {
  const workspace = new Blockly.Workspace();
  insertTemplate(workspace, template, SAMPLE_IDS, "replace");
  return generateProgramWithMap(workspace);
}

function template(id: BotTemplate["id"]): BotTemplate {
  const found = BOT_TEMPLATES.find((item) => item.id === id);
  if (!found) {
    throw new Error(`no template ${id}`);
  }
  return found;
}

/** Who can use a command: Discord's permission, a role the blocks check first, or everyone. */
function commandAccess(
  trigger: Extract<Trigger, { type: "slash_command" }>,
  actions: Statement[],
): string {
  if (trigger.default_permission) {
    return trigger.default_permission;
  }
  const [first, ...others] = actions;
  const checksRole =
    first?.type === "if" && first.condition.type === "has_role" && others.length === 0;
  return checksRole ? "role check" : "everyone";
}

const MEMBER = {
  userName: "alice",
  userId: "100",
  channelId: "111",
  channelName: "general",
  options: {},
};

describe("ready-made bot templates", () => {
  it("provides all starter and Lot 1-5 templates", () => {
    expect(BOT_TEMPLATES.map((template) => template.id)).toEqual([
      "welcome",
      "verification_gate",
      "levels",
      "command_levels",
      "reaction_roles",
      "role_menu",
      "moderation",
      "moderation_commands",
      "tickets",
      "dynamic_tickets",
      "disblock_faq",
      "automod_shield",
      "event_invites",
      "webhook_audit_relay",
      "stage_host_manager",
      "smart_drop_formatter",
      "logic_flow_toolkit",
      "daily_bag_quest",
      "temporary_voice",
    ]);
  });

  it.each(
    SUPPORTED_LOCALES.flatMap((locale) =>
      botTemplates(locale).map((template) => [template.id, locale, template] as const),
    ),
  )("loads and generates valid program blocks for %s (%s)", (_id, _locale, template) => {
    const workspace = new Blockly.Workspace();
    const first = insertTemplate(workspace, template, SAMPLE_IDS, "replace");
    expect(first).not.toBeNull();

    const { program, map } = generateProgramWithMap(workspace);
    expect(program.handlers.length).toBeGreaterThan(0);
    expect(map.handlers).toHaveLength(program.handlers.length);
    expect(validateWorkspace(workspace)).toEqual([]);
  });

  it.each(BOT_TEMPLATES)("$id is marked with the plans it can be saved on", (template) => {
    const { program } = templateProgram(template);
    const paidTriggers = program.handlers
      .map((handler) => handler.trigger.type)
      .filter((type) => requiresPaidPlan(type));
    const fitsFree =
      paidTriggers.length === 0 && savedVariables(program).size <= FREE_SAVED_VARIABLES;
    expect({ plan: template.plan, paidTriggers }).toEqual({
      plan: fitsFree ? "free" : "paid",
      paidTriggers: fitsFree ? [] : paidTriggers,
    });
  });

  it("points paid templates at Free templates listed right after them", () => {
    const variants = BOT_TEMPLATES.filter((item) => item.freeVariant);
    expect(variants.map((item) => [item.id, item.freeVariant])).toEqual([
      ["welcome", "verification_gate"],
      ["levels", "command_levels"],
      ["reaction_roles", "role_menu"],
      ["moderation", "moderation_commands"],
    ]);
    for (const paid of variants) {
      const index = BOT_TEMPLATES.indexOf(paid);
      expect(paid.plan).toBe("paid");
      expect(BOT_TEMPLATES[index + 1]?.id).toBe(paid.freeVariant);
      expect(BOT_TEMPLATES[index + 1]?.plan).toBe("free");
    }
  });

  it("counts saved variables like the server", () => {
    expect([...savedVariables(templateProgram(template("command_levels")).program)].sort()).toEqual(
      ["member:claim_xp", "member:level", "member:xp"],
    );
    expect([...savedVariables(templateProgram(template("verification_gate")).program)]).toEqual([
      "server:verified_members",
    ]);
  });

  it("keeps the Disblock FAQ bot entirely on HTTP interactions", () => {
    const { program } = templateProgram(template("disblock_faq"));

    expect(program.handlers.map((handler) => handler.trigger)).toEqual([
      {
        type: "slash_command",
        name: "help",
        description: "Find Disblock help and the community support channels",
        options: [],
      },
      {
        type: "slash_command",
        name: "docs",
        description: "Open the Disblock documentation in English or French",
        options: [],
      },
      {
        type: "slash_command",
        name: "status",
        description: "Check the current Disblock service status",
        options: [],
      },
      {
        type: "slash_command",
        name: "report",
        description: "Find the channel for bug reports and product feedback",
        options: [],
      },
    ]);
    expect(
      program.handlers
        .flatMap((handler) => handler.actions)
        .every((action) => action.type === "reply"),
    ).toBe(true);
    expect(JSON.stringify(program)).toContain(SAMPLE_IDS.docsUrl);
    expect(JSON.stringify(program)).toContain(`<#${SAMPLE_IDS.reportChannelId}>`);
  });

  it("opens to every member only the commands meant for them", () => {
    const access = BOT_TEMPLATES.flatMap((item) =>
      templateProgram(item).program.handlers.flatMap(({ trigger, actions }) =>
        trigger.type === "slash_command"
          ? [[`${item.id} /${trigger.name}`, commandAccess(trigger, actions)]]
          : [],
      ),
    );
    expect(Object.fromEntries(access)).toEqual({
      "verification_gate /verify-panel": "manage_guild",
      "levels /rank": "everyone",
      "levels /claim-xp": "everyone",
      "command_levels /claim-xp": "everyone",
      "command_levels /rank": "everyone",
      "reaction_roles /roles-panel": "manage_roles",
      "role_menu /roles-panel": "manage_roles",
      "moderation /warn": "role check",
      "moderation /warnings": "role check",
      "moderation /unwarn": "role check",
      "moderation /mute": "role check",
      "moderation /kick": "role check",
      "moderation_commands /warn": "role check",
      "moderation_commands /warnings": "role check",
      "moderation_commands /unwarn": "role check",
      "moderation_commands /mute": "role check",
      "moderation_commands /kick": "role check",
      "tickets /ticket-panel": "role check",
      "dynamic_tickets /ticket": "everyone",
      "disblock_faq /help": "everyone",
      "disblock_faq /docs": "everyone",
      "disblock_faq /status": "everyone",
      "disblock_faq /report": "everyone",
      "automod_shield /setup-automod": "manage_guild",
      "automod_shield /vckick": "moderate_members",
      "event_invites /announce-event": "manage_guild",
      "webhook_audit_relay /setup-audit-webhook": "manage_guild",
      "stage_host_manager /stage-start": "manage_channels",
      "stage_host_manager /stage-end": "manage_channels",
      "smart_drop_formatter /drop": "manage_guild",
      "smart_drop_formatter /shout": "everyone",
      "logic_flow_toolkit /checklist": "everyone",
      "logic_flow_toolkit /rank": "everyone",
      "daily_bag_quest /daily": "everyone",
      "daily_bag_quest /use": "everyone",
    });
  });

  it("hides a ticket channel from everyone, without shutting the bot out, before using it", () => {
    const { program } = templateProgram(template("dynamic_tickets"));
    const actions = program.handlers[0]!.actions;
    const channel = "{created.channel.id}";
    expect(actions.map((action) => action.type)).toEqual([
      "create_channel",
      "set_channel_permission",
      "set_channel_permission",
      "set_channel_permission",
      "set_channel_permission",
      "send_message",
      "reply",
    ]);
    const access = { type: "set_channel_permission", channel_id: channel };
    expect(actions.slice(1, 5)).toEqual([
      {
        ...access,
        target_kind: "role",
        target_id: SAMPLE_IDS.botRoleId,
        preset: "allow_view_send",
      },
      { ...access, target_kind: "role", target_id: "{server.id}", preset: "deny_view" },
      { ...access, target_kind: "member", target_id: "{user.id}", preset: "allow_view_send" },
      {
        ...access,
        target_kind: "role",
        target_id: SAMPLE_IDS.staffRoleId,
        preset: "allow_view_send",
      },
    ]);
  });

  it("asks for the bot's role before a ticket template can be saved", () => {
    const workspace = new Blockly.Workspace();
    const values = { ...SAMPLE_IDS, botRoleId: "" };
    insertTemplate(workspace, template("dynamic_tickets"), values, "replace");
    expect(validateWorkspace(workspace).map((issue) => issue.severity)).toContain("error");
  });

  it("warns when the channel to join for a temporary one is not chosen", () => {
    const workspace = new Blockly.Workspace();
    const values = { ...SAMPLE_IDS, lobbyChannelId: "" };
    insertTemplate(workspace, template("temporary_voice"), values, "replace");
    expect(validateWorkspace(workspace).map((issue) => issue.message)).toEqual([
      expect.stringContaining("Choose a channel in the trigger"),
    ]);
  });

  it("role menu gives a picked role and removes it on the next pick", () => {
    const { program, map } = templateProgram(template("role_menu"));
    const menu = program.handlers.findIndex((handler) => handler.trigger.type === "select_menu");
    const pick = (roleIds: string[]) =>
      simulateHandler(
        program,
        menu,
        { ...MEMBER, roleIds, variables: {}, selected: SAMPLE_IDS.role2! },
        map,
      );

    const added = pick([]);
    expect(added.error).toBeNull();
    expect(added.actions.map((action) => action.type)).toContain("add_role");
    expect(added.messages.map((message) => message.content)).toEqual([
      "✅ You now have **Events**.",
    ]);

    const removed = pick([SAMPLE_IDS.role2!]);
    expect(removed.actions.map((action) => action.type)).toContain("remove_role");
    expect(removed.messages.map((message) => message.content)).toEqual(["Removed **Events**."]);
  });

  it("verification gate gives the member role once and counts verified members", () => {
    const { program, map } = templateProgram(template("verification_gate"));
    const button = program.handlers.findIndex((handler) => handler.trigger.type === "button_click");
    const first = simulateHandler(
      program,
      button,
      { ...MEMBER, roleIds: [], variables: { "server:verified_members": 41 } },
      map,
    );
    expect(first.error).toBeNull();
    expect(first.actions.map((action) => action.type)).toContain("add_role");
    expect(first.messages[0]?.content).toBe("🎉 Welcome, @alice! You are verified member #42.");

    const again = simulateHandler(
      program,
      button,
      { ...MEMBER, roleIds: [SAMPLE_IDS.roleId!], variables: {} },
      map,
    );
    expect(again.messages[0]?.content).toBe("You are already verified.");
  });

  it("levels with commands lets a member claim XP once an hour", () => {
    const { program, map } = templateProgram(template("command_levels"));
    const claim = simulateHandler(program, 0, { ...MEMBER, roleIds: [], variables: {} }, map);
    expect(claim.error).toBeNull();
    expect(claim.messages[0]?.embeds?.[0]?.title).toMatch(/^\+\d+ XP$/);
  });

  it("appends templates below existing blocks without overwriting them", () => {
    const workspace = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(starterWorkspace("en"), workspace);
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

    expect(dropRun.messages[0]?.embeds?.[0]?.description).toContain(
      `in <#${SAMPLE_IDS.announceChannelId}>`,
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

    const savedVars: Record<string, SimValue> = {};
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
