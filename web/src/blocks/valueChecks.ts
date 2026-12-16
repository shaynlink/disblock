/** Warnings about values that do not suit the slot they are in. */
import type * as Blockly from "blockly";
import type { AppCopy } from "../lib/i18nCopy.ts";
import { outputType } from "./typeInference.ts";
import { fitsSlot, slotCheck, slotType } from "./valueTypes.ts";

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
