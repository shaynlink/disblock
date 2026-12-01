import "./sentry.ts";
import * as Sentry from "@sentry/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Navigate, createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import App from "./App.tsx";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, publicRoutePath } from "./data/landingData.ts";
import "./index.css";

const publicRoutes = SUPPORTED_LOCALES.flatMap((locale) => {
  const routes: Array<{ path: string; element: null }> = [];
  if (locale !== DEFAULT_LOCALE) {
    routes.push({ path: publicRoutePath(locale, "landing").replace(/^\//, ""), element: null });
  }
  routes.push({ path: publicRoutePath(locale, "privacy").replace(/^\//, ""), element: null });
  routes.push({ path: publicRoutePath(locale, "terms").replace(/^\//, ""), element: null });
  return routes;
});

const router = Sentry.wrapCreateBrowserRouterV7(createBrowserRouter)([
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
