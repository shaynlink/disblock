/** Warnings about values that do not suit the slot they are in. */
import type * as Blockly from "blockly";
import type { AppCopy } from "../lib/i18nCopy.ts";
import { outputType } from "./typeInference.ts";
import { fitsSlot, slotCheck, slotType } from "./valueTypes.ts";
import { variableWrites } from "./variableScope.ts";

export interface ValueWarning {
  blockId: string;
  message: string;
}

/** The reason a typed JSON text cannot be read, or null when it can or depends on the run. */
function jsonError(block: Blockly.Block): string | null {
  const source = block.getInputTargetBlock("VALUE");
  const text = source?.type === "value_text" ? String(source.getFieldValue("TEXT") ?? "") : "";
  if (text.trim() === "" || /\{[a-z][\w.:[\]-]*\}/i.test(text)) {
    return null;
  }
  try {
    JSON.parse(text);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Yes / no slots take any value: the bot reads an empty text, 0, "false" and "no" as false.
 */
export function valueWarnings(
  workspace: Blockly.Workspace,
  text: AppCopy["editor"]["issues"],
): ValueWarning[] {
  const warnings: ValueWarning[] = [];
  for (const block of workspace.getAllBlocks(false)) {
    if (!block.isEnabled()) {
      continue;
    }
    for (const input of block.inputList) {
      const value = input.connection?.targetBlock();
      const slot = slotType(block.type, input.name);
      const wanted = slot ? slotCheck(slot) : null;
      if (!value || !value.isEnabled() || wanted === null || wanted === "Boolean") {
        continue;
      }
      const got = outputType(value);
      if (got !== null && !fitsSlot(got, wanted)) {
        warnings.push({ blockId: value.id, message: text.wrongType(got, wanted) });
      }
    }
    const reason = block.type === "value_json_parse" ? jsonError(block) : null;
    if (reason !== null) {
      warnings.push({ blockId: block.id, message: text.invalidJson(reason) });
    }
  }
  return warnings;
}

/** Blocks that end a loop by themselves, or run others that may change any variable. */
const MAY_END_LOOP: ReadonlySet<string> = new Set([
  "flow_break",
  "flow_stop",
  "ask_confirmation",
  "flow_return",
  "flow_throw",
  "flow_assert",
  "subflow_call",
  "emit_custom_event",
  "stored_variable_set",
]);

/** Values that may change from one turn to the next without a write to a variable they name. */
const CHANGES_BY_ITSELF = /^(value_random|value_generate_uuid|stored_variable$|variable_keys$)/;

/** The names of the variables a value reads, in its own fields and in the text it holds. */
function namesRead(blocks: readonly Blockly.Block[]): Set<string> {
  const names = new Set<string>();
  for (const block of blocks) {
    if (block.getField("SCOPE")) {
      names.add(String(block.getFieldValue("NAME") ?? "").trim());
    }
    for (const input of block.inputList) {
      for (const field of input.fieldRow) {
        for (const [, name] of field.getText().matchAll(/\{[a-z]+:([^{}]+)\}/g)) {
          names.add(name!.trim());
        }
      }
    }
  }
  return names;
}

/** The "while" blocks whose condition cannot change once their loop has started. */
export function endlessLoops(workspace: Blockly.Workspace): string[] {
  return workspace
    .getBlocksByType("flow_while", false)
    .filter((loop) => {
      const condition = loop.getInputTargetBlock("CONDITION");
      if (!loop.isEnabled() || !condition) {
        return false;
      }
      const values = condition.getDescendants(false);
      if (values.some((block) => CHANGES_BY_ITSELF.test(block.type))) {
        return false;
      }
      const body = (loop.getInputTargetBlock("DO")?.getDescendants(false) ?? []).filter((block) =>
        block.isEnabled(),
      );
      const read = namesRead(values);
      return !body.some(
        (block) =>
          MAY_END_LOOP.has(block.type) || variableWrites(block).some(({ name }) => read.has(name)),
      );
    })
    .map((loop) => loop.id);
}
