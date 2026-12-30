import { describe, expect, it } from "vite-plus/test";
import production from "../../wrangler.jsonc?raw";
import staging from "../../wrangler.staging.jsonc?raw";
import { publicRoutePath } from "../data/publicRoutes.ts";
import { publicPageEntries } from "../seo/build.ts";
import { appRoutes } from "../routes.tsx";
import { docsIndexTarget, isAppPath, keepsOpener } from "../../worker/paths.ts";
import { AUTHORIZE_PATH } from "./pendingAuthorization.ts";
import { SIGNED_IN_PARAM } from "./session.ts";
import type { RouteObject } from "react-router";
import { markdownFilePath } from "../seo/markdown.ts";

// Cloudflare looks for a static file first at any path missing there, before the worker can
// send it to the API (`isProxiedPath`).
describe("paths the worker receives", () => {
  const patterns = (config: string) => {
    const list = /"run_worker_first": \[([^\]]*)\]/.exec(config)?.[1] ?? "";
    return [...list.matchAll(/"([^"]+)"/g)].map(([, pattern]) => pattern);
  };
  const received = (path: string) =>
    patterns(production).some((pattern) =>
      pattern.endsWith("*") ? path.startsWith(pattern.slice(0, -1)) : path === pattern,
    );

  it("include what it sends to the API", () => {
    for (const path of [
      "/api/health",
      "/interactions/123",
      "/mcp",
      "/mcp/server-card",
      "/.well-known/oauth-protected-resource",
    ]) {
      expect(received(path), path).toBe(true);
    }
  });

  it("keep an application's popup through the request for access and the sign-in", () => {
    for (const path of [AUTHORIZE_PATH, `/?${SIGNED_IN_PARAM}=1`]) {
      expect(keepsOpener(new URL(path, "https://disblock.org")), path).toBe(true);
    }
  });

  it("are the same in staging", () => {
    expect(patterns(staging)).toEqual(patterns(production));
  });

  // Cloudflare refuses the whole list otherwise.
  it("are each needed", () => {
    const all = patterns(production);
    const covered = all.filter((path) =>
      all.some((rule) => rule !== path && rule.endsWith("*") && path.startsWith(rule.slice(0, -1))),
    );
    expect(covered).toEqual([]);
  });

  it("include every public page, whose Markdown it may choose", () => {
    const paths = publicPageEntries().flatMap(({ page, locale }) => [
      publicRoutePath(locale, page),
      `/${markdownFilePath(locale, page)}`,
    ]);
    expect(paths.filter((path) => !received(path))).toEqual([]);
  });

  // `_headers` would have browsers keep for a year the 404 of a build file, which only the
  // Worker answers without a cache.
  it("leave build files to the assets first", () => {
    expect(patterns(production).filter((pattern) => pattern.includes("/assets"))).toEqual([]);
    expect(patterns(production)).not.toContain("/*");
  });
});

// The Worker answers a 404 for any other path without a file (`assetOrApp`).
describe("paths the worker answers with the app", () => {
  const pathsOf = (routes: readonly RouteObject[], base = ""): string[] =>
    routes.flatMap((route) => {
      const path = route.path?.startsWith("/") ? route.path : `${base}/${route.path ?? ""}`;
      const full = path.replace(/\/+/g, "/").replace(/(.)\/$/, "$1");
      return [full, ...pathsOf(route.children ?? [], full)];
    });

  it("are every route that is not a page of the build", () => {
    const pages = new Set(
      publicPageEntries().map(({ page, locale }) =>
        publicRoutePath(locale, page).replace(/(.)\/$/, "$1"),
      ),
    );
    const views = pathsOf(appRoutes).filter(
      (path) => !pages.has(path) && !path.endsWith("*") && docsIndexTarget(path) === null,
    );
    expect(views).toContain("/account/billing");
    expect(views).toContain("/bots/:id/blocks");
    expect(views.filter((path) => !isAppPath(path))).toEqual([]);
    expect([...pages].filter((path) => isAppPath(path))).toEqual([]);
  });
});
