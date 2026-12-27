// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { RELOADED_AT_KEY, isBuildFileError, reloadMayFix } from "./staleBuild.ts";

const MISSING = new TypeError(
  "Failed to fetch dynamically imported module: https://disblock.org/assets/LegalPage-CyUOgXgL.js",
);

afterEach(() => {
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("isBuildFileError", () => {
  it.each([
    MISSING.message,
    "error loading dynamically imported module: https://disblock.org/assets/a.js",
    "Importing a module script failed.",
    "'text/html' is not a valid JavaScript MIME type.",
    "Unable to preload CSS for /assets/a.css",
  ])("knows %s", (message) => {
    expect(isBuildFileError(new TypeError(message))).toBe(true);
  });

  it("leaves other errors alone", () => {
    expect(isBuildFileError(new TypeError("Failed to fetch"))).toBe(false);
    expect(isBuildFileError(MISSING.message)).toBe(false);
  });
});

describe("reloadMayFix", () => {
  it("reloads once for a missing file, and again only for a later deploy", () => {
    expect(reloadMayFix(MISSING)).toBe(true);

    window.sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
    expect(reloadMayFix(MISSING)).toBe(false);

    window.sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now() - 3_600_000));
    expect(reloadMayFix(MISSING)).toBe(true);
  });

  it("does not reload for a bug, offline, or without storage to stop a loop", () => {
    expect(reloadMayFix(new Error("Unknown public page"))).toBe(false);

    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    expect(reloadMayFix(MISSING)).toBe(false);
    online.mockRestore();

    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    expect(reloadMayFix(MISSING)).toBe(false);
  });
});
