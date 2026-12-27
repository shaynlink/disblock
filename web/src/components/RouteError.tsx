import { useEffect, useState } from "react";
import { Loader2, RotateCw } from "lucide-react";
import { useLocation, useRouteError } from "react-router";
import { type Locale, localeFromPath } from "../data/publicRoutes.ts";
import { rendersPublicPageFirst } from "../lib/session.ts";
import { reloadForCurrentBuild, reloadMayFix } from "../lib/staleBuild.ts";
import { appButtonClass } from "../lib/styles.ts";
import { readStoredLocale } from "../lib/uiLocale.ts";
import { ThemeProvider } from "./ThemeProvider.tsx";

const COPY: Record<Locale, { title: string; hint: string; refresh: string }> = {
  en: {
    title: "This page could not load.",
    hint: "Refresh the page to try again.",
    refresh: "Refresh the page",
  },
  fr: {
    title: "Cette page n'a pas pu se charger.",
    hint: "Actualisez la page pour réessayer.",
    refresh: "Actualiser la page",
  },
};

/**
 * Replaces a page that failed to load or to render. When a deploy removed the files this tab
 * asks for, the page reloads by itself, at the address the visitor was going to.
 */
export function RouteError() {
  const error = useRouteError();
  const { pathname } = useLocation();
  const [reloading] = useState(() => reloadMayFix(error));

  useEffect(() => {
    if (reloading) {
      reloadForCurrentBuild();
    }
  }, [reloading]);

  const isPublic = rendersPublicPageFirst(pathname);
  const copy = COPY[isPublic ? localeFromPath(pathname) : readStoredLocale()];
  const screen = (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 bg-surface-0 p-6 text-center">
      {reloading ? (
        <Loader2 className="size-8 animate-spin text-spark-ink" />
      ) : (
        <div role="alert" className="contents">
          <h1 className="text-lg font-semibold text-ink">{copy.title}</h1>
          <p className="text-sm text-ink-muted">{copy.hint}</p>
          <button
            type="button"
            className={appButtonClass("default", "default", "mt-4")}
            onClick={() => window.location.reload()}
          >
            <RotateCw />
            {copy.refresh}
          </button>
        </div>
      )}
    </main>
  );
  // Public pages keep the site's own theme, the app the one its user picked.
  return isPublic ? screen : <ThemeProvider>{screen}</ThemeProvider>;
}
