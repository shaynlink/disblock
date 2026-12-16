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

/** The value slots of a saved block that has a variable number of them. */
export function collectionSlots(type: string, extraState: unknown): string[] {
  const collection = COLLECTIONS[type];
  return collection
    ? Array.from({ length: sizeOf(extraState) }, (_, index) => `${collection.slot}${index}`)
    : [];
}

/** Whether a block's slot is one of its variable ones. */
export function isCollectionSlot(type: string, input: string): boolean {
  const collection = COLLECTIONS[type];
  return collection !== undefined && new RegExp(`^${collection.slot}\\d+$`).test(input);
}
