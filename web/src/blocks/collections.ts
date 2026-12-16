/**
 * The list and object blocks: a row of slots the user grows and shrinks with the block's own
 * + and − buttons. The number of slots is saved with the block.
 */
import * as Blockly from "blockly";
import {
  COLLECTIONS,
  DEFAULT_SIZE,
  LIST_ITEMS_MUTATOR,
  MAX_COLLECTION_SIZE,
  OBJECT_ENTRIES_MUTATOR,
  sizeOf,
} from "./collectionSlots.ts";
import { slotDefault } from "./slotDefaults.ts";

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
  const size = block.size_ + by;
  if (block.isInFlyout || !block.isEditable() || size < 0 || size > MAX_COLLECTION_SIZE) {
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
      const { slot } = COLLECTIONS[block.type];
      block
        .getInput(`${slot}${size - 1}`)
        ?.connection?.setShadowState(slotDefault("Any")?.shadow ?? null);
    }
  } finally {
    if (!group) {
      Blockly.Events.setGroup(false);
    }
  }
}

const mixin = {
  size_: 0,

  saveExtraState(this: CollectionBlock): { size: number } {
    return { size: this.size_ };
  },

  loadExtraState(this: CollectionBlock, state: unknown): void {
    this.resize_(sizeOf(state));
  },

  resize_(this: CollectionBlock, size: number): void {
    const { slot, key } = COLLECTIONS[this.type];
    while (this.size_ > size) {
      this.size_ -= 1;
      this.removeInput(`${slot}${this.size_}`);
    }
    while (this.size_ < size) {
      const input = this.appendValueInput(`${slot}${this.size_}`);
      if (key) {
        input
          .appendField(new Blockly.FieldTextInput(`key_${this.size_ + 1}`), `${key}${this.size_}`)
          .appendField(":");
      }
      this.size_ += 1;
    }
    this.moveInputBefore("BUTTONS", null);
  },
};

function addButtons(this: Blockly.Block): void {
  const block = this as CollectionBlock;
  const button = (source: string, alt: string, by: 1 | -1) =>
    new Blockly.FieldImage(source, 20, 20, alt, () => change(block, by));
  block
    .appendDummyInput("BUTTONS")
    .appendField(button(REMOVE_ICON, "−", -1))
    .appendField(button(ADD_ICON, "+", 1));
  block.resize_(DEFAULT_SIZE);
}

export function registerCollections(): void {
  for (const name of [LIST_ITEMS_MUTATOR, OBJECT_ENTRIES_MUTATOR]) {
    if (!Blockly.Extensions.isRegistered(name)) {
      Blockly.Extensions.registerMutator(name, { ...mixin }, addButtons);
    }
  }
}
