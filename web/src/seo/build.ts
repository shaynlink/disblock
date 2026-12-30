/**
 * What the build writes for the public site: each page's HTML with its head,
 * the sitemap and robots.txt. `disblock-seo-prerender` in `vite.config.ts`
 * loads this module and writes its output to `dist/`.
 */
import { latestRelease } from "../data/releasePosts.ts";
import { changelogFeedLabel, changelogFeedLocale } from "../data/changelogFeed.ts";
import { BLOG_COPY } from "../data/blogData.ts";
import { BLOG_META, isBlogTagIndexable } from "../data/blogMeta.ts";
import {
  PUBLIC_PAGE_KINDS,
  type PublicPageKind,
  blogSlugOf,
  blogTagOf,
  docSlugOf,
  isBlogPageKind,
  isBlockReferencePageKind,
  localeUrl,
  publicRoutePath,
  templateSlugOf,
  toolSlugOf,
} from "../data/publicRoutes.ts";
import { NOT_FOUND_COPY } from "../data/notFoundCopy.ts";
import { DEFAULT_LOCALE, LOCALE_META, type Locale, SUPPORTED_LOCALES } from "../i18n/locales.ts";
import { publicPageSources } from "../pages/publicPageModules.ts";
import { notFoundPath, renderNotFoundHtml, renderPublicPageHtml } from "../prerender.ts";
import { agentSearchMeta } from "./agents.ts";
import { withAppLoader } from "./appLoader.ts";
import { buildJsonLd, publicPageLastModified, publicPageSeo } from "./pages.ts";
import { rssFilePath, rssUrl, rssXml } from "./rss.ts";
import { translated } from "../i18n/catalog.ts";

export { rssFilePath, rssUrl, rssXml };

export interface PublicPageEntry {
  page: PublicPageKind;
  locale: Locale;
}

/** Every public page in every language, in build order. */
export function publicPageEntries(): PublicPageEntry[] {
  return PUBLIC_PAGE_KINDS.flatMap((page) => SUPPORTED_LOCALES.map((locale) => ({ page, locale })));
}

/** Tag pages stay out of the sitemap and carry `noindex, follow` until they reach 3 posts. */
export function isIndexablePage(page: PublicPageKind): boolean {
  const tag = blogTagOf(page);
  return tag ? isBlogTagIndexable(tag) : true;
}

/** Where the build writes a page, relative to `dist/`: `fr/pricing/index.html`. */
export function pageFilePath(locale: Locale, page: PublicPageKind): string {
  return `${publicRoutePath(locale, page).replace(/^\/+/, "")}index.html`;
}

/** The social card the build draws for a page, relative to `dist/`; null for the landing. */
export function generatedOgImagePath(locale: Locale, page: PublicPageKind): string | null {
  return page === "landing" ? null : `og/${locale}/${page}.png`;
}

