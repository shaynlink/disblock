import { StrictMode, createElement } from "react";
import { renderToString } from "react-dom/server";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { type Locale, type PublicPageKind, publicCanonicalPath } from "./data/landingData.ts";
import { appRoutes } from "./routes.tsx";

/**
 * The markup of a public page, as the build writes it inside `#root`. It renders the app's
 * own tree at the page's URL, the one `main.tsx` hydrates: ids from `useId` depend on the
 * component tree, so only the same tree gives the same markup.
 */
export function renderPublicPageHtml(page: PublicPageKind, locale: Locale): string {
  const router = createMemoryRouter(appRoutes, {
    initialEntries: [publicCanonicalPath(locale, page)],
  });
  if (!router.state.initialized) {
    throw new Error(`The route of the ${locale} ${page} page loads lazily and cannot prerender`);
  }
  return renderToString(createElement(StrictMode, null, createElement(RouterProvider, { router })));
}

export function renderLandingHtml(locale: Locale): string {
  return renderPublicPageHtml("landing", locale);
}
