/**
 * What the build writes for the public site: each page's HTML with its head,
 * the sitemap and robots.txt. `disblock-seo-prerender` in `vite.config.ts`
 * loads this module and writes its output to `dist/`.
 */
import {
  DEFAULT_LOCALE,
  LOCALE_META,
  type Locale,
  PUBLIC_PAGE_KINDS,
  type PublicPageKind,
  SUPPORTED_LOCALES,
  docSlugOf,
  localeUrl,
  publicCanonicalPath,
  templateSlugOf,
} from "../data/landingData.ts";
import { renderPublicPageHtml } from "../prerender.ts";
import { buildJsonLd, publicPageLastModified, publicPageSeo } from "./pages.ts";

export interface PublicPageEntry {
  page: PublicPageKind;
  locale: Locale;
}

/** Every public page in every language, in sitemap order. */
export function publicPageEntries(): PublicPageEntry[] {
  return PUBLIC_PAGE_KINDS.flatMap((page) => SUPPORTED_LOCALES.map((locale) => ({ page, locale })));
}

/** Where the build writes a page, relative to `dist/`: `fr/pricing/index.html`. */
export function pageFilePath(locale: Locale, page: PublicPageKind): string {
  return `${publicCanonicalPath(locale, page).replace(/^\/+/, "")}index.html`;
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
  if (page === "help" || page === "templates") {
    return { priority: "0.7", changefreq: "weekly" };
  }
  if (docSlugOf(page) || templateSlugOf(page) || page === "compare/botghost") {
    return { priority: "0.6", changefreq: "monthly" };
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

  return [
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    ...alternates(siteUrl, page, "link"),
    `<meta property="og:type" content="${docSlugOf(page) ? "article" : "website"}" />`,
    `<meta property="og:site_name" content="Disblock" />`,
    `<meta property="og:locale" content="${escapeHtml(LOCALE_META[locale].ogLocale)}" />`,
    ...otherLocales,
    `<meta property="og:title" content="${escapeHtml(seo.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(seo.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImageUrl)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtml(seo.ogImageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(seo.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(seo.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />`,
    `<script type="application/ld+json">${jsonLd}</script>`,
  ]
    .map((line) => `    ${line}`)
    .join("\n");
}

/**
 * The built `index.html` turned into a page's document, its markup prerendered. `#root`
 * names the path it was rendered for: `main.tsx` hydrates it only on that URL.
 */
export function pageDocument(
  template: string,
  siteUrl: string,
  locale: Locale,
  page: PublicPageKind,
): string {
  const seo = publicPageSeo(locale, page);
  return template
    .replace(/<html lang="[^"]*"/, `<html lang="${escapeHtml(LOCALE_META[locale].htmlLang)}"`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(seo.title)}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
      `<meta name="description" content="${escapeHtml(seo.description)}" />`,
    )
    .replace(
      /[ \t]*<!--SEO_HEAD_START-->[\s\S]*?<!--SEO_HEAD_END-->/,
      seoHead(siteUrl, locale, page),
    )
    .replace(
      '<div id="root"></div>',
      `<div id="root" data-prerendered="${escapeHtml(publicCanonicalPath(locale, page))}">${renderPublicPageHtml(page, locale)}</div>`,
    );
}

export function sitemapXml(siteUrl: string): string {
  const urls = publicPageEntries().map(({ page, locale }) => {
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

export function robotsTxt(siteUrl: string): string {
  return [
    `User-agent: *`,
    `Allow: /`,
    `Disallow: /api/`,
    `Disallow: /bots/`,
    ``,
    `Sitemap: ${siteUrl}/sitemap.xml`,
    ``,
  ].join("\n");
}
