// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  TEMPLATE_IDS,
  templateCatalog,
  isTemplateId,
  templateBySlug,
  templateSlug,
} from "../blocks/templateCatalog.ts";
import { botTemplates } from "../blocks/templates.ts";
import { BLOG_SLUGS, BLOG_TAGS, isBlogTagIndexable } from "../data/blogMeta.ts";
import { releases } from "../data/releasePosts.ts";
import { CHANGELOG_FEEDS } from "../data/changelogFeed.ts";
import { blogPostsIn } from "../data/blogPostsAll.ts";
import { docsIn } from "../data/docsCopy.ts";
import { DOC_SLUGS } from "../data/docsMeta.ts";
import { COMPARE_COPY } from "../data/compareData.ts";
import { PRICING_COPY } from "../data/pricingData.ts";
import { templateTextsIn } from "../data/templateTextAll.ts";
import { LANDING_COPY } from "../data/landingData.ts";
import {
  PUBLIC_PAGE_KINDS,
  blogPostPageKind,
  blogTagPageKind,
  docPageKind,
  localeUrl,
  publicRouteFromPath,
  templatePageKind,
  toolPageKind,
} from "../data/publicRoutes.ts";
import { LOCALE_META, SUPPORTED_LOCALES } from "../i18n/locales.ts";
import { TOOL_SLUGS } from "../data/toolsMeta.ts";
import { PLAN_GRID, PLAN_NAMES } from "../data/planGrid.ts";
import { clearPendingImport, pendingImport, rememberPendingImport } from "../lib/pendingImport.ts";
import {
  clearPendingTemplate,
  pendingTemplate,
  rememberPendingTemplate,
} from "../lib/pendingTemplate.ts";
import { formatEuros } from "../lib/plan.ts";
import { renderPublicPageHtml } from "../prerender.ts";
import {
  escapeHtml,
  generatedOgImagePath,
  isIndexablePage,
  notFoundDocument,
  notFoundFilePath,
  ogImageFilePath,
  pageDocument,
  publicPageEntries,
  rssFilePath,
  rssXml,
  seoHead,
  robotsTxt,
  sitemapXml,
} from "./build.ts";
import { llmsFullTxt, llmsTxt } from "./llms.ts";
import { clamp, ogCard, ogCardHtml } from "./ogImage.ts";
import { buildJsonLd, publicPageLastModified, publicPageSeo } from "./pages.ts";
import { translated } from "../i18n/catalog.ts";

const SITE = "https://disblock.org";
const NEW_PAGES = [
  "pricing",
  "templates",
  templatePageKind("role-menu"),
  templatePageKind("welcome"),
  "compare/botghost",
  "tools",
  toolPageKind("discord-embed-builder"),
  toolPageKind("discord-timestamp-generator"),
  "blog",
  blogPostPageKind("welcome-bot-without-code"),
  blogPostPageKind("botghost-alternatives"),
  blogTagPageKind("hosting"),
  toolPageKind("discord-components-builder"),
  toolPageKind("discord-snowflake-decoder"),
  toolPageKind("discord-color-picker"),
  toolPageKind("discord-slash-command-builder"),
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
    expect(publicRouteFromPath("/blog")).toEqual({ page: "blog", locale: "en" });
    expect(publicRouteFromPath("/fr/blog/")).toEqual({ page: "blog", locale: "fr" });
    expect(publicRouteFromPath("/blog/welcome-bot-without-code")).toEqual({
      page: "blog/welcome-bot-without-code",
      locale: "en",
    });
    expect(publicRouteFromPath("/fr/blog/tag/hosting/")).toEqual({
      page: "blog/tag/hosting",
      locale: "fr",
    });
    expect(publicRouteFromPath("/blog/unknown")).toBeNull();
    expect(publicRouteFromPath("/blog/tag/unknown")).toBeNull();
  });

  it("gives every template one page with a unique slug", async () => {
    const slugs = TEMPLATE_IDS.map(templateSlug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const locale of SUPPORTED_LOCALES) {
      expect(templateCatalog(locale).map((template) => template.id)).toEqual(TEMPLATE_IDS);
      expect(botTemplates(locale).map((template) => template.id)).toEqual(TEMPLATE_IDS);
    }
    for (const template of templateCatalog("en")) {
      expect(templateBySlug(templateSlug(template.id), "en")).toBe(template);
      expect(PUBLIC_PAGE_KINDS).toContain(templatePageKind(templateSlug(template.id)));
      expect(isTemplateId(template.id)).toBe(true);
    }
    expect(isTemplateId("1")).toBe(false);
  });
});

