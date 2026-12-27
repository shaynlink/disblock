/** The page where applications ask an account for access (`pages/AuthorizePage.tsx`). */
export const AUTHORIZE_PATH = "/oauth/authorize";

const KEY = "disblock.pendingAuthorization";
/** Signing in takes a moment; a request older than this was left aside. */
const LIFETIME_MS = 10 * 60 * 1000;

/**
 * Keeps an application's request while its user signs in, which returns to "/": the query
 * string, in the tab's session storage. `adoptSignInReturn` takes it back.
 */
export function rememberPendingAuthorization(query: string): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ query, at: Date.now() }));
  } catch {
    // Storage blocked: the user starts again from the application once signed in.
  }
}

/** The request waiting for its user, if a recent one is, which is then forgotten. */
export function takePendingAuthorization(): string | null {
  try {
    const stored = window.sessionStorage.getItem(KEY);
    window.sessionStorage.removeItem(KEY);
    const pending: unknown = stored === null ? null : JSON.parse(stored);
    if (!pending || typeof pending !== "object" || !("query" in pending) || !("at" in pending)) {
      return null;
    }
    const { query, at } = pending;
    return typeof query === "string" &&
      query.startsWith("?") &&
      typeof at === "number" &&
      Date.now() - at < LIFETIME_MS
      ? query
      : null;
  } catch {
    return null;
  }
}
