import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import { getBlockCatalog } from "./catalog.ts";
import { generateProgram } from "./generate.ts";

beforeAll(() => {
  registerBlocks();
});

function workspaceFrom(state: object): Blockly.Workspace {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(state, workspace);
  return workspace;
}

describe("primitive utility blocks", () => {
  it("publishes the advanced numeric and text primitives in the catalog", () => {
    const types = new Set(getBlockCatalog().map((entry) => entry.type));
    for (const type of [
      "value_decimal",
      "value_number_unary",
      "value_number_binary",
      "value_clamp",
      "value_map_range",
      "value_random_decimal",
      "logic_number_test",
      "logic_between",
      "value_text_substring",
      "value_text_truncate",
      "value_parse_number",
    ]) {
      expect(types.has(type)).toBe(true);
    }
  });

  it("generates an exact-decimal expression tree from composed utility blocks", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "discount" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_number_binary",
                        fields: { OP: "percent_of" },
                        inputs: {
                          LEFT: { block: { type: "value_decimal", fields: { VALUE: "12.5" } } },
                          RIGHT: { block: { type: "value_number", fields: { NUM: 80 } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "set_variable",
        scope: "member",
        name: "discount",
        value: {
          type: "number_binary",
          op: "percent_of",
          left: { type: "decimal", value: "12.5" },
          right: { type: "number", value: 80 },
        },
      },
    ]);
  });
});
