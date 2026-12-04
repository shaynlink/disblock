/**
 * How a built page loads the app. Vite writes the entry as a module script with
 * modulepreload links in the head, so the browser fetches every chunk alongside the
 * stylesheet. A prerendered page is already complete HTML: the app only makes it
 * interactive, so its scripts wait for the first paint instead of competing with it.
 */
import { SESSION_HINT_KEY, SIGNED_IN_PARAM } from "../lib/session.ts";

const ENTRY_SCRIPT = /[ \t]*<script type="module" crossorigin src="([^"]+)"><\/script>\n?/;
const MODULE_PRELOAD = /[ \t]*<link rel="modulepreload" crossorigin href="([^"]+)">\n?/g;

/**
 * Starts the app: the chunks' preloads and the entry script, all at once. It waits for the
 * first paint when the page's markup was prerendered for this URL. A visitor with a session
 * hint or back from signing in, a hidden tab, or any other URL (the single-page fallback
 * serves the landing's HTML for `/bots/...`) gets the app at once.
 *
 * `withAppLoader` inlines its source: it must only use its parameters and browser globals.
 */
export function loadApp(
  entry: string,
  preloads: readonly string[],
  sessionHintKey: string,
  signedInParam: string,
): void {
  let started = false;
  let paintObserver: PerformanceObserver | undefined;
  const start = () => {
    if (started) {
      return;
    }
    started = true;
    paintObserver?.disconnect();
    document.removeEventListener("visibilitychange", start);
    for (const href of preloads) {
      const link = document.createElement("link");
      link.rel = "modulepreload";
      link.crossOrigin = "";
      link.href = href;
      document.head.append(link);
    }
    const script = document.createElement("script");
    script.type = "module";
    script.crossOrigin = "";
    script.src = entry;
    document.head.append(script);
  };

  // Back from signing in, or a session hint: the app replaces this page, so it starts now.
  let signedIn = new URLSearchParams(location.search).has(signedInParam);
  try {
    signedIn ||= window.localStorage.getItem(sessionHintKey) === "1";
  } catch {
    // Storage blocked: only the sign-in parameter counts.
  }
  const path = location.pathname.endsWith("/") ? location.pathname : `${location.pathname}/`;
  const prerendered = document.getElementById("root")?.dataset.prerendered === path;
  const canObservePaint =
    typeof PerformanceObserver !== "undefined" &&
    PerformanceObserver.supportedEntryTypes.includes("paint");

  if (!prerendered || signedIn || !canObservePaint || document.visibilityState === "hidden") {
    start();
    return;
  }
  paintObserver = new PerformanceObserver(start);
  paintObserver.observe({ type: "paint", buffered: true });
  // A tab hidden before its first paint never paints until shown: load the app meanwhile.
  document.addEventListener("visibilitychange", start);
}

/** A value written into an inline script: JSON, with `<` escaped so it cannot close the tag. */
function scriptValue(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

/**
 * The built `index.html` with Vite's entry script and module preloads replaced by an
 * inline `loadApp` call at the end of the body.
 */
export function withAppLoader(html: string): string {
  const entry = ENTRY_SCRIPT.exec(html)?.[1];
  if (!entry) {
    throw new Error("The built index.html has no module entry script");
  }
  const preloads = [...html.matchAll(MODULE_PRELOAD)].map((match) => match[1]);
  const call = `(${loadApp.toString()})(${scriptValue(entry)}, ${scriptValue(preloads)}, ${scriptValue(SESSION_HINT_KEY)}, ${scriptValue(SIGNED_IN_PARAM)});`;

  return html
    .replace(ENTRY_SCRIPT, "")
    .replaceAll(MODULE_PRELOAD, "")
    .replace("</body>", `  <script>${call}</script>\n  </body>`);
}
