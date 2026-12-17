/** The bot's canvases. They are saved with the program, next to its blocks. */
import * as Blockly from "blockly";
import { type BotCanvas, MAX_CANVASES } from "../canvas/canvas.ts";
import { readCanvases } from "../canvas/read.ts";
import { CANVAS_BLOCK } from "./collectionSlots.ts";

/** The key of the canvases in a saved program. */
export const CANVASES_KEY = "disblock_canvases";

const CANVASES_CHANGE = "disblock_canvases_change";
const NO_CANVASES: readonly BotCanvas[] = [];

const canvasesOf = new WeakMap<Blockly.Workspace, readonly BotCanvas[]>();

export function botCanvases(workspace: Blockly.Workspace): readonly BotCanvas[] {
  return canvasesOf.get(workspace) ?? NO_CANVASES;
}

/** A block whose slots follow the arguments of its canvas. */
export interface CanvasBlock extends Blockly.Block {
  followCanvas_(): void;
}

export function canvasBlocks(workspace: Blockly.Workspace): CanvasBlock[] {
  return workspace.getBlocksByType(CANVAS_BLOCK) as CanvasBlock[];
}

/** A change of the canvases, so that it is saved and can be undone like any other. */
class CanvasesChange extends Blockly.Events.Abstract {
  override isBlank = false;
  override type = CANVASES_CHANGE;
  private readonly before: readonly BotCanvas[];
  private readonly after: readonly BotCanvas[];

  constructor(
    workspace: Blockly.Workspace,
    before: readonly BotCanvas[],
    after: readonly BotCanvas[],
  ) {
    super();
    this.workspaceId = workspace.id;
    this.before = before;
    this.after = after;
  }

  override run(forward: boolean): void {
    const workspace = this.getEventWorkspace_();
    const canvases = forward ? this.after : this.before;
    canvasesOf.set(workspace, canvases);
    Blockly.Events.fire(new CanvasesChange(workspace, canvases, canvases));
    // The blocks' own changes are undone with their own events, of the same group.
    canvasBlocks(workspace).forEach(redraw);
  }
}

function redraw(block: Blockly.Block): void {
  const field = block.getField("CANVAS");
  if (block instanceof Blockly.BlockSvg && field) {
    field.forceRerender();
  }
}

/** Replaces the canvases, and gives the blocks that send them the slots they now take. */
export function setBotCanvases(workspace: Blockly.Workspace, canvases: readonly BotCanvas[]): void {
  const before = botCanvases(workspace);
  if (before === canvases) {
    return;
  }
  canvasesOf.set(workspace, canvases);
  const group = Blockly.Events.getGroup();
  if (!group) {
    Blockly.Events.setGroup(true);
  }
  try {
    Blockly.Events.fire(new CanvasesChange(workspace, before, canvases));
    for (const block of canvasBlocks(workspace)) {
      block.followCanvas_();
      redraw(block);
    }
  } finally {
    if (!group) {
      Blockly.Events.setGroup(false);
    }
  }
}

/** Adds the canvases that blocks from elsewhere send, keeping the ones already there. */
export function addCanvases(workspace: Blockly.Workspace, state: unknown): void {
  const present = botCanvases(workspace);
  const added = readCanvases(state).filter(
    (canvas) => !present.some((known) => known.id === canvas.id),
  );
  if (added.length > 0) {
    setBotCanvases(workspace, [...present, ...added].slice(0, MAX_CANVASES));
  }
}

let registered = false;

/** Makes Blockly save and load the canvases with the blocks. */
export function registerBotCanvases(): void {
  if (registered) {
    return;
  }
  registered = true;
  Blockly.serialization.registry.register(CANVASES_KEY, {
    // Before the blocks, which show the names of the canvases they send.
    priority: Blockly.serialization.priorities.BLOCKS + 1,
    save: (workspace) => {
      const canvases = botCanvases(workspace);
      return canvases.length > 0 ? canvases : null;
    },
    load: (state, workspace) => {
      canvasesOf.set(workspace, readCanvases(state));
    },
    clear: (workspace) => {
      canvasesOf.delete(workspace);
    },
  });
}
