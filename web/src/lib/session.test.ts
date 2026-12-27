// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  SESSION_HINT_KEY,
  adoptSignInReturn,
  readSessionHint,
  rendersPublicPageFirst,
} from "./session.ts";
import { rememberPendingAuthorization } from "./pendingAuthorization.ts";

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

describe("adoptSignInReturn", () => {
  it("turns the sign-in callback's parameter into the session hint", () => {
    window.history.replaceState({ idx: 0 }, "", "/?signed_in=1#plans");
    adoptSignInReturn();
    expect(readSessionHint()).toBe(true);
    expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe(
      "/#plans",
    );
    expect(window.history.state).toEqual({ idx: 0 });
  });

  it("keeps the other parameters", () => {
    window.history.replaceState(null, "", "/?signed_in=1&utm_source=discord");
    adoptSignInReturn();
    expect(window.location.search).toBe("?utm_source=discord");
  });

  it("returns to the application's request the visitor signed in for, once", () => {
    rememberPendingAuthorization("?client_id=a&state=b");
    window.history.replaceState(null, "", "/?signed_in=1");
    adoptSignInReturn();
    expect(`${window.location.pathname}${window.location.search}`).toBe(
      "/oauth/authorize?client_id=a&state=b",
    );

    window.history.replaceState(null, "", "/?signed_in=1");
    adoptSignInReturn();
    expect(window.location.pathname).toBe("/");
  });

  it("forgets an application's request left aside", () => {
    vi.useFakeTimers();
    rememberPendingAuthorization("?client_id=a");
    vi.advanceTimersByTime(11 * 60 * 1000);
    window.history.replaceState(null, "", "/?signed_in=1");
    adoptSignInReturn();
    expect(window.location.pathname).toBe("/");
  });

  it("leaves a visitor without it signed out", () => {
    window.history.replaceState(null, "", "/?login=cancelled");
    adoptSignInReturn();
    expect(readSessionHint()).toBe(false);
    expect(window.location.search).toBe("?login=cancelled");
  });
});

describe("rendersPublicPageFirst", () => {
  it("renders public pages first, and the landing only without a session hint", () => {
    expect(rendersPublicPageFirst("/")).toBe(true);
    expect(rendersPublicPageFirst("/fr/pricing/")).toBe(true);
    expect(rendersPublicPageFirst("/bots/1")).toBe(false);

    window.localStorage.setItem(SESSION_HINT_KEY, "1");
    expect(rendersPublicPageFirst("/")).toBe(false);
    expect(rendersPublicPageFirst("/fr/")).toBe(true);
    expect(rendersPublicPageFirst("/pricing/")).toBe(true);
  });
});
