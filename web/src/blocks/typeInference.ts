/** The type of a value block in its workspace, when it can be told before the bot runs. */
import type * as Blockly from "blockly";
import { VALUE_SIGNATURES, type ValueType } from "./valueTypes.ts";
import { completedCommand } from "./completedCommand.ts";

const OPTION_TYPES: Readonly<Record<string, ValueType>> = {
  integer: "Number",
  number: "Number",
  boolean: "Boolean",
};

const CONTEXT_TYPES: Readonly<Record<string, ValueType>> = {
  user_is_bot: "Boolean",
  channel_nsfw: "Boolean",
  user_created_timestamp: "Number",
  event_timestamp: "Number",
};

function optionType(block: Blockly.Block): ValueType | null {
  const name = String(block.getFieldValue("NAME") ?? "");
  const root = block.getRootBlock();
  const command = root.type === "autocomplete" ? completedCommand(root) : root;
  for (
    let option = command?.getInputTargetBlock("OPTIONS") ?? null;
    option;
    option = option.getNextBlock()
  ) {
    if (option.getFieldValue("NAME") === name) {
      return OPTION_TYPES[String(option.getFieldValue("KIND"))] ?? "String";
    }
  }
  return null;
}

/** The blocks that write a variable, and the slot holding what they write. */
const WRITERS: Readonly<Record<string, ValueType | { slot: string }>> = {
  variable_set: { slot: "VALUE" },
  variable_set_ttl: { slot: "VALUE" },
  variable_compare_and_set: { slot: "VALUE" },
  variable_change: "Number",
  variable_list_append: "Array",
  variable_list_remove: "Array",
  variable_object_set: "Object",
};

/** The one type every block writes in a variable, or null when they differ or none is known. */
export function variableOutputType(
  workspace: Blockly.Workspace,
  scope: string,
  name: string,
  seen: ReadonlySet<string> = new Set(),
): ValueType | null {
  const key = `${scope}:${name}`;
  if (seen.has(key)) {
    return null;
  }
  const found = new Set<ValueType | null>();
  for (const [type, written] of Object.entries(WRITERS)) {
    for (const writer of workspace.getBlocksByType(type)) {
      if (writer.getFieldValue("SCOPE") !== scope || writer.getFieldValue("NAME") !== name) {
        continue;
      }
      if (typeof written === "string") {
        found.add(written);
        continue;
      }
      const value = writer.getInputTargetBlock(written.slot);
      // What is typed in a slot may be a number or a text: both read the same.
      found.add(value && !value.isShadow() ? outputType(value, new Set([...seen, key])) : null);
    }
  }
  const [only] = found;
  return found.size === 1 ? only : null;
}

/** The common type of several slots of a block, or null when they differ. */
function commonType(
  block: Blockly.Block,
  slots: readonly string[],
  seen: ReadonlySet<string>,
): ValueType | null {
  const types = new Set(
    slots.map((slot) => {
      const value = block.getInputTargetBlock(slot);
      return value ? outputType(value, seen) : null;
    }),
  );
  const [only] = types;
  return types.size === 1 ? only : null;
}

/** The type a block reports, or null when only a run can tell. */
export function outputType(
  block: Blockly.Block,
  seen: ReadonlySet<string> = new Set(),
): ValueType | null {
  const fixed = VALUE_SIGNATURES[block.type]?.output;
  if (fixed) {
    return fixed;
  }
  switch (block.type) {
    case "value_option":
      return optionType(block);
    case "variable_get":
      return variableOutputType(
        block.workspace,
        String(block.getFieldValue("SCOPE")),
        String(block.getFieldValue("NAME")),
        seen,
      );
    case "value_current_context":
      return CONTEXT_TYPES[String(block.getFieldValue("FIELD"))] ?? "String";
    case "value_text_op":
      return block.getFieldValue("OP") === "length" ? "Number" : "String";
    case "logic_ternary":
      return commonType(block, ["WHEN_TRUE", "WHEN_FALSE"], seen);
    case "value_coalesce":
      return commonType(block, ["VALUE", "FALLBACK"], seen);
    default:
      return null;
  }
}
