/** Picks a text in one language: English and French are written side by side, so none is forgotten. */
import type { Locale } from "../i18n/locales.ts";
import { sayText } from "../i18n/catalog.ts";
import type { MessageValues } from "../i18n/format.ts";
import { serverText } from "../i18n/serverText.ts";

/** English and French of a text; values fill its `{names}` (see `i18n/format.ts`). */
export type Say = (en: string, fr: string, values?: MessageValues) => string;

const PICKERS = new Map<Locale, Say>();

/** The picker of a language. It is the same function at each call, safe as an effect's dependency. */
export function sayIn(locale: Locale): Say {
  let picker = PICKERS.get(locale);
  if (!picker) {
    picker = (en, fr, values) => sayText(locale, en, fr, values);
    PICKERS.set(locale, picker);
  }
  return picker;
}

/**
 * A text the server saved in English and French, in a language: another one translates the
 * English. Older rows only have the English.
 */
export function savedText(en: string | null, fr: string | null, locale: Locale): string | null {
  return en === null ? null : serverText(en, fr, locale);
}
