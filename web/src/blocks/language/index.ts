/** The blocks' wording in each language, turned into what Blockly defines blocks with. */
import type { Locale } from "../../i18n/locales.ts";
import { BLOCK_TEXT_EN } from "./en.ts";
import { BLOCK_TEXT_FR } from "./fr.ts";
import { OPTION_OVERRIDES_FR, OPTION_TEXT_FR } from "./options.fr.ts";
import { type SourceCopy, translated } from "../../i18n/catalog.ts";
import { translatedOption } from "../labelText.ts";

export interface BlockArg {
  /** What a text field starts with, in English. */
  text?: string;
  type: string;
  name?: string;
  options?: ReadonlyArray<readonly [string, string]>;
}

export const BLOCK_TEXT: SourceCopy<Readonly<Record<string, readonly string[]>>> = {
  en: BLOCK_TEXT_EN,
  fr: BLOCK_TEXT_FR,
};

/** The lines of a block, `{FIELD}` marking each field and input. */
export function blockLines(type: string, locale: Locale): readonly string[] {
  const lines = translated(BLOCK_TEXT, "blocks", locale)[type];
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
  if (locale === "en") {
    return label;
  }
  if (locale === "fr") {
    return OPTION_OVERRIDES_FR[`${type}.${field}`]?.[label] ?? OPTION_TEXT_FR[label] ?? label;
  }
  return translatedOption(locale, type, field, label);
}
