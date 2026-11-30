import * as Blockly from "blockly";
import { sanitizeName } from "./blocks.ts";

function stripIds(state: Blockly.serialization.blocks.State): void {
  delete state.id;
  if (state.inputs) {
    for (const conn of Object.values(state.inputs)) {
      if (conn.block) {
        stripIds(conn.block);
      }
      if (conn.shadow) {
        stripIds(conn.shadow);
      }
    }
  }
  if (state.next?.block) {
    stripIds(state.next.block);
  }
  if (state.next?.shadow) {
    stripIds(state.next.shadow);
  }
}

function nextBottomY(workspace: Blockly.Workspace): number {
  let baseY = 40;
  for (const top of workspace.getTopBlocks(true)) {
    if (top instanceof Blockly.BlockSvg) {
      baseY = Math.max(baseY, top.getBoundingRectangle().bottom + 48);
    } else {
      baseY = Math.max(baseY, top.getRelativeToSurfaceXY().y + 180);
    }
  }
  return baseY;
}

/** True when `block` is an attached `action` step eligible for subflow extraction. */
export function canExtractToSubflow(block: Blockly.Block): boolean {
  if (block.isShadow() || block.getParent() === null || !block.previousConnection) {
    return false;
  }
  if (block.type === "subflow_call" && !block.getNextBlock()) {
    return false;
  }
  const checks = block.previousConnection.getCheck();
  return Array.isArray(checks) && checks.includes("action");
}

/**
 * Extracts `startBlock` and its trailing `next` chain into a new `subflow_def`,
 * replacing the extracted chain inline with a connected `subflow_call`.
 */
export function extractChainToSubflow(
  workspace: Blockly.Workspace,
  startBlock: Blockly.Block,
  rawName: string,
): { subflowBlock: Blockly.Block; callBlock: Blockly.Block } | null {
  if (!canExtractToSubflow(startBlock)) {
    return null;
  }

  const savedChain = Blockly.serialization.blocks.save(startBlock, {
    addCoordinates: false,
    addInputBlocks: true,
    addNextBlocks: true,
    saveIds: false,
  });
  if (!savedChain) {
    return null;
  }
  stripIds(savedChain);

  const subflowName = sanitizeName(rawName) || "helper";
  const parentConn = startBlock.previousConnection?.targetConnection ?? null;
  const subflowY = nextBottomY(workspace);

  const prevGroup = Blockly.Events.getGroup();
  if (!prevGroup) {
    Blockly.Events.setGroup(true);
  }
  try {
    const subflowBlock = Blockly.serialization.blocks.append(
      {
        type: "subflow_def",
        x: 40,
        y: subflowY,
        fields: { NAME: subflowName },
        inputs: { ACTIONS: { block: savedChain } },
      },
      workspace,
      { recordUndo: true },
    );

    startBlock.dispose(false);

    const callBlock = Blockly.serialization.blocks.append(
      {
        type: "subflow_call",
        x: 40,
        y: 40,
        fields: { NAME: subflowName },
      },
      workspace,
      { recordUndo: true },
    );

    if (parentConn && callBlock.previousConnection) {
      parentConn.connect(callBlock.previousConnection);
    }

    return { subflowBlock, callBlock };
  } finally {
    if (!prevGroup) {
      Blockly.Events.setGroup(false);
    }
  }
}
