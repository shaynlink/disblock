import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { ApiError, api, routesToDevMock } from "./api.ts";
import { readStoredLocale } from "./lib/uiLocale.ts";
import { sayIn } from "./lib/say.ts";
import { publicRouteFromPath } from "./data/publicRoutes.ts";
import { DEFAULT_LOCALE } from "./i18n/locales.ts";
import { PublicPage } from "./pages/PublicPage.tsx";
import { ThemeProvider } from "./components/ThemeProvider.tsx";
import { captureAttributionFromLocation, identifyUser, resetAnalytics } from "./lib/analytics.ts";
import { readSessionHint, rendersPublicPageFirst, writeSessionHint } from "./lib/session.ts";
import type { User } from "./types.ts";

const Shell = lazy(() => import("./components/Shell.tsx").then((mod) => ({ default: mod.Shell })));

type Session =
  | { state: "loading" }
  | { state: "signed-out" }
  | { state: "signed-in"; user: User }
  | { state: "error"; message: string };

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const publicRoute = publicRouteFromPath(location.pathname);
  const isPublicOnlyView =
    publicRoute !== null &&
    (publicRoute.page !== "landing" || publicRoute.locale !== DEFAULT_LOCALE);
  const isRootLanding = location.pathname === "/";

  // Public routes first render their prerendered markup, which `main.tsx` hydrates, unless a
  // returning signed-in session hint is present on "/".
  const [session, setSession] = useState<Session>(() =>
    rendersPublicPageFirst(location.pathname) ? { state: "signed-out" } : { state: "loading" },
  );

  useEffect(() => {
    captureAttributionFromLocation();
    if (!location.hash) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    // A visitor who never signed in reads public pages, the landing included, without asking
    // the API: it would only answer 401. Signing in lands on "/?signed_in=1", which sets the
    // hint (`adoptSignInReturn`); the mocked API of local development always has a user.
    if ((isPublicOnlyView || isRootLanding) && !readSessionHint() && !routesToDevMock()) {
      return;
    }
    let active = true;
    api
      .me()
      .then((user) => {
        if (!active) {
          return;
        }
        writeSessionHint(true);
        identifyUser(user);
        setSession({ state: "signed-in", user });
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          writeSessionHint(false);
          setSession({ state: "signed-out" });
        } else if (isPublicOnlyView || (isRootLanding && !readSessionHint())) {
          // Keep public marketing and legal pages accessible even if the API is unreachable.
          setSession({ state: "signed-out" });
        } else {
          setSession({
            state: "error",
            message:
              error instanceof Error
                ? error.message
                : sayIn(readStoredLocale())("Disblock is unreachable", "Disblock est injoignable"),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [isPublicOnlyView, isRootLanding]);

  const logout = useCallback(async () => {
    await api.logout();
    writeSessionHint(false);
    resetAnalytics();
    setSession({ state: "signed-out" });
  }, []);

  if (publicRoute && isPublicOnlyView) {
    return (
      <PublicPage
        locale={publicRoute.locale}
        page={publicRoute.page}
        signedIn={session.state === "signed-in"}
        onOpenDashboard={() => void navigate("/")}
      />
    );
  }

  switch (session.state) {
    case "loading":
      return (
        <ThemeProvider>
          <div className="flex min-h-screen items-center justify-center bg-surface-0">
            <Loader2 className="size-8 animate-spin text-spark-ink" />
          </div>
        </ThemeProvider>
      );
    case "error":
      return (
        <ThemeProvider>
          <div className="flex min-h-screen items-center justify-center bg-surface-0 p-6 text-center text-ink-muted">
            {session.message}.{" "}
            {sayIn(readStoredLocale())(
              "Refresh the page to try again.",
              "Actualisez la page pour réessayer.",
            )}
          </div>
        </ThemeProvider>
      );
    case "signed-out":
      return <PublicPage locale={DEFAULT_LOCALE} page="landing" />;
    case "signed-in":
      return (
        <Suspense
          fallback={
            <ThemeProvider>
              <div className="flex min-h-screen items-center justify-center bg-surface-0">
                <Loader2 className="size-8 animate-spin text-spark-ink" />
              </div>
            </ThemeProvider>
          }
        >
          <Shell user={session.user} onLogout={logout} />
        </Suspense>
      );
  }
}
