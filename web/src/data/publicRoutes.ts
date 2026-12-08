/**
 * The public site's languages, pages and URLs. Small on purpose: the router and the app
 * shell import it, so page copy lives in `landingData.ts` and the page chunks.
 */
import { TEMPLATE_CATALOG, templateSlug } from "../blocks/templateCatalog.ts";
import {
  BLOCK_CATEGORY_SLUG_LIST,
  type BlockCategorySlug,
  isBlockCategorySlug,
} from "./blockCategories.ts";
import { DOC_SLUGS, type DocSlug, isDocSlug } from "./docsMeta.ts";
import {
  BLOG_SLUGS,
  BLOG_TAGS,
  type BlogSlug,
  type BlogTag,
  isBlogSlug,
  isBlogTag,
} from "./blogMeta.ts";
import { TOOL_SLUGS, type ToolSlug, isToolSlug } from "./toolsMeta.ts";

export const DEFAULT_LOCALE = "en" as const;
export const SUPPORTED_LOCALES = ["en", "fr"] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];
export type LegalPageKind = "privacy" | "terms" | "legal";
export type DocPageKind = `docs/${DocSlug}`;
/** The block reference: its index, and one page per palette category. */
export type BlockReferencePageKind = "docs/blocks" | `docs/blocks/${BlockCategorySlug}`;
export type TemplatePageKind = `templates/${string}`;
/** The free Discord tools: their index, and one page per tool. */
export type ToolPageKind = "tools" | `tools/${ToolSlug}`;
/** The blog: its index, each article, and each topic tag page. */
export type BlogPageKind = "blog" | `blog/${BlogSlug}` | `blog/tag/${BlogTag}`;
export type PublicPageKind =
  | "landing"
  | LegalPageKind
  | "help"
  | DocPageKind
  | BlockReferencePageKind
  | "pricing"
  | "templates"
  | TemplatePageKind
  | "compare/botghost"
  | ToolPageKind
  | BlogPageKind;

export function docPageKind(slug: DocSlug): DocPageKind {
  return `docs/${slug}`;
}

export function blockCategoryPageKind(slug: BlockCategorySlug): BlockReferencePageKind {
  return `docs/blocks/${slug}`;
}

export function templatePageKind(slug: string): TemplatePageKind {
  return `templates/${slug}`;
}

export function toolPageKind(slug: ToolSlug): ToolPageKind {
  return `tools/${slug}`;
}

export function blogPostPageKind(slug: BlogSlug): BlogPageKind {
  return `blog/${slug}`;
}

export function blogTagPageKind(tag: BlogTag): BlogPageKind {
  return `blog/tag/${tag}`;
}

export const PUBLIC_PAGE_KINDS: readonly PublicPageKind[] = [
  "landing",
  "pricing",
  "templates",
  ...TEMPLATE_CATALOG.map((template) => templatePageKind(templateSlug(template.id))),
  "compare/botghost",
  "tools",
  ...TOOL_SLUGS.map(toolPageKind),
  "blog",
  ...BLOG_SLUGS.map(blogPostPageKind),
  ...BLOG_TAGS.map(blogTagPageKind),
  "privacy",
  "terms",
  "legal",
  "help",
  ...DOC_SLUGS.map(docPageKind),
  "docs/blocks",
  ...BLOCK_CATEGORY_SLUG_LIST.map(blockCategoryPageKind),
];

export function isPublicPageKind(value: string): value is PublicPageKind {
  return (PUBLIC_PAGE_KINDS as readonly string[]).includes(value);
}

export function isLegalPageKind(page: PublicPageKind): page is LegalPageKind {
  return page === "privacy" || page === "terms" || page === "legal";
}

/** The template slug of a template page, or null for every other page (the index included). */
export function templateSlugOf(page: PublicPageKind): string | null {
  return page.startsWith("templates/") ? page.slice("templates/".length) : null;
}

/** The tool of a tool page, or null for every other page (the tools index included). */
export function toolSlugOf(page: PublicPageKind): ToolSlug | null {
  if (!page.startsWith("tools/")) {
    return null;
  }
  const slug = page.slice("tools/".length);
  return isToolSlug(slug) ? slug : null;
}

/** The post slug of a blog article page, or null for the index, tag pages and other pages. */
export function blogSlugOf(page: PublicPageKind): BlogSlug | null {
  if (!page.startsWith("blog/") || page.startsWith("blog/tag/")) {
    return null;
  }
  const slug = page.slice("blog/".length);
  return isBlogSlug(slug) ? slug : null;
}

