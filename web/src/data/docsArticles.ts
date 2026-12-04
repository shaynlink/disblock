/**
 * The documentation's articles: each language's are a chunk of their own, which only that
 * language's articles and help center load.
 */
import type { DocArticles } from "./docsData.ts";
import type { Locale } from "./publicRoutes.ts";

const DOC_ARTICLE_LOADERS: Record<Locale, () => Promise<DocArticles>> = {
  en: () => import("./docsArticles.en.ts").then((mod) => mod.DOCS_EN),
  fr: () => import("./docsArticles.fr.ts").then((mod) => mod.DOCS_FR),
};

const loadedDocArticles = new Map<Locale, Promise<DocArticles>>();

/**
 * The articles of a language. A language loads once and keeps its promise, which pages read
 * with `use`: React suspends them until the articles arrive, and only the first time.
 */
export function loadDocArticles(locale: Locale): Promise<DocArticles> {
  let articles = loadedDocArticles.get(locale);
  if (!articles) {
    articles = DOC_ARTICLE_LOADERS[locale]();
    loadedDocArticles.set(locale, articles);
  }
  return articles;
}

/** The source file of each language's articles, as the bundle names a chunk's module. */
export const DOC_ARTICLE_SOURCES: Record<Locale, string> = {
  en: "src/data/docsArticles.en.ts",
  fr: "src/data/docsArticles.fr.ts",
};
