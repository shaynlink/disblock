/**
 * What browsers, and Vite for stylesheets, say when a file of the build cannot be loaded. A tab
 * opened before a deploy asks for files of the build it runs, which the deploy replaced.
 */
const BUILD_FILE_ERRORS: readonly RegExp[] = [
  /Failed to fetch dynamically imported module/, // Chromium
  /error loading dynamically imported module/, // Firefox
  /Importing a module script failed/, // Safari
  /is not a valid JavaScript MIME type/, // Safari, given a page instead of a script
  /Unable to preload CSS for/, // Vite
];

/** Whether `error` is a file of the build that could not be loaded. */
export function isBuildFileError(error: unknown): boolean {
  return error instanceof Error && BUILD_FILE_ERRORS.some((said) => said.test(error.message));
}

export const RELOADED_AT_KEY = "disblock_build_reloaded_at";

/** A file still missing this soon after a reload is not a deploy: reloading again would loop. */
const RELOAD_INTERVAL_MS = 60_000;

/**
 * Whether reloading the page may get past `error`: a file of the build is missing, the browser is
 * online, and the page was not already reloaded for it.
 */
export function reloadMayFix(error: unknown): boolean {
  if (!isBuildFileError(error) || !navigator.onLine) {
    return false;
  }
  try {
    const reloadedAt = Number(window.sessionStorage.getItem(RELOADED_AT_KEY) ?? 0);
    return Date.now() - reloadedAt > RELOAD_INTERVAL_MS;
  } catch {
    // Storage blocked: nothing would stop a loop.
    return false;
  }
}

/** Loads the page again, with the current build, and remembers it for `reloadMayFix`. */
export function reloadForCurrentBuild(): void {
  window.sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
  window.location.reload();
}
