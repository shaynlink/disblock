import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { Expr, Handler, Program, Statement } from "../types.ts";
import { registerBlocks } from "./blocks.ts";
import { estimateEditorCost } from "./editorCost.ts";
import { openProgram } from "./fromProgram.ts";
import { generateProgram, generateProgramWithMap } from "./generate.ts";
import { parseOwnButton } from "./ownButtons.ts";
import { getPreviewMessages } from "./preview.ts";
import {
  type SimulationInput,
  type SimulationResult,
  answerConfirmation,
  simulateHandler,
  turnPage,
} from "./simulate.ts";
import { loadProgram } from "./slotFields.ts";
import { validateWorkspace } from "./validate.ts";

beforeAll(() => {
  registerBlocks("en");
});

const reply = (content: string): Statement => ({ type: "reply", content, ephemeral: false });

const text = (value: string): Expr => ({ type: "text", value });

const set = (scope: "local" | "server", name: string, value: string): Statement => ({
  type: "set_variable",
  scope,
  name,
  value: text(value),
});

const confirm = (
  changes: Partial<Extract<Statement, { type: "confirm" }>> = {},
): Extract<Statement, { type: "confirm" }> => ({
  type: "confirm",
  content: "Ban {option.who}?",
  ephemeral: true,
  yes_label: "Ban",
  no_label: "Keep",
  style: "danger",
  then: [reply("Banned {option.who} for {var:why}")],
  else: [reply("Nothing done")],
  ...changes,
});

const paginate = (
  changes: Partial<Extract<Statement, { type: "paginate" }>> = {},
): Extract<Statement, { type: "paginate" }> => ({
  type: "paginate",
  title: "Shop of {user.name}",
  list: text("sword, shield, , bow"),
  per_page: 2,
  ephemeral: false,
  ...changes,
});

