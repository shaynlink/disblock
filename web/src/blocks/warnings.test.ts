import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { Expr, Handler, Program, Statement } from "../types.ts";
import { registerBlocks } from "./blocks.ts";
import { estimateEditorCost } from "./editorCost.ts";
import { openProgram } from "./fromProgram.ts";
import { generateProgram, generateProgramWithMap } from "./generate.ts";
import { type SimulationInput, simulateHandler } from "./simulate.ts";
import { type SimWarnings, warningLine } from "./simulateWarnings.ts";
import { loadProgram } from "./slotFields.ts";
import { insertTemplate } from "./templateInsert.ts";
import { botTemplates } from "./templates.ts";
import { validateWorkspace } from "./validate.ts";

beforeAll(() => {
  registerBlocks("en");
});

const MODERATOR = "111111111111111111";
const MEMBER = "222222222222222222";
const WHO = "{option.who}";

const number = (value: number): Expr => ({ type: "number", value });
const count: Expr = { type: "warning_count", member_id: WHO };
const warn: Statement = { type: "warn_member", member_id: WHO, reason: "{option.why}" };
const say = (value: Expr): Statement[] => [
  { type: "set_variable", scope: "local", name: "said", value },
  { type: "reply", content: "{var:said}", ephemeral: false },
];

const command = (...actions: Statement[]): Handler => ({
  trigger: {
    type: "slash_command",
    name: "warn",
    description: "Warn a member",
    options: [
      { name: "who", description: "Whom", kind: "user", required: true },
      { name: "why", description: "Why", kind: "string", required: true },
    ],
  },
  actions,
});

const program = (...handlers: Handler[]): Program => ({ version: 2, handlers }) as Program;

function opened(source: Program): Blockly.Workspace {
  const { workspace: state, incomplete } = openProgram(source, null);
  expect(incomplete).toEqual([]);
  const workspace = new Blockly.Workspace();
  loadProgram(state, workspace);
  return workspace;
}

function input(warnings: SimWarnings = {}, who = `<@${MEMBER}>`): SimulationInput {
  return {
    userName: "ada",
    userId: MODERATOR,
    channelId: "333333333333333333",
    channelName: "general",
    roleIds: [],
    options: { who, why: "  several \n lines " },
    variables: {},
    warnings,
  };
}

const given = (...numbers: number[]): SimWarnings => ({
  [MEMBER]: numbers.map((item) => ({
    number: item,
    moderatorId: MODERATOR,
    reason: `reason ${item}`,
    createdAt: 1_767_052_800,
  })),
});

const simulate = (actions: Statement[], warnings?: SimWarnings, who?: string) =>
  simulateHandler(program(command(...actions)), 0, input(warnings, who));

describe("warnings of members", () => {
  const all: Statement[] = [
    warn,
    ...say(count),
    {
      type: "paginate",
      title: "Warnings",
      list: { type: "warnings", member_id: WHO, format: "lines" },
      per_page: 5,
      ephemeral: true,
    },
    { type: "remove_warning", member_id: WHO, number: number(2) },
    { type: "clear_warnings", member_id: WHO },
  ];

  it("go through the blocks and back, without a Discord request", () => {
    const source = program(command(...all));
    const workspace = opened(source);
    expect(validateWorkspace(workspace)).toEqual([]);
    expect(generateProgram(workspace).handlers).toEqual(source.handlers);

    const quiet = program(command(warn, { type: "clear_warnings", member_id: WHO }));
    expect(estimateEditorCost(quiet).discordRequests).toBe(0);
  });

  it("need a server and a member", () => {
    const timer: Handler = {
      trigger: { type: "schedule", interval: 1, unit: "hours" },
      actions: [{ type: "clear_warnings", member_id: MEMBER }],
    };
    const messages = validateWorkspace(opened(program(timer))).map((issue) => issue.message);
    expect(messages.some((message) => message.startsWith("Warnings exist only on a server"))).toBe(
      true,
    );
    const nobody = program(command({ type: "clear_warnings", member_id: "" }, ...say(number(1))));
    expect(validateWorkspace(opened(nobody))).toHaveLength(1);
  });

  it("are counted in the run that gives them, and kept for the next one", () => {
    const first = simulate([warn, ...say(count)]);
    expect(first.messages[0]?.content).toBe("1");
    const second = simulate([warn, ...say(count)], first.warnings, MEMBER);
    expect(second.messages[0]?.content).toBe("2");
    expect(second.warnings[MEMBER]?.map((item) => item.number)).toEqual([1, 2]);
    expect(second.warnings[MEMBER]?.[1]).toMatchObject({ moderatorId: MODERATOR });
    expect(warningLine(second.warnings[MEMBER]![1]!)).toMatch(
      /^\*\*#2\*\* · <t:\d+:d> · <@111111111111111111> · several lines$/,
    );
  });

  it("are erased by number, and an unknown number stops the run", () => {
    const erase = (value: number): Statement => ({
      type: "remove_warning",
      member_id: WHO,
      number: number(value),
    });
    const erased = simulate([erase(2), warn], given(1, 2, 3));
    expect(erased.warnings[MEMBER]?.map((item) => item.number)).toEqual([1, 3, 4]);
    const unknown = simulate([erase(9), ...say(count)], given(1));
    expect(unknown.error).toBe("The member has no warning number 9.");
    expect(unknown.messages).toEqual([]);
    const cleared = simulate([{ type: "clear_warnings", member_id: WHO }], given(1, 2));
    expect(cleared.warnings[MEMBER]).toEqual([]);
  });

  it("are given back when a transaction fails, and stop at 100", () => {
    const failed = simulate(
      [
        {
          type: "transaction",
          actions: [warn, { type: "remove_warning", member_id: WHO, number: number(50) }],
        },
      ],
      given(1),
    );
    expect(failed.error).toContain("no warning number 50");
    expect(failed.warnings).toEqual(given(1));

    const full = given(...Array.from({ length: 100 }, (_, index) => index + 1));
    expect(simulate([warn], full).error).toContain("at most 100 warnings");
  });

  it("have no moderator when the member is the one who triggered the run", () => {
    expect(simulate([warn], {}, MODERATOR).warnings[MODERATOR]?.[0]?.moderatorId).toBe("");
  });

  it.each(["moderation", "moderation_commands"])("lead to a timeout at the third in %s", (id) => {
    const role = "444444444444444444";
    const workspace = new Blockly.Workspace();
    insertTemplate(
      workspace,
      botTemplates("en").find((item) => item.id === id)!,
      { modRoleId: role, logChannelId: "555555555555555555", blockedWord: "spam" },
      "replace",
    );
    const { program: built, map } = generateProgramWithMap(workspace);
    const index = built.handlers.findIndex(
      ({ trigger }) => trigger.type === "slash_command" && trigger.name === "warn",
    );
    let warnings: SimWarnings = {};
    const timeouts = [1, 2, 3].map(() => {
      const run = simulateHandler(
        built,
        index,
        { ...input(warnings), roleIds: [role], options: { member: MEMBER, reason: "spam" } },
        map,
      );
      expect(run.error).toBeNull();
      warnings = run.warnings;
      return run.trace.filter((step) => step.stepType === "timeout").length;
    });
    expect(timeouts).toEqual([0, 0, 1]);
  });
});
