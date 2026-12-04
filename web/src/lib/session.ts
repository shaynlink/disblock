import { createContext, useContext } from "react";
import { DEFAULT_LOCALE, publicRouteFromPath } from "../data/landingData.ts";
import type { User } from "../types.ts";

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
