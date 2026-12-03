import "./sentry.ts";
import * as Sentry from "@sentry/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Navigate, type RouteObject, createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import App from "./App.tsx";
import {
  DEFAULT_LOCALE,
  LOCALE_META,
  PUBLIC_PAGE_KINDS,
  SUPPORTED_LOCALES,
  publicRoutePath,
} from "./data/landingData.ts";
import "./index.css";

const publicRoutes: RouteObject[] = SUPPORTED_LOCALES.flatMap((locale) =>
  PUBLIC_PAGE_KINDS.filter((page) => page !== "landing" || locale !== DEFAULT_LOCALE).map(
    (page) => ({ path: publicRoutePath(locale, page).replace(/^\//, ""), element: null }),
  ),
);

// The documentation has no index page of its own: /docs opens its first article. These sit
// beside the app's route, so they apply whether or not the visitor is signed in.
const docsIndexRoutes: RouteObject[] = SUPPORTED_LOCALES.map((locale) => ({
  path: `${LOCALE_META[locale].routePrefix}/docs`,
  element: <Navigate to={publicRoutePath(locale, "docs/getting-started")} replace />,
}));

const router = Sentry.wrapCreateBrowserRouterV7(createBrowserRouter)([
  ...docsIndexRoutes,
  {
    path: "/",
    element: <App />,
    children: [
      {
        index: true,
        lazy: async () => ({
          Component: (await import("./pages/BotsPage.tsx")).BotsPage,
        }),
      },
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
        path: "admin",
        lazy: async () => ({
          Component: (await import("./pages/AdminPage.tsx")).AdminPage,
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
            path: "billing",
            lazy: async () => ({
              Component: (await import("./pages/bot/BillingPage.tsx")).BillingPage,
            }),
          },
          {
            path: "settings",
            lazy: async () => ({
              Component: (await import("./pages/bot/SettingsPage.tsx")).SettingsPage,
            }),
          },
        ],
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

const root = document.getElementById("root");
if (!root) {
  throw new Error("index.html is missing the #root element");
}

createRoot(root, {
  onUncaughtError: Sentry.reactErrorHandler(),
  onCaughtError: Sentry.reactErrorHandler(),
  onRecoverableError: Sentry.reactErrorHandler(),
}).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
