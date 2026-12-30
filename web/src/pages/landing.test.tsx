import { describe, expect, it } from "vite-plus/test";
import { docsIn } from "../data/docsCopy.ts";
import { HELP_COPY } from "../data/docsData.ts";
import { DOC_SLUGS } from "../data/docsMeta.ts";
import blockReference from "../data/blockReference.json";
import { BLOCK_COUNT, LANDING_COPY } from "../data/landingData.ts";
import { LEGAL_COPY } from "../data/legalCopy.ts";
import {
  PUBLIC_PAGE_KINDS,
  docPageKind,
  isLegalPageKind,
  localeFromPath,
  localeUrl,
  publicRouteFromPath,
  publicRoutePath,
} from "../data/publicRoutes.ts";
import { LOCALE_META, SUPPORTED_LOCALES } from "../i18n/locales.ts";
import { renderPublicPageHtml } from "../prerender.ts";
import { buildJsonLd, publicPageSeo } from "../seo/pages.ts";
import { translated } from "../i18n/catalog.ts";

describe("landing page i18n and SSR", () => {
  it("resolves locales and public routes from URL paths cleanly", () => {
    expect(localeFromPath("/")).toBe("en");
    expect(localeFromPath("/fr")).toBe("fr");
    expect(localeFromPath("/fr/")).toBe("fr");
    expect(localeFromPath("/bots/123")).toBe("en");
    expect(publicRouteFromPath("/legal")).toEqual({ page: "legal", locale: "en" });

    expect(publicRouteFromPath("/")).toEqual({ page: "landing", locale: "en" });
    expect(publicRouteFromPath("/privacy")).toEqual({ page: "privacy", locale: "en" });
    expect(publicRouteFromPath("/terms")).toEqual({ page: "terms", locale: "en" });
    expect(publicRouteFromPath("/fr/privacy/")).toEqual({ page: "privacy", locale: "fr" });
    expect(publicRouteFromPath("/fr/terms")).toEqual({ page: "terms", locale: "fr" });
    expect(publicRouteFromPath("/bots/123")).toBeNull();

    expect(publicRouteFromPath("/help")).toEqual({ page: "help", locale: "en" });
    expect(publicRouteFromPath("/fr/help/")).toEqual({ page: "help", locale: "fr" });
    expect(publicRouteFromPath("/docs/triggers")).toEqual({ page: "docs/triggers", locale: "en" });
    expect(publicRouteFromPath("/fr/docs/troubleshooting")).toEqual({
      page: "docs/troubleshooting",
      locale: "fr",
    });
    expect(publicRouteFromPath("/docs/unknown")).toBeNull();
    expect(publicRouteFromPath("/docs")).toBeNull();
    expect(publicRouteFromPath("/en/help")).toBeNull();
    expect(localeFromPath("/fr/docs/triggers")).toBe("fr");
  });

  it("renders the help center and every documentation article for every locale", async () => {
    for (const locale of SUPPORTED_LOCALES) {
      const helpHtml = (await renderPublicPageHtml("help", locale)).replaceAll("&#x27;", "'");
      expect(helpHtml.match(/<h1\b/g)?.length).toBe(1);
      expect(helpHtml).toContain(translated(HELP_COPY, "help", locale).hero.title);
      expect(helpHtml).toContain('role="search"');
      for (const slug of DOC_SLUGS) {
        expect(helpHtml).toContain(publicRoutePath(locale, docPageKind(slug)));
      }

      for (const slug of DOC_SLUGS) {
        const article = docsIn(locale)[slug];
        const html = (await renderPublicPageHtml(docPageKind(slug), locale)).replaceAll(
          "&#x27;",
          "'",
        );
        expect(html.match(/<h1\b/g)?.length).toBe(1);
        expect(html).toContain(article.title);
        for (const section of article.sections) {
          expect(html).toContain(`id="${section.id}"`);
        }
        expect(publicPageSeo(locale, docPageKind(slug)).title).toBe(article.seoTitle);
      }
    }
  }, 120_000);

  it("quotes the real number of blocks and prerenders the playable program", async () => {
    expect(BLOCK_COUNT).toBe(blockReference.blocks.length);

    for (const locale of SUPPORTED_LOCALES) {
      const { playground } = translated(LANDING_COPY, "landing", locale);
      const html = (await renderPublicPageHtml("landing", locale)).replaceAll("&#x27;", "'");
      expect(html).toContain(playground.run(playground.fields.command));
      expect(html).toContain(
        playground.fields.reply.replace("{member:coins}", playground.fields.coins),
      );
      expect(html).toContain(playground.names.announce);
    }
  }, 30_000);

  it("renders valid semantic landing and legal HTML for every supported locale", async () => {
    for (const locale of SUPPORTED_LOCALES) {
      const html = await renderPublicPageHtml("landing", locale);
      const copy = translated(LANDING_COPY, "landing", locale);

      expect(html.match(/<h1\b/g)?.length).toBe(1);
      expect(html).toContain("<header");
      expect(html).toContain("<nav");
      expect(html).toContain("<main");
      expect(html).toContain("<footer");
      expect(html.replaceAll("&#x27;", "'")).toContain(copy.hero.title);
      expect(html).toContain('popover="auto"');
      expect(html).toContain("/api/auth/login");

      for (const item of copy.faq.items) {
        expect(html.replaceAll("&#x27;", "'")).toContain(item.question);
      }

      for (const kind of ["privacy", "terms", "legal"] as const) {
        const legalHtml = await renderPublicPageHtml(kind, locale);
        expect(legalHtml.match(/<h1\b/g)?.length).toBe(1);
        expect(legalHtml.replaceAll("&#x27;", "'")).toContain(
          translated(LEGAL_COPY, "legal", locale)[kind].title,
        );
      }
    }
  }, 60_000);

  it("builds JSON-LD matching FAQ items and canonical URLs for every locale and page", () => {
    for (const locale of SUPPORTED_LOCALES) {
      const jsonLd = buildJsonLd("https://disblock.org/", locale, "landing") as {
        "@graph": Array<Record<string, unknown>>;
      };
      const [, , softwareApp, faqPage] = jsonLd["@graph"];

      expect(softwareApp?.["@type"]).toBe("SoftwareApplication");
      expect(softwareApp?.url).toBe(localeUrl("https://disblock.org", locale, "landing"));
      expect(softwareApp?.inLanguage).toBe(LOCALE_META[locale].htmlLang);

      expect(faqPage?.["@type"]).toBe("FAQPage");
      const entities = faqPage?.mainEntity as Array<{ name: string }>;
      expect(entities).toHaveLength(translated(LANDING_COPY, "landing", locale).faq.items.length);

      for (const page of PUBLIC_PAGE_KINDS) {
        if (page === "landing") {
          continue;
        }
        const pageLd = buildJsonLd("https://disblock.org", locale, page);
        if (page === "help") {
          expect(pageLd["@type"]).toBe("CollectionPage");
          expect(pageLd.hasPart).toHaveLength(DOC_SLUGS.length);
        } else if (page.startsWith("docs/")) {
          const graph = pageLd["@graph"] as Array<Record<string, unknown>>;
          expect(graph[0]?.["@type"]).toBe(
            page === "docs/blocks" ? "CollectionPage" : "TechArticle",
          );
          expect(graph[0]?.url).toBe(localeUrl("https://disblock.org", locale, page));
          expect(graph.at(-1)?.["@type"]).toBe("BreadcrumbList");
        } else if (isLegalPageKind(page)) {
          expect(pageLd["@type"]).toBe("WebPage");
          expect(pageLd.url).toBe(localeUrl("https://disblock.org", locale, page));
        }
      }
    }
  });
});
