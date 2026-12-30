/** The words an empty field shows in grey: what to put in it. */
import type { Locale } from "../i18n/locales.ts";
import { symbolOf } from "./discordSymbols.ts";
import { type Pair, pairText } from "../i18n/catalog.ts";

const HINTS = {
  text: { en: "text", fr: "texte" },
  name: { en: "name", fr: "nom" },
  number: { en: "number", fr: "nombre" },
  list: { en: "a, b, c", fr: "a, b, c" },
  id: { en: "ID", fr: "ID" },
  choose: { en: "choose…", fr: "choisir…" },
  any: { en: "any", fr: "n'importe lequel" },
  link: { en: "https://…", fr: "https://…" },
  colour: { en: "colour", fr: "couleur" },
  emoji: { en: "emoji", fr: "emoji" },
  date: { en: "date", fr: "date" },
} as const satisfies Record<string, Pair>;

const NAMED: ReadonlyArray<readonly [RegExp, keyof typeof HINTS]> = [
  [/^(AUTOCOMPLETE|PARAMETERS|TAGS|KEYWORDS|ITEMS)$/, "list"],
  [/(^|_)URL$/, "link"],
  [/^EMOJI$/, "emoji"],
  [/^STARTS_AT$/, "date"],
  [/(^|_)NAME$|_VAR$/, "name"],
  [/(^|_)ID$/, "id"],
];

/** The triggers that wait for every channel when none is chosen. */
const ANY_CHANNEL = new Set(["voice_join", "voice_leave", "voice_move"]);

/** What an empty field of that kind and name shows on a block. */
export function fieldHint(
  blockType: string,
  fieldType: string,
  name: string,
  locale: Locale,
): string {
  switch (fieldType) {
    case "field_discord_resource":
      return pairText(HINTS[ANY_CHANNEL.has(blockType) ? "any" : "choose"], locale);
    case "field_hex_color":
      return pairText(HINTS.colour, locale);
    case "field_optional_number":
      return pairText(HINTS.number, locale);
    default: {
      const named = NAMED.find(([pattern]) => pattern.test(name))?.[1];
      return pairText(HINTS[named ?? (symbolOf(name) ? "id" : "text")], locale);
    }
  }
}
