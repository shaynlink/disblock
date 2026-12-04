import { DOC_ARTICLE_SOURCES, loadDocArticles } from "../data/docsArticles.ts";
import {
  type Locale,
  type PublicPageKind,
  docSlugOf,
  isLegalPageKind,
  publicRouteFromPath,
  templateSlugOf,
} from "../data/publicRoutes.ts";

/**
 * The code of each kind of public page, with its copy: a chunk of its own, so a page only
 * downloads its own text and the app shell none. `PublicPage` renders them lazily; the build
 * preloads a page's chunks with the app (`publicPageSources`), and links prefetch theirs.
 */
export const PUBLIC_PAGE_MODULES = {
  landing: () => import("./LandingPage.tsx"),
  pricing: () => import("./PricingPage.tsx"),
  templates: () => import("./TemplatePages.tsx"),
  compare: () => import("./ComparePage.tsx"),
  legal: () => import("./LegalPage.tsx"),
  help: () => import("./HelpCenterPage.tsx"),
  docs: () => import("./DocsArticlePage.tsx"),
};

type PublicPageModule = keyof typeof PUBLIC_PAGE_MODULES;

/** The source file behind each loader, as the bundle names a chunk's module. */
const PUBLIC_PAGE_MODULE_SOURCES: Record<PublicPageModule, string> = {
  landing: "src/pages/LandingPage.tsx",
  pricing: "src/pages/PricingPage.tsx",
  templates: "src/pages/TemplatePages.tsx",
  compare: "src/pages/ComparePage.tsx",
  legal: "src/pages/LegalPage.tsx",
  help: "src/pages/HelpCenterPage.tsx",
  docs: "src/pages/DocsArticlePage.tsx",
};

function publicPageModule(page: PublicPageKind): PublicPageModule {
  if (page === "landing" || page === "pricing" || page === "help") {
    return page;
  }
  if (isLegalPageKind(page)) {
    return "legal";
  }
  if (page === "templates" || templateSlugOf(page)) {
    return "templates";
  }
  if (page === "compare/botghost") {
    return "compare";
  }
  return "docs";
}

/** The help center and the articles read the documentation of their language. */
function readsDocArticles(page: PublicPageKind): boolean {
  return page === "help" || docSlugOf(page) !== null;
}

/** The source files a page renders from, as the bundle names chunks' modules. */
export function publicPageSources(locale: Locale, page: PublicPageKind): string[] {
  const sources = [PUBLIC_PAGE_MODULE_SOURCES[publicPageModule(page)]];
  if (readsDocArticles(page)) {
    sources.push(DOC_ARTICLE_SOURCES[locale]);
  }
  return sources;
}

/** Loads everything a page renders from: once it settles, the page renders without waiting. */
export async function loadPublicPage(locale: Locale, page: PublicPageKind): Promise<void> {
  await Promise.all([
    PUBLIC_PAGE_MODULES[publicPageModule(page)](),
    readsDocArticles(page) ? loadDocArticles(locale) : null,
  ]);
}

/** Starts downloading the page `pathname` leads to, if it is a public page. */
export function prefetchPublicPage(pathname: string): void {
  const route = publicRouteFromPath(pathname);
  if (route) {
    void loadPublicPage(route.locale, route.page);
  }
}
