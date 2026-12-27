/** Which blocks have a variable number of slots, without loading Blockly. */

export const LIST_ITEMS_MUTATOR = "disblock_list_items";
export const OBJECT_ENTRIES_MUTATOR = "disblock_object_entries";
export const SWITCH_CASES_MUTATOR = "disblock_switch_cases";

interface Collection {
  /** What the value slots are called, a number following. */
  slot: string;
  /** The field that names each value. */
  key?: string;
  /** The actions that go with each value. */
  branch?: string;
  /** The number of the first slot. */
  first: number;
  min: number;
  max: number;
  /** How many slots a new block has, as one saved before their number could change. */
  start: number;
}

/** More would nest the compiled values too deep and make the block unreadable. */
export const MAX_COLLECTION_SIZE = 30;
/** What the server takes in one switch. */
export const MAX_SWITCH_CASES = 10;

/** The blocks with a variable number of slots, and what those slots are called. */
export const COLLECTIONS: Readonly<Record<string, Collection>> = {
  value_list_of: { slot: "ITEM", first: 0, min: 0, max: MAX_COLLECTION_SIZE, start: 2 },
  value_object_of: {
    slot: "VALUE",
    key: "KEY",
    first: 0,
    min: 0,
    max: MAX_COLLECTION_SIZE,
    start: 2,
  },
  logic_switch_three: {
    slot: "CASE",
    branch: "THEN",
    first: 1,
    min: 1,
    max: MAX_SWITCH_CASES,
    start: 3,
  },
};

/** The number of slots a block was saved with. */
export function sizeOf({ min, max, start }: Collection, state: unknown): number {
  const size = (state as { size?: unknown } | null | undefined)?.size;
  return typeof size === "number" && Number.isInteger(size)
    ? Math.min(Math.max(size, min), max)
    : start;
}

function numbered(type: string, extraState: unknown, name: "slot" | "branch"): string[] {
  const collection = COLLECTIONS[type];
  const prefix = collection?.[name];
  return prefix
    ? Array.from(
        { length: sizeOf(collection, extraState) },
        (_, index) => `${prefix}${index + collection.first}`,
      )
    : [];
}

/** The value slots of a saved block that has a variable number of them. */
export function collectionSlots(type: string, extraState: unknown): string[] {
  return numbered(type, extraState, "slot");
}

/** The slots for actions of a saved block that has a variable number of them. */
export function collectionBranches(type: string, extraState: unknown): string[] {
  return numbered(type, extraState, "branch");
}

/** Whether a block's slot is one of its variable ones. */
export function isCollectionSlot(type: string, input: string): boolean {
  const collection = COLLECTIONS[type];
  return collection !== undefined && new RegExp(`^${collection.slot}\\d+$`).test(input);
}
