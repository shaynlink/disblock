import "./sentry.ts";
import * as Sentry from "@sentry/react";
import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { localeFromPath } from "./data/publicRoutes.ts";
import { loadLocale } from "./i18n/catalog.ts";
import { RouterProvider } from "react-router/dom";
import { prefetchOnIntent } from "./lib/prefetchOnIntent.ts";
import { readStoredLocale } from "./lib/uiLocale.ts";
import { adoptSignInReturn, readSessionHint, rendersPublicPageFirst } from "./lib/session.ts";
import { prefetchPublicPage } from "./pages/publicPageModules.ts";
import { appRoutes, preloadBotsPage } from "./routes.tsx";
import "./index.css";

// Before the router reads the URL: it then starts on a clean "/".
adoptSignInReturn();

const router = Sentry.wrapCreateBrowserRouterV7(createBrowserRouter)(appRoutes);

const root = document.getElementById("root");
if (!root) {
  throw new Error("index.html is missing the #root element");
}

const rootOptions = {
  onUncaughtError: Sentry.reactErrorHandler(),
  onCaughtError: Sentry.reactErrorHandler(),
  onRecoverableError: Sentry.reactErrorHandler(),
};
const app = (
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);

// A built public page holds its prerendered markup, and `#root` names the path it was
// rendered for. Hydrating keeps those nodes, so the painted page stays as it is; any other
// URL served that HTML (the single-page fallback) is rendered from scratch.
const { pathname } = window.location;
if (pathname === "/" && readSessionHint()) {
  preloadBotsPage();
}
const prerendered =
  root.dataset.prerendered === (pathname.endsWith("/") ? pathname : `${pathname}/`) &&
  rendersPublicPageFirst(pathname);

// The page's language, and the dashboard's, are drawn in their own words from the first paint.
await Promise.all([loadLocale(localeFromPath(pathname)), loadLocale(readStoredLocale())]);

if (prerendered) {
  hydrateRoot(root, app, rootOptions);
} else {
  createRoot(root, rootOptions).render(app);
}

// A public page's code loads when a link to it is about to be followed, not on the click.
prefetchOnIntent(prefetchPublicPage);
