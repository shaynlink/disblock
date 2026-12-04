import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import { previewStaticValue } from "./valuePreview.ts";

beforeAll(() => registerBlocks());

describe("previewStaticValue", () => {
  it("calculates deterministic literals without reading runtime context", () => {
    const workspace = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(
      {
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "value_math",
              fields: { OP: "multiply" },
              inputs: {
                LEFT: { block: { type: "value_number", fields: { NUM: 6 } } },
                RIGHT: { block: { type: "value_number", fields: { NUM: 7 } } },
              },
            },
          ],
        },
      },
      workspace,
    );
    expect(previewStaticValue(workspace.getTopBlocks(false)[0] ?? null)).toEqual({ value: 42 });
    workspace.dispose();
  });
});
