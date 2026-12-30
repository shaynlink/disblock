import type { TemplateId } from "../blocks/templateCatalog.ts";
import { longRead, longReadFiles } from "../i18n/catalog.ts";
import type { Locale } from "../i18n/locales.ts";
import type { FaqItem } from "./landingData.ts";

/*
 * What the public site says about each template. The catalog's own text is for the editor's
 * dialog; a page explains the template to someone who does not know Disblock yet. Each
 * language's is a chunk of its own, which only that language's template pages load; the build
 * reads them all from `templateTextAll.ts`. Texts use the documentation's inline syntax.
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

/** The templates' text in one language, loaded once and read with `use`. */
export const loadTemplateTexts: (locale: Locale) => Promise<TemplateTexts> = longRead(
  {
    en: () => import("./templateText.en.ts").then((mod) => mod.TEMPLATE_TEXT_EN),
    fr: () => import("./templateText.fr.ts").then((mod) => mod.TEMPLATE_TEXT_FR),
  },
  "templates",
);

/** The files of a language's text, as the bundle names a chunk's module. */
export function templateTextSources(locale: Locale): string[] {
  return longReadFiles(
    { en: "src/data/templateText.en.ts", fr: "src/data/templateText.fr.ts" },
    "templates",
    locale,
  );
}
