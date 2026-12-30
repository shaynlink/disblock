/**
 * The articles of every language, for the build: page heads, Open Graph images, `llms.txt`.
 * The site's own pages load one language at a time, from `loadDocArticles`.
 */
import "../i18n/allCatalogs.ts";
import { translated } from "../i18n/catalog.ts";
import type { DocArticles } from "./docsData.ts";
import { DOCS_EN } from "./docsArticles.en.ts";
import { DOCS_FR } from "./docsArticles.fr.ts";
import type { Locale } from "../i18n/locales.ts";

export function docsIn(locale: Locale): DocArticles {
  return translated({ en: DOCS_EN, fr: DOCS_FR }, "docs", locale);
}
