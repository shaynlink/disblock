import * as Blockly from "blockly";
import { LANGUAGES_KEY, botLanguages } from "./botLanguages.ts";
import { appendBlock, loadProgram } from "./slotFields.ts";
import type { BotTemplate } from "./templates.ts";

function nextAppendY(workspace: Blockly.Workspace): number {
  const topBlocks = workspace.getTopBlocks(false);
  if (topBlocks.length === 0) {
    return 40;
  }
  let maxBottom = 0;
  for (const block of topBlocks) {
    if ("getBoundingRectangle" in block && typeof block.getBoundingRectangle === "function") {
      const bounds = block.getBoundingRectangle() as { bottom: number };
      maxBottom = Math.max(maxBottom, bounds.bottom);
    } else {
      const pos = block.getRelativeToSurfaceXY();
      maxBottom = Math.max(maxBottom, pos.y + 240);
    }
  }
  return Math.round(maxBottom + 60);
}

/** Insert a ready-made template into the workspace by adding to it or replacing it. */
export function insertTemplate(
  workspace: Blockly.Workspace,
  template: BotTemplate,
  values: Record<string, string>,
  mode: "append" | "replace",
): Blockly.Block | null {
  const state = template.build(values);
  if (mode === "replace") {
    // The languages are the bot's choice, not the template's.
    loadProgram({ ...state, [LANGUAGES_KEY]: botLanguages(workspace) }, workspace);
    return workspace.getTopBlocks(true)[0] ?? null;
  }

  const baseY = nextAppendY(workspace);
  const templateBlocks = state.blocks.blocks;
  const minY = Math.min(...templateBlocks.map((block) => block.y ?? 40));

  let firstInserted: Blockly.Block | null = null;
  Blockly.Events.setGroup(true);
  try {
    for (const block of templateBlocks) {
      const positioned: Blockly.serialization.blocks.State = {
        ...block,
        x: block.x ?? 40,
        y: (block.y ?? 40) - minY + baseY,
      };
      const created = appendBlock(positioned, workspace);
      if (!firstInserted) {
        firstInserted = created;
      }
    }
  } finally {
    Blockly.Events.setGroup(false);
  }
  return firstInserted;
}
