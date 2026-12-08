// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { SESSION_HINT_KEY, SIGNED_IN_PARAM } from "../lib/session.ts";
import { APP_LOAD_ID, type AppLoad, appLoaderScript, loadApp, withAppLoader } from "./appLoader.ts";

const BUILT_HTML = `<!doctype html>
<html lang="en">
  <head>
    <title>Disblock</title>
    <script type="module" crossorigin src="/assets/index-abc.js"></script>
    <link rel="modulepreload" crossorigin href="/assets/rolldown-runtime-def.js">
    <link rel="modulepreload" crossorigin href="/assets/react-vendor-ghi.js">
    <link rel="stylesheet" crossorigin href="/assets/index-jkl.css">
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
`;

/** A stand-in for the browser's paint timing: `paint()` delivers the first paint entry. */
class FakePaintObserver {
  static supportedEntryTypes = ["paint"];
  static instances: FakePaintObserver[] = [];
  disconnected = false;
  readonly callback: () => void;

  constructor(callback: () => void) {
    this.callback = callback;
    FakePaintObserver.instances.push(this);
  }

  observe() {}

  disconnect() {
    this.disconnected = true;
  }

  paint() {
    if (!this.disconnected) {
      this.callback();
    }
  }
}

function startedScripts(): string[] {
  return [...document.head.querySelectorAll<HTMLScriptElement>('script[type="module"]')].map(
    (script) => script.getAttribute("src") ?? "",
  );
}

function preloads(): string[] {
  return [...document.head.querySelectorAll('link[rel="modulepreload"]')].map(
    (link) => link.getAttribute("href") ?? "",
  );
}

/** A loader for `/assets/index.js`, with `vendor.js` for the app and `page.js` for the page. */
function load(overrides: Partial<AppLoad> = {}): AppLoad {
  return {
    entry: "/assets/index.js",
    preloads: ["/assets/vendor.js"],
    pagePreloads: ["/assets/page.js"],
    appForSignedIn: false,
    sessionHintKey: SESSION_HINT_KEY,
    signedInParam: SIGNED_IN_PARAM,
    ...overrides,
  };
}

function renderRoot(prerendered: string | null) {
  const root = document.createElement("div");
  root.id = "root";
  if (prerendered) {
    root.dataset.prerendered = prerendered;
  }
  document.body.replaceChildren(root);
}

