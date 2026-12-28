import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { Handler, Program, Statement } from "../types.ts";
import { findHandlerIndexByTriggerLabel, serverTriggerLabel } from "./activity.ts";
import { registerBlocks } from "./blocks.ts";
import { openProgram } from "./fromProgram.ts";
import { generateProgram } from "./generate.ts";
import { simulateHandler, type SimulationInput } from "./simulate.ts";
import { loadProgram } from "./slotFields.ts";
import { TextVariables } from "./textVariables.ts";
import { outputType } from "./typeInference.ts";
import { validateWorkspace } from "./validate.ts";

beforeAll(() => {
  registerBlocks("en");
});

const shop: Extract<Statement, { type: "suggest" }> = {
  type: "suggest",
  list: { type: "variable", scope: "guild", name: "shop" },
  only_matching: true,
};

const typing = (...actions: Statement[]): Handler => ({
  trigger: { type: "autocomplete", command: "shop", subcommand: "buy", option: "item" },
  actions,
});

const buy: Handler = {
  trigger: {
    type: "slash_subcommand",
    command: "shop",
    subcommand: "buy",
    description: "Buy an item",
    options: [
      { name: "item", description: "What to buy", kind: "string", required: true },
      { name: "count", description: "How many", kind: "integer", required: false },
      { name: "for", description: "For whom", kind: "user", required: false },
    ],
  },
  actions: [{ type: "reply", content: "Bought {option.item}", ephemeral: false }],
};

const program = (...handlers: Handler[]): Program => ({ version: 2, handlers }) as Program;

function opened(source: Program): Blockly.Workspace {
  const { workspace: state, incomplete } = openProgram(source, null);
  expect(incomplete).toEqual([]);
  const workspace = new Blockly.Workspace();
  loadProgram(state, workspace);
  return workspace;
}

const errors = (...handlers: Handler[]): string[] =>
  validateWorkspace(opened(program(...handlers)))
    .filter(({ severity }) => severity === "error")
    .map(({ message }) => message);

const withOption = (changes: object): Handler => {
  const copy = structuredClone(buy);
  if (copy.trigger.type === "slash_subcommand") {
    copy.trigger.options[0] = { ...copy.trigger.options[0]!, ...changes };
  }
  return copy;
};

describe("suggestions of an option", () => {
  it("go from blocks to the program and back", () => {
    const handlers = generateProgram(opened(program(buy, typing(shop)))).handlers;
    expect(handlers).toContainEqual(typing(shop));
    expect(errors(buy, typing(shop))).toEqual([]);
  });

  it("have the server's name in the activity log", () => {
    const { trigger } = typing();
    expect(serverTriggerLabel(trigger)).toBe('suggestions for "item" of /shop buy');
    expect(
      findHandlerIndexByTriggerLabel(program(buy, typing(shop)), serverTriggerLabel(trigger)),
    ).toBe(1);
  });

  it("need an option of a command that takes them", () => {
    const other = (option: string): Handler => ({
      trigger: { type: "autocomplete", command: "shop", subcommand: "buy", option },
      actions: [shop],
    });
    expect(errors(typing(shop))).toEqual(['No slash command named "/shop buy".']);
    expect(errors(buy, other("colour"))).toEqual(['"/shop buy" has no option named "colour".']);
    expect(errors(buy, other("for"))).toEqual([
      'Option "for" supports suggestions only for text, integer, or decimal kinds.',
    ]);
    expect(errors(buy, other("count"))).toEqual([]);
  });

  it("come from one place only", () => {
    expect(errors(withOption({ autocomplete: ["sword"] }), typing(shop))).toEqual([
      'Option "item" already has a list of choices or suggestions: remove it, or this trigger.',
    ]);
    expect(errors(buy, typing(shop), typing(shop))).toEqual([
      'Option "item" of "/shop buy" already has a trigger for its suggestions.',
    ]);
  });

  it("only read", () => {
    const write = (scope: "local" | "guild"): Statement => ({
      type: "set_variable",
      scope,
      name: "seen",
      value: { type: "option", name: "count" },
    });
    expect(errors(buy, typing(write("local"), shop))).toEqual([]);
    for (const refused of [write("guild"), buy.actions[0]!]) {
      expect(errors(buy, typing(refused, shop))).toEqual([
        expect.stringContaining("Suggestions are computed at each keystroke"),
      ]);
    }
    expect(errors({ ...buy, actions: [...buy.actions, shop] })).toEqual([
      expect.stringContaining("only works under “when someone types in an option”"),
    ]);
    expect(errors(buy, typing({ ...shop, list: { type: "option", name: "size" } }))).toEqual([
      'This command has no option named "size".',
    ]);
  });

  it("offer the options of the command, all but the typed one sometimes empty", () => {
    const workspace = opened(program(buy, typing({ ...shop, list: { type: "text", value: "a" } })));
    const list = workspace.getBlocksByType("value_text")[0]!;
    const variables = new TextVariables(workspace, "en").offered(list, "TEXT");
    const found = (token: string) => variables.find((variable) => variable.token === token);
    expect(found("{option.item}")?.availability).toBe("ready");
    expect(found("{option.count}")?.availability).toBe("sometimes");
  });

  it("know the type of the options they read", () => {
    const workspace = opened(
      program(buy, typing({ ...shop, list: { type: "option", name: "count" } })),
    );
    expect(outputType(workspace.getBlocksByType("value_option")[0]!)).toBe("Number");
  });
});

describe("simulated suggestions", () => {
  const input = (options: Record<string, string>, saved: unknown = null): SimulationInput => ({
    userName: "ada",
    userId: "420000000000000042",
    channelId: "111",
    channelName: "general",
    roleIds: [],
    options,
    variables: saved === null ? {} : { "guild:shop": JSON.stringify(saved) },
  });
  const suggested = (typed: string, list: unknown, statement: Statement = shop, command = buy) =>
    simulateHandler(
      program(command, typing(statement)),
      1,
      input({ item: typed }, list),
    ).actions.at(-1)?.summary;

  it("keep what contains the typed text", () => {
    const items = ["Sword", { name: "Shield", value: "s2" }, "Potion", "Sword", ""];
    expect(suggested("s", items)).toBe("Suggested: Sword, Shield");
    expect(suggested("zz", items)).toBe("Nothing to suggest.");
    expect(suggested("zz", items, { ...shop, only_matching: false })).toBe(
      "Suggested: Sword, Shield, Potion",
    );
  });

  it("stop at 25 and leave out what the option refuses", () => {
    const many = Array.from({ length: 30 }, (_, index) => `item ${index}`);
    expect(suggested("", many)?.split(", ")).toHaveLength(25);
    expect(suggested("", ["5", "six", 7], shop, withOption({ kind: "integer" }))).toBe(
      "Suggested: 5, 7",
    );
  });

  it("read a text with commas, and do not run the trigger of failed runs", () => {
    const words: Statement = { ...shop, list: { type: "text", value: "red, dark blue" } };
    expect(suggested("blue", null, words)).toBe("Suggested: dark blue");

    const failing = program(
      buy,
      typing({ type: "throw", message: { type: "text", value: "no" } }),
      {
        trigger: { type: "on_error" },
        actions: [{ type: "debug_log", message: "failed" }],
      },
    );
    const result = simulateHandler(failing, 1, input({ item: "" }));
    expect(result.error).toContain("no");
    expect(result.actions.map(({ type }) => type)).toEqual(["suggest"]);
  });
});
