// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vite-plus/test";
import { blogTagPageKind } from "../data/publicRoutes.ts";
import { syncDocumentSeo, syncNotFoundSeo } from "./seo.ts";

const SITE = "https://disblock.org";

function publicHead(): void {
  document.head.innerHTML = `
    <title>Previous page</title>
    <meta name="description" content="Previous description" />
    <meta name="robots" content="max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
    <link rel="canonical" href="${SITE}/" />
    <link rel="alternate" hreflang="en" href="${SITE}/" />
    <link rel="alternate" hreflang="fr" href="${SITE}/fr/" />
    <link rel="alternate" hreflang="x-default" href="${SITE}/" />
    <meta property="og:title" content="Previous page" />
    <meta property="og:description" content="Previous description" />
    <meta property="og:url" content="${SITE}/" />
    <meta property="og:image" content="${SITE}/og-image.png" />
    <meta property="og:image:alt" content="Previous page" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:locale:alternate" content="fr_FR" />
    <meta name="twitter:title" content="Previous page" />
    <meta name="twitter:description" content="Previous description" />
    <meta name="twitter:image" content="${SITE}/og-image.png" />
    <meta name="twitter:image:alt" content="Previous page" />
  `;
}

function content(selector: string): string | null {
  return document.querySelector<HTMLMetaElement>(selector)?.content ?? null;
}

afterEach(() => {
  document.head.replaceChildren();
});

describe("syncDocumentSeo", () => {
  it("updates the canonical, locale and sharing metadata after a public SPA navigation", () => {
    publicHead();
    syncDocumentSeo("fr", "pricing", {
      title: "Tarifs Disblock",
      description: "Hébergez votre bot Discord.",
    });

    expect(document.documentElement.lang).toBe("fr");
    expect(document.title).toBe("Tarifs Disblock");
    expect(content('meta[name="description"]')).toBe("Hébergez votre bot Discord.");
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
      `${SITE}/fr/pricing/`,
    );
    expect(document.querySelector('link[hreflang="en"]')?.getAttribute("href")).toBe(
      `${SITE}/pricing/`,
    );
    expect(document.querySelector('link[hreflang="fr"]')?.getAttribute("href")).toBe(
      `${SITE}/fr/pricing/`,
    );
    expect(document.querySelector('link[hreflang="x-default"]')?.getAttribute("href")).toBe(
      `${SITE}/pricing/`,
    );
    expect(content('meta[property="og:url"]')).toBe(`${SITE}/fr/pricing/`);
    expect(content('meta[property="og:image"]')).toBe(`${SITE}/og/fr/pricing.png`);
    expect(content('meta[property="og:locale"]')).toBe("fr_FR");
    expect(content('meta[property="og:locale:alternate"]')).toBe("en_US");
    expect(content('meta[name="twitter:image:alt"]')).toBe("Tarifs Disblock");
  });

  it("keeps thin blog tag archives out of the index after SPA navigation", () => {
    publicHead();
    syncDocumentSeo("en", blogTagPageKind("hosting"), {
      title: "Hosting — Disblock Blog",
      description: "Discord bot hosting articles.",
    });

    expect(content('meta[name="robots"]')).toBe("noindex, follow");
  });
});

describe("syncNotFoundSeo", () => {
  it("keeps a missing page out of the index, until the next page", () => {
    publicHead();
    window.history.replaceState(null, "", "/fr/nope");
    syncNotFoundSeo("fr", "Page introuvable");
    expect(document.title).toBe("Page introuvable");
    expect(document.documentElement.lang).toBe("fr");
    expect(content('meta[name="robots"]')).toBe("noindex");

    syncDocumentSeo("en", "landing", { title: "Home", description: "Welcome." });
    expect(document.title).toBe("Home");
    expect(content('meta[name="robots"]')).toContain("max-image-preview:large");
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`${SITE}/`);
  });
});
