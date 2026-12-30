/**
 * The templates' text in every language at once, for the build: page heads, Open Graph images,
 * `llms.txt`. The site's own pages load one language at a time, with `loadTemplateTexts`.
 */
import { translated } from "../i18n/catalog.ts";
import type { Locale } from "../i18n/locales.ts";
import { TEMPLATE_TEXT_EN } from "./templateText.en.ts";
import { TEMPLATE_TEXT_FR } from "./templateText.fr.ts";
import type { TemplateTexts } from "./templateText.ts";

export function templateTextsIn(locale: Locale): TemplateTexts {
  return translated({ en: TEMPLATE_TEXT_EN, fr: TEMPLATE_TEXT_FR }, "templates", locale);
}
