import { StrictMode, createElement } from "react";
import { prerender } from "react-dom/static";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { type Locale, type PublicPageKind, publicRoutePath } from "./data/publicRoutes.ts";
import { appRoutes } from "./routes.tsx";

/** The address the build renders the page of a missing address at, in each language. */
export function notFoundPath(locale: Locale): string {
  return `${publicRoutePath(locale, "landing")}404`;
}

/**
 * The markup of the page at `path`, as the build writes it inside `#root`. It renders the app's
 * own tree at the page's URL, the one `main.tsx` hydrates: ids from `useId` depend on the
 * component tree, so only the same tree gives the same markup. `prerender` waits for the
 * page's lazily loaded code, where `renderToString` would write its Suspense fallback.
 */
async function renderRouteHtml(path: string): Promise<string> {
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  if (!router.state.initialized) {
    throw new Error(`The route of ${path} loads lazily and cannot prerender`);
  }
  const { prelude } = await prerender(
    createElement(StrictMode, null, createElement(RouterProvider, { router })),
  );
  return new Response(prelude).text();
}

/** The markup of a public page. */
export function renderPublicPageHtml(page: PublicPageKind, locale: Locale): Promise<string> {
  return renderRouteHtml(publicRoutePath(locale, page));
}

/** The markup of the page an address that names nothing shows. */
export function renderNotFoundHtml(locale: Locale): Promise<string> {
  return renderRouteHtml(notFoundPath(locale));
}
