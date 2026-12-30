import { describe, expect, it } from "vite-plus/test";
import { templateSlug } from "../blocks/templateCatalog.ts";
import { resolveDocHref } from "../lib/docLinks.ts";
import { BLOCK_REFERENCE, blockReferenceLabel } from "./blockReference.ts";
import { BLOG_COPY } from "./blogData.ts";
import {
  BLOG_INDEXABLE_TAG_MIN,
  BLOG_META,
  BLOG_RELATED,
  BLOG_SLUGS,
  BLOG_SLUGS_BY_DATE,
  BLOG_TAGS,
  blogPostsForTag,
  isBlogTagIndexable,
} from "./blogMeta.ts";
import { blogPostsIn } from "./blogPostsAll.ts";
import { docsIn } from "./docsCopy.ts";
import { type DocBlock, INLINE_BLOCK_PATTERN, readingMinutes } from "./docsData.ts";
import { DOC_SLUGS } from "./docsMeta.ts";
import { docPageKind, publicRoutePath, templatePageKind, toolPageKind } from "./publicRoutes.ts";
import { type Locale, SUPPORTED_LOCALES } from "../i18n/locales.ts";
import { toolsCopyIn } from "./toolsCopyAll.ts";
import { TOOL_SLUGS } from "./toolsMeta.ts";
import { translated } from "../i18n/catalog.ts";

const LINK_PATTERN = /\[[^\]]+\]\(([^)\s]+)\)/g;
function knownBlockLabels(locale: Locale): ReadonlySet<string> {
  return new Set(BLOCK_REFERENCE.map((block) => blockReferenceLabel(block, locale)));
}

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

function sectionIdsOf(
  locale: (typeof SUPPORTED_LOCALES)[number],
  slug: (typeof BLOG_SLUGS)[number],
) {
  const post = blogPostsIn(locale)[slug];
  return [
    ...post.sections.map((section) => section.id),
    ...post.sections.flatMap((section) =>
      section.blocks.flatMap((block) => (block.type === "qa" ? block.items.map((i) => i.id) : [])),
    ),
  ];
}

function docAnchorsOf(
  locale: (typeof SUPPORTED_LOCALES)[number],
  slug: (typeof DOC_SLUGS)[number],
) {
  const article = docsIn(locale)[slug];
  return new Set([
    ...article.sections.map((section) => section.id),
    ...article.sections.flatMap((section) =>
      section.blocks.flatMap((block) => (block.type === "qa" ? block.items.map((i) => i.id) : [])),
    ),
  ]);
}