const command = (...actions: Statement[]): Handler => ({
  trigger: {
    type: "slash_command",
    name: "ban",
    description: "Ban a member",
    options: [{ name: "who", description: "Whom", kind: "string", required: true }],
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

const errors = (...handlers: Handler[]): string[] =>
  validateWorkspace(opened(program(...handlers)))
    .filter(({ severity }) => severity === "error")
    .map(({ message }) => message);

const input: SimulationInput = {
  userName: "ada",
  userId: "100000000000000001",
  channelId: "123456789012345678",
  channelName: "general",
  roleIds: [],
  options: { who: "bob" },
  variables: {},
};

const contents = (result: SimulationResult): string[] =>
  result.messages.map(({ content }) => content);

const labels = (result: SimulationResult, message = 0): Array<string | undefined> =>
  (result.messages[message]?.components ?? []).flatMap((row) =>
    row.type === "buttons" ? row.buttons.map(({ label }) => label) : [],
  );

describe("asking for a confirmation", () => {
  it("goes from blocks to the program and back", () => {
    const handler = command(set("local", "why", "spam"), confirm());
    expect(generateProgram(opened(program(handler))).handlers[0]?.actions).toEqual(handler.actions);
    expect(errors(handler)).toEqual([]);
  });

  it("has no block below it, for the run ends there", () => {
    const block = opened(program(command(confirm()))).getBlocksByType("ask_confirmation")[0]!;
    expect(block.nextConnection).toBeNull();
  });

  it("keeps the options and the variables of the run for the button clicked", () => {
    const source = program(command(set("local", "why", "spam"), confirm()));
    const { map } = generateProgramWithMap(opened(source));
    const asked = simulateHandler(source, 0, input, map);
    expect(contents(asked)).toEqual(["Ban bob?"]);
    expect(labels(asked)).toEqual(["Ban", "Keep"]);
    expect(asked.messages[0]?.ephemeral).toBe(true);

    const yes = answerConfirmation(source, asked.waiting!, true, map);
    expect(contents(yes)).toEqual(["Banned bob for spam"]);
    expect(yes.messages[0]?.blockId).toBeTruthy();
    expect(yes.waiting).toBeUndefined();
    expect(contents(answerConfirmation(source, asked.waiting!, false, map))).toEqual([
      "Nothing done",
    ]);
  });

  it("ends the run, even from inside a condition or a loop", () => {
    const loop: Statement = {
      type: "repeat",
      count: { type: "number", value: 3 },
      do: [confirm()],
    };
    const source = program(command(loop, reply("Never sent")));
    const asked = simulateHandler(source, 0, input);
    expect(contents(asked)).toEqual(["Ban bob?"]);
    expect(contents(answerConfirmation(source, asked.waiting!, false))).toEqual(["Nothing done"]);
  });

  it("can ask a second time, without the first writes coming back", () => {
    const again = confirm({ content: "Really?", then: [set("server", "bans", "1")] });
    const source = program(
      command(set("server", "asked", "1"), confirm({ then: [again], else: [] })),
    );
    const first = simulateHandler(source, 0, input);
    expect(first.variableWrites.map(({ name }) => name)).toEqual(["asked"]);
    const second = answerConfirmation(source, first.waiting!, true);
    expect(contents(second)).toEqual(["Really?"]);
    expect(second.variableWrites).toEqual([]);
    const done = answerConfirmation(source, second.waiting!, true);
    expect(done.variableWrites.map(({ name }) => name)).toEqual(["bans"]);
  });

  it("needs a person, two labels and a question", () => {
    const joined: Handler = { trigger: { type: "member_join" }, actions: [confirm()] };
    expect(errors(joined)).toContain(
      "Asking for a confirmation only works after a command, a button, a menu or a form.",
    );
    expect(errors(command(confirm({ content: " ", no_label: "", then: [], else: [] })))).toEqual([
      "Question cannot be empty.",
      "Button label cannot be empty.",
    ]);
    expect(errors(command(confirm({ yes_label: "x".repeat(81), then: [], else: [] })))).toEqual([
      "Button label exceeds Discord's 80-character limit (81/80).",
    ]);
  });

  it("answers the click before its branch: no form nor way out of a loop there", () => {
    const form: Statement = {
      type: "show_modal",
      id: "why",
      title: "Why?",
      inputs: [{ id: "reason", label: "Reason", style: "short", required: true }],
    };
    expect(errors(command(confirm({ then: [form], else: [] })))).toContain(
      "Opening a modal must happen before replying, updating, or waiting.",
    );
    const loop: Statement = {
      type: "repeat",
      count: { type: "number", value: 3 },
      do: [confirm({ then: [{ type: "break" }], else: [] })],
    };
    expect(errors(command(loop))).toHaveLength(1);
  });

  it("shows the question and both branches in the preview, and counts them", () => {
    const source = program(command(confirm()));
    expect(
      getPreviewMessages(source).map(({ content, condition }) => [content, condition]),
    ).toEqual([
      ["Ban {option.who}?", undefined],
      ["Banned {option.who} for {var:why}", "when they confirm"],
      ["Nothing done", "when they decline"],
    ]);
    expect(estimateEditorCost(source).discordRequests).toBe(3);
  });
});

describe("showing a list in pages", () => {
  it("goes from blocks to the program and back", () => {
    const handler = command(paginate(), reply("Done"));
    expect(generateProgram(opened(program(handler))).handlers[0]?.actions).toEqual(handler.actions);
    expect(errors(handler)).toEqual([]);
  });

  it("turns its pages without running anything", () => {
    const source = program(command(reply("Here it is"), paginate()));
    const first = simulateHandler(source, 0, input);
    expect(first.messages[1]?.embeds?.[0]).toMatchObject({
      title: "Shop of ada",
      description: "sword\nshield",
    });
    expect(labels(first, 1)).toEqual(["◀", "1 / 2", "▶"]);

    const row = first.messages[1]?.components?.[0];
    const next = row?.type === "buttons" && row.buttons[2]?.type === "action" && row.buttons[2].id;
    expect(parseOwnButton(String(next))).toEqual({ type: "page", message: 1, page: 1 });
    const second = turnPage(first, 1, 1);
    expect(second.messages[1]?.embeds?.[0]?.description).toBe("bow");
    expect(labels(second, 1)).toEqual(["◀", "2 / 2", "▶"]);
    expect(second.messages[0]).toBe(first.messages[0]);
    expect(second.trace).toBe(first.trace);
  });

  it("keeps the watermark of the free plan on every page", () => {
    const watermark = { iconUrl: "https://disblock.app/icon.png" };
    const first = simulateHandler(program(command(paginate())), 0, { ...input, watermark });
    const second = turnPage(first, 0, 1, watermark);
    expect(first.messages[0]?.embeds?.[0]?.footer).toBeDefined();
    expect(second.messages[0]?.embeds?.[0]?.footer).toEqual(first.messages[0]?.embeds?.[0]?.footer);
  });

  it("has no button for a single page, nor for an empty list", () => {
    const shown = (list: Expr) => simulateHandler(program(command(paginate({ list }))), 0, input);
    expect(labels(shown(text("sword")))).toEqual([]);
    const empty = shown({ type: "empty_list" });
    expect(labels(empty)).toEqual([]);
    expect(empty.messages[0]?.embeds?.[0]?.description).toBe("—");
  });

  it("refuses a value that is no list", () => {
    const list: Expr = { type: "number", value: 3 };
    expect(simulateHandler(program(command(paginate({ list }))), 0, input).error).toBe(
      "Pages need a list, or a text with commas.",
    );
  });

  it("needs a person and a title", () => {
    const joined: Handler = { trigger: { type: "member_join" }, actions: [paginate()] };
    expect(errors(joined)).toEqual([
      "Showing a list in pages only works after a command, a button, a menu or a form.",
    ]);
    expect(errors(command(paginate({ title: "" })))).toEqual(["List title cannot be empty."]);
  });
});

describe("the IDs of these buttons", () => {
  it("cannot be used by the buttons of a program", () => {
    const click: Handler = {
      trigger: { type: "button_click", id: "disblock:yes" },
      actions: [reply("Mine")],
    };
    expect(errors(click)).toEqual([
      'Button ID cannot start with "disblock:": Disblock keeps it for its own buttons.',
    ]);
  });

  it("are told from the others", () => {
    expect(parseOwnButton("yes")).toBeNull();
    expect(parseOwnButton("disblock:no")).toEqual({ type: "answer", confirmed: false });
    expect(parseOwnButton("disblock:0:count")).toBeNull();
  });
});
