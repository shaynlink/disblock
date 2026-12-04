import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { ApiError, api, routesToDevMock } from "./api.ts";
import { DEFAULT_LOCALE, publicRouteFromPath } from "./data/landingData.ts";
import { LandingPage } from "./pages/LandingPage.tsx";
import { PublicPage } from "./pages/PublicPage.tsx";
import { ThemeProvider } from "./components/ThemeProvider.tsx";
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
    if (!location.hash) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [location.pathname, location.hash]);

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
            message: error instanceof Error ? error.message : "Disblock is unreachable",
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
    setSession({ state: "signed-out" });
  }, []);

  if (publicRoute && publicRoute.page !== "landing") {
    return (
      <PublicPage
        locale={publicRoute.locale}
        page={publicRoute.page}
        signedIn={session.state === "signed-in"}
      />
    );
  }

  if (publicRoute?.page === "landing" && publicRoute.locale !== DEFAULT_LOCALE) {
    return (
      <LandingPage
        locale={publicRoute.locale}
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
            {session.message}. Refresh the page to try again.
          </div>
        </ThemeProvider>
      );
    case "signed-out":
      return <LandingPage locale={DEFAULT_LOCALE} />;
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
