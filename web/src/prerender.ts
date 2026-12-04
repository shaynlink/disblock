import { StrictMode, createElement } from "react";
import { prerender } from "react-dom/static";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { type Locale, type PublicPageKind, publicCanonicalPath } from "./data/publicRoutes.ts";
import { appRoutes } from "./routes.tsx";

/**
 * The markup of a public page, as the build writes it inside `#root`. It renders the app's
 * own tree at the page's URL, the one `main.tsx` hydrates: ids from `useId` depend on the
 * component tree, so only the same tree gives the same markup. `prerender` waits for the
 * page's lazily loaded code, where `renderToString` would write its Suspense fallback.
 */
export async function renderPublicPageHtml(page: PublicPageKind, locale: Locale): Promise<string> {
  const router = createMemoryRouter(appRoutes, {
    initialEntries: [publicCanonicalPath(locale, page)],
  });
  if (!router.state.initialized) {
    throw new Error(`The route of the ${locale} ${page} page loads lazily and cannot prerender`);
  }
  const { prelude } = await prerender(
    createElement(StrictMode, null, createElement(RouterProvider, { router })),
  );
  return new Response(prelude).text();
}
