import { describe, expect, it } from "vite-plus/test";
import { resolveDocHref } from "../lib/docLinks.ts";
import { searchDocs, troubleshootingEntry } from "./docsSearch.ts";
import { docsIn } from "./docsCopy.ts";
import {
  type DocBlock,
  HELP_COMMON_ISSUES,
  HELP_COPY,
  HELP_POPULAR,
  INLINE_BLOCK_PATTERN,
  readingMinutes,
} from "./docsData.ts";
import { DOC_READING_ORDER, DOC_SECTION_ARTICLES, DOC_SECTION_IDS, DOC_SLUGS } from "./docsMeta.ts";
import { SUPPORTED_LOCALES } from "../i18n/locales.ts";
import { translated } from "../i18n/catalog.ts";

const LINK_PATTERN = /\[[^\]]+\]\(([^)\s]+)\)/g;

function blockStrings(block: DocBlock): string[] {
  switch (block.type) {
    case "p":
      return [block.text];
    case "list":
      return block.items;
    case "steps":
      return block.items.flatMap((item) => [item.title, item.text]);
    case "callout":
      return [block.title, block.text];
    case "table":
      return block.rows.flat();
    case "blocks":
    case "keys":
      return [];
    case "qa":
      return block.items.flatMap((item) => item.answer);
  }
}

/** Every anchor an article exposes: its section headings and troubleshooting answers. */
function anchorsOf(locale: (typeof SUPPORTED_LOCALES)[number], slug: (typeof DOC_SLUGS)[number]) {
  const article = docsIn(locale)[slug];
  return new Set([
    ...article.sections.map((section) => section.id),
    ...article.sections.flatMap((section) =>
      section.blocks.flatMap((block) => (block.type === "qa" ? block.items.map((i) => i.id) : [])),
    ),
  ]);
}

describe("documentation content", () => {
  it("files every article in exactly one section", () => {
    const filed = DOC_SECTION_IDS.flatMap((section) => DOC_SECTION_ARTICLES[section]);
    expect([...filed].sort()).toEqual([...DOC_SLUGS].sort());
    expect(DOC_READING_ORDER).toHaveLength(DOC_SLUGS.length);
  });

  it("gives both locales the same structure and anchors", () => {
    for (const slug of DOC_SLUGS) {
      const [first, ...others] = SUPPORTED_LOCALES.map((locale) => anchorsOf(locale, slug));
      for (const anchors of others) {
        expect([...anchors]).toEqual([...(first ?? [])]);
      }
      for (const locale of SUPPORTED_LOCALES) {
        const article = docsIn(locale)[slug];
        const ids = article.sections.map((section) => section.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(article.title.length).toBeGreaterThan(0);
        expect(article.seoDescription.length).toBeLessThanOrEqual(200);
        expect(readingMinutes(article)).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("only links to pages and anchors that exist", () => {
    for (const locale of SUPPORTED_LOCALES) {
      for (const slug of DOC_SLUGS) {
        const texts = docsIn(locale)[slug].sections.flatMap((section) =>
          section.blocks.flatMap(blockStrings),
        );
        for (const text of texts) {
          for (const match of text.matchAll(LINK_PATTERN)) {
            const target = match[1] ?? "";
            const link = resolveDocHref(locale, target);
            const [base = "", anchor] = target.split("#");
            if (link.kind === "route" && anchor && DOC_SLUGS.includes(base as never)) {
              expect(anchorsOf(locale, base as (typeof DOC_SLUGS)[number])).toContain(anchor);
            }
          }
        }
      }
    }
  });

  it("names blocks with a known editor category", () => {
    let named = 0;
    for (const locale of SUPPORTED_LOCALES) {
      for (const slug of DOC_SLUGS) {
        const texts = docsIn(locale)[slug].sections.flatMap((section) =>
          section.blocks.flatMap(blockStrings),
        );
        for (const text of texts) {
          const tags = text.match(/\[\[[^\]]*\]\]/g) ?? [];
          const valid = [...text.matchAll(INLINE_BLOCK_PATTERN)];
          expect(valid).toHaveLength(tags.length);
          named += valid.length;
        }
      }
    }
    expect(named).toBeGreaterThan(0);
  });

  it("points the help center's shortcuts at real anchors", () => {
    for (const locale of SUPPORTED_LOCALES) {
      for (const item of translated(HELP_POPULAR, "helpPopular", locale)) {
        if (item.anchor) {
          expect(anchorsOf(locale, item.slug)).toContain(item.anchor);
        }
      }
      for (const id of HELP_COMMON_ISSUES) {
        expect(troubleshootingEntry(docsIn(locale), id)).not.toBeNull();
      }
      expect(translated(HELP_COPY, "help", locale).quickStart.steps).toHaveLength(4);
    }
  });

  it("finds articles by title, by section and across accents", () => {
    const intents = searchDocs(docsIn("en"), "privileged intents");
    expect(intents[0]?.slug).toBe("discord-setup");
    expect(intents[0]?.anchor).toBe("privileged-intents");

    expect(searchDocs(docsIn("en"), "{member:")[0]?.slug).toBe("logic-and-variables");
    expect(searchDocs(docsIn("fr"), "depannage").map((hit) => hit.slug)).toContain(
      "troubleshooting",
    );
    expect(searchDocs(docsIn("en"), "   ")).toEqual([]);
    expect(searchDocs(docsIn("en"), "zzzz-no-such-thing")).toEqual([]);
  });
});
