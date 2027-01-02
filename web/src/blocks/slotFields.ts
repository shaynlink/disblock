/**
 * Gives every slot that can be typed in its field, as Scratch does: take a block out of the
 * slot and the field is there again. The palette's blocks come with theirs; programs saved,
 * shared or generated without them get them as they are loaded.
 */
import * as Blockly from "blockly";
import { showAllCalendarDays } from "./calendarDays.ts";
import { collectionSlots } from "./collectionSlots.ts";
import { showAllOptionLimits } from "./optionKinds.ts";
import { slotDefault } from "./slotDefaults.ts";
import { withMovedTranslations } from "./translations.ts";
import { type SlotType, slotType, VALUE_SIGNATURES } from "./valueTypes.ts";

type BlockState = Blockly.serialization.blocks.State;
type ConnectionState = Blockly.serialization.blocks.ConnectionState;

function completeConnection(connection: ConnectionState): ConnectionState {
  return connection.block
    ? { ...connection, block: withSlotFields(connection.block) }
    : { ...connection };
}

/**
 * A serialized block, the ones inside and below it included, with a field in every slot and its
 * translations where blocks keep them.
 */
export function withSlotFields(saved: BlockState): BlockState {
  const state = withMovedTranslations(saved);
  const inputs: Record<string, ConnectionState> = {};
  for (const [name, connection] of Object.entries(state.inputs ?? {})) {
    inputs[name] = completeConnection(connection);
  }
  const slots: [string, SlotType][] = [
    ...Object.entries(VALUE_SIGNATURES[state.type]?.slots ?? {}),
    ...collectionSlots(state.type, state.extraState).map((name): [string, SlotType] => [
      name,
      slotType(state.type, name) ?? "Any",
    ]),
  ];
  for (const [name, slot] of slots) {
    const field = inputs[name]?.shadow ? null : slotDefault(slot);
    if (field) {
      inputs[name] = { ...field, ...inputs[name] };
    }
  }
  return {
    ...state,
    ...(Object.keys(inputs).length > 0 ? { inputs } : {}),
    ...(state.next ? { next: completeConnection(state.next) } : {}),
  };
}

/**
 * Loads a whole program, replacing what the workspace holds. With `recordUndo`, undoing once
 * brings back what it held.
 */
export function loadProgram(
  state: object,
  workspace: Blockly.Workspace,
  { recordUndo = false }: { recordUndo?: boolean } = {},
): void {
  const { blocks } = state as { blocks?: { blocks?: BlockState[] } };
  const complete = Array.isArray(blocks?.blocks)
    ? { ...state, blocks: { ...blocks, blocks: blocks.blocks.map(withSlotFields) } }
    : state;
  Blockly.serialization.workspaces.load(complete, workspace, { recordUndo });
}

/** Adds one block, with what it holds, to the workspace. */
export function appendBlock(state: BlockState, workspace: Blockly.Workspace): Blockly.Block {
  return Blockly.serialization.blocks.append(withSlotFields(state), workspace, {
    recordUndo: true,
  });
}

/**
 * Draws the program again with the blocks as they are now defined, in another language for
 * instance. Nothing changed for the user: block ids, the view, the selection and the undo
 * history stay, and no event is sent.
 */
export function redrawProgram(workspace: Blockly.WorkspaceSvg): void {
  const state = Blockly.serialization.workspaces.save(workspace);
  const { scrollX, scrollY } = workspace;
  const selected = Blockly.common.getSelected();
  const selectedId = selected instanceof Blockly.BlockSvg ? selected.id : null;
  Blockly.Events.disable();
  try {
    Blockly.serialization.workspaces.load(state, workspace);
    showAllOptionLimits(workspace);
    showAllCalendarDays(workspace);
  } finally {
    Blockly.Events.enable();
  }
  workspace.scroll(scrollX, scrollY);
  if (selectedId) {
    workspace.getBlockById(selectedId)?.select();
  }
}
