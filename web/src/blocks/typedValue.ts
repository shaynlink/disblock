/** What a value typed on a block stands for: a number when it is written as one. */
import type * as Blockly from "blockly";
import { slotType } from "./valueTypes.ts";

/**
 * What is typed in a slot that takes any value is a number when it is written as one, as in
 * Scratch. Discord IDs stay text, and so does anything a number would not give back as typed:
 * `007`, `1.50`, `+5`.
 */
export function typedNumber(raw: string): number | null {
  const number = Number(raw);
  return raw !== "" && raw.length <= 15 && Number.isFinite(number) && String(number) === raw
    ? number
    : null;
}

/** The number typed in a slot that takes any value, or null when it holds a text. */
export function typedSlotNumber(field: Blockly.Block): number | null {
  if (field.type !== "value_text" || !field.isShadow()) {
    return null;
  }
  const slot = field.outputConnection?.targetConnection?.getParentInput();
  const holder = field.getParent();
  return slot && holder && slotType(holder.type, slot.name) === "Any"
    ? typedNumber(String(field.getFieldValue("TEXT") ?? ""))
    : null;
}

/**
 * A number written with a decimal comma, as a decimal point. `1,500` is fifteen hundred in
 * English and one and a half in French.
 */
export function withDecimalPoint(raw: string, locale: string): string {
  const grouped = locale !== "fr" && /^\s*-?\d{1,3}(,\d{3})+(\.\d+)?\s*$/.test(raw);
  return grouped || raw.includes(".") ? raw : raw.replace(/^(\s*-?\d*),(\d*\s*)$/, "$1.$2");
}