/** The tag of a blog topic page, or null for every other page. */
export function blogTagOf(page: PublicPageKind): BlogTag | null {
  if (!page.startsWith("blog/tag/")) {
    return null;
  }
  const tag = page.slice("blog/tag/".length);
  return isBlogTag(tag) ? tag : null;
}

export function isBlogPageKind(page: PublicPageKind): page is BlogPageKind {
  return page === "blog" || blogSlugOf(page) !== null || blogTagOf(page) !== null;
}

/** The article slug of a documentation page, or null for every other page. */
export function docSlugOf(page: PublicPageKind): DocSlug | null {
  if (!page.startsWith("docs/")) {
    return null;
  }
  const slug = page.slice("docs/".length);
  return isDocSlug(slug) ? slug : null;
}

export function isBlockReferencePageKind(page: PublicPageKind): page is BlockReferencePageKind {
  return page === "docs/blocks" || page.startsWith("docs/blocks/");
}

/** The category of a block reference page, or null for its index and every other page. */
export function blockCategoryOf(page: PublicPageKind): BlockCategorySlug | null {
  if (!page.startsWith("docs/blocks/")) {
    return null;
  }
  const slug = page.slice("docs/blocks/".length);
  return isBlockCategorySlug(slug) ? slug : null;
}

/** Where a block is documented: its category page, at the block's own anchor. */
export function blockDocsPath(locale: Locale, category: BlockCategorySlug, type: string): string {
  return `${publicRoutePath(locale, blockCategoryPageKind(category))}#${type}`;
}

export interface LocaleMeta {
  code: Locale;
  language: string;
  region?: string;
  label: string;
  shortLabel: string;
  htmlLang: string;
  hreflang: string;
  ogLocale: string;
  /** Route prefix inside React Router ("" for default locale, "/fr" for French). */
  routePrefix: string;
  /** Landing route path inside React Router (without trailing slash except root). */
  routePath: string;
  /** Canonical pathname on disk / CDN (trailing slash on locale directories). */
  canonicalPath: string;
}

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  en: {
    code: "en",
    language: "en",
    label: "English",
    shortLabel: "EN",
    htmlLang: "en",
    hreflang: "en",
    ogLocale: "en_US",
    routePrefix: "",
    routePath: "/",
    canonicalPath: "/",
  },
  fr: {
    code: "fr",
    language: "fr",
    region: "FR",
    label: "Français",
    shortLabel: "FR",
    htmlLang: "fr",
    hreflang: "fr",
    ogLocale: "fr_FR",
    routePrefix: "/fr",
    routePath: "/fr",
    canonicalPath: "/fr/",
  },
};

export function isLocale(value: string): value is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function publicRoutePath(locale: Locale, page: PublicPageKind): string {
  const prefix = LOCALE_META[locale].routePrefix;
  if (page === "landing") {
    return prefix || "/";
  }
  return `${prefix}/${page}`;
}

export function publicCanonicalPath(locale: Locale, page: PublicPageKind): string {
  const prefix = LOCALE_META[locale].routePrefix;
  if (page === "landing") {
    return prefix ? `${prefix}/` : "/";
  }
  return `${prefix}/${page}/`;
}

export function publicRouteFromPath(
  pathname: string,
): { page: PublicPageKind; locale: Locale } | null {
  const segments = pathname.split("/").filter(Boolean);
  const first = segments[0] ?? "";
  const locale = isLocale(first) && first !== DEFAULT_LOCALE ? first : DEFAULT_LOCALE;
  const rest = locale === DEFAULT_LOCALE ? segments : segments.slice(1);

  if (rest.length === 0) {
    return { page: "landing", locale };
  }
  const page = rest.join("/");
  if (page !== "landing" && isPublicPageKind(page)) {
    return { page, locale };
  }
  return null;
}

export function localeFromPath(pathname: string): Locale {
  const parsed = publicRouteFromPath(pathname);
  if (parsed) {
    return parsed.locale;
  }
  const segment = pathname.split("/").filter(Boolean)[0];
  if (segment && isLocale(segment) && segment !== DEFAULT_LOCALE) {
    return segment;
  }
  return DEFAULT_LOCALE;
}

export function localeUrl(
  siteUrl: string,
  locale: Locale,
  page: PublicPageKind = "landing",
): string {
  const base = siteUrl.replace(/\/+$/, "");
  return `${base}${publicCanonicalPath(locale, page)}`;
}
