import { blockDescriptionSources, loadBlockDescriptions } from "../data/blockReferenceCopy.ts";
import { blogPostSources, loadBlogPosts } from "../data/blogData.ts";
import { docArticleSources, loadDocArticles } from "../data/docsArticles.ts";
import { loadTemplateTexts, templateTextSources } from "../data/templateText.ts";
import { loadToolsCopy, toolsCopySources } from "../data/toolsData.ts";
import {
  type PublicPageKind,
  blockCategoryOf,
  docSlugOf,
  isBlogPageKind,
  isBlockReferencePageKind,
  isLegalPageKind,
  publicRouteFromPath,
  templateSlugOf,
  toolSlugOf,
} from "../data/publicRoutes.ts";
import { loadLocale } from "../i18n/catalog.ts";
import type { Locale } from "../i18n/locales.ts";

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
  blocks: () => import("./BlockReferencePage.tsx"),
  tools: () => import("./tools/ToolsIndexPage.tsx"),
  "tools/discord-embed-builder": () => import("./tools/EmbedBuilderTool.tsx"),
  "tools/discord-permissions-calculator": () => import("./tools/PermissionsCalculatorTool.tsx"),
  "tools/discord-timestamp-generator": () => import("./tools/TimestampGeneratorTool.tsx"),
  "tools/discord-text-formatting": () => import("./tools/TextFormattingTool.tsx"),
  blog: () => import("./BlogIndexPage.tsx"),
  "blog/post": () => import("./BlogPostPage.tsx"),
  "tools/discord-components-builder": () => import("./tools/ComponentsBuilderTool.tsx"),
  "tools/discord-snowflake-decoder": () => import("./tools/SnowflakeDecoderTool.tsx"),
  "tools/discord-color-picker": () => import("./tools/ColorPickerTool.tsx"),
  "tools/discord-slash-command-builder": () => import("./tools/SlashCommandBuilderTool.tsx"),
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
  blocks: "src/pages/BlockReferencePage.tsx",
  tools: "src/pages/tools/ToolsIndexPage.tsx",
  "tools/discord-embed-builder": "src/pages/tools/EmbedBuilderTool.tsx",
  "tools/discord-permissions-calculator": "src/pages/tools/PermissionsCalculatorTool.tsx",
  "tools/discord-timestamp-generator": "src/pages/tools/TimestampGeneratorTool.tsx",
  "tools/discord-text-formatting": "src/pages/tools/TextFormattingTool.tsx",
  blog: "src/pages/BlogIndexPage.tsx",
  "blog/post": "src/pages/BlogPostPage.tsx",
  "tools/discord-components-builder": "src/pages/tools/ComponentsBuilderTool.tsx",
  "tools/discord-snowflake-decoder": "src/pages/tools/SnowflakeDecoderTool.tsx",
  "tools/discord-color-picker": "src/pages/tools/ColorPickerTool.tsx",
  "tools/discord-slash-command-builder": "src/pages/tools/SlashCommandBuilderTool.tsx",
};

function publicPageModule(page: PublicPageKind): PublicPageModule {
  if (page === "landing" || page === "pricing" || page === "help" || page === "tools") {
    return page;
  }
  const tool = toolSlugOf(page);
  if (tool) {
    return `tools/${tool}`;
  }
  if (page === "blog" || page.startsWith("blog/tag/")) {
    return "blog";
  }
  if (isBlogPageKind(page)) {
    return "blog/post";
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
  if (isBlockReferencePageKind(page)) {
    return "blocks";
  }
  return "docs";
}

/** The help center, the articles and the block reference read the documentation's articles. */
function readsDocArticles(page: PublicPageKind): boolean {
  return page === "help" || docSlugOf(page) !== null || isBlockReferencePageKind(page);
}

/** The tools' index and every tool read the tools' copy. */
function readsToolsCopy(page: PublicPageKind): boolean {
  return page === "tools" || toolSlugOf(page) !== null;
}

/** The templates' index and every template read the templates' text. */
function readsTemplateTexts(page: PublicPageKind): boolean {
  return page === "templates" || templateSlugOf(page) !== null;
}

/** A block category page shows the blocks' descriptions in its language. */
function readsBlockDescriptions(page: PublicPageKind): boolean {
  return blockCategoryOf(page) !== null;
}

/** The blog index, tag pages and articles read the blog posts in their language. */
function readsBlogPosts(page: PublicPageKind): boolean {
  return isBlogPageKind(page);
}

/** The source files a page renders from, as the bundle names chunks' modules. */
export function publicPageSources(locale: Locale, page: PublicPageKind): string[] {
  const sources = [PUBLIC_PAGE_MODULE_SOURCES[publicPageModule(page)]];
  if (readsDocArticles(page)) {
    sources.push(...docArticleSources(locale));
  }
  if (readsToolsCopy(page)) {
    sources.push(...toolsCopySources(locale));
  }
  if (readsTemplateTexts(page)) {
    sources.push(...templateTextSources(locale));
  }
  if (readsBlogPosts(page)) {
    sources.push(...blogPostSources(locale));
  }
  if (readsBlockDescriptions(page)) {
    sources.push(...blockDescriptionSources(locale));
  }
  return sources;
}

/** Loads everything a page renders from: once it settles, the page renders without waiting. */
export async function loadPublicPage(locale: Locale, page: PublicPageKind): Promise<void> {
  await Promise.all([
    loadLocale(locale),
    PUBLIC_PAGE_MODULES[publicPageModule(page)](),
    readsDocArticles(page) ? loadDocArticles(locale) : null,
    readsBlockDescriptions(page) ? loadBlockDescriptions(locale) : null,
    readsToolsCopy(page) ? loadToolsCopy(locale) : null,
    readsTemplateTexts(page) ? loadTemplateTexts(locale) : null,
    readsBlogPosts(page) ? loadBlogPosts(locale) : null,
  ]);
}

/**
 * Starts downloading the page `pathname` leads to, if it is a public page. A failure is left to
 * the page itself, which reports it if the visitor does open it.
 */
export function prefetchPublicPage(pathname: string): void {
  const route = publicRouteFromPath(pathname);
  if (route) {
    loadPublicPage(route.locale, route.page).catch(() => undefined);
  }
}