/** The social card of a page: the landing keeps its designed `public/og-image.png`. */
export function ogImageFilePath(locale: Locale, page: PublicPageKind): string {
  return generatedOgImagePath(locale, page) ?? "og-image.png";
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Sitemap weight of a page. */
function sitemapEntry(page: PublicPageKind, locale: Locale) {
  if (page === "landing") {
    return { priority: locale === DEFAULT_LOCALE ? "1.0" : "0.9", changefreq: "weekly" };
  }
  if (page === "pricing") {
    return { priority: "0.9", changefreq: "monthly" };
  }
  if (page === "help" || page === "templates" || page === "tools" || page === "blog") {
    return { priority: page === "blog" ? "0.8" : "0.7", changefreq: "weekly" };
  }
  if (
    docSlugOf(page) ||
    blogSlugOf(page) ||
    templateSlugOf(page) ||
    toolSlugOf(page) ||
    page === "compare/botghost"
  ) {
    return { priority: blogSlugOf(page) ? "0.7" : "0.6", changefreq: "monthly" };
  }
  if (isBlockReferencePageKind(page)) {
    return { priority: "0.5", changefreq: "monthly" };
  }
  return { priority: "0.4", changefreq: "monthly" };
}

function alternates(siteUrl: string, page: PublicPageKind, tag: string): string[] {
  const links = SUPPORTED_LOCALES.map(
    (locale) =>
      `<${tag} rel="alternate" hreflang="${escapeHtml(LOCALE_META[locale].hreflang)}" href="${escapeHtml(localeUrl(siteUrl, locale, page))}" />`,
  );
  links.push(
    `<${tag} rel="alternate" hreflang="x-default" href="${escapeHtml(localeUrl(siteUrl, DEFAULT_LOCALE, page))}" />`,
  );
  return links;
}

/** Canonical, alternates, Open Graph, Twitter card and JSON-LD of a page. */
export function seoHead(siteUrl: string, locale: Locale, page: PublicPageKind): string {
  const seo = publicPageSeo(locale, page);
  const canonical = localeUrl(siteUrl, locale, page);
  const ogImageUrl = `${siteUrl}/${ogImageFilePath(locale, page)}`;
  const jsonLd = JSON.stringify(buildJsonLd(siteUrl, locale, page)).replaceAll("<", "\\u003c");
  const otherLocales = SUPPORTED_LOCALES.filter((other) => other !== locale).map(
    (other) =>
      `<meta property="og:locale:alternate" content="${escapeHtml(LOCALE_META[other].ogLocale)}" />`,
  );
  // Give indexable pages their full, useful search preview. `max-image-preview:large`
  // lets Google use the page's 1200×630 social card in Discover and image previews;
  // the other directives keep the default unrestricted text and video previews explicit.
  // Pages intentionally kept out of the index (thin blog tag archives) must not inherit
  // those directives: `noindex` remains the only indexing signal for them.
  const robots = isIndexablePage(page)
    ? [
        `<meta name="robots" content="max-image-preview:large, max-snippet:-1, max-video-preview:-1" />`,
      ]
    : [`<meta name="robots" content="noindex, follow" />`];
  const blogSlug = blogSlugOf(page);
  const releasePage = blogTagOf(page) === "changelog" || blogSlug?.startsWith("release-");
  const rss = isBlogPageKind(page)
    ? [
        `<link rel="alternate" type="application/rss+xml" title="${escapeHtml(translated(BLOG_COPY, "blogPage", locale).rss.title)}" href="${escapeHtml(rssUrl(siteUrl, locale))}" />`,
        `<link rel="alternate" type="application/rss+xml" hreflang="${changelogFeedLocale(locale)}" title="${escapeHtml(changelogFeedLabel(locale, translated(BLOG_COPY, "blogPage", locale).changelogRss.title))}" href="${escapeHtml(rssUrl(siteUrl, locale, "changelog"))}" />`,
      ]
    : [];
  if (releasePage) rss.reverse();
  const articleDates = blogSlug
    ? [
        `<meta property="article:published_time" content="${BLOG_META[blogSlug].published}" />`,
        `<meta property="article:modified_time" content="${BLOG_META[blogSlug].updated}" />`,
      ]
    : [];

  return [
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    `<meta name="disblock-revision" content="${escapeHtml(import.meta.env.VITE_RELEASE_VERSION ?? "local")}" />`,
    `<meta name="disblock-version" content="${latestRelease?.version ?? ""}" />`,
    ...robots,
    ...rss,
    ...alternates(siteUrl, page, "link"),
    `<meta property="og:type" content="${docSlugOf(page) || blogSlug ? "article" : "website"}" />`,
    ...articleDates,
    `<meta property="og:site_name" content="Disblock" />`,
    `<meta property="og:locale" content="${escapeHtml(LOCALE_META[locale].ogLocale)}" />`,
    ...otherLocales,
    `<meta property="og:title" content="${escapeHtml(seo.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(seo.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImageUrl)}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtml(seo.ogImageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(seo.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(seo.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(seo.ogImageAlt)}" />`,
    ...agentSearchMeta(siteUrl, locale).map(
      ([name, content]) => `<meta name="${name}" content="${escapeHtml(content)}" />`,
    ),
    `<script type="application/ld+json">${jsonLd}</script>`,
  ]
    .map((line) => `    ${line}`)
    .join("\n");
}

/** What the bundle holds, for a page's document to preload. */
export interface BuiltAssets {
  /** The URLs of the chunk holding a source file and of every chunk it imports. */
  chunksOf: (source: string) => readonly string[];
  /** The URL of a font file, by its name without hash: `inter-latin-wght-normal`. */
  fontUrl: (file: string) => string;
}

/**
 * The fonts a page may draw with, by what its markup uses: body text in Instrument Sans,
 * `font-display` headings in Bricolage Grotesque, code in JetBrains Mono. Only the Latin
 * files, which hold every character of English and French.
 */
const PAGE_FONTS: ReadonlyArray<{ file: string; drawsWith: (markup: string) => boolean }> = [
  { file: "instrument-sans-latin-wght-normal", drawsWith: () => true },
  {
    file: "bricolage-grotesque-latin-wght-normal",
    drawsWith: (markup) => markup.includes("font-display"),
  },
  {
    file: "jetbrains-mono-latin-wght-normal",
    drawsWith: (markup) => /font-mono|<(?:code|kbd|pre|samp)[\s>]/.test(markup),
  },
];

const STYLESHEET = /[ \t]*<link rel="stylesheet"/;

/**
 * Preloads of the fonts `markup` draws with: the browser otherwise finds them only once the
 * stylesheet has arrived and the page is laid out, so they download alongside it instead.
 */
function fontPreloads(markup: string, fontUrl: (file: string) => string): string {
  return PAGE_FONTS.filter((font) => font.drawsWith(markup))
    .map(
      (font) =>
        `    <link rel="preload" as="font" type="font/woff2" crossorigin href="${escapeHtml(fontUrl(font.file))}">\n`,
    )
    .join("");
}

/** What sets one document of the build apart from the others. */
interface DocumentParts {
  locale: Locale;
  title: string;
  description: string;
  /** What replaces the head's SEO block. */
  head: string;
  markup: string;
  /** The path the markup was rendered for. */
  path: string;
  preloads: readonly string[];
  appForSignedIn: boolean;
}

/**
 * The built `index.html` turned into a document of its own, its markup prerendered. `#root`
 * names the path it was rendered for: `main.tsx` hydrates it only on that URL. The head
 * preloads the page's fonts, and the app's loader the chunks the page renders from.
 */
function prerenderedDocument(indexHtml: string, assets: BuiltAssets, parts: DocumentParts): string {
  if (!STYLESHEET.test(indexHtml)) {
    throw new Error("The built index.html has no stylesheet");
  }
  const template = withAppLoader(indexHtml, {
    preloads: parts.preloads,
    appForSignedIn: parts.appForSignedIn,
  });
  return template
    .replace(/<html lang="[^"]*"/, `<html lang="${escapeHtml(LOCALE_META[parts.locale].htmlLang)}"`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(parts.title)}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
      `<meta name="description" content="${escapeHtml(parts.description)}" />`,
    )
    .replace(/[ \t]*<!--SEO_HEAD_START-->[\s\S]*?<!--SEO_HEAD_END-->/, parts.head)
    .replace(
      STYLESHEET,
      (stylesheet) => `${fontPreloads(parts.markup, assets.fontUrl)}${stylesheet}`,
    )
    .replace(
      '<div id="root"></div>',
      `<div id="root" data-prerendered="${escapeHtml(parts.path)}">${parts.markup}</div>`,
    );
}

