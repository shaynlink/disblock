// @vitest-environment jsdom
import { StrictMode, act, createElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { prerender } from "react-dom/static";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  PUBLIC_PAGE_KINDS,
  type PublicPageKind,
  publicCanonicalPath,
  toolPageKind,
} from "./data/publicRoutes.ts";
import { type Locale, SUPPORTED_LOCALES } from "./i18n/locales.ts";
import { TOOL_SLUGS } from "./data/toolsMeta.ts";
import { loadPublicPage } from "./pages/publicPageModules.ts";
import { renderPublicPageHtml } from "./prerender.ts";
import { appRoutes } from "./routes.tsx";
import { publicPageSeo } from "./seo/pages.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

/** `docs/triggers` and `docs/getting-started` are one kind of page, `docs/`. */
function pageKind(page: PublicPageKind): string {
  // Each tool is its own component, with state of its own to hydrate.
  if (page.startsWith("tools/")) {
    return page;
  }
  const slash = page.indexOf("/");
  return slash === -1 ? page : page.slice(0, slash + 1);
}

/** One page of each kind: the landing, each legal page, one article, one template, every tool... */
const PAGES = PUBLIC_PAGE_KINDS.filter(
  (page, index, pages) => pages.findIndex((other) => pageKind(other) === pageKind(page)) === index,
);

/** jsdom has no layout: the landing's header measures itself with a ResizeObserver. */
class NoLayoutResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoLayoutResizeObserver);
  // Nor scrolling: a route change scrolls to the top, which jsdom reports as not implemented.
  vi.stubGlobal("scrollTo", () => {});
});

afterEach(() => {
  document.head.replaceChildren();
  document.title = "";
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/**
 * The build prerenders in Node and the page hydrates in the browser: they share no module.
 * Here both run in one realm, and a server render that waited on a lazy page leaves its
 * last context values on the context objects the client reads too, until the next server
 * render switches back to the root context. This one does that.
 */
async function settleServerContext() {
  await prerender(createElement("div"));
}

/** React's development warning about the server renderer having used the same contexts. */
const SHARED_REALM_WARNING = "Detected multiple renderers concurrently rendering the same context";

/** Whether React owns a DOM node: hydration attaches its fiber to every node it adopts. */
function hydrated(node: Element): boolean {
  return Object.keys(node).some((key) => key.startsWith("__reactFiber$"));
}

async function hydratePrerendered(locale: Locale, page: PublicPageKind) {
  // A head that describes another page: the page writes its own title and description.
  const description = document.createElement("meta");
  description.name = "description";
  document.head.append(description);
  const container = document.createElement("div");
  container.innerHTML = await renderPublicPageHtml(page, locale);
  document.body.append(container);
  const prerendered = [...container.querySelectorAll("*")];

  await settleServerContext();

  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const recoverableErrors: unknown[] = [];
  const router = createMemoryRouter(appRoutes, {
    initialEntries: [publicCanonicalPath(locale, page)],
  });

  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = await act(async () => {
    const hydrating = hydrateRoot(
      container,
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>,
      { onRecoverableError: (error) => recoverableErrors.push(error) },
    );
    // The page's chunks arrive after the app, as in the browser.
    await loadPublicPage(locale, page);
    return hydrating;
  });
  const kept = prerendered.filter((node) => node.isConnected).length;
  const adopted = prerendered.filter(hydrated).length;
  const errors = consoleError.mock.calls
    .map((args) => args.map(String).join(" ").slice(0, 400))
    .filter((message) => !message.startsWith(SHARED_REALM_WARNING));
  const head = { title: document.title, description: description.content };
  act(() => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;

  return { prerendered: prerendered.length, kept, adopted, recoverableErrors, errors, head };
}

describe("hydrating the prerendered pages", () => {
  it("covers each kind of public page", () => {
    expect(PAGES).toEqual(
      expect.arrayContaining(["landing", "pricing", "templates", "privacy", "help"]),
    );
    expect(PAGES.some((page) => page.startsWith("docs/"))).toBe(true);
    expect(PAGES.some((page) => page.startsWith("templates/"))).toBe(true);
    expect(PAGES.some((page) => page.startsWith("compare/"))).toBe(true);
    expect(PAGES).toEqual(expect.arrayContaining(["tools", ...TOOL_SLUGS.map(toolPageKind)]));
  });

  for (const locale of SUPPORTED_LOCALES) {
    for (const page of PAGES) {
      it(`keeps every node of the ${locale} ${page} page`, async () => {
        const result = await hydratePrerendered(locale, page);
        expect(result.prerendered).toBeGreaterThan(0);
        expect(result.recoverableErrors).toEqual([]);
        expect(result.errors).toEqual([]);
        expect(result.kept).toBe(result.prerendered);
        expect(result.adopted).toBe(result.prerendered);
      });

      it(`gives the ${locale} ${page} page the head the build writes for it`, async () => {
        const { title, description } = publicPageSeo(locale, page);
        expect((await hydratePrerendered(locale, page)).head).toEqual({ title, description });
      });
    }
  }
});
