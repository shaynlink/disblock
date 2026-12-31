import { lazy } from "react";
import { Navigate, type RouteObject } from "react-router";
import App from "./App.tsx";
import { RouteError } from "./components/RouteError.tsx";
import { PUBLIC_PAGE_KINDS, publicRoutePath } from "./data/publicRoutes.ts";
import { DEFAULT_LOCALE, LOCALE_META, SUPPORTED_LOCALES } from "./i18n/locales.ts";
import { AUTHORIZE_PATH } from "./lib/pendingAuthorization.ts";

const loadBotsPage = () =>
  import("./pages/BotsPage.tsx").then((mod) => ({ default: mod.BotsPage }));

const loadNotFoundPage = () =>
  import("./pages/NotFoundPage.tsx").then((mod) => ({ default: mod.NotFoundPage }));

/**
 * Starts fetching the bots list, the first page a returning signed-in visitor sees. A failure
 * is left to the page itself, which reports it when it renders.
 */
export function preloadBotsPage(): void {
  loadBotsPage().catch(() => undefined);
}

const publicRoutes: RouteObject[] = SUPPORTED_LOCALES.flatMap((locale) =>
  PUBLIC_PAGE_KINDS.filter((page) => page !== "landing" || locale !== DEFAULT_LOCALE).map(
    (page) => ({ path: publicRoutePath(locale, page).replace(/^\/|\/$/g, ""), element: null }),
  ),
);

// The documentation has no index page of its own: /docs opens its first article. These sit
// beside the app's route, so they apply whether or not the visitor is signed in.
const docsIndexRoutes: RouteObject[] = SUPPORTED_LOCALES.map((locale) => ({
  path: `${LOCALE_META[locale].routePrefix}/docs`,
  element: <Navigate to={publicRoutePath(locale, "docs/getting-started")} replace />,
}));

/**
 * Every route of the app. The browser router in `main.tsx` and the build's prerender
 * (`prerender.ts`) render the same tree, so hydration finds the markup it expects.
 */
export const appRoutes: RouteObject[] = [
  ...docsIndexRoutes,
  {
    // Where applications send their users: outside the app's shell, signed in or not.
    path: AUTHORIZE_PATH,
    ErrorBoundary: RouteError,
    lazy: async () => ({
      Component: (await import("./pages/AuthorizePage.tsx")).AuthorizePage,
    }),
  },
  {
    path: "/",
    element: <App />,
    ErrorBoundary: RouteError,
    children: [
      // A component-level lazy load, unlike the other pages: a route-level `lazy` on "/"
      // would leave the router uninitialized while the landing hydrates.
      { index: true, Component: lazy(loadBotsPage) },
      {
        path: "account",
        lazy: async () => ({
          Component: (await import("./pages/AccountPage.tsx")).AccountPage,
        }),
      },
      {
        path: "account/billing",
        lazy: async () => ({
          Component: (await import("./pages/AccountBillingPage.tsx")).AccountBillingPage,
        }),
      },
      {
        path: "account/api",
        lazy: async () => ({
          Component: (await import("./pages/AccountApiPage.tsx")).AccountApiPage,
        }),
      },
      ...publicRoutes,
      {
        path: "bots/:id",
        lazy: async () => ({
          Component: (await import("./pages/bot/BotLayout.tsx")).BotLayout,
        }),
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import("./pages/bot/OverviewPage.tsx")).OverviewPage,
            }),
          },
          {
            path: "blocks",
            // The block editor pulls in Blockly, so it only loads when opened.
            lazy: async () => ({
              Component: (await import("./pages/bot/BlocksPage.tsx")).BlocksPage,
            }),
          },
          {
            path: "activity",
            lazy: async () => ({
              Component: (await import("./pages/bot/ActivityPage.tsx")).ActivityPage,
            }),
          },
          {
            // Overview, or one of logs, traces and monitoring.
            path: "analytics/:section?",
            lazy: async () => ({
              Component: (await import("./pages/bot/AnalyticsPage.tsx")).AnalyticsPage,
            }),
          },
          {
            path: "cloud",
            lazy: async () => ({
              Component: (await import("./pages/bot/CloudPage.tsx")).CloudPage,
            }),
          },
          {
            path: "servers",
            lazy: async () => ({
              Component: (await import("./pages/bot/ServersPage.tsx")).ServersPage,
            }),
          },
          {
            path: "environments",
            lazy: async () => ({
              Component: (await import("./pages/bot/EnvironmentsPage.tsx")).EnvironmentsPage,
            }),
          },
          {
            path: "billing",
            lazy: async () => ({
              Component: (await import("./pages/bot/BillingPage.tsx")).BillingPage,
            }),
          },
          {
            // General settings, or one section: `discord`, `integrations` or `webhooks`.
            path: "settings/:section?",
            lazy: async () => ({
              Component: (await import("./pages/bot/SettingsPage.tsx")).SettingsPage,
            }),
          },
        ],
      },
    ],
  },
  {
    // An address that names nothing, which the Worker answers with a 404 and this same page.
    path: "*",
    // Component-level, like the bots list: the build prerenders this page.
    Component: lazy(loadNotFoundPage),
    ErrorBoundary: RouteError,
  },
];
