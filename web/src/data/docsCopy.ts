/**
 * The articles of every language at once, for the build: page heads, Open Graph images,
 * `llms.txt`. The site's own pages load one language at a time, from `DOC_ARTICLES`.
 */
import type { DocArticles } from "./docsData.ts";
import { DOCS_EN } from "./docsArticles.en.ts";
import { DOCS_FR } from "./docsArticles.fr.ts";
import type { Locale } from "./publicRoutes.ts";

export const DOCS_COPY: Record<Locale, DocArticles> = { en: DOCS_EN, fr: DOCS_FR };
