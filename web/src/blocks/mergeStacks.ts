/**
 * Puts a changed list of actions where an older one was, keeping what only the blocks hold: the
 * comments, the regions, the blocks switched off and those that did not change.
 */
import * as Blockly from "blockly";
import { readStatement } from "./generate.ts";
import { chain } from "./programBlocks.ts";

type BlockState = Blockly.serialization.blocks.State;

/** A block of the older stack, out of the regions it is in. */
interface Item {
  block: Blockly.Block;
  /** The action it stands for, or null for a comment or a block switched off. */
  action: string | null;
  /** The regions around it, the outermost first. */
  regions: readonly Blockly.Block[];
}

interface Entry {
  state: BlockState;
  /** Null for a block the older stack did not have: its neighbours tell where it goes. */
  regions: readonly Blockly.Block[] | null;
}

/** One block with what it holds, without the ones below it. */
export function saveBlock(block: Blockly.Block): BlockState {
  const state = Blockly.serialization.blocks.save(block, { addNextBlocks: false });
  if (!state) {
    throw new Error(`Block "${block.type}" cannot be saved`);
  }
  return state;
}

function blocksOf(first: Blockly.Block | null): Blockly.Block[] {
  const blocks: Blockly.Block[] = [];
  for (let block = first; block; block = block.getNextBlock()) {
    blocks.push(block);
  }
  return blocks;
}

function itemsOf(first: Blockly.Block | null, regions: readonly Blockly.Block[] = []): Item[] {
  return blocksOf(first).flatMap((block): Item[] => {
    if (!block.isEnabled() || block.type === "editor_comment") {
      return [{ block, action: null, regions }];
    }
    return block.type === "editor_region"
      ? itemsOf(block.getInputTargetBlock("ACTIONS"), [...regions, block])
      : [{ block, action: JSON.stringify(readStatement(block).statement), regions }];
  });
}

/** The longest list of pairs that are alike, in the order of both lists. */
function pairsOf<T, U>(
  left: readonly T[],
  right: readonly U[],
  alike: (left: T, right: U) => boolean,
): [number, number][] {
  const lengths = Array.from({ length: left.length + 1 }, () =>
    Array.from({ length: right.length + 1 }, () => 0),
  );
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      lengths[i][j] = alike(left[i], right[j])
        ? lengths[i + 1][j + 1] + 1
        : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (alike(left[i], right[j])) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if (lengths[i + 1][j] >= lengths[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return pairs;
}

function takesActions(input: Blockly.Input): boolean {
  return (
    input.type === Blockly.inputs.inputTypes.STATEMENT &&
    Boolean(input.connection?.getCheck()?.includes("action"))
  );
}

/** The newer of two blocks of one type, with the older one's identity, notes and comments. */
export function mergeBlocks(older: Blockly.Block, newer: Blockly.Block): BlockState {
  const { id, icons, collapsed } = saveBlock(older);
  const state = saveBlock(newer);
  const inputs = { ...state.inputs };
  for (const input of newer.inputList) {
    if (!takesActions(input) || !older.getInput(input.name)) {
      continue;
    }
    const block = mergeStacks(
      older.getInputTargetBlock(input.name),
      newer.getInputTargetBlock(input.name),
    );
    if (block) {
      inputs[input.name] = { block };
    }
  }
  return {
    ...state,
    id,
    ...(icons ? { icons } : {}),
    ...(collapsed ? { collapsed } : {}),
    ...(Object.keys(inputs).length > 0 ? { inputs } : {}),
  };
}

/** What stands between two blocks that did not change. */
function betweenEntries(older: readonly Item[], newer: readonly Blockly.Block[]): Entry[] {
  const pairs = pairsOf(
    older,
    newer,
    (item, block) => item.action !== null && item.block.type === block.type,
  );
  const entries: Entry[] = [];
  let i = 0;
  let j = 0;
  for (const [nextOlder, nextNewer] of [...pairs, [older.length, newer.length] as const]) {
    for (const { action, block, regions } of older.slice(i, nextOlder)) {
      if (action === null) {
        entries.push({ state: saveBlock(block), regions });
      }
    }
    for (const block of newer.slice(j, nextNewer)) {
      entries.push({ state: saveBlock(block), regions: null });
    }
    const item = older[nextOlder];
    if (item && newer[nextNewer]) {
      entries.push({ state: mergeBlocks(item.block, newer[nextNewer]), regions: item.regions });
    }
    i = nextOlder + 1;
    j = nextNewer + 1;
  }
  return entries;
}

/** The regions two neighbours share: a new block between them goes inside. */
function sharedRegions(
  before: readonly Blockly.Block[],
  after: readonly Blockly.Block[],
): readonly Blockly.Block[] {
  const length = before.findIndex((region, index) => region !== after[index]);
  return length === -1 ? before : before.slice(0, length);
}

function withRegions(entries: readonly Entry[]): Required<Entry>[] {
  return entries.map((entry, index) => {
    if (entry.regions) {
      return entry;
    }
    const before = entries.slice(0, index).findLast(({ regions }) => regions)?.regions ?? [];
    const after = entries.slice(index).find(({ regions }) => regions)?.regions ?? [];
    return { state: entry.state, regions: sharedRegions(before, after) };
  });
}

/** Puts the blocks back in their regions. */
function nested(entries: readonly Required<Entry>[], depth = 0): BlockState[] {
  const states: BlockState[] = [];
  for (let start = 0; start < entries.length;) {
    const region = entries[start].regions?.[depth];
    let end = start + 1;
    while (region && end < entries.length && entries[end].regions?.[depth] === region) {
      end += 1;
    }
    if (region) {
      const block = chain(nested(entries.slice(start, end), depth + 1));
      states.push({ ...saveBlock(region), ...(block ? { inputs: { ACTIONS: { block } } } : {}) });
    } else {
      states.push(entries[start].state);
    }
    start = end;
  }
  return states;
}

/** The newer list of actions, with what only the older one holds. */
export function mergeStacks(
  older: Blockly.Block | null,
  newer: Blockly.Block | null,
): BlockState | null {
  const items = itemsOf(older);
  const blocks = blocksOf(newer);
  const actions = blocks.map((block) => JSON.stringify(readStatement(block).statement));
  const entries: Entry[] = [];
  let i = 0;
  let j = 0;
  const kept = pairsOf(items, actions, (item, action) => item.action === action);
  for (const [nextOlder, nextNewer] of [...kept, [items.length, blocks.length] as const]) {
    entries.push(...betweenEntries(items.slice(i, nextOlder), blocks.slice(j, nextNewer)));
    const item = items[nextOlder];
    if (item) {
      entries.push({ state: saveBlock(item.block), regions: item.regions });
    }
    i = nextOlder + 1;
    j = nextNewer + 1;
  }
  return chain(nested(withRegions(entries)));
}
