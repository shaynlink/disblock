import { describe, expect, it } from "vite-plus/test";
import type { Handler, Program } from "../types.ts";
import { applyChanges, readChanges } from "./programChanges.ts";

function command(name: string): Handler {
  return {
    trigger: { type: "slash_command", name, description: name, options: [] },
    actions: [],
  };
}

const PROGRAM: Program = {
  handlers: [command("a"), command("b"), command("c")],
  subflows: [{ name: "greet", actions: [] }],
};

const names = (program: Program) =>
  program.handlers.map(({ trigger }) => ("name" in trigger ? trigger.name : trigger.type));

describe("the changes an assistant asks for", () => {
  it("names handlers as they were before any change", () => {
    const changed = applyChanges(
      PROGRAM,
      readChanges([
        { action: "remove_handler", index: 0 },
        { action: "add_handler", handler: command("d") },
        { action: "replace_handler", index: 1, handler: command("B") },
      ]),
    );
    expect(names(changed.program)).toEqual(["B", "c", "d"]);
    expect(changed.written).toEqual([2, 0]);
    expect(changed.removed).toEqual([command("a")]);
    expect(names(PROGRAM)).toEqual(["a", "b", "c"]);
  });

  it("puts and removes subflows by name", () => {
    const changed = applyChanges(
      PROGRAM,
      readChanges([
        { action: "put_subflow", subflow: { name: "greet", parameters: ["who"], actions: [] } },
        { action: "put_subflow", subflow: { name: "bye", actions: [] } },
      ]),
    );
    expect(changed.program.subflows).toEqual([
      { name: "greet", parameters: ["who"], actions: [] },
      { name: "bye", actions: [] },
    ]);
    const emptied = applyChanges(
      PROGRAM,
      readChanges([{ action: "remove_subflow", name: "greet" }]),
    );
    expect(emptied.program.subflows).toEqual([]);
    expect(emptied.subflows).toEqual(["greet"]);
  });

  it.each([
    [[{ action: "remove_handler", index: 3 }], "There is no handler 3"],
    [
      [
        { action: "remove_handler", index: 1 },
        { action: "replace_handler", index: 1, handler: command("x") },
      ],
      "Handler 1 is changed twice",
    ],
    [[{ action: "remove_subflow", name: "nope" }], 'no subflow named "nope"'],
  ])("refuses what does not exist: %j", (changes, message) => {
    expect(() => applyChanges(PROGRAM, readChanges(changes))).toThrow(message);
  });

  it.each([
    [undefined, '"changes" must be a list'],
    [[], '"changes" must be a list'],
    [["add"], 'changes[0]: "action" must be one of'],
    [[{ action: "add_handler", handler: { trigger: "x" } }], 'changes[0]: "handler" must be'],
    [[{ action: "remove_handler", index: "1" }], 'changes[0]: "index" must be'],
    [[{ action: "put_subflow", subflow: { actions: [] } }], 'changes[0]: "subflow" must be'],
    [[{ action: "remove_subflow" }], 'changes[0]: "name" must be'],
  ])("says what is wrong with %j", (changes, message) => {
    expect(() => readChanges(changes)).toThrow(message);
  });
});
