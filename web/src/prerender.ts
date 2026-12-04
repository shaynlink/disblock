import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router";
import { type Locale, type PublicPageKind, publicRoutePath } from "./data/landingData.ts";
import { LandingPage } from "./pages/LandingPage.tsx";
import { PublicPage } from "./pages/PublicPage.tsx";

/** The markup of a public page, as the build writes it inside `#root`. */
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
