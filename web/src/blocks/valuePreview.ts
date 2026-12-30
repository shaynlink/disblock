import type * as Blockly from "blockly";
import { collectionSlots } from "./collectionSlots.ts";
import { say } from "./wording.ts";

export type StaticLiteral =
  | string
  | number
  | boolean
  | null
  | StaticLiteral[]
  | { [key: string]: StaticLiteral };
export type StaticValuePreview = { value: StaticLiteral } | { reason: string };

const unknown = (
  reason = say(
    "Needs event data or a variable at runtime.",
    "Dépend des données de l'événement ou d'une variable, connues à l'exécution.",
  ),
): StaticValuePreview => ({
  reason,
});

function child(block: Blockly.Block, input: string): StaticValuePreview {
  const target = block.getInputTargetBlock(input);
  return (
    (target ? previewStaticValue(target) : null) ??
    unknown(say("Connect a value to preview it.", "Reliez une valeur pour l'afficher."))
  );
}

function valueOf(result: StaticValuePreview): StaticLiteral | undefined {
  return "value" in result ? result.value : undefined;
}

/** Evaluates only deterministic literal expressions. No runtime context is read in the editor. */
export function previewStaticValue(block: Blockly.Block | null): StaticValuePreview | null {
  if (!block || !block.outputConnection || !block.isEnabled()) return null;
  const text = (name: string) => String(block.getFieldValue(name) ?? "");
  switch (block.type) {
    case "value_text":
      return { value: text("TEXT") };
    case "value_number":
      return { value: Number(text("NUM")) };
    case "value_decimal":
      return { value: Number(text("VALUE")) };
    case "logic_boolean":
      return { value: text("VALUE") === "true" };
    case "value_null":
      return { value: null };
    case "value_empty_list":
      return { value: [] };
    case "value_empty_object":
      return { value: {} };
    case "value_list_of":
    case "value_object_of": {
      const values: StaticLiteral[] = [];
      for (const slot of collectionSlots(block.type, block.saveExtraState?.())) {
        const item = child(block, slot);
        if (!("value" in item)) return item;
        values.push(item.value);
      }
      return {
        value:
          block.type === "value_list_of"
            ? values
            : Object.fromEntries(values.map((item, index) => [text(`KEY${index}`), item])),
      };
    }
    case "value_concat": {
      const left = valueOf(child(block, "LEFT"));
      const right = valueOf(child(block, "RIGHT"));
      if (
        left === undefined ||
        right === undefined ||
        (typeof left !== "string" && typeof left !== "number" && typeof left !== "boolean") ||
        (typeof right !== "string" && typeof right !== "number" && typeof right !== "boolean")
      ) {
        return unknown(
          say(
            "Both inputs must be literal text, numbers, or booleans.",
            "Les deux valeurs doivent être des textes, des nombres ou des vrai / faux écrits tels quels.",
          ),
        );
      }
      return { value: String(left) + String(right) };
    }
    case "value_math": {
      const left = Number(valueOf(child(block, "LEFT")));
      const right = Number(valueOf(child(block, "RIGHT")));
      if (!Number.isFinite(left) || !Number.isFinite(right))
        return unknown(
          say(
            "Both operands must be literal numbers.",
            "Les deux valeurs doivent être des nombres écrits tels quels.",
          ),
        );
      const op = text("OP");
      const value =
        op === "add"
          ? left + right
          : op === "subtract"
            ? left - right
            : op === "multiply"
              ? left * right
              : op === "divide"
                ? left / right
                : op === "modulo"
                  ? left % right
                  : NaN;
      return Number.isFinite(value)
        ? { value }
        : unknown(
            say(
              "This calculation is not finite.",
              "Le résultat de ce calcul n'est pas un nombre fini.",
            ),
          );
    }
    case "value_number_unary": {
      const raw = Number(valueOf(child(block, "VALUE")));
      if (!Number.isFinite(raw))
        return unknown(
          say(
            "The operand must be a literal number.",
            "La valeur doit être un nombre écrit tel quel.",
          ),
        );
      const op = text("OP");
      const value =
        op === "abs"
          ? Math.abs(raw)
          : op === "round"
            ? Math.round(raw)
            : op === "floor"
              ? Math.floor(raw)
              : op === "ceil"
                ? Math.ceil(raw)
                : op === "sqrt"
                  ? Math.sqrt(raw)
                  : -raw;
      return Number.isFinite(value)
        ? { value }
        : unknown(
            say(
              "This calculation is not finite.",
              "Le résultat de ce calcul n'est pas un nombre fini.",
            ),
          );
    }
    case "value_text_op": {
      const raw = valueOf(child(block, "VALUE"));
      if (typeof raw !== "string")
        return unknown(
          say("The input must be literal text.", "La valeur doit être un texte écrit tel quel."),
        );
      const op = text("OP");
      if (op === "uppercase") return { value: raw.toUpperCase() };
      if (op === "lowercase") return { value: raw.toLowerCase() };
      if (op === "trim") return { value: raw.trim() };
      if (op === "reverse") return { value: Array.from(raw).reverse().join("") };
      if (op === "length") return { value: Array.from(raw).length };
      return unknown(
        say(
          "This transform is previewed when it runs.",
          "Cette transformation se voit à l'exécution.",
        ),
      );
    }
    default:
      return unknown();
  }
}

export function formatStaticValuePreview(result: StaticValuePreview | null): string | null {
  if (!result) return null;
  return "value" in result ? JSON.stringify(result.value) : result.reason;
}
