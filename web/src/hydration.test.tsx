// @vitest-environment jsdom
import { StrictMode, act } from "react";
import { hydrateRoot } from "react-dom/client";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  type Locale,
  PUBLIC_PAGE_KINDS,
  type PublicPageKind,
  SUPPORTED_LOCALES,
  publicCanonicalPath,
} from "./data/landingData.ts";
import { renderPublicPageHtml } from "./prerender.ts";
import { appRoutes } from "./routes.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

/** `docs/triggers` and `docs/getting-started` are one kind of page, `docs/`. */
function pageKind(page: PublicPageKind): string {
  const slash = page.indexOf("/");
  return slash === -1 ? page : page.slice(0, slash + 1);
}

/** One page of each kind: the landing, each legal page, one article, one template... */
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
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function hydratePrerendered(locale: Locale, page: PublicPageKind) {
  const container = document.createElement("div");
  container.innerHTML = renderPublicPageHtml(page, locale);
  document.body.append(container);
  const prerendered = [...container.querySelectorAll("*")];

  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const recoverableErrors: unknown[] = [];
  const router = createMemoryRouter(appRoutes, {
    initialEntries: [publicCanonicalPath(locale, page)],
  });

  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = await act(async () =>
    hydrateRoot(
      container,
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>,
      { onRecoverableError: (error) => recoverableErrors.push(error) },
    ),
  );
  const kept = prerendered.filter((node) => node.isConnected).length;
  const errors = consoleError.mock.calls.map((args) => args.map(String).join(" ").slice(0, 400));
  act(() => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;

  return { prerendered: prerendered.length, kept, recoverableErrors, errors };
}

describe("hydrating the prerendered pages", () => {
  it("covers each kind of public page", () => {
    expect(PAGES).toEqual(
      expect.arrayContaining(["landing", "pricing", "templates", "privacy", "help"]),
    );
    expect(PAGES.some((page) => page.startsWith("docs/"))).toBe(true);
    expect(PAGES.some((page) => page.startsWith("templates/"))).toBe(true);
    expect(PAGES.some((page) => page.startsWith("compare/"))).toBe(true);
  });

  for (const locale of SUPPORTED_LOCALES) {
    for (const page of PAGES) {
      it(`keeps every node of the ${locale} ${page} page`, async () => {
        const result = await hydratePrerendered(locale, page);
        expect(result.prerendered).toBeGreaterThan(0);
        expect(result.recoverableErrors).toEqual([]);
        expect(result.errors).toEqual([]);
        expect(result.kept).toBe(result.prerendered);
      });
    }
  }
});
