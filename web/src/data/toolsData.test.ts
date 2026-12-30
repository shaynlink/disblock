import { describe, expect, it } from "vite-plus/test";
import { resolveDocHref } from "../lib/docLinks.ts";
import { docsIn } from "./docsCopy.ts";
import type { DocBlock } from "./docsData.ts";
import { DOC_SLUGS } from "./docsMeta.ts";
import { SUPPORTED_LOCALES } from "../i18n/locales.ts";
import { toolsCopyIn } from "./toolsCopyAll.ts";
import { TOOL_RELATED, TOOL_SLUGS } from "./toolsMeta.ts";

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
      return [...block.head, ...block.rows.flat()];
    case "blocks":
      return [block.caption];
    case "keys":
      return block.items.map((item) => item.label);
    case "qa":
      return block.items.flatMap((item) => [item.question, ...item.answer]);
  }
}

describe("tools content", () => {
  it("names each article as the documentation does", () => {
    for (const locale of SUPPORTED_LOCALES) {
      for (const slug of DOC_SLUGS) {
        expect(toolsCopyIn(locale).common.docTitles[slug]).toBe(docsIn(locale)[slug].title);
      }
    }
  });

  it("gives both locales the same sections, steps and questions", () => {
    for (const slug of TOOL_SLUGS) {
      const shapes = SUPPORTED_LOCALES.map((locale) => {
        const tool = toolsCopyIn(locale).tools[slug];
        return {
          sections: tool.sections.map((section) => ({
            id: section.id,
            blocks: section.blocks.map((block) => block.type),
          })),
          faq: tool.faq.length,
        };
      });
      for (const shape of shapes.slice(1)) {
        expect(shape).toEqual(shapes[0]);
      }
    }
  });

  it("keeps titles and descriptions as short as the documentation's", () => {
    for (const locale of SUPPORTED_LOCALES) {
      const copy = toolsCopyIn(locale);
      expect(copy.index.seo.title.length).toBeLessThanOrEqual(75);
      expect(copy.index.seo.description.length).toBeLessThanOrEqual(200);
      for (const slug of TOOL_SLUGS) {
        const tool = copy.tools[slug];
        expect(tool.seoTitle.length, `${locale} ${slug}`).toBeLessThanOrEqual(75);
        expect(tool.seoDescription.length, `${locale} ${slug}`).toBeLessThanOrEqual(200);
        expect(tool.summary.length, `${locale} ${slug}`).toBeLessThanOrEqual(200);
        expect(tool.faq.length).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("only links to pages that exist", () => {
    for (const locale of SUPPORTED_LOCALES) {
      for (const slug of TOOL_SLUGS) {
        const tool = toolsCopyIn(locale).tools[slug];
        const texts = [
          ...tool.sections.flatMap((section) => section.blocks.flatMap(blockStrings)),
          ...tool.faq.map((item) => item.answer),
        ];
        for (const text of texts) {
          for (const match of text.matchAll(LINK_PATTERN)) {
            expect(() => resolveDocHref(locale, match[1] ?? "")).not.toThrow();
          }
        }
      }
    }
  });

  it("relates each tool to documentation", () => {
    for (const slug of TOOL_SLUGS) {
      expect(TOOL_RELATED[slug].docs.length).toBeGreaterThan(0);
    }
  });

  it("links every tool from at least two others", () => {
    for (const slug of TOOL_SLUGS) {
      expect(TOOL_RELATED[slug].tools, slug).not.toContain(slug);
      const from = TOOL_SLUGS.filter((other) => TOOL_RELATED[other].tools.includes(slug));
      expect(from.length, slug).toBeGreaterThanOrEqual(2);
    }
  });
});