describe("public pages", () => {
  it.each(
    PUBLIC_PAGE_KINDS.flatMap((page) => SUPPORTED_LOCALES.map((locale) => [page, locale] as const)),
  )("%s (%s) has one h1, landmarks and links that resolve", async (page, locale) => {
    const html = await renderPublicPageHtml(page, locale);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/<header\b/);
    expect(html).toMatch(/<main\b/);
    expect(html).toMatch(/<footer\b/);
    const internal = [...html.matchAll(/href="(\/[^"#?]*)/g)].map((match) => match[1]!);
    for (const href of internal) {
      const known =
        href === "/" ||
        href.startsWith("/api/auth/") ||
        href === `/${rssFilePath(locale)}` ||
        href === `/${rssFilePath(locale, "changelog")}` ||
        publicRouteFromPath(href);
      expect(known, `${page} (${locale}) links to ${href}`).toBeTruthy();
      if (publicRouteFromPath(href)) {
        // Without the slash, Cloudflare answers with a redirect.
        expect(href, `${page} (${locale}) links through a redirect`).toMatch(/\/$/);
      }
    }
  });

  it("shows a template page entirely in French", async () => {
    const html = (await renderPublicPageHtml(templatePageKind("role-menu"), "fr")).replaceAll(
      "&#x27;",
      "'",
    );
    expect(html).toContain("Utiliser ce modèle");
    expect(html).toContain("Ce que vous configurez");
    expect(html).toContain("Un choix pour ajouter, le même pour enlever");
    expect(html).toContain("Faut-il un bot payant pour les rôles en libre-service ?");
    expect(html).toContain('href="/fr/templates/reaction-roles/"');
  });

  it("links a Starter+ template to its Free version", async () => {
    const html = await renderPublicPageHtml(templatePageKind("reaction-roles"), "en");
    expect(html).toContain("On a Free bot, use its Free version: Role Menu");
    expect(html).toContain('href="/templates/role-menu/"');
  });

  it("lists every plan's prices in the pricing table", async () => {
    for (const locale of SUPPORTED_LOCALES) {
      const html = await renderPublicPageHtml("pricing", locale);
      expect(html).toContain("<table");
      for (const { plan, limits } of PLAN_GRID.plans) {
        expect(html).toContain(`>${PLAN_NAMES[plan]}</th>`);
        expect(html).toContain(formatEuros(limits.price_month_cents, locale));
      }
    }
  });

  it("dates the comparison and links its sources", async () => {
    const html = await renderPublicPageHtml("compare/botghost", "en");
    expect(html).toContain("BotGhost facts last checked on 15 December 2026");
    expect(html).toContain('href="https://botghost.com/pricing"');
  });
});

describe("plan cards", () => {
  it("show the prices and names of the plan grid", () => {
    for (const locale of SUPPORTED_LOCALES) {
      const cards = translated(LANDING_COPY, "landing", locale).pricing.plans;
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

/** A built `index.html`, as `pageDocument` receives it. */
const INDEX_HTML = `<html lang="en" data-theme="night"><head><title>x</title><meta name="description" content="x" />
    <script type="module" crossorigin src="/assets/index-abc.js"></script>
    <link rel="stylesheet" crossorigin href="/assets/index-def.css">
    <!--SEO_HEAD_START--><!--SEO_HEAD_END--></head><body><div id="root"></div></body></html>`;

/** One chunk per source file and one file per font, named after them. */
const assets = {
  chunksOf: (source: string) => [`/assets/${source}.js`],
  fontUrl: (file: string) => `/assets/${file}.woff2`,
};

/** The fonts a document preloads, by file name. */
function preloadedFonts(html: string): string[] {
  return [
    ...html.matchAll(/<link rel="preload" as="font"[^>]*href="\/assets\/([^"]+)\.woff2">/g),
  ].map((match) => match[1] ?? "");
}

describe("document head", () => {
  it("uses the Discord bot maker queries naturally on the landing page", async () => {
    const seo = publicPageSeo("en", "landing");
    expect(seo.title).toContain("Discord Bot Maker");
    expect(seo.title).toContain("No-Code");
    expect(seo.description).toContain("free Discord bot maker");
    expect(seo.description).toContain("low-code Discord bots");
    expect(seo.description).toContain("Scratch-style");
    expect(LANDING_COPY.en.hero.title).toContain("free Discord bots");
    expect(LANDING_COPY.en.hero.subtitle).toContain("no-code and low-code Discord bot maker");

    const html = await pageDocument(INDEX_HTML, SITE, "en", "landing", assets);
    expect(html).toContain(`<title>${escapeHtml(seo.title)}</title>`);
    expect(html).toContain(`content="${seo.description}"`);
  });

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
      expect(head).toContain('<meta property="og:image:type" content="image/png" />');
      expect(head).toContain(
        `<meta name="twitter:image:alt" content="${escapeHtml(publicPageSeo(locale, page).ogImageAlt)}" />`,
      );
      if (isIndexablePage(page)) {
        expect(head).toContain(
          '<meta name="robots" content="max-image-preview:large, max-snippet:-1, max-video-preview:-1" />',
        );
      }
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
      "FAQPage",
      "BreadcrumbList",
    ]);
    expect(jsonLdTypes(buildJsonLd(SITE, "en", "landing"))).toEqual([
      "Organization",
      "WebSite",
      "SoftwareApplication",
      "FAQPage",
    ]);
    expect(jsonLdTypes(buildJsonLd(SITE, "en", "compare/botghost"))).toEqual([
      "WebPage",
      "BreadcrumbList",
    ]);
    expect(jsonLdTypes(buildJsonLd(SITE, "fr", "tools"))).toEqual([
      "CollectionPage",
      "BreadcrumbList",
    ]);
    expect(
      jsonLdTypes(buildJsonLd(SITE, "en", toolPageKind("discord-permissions-calculator"))),
    ).toEqual(["WebApplication", "HowTo", "FAQPage", "BreadcrumbList"]);
    expect(
      jsonLdTypes(buildJsonLd(SITE, "fr", toolPageKind("discord-timestamp-generator"))),
    ).toEqual(["WebApplication", "FAQPage", "BreadcrumbList"]);
    expect(jsonLdTypes(buildJsonLd(SITE, "en", "blog"))).toEqual(["Blog", "BreadcrumbList"]);
    expect(jsonLdTypes(buildJsonLd(SITE, "fr", blogTagPageKind("hosting")))).toEqual([
      "CollectionPage",
      "BreadcrumbList",
    ]);
    expect(
      jsonLdTypes(buildJsonLd(SITE, "en", blogPostPageKind("welcome-bot-without-code"))),
    ).toEqual(["BlogPosting", "HowTo", "FAQPage", "BreadcrumbList"]);
    expect(jsonLdTypes(buildJsonLd(SITE, "fr", blogPostPageKind("botghost-alternatives")))).toEqual(
      ["BlogPosting", "FAQPage", "BreadcrumbList"],
    );

    const blogPosting = buildJsonLd(SITE, "en", blogPostPageKind("welcome-bot-without-code"))[
      "@graph"
    ] as Array<Record<string, unknown>>;
    expect(blogPosting[0]!.author).toMatchObject({ "@type": "Organization", name: "Disblock" });
    expect(blogPosting[0]!.publisher).toMatchObject({ "@type": "Organization", name: "Disblock" });
    expect(blogPosting[0]!.image).toBe(`${SITE}/og/en/blog/welcome-bot-without-code.png`);

    expect(seoHead(SITE, "en", blogTagPageKind("hosting"))).toContain(
      '<meta name="robots" content="noindex, follow" />',
    );
    expect(seoHead(SITE, "en", blogTagPageKind("hosting"))).not.toContain("max-image-preview");
    expect(seoHead(SITE, "en", blogPostPageKind("welcome-bot-without-code"))).not.toContain(
      "noindex",
    );
    expect(seoHead(SITE, "fr", "blog")).toContain(`type="application/rss+xml"`);
    for (const slug of [
      "discord-components-builder",
      "discord-snowflake-decoder",
      "discord-color-picker",
      "discord-slash-command-builder",
    ] as const) {
      for (const locale of SUPPORTED_LOCALES) {
        const types = jsonLdTypes(buildJsonLd(SITE, locale, toolPageKind(slug)));
        expect(types).toContain("WebApplication");
        expect(types).toContain("FAQPage");
        expect(types).toContain("BreadcrumbList");
      }
    }

    const tool = buildJsonLd(SITE, "en", toolPageKind("discord-embed-builder"))["@graph"] as Array<{
      isAccessibleForFree?: boolean;
      offers?: { price: string; priceCurrency: string };
    }>;
    expect(tool[0]!.isAccessibleForFree).toBe(true);
    expect(tool[0]!.offers).toMatchObject({ price: "0", priceCurrency: "EUR" });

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

  it.each(SUPPORTED_LOCALES)(
    "keeps every %s title and description short enough to be shown whole, and unique",
    (locale) => {
      const seen = new Set<string>();
      for (const page of PUBLIC_PAGE_KINDS) {
        const { title, description } = publicPageSeo(locale, page);
        expect(title.length, `${page}: ${title}`).toBeLessThanOrEqual(60);
        expect(description.length, `${page}: ${description}`).toBeLessThanOrEqual(160);
        expect(seen.has(title), `${page}: ${title}`).toBe(false);
        seen.add(title);
      }
    },
  );

  it("tells Disblock apart from the older bot of the same name", () => {
    for (const locale of SUPPORTED_LOCALES) {
      const [organization] = buildJsonLd(SITE, locale, "landing")["@graph"] as Array<
        Record<string, unknown>
      >;
      expect(organization!["@id"]).toBe(`${SITE}/#organization`);
      expect(organization!.disambiguatingDescription).toContain("disblock.xyz");
      expect(organization!.sameAs).toContain("https://github.com/shaynlink/disblock");
    }
    expect(llmsTxt(SITE)).toContain(LANDING_COPY.en.identity);
  });

  it("writes no inline syntax in the structured data", () => {
    for (const { page, locale } of publicPageEntries()) {
      const text = JSON.stringify(buildJsonLd(SITE, locale, page));
      expect(text, `${page} (${locale})`).not.toMatch(/\*\*|\[\[|\]\(/);
    }
  });

  it("dates a blog post for the previews of a shared link", () => {
    const head = seoHead(SITE, "en", blogPostPageKind("make-a-discord-bot-without-coding"));
    expect(head).toContain('<meta property="article:published_time" content="2026-12-27" />');
    expect(head).toContain('<meta property="article:modified_time" content="2026-12-28" />');
    expect(seoHead(SITE, "en", "pricing")).not.toContain("article:");
  });

  it("answers a missing address with a page of its own, kept out of the index", async () => {
    for (const [locale, path, title] of [
      ["en", "/404", "This page does not exist"],
      ["fr", "/fr/404", "Cette page n&#x27;existe pas"],
    ] as const) {
      expect(notFoundFilePath(locale)).toBe(`${path.slice(1)}.html`);
      const html = await notFoundDocument(INDEX_HTML, locale, assets);
      expect(html).toContain(`<html lang="${locale}"`);
      expect(html).toContain('<meta name="robots" content="noindex" />');
      expect(html).not.toContain('rel="canonical"');
      expect(html).toContain(`<div id="root" data-prerendered="${path}">`);
      expect(html.match(/<h1\b/g)).toHaveLength(1);
      expect(html).toContain(title);
    }
  });

  it("fills in the title, description and language of the built page", async () => {
    const html = await pageDocument(INDEX_HTML, SITE, "fr", "pricing", assets);
    const seo = publicPageSeo("fr", "pricing");
    expect(html).toContain('<html lang="fr"');
    expect(html).toContain(`<title>${seo.title}</title>`);
    expect(html).toContain("<h1");
    expect(html).toContain('<div id="root" data-prerendered="/fr/pricing/">');
    expect(html).not.toContain("SEO_HEAD_START");
  });

  it("preloads the chunks the page renders from", async () => {
    const pricing = await pageDocument(INDEX_HTML, SITE, "fr", "pricing", assets);
    expect(pricing).toContain('"pagePreloads":["/assets/src/pages/PricingPage.tsx.js"]');
    expect(pricing).toContain('"appForSignedIn":false');

    const article = await pageDocument(INDEX_HTML, SITE, "fr", "docs/triggers", assets);
    expect(article).toContain(
      '"pagePreloads":["/assets/src/pages/DocsArticlePage.tsx.js","/assets/src/data/docsArticles.fr.ts.js"]',
    );

    const landing = await pageDocument(INDEX_HTML, SITE, "en", "landing", assets);
    expect(landing).toContain('"appForSignedIn":true');

    const blogPost = await pageDocument(
      INDEX_HTML,
      SITE,
      "fr",
      blogPostPageKind("welcome-bot-without-code"),
      assets,
    );
    expect(blogPost).toContain(
      '"pagePreloads":["/assets/src/pages/BlogPostPage.tsx.js","/assets/src/data/blogPosts.fr.ts.js","/assets/src/data/releaseNotes.fr.ts.js"]',
    );
  });

  it("preloads the fonts the page draws with, ahead of the stylesheet", async () => {
    const pricing = await pageDocument(INDEX_HTML, SITE, "en", "pricing", assets);
    expect(preloadedFonts(pricing)).toEqual([
      "instrument-sans-latin-wght-normal",
      "bricolage-grotesque-latin-wght-normal",
    ]);
    expect(pricing.indexOf('rel="preload" as="font"')).toBeLessThan(
      pricing.indexOf('rel="stylesheet"'),
    );

    const article = await pageDocument(INDEX_HTML, SITE, "en", "docs/getting-started", assets);
    expect(preloadedFonts(article)).toContain("jetbrains-mono-latin-wght-normal");
  });
});

describe("sitemap", () => {
  it("lists every indexable page in every language with its last change and excludes noindex tags", () => {
    const xml = sitemapXml(SITE);
    const urls = [...xml.matchAll(/<url>[\s\S]*?<\/url>/g)].map((match) => match[0]);
    const indexable = publicPageEntries().filter(({ page }) => isIndexablePage(page));
    expect(urls).toHaveLength(indexable.length);
    const byLocation = new Map(urls.map((url) => [url.match(/<loc>(.*?)<\/loc>/)?.[1], url]));
    for (const { page, locale } of indexable) {
      const entry = byLocation.get(localeUrl(SITE, locale, page));
      expect(entry, `${page} (${locale})`).toBeDefined();
      expect(entry).toContain(`<lastmod>${publicPageLastModified(page)}</lastmod>`);
      expect(publicPageLastModified(page)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    for (const tag of BLOG_TAGS) {
      const url = localeUrl(SITE, "en", blogTagPageKind(tag));
      expect(xml.includes(`<loc>${url}</loc>`), tag).toBe(isBlogTagIndexable(tag));
    }
    for (const slug of BLOG_SLUGS) {
      expect(xml).toContain(`<loc>${localeUrl(SITE, "en", blogPostPageKind(slug))}</loc>`);
    }
  });

  it("dates the landing with the latest change of any page", () => {
    const latest = PUBLIC_PAGE_KINDS.map(publicPageLastModified).sort().at(-1);
    expect(publicPageLastModified("landing")).toBe(latest);
  });
});

describe("robots.txt", () => {
  it("opens the public pages to every crawler, in one group, with its content signals", () => {
    const lines = robotsTxt(SITE).split("\n");
    expect(lines.filter((line) => /^user-agent:/i.test(line))).toEqual(["User-agent: *"]);
    expect(lines).toContain("Content-Signal: search=yes, ai-input=yes, ai-train=yes");
    expect(lines).toContain("Allow: /");
    expect(lines.filter((line) => line.startsWith("Disallow:"))).toEqual([
      "Disallow: /api/",
      "Disallow: /bots/",
      "Disallow: /oauth/",
    ]);
    expect(lines).toContain(`Sitemap: ${SITE}/sitemap.xml`);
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
      "tools",
      ...TOOL_SLUGS.map(toolPageKind),
      "blog",
      ...BLOG_SLUGS.map(blogPostPageKind),
      ...DOC_SLUGS.map(docPageKind),
      ...TEMPLATE_IDS.map((id) => templatePageKind(templateSlug(id))),
    ] as const;
    for (const page of pages) {
      expect(text).toContain(`](${localeUrl(SITE, "en", page)})`);
    }
  });

  it("tells assistants how to reach the bots of an account", () => {
    for (const text of [llmsTxt(SITE), llmsFullTxt(SITE)]) {
      expect(text).toContain(`${SITE}/auth.md`);
      expect(text).toContain(`\`${SITE}/mcp\``);
      expect(text).toContain(`\`${SITE}/api/v1\``);
    }
  });

  it("answers the questions of the site, and compares it", () => {
    const text = llmsFullTxt(SITE);
    for (const { question } of [...LANDING_COPY.en.faq.items, ...PRICING_COPY.en.faq.items]) {
      expect(text).toContain(`**${question}**`);
    }
    for (const row of COMPARE_COPY.en.rows) {
      expect(text).toContain(`| ${row.topic} | ${row.disblock} | ${row.botghost} |`);
    }
    for (const template of templateCatalog("en")) {
      for (const { label } of Object.values(templateTextsIn("en")[template.id].fields)) {
        expect(text).toContain(`- ${label}: `);
      }
    }
  });

  it("holds the plans and every article in full", () => {
    const text = llmsFullTxt(SITE);
    expect(text).toContain(
      "| Runs per month | 1,000 | 5,000 | 10,000 | 25,000 | 60,000 | 150,000 |",
    );
    for (const slug of DOC_SLUGS) {
      const article = docsIn("en")[slug];
      expect(text).toContain(`## ${article.title}`);
      for (const section of article.sections) {
        expect(text).toContain(`### ${section.heading}`);
      }
    }
    for (const slug of BLOG_SLUGS) {
      const post = blogPostsIn("en")[slug];
      expect(text).toContain(`### ${post.title}`);
    }
    expect(text).not.toMatch(/\[\[[a-z]+:/);
  });

  it("opens each article with a short factual answer", () => {
    for (const locale of SUPPORTED_LOCALES) {
      for (const slug of DOC_SLUGS) {
        const summary = docsIn(locale)[slug].summary;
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
      expect(ogCardHtml(card, locale)).not.toMatch(/<script/);
    }
  });

  it("escapes the text it lays out", () => {
    const html = ogCardHtml({ kicker: "A & B", title: "<b>", subtitle: '"x"' }, "en");
    expect(html).toContain("A &amp; B");
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain("&quot;x&quot;");
  });

  it("cuts a long text between two words of its language", () => {
    expect(clamp("a small bot", 20, "en")).toBe("a small bot");
    expect(clamp("build a small bot", 13, "en")).toBe("build a…");
    expect(clamp("ボットを作成する", 12, "ja")).toMatch(/^ボット.*…$/);
    expect(clamp("ボットを作成する", 12, "ja").length).toBeLessThanOrEqual(7);
  });

  it("writes a label in capitals as its language does", () => {
    const card = { kicker: "bilgi", title: "Disblock" };
    expect(ogCardHtml(card, "tr")).toContain("BİLGİ");
    expect(ogCardHtml(card, "ja")).toContain("Noto Sans JP");
  });
});

describe("RSS feeds", () => {
  it("sends every language to the feed of the notes it reads", () => {
    for (const locale of SUPPORTED_LOCALES) {
      const path = locale === "fr" ? CHANGELOG_FEEDS.fr : CHANGELOG_FEEDS.en;
      expect(seoHead(SITE, locale, "blog"), locale).toContain(`href="${SITE}${path}"`);
    }
  });

  it.each(["fr", "en", "es-419"] as const)(
    "identifies the release feed language on the %s blog",
    async (locale) => {
      const language = locale === "fr" ? "fr" : "en";
      const html = await renderPublicPageHtml("blog", locale);
      const doc = new DOMParser().parseFromString(html, "text/html");
      const link = doc.querySelector(`a[href="${CHANGELOG_FEEDS[language]}"]`);
      expect(link?.getAttribute("hreflang")).toBe(language);
      expect(link?.textContent?.includes("(EN)")).toBe(locale === "es-419");
      expect(seoHead(SITE, locale, "blog")).toContain(
        `type="application/rss+xml" hreflang="${language}"`,
      );
      const picker = doc.querySelector<HTMLSelectElement>("header select");
      expect(picker?.selectedOptions[0]?.textContent).toBe(LOCALE_META[locale].label);
      expect(picker?.parentElement?.querySelector("span")?.textContent).toBe(
        LOCALE_META[locale].shortLabel,
      );
    },
  );

  it.each(["en", "fr"] as const)(
    "publishes only full, verified release notes with WebSub in %s",
    (locale) => {
      const xml = rssXml(SITE + "/", locale, "changelog");
      const doc = new DOMParser().parseFromString(xml, "text/xml");
      expect(doc.querySelector("parsererror")).toBeNull();
      const channel = doc.querySelector("rss > channel")!;
      const path = `${LOCALE_META[locale].routePrefix}/blog/changelog/rss.xml`;
      expect(channel.querySelector('link[rel="self"]')?.getAttribute("href")).toBe(SITE + path);
      expect(channel.querySelector('link[rel="hub"]')?.getAttribute("href")).toBe(
        "https://pubsubhubbub.appspot.com/",
      );
      expect(channel.querySelector("ttl")?.textContent).toBe("1");
      expect(seoHead(SITE, locale, "blog")).toContain(`href="${SITE}${path}"`);
      const items = [...channel.querySelectorAll("item")];
      expect(items).toHaveLength(releases.length);
      expect(channel.querySelector("lastBuildDate")?.textContent).toBe(
        items[0]?.querySelector("pubDate")?.textContent,
      );
      for (const [index, item] of items.entries()) {
        const { slug, publishedAt } = releases[index]!;
        const post = blogPostsIn(locale)[slug];
        const url = localeUrl(SITE, locale, blogPostPageKind(slug));
        expect(item.querySelector("title")?.textContent).toBe(post.title);
        expect(item.querySelector("guid")?.textContent).toBe(url);
        expect(item.querySelector("link")?.textContent).toBe(url);
        expect(item.querySelector("pubDate")?.textContent).toBe(
          new Date(publishedAt).toUTCString(),
        );
        const html = new DOMParser().parseFromString(
          item.querySelector("description")!.textContent,
          "text/html",
        );
        expect(html.querySelector("p")?.textContent).toBe(post.summary);
        const notes = locale === "fr" ? __RELEASES_FR__ : __RELEASES_EN__;
        expect(Array.from(html.querySelectorAll("li"), (li) => li.textContent)).toEqual(
          notes[index]!.changes,
        );
      }
    },
  );

  it.each(SUPPORTED_LOCALES)("generates valid RSS 2.0 with every post for %s", (locale) => {
    const xml = rssXml(SITE, locale);
    const doc = new DOMParser().parseFromString(xml, "text/xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    const channel = doc.querySelector("rss > channel");
    expect(channel).not.toBeNull();
    expect(channel!.getAttribute("xmlns:atom")).toBeNull();
    expect(doc.querySelector("rss")!.getAttribute("version")).toBe("2.0");

    const selfLink = channel!.querySelector('link[rel="self"]');
    expect(selfLink?.getAttribute("href")).toBe(`${SITE}/${rssFilePath(locale)}`);

    const items = [...channel!.querySelectorAll("item")];
    expect(items).toHaveLength(BLOG_SLUGS.length);
    for (const item of items) {
      const link = item.querySelector("link")?.textContent ?? "";
      const guid = item.querySelector("guid")?.textContent ?? "";
      const pubDate = item.querySelector("pubDate")?.textContent ?? "";
      expect(link.startsWith(`${SITE}/`)).toBe(true);
      expect(guid).toBe(link);
      expect(Number.isNaN(Date.parse(pubDate))).toBe(false);
    }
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

  it("keeps a pending tool import tagged by kind and checks each guard", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
    expect(pendingImport()).toBeNull();

    rememberPendingImport({
      kind: "components",
      spec: {
        content: "Pick one",
        rows: [
          {
            type: "buttons",
            buttons: [{ type: "action", id: "ok", label: "OK", style: "primary", disabled: false }],
          },
        ],
      },
    });
    expect(pendingImport()?.kind).toBe("components");
    clearPendingImport();
    expect(pendingImport()).toBeNull();

    rememberPendingImport({
      kind: "command",
      spec: {
        kind: "slash_command",
        name: "ping",
        description: "Ping",
        options: [],
      },
    });
    expect(pendingImport()?.kind).toBe("command");

    store.set("disblock.pendingImport", JSON.stringify({ kind: "command", spec: { nope: true } }));
    expect(pendingImport()).toBeNull();
  });
});