/** The document of a public page. */
export async function pageDocument(
  indexHtml: string,
  siteUrl: string,
  locale: Locale,
  page: PublicPageKind,
  assets: BuiltAssets,
): Promise<string> {
  const seo = publicPageSeo(locale, page);
  return prerenderedDocument(indexHtml, assets, {
    locale,
    title: seo.title,
    description: seo.description,
    head: seoHead(siteUrl, locale, page),
    markup: await renderPublicPageHtml(page, locale),
    path: publicRoutePath(locale, page),
    preloads: [...new Set(publicPageSources(locale, page).flatMap(assets.chunksOf))],
    // The app's own home replaces the landing for a signed-in visitor: see `rendersPublicPageFirst`.
    appForSignedIn: page === "landing" && locale === DEFAULT_LOCALE,
  });
}

/** Where the build writes the page of a missing address, which the Worker sends with a 404. */
export function notFoundFilePath(locale: Locale): string {
  return `${notFoundPath(locale).slice(1)}.html`;
}

/** The document the Worker answers an address that names nothing with. */
export async function notFoundDocument(
  indexHtml: string,
  locale: Locale,
  assets: BuiltAssets,
): Promise<string> {
  const copy = translated(NOT_FOUND_COPY, "notFound", locale);
  return prerenderedDocument(indexHtml, assets, {
    locale,
    title: copy.seoTitle,
    description: copy.text,
    head: `    <meta name="robots" content="noindex" />`,
    markup: await renderNotFoundHtml(locale),
    path: notFoundPath(locale),
    preloads: assets.chunksOf("src/pages/NotFoundPage.tsx"),
    appForSignedIn: false,
  });
}

export function sitemapXml(siteUrl: string): string {
  const urls = publicPageEntries()
    .filter(({ page }) => isIndexablePage(page))
    .map(({ page, locale }) => {
      const { priority, changefreq } = sitemapEntry(page, locale);
      return [
        `  <url>`,
        `    <loc>${escapeHtml(localeUrl(siteUrl, locale, page))}</loc>`,
        ...alternates(siteUrl, page, "xhtml:link").map((line) => `    ${line}`),
        `    <lastmod>${publicPageLastModified(page)}</lastmod>`,
        `    <changefreq>${changefreq}</changefreq>`,
        `    <priority>${priority}</priority>`,
        `  </url>`,
      ].join("\n");
    });

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"`,
    `        xmlns:xhtml="http://www.w3.org/1999/xhtml">`,
    ...urls,
    `</urlset>`,
    ``,
  ].join("\n");
}

/**
 * One group for every crawler: a group naming a bot would replace this one for it, `Disallow`
 * lines included. The content signals (https://contentsignals.org) let search engines index
 * the site, and AI assistants cite it and learn from it: being known by them brings visitors.
 */
export function robotsTxt(siteUrl: string): string {
  return [
    `User-agent: *`,
    `Content-Signal: search=yes, ai-input=yes, ai-train=yes`,
    `Allow: /`,
    `Disallow: /api/`,
    `Disallow: /bots/`,
    `Disallow: /oauth/`,
    ``,
    `Sitemap: ${siteUrl}/sitemap.xml`,
    ``,
  ].join("\n");
}
