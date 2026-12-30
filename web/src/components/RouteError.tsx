import { useEffect, useState } from "react";
import { Loader2, RotateCw } from "lucide-react";
import { useLocation, useRouteError } from "react-router";
import { localeFromPath } from "../data/publicRoutes.ts";
import { sayIn } from "../lib/say.ts";
import { rendersPublicPageFirst } from "../lib/session.ts";
import { reloadForCurrentBuild, reloadMayFix } from "../lib/staleBuild.ts";
import { appButtonClass } from "../lib/styles.ts";
import { readStoredLocale } from "../lib/uiLocale.ts";
import { ThemeProvider } from "./ThemeProvider.tsx";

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
  const say = sayIn(isPublic ? localeFromPath(pathname) : readStoredLocale());
  const screen = (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 bg-surface-0 p-6 text-center">
      {reloading ? (
        <Loader2 className="size-8 animate-spin text-spark-ink" />
      ) : (
        <div role="alert" className="contents">
          <h1 className="text-lg font-semibold text-ink">
            {say("This page could not load.", "Cette page n'a pas pu se charger.")}
          </h1>
          <p className="text-sm text-ink-muted">
            {say("Refresh the page to try again.", "Actualisez la page pour réessayer.")}
          </p>
          <button
            type="button"
            className={appButtonClass("default", "default", "mt-4")}
            onClick={() => window.location.reload()}
          >
            <RotateCw />
            {say("Refresh the page", "Actualiser la page")}
          </button>
        </div>
      )}
    </main>
  );
  // Public pages keep the site's own theme, the app the one its user picked.
  return isPublic ? screen : <ThemeProvider>{screen}</ThemeProvider>;
}
