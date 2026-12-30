/**
 * How a block's name reads in a translated language. The public block reference names blocks
 * without the editor's block definitions, so this module only reads the language's texts.
 */
import type { TranslatedLocale } from "../i18n/locales.ts";
import { catalogText } from "../i18n/catalog.ts";

/** A line of a block as a name, each `{FIELD}` written as `valueOf` gives it. */
export function lineText(line: string, valueOf: (field: string) => string): string {
  return line
    .replace(/\{(\w+)\}/g, (_match, field: string) => valueOf(field))
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A menu choice of a block in a translated language, given the English one. */
export function translatedOption(
  locale: TranslatedLocale,
  type: string,
  field: string,
  label: string,
): string {
  return (
    catalogText(locale, "blockOptions", `${type}.${field}: ${label}`) ??
    catalogText(locale, "blockOptions", label) ??
    label
  );
}
