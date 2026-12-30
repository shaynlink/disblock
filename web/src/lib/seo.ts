import {
  type PublicPageKind,
  blogTagOf,
  localeUrl,
  publicRoutePath,
} from "../data/publicRoutes.ts";
import { DEFAULT_LOCALE, LOCALE_META, SUPPORTED_LOCALES, type Locale } from "../i18n/locales.ts";
import { isBlogTagIndexable } from "../data/blogMeta.ts";

const DEFAULT_ORIGIN = "https://disblock.org";

function canonicalLink(): HTMLLinkElement | null {
  return document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
}

function setMeta(selector: string, content: string): void {
  const meta = document.querySelector<HTMLMetaElement>(selector);
  if (meta) {
    meta.content = content;
  }
}

/** The `og:locale:alternate` tags: one for each language but the page's, after its `og:locale`. */
function setLocaleAlternates(locale: Locale): void {
  const current = document.querySelector<HTMLMetaElement>('meta[property="og:locale"]');
  if (!current) {
    return;
  }
  for (const meta of document.querySelectorAll('meta[property="og:locale:alternate"]')) {
    meta.remove();
  }
  let previous: Element = current;
  for (const other of SUPPORTED_LOCALES) {
    if (other === locale) {
      continue;
    }
    const meta = document.createElement("meta");
    meta.setAttribute("property", "og:locale:alternate");
    meta.content = LOCALE_META[other].ogLocale;
    previous.after(meta);
    previous = meta;
  }
}

function robotsFor(page: PublicPageKind): string {
  const tag = blogTagOf(page);
  return tag && !isBlogTagIndexable(tag)
    ? "noindex, follow"
    : "max-image-preview:large, max-snippet:-1, max-video-preview:-1";
}

function ogImageUrl(origin: string, locale: Locale, page: PublicPageKind): string {
  return page === "landing" ? `${origin}/og-image.png` : `${origin}/og/${locale}/${page}.png`;
}

/** The page the document's head describes, from its canonical link. */
function headDescribes(locale: Locale, page: PublicPageKind): boolean {
  const href = canonicalLink()?.href;
  if (!href) {
    return false;
  }
  try {
    return new URL(href).pathname === publicRoutePath(locale, page);
  } catch {
    return false;
  }
}

/** A page's title and description, as its own copy words them. */
export interface PageSeo {
  title: string;
  description: string;
}

/**
 * Synchronizes the public document's crawl and sharing signals on SPA route changes. A
 * prerendered page's head already describes it, so a first load does nothing. Each page
 * passes the title and description from its own copy, the same ones the build writes into
 * its head (`publicPageSeo`): a navigation loads no other page's text.
 */
export function syncDocumentSeo(locale: Locale, page: PublicPageKind, seo: PageSeo): void {
  if (headDescribes(locale, page)) {
    return;
  }
  document.documentElement.lang = LOCALE_META[locale].htmlLang;
  document.title = seo.title;

  const descriptionMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (descriptionMeta) {
    descriptionMeta.content = seo.description;
  }

  let origin = DEFAULT_ORIGIN;
  const link = canonicalLink();
  try {
    origin = new URL(link?.href ?? origin).origin;
  } catch {
    // Keep default origin fallback if canonical href is relative or malformed.
  }
  const canonical = localeUrl(origin, locale, page);
  if (link) {
    link.href = canonical;
  }

  for (const alternateLocale of SUPPORTED_LOCALES) {
    const alternate = document.querySelector<HTMLLinkElement>(
      `link[rel="alternate"][hreflang="${LOCALE_META[alternateLocale].hreflang}"]`,
    );
    if (alternate) {
      alternate.href = localeUrl(origin, alternateLocale, page);
    }
  }
  const defaultAlternate = document.querySelector<HTMLLinkElement>(
    'link[rel="alternate"][hreflang="x-default"]',
  );
  if (defaultAlternate) {
    defaultAlternate.href = localeUrl(origin, DEFAULT_LOCALE, page);
  }

  setMeta('meta[name="robots"]', robotsFor(page));
  setMeta('meta[property="og:title"]', seo.title);
  setMeta('meta[property="og:description"]', seo.description);
  setMeta('meta[property="og:url"]', canonical);
  setMeta('meta[property="og:image"]', ogImageUrl(origin, locale, page));
  setMeta('meta[property="og:image:alt"]', seo.title);
  setMeta('meta[property="og:locale"]', LOCALE_META[locale].ogLocale);
  setLocaleAlternates(locale);
  setMeta('meta[name="twitter:title"]', seo.title);
  setMeta('meta[name="twitter:description"]', seo.description);
  setMeta('meta[name="twitter:image"]', ogImageUrl(origin, locale, page));
  setMeta('meta[name="twitter:image:alt"]', seo.title);
}

/**
 * The head of an address that names nothing: search engines must not keep it. Its canonical
 * link names the address itself, so the next page's `syncDocumentSeo` finds it different.
 */
export function syncNotFoundSeo(locale: Locale, title: string): void {
  document.documentElement.lang = LOCALE_META[locale].htmlLang;
  document.title = title;
  setMeta('meta[name="robots"]', "noindex");
  const link = canonicalLink();
  if (link) {
    link.href = new URL(window.location.pathname, link.href).href;
  }
}
