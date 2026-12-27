import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { INDEX_NOW_KEY, changedAddresses, submission } from "./indexNow.ts";
import { publicPageEntries, isIndexablePage, sitemapXml } from "../src/seo/build.ts";

const SITE = "https://disblock.org";
const url = (path: string, date: string) =>
  `<url><loc>${SITE}${path}</loc><lastmod>${date}</lastmod></url>`;

describe("IndexNow", () => {
  it("submits the pages that are new, changed or gone", () => {
    const before =
      url("/", "2026-12-01") + url("/pricing/", "2026-12-01") + url("/old/", "2026-12-01");
    const after =
      url("/", "2026-12-02") + url("/pricing/", "2026-12-01") + url("/new/", "2026-12-02");
    expect(changedAddresses(before, after)).toEqual([`${SITE}/`, `${SITE}/new/`, `${SITE}/old/`]);
    expect(changedAddresses(after, after)).toEqual([]);
  });

  it("reads the site's own sitemap", () => {
    const pages = publicPageEntries().filter(({ page }) => isIndexablePage(page));
    expect(changedAddresses("", sitemapXml(SITE))).toHaveLength(pages.length);
  });

  it("proves it owns the site with a file the build serves", () => {
    const file = `public/${INDEX_NOW_KEY}.txt`;
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toBe(INDEX_NOW_KEY);
    expect(submission([`${SITE}/`])).toEqual({
      host: "disblock.org",
      key: INDEX_NOW_KEY,
      keyLocation: `${SITE}/${INDEX_NOW_KEY}.txt`,
      urlList: [`${SITE}/`],
    });
  });
});
