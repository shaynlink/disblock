import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { Expr } from "../types.ts";
import { registerBlocks } from "./blocks.ts";
import { valueFits } from "./connections.ts";
import { generateProgram } from "./generate.ts";
import { loadProgram, withSlotFields } from "./slotFields.ts";
import { outputType } from "./typeInference.ts";
import { validateWorkspace } from "./validate.ts";

type BlockState = Blockly.serialization.blocks.State;

beforeAll(() => registerBlocks("en"));

function load(...blocks: BlockState[]): Blockly.Workspace {
  const workspace = new Blockly.Workspace();
  loadProgram({ blocks: { languageVersion: 0, blocks } }, workspace);
  return workspace;
}

/** A command that stores one value, and the value as the program holds it. */
function storing(value: BlockState, options: BlockState[] = []): Blockly.Workspace {
  const chained = options.reduceRight<BlockState | undefined>(
    (next, option) => ({ ...option, ...(next ? { next: { block: next } } : {}) }),
    undefined,
  );
  return load({
    type: "slash_command",
    fields: { NAME: "test", DESCRIPTION: "Test" },
    inputs: {
      ...(chained ? { OPTIONS: { block: chained } } : {}),
      ACTIONS: {
        block: {
          type: "variable_set",
          fields: { SCOPE: "local", NAME: "stored" },
          inputs: {
            VALUE: value.type === "value_text" ? { shadow: value } : { block: value },
          },
          next: { block: { type: "reply", fields: { CONTENT: "ok" } } },
        },
      },
    },
  });
}

function stored(value: BlockState): Expr {
  const [action] = generateProgram(storing(value)).handlers[0].actions;
  if (action.type !== "set_variable") {
    throw new Error("The value is not stored");
  }
  return action.value;
}

const typed = (text: string) => stored({ type: "value_text", fields: { TEXT: text } });

describe("typed values", () => {
  it.each([
    ["12", { type: "number", value: 12 }],
    ["-3", { type: "number", value: -3 }],
    ["1.5", { type: "decimal", value: "1.5" }],
    ["", { type: "text", value: "" }],
    ["007", { type: "text", value: "007" }],
    ["1.50", { type: "text", value: "1.50" }],
    ["12 points", { type: "text", value: "12 points" }],
    ["123456789012345678", { type: "text", value: "123456789012345678" }],
  ])("reads %j typed in a slot for any value", (text, expected) => {
    expect(typed(text)).toEqual(expected);
  });

  it("keeps a text block a text, whatever it holds", () => {
    const workspace = storing({
      type: "value_coalesce",
      inputs: {
        VALUE: { block: { type: "value_text", fields: { TEXT: "12" } } },
        FALLBACK: { shadow: { type: "value_text", fields: { TEXT: "12" } } },
      },
    });
    const [action] = generateProgram(workspace).handlers[0].actions;
    expect(action).toMatchObject({
      value: { value: { type: "text", value: "12" }, fallback: { type: "number", value: 12 } },
    });
  });

  it("accepts decimals in number fields", () => {
    expect(stored({ type: "value_number", fields: { NUM: 2.5 } })).toEqual({
      type: "decimal",
      value: "2.5",
    });
    expect(stored({ type: "value_number", fields: { NUM: 0.0000001 } })).toEqual({
      type: "decimal",
      value: "0.00000010000000000000",
    });
  });
});

