import { describe, expect, it } from "vite-plus/test";
import { SUPPORTED_LOCALES } from "../i18n/locales.ts";
import type { IndexedPage } from "../search/siteSearch.ts";
import { renderPublicPageHtml } from "../prerender.ts";
import { publicPageEntries } from "./build.ts";
import { documentMarkdown, markdownFilePath, pageMarkdown, siteSearchIndex } from "./markdown.ts";

const SITE = "https://disblock.org";
const convert = (content: string) => documentMarkdown(`<main>${content}</main>`, SITE);

describe("pages as Markdown", () => {
  it("leaves out what only works on screen", () => {
    expect(
      convert(
        '<h2>Title<a href="#title" data-markdown="skip" aria-label="Title"><svg></svg></a></h2><button>Copy</button><p>Text.</p><nav><a href="/">Home</a></nav>',
      ),
    ).toBe("## Title\n\nText.");
  });

  it("writes whole addresses, terms and folded questions", () => {
    expect(
      convert(
        "<dl><div><dt>Role</dt><dd>Its <code>id</code></dd></div><div><dt>Name</dt><dd>What members see</dd></div></dl>",
      ),
    ).toBe("- **Role**: Its `id`\n\n- **Name**: What members see");
    expect(
      convert(
        '<details><summary>Why?</summary><p>See <a href="/pricing/">prices</a>.</p></details>',
      ),
    ).toBe("### Why?\n\nSee [prices](https://disblock.org/pricing/).");
  });

  it("separates words that only the style sets apart", () => {
    expect(convert('<a href="/a/"><h3>Roles</h3><span>Pro</span><p>Gives roles.</p></a>')).toBe(
      "[Roles Pro Gives roles.](https://disblock.org/a/)",
    );
  });

  it("starts with what the page's head says", async () => {
    const html = await renderPublicPageHtml("pricing", "fr");
    const markdown = pageMarkdown(html, SITE, "fr", "pricing");
    expect(markdown).toMatch(/^---\ntitle: "/);
    expect(markdown).toContain('\nurl: "https://disblock.org/fr/pricing/"\nlanguage: "fr"\n');
    expect(markdown).toContain(
      '  endpoint: "https://disblock.org/.well-known/search?q={query}&lang=fr"\n',
    );
    expect(markdown).toContain("| Free | Nano | Starter | Pro | Ultra | Max |");
    expect(markdownFilePath("fr", "pricing")).toBe("fr/pricing/index.md");
    expect(markdownFilePath("en", "landing")).toBe("index.md");
  });

  it.each(SUPPORTED_LOCALES)(
    "gives every page a title, no HTML and a place in the search (%s)",
    async (locale) => {
      const files = new Map<string, string>();
      for (const { page } of publicPageEntries().filter((entry) => entry.locale === locale)) {
        const markdown = documentMarkdown(await renderPublicPageHtml(page, locale), SITE);
        expect(markdown, page).toMatch(/^# .+$/m);
        const prose = markdown.replace(/```[\s\S]*?```|`[^`\n]*`/g, "");
        expect(prose, page).not.toMatch(/<\/?(?:a|d[dlt]|div|h\d|li|p|span|time|ul)\b/);
        files.set(page, markdown);
      }
      const index = JSON.parse(
        siteSearchIndex(locale, (_locale, page) => files.get(page) ?? ""),
      ) as IndexedPage[];
      expect(index.length).toBeGreaterThan(50);
      for (const { path, title, sections } of index) {
        expect(title, path).not.toBe("");
        expect(sections.length, path).toBeGreaterThan(0);
      }
    },
    // Renders every public page of the language: over 5 seconds on the slowest runners of GitHub.
    30_000,
  );
});
