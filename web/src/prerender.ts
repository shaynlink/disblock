import { StrictMode, createElement } from "react";
import { prerender } from "react-dom/static";
import { createMemoryRouter, matchRoutes } from "react-router";
import { RouterProvider } from "react-router/dom";
import { type PublicPageKind, publicCanonicalPath } from "./data/publicRoutes.ts";
import type { Locale } from "./i18n/locales.ts";
import { appRoutes } from "./routes.tsx";

/** React keeps what it rendered a router with: one router goes from page to page. */
const router = createMemoryRouter([...appRoutes]);

async function render(page: PublicPageKind, locale: Locale): Promise<string> {
  const path = publicCanonicalPath(locale, page);
  if (matchRoutes(appRoutes, path)?.some(({ route }) => route.lazy)) {
    throw new Error(`The route of the ${locale} ${page} page loads lazily and cannot prerender`);
  }
  await router.navigate(path, { replace: true });
  const { prelude } = await prerender(
    createElement(StrictMode, null, createElement(RouterProvider, { router })),
  );
  return new Response(prelude).text();
}

let rendered: Promise<unknown> = Promise.resolve();

/**
 * The markup of a public page, as the build writes it inside `#root`. It renders the app's
 * own tree at the page's URL, the one `main.tsx` hydrates: ids from `useId` depend on the
 * component tree, so only the same tree gives the same markup. `prerender` waits for the
 * page's lazily loaded code, where `renderToString` would write its Suspense fallback.
 * Pages render one after the other, as they share a router.
 */
export function renderPublicPageHtml(page: PublicPageKind, locale: Locale): Promise<string> {
  const html = rendered.then(() => render(page, locale));
  rendered = html.catch(() => undefined);
  return html;
}
