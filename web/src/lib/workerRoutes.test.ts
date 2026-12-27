import { describe, expect, it } from "vite-plus/test";
import production from "../../wrangler.jsonc?raw";
import staging from "../../wrangler.staging.jsonc?raw";
import { publicRoutePath } from "../data/publicRoutes.ts";
import { publicPageEntries } from "../seo/build.ts";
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

  it("are the same in staging", () => {
    expect(patterns(staging)).toEqual(patterns(production));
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
