/**
 * The list, object, switch and "replace all" blocks: a row of slots the user grows and shrinks
 * with the block's own + and − buttons. The number of slots is saved with the block.
 */
import * as Blockly from "blockly";
import {
  COLLECTIONS,
  LIST_ITEMS_MUTATOR,
  OBJECT_ENTRIES_MUTATOR,
  REPLACEMENTS_MUTATOR,
  sizeOf,
  SWITCH_CASES_MUTATOR,
} from "./collectionSlots.ts";
import { slotDefault } from "./slotDefaults.ts";
import { say } from "./wording.ts";

interface CollectionBlock extends Blockly.Block {
  size_: number;
  resize_(size: number): void;
}

function icon(path: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="9" fill="#fff" fill-opacity=".25"/><path d="${path}" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const ADD_ICON = icon("M10 6v8M6 10h8");
const REMOVE_ICON = icon("M6 10h8");

/** One click on + or −: a single step to undo. */
function change(block: CollectionBlock, by: 1 | -1): void {
  const { slot, pair, takes, first, min, max } = COLLECTIONS[block.type];
  const size = block.size_ + by;
  if (block.isInFlyout || !block.isEditable() || size < min || size > max) {
    return;
  }
  const before = JSON.stringify({ size: block.size_ });
  const group = Blockly.Events.getGroup();
  if (!group) {
    Blockly.Events.setGroup(true);
  }
  try {
    block.resize_(size);
    Blockly.Events.fire(
      new (Blockly.Events.get(Blockly.Events.BLOCK_CHANGE))(
        block,
        "mutation",
        null,
        before,
        JSON.stringify({ size }),
      ),
    );
    if (by > 0) {
      for (const name of pair ? [slot, pair] : [slot]) {
        block
          .getInput(`${name}${size - 1 + first}`)
          ?.connection?.setShadowState(slotDefault(takes ?? "Any")?.shadow ?? null);
      }
    }
  } finally {
    if (!group) {
      Blockly.Events.setGroup(false);
    }
  }
}

/** What follows the slots of a block: its buttons, then the input they come before, if any. */
const AFTER_SLOTS: Readonly<Record<string, string | null>> = {
  [LIST_ITEMS_MUTATOR]: null,
  [OBJECT_ENTRIES_MUTATOR]: null,
  [SWITCH_CASES_MUTATOR]: "DEFAULT",
  [REPLACEMENTS_MUTATOR]: null,
};

const mixin = (mutator: string) => ({
  size_: 0,

  saveExtraState(this: CollectionBlock): { size: number } {
    return { size: this.size_ };
  },

  loadExtraState(this: CollectionBlock, state: unknown): void {
    this.resize_(sizeOf(COLLECTIONS[this.type], state));
  },

  resize_(this: CollectionBlock, size: number): void {
    const { slot, pair, key, branch, first } = COLLECTIONS[this.type];
    while (this.size_ > size) {
      this.size_ -= 1;
      this.removeInput(`${slot}${this.size_ + first}`);
      if (branch) {
        this.removeInput(`${branch}${this.size_ + first}`);
      }
      if (pair) {
        this.removeInput(`${pair}${this.size_ + first}`);
        this.removeInput(`ROW${this.size_ + first}`);
      }
    }
    while (this.size_ < size) {
      if (pair) {
        this.appendEndRowInput(`ROW${this.size_ + first}`);
      }
      const input = this.appendValueInput(`${slot}${this.size_ + first}`);
      if (branch) {
        input.appendField(say("if it is", "si c'est"));
        this.appendStatementInput(`${branch}${this.size_ + first}`)
          .setCheck("action")
          .appendField(say("then", "alors"));
      }
      if (pair) {
        this.appendValueInput(`${pair}${this.size_ + first}`).appendField("→");
      }
      if (key) {
        input
          .appendField(new Blockly.FieldTextInput(`key_${this.size_ + 1}`), `${key}${this.size_}`)
          .appendField(":");
      }
      this.size_ += 1;
    }
    const after = AFTER_SLOTS[mutator];
    this.moveInputBefore("BUTTONS", null);
    if (after) {
      this.moveInputBefore(after, null);
    }
  },
});

function addButtons(this: Blockly.Block): void {
  const block = this as CollectionBlock;
  const button = (source: string, alt: string, by: 1 | -1) =>
    new Blockly.FieldImage(source, 20, 20, alt, () => change(block, by));
  block
    .appendDummyInput("BUTTONS")
    .appendField(button(REMOVE_ICON, "−", -1))
    .appendField(button(ADD_ICON, "+", 1));
  block.resize_(COLLECTIONS[block.type].start);
}

/** Registers the blocks' + and − buttons. */
export function registerCollections(): void {
  for (const name of Object.keys(AFTER_SLOTS)) {
    if (!Blockly.Extensions.isRegistered(name)) {
      Blockly.Extensions.registerMutator(name, mixin(name), addButtons);
    }
  }
}
