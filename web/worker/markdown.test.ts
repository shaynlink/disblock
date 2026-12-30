import { describe, expect, it } from "vite-plus/test";
import { isPagePath, prefersMarkdown } from "./markdown";

describe("asking for Markdown", () => {
  it.each([
    "text/markdown",
    "text/markdown, text/html;q=0.9, */*;q=0.1",
    "text/markdown, text/html, */*",
    "TEXT/Markdown;q=0.8, text/html;q=0.5",
  ])("prefers it for %s", (accept) => {
    expect(prefersMarkdown(accept)).toBe(true);
  });

  it.each([
    null,
    "",
    "*/*",
    "text/*",
    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "text/html, text/markdown;q=0.5",
    "text/markdown;q=0.5, */*",
    "text/markdown;q=0",
  ])("keeps HTML for %s", (accept) => {
    expect(prefersMarkdown(accept)).toBe(false);
  });
});

describe("paths of pages", () => {
  it.each(["/", "/pricing", "/fr/docs/triggers/", "/bots/123"])("recognizes %s", (path) => {
    expect(isPagePath(path)).toBe(true);
  });

  it.each(["/llms.txt", "/assets/index-abc.js", "/.well-known/api-catalog"])(
    "leaves out %s",
    (path) => {
      expect(isPagePath(path)).toBe(false);
    },
  );
});
