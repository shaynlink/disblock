import {
  LOCALE_META,
  type Locale,
  type PublicPageKind,
  localeUrl,
  publicCanonicalPath,
} from "../data/publicRoutes.ts";

const DEFAULT_ORIGIN = "https://disblock.org";

function canonicalLink(): HTMLLinkElement | null {
  return document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
}

/** The page the document's head describes, from its canonical link. */
function headDescribes(locale: Locale, page: PublicPageKind): boolean {
  const href = canonicalLink()?.href;
  if (!href) {
    return false;
  }
  try {
    return new URL(href).pathname === publicCanonicalPath(locale, page);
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
 * Synchronizes document language, title, description, and canonical link on SPA route
 * changes. A prerendered page's head already describes it, so a first load does nothing.
 * Each page passes the title and description from its own copy, the same ones the build
 * writes into its head (`publicPageSeo`): a navigation loads no other page's text.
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

  const link = canonicalLink();
  if (link) {
    let origin = DEFAULT_ORIGIN;
    try {
      origin = new URL(link.href).origin;
    } catch {
      // Keep default origin fallback if canonical href is relative or malformed.
    }
    link.href = localeUrl(origin, locale, page);
  }
}
