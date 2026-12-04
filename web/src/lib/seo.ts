import { LOCALE_META, type Locale, type PublicPageKind, localeUrl } from "../data/landingData.ts";
import { publicPageSeo } from "../seo/pages.ts";

/** Synchronizes document language, title, description, and canonical link on SPA route changes. */
export function syncDocumentSeo(locale: Locale, page: PublicPageKind): void {
  const { title, description } = publicPageSeo(locale, page);

  document.documentElement.lang = LOCALE_META[locale].htmlLang;
  document.title = title;

  const descriptionMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (descriptionMeta) {
    descriptionMeta.content = description;
  }

  const canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonicalLink) {
    let origin = "https://disblock.org";
    try {
      origin = new URL(canonicalLink.href).origin;
    } catch {
      // Keep default origin fallback if canonical href is relative or malformed.
    }
    canonicalLink.href = localeUrl(origin, locale, page);
  }
}