describe("list and object blocks", () => {
  it("compiles a list in order, without nesting it too deep", () => {
    const size = 30;
    const inputs = Object.fromEntries(
      Array.from({ length: size }, (_, index) => [
        `ITEM${index}`,
        { shadow: { type: "value_text", fields: { TEXT: String(index) } } },
      ]),
    );
    const workspace = storing({ type: "value_list_of", extraState: { size }, inputs });
    expect(validateWorkspace(workspace).filter((issue) => issue.severity === "error")).toEqual([]);

    const items: unknown[] = [];
    const visit = (expr: Expr) => {
      if (expr.type === "list_concat") {
        visit(expr.left);
        visit(expr.right);
      } else if (expr.type === "list_append_native") {
        expect(expr.list).toEqual({ type: "empty_list" });
        items.push(expr.item.type === "number" ? expr.item.value : null);
      }
    };
    visit(stored({ type: "value_list_of", extraState: { size }, inputs }));
    expect(items).toEqual(Array.from({ length: size }, (_, index) => index));
  });

  it("compiles an object from its keys", () => {
    expect(
      stored({
        type: "value_object_of",
        extraState: { size: 2 },
        fields: { KEY0: "name", KEY1: "level" },
        inputs: {
          VALUE0: { shadow: { type: "value_text", fields: { TEXT: "{user.name}" } } },
          VALUE1: { shadow: { type: "value_text", fields: { TEXT: "3" } } },
        },
      }),
    ).toEqual({
      type: "object_merge",
      left: {
        type: "object_create",
        key: { type: "text", value: "name" },
        value: { type: "text", value: "{user.name}" },
      },
      right: {
        type: "object_create",
        key: { type: "text", value: "level" },
        value: { type: "number", value: 3 },
      },
    });
  });

  it("keeps the number of places when the program is saved and opened again", () => {
    const workspace = storing({ type: "value_list_of", extraState: { size: 0 } });
    const again = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(Blockly.serialization.workspaces.save(workspace), again);
    const [list] = again.getBlocksByType("value_list_of");
    expect(list.getInput("ITEM0")).toBeNull();
    expect(generateProgram(again).handlers[0].actions[0]).toMatchObject({
      value: { type: "empty_list" },
    });
  });
});

describe("slots", () => {
  it("get a field where one can be typed in, and keep their blocks", () => {
    const state = withSlotFields({
      type: "variable_set",
      inputs: { VALUE: { block: { type: "value_math" } } },
    });
    const value = state.inputs?.VALUE;
    expect(value?.shadow?.type).toBe("value_text");
    expect(value?.block?.inputs?.LEFT?.shadow?.type).toBe("value_number");
    expect(withSlotFields({ type: "logic_if_only" })).toEqual({ type: "logic_if_only" });
  });

  it("refuse what cannot work, and accept what reads as their type", () => {
    const workspace = new Blockly.Workspace();
    const output = (type: string) => workspace.newBlock(type).outputConnection!;
    const slot = (type: string, name: string) =>
      workspace.newBlock(type).getInput(name)!.connection!;
    expect(valueFits(slot("value_math", "LEFT"), output("value_list_of"))).toBe(false);
    expect(valueFits(slot("logic_if_only", "CONDITION"), output("value_number"))).toBe(false);
    expect(valueFits(slot("logic_if_only", "CONDITION"), output("logic_compare"))).toBe(true);
    expect(valueFits(slot("value_math", "LEFT"), output("value_text"))).toBe(true);
    expect(valueFits(slot("value_list_first", "LIST"), output("value_object_of"))).toBe(false);
    expect(valueFits(slot("variable_set", "VALUE"), output("value_object_of"))).toBe(true);
  });
});

describe("value types", () => {
  const option = (name: string, kind: string): BlockState => ({
    type: "command_option",
    fields: { NAME: name, KIND: kind, DESCRIPTION: "An option" },
  });

  it("follow the option or the variable a block reads", () => {
    const workspace = storing({ type: "value_option", fields: { NAME: "amount" } }, [
      option("who", "user"),
      option("amount", "integer"),
    ]);
    expect(outputType(workspace.getBlocksByType("value_option")[0])).toBe("Number");

    const read = workspace.newBlock("variable_get");
    read.setFieldValue("local", "SCOPE");
    read.setFieldValue("stored", "NAME");
    expect(outputType(read)).toBe("Number");
    read.setFieldValue("other", "NAME");
    expect(outputType(read)).toBeNull();
  });

  it("warn about a value that does not fit, without refusing the program", () => {
    const workspace = storing({
      type: "value_math",
      inputs: { LEFT: { block: { type: "value_empty_list" } } },
    });
    expect(workspace.getBlocksByType("value_math")[0].getInputTargetBlock("LEFT")?.type).toBe(
      "value_empty_list",
    );
    expect(validateWorkspace(workspace).map((issue) => issue.message)).toContain(
      "This slot takes a number, but the block in it gives a list.",
    );
  });

  it("warn about a JSON text that cannot be read", () => {
    const json = (text: string) =>
      validateWorkspace(
        storing({
          type: "value_json_parse",
          inputs: { VALUE: { shadow: { type: "value_text", fields: { TEXT: text } } } },
        }),
      ).filter((issue) => issue.message.startsWith("This text is not valid JSON"));
    expect(json('{"points": 10}')).toEqual([]);
    expect(json('{"points": {member:points}}')).toEqual([]);
    expect(json("{points: 10")).toHaveLength(1);
  });
});
