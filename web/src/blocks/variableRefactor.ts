import type * as Blockly from "blockly";
import type { Scope } from "../types.ts";
import { runGrouped } from "./catalog.ts";
import { isValidVariableName } from "./validate.ts";
import {
  analyzeWorkspace,
  placeholderScope,
  scopePlaceholderPrefix,
  variablePlaceholderPattern,
} from "./workspaceAnalysis.ts";

/** Blocks whose `SCOPE` and `NAME` fields name a variable. */
const VARIABLE_BLOCKS: ReadonlySet<string> = new Set([
  "variable_get",
  "variable_set",
  "variable_change",
  "logic_var_exists",
]);

/** Loops that name a variable of this run for their index or item. */
const LOOP_VARIABLE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  flow_repeat: ["INDEX_VAR"],
  flow_for_each: ["ITEM_VAR"],
  flow_for_each_value: ["ITEM_VAR", "INDEX_VAR"],
};

/** The variable a block reads, writes, checks or names as a loop's, if it is one of those. */
export function variableOfBlock(block: Blockly.Block): { scope: Scope; name: string } | null {
  if (VARIABLE_BLOCKS.has(block.type)) {
    const name = String(block.getFieldValue("NAME") ?? "").trim();
    const scope = (block.getFieldValue("SCOPE") as Scope | null) ?? "member";
    return name ? { scope, name } : null;
  }
  const loopFields = LOOP_VARIABLE_FIELDS[block.type];
  if (loopFields) {
    for (const loopField of loopFields) {
      const name = String(block.getFieldValue(loopField) ?? "").trim();
      if (name) return { scope: "local", name };
    }
  }
  return null;
}

export type RenameVariableResult =
  | { ok: true; blocks: number; placeholders: number }
  | { ok: false; reason: "invalid" | "unchanged" | "taken" };

/** Whether `to` can replace `from` in `scope`, before anything changes. */
export function checkVariableRename(
  workspace: Blockly.Workspace,
  scope: Scope,
  from: string,
  to: string,
): RenameVariableResult | null {
  if (!isValidVariableName(to)) {
    return { ok: false, reason: "invalid" };
  }
  if (to === from) {
    return { ok: false, reason: "unchanged" };
  }
  const taken = analyzeWorkspace(workspace).variables.some(
    (variable) => variable.scope === scope && variable.name === to,
  );
  return taken ? { ok: false, reason: "taken" } : null;
}

function renamePlaceholders(text: string, scope: Scope, from: string, to: string) {
  let count = 0;
  const renamed = text.replace(
    variablePlaceholderPattern(),
    (whole, prefix: string, name: string) => {
      if (placeholderScope(prefix) !== scope || name.trim() !== from) {
        return whole;
      }
      count += 1;
      return `{${scopePlaceholderPrefix(scope)}:${to}}`;
    },
  );
  return { renamed, count };
}

/**
 * Renames a variable everywhere the workspace uses it, disabled blocks included: the blocks
 * that read, write or check it, the loops that name it (this run's variables), and every
 * `{var:…}`, `{member:…}` or `{server:…}` placeholder in text. One undo reverts it all.
 * A name that is invalid, unchanged or already used in the scope changes nothing.
 */
export function renameVariable(
  workspace: Blockly.Workspace,
  scope: Scope,
  from: string,
  to: string,
): RenameVariableResult {
  const refused = checkVariableRename(workspace, scope, from, to);
  if (refused) {
    return refused;
  }

  return runGrouped(() => {
    let blocks = 0;
    let placeholders = 0;
    for (const block of workspace.getAllBlocks(false)) {
      let changed = false;
      if (VARIABLE_BLOCKS.has(block.type)) {
        const blockScope = (block.getFieldValue("SCOPE") as Scope | null) ?? "member";
        if (blockScope === scope && String(block.getFieldValue("NAME") ?? "").trim() === from) {
          block.setFieldValue(to, "NAME");
          changed = true;
        }
      }
      const loopFields = LOOP_VARIABLE_FIELDS[block.type];
      if (scope === "local" && loopFields) {
        for (const loopField of loopFields) {
          if (String(block.getFieldValue(loopField) ?? "").trim() === from) {
            block.setFieldValue(to, loopField);
            changed = true;
          }
        }
      }
      for (const input of block.inputList) {
        for (const field of input.fieldRow) {
          const value = field.getValue();
          if (typeof value !== "string" || !value.includes("{")) {
            continue;
          }
          const { renamed, count } = renamePlaceholders(value, scope, from, to);
          if (count > 0) {
            field.setValue(renamed);
            placeholders += count;
            changed = true;
          }
        }
      }
      if (changed) {
        blocks += 1;
      }
    }
    return { ok: true, blocks, placeholders };
  });
}
