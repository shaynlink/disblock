import { createContext, useContext } from "react";
import { publicRouteFromPath } from "../data/publicRoutes.ts";
import { DEFAULT_LOCALE } from "../i18n/locales.ts";
import type { User } from "../types.ts";
import { AUTHORIZE_PATH, takePendingAuthorization } from "./pendingAuthorization.ts";

/** The signed-in user, provided by the app shell. */
export const UserContext = createContext<User | null>(null);

export function useUser(): User | null {
  return useContext(UserContext);
}

/**
 * Set once `/api/me` answers with a user and cleared when it answers 401, so pages know
 * whether asking for the session is worth it before they render.
 */
export const SESSION_HINT_KEY = "disblock_signed_in";

export function readSessionHint(): boolean {
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeSessionHint(signedIn: boolean): void {
  try {
    if (signedIn) {
      window.localStorage.setItem(SESSION_HINT_KEY, "1");
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage restrictions (private mode / blocked storage).
  }
}

/** The query parameter the sign-in callback adds to "/" (`crates/server/src/auth.rs`). */
export const SIGNED_IN_PARAM = "signed_in";

/**
 * Turns the sign-in callback's `/?signed_in=1` into the session hint and drops the parameter,
 * so a reload or a shared link does not count as a sign-in. A visitor who signed in to answer
 * an application goes back to its request.
 */
export function adoptSignInReturn(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(SIGNED_IN_PARAM)) {
    return;
  }
  writeSessionHint(true);
  url.searchParams.delete(SIGNED_IN_PARAM);
  const pending = takePendingAuthorization();
  window.history.replaceState(
    window.history.state,
    "",
    pending === null ? url : `${AUTHORIZE_PATH}${pending}`,
  );
}

/**
 * Whether the app's first render on `pathname` is the public page itself, the markup the
 * build prerendered for it. Only the English landing differs: a visitor with a session hint
 * first sees the loading screen while the app asks who they are.
 */
export function rendersPublicPageFirst(pathname: string): boolean {
  const route = publicRouteFromPath(pathname);
  if (!route) {
    return false;
  }
  return route.page !== "landing" || route.locale !== DEFAULT_LOCALE || !readSessionHint();
}
