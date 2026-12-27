import type { TemplateId } from "../blocks/templateCatalog.ts";
import type { FaqItem } from "./landingData.ts";
import type { Locale } from "./publicRoutes.ts";

/*
 * What the public site says about each template. The catalog's own text is for the editor's
 * dialog; a page explains the template to someone who does not know Disblock yet. Each
 * language's is a chunk of its own, which only that language's template pages load; the build
 * reads both from `templateTextAll.ts`. Texts use the documentation's inline syntax.
 */
export interface TemplateText {
  /** The template's name in this language, for cards and breadcrumbs. */
  name: string;
  /** The page's heading: what the visitor looked for. */
  title: string;
  seoTitle: string;
  seoDescription: string;
  summary: string;
  highlights: string[];
  /** What happens in Discord once the bot runs, step by step. */
  how: string[];
  /** Changes worth making to its blocks. */
  ideas: string[];
  faq: FaqItem[];
  /** The label and hint of each setup field, by key. */
  fields: Record<string, { label: string; hint: string }>;
}

export type TemplateTexts = Record<TemplateId, TemplateText>;

const TEMPLATE_TEXT_LOADERS: Record<Locale, () => Promise<TemplateTexts>> = {
  en: () => import("./templateText.en.ts").then((mod) => mod.TEMPLATE_TEXT_EN),
  fr: () => import("./templateText.fr.ts").then((mod) => mod.TEMPLATE_TEXT_FR),
};

const loadedTemplateTexts = new Map<Locale, Promise<TemplateTexts>>();

/** The templates' text in one language, loaded once and read with `use`. */
export function loadTemplateTexts(locale: Locale): Promise<TemplateTexts> {
  let texts = loadedTemplateTexts.get(locale);
  if (!texts) {
    texts = TEMPLATE_TEXT_LOADERS[locale]();
    loadedTemplateTexts.set(locale, texts);
  }
  return texts;
}

/** The source file of each language's text, as the bundle names a chunk's module. */
export const TEMPLATE_TEXT_SOURCES: Record<Locale, string> = {
  en: "src/data/templateText.en.ts",
  fr: "src/data/templateText.fr.ts",
};