describe("blog metadata", () => {
  it("lists every post with valid dates and sorted order", () => {
    expect([...BLOG_SLUGS_BY_DATE].sort()).toEqual([...BLOG_SLUGS].sort());
    for (let i = 0; i < BLOG_SLUGS_BY_DATE.length; i++) {
      const slug = BLOG_SLUGS_BY_DATE[i]!;
      const meta = BLOG_META[slug];
      expect(meta.published).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(meta.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(meta.updated >= meta.published, `${slug}: updated < published`).toBe(true);
      expect(meta.tags.length).toBeGreaterThan(0);
      if (i > 0) {
        const prev = BLOG_SLUGS_BY_DATE[i - 1]!;
        expect(BLOG_META[prev].published >= meta.published).toBe(true);
      }
    }
  });

  it("indexes only the tag pages that hold enough posts", () => {
    for (const tag of BLOG_TAGS) {
      const count = blogPostsForTag(tag).length;
      expect(count, tag).toBeGreaterThan(0);
      expect(isBlogTagIndexable(tag), tag).toBe(count >= BLOG_INDEXABLE_TAG_MIN);
    }
    expect(BLOG_TAGS.filter((tag) => tag !== "changelog" && isBlogTagIndexable(tag))).toEqual([
      "no-code",
    ]);
  });

  it("matches doc and tool titles with their canonical copy", () => {
    for (const locale of SUPPORTED_LOCALES) {
      for (const slug of DOC_SLUGS) {
        expect(translated(BLOG_COPY, "blogPage", locale).docTitles[slug]).toBe(
          docsIn(locale)[slug].title,
        );
      }
      for (const slug of TOOL_SLUGS) {
        expect(translated(BLOG_COPY, "blogPage", locale).toolTitles[slug]).toBe(
          toolsCopyIn(locale).tools[slug].name,
        );
      }
    }
  });
});

describe("blog posts content", () => {
  it("gives both locales the same slugs, section IDs and SEO length bounds", () => {
    for (const slug of BLOG_SLUGS) {
      const [first, ...others] = SUPPORTED_LOCALES.map((locale) => sectionIdsOf(locale, slug));
      for (const ids of others) {
        expect(ids, slug).toEqual(first);
      }

      for (const locale of SUPPORTED_LOCALES) {
        const post = blogPostsIn(locale)[slug];
        expect(post.title.length, `${locale} ${slug}`).toBeGreaterThan(0);
        expect(post.summary.length, `${locale} ${slug}`).toBeGreaterThan(30);
        expect(post.summary.length, `${locale} ${slug}`).toBeLessThanOrEqual(200);
        expect(post.seoTitle.length, `${locale} ${slug} seoTitle`).toBeLessThanOrEqual(60);
        expect(post.seoDescription.length, `${locale} ${slug} seoDescription`).toBeLessThanOrEqual(
          160,
        );
        expect(readingMinutes(post)).toBeGreaterThanOrEqual(1);
        const sectionIds = post.sections.map((section) => section.id);
        expect(new Set(sectionIds).size, `${locale} ${slug}`).toBe(sectionIds.length);
      }
    }
  });

  it("cites only blocks that exist in the editor catalog", () => {
    let totalBlocks = 0;
    for (const locale of SUPPORTED_LOCALES) {
      const known = knownBlockLabels(locale);
      for (const slug of BLOG_SLUGS) {
        const texts = blogPostsIn(locale)[slug].sections.flatMap((section) =>
          section.blocks.flatMap(blockStrings),
        );
        for (const text of texts) {
          const tags = text.match(/\[\[[^\]]*\]\]/g) ?? [];
          const valid = [...text.matchAll(INLINE_BLOCK_PATTERN)];
          expect(valid, `${locale} ${slug}: ${text}`).toHaveLength(tags.length);
          for (const match of valid) {
            const label = match[2] ?? "";
            expect(known.has(label), `Unknown block "${label}" in ${locale} ${slug}`).toBe(true);
            totalBlocks++;
          }
        }
      }
    }
    expect(totalBlocks).toBeGreaterThan(0);
  });

  it("only links to valid targets and links every related template, tool, doc and page", () => {
    for (const locale of SUPPORTED_LOCALES) {
      for (const slug of BLOG_SLUGS) {
        const texts = blogPostsIn(locale)[slug].sections.flatMap((section) =>
          section.blocks.flatMap(blockStrings),
        );
        const resolvedHrefs = new Set<string>();
        for (const text of texts) {
          for (const match of text.matchAll(LINK_PATTERN)) {
            const target = match[1] ?? "";
            const link = resolveDocHref(locale, target);
            resolvedHrefs.add(link.href);
            const [base = "", anchor] = target.split("#");
            if (link.kind === "route" && anchor && DOC_SLUGS.includes(base as never)) {
              expect(docAnchorsOf(locale, base as (typeof DOC_SLUGS)[number])).toContain(anchor);
            }
          }
        }

        const related = BLOG_RELATED[slug];
        for (const templateId of related.templates) {
          const href = publicRoutePath(locale, templatePageKind(templateSlug(templateId)));
          expect(resolvedHrefs, `${locale} ${slug} missing template ${templateId}`).toContain(href);
        }
        for (const toolSlug of related.tools) {
          const href = publicRoutePath(locale, toolPageKind(toolSlug));
          expect(resolvedHrefs, `${locale} ${slug} missing tool ${toolSlug}`).toContain(href);
        }
        for (const docSlug of related.docs) {
          const href = publicRoutePath(locale, docPageKind(docSlug));
          expect(resolvedHrefs, `${locale} ${slug} missing doc ${docSlug}`).toContain(href);
        }
        for (const page of related.pages ?? []) {
          const href = publicRoutePath(locale, page);
          expect(resolvedHrefs, `${locale} ${slug} missing page ${page}`).toContain(href);
        }
      }
    }
  });
});
