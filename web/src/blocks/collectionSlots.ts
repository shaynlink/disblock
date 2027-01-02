/** Which blocks have a variable number of slots, without loading Blockly. */
import { DISCORD_LIMITS } from "../discord/discordLimits.ts";

export const LIST_ITEMS_MUTATOR = "disblock_list_items";
export const OBJECT_ENTRIES_MUTATOR = "disblock_object_entries";
export const SWITCH_CASES_MUTATOR = "disblock_switch_cases";
export const REPLACEMENTS_MUTATOR = "disblock_replacements";

interface Collection {
  /** What the value slots are called, a number following. */
  slot: string;
  /** What the slots that go with each one are called, in blocks that take pairs. */
  pair?: string;
  /** What the slots take, anything by default. */
  takes?: "String";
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
/** What the server takes in one block that replaces all. */
export const MAX_REPLACEMENTS = DISCORD_LIMITS.MAX_TEXT_REPLACEMENTS;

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
  value_text_replace_many: {
    slot: "FROM",
    pair: "TO",
    takes: "String",
    first: 0,
    min: 1,
    max: MAX_REPLACEMENTS,
    start: 2,
  },
};

/** The number of slots a block was saved with. */
export function sizeOf({ min, max, start }: Collection, state: unknown): number {
  const size = (state as { size?: unknown } | null | undefined)?.size;
  return typeof size === "number" && Number.isInteger(size)
    ? Math.min(Math.max(size, min), max)
    : start;
}

function numbered(type: string, extraState: unknown, name: "slot" | "pair" | "branch"): string[] {
  const collection = COLLECTIONS[type];
  const prefix = collection?.[name];
  return prefix
    ? Array.from(
        { length: sizeOf(collection, extraState) },
        (_, index) => `${prefix}${index + collection.first}`,
      )
    : [];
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
  return [...numbered(type, extraState, "slot"), ...numbered(type, extraState, "pair")];
}

/** The slots for actions of a saved block that has a variable number of them. */
export function collectionBranches(type: string, extraState: unknown): string[] {
  return numbered(type, extraState, "branch");
}

/** What one of a block's variable slots takes, or null for another input. */
export function collectionSlotType(type: string, input: string): "Any" | "String" | null {
  if (type === CANVAS_BLOCK) {
    return input.startsWith(CANVAS_SLOT) ? "Any" : null;
  }
  const collection = COLLECTIONS[type];
  const name = /^([A-Z]+)\d+$/.exec(input)?.[1];
  return collection && name && (name === collection.slot || name === collection.pair)
    ? (collection.takes ?? "Any")
    : null;
}
