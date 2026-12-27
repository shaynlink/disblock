/**
 * The templates' text in every language at once, for the build: page heads, Open Graph images,
 * `llms.txt`. The site's own pages load one language at a time, with `loadTemplateTexts`.
 */
import type { Locale } from "./publicRoutes.ts";
import { TEMPLATE_TEXT_EN } from "./templateText.en.ts";
import { TEMPLATE_TEXT_FR } from "./templateText.fr.ts";
import type { TemplateTexts } from "./templateText.ts";

export const TEMPLATE_TEXT: Record<Locale, TemplateTexts> = {
  en: TEMPLATE_TEXT_EN,
  fr: TEMPLATE_TEXT_FR,
};
