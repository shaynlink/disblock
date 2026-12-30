/**
 * The documentation's articles: each language's are a chunk of their own, which only that
 * language's articles and help center load.
 */
import type { DocArticles } from "./docsData.ts";
import type { Locale } from "../i18n/locales.ts";
import { longRead, longReadFiles } from "../i18n/catalog.ts";

/**
 * The articles of a language. A language loads once and keeps its promise, which pages read
 * with `use`: React suspends them until the articles arrive, and only the first time.
 */
export const loadDocArticles: (locale: Locale) => Promise<DocArticles> = longRead(
  {
    en: () => import("./docsArticles.en.ts").then((mod) => mod.DOCS_EN),
    fr: () => import("./docsArticles.fr.ts").then((mod) => mod.DOCS_FR),
  },
  "docs",
);

/** The files of a language's articles, as the bundle names a chunk's module. */
export function docArticleSources(locale: Locale): string[] {
  return longReadFiles(
    { en: "src/data/docsArticles.en.ts", fr: "src/data/docsArticles.fr.ts" },
    "docs",
    locale,
  );
}
