/** Which blocks have a variable number of slots, without loading Blockly. */

export const LIST_ITEMS_MUTATOR = "disblock_list_items";
export const OBJECT_ENTRIES_MUTATOR = "disblock_object_entries";

/** The blocks with a variable number of slots, and what those slots are called. */
export const COLLECTIONS: Readonly<Record<string, { slot: string; key?: string }>> = {
  value_list_of: { slot: "ITEM" },
  value_object_of: { slot: "VALUE", key: "KEY" },
};

/** More would nest the compiled values too deep and make the block unreadable. */
export const MAX_COLLECTION_SIZE = 30;
export const DEFAULT_SIZE = 2;

/** The number of slots a block was saved with. */
export function sizeOf(state: unknown): number {
  const size = (state as { size?: unknown } | null | undefined)?.size;
  return typeof size === "number" && Number.isInteger(size)
    ? Math.min(Math.max(size, 0), MAX_COLLECTION_SIZE)
    : DEFAULT_SIZE;
}

/** The block that sends a canvas: it has a slot for each of its arguments. */
export const CANVAS_BLOCK = "message_canvas";
export const CANVAS_ARGS_MUTATOR = "disblock_canvas_args";

const CANVAS_SLOT = "ARG_";

/** An argument of a canvas, as a block that gives it a value remembers it. */
export interface CanvasSlot {
  id: string;
  name: string;
}

export function canvasSlotInput(arg: Pick<CanvasSlot, "id">): string {
  return `${CANVAS_SLOT}${arg.id}`;
}

/** The arguments a block was saved with. */
export function canvasSlotsOf(state: unknown): CanvasSlot[] {
  const args = (state as { args?: unknown } | null | undefined)?.args;
  return Array.isArray(args)
    ? args.flatMap(({ id, name }: Partial<Record<keyof CanvasSlot, unknown>>) =>
        typeof id === "string" && typeof name === "string" ? [{ id, name }] : [],
      )
    : [];
}

/** The value slots of a saved block that has a variable number of them. */
export function collectionSlots(type: string, extraState: unknown): string[] {
  if (type === CANVAS_BLOCK) {
    return canvasSlotsOf(extraState).map(canvasSlotInput);
  }
  const collection = COLLECTIONS[type];
  return collection
    ? Array.from({ length: sizeOf(extraState) }, (_, index) => `${collection.slot}${index}`)
    : [];
}

/** Whether a block's slot is one of its variable ones. */
export function isCollectionSlot(type: string, input: string): boolean {
  if (type === CANVAS_BLOCK) {
    return input.startsWith(CANVAS_SLOT);
  }
  const collection = COLLECTIONS[type];
  return collection !== undefined && new RegExp(`^${collection.slot}\\d+$`).test(input);
}