describe("withAppLoader", () => {
  const page = {
    preloads: ["/assets/react-vendor-ghi.js", "/assets/LandingPage-mno.js"],
    appForSignedIn: true,
  };

  it("replaces the entry script and its preloads with one inline loader", () => {
    const html = withAppLoader(BUILT_HTML, page);
    expect(html).not.toContain('<script type="module"');
    expect(html).not.toContain("modulepreload crossorigin");
    expect(html).toContain('<link rel="stylesheet" crossorigin href="/assets/index-jkl.css">');
    expect(html).toContain(`  <script>${appLoaderScript()}</script>\n  </body>`);
  });

  it("runs the same script on every page, whatever the page loads", () => {
    const other = withAppLoader(BUILT_HTML, { preloads: [], appForSignedIn: false });
    const scripts = (html: string) =>
      [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
    expect(scripts(other)).toEqual(scripts(withAppLoader(BUILT_HTML, page)));
  });

  it("writes the app's chunks, then the page's own", () => {
    const data = new RegExp(
      `<script type="application/json" id="${APP_LOAD_ID}">([^<]*)</script>`,
    ).exec(withAppLoader(BUILT_HTML, page))?.[1];
    expect(JSON.parse(data ?? "null")).toEqual({
      entry: "/assets/index-abc.js",
      preloads: ["/assets/rolldown-runtime-def.js", "/assets/react-vendor-ghi.js"],
      pagePreloads: ["/assets/LandingPage-mno.js"],
      appForSignedIn: true,
      sessionHintKey: SESSION_HINT_KEY,
      signedInParam: SIGNED_IN_PARAM,
    });
  });

  it("refuses a page without an entry script", () => {
    expect(() => withAppLoader("<html><body></body></html>", page)).toThrow(
      /no module entry script/,
    );
  });
});

describe("loadApp", () => {
  beforeEach(() => {
    FakePaintObserver.instances = [];
    vi.stubGlobal("PerformanceObserver", FakePaintObserver);
    document.head.replaceChildren();
    window.history.replaceState(null, "", "/pricing/");
  });

  afterEach(() => {
    // Settles every loader a test left waiting, so none answers the next test's events.
    for (const observer of FakePaintObserver.instances) {
      observer.paint();
    }
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("starts from the page's data block when run as the inline script", () => {
    renderRoot(null);
    const data = document.createElement("script");
    data.type = "application/json";
    data.id = APP_LOAD_ID;
    data.textContent = JSON.stringify(load());
    document.body.append(data);
    // jsdom runs inline scripts, as the page does.
    const script = document.createElement("script");
    script.textContent = appLoaderScript();
    document.body.append(script);
    expect(startedScripts()).toEqual(["/assets/index.js"]);
    expect(preloads()).toEqual(["/assets/vendor.js"]);
  });

  it("waits for the first paint of the page prerendered for this URL", () => {
    renderRoot("/pricing/");
    loadApp(load());
    expect(startedScripts()).toEqual([]);

    FakePaintObserver.instances[0]?.paint();
    expect(startedScripts()).toEqual(["/assets/index.js"]);
    expect(preloads()).toEqual(["/assets/vendor.js", "/assets/page.js"]);
    expect(FakePaintObserver.instances[0]?.disconnected).toBe(true);
  });

  it("matches the URL with or without its trailing slash", () => {
    window.history.replaceState(null, "", "/pricing");
    renderRoot("/pricing/");
    loadApp(load());
    expect(startedScripts()).toEqual([]);
  });

  it("starts at once on a URL served another page's markup", () => {
    window.history.replaceState(null, "", "/bots/1");
    renderRoot("/");
    loadApp(load());
    expect(startedScripts()).toEqual(["/assets/index.js"]);
    expect(preloads()).toEqual(["/assets/vendor.js"]);
  });

  it("starts at once for a visitor with a session hint", () => {
    window.localStorage.setItem(SESSION_HINT_KEY, "1");
    renderRoot("/pricing/");
    loadApp(load());
    expect(startedScripts()).toEqual(["/assets/index.js"]);
  });

  it("starts at once back from signing in", () => {
    window.history.replaceState(null, "", "/?signed_in=1");
    renderRoot("/");
    loadApp(load());
    expect(startedScripts()).toEqual(["/assets/index.js"]);
  });

  it("starts at once where paint timing is not available", () => {
    vi.stubGlobal("PerformanceObserver", undefined);
    renderRoot("/pricing/");
    loadApp(load());
    expect(startedScripts()).toEqual(["/assets/index.js"]);
  });

  it("preloads the page's chunks for a signed-in visitor the page still renders for", () => {
    window.localStorage.setItem(SESSION_HINT_KEY, "1");
    renderRoot("/pricing/");
    loadApp(load());
    expect(preloads()).toEqual(["/assets/vendor.js", "/assets/page.js"]);
  });

  it("leaves the page's chunks to a signed-in visitor the app replaces it for", () => {
    window.history.replaceState(null, "", "/?signed_in=1");
    renderRoot("/");
    loadApp(load({ appForSignedIn: true }));
    expect(startedScripts()).toEqual(["/assets/index.js"]);
    expect(preloads()).toEqual(["/assets/vendor.js"]);
  });

  it("starts once when the tab is hidden before it paints", () => {
    renderRoot("/pricing/");
    loadApp(load());
    document.dispatchEvent(new Event("visibilitychange"));
    FakePaintObserver.instances[0]?.paint();
    expect(startedScripts()).toEqual(["/assets/index.js"]);
  });
});
