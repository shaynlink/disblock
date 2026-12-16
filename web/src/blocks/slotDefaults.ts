import type * as Blockly from "blockly";
import type { SlotType } from "./valueTypes.ts";

type ConnectionState = Blockly.serialization.blocks.ConnectionState;

/** A field to type text in, inside a slot. A block dropped on it takes its place. */
export function text(value: string): ConnectionState {
  return { shadow: { type: "value_text", fields: { TEXT: value } } };
}

export function number(value: number): ConnectionState {
  return { shadow: { type: "value_number", fields: { NUM: value } } };
}

/** The field a slot starts with, or null for the slots only a block can fill. */
export function slotDefault(slot: SlotType): ConnectionState | null {
  switch (slot) {
    case "String":
    case "Any":
      return text("");
    case "Number":
      return number(0);
    default:
      return null;
  }
}
