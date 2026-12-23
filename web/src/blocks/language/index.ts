/** The blocks' wording in each language, turned into what Blockly defines blocks with. */
import type { Locale } from "../../data/publicRoutes.ts";
import { BLOCK_TEXT_EN } from "./en.ts";
import { BLOCK_TEXT_FR } from "./fr.ts";
import { OPTION_OVERRIDES_FR, OPTION_TEXT_FR } from "./options.fr.ts";

export interface BlockArg {
  type: string;
  name?: string;
  options?: ReadonlyArray<readonly [string, string]>;
}

const BLOCK_TEXT: Record<Locale, Readonly<Record<string, readonly string[]>>> = {
  en: BLOCK_TEXT_EN,
  fr: BLOCK_TEXT_FR,
};

/** What the switch block says before each of its values, and before the actions of that value. */
export const SWITCH_CASE_TEXT: Readonly<Record<Locale, readonly [string, string]>> = {
  en: ["if it is", "then"],
  fr: ["si c'est", "alors"],
};

/** The lines of a block, `{FIELD}` marking each field and input. */
export function blockLines(type: string, locale: Locale): readonly string[] {
  const lines = BLOCK_TEXT[locale][type];
  if (!lines) {
    throw new Error(`Block "${type}" has no ${locale} wording`);
  }
  return lines;
}

/** A line as a Blockly message: `{FIELD}` becomes the position of that argument. */
export function blocklyMessage(line: string, args: readonly BlockArg[]): string {
  return line
    .replaceAll("%", "%%")
    .replace(
      /\{(\w+)\}/g,
      (_match, name: string) => `%${args.findIndex((a) => a.name === name) + 1}`,
    );
}

/** A dropdown choice's label, given the English one. */
export function optionLabel(type: string, field: string, label: string, locale: Locale): string {
  return locale === "fr"
    ? (OPTION_OVERRIDES_FR[`${type}.${field}`]?.[label] ?? OPTION_TEXT_FR[label] ?? label)
    : label;
}
