/** Blockly's own texts (its context menu, its dialogs) in each language, from its own translations. */
import * as blocklyEnglish from "blockly/msg/en";
import * as blocklyFrench from "blockly/msg/fr";
import type { Locale, TranslatedLocale } from "../i18n/locales.ts";

type BlocklyFile = Readonly<Record<string, unknown>>;

const LOADERS: Readonly<Record<TranslatedLocale, () => Promise<BlocklyFile>>> = {
  id: () => import("blockly/msg/id"),
  da: () => import("blockly/msg/da"),
  de: () => import("blockly/msg/de"),
  "es-ES": () => import("blockly/msg/es"),
  "es-419": () => import("blockly/msg/es"),
  hr: () => import("blockly/msg/hr"),
  it: () => import("blockly/msg/it"),
  lt: () => import("blockly/msg/lt"),
  hu: () => import("blockly/msg/hu"),
  nl: () => import("blockly/msg/nl"),
  no: () => import("blockly/msg/nb"),
  pl: () => import("blockly/msg/pl"),
  "pt-BR": () => import("blockly/msg/pt-br"),
  ro: () => import("blockly/msg/ro"),
  fi: () => import("blockly/msg/fi"),
  "sv-SE": () => import("blockly/msg/sv"),
  vi: () => import("blockly/msg/vi"),
  tr: () => import("blockly/msg/tr"),
  cs: () => import("blockly/msg/cs"),
  el: () => import("blockly/msg/el"),
  bg: () => import("blockly/msg/bg"),
  ru: () => import("blockly/msg/ru"),
  uk: () => import("blockly/msg/uk"),
  hi: () => import("blockly/msg/hi"),
  th: () => import("blockly/msg/th"),
  "zh-CN": () => import("blockly/msg/zh-hans"),
  ja: () => import("blockly/msg/ja"),
  "zh-TW": () => import("blockly/msg/zh-hant"),
  ko: () => import("blockly/msg/ko"),
};

/** The texts of a Blockly language file, without its module's own keys. */
function blocklyTexts(file: BlocklyFile): Record<string, string> {
  return Object.fromEntries(
    Object.entries(file).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}

const MESSAGES = new Map<Locale, Record<string, string>>([
  ["en", blocklyTexts(blocklyEnglish)],
  ["fr", blocklyTexts(blocklyFrench)],
]);

/** Loads Blockly's texts in a language, once. */
export async function loadBlocklyMessages(locale: Locale): Promise<void> {
  if (MESSAGES.has(locale) || locale === "en" || locale === "fr") {
    return;
  }
  MESSAGES.set(locale, { ...MESSAGES.get("en"), ...blocklyTexts(await LOADERS[locale]()) });
}

/** Blockly's texts in a language, in English until they are loaded. */
export function blocklyMessages(locale: Locale): Record<string, string> {
  return MESSAGES.get(locale) ?? MESSAGES.get("en")!;
}
