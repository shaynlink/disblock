// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { SESSION_HINT_KEY, SIGNED_IN_PARAM } from "../lib/session.ts";
import { loadApp, withAppLoader } from "./appLoader.ts";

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

function renderRoot(prerendered: string | null) {
  const root = document.createElement("div");
  root.id = "root";
  if (prerendered) {
    root.dataset.prerendered = prerendered;
  }
  document.body.replaceChildren(root);
}

describe("withAppLoader", () => {
  it("replaces the entry script and its preloads with one inline loader", () => {
    const html = withAppLoader(BUILT_HTML);
    expect(html).not.toContain('<script type="module"');
    expect(html).not.toContain("modulepreload crossorigin");
    expect(html).toContain('<link rel="stylesheet" crossorigin href="/assets/index-jkl.css">');
    expect(html).toMatch(
      /<script>\(function loadApp\([\s\S]*\}\)\("\/assets\/index-abc\.js", \["\/assets\/rolldown-runtime-def\.js","\/assets\/react-vendor-ghi\.js"\], "disblock_signed_in", "signed_in"\);<\/script>\n {2}<\/body>/,
    );
  });

  it("refuses a page without an entry script", () => {
    expect(() => withAppLoader("<html><body></body></html>")).toThrow(/no module entry script/);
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

  it("waits for the first paint of the page prerendered for this URL", () => {
    renderRoot("/pricing/");
    loadApp("/assets/index.js", ["/assets/vendor.js"], SESSION_HINT_KEY, SIGNED_IN_PARAM);
    expect(startedScripts()).toEqual([]);

    FakePaintObserver.instances[0]?.paint();
    expect(startedScripts()).toEqual(["/assets/index.js"]);
    expect(preloads()).toEqual(["/assets/vendor.js"]);
    expect(FakePaintObserver.instances[0]?.disconnected).toBe(true);
  });

  it("matches the URL with or without its trailing slash", () => {
    window.history.replaceState(null, "", "/pricing");
    renderRoot("/pricing/");
    loadApp("/assets/index.js", [], SESSION_HINT_KEY, SIGNED_IN_PARAM);
    expect(startedScripts()).toEqual([]);
  });

  it("starts at once on a URL served another page's markup", () => {
    window.history.replaceState(null, "", "/bots/1");
    renderRoot("/");
    loadApp("/assets/index.js", ["/assets/vendor.js"], SESSION_HINT_KEY, SIGNED_IN_PARAM);
    expect(startedScripts()).toEqual(["/assets/index.js"]);
    expect(preloads()).toEqual(["/assets/vendor.js"]);
  });

  it("starts at once for a visitor with a session hint", () => {
    window.localStorage.setItem(SESSION_HINT_KEY, "1");
    renderRoot("/pricing/");
    loadApp("/assets/index.js", [], SESSION_HINT_KEY, SIGNED_IN_PARAM);
    expect(startedScripts()).toEqual(["/assets/index.js"]);
  });

  it("starts at once back from signing in", () => {
    window.history.replaceState(null, "", "/?signed_in=1");
    renderRoot("/");
    loadApp("/assets/index.js", [], SESSION_HINT_KEY, SIGNED_IN_PARAM);
    expect(startedScripts()).toEqual(["/assets/index.js"]);
  });

  it("starts at once where paint timing is not available", () => {
    vi.stubGlobal("PerformanceObserver", undefined);
    renderRoot("/pricing/");
    loadApp("/assets/index.js", [], SESSION_HINT_KEY, SIGNED_IN_PARAM);
    expect(startedScripts()).toEqual(["/assets/index.js"]);
  });

  it("starts once when the tab is hidden before it paints", () => {
    renderRoot("/pricing/");
    loadApp("/assets/index.js", [], SESSION_HINT_KEY, SIGNED_IN_PARAM);
    document.dispatchEvent(new Event("visibilitychange"));
    FakePaintObserver.instances[0]?.paint();
    expect(startedScripts()).toEqual(["/assets/index.js"]);
  });
});
