import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router";
import {
  DEFAULT_LOCALE,
  LOCALE_META,
  type Locale,
  PUBLIC_PAGE_KINDS,
  type PublicPageKind,
  SUPPORTED_LOCALES,
  buildJsonLd,
  localeUrl,
  publicCanonicalPath,
  publicPageSeo,
  publicRoutePath,
} from "./data/landingData.ts";
import { LandingPage } from "./pages/LandingPage.tsx";
import { PublicPage } from "./pages/PublicPage.tsx";

export {
  DEFAULT_LOCALE,
  LOCALE_META,
  PUBLIC_PAGE_KINDS,
  SUPPORTED_LOCALES,
  buildJsonLd,
  localeUrl,
  publicCanonicalPath,
  publicPageSeo,
};
export type { Locale, PublicPageKind };

export function renderPublicPageHtml(page: PublicPageKind, locale: Locale): string {
  const child =
    page === "landing"
      ? createElement(LandingPage, { locale })
      : createElement(PublicPage, { locale, page });

  return renderToString(
    createElement(StaticRouter, { location: publicRoutePath(locale, page) }, child),
  );
}

export function renderLandingHtml(locale: Locale): string {
  return renderPublicPageHtml("landing", locale);
}
