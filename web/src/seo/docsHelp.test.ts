import { describe, expect, it } from "vite-plus/test";
import { BLOCK_CATEGORY_SLUG_LIST, BLOCK_REFERENCE_UPDATED } from "../data/blockCategories.ts";
import { BLOCK_REFERENCE, blocksOfCategory } from "../data/blockReference.ts";
import { BLOCK_DESCRIPTIONS_FR } from "../data/blockReference.fr.ts";
import { searchBlocks } from "../data/blockSearch.ts";
import {
  PUBLIC_PAGE_KINDS,
  blockCategoryOf,
  blockCategoryPageKind,
  blockDocsPath,
  docPageKind,
  docSlugOf,
  localeUrl,
  publicRouteFromPath,
} from "../data/publicRoutes.ts";
import { SUPPORTED_LOCALES } from "../i18n/locales.ts";
import { renderPublicPageHtml } from "../prerender.ts";
import { seoHead, sitemapXml } from "./build.ts";
import { llmsFullTxt, llmsTxt } from "./llms.ts";
import { buildJsonLd, publicPageLastModified } from "./pages.ts";

const SITE = "https://disblock.org";

function jsonLdTypes(value: Record<string, unknown>): string[] {
  const graph = value["@graph"] as Array<Record<string, unknown>> | undefined;
  return (graph ?? [value]).map((node) => String(node["@type"]));
}

/** Text as the prerendered HTML escapes it. */
function escaped(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#x27;");
}

describe("block reference routes", () => {
  it("parses the index and every category, and nothing else", () => {
    expect(publicRouteFromPath("/docs/blocks")).toEqual({ page: "docs/blocks", locale: "en" });
    expect(publicRouteFromPath("/fr/docs/blocks/moderation/")).toEqual({
      page: "docs/blocks/moderation",
      locale: "fr",
    });
    for (const slug of BLOCK_CATEGORY_SLUG_LIST) {
      expect(PUBLIC_PAGE_KINDS).toContain(blockCategoryPageKind(slug));
      expect(blockCategoryOf(blockCategoryPageKind(slug))).toBe(slug);
    }
    expect(publicRouteFromPath("/docs/blocks/unknown")).toBeNull();
    expect(blockCategoryOf("docs/blocks")).toBeNull();
    expect(docSlugOf("docs/blocks/flow")).toBeNull();
    expect(docSlugOf(docPageKind("triggers"))).toBe("triggers");
    expect(blockDocsPath("fr", "interactions", "slash_command")).toBe(
      "/fr/docs/blocks/interactions/#slash_command",
    );
  });
});

describe("block reference pages", () => {
  it.each(BLOCK_CATEGORY_SLUG_LIST)("%s gives every block its own anchor", async (slug) => {
    const html = await renderPublicPageHtml(blockCategoryPageKind(slug), "en");
    for (const block of blocksOfCategory(slug)) {
      expect(html, block.type).toContain(`id="${block.type}"`);
    }
  });

  it("describes blocks in French on French pages and names them as the editor does in French", async () => {
    const html = await renderPublicPageHtml(blockCategoryPageKind("moderation"), "fr");
    const kick = BLOCK_REFERENCE.find((block) => block.type === "kick_member")!;
    expect(html).toContain(escaped(kick.label.fr));
    expect(html).toContain("Expulse un membre du serveur.");
    expect(html).not.toContain("Removes a member from the server.");
    expect(html).toContain("Modération");
  });

  it("marks Starter+ blocks and privileged intents", async () => {
    const html = await renderPublicPageHtml(blockCategoryPageKind("gateway-events"), "en");
    expect(html).toContain("GUILD_MEMBERS");
    expect(html).toContain("Privileged: turn it on in the Discord Developer Portal.");
    expect(html).toContain("This block needs Starter, Pro, Ultra or Max.");
  });

  it("lists every category on the index with its block count", async () => {
    const html = await renderPublicPageHtml("docs/blocks", "en");
    for (const slug of BLOCK_CATEGORY_SLUG_LIST) {
      expect(html).toContain(`href="/docs/blocks/${slug}/"`);
    }
    expect(html).toContain(`${blocksOfCategory("flow").length} blocks`);
  });

  it("links the block reference from every docs page and the help center", async () => {
    for (const page of [docPageKind("triggers"), "help"] as const) {
      const html = await renderPublicPageHtml(page, "en");
      expect(html, page).toContain('href="/docs/blocks/"');
    }
  });
});

describe("block reference SEO", () => {
  it.each(SUPPORTED_LOCALES)("gives the %s pages their structured data and head", (locale) => {
    expect(jsonLdTypes(buildJsonLd(SITE, locale, "docs/blocks"))).toEqual([
      "CollectionPage",
      "BreadcrumbList",
    ]);
    const category = blockCategoryPageKind("embeds");
    expect(jsonLdTypes(buildJsonLd(SITE, locale, category))).toEqual([
      "TechArticle",
      "BreadcrumbList",
    ]);
    expect(seoHead(SITE, locale, category)).toContain(
      `<link rel="canonical" href="${localeUrl(SITE, locale, category)}" />`,
    );
    expect(publicPageLastModified(category)).toBe(BLOCK_REFERENCE_UPDATED);
  });

  it("adds a HowTo to step-by-step articles and an FAQPage to questions", () => {
    expect(jsonLdTypes(buildJsonLd(SITE, "en", docPageKind("getting-started")))).toContain("HowTo");
    expect(jsonLdTypes(buildJsonLd(SITE, "fr", docPageKind("troubleshooting")))).toContain(
      "FAQPage",
    );
  });

  it("lists every block page in the sitemap and llms.txt", () => {
    const sitemap = sitemapXml(SITE);
    const llms = llmsTxt(SITE);
    for (const slug of BLOCK_CATEGORY_SLUG_LIST) {
      const url = localeUrl(SITE, "en", blockCategoryPageKind(slug));
      expect(sitemap).toContain(`<loc>${url}</loc>`);
      expect(llms).toContain(`(${url})`);
    }
    expect(sitemap).toContain(`<lastmod>${BLOCK_REFERENCE_UPDATED}</lastmod>`);
    const full = llmsFullTxt(SITE);
    for (const block of BLOCK_REFERENCE) {
      expect(full).toContain(`\`${block.type}\``);
    }
  });
});

describe("help center block search", () => {
  it("finds blocks by name, type and description", () => {
    expect(searchBlocks("slash", "en", null)[0]?.block.type).toBe("slash_command");
    expect(searchBlocks("ban member", "en", null).map((hit) => hit.block.type)).toContain(
      "ban_member",
    );
    expect(searchBlocks("cooldown", "en", null)[0]?.block.type).toBe("flow_cooldown");
    expect(searchBlocks("  ", "en", null)).toEqual([]);
  });

  it("searches the page's language too", () => {
    const hits = searchBlocks("expulse", "fr", BLOCK_DESCRIPTIONS_FR);
    expect(hits.map((hit) => hit.block.type)).toContain("kick_member");
    expect(hits.find((hit) => hit.block.type === "kick_member")?.description).toBe(
      BLOCK_DESCRIPTIONS_FR.kick_member,
    );
    expect(searchBlocks("expulse", "en", null)).toEqual([]);
  });

  it("matches inflected forms of a word", () => {
    expect(
      searchBlocks("expulser", "fr", BLOCK_DESCRIPTIONS_FR).map((hit) => hit.block.type),
    ).toContain("kick_member");
    expect(searchBlocks("kicks", "en", null).map((hit) => hit.block.type)).toContain("kick_member");
  });
});
