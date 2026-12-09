/**
 * How a built page loads the app. Vite writes the entry as a module script with
 * modulepreload links in the head, so the browser fetches every chunk alongside the
 * stylesheet. A prerendered page is already complete HTML: the app only makes it
 * interactive, so its scripts wait for the first paint instead of competing with it.
 */
import { SESSION_HINT_KEY, SIGNED_IN_PARAM } from "../lib/session.ts";

const ENTRY_SCRIPT = /[ \t]*<script type="module" crossorigin src="([^"]+)"><\/script>\n?/;
const MODULE_PRELOAD = /[ \t]*<link rel="modulepreload" crossorigin href="([^"]+)">\n?/g;

/** What `loadApp` starts, written into the page by the build. */
export interface AppLoad {
  /** The app's entry module. */
  entry: string;
  /** The chunks the entry imports: every page loads them. */
  preloads: readonly string[];
  /** The chunks this page renders from, which the entry only asks for once it runs. */
  pagePreloads: readonly string[];
  /** Whether a signed-in visitor gets the app instead of this page: the landing at `/`. */
  appForSignedIn: boolean;
  sessionHintKey: string;
  signedInParam: string;
}

/**
 * Starts the app: the chunks' preloads and the entry script, all at once. It waits for the
 * first paint when the page's markup was prerendered for this URL. A visitor with a session
 * hint or back from signing in, a hidden tab, or any other URL (the single-page fallback
 * serves the landing's HTML for `/bots/...`) gets the app at once.
 *
 * The page's own chunks load with the app's when the page renders: on its own URL, unless
 * a signed-in visitor gets the app there instead.
 *
 * `withAppLoader` inlines its source: it must only use its parameter and browser globals.
 */
export function loadApp(load: AppLoad): void {
  let signedIn = new URLSearchParams(location.search).has(load.signedInParam);
  try {
    signedIn ||= window.localStorage.getItem(load.sessionHintKey) === "1";
  } catch {
    // Storage blocked: only the sign-in parameter counts.
  }
  const path = location.pathname.endsWith("/") ? location.pathname : `${location.pathname}/`;
  const prerendered = document.getElementById("root")?.dataset.prerendered === path;
  const rendersPage = prerendered && !(signedIn && load.appForSignedIn);
  const preloads = rendersPage ? [...load.preloads, ...load.pagePreloads] : load.preloads;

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
    script.src = load.entry;
    document.head.append(script);
  };

  const canObservePaint =
    typeof PerformanceObserver !== "undefined" &&
    PerformanceObserver.supportedEntryTypes.includes("paint");
  // Back from signing in, or a session hint: the app replaces this page, so it starts now.
  if (!prerendered || signedIn || !canObservePaint || document.visibilityState === "hidden") {
    start();
    return;
  }
  paintObserver = new PerformanceObserver(start);
  paintObserver.observe({ type: "paint", buffered: true });
  // A tab hidden before its first paint never paints until shown: load the app meanwhile.
  document.addEventListener("visibilitychange", start);
}

/** A value written into a script element: JSON, with `<` escaped so it cannot close the tag. */
function scriptValue(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

/** The page a document loads the app for. */
export interface AppLoaderPage {
  /** The chunks the page renders from. */
  preloads: readonly string[];
  /** Whether a signed-in visitor gets the app instead of the page. */
  appForSignedIn: boolean;
}

/** Holds a page's `AppLoad`, as JSON: a data block the browser never runs. */
export const APP_LOAD_ID = "app-load";

/**
 * The inline script that starts the app, the same on every page: it reads the page's
 * `AppLoad` from the data block, so the Content-Security-Policy allows it by one hash.
 */
export function appLoaderScript(): string {
  return `(${loadApp.toString()})(JSON.parse(document.getElementById(${JSON.stringify(APP_LOAD_ID)}).textContent));`;
}

/**
 * The built `index.html` with Vite's entry script and module preloads replaced by the
 * page's `AppLoad` and the `loadApp` script at the end of the body, which also preloads
 * `page`'s chunks.
 */
export function withAppLoader(html: string, page: AppLoaderPage): string {
  const entry = ENTRY_SCRIPT.exec(html)?.[1];
  if (!entry) {
    throw new Error("The built index.html has no module entry script");
  }
  const preloads = [...html.matchAll(MODULE_PRELOAD)].map((match) => match[1]);
  const load: AppLoad = {
    entry,
    preloads,
    pagePreloads: page.preloads.filter((href) => href !== entry && !preloads.includes(href)),
    appForSignedIn: page.appForSignedIn,
    sessionHintKey: SESSION_HINT_KEY,
    signedInParam: SIGNED_IN_PARAM,
  };
  const scripts =
    `  <script type="application/json" id="${APP_LOAD_ID}">${scriptValue(load)}</script>\n` +
    `  <script>${appLoaderScript()}</script>\n  </body>`;

  return html.replace(ENTRY_SCRIPT, "").replaceAll(MODULE_PRELOAD, "").replace("</body>", scripts);
}
