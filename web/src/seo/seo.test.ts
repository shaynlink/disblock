import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  TEMPLATE_CATALOG,
  isTemplateId,
  templateBySlug,
  templateSlug,
} from "../blocks/templateCatalog.ts";
import { BOT_TEMPLATES } from "../blocks/templates.ts";
import { DOCS_COPY, DOC_SLUGS } from "../data/docsData.ts";
import {
  LANDING_COPY,
  LOCALE_META,
  PUBLIC_PAGE_KINDS,
  SUPPORTED_LOCALES,
  docPageKind,
  localeUrl,
  publicRouteFromPath,
  templatePageKind,
} from "../data/landingData.ts";
import { PLAN_GRID, PLAN_NAMES } from "../data/planGrid.ts";
import {
  clearPendingTemplate,
  pendingTemplate,
  rememberPendingTemplate,
} from "../lib/pendingTemplate.ts";
import { formatEuros } from "../lib/plan.ts";
import { renderPublicPageHtml } from "../prerender.ts";
import {
  generatedOgImagePath,
  ogImageFilePath,
  pageDocument,
  publicPageEntries,
  seoHead,
  sitemapXml,
} from "./build.ts";
import { llmsFullTxt, llmsTxt } from "./llms.ts";
import { ogCard, ogCardHtml } from "./ogImage.ts";
import { buildJsonLd, publicPageLastModified, publicPageSeo } from "./pages.ts";

const SITE = "https://disblock.org";
const NEW_PAGES = [
  "pricing",
  "templates",
  templatePageKind("role-menu"),
  templatePageKind("welcome"),
  "compare/botghost",
] as const;

/** Prices with any kind of space ("6 €", "6\u00a0€", "6\u202f€") compared alike. */
function spaced(text: string): string {
  return text.replace(/[\s\u00a0\u202f]/g, " ");
}

function jsonLdTypes(value: Record<string, unknown>): string[] {
  const graph = value["@graph"] as Array<Record<string, unknown>> | undefined;
  return (graph ?? [value]).map((node) => String(node["@type"]));
}

describe("public routes", () => {
  it("parses the pricing, template and comparison paths", () => {
    expect(publicRouteFromPath("/pricing")).toEqual({ page: "pricing", locale: "en" });
    expect(publicRouteFromPath("/fr/pricing/")).toEqual({ page: "pricing", locale: "fr" });
    expect(publicRouteFromPath("/templates")).toEqual({ page: "templates", locale: "en" });
    expect(publicRouteFromPath("/fr/templates/role-menu")).toEqual({
      page: "templates/role-menu",
      locale: "fr",
    });
    expect(publicRouteFromPath("/compare/botghost/")).toEqual({
      page: "compare/botghost",
      locale: "en",
    });
    expect(publicRouteFromPath("/templates/role_menu")).toBeNull();
    expect(publicRouteFromPath("/templates/unknown")).toBeNull();
    expect(publicRouteFromPath("/compare")).toBeNull();
  });

  it("gives every template one page with a unique slug", () => {
    expect(TEMPLATE_CATALOG.map((template) => template.id)).toEqual(
      BOT_TEMPLATES.map((template) => template.id),
    );
    const slugs = TEMPLATE_CATALOG.map((template) => templateSlug(template.id));
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const template of TEMPLATE_CATALOG) {
      expect(templateBySlug(templateSlug(template.id))).toBe(template);
      expect(PUBLIC_PAGE_KINDS).toContain(templatePageKind(templateSlug(template.id)));
      expect(isTemplateId(template.id)).toBe(true);
    }
    expect(isTemplateId("1")).toBe(false);
  });
});

describe("public pages", () => {
  it.each(
    PUBLIC_PAGE_KINDS.flatMap((page) => SUPPORTED_LOCALES.map((locale) => [page, locale] as const)),
  )("%s (%s) has one h1, landmarks and links that resolve", (page, locale) => {
    const html = renderPublicPageHtml(page, locale);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/<header\b/);
    expect(html).toMatch(/<main\b/);
    expect(html).toMatch(/<footer\b/);
    const internal = [...html.matchAll(/href="(\/[^"#]*)/g)].map((match) => match[1]!);
    for (const href of internal) {
      const known = href === "/" || href.startsWith("/api/auth/") || publicRouteFromPath(href);
      expect(known, `${page} (${locale}) links to ${href}`).toBeTruthy();
    }
  });

  it("shows the template chrome in French and the template text in English", () => {
    const html = renderPublicPageHtml(templatePageKind("role-menu"), "fr").replaceAll(
      "&#x27;",
      "'",
    );
    expect(html).toContain("Utiliser ce modèle");
    expect(html).toContain("Ce que vous configurez");
    expect(html).toContain("Pick to add, pick again to remove");
    expect(html).toContain('href="/fr/templates/reaction-roles"');
  });

  it("links a Pro template to its Free version", () => {
    const html = renderPublicPageHtml(templatePageKind("reaction-roles"), "en");
    expect(html).toContain("On a Free bot, use its Free version: Role Menu");
    expect(html).toContain('href="/templates/role-menu"');
  });

  it("lists every plan's prices in the pricing table", () => {
    for (const locale of SUPPORTED_LOCALES) {
      const html = renderPublicPageHtml("pricing", locale);
      expect(html).toContain("<table");
      for (const { plan, limits } of PLAN_GRID.plans) {
        expect(html).toContain(`>${PLAN_NAMES[plan]}</th>`);
        expect(html).toContain(formatEuros(limits.price_month_cents, locale));
      }
    }
  });

  it("dates the comparison and links its sources", () => {
    const html = renderPublicPageHtml("compare/botghost", "en");
    expect(html).toContain("BotGhost facts last checked on 4 December 2026");
    expect(html).toContain('href="https://botghost.com/pricing"');
  });
});

describe("plan cards", () => {
  it("show the prices and names of the plan grid", () => {
    for (const locale of SUPPORTED_LOCALES) {
      const cards = LANDING_COPY[locale].pricing.plans;
      expect(cards.map((card) => card.name)).toEqual(
        PLAN_GRID.plans.map(({ plan }) => PLAN_NAMES[plan]),
      );
      PLAN_GRID.plans.forEach(({ limits }, index) => {
        const card = cards[index]!;
        expect(spaced(card.price)).toBe(spaced(formatEuros(limits.price_month_cents, locale)));
        if (limits.price_year_cents > 0) {
          expect(spaced(card.period)).toContain(
            spaced(formatEuros(limits.price_year_cents, locale)),
          );
        }
      });
    }
  });
});

describe("document head", () => {
  it.each(NEW_PAGES.flatMap((page) => SUPPORTED_LOCALES.map((locale) => [page, locale] as const)))(
    "%s (%s) has its canonical, alternates, card and structured data",
    (page, locale) => {
      const head = seoHead(SITE, locale, page);
      expect(head).toContain(`<link rel="canonical" href="${localeUrl(SITE, locale, page)}" />`);
      for (const other of SUPPORTED_LOCALES) {
        expect(head).toContain(
          `hreflang="${LOCALE_META[other].hreflang}" href="${localeUrl(SITE, other, page)}"`,
        );
      }
      expect(head).toContain('hreflang="x-default"');
      expect(head).toContain(`content="${SITE}/${ogImageFilePath(locale, page)}"`);
      const jsonLd = JSON.parse(
        head.match(/<script type="application\/ld\+json">(.*)<\/script>/)![1]!,
      ) as Record<string, unknown>;
      expect(jsonLd).toEqual(buildJsonLd(SITE, locale, page));
    },
  );

  it("describes each new page with the right structured data", () => {
    expect(jsonLdTypes(buildJsonLd(SITE, "en", "pricing"))).toEqual([
      "WebPage",
      "SoftwareApplication",
      "FAQPage",
      "BreadcrumbList",
    ]);
    expect(jsonLdTypes(buildJsonLd(SITE, "en", "templates"))).toEqual([
      "CollectionPage",
      "BreadcrumbList",
    ]);
    expect(jsonLdTypes(buildJsonLd(SITE, "fr", templatePageKind("role-menu")))).toEqual([
      "HowTo",
      "BreadcrumbList",
    ]);
    expect(jsonLdTypes(buildJsonLd(SITE, "en", "compare/botghost"))).toEqual([
      "WebPage",
      "BreadcrumbList",
    ]);

    const pricing = buildJsonLd(SITE, "en", "pricing")["@graph"] as Array<{
      offers?: Array<{ name: string; price: string }>;
    }>;
    expect(pricing[1]!.offers!.map((offer) => [offer.name, offer.price])).toEqual(
      PLAN_GRID.plans.map(({ plan, limits }) => [
        PLAN_NAMES[plan],
        (limits.price_month_cents / 100).toFixed(2),
      ]),
    );
  });

  it("fills in the title, description and language of the built page", () => {
    const template = `<html lang="en" data-theme="night"><head><title>x</title><meta name="description" content="x" />
    <!--SEO_HEAD_START--><!--SEO_HEAD_END--></head><body><div id="root"></div></body></html>`;
    const html = pageDocument(template, SITE, "fr", "pricing");
    const seo = publicPageSeo("fr", "pricing");
    expect(html).toContain('<html lang="fr"');
    expect(html).toContain(`<title>${seo.title}</title>`);
    expect(html).toContain("<h1");
    expect(html).toContain('<div id="root" data-prerendered="/fr/pricing/">');
    expect(html).not.toContain("SEO_HEAD_START");
  });
});

describe("sitemap", () => {
  it("lists every page in every language with its last change", () => {
    const xml = sitemapXml(SITE);
    const urls = [...xml.matchAll(/<url>[\s\S]*?<\/url>/g)].map((match) => match[0]);
    expect(urls).toHaveLength(publicPageEntries().length);
    for (const { page, locale } of publicPageEntries()) {
      const entry = urls.find((url) => url.includes(`<loc>${localeUrl(SITE, locale, page)}</loc>`));
      expect(entry, `${page} (${locale})`).toBeDefined();
      expect(entry).toContain(`<lastmod>${publicPageLastModified(page)}</lastmod>`);
      expect(publicPageLastModified(page)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("dates the landing with the latest change of any page", () => {
    const latest = PUBLIC_PAGE_KINDS.map(publicPageLastModified).sort().at(-1);
    expect(publicPageLastModified("landing")).toBe(latest);
  });
});

describe("llms.txt", () => {
  it("links every page an assistant should cite", () => {
    const text = llmsTxt(SITE);
    expect(text.startsWith("# Disblock\n\n> ")).toBe(true);
    const pages = [
      "help",
      "pricing",
      "templates",
      "compare/botghost",
      ...DOC_SLUGS.map(docPageKind),
      ...TEMPLATE_CATALOG.map((template) => templatePageKind(templateSlug(template.id))),
    ] as const;
    for (const page of pages) {
      expect(text).toContain(`](${localeUrl(SITE, "en", page)})`);
    }
  });

  it("holds the plans and every article in full", () => {
    const text = llmsFullTxt(SITE);
    expect(text).toContain("| Runs per month | 1,000 | 25,000 | 100,000 | 1,000,000 (fair use) |");
    for (const slug of DOC_SLUGS) {
      const article = DOCS_COPY.en[slug];
      expect(text).toContain(`## ${article.title}`);
      for (const section of article.sections) {
        expect(text).toContain(`### ${section.heading}`);
      }
    }
    expect(text).not.toMatch(/\[\[[a-z]+:/);
  });

  it("opens each article with a short factual answer", () => {
    for (const locale of SUPPORTED_LOCALES) {
      for (const slug of DOC_SLUGS) {
        const summary = DOCS_COPY[locale][slug].summary;
        expect(summary.length).toBeGreaterThan(30);
        expect(summary.length).toBeLessThanOrEqual(200);
      }
    }
  });
});

describe("social cards", () => {
  it("gives every page but the landing a generated card with a kicker and a title", () => {
    expect(generatedOgImagePath("en", "landing")).toBeNull();
    expect(ogImageFilePath("fr", "landing")).toBe("og-image.png");
    for (const { page, locale } of publicPageEntries().filter(({ page }) => page !== "landing")) {
      expect(generatedOgImagePath(locale, page)).toBe(`og/${locale}/${page}.png`);
      const card = ogCard(locale, page);
      expect(card.kicker.length).toBeGreaterThan(0);
      expect(card.title.length).toBeGreaterThan(0);
      expect(ogCardHtml(card)).not.toMatch(/<script/);
    }
  });

  it("escapes the text it lays out", () => {
    const html = ogCardHtml({ kicker: "A & B", title: "<b>", subtitle: '"x"' });
    expect(html).toContain("A &amp; B");
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain("&quot;x&quot;");
  });
});

describe("pending template", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the chosen template until it is used", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
    expect(pendingTemplate()).toBeNull();
    rememberPendingTemplate("role_menu");
    expect(pendingTemplate()).toBe("role_menu");
    clearPendingTemplate();
    expect(pendingTemplate()).toBeNull();
    store.set("disblock.pendingTemplate", "not_a_template");
    expect(pendingTemplate()).toBeNull();
  });
});
