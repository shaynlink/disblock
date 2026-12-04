import {
  TEMPLATE_CATALOG,
  type TemplateInfo,
  templateBySlug,
  templateSlug,
} from "../blocks/templateCatalog.ts";
import { COMPARE_CHECKED_ON, COMPARE_COPY, COMPARE_SOURCES } from "../data/compareData.ts";
import { DOCS_COPY } from "../data/docsCopy.ts";
import { HELP_COPY } from "../data/docsData.ts";
import { DOC_SLUGS, DOC_UPDATED } from "../data/docsMeta.ts";
import { LANDING_COPY } from "../data/landingData.ts";
import { LEGAL_COPY, LEGAL_UPDATED } from "../data/legalCopy.ts";
import {
  LOCALE_META,
  type Locale,
  PUBLIC_PAGE_KINDS,
  type PublicPageKind,
  docPageKind,
  docSlugOf,
  isLegalPageKind,
  localeUrl,
  templatePageKind,
  templateSlugOf,
} from "../data/publicRoutes.ts";
import { PLAN_GRID, PLAN_NAMES } from "../data/planGrid.ts";
import { PRICING_COPY, PRICING_UPDATED } from "../data/pricingData.ts";
import { TEMPLATE_PAGES_COPY, TEMPLATES_UPDATED } from "../data/templatePagesData.ts";

type JsonLd = Record<string, unknown>;

/** The template of a `templates/<slug>` page. */
export function templateOfPage(page: PublicPageKind): TemplateInfo {
  const slug = templateSlugOf(page);
  const template = slug ? templateBySlug(slug) : null;
  if (!template) {
    throw new Error(`Unknown template page "${page}"`);
  }
  return template;
}

/** Title and description of any public page, for the document head and social cards. */
export function publicPageSeo(
  locale: Locale,
  page: PublicPageKind,
): { title: string; description: string; ogImageAlt: string } {
  const withAlt = (seo: { title: string; description: string }) => ({
    ...seo,
    ogImageAlt: seo.title,
  });
  if (page === "landing") {
    return LANDING_COPY[locale].seo;
  }
  if (isLegalPageKind(page)) {
    const doc = LEGAL_COPY[locale][page];
    return withAlt({ title: doc.seoTitle, description: doc.seoDescription });
  }
  if (page === "help") {
    return withAlt(HELP_COPY[locale].seo);
  }
  if (page === "pricing") {
    return withAlt(PRICING_COPY[locale].seo);
  }
  if (page === "compare/botghost") {
    return withAlt(COMPARE_COPY[locale].seo);
  }
  const templates = TEMPLATE_PAGES_COPY[locale].seo;
  if (page === "templates") {
    return withAlt({ title: templates.indexTitle, description: templates.indexDescription });
  }
  if (templateSlugOf(page)) {
    const template = templateOfPage(page);
    return withAlt({
      title: templates.pageTitle(template),
      description: templates.pageDescription(template),
    });
  }
  const slug = docSlugOf(page);
  if (!slug) {
    throw new Error(`Unknown public page "${page}"`);
  }
  const article = DOCS_COPY[locale][slug];
  return withAlt({ title: article.seoTitle, description: article.seoDescription });
}

/** When a page last changed, as an ISO date: the sitemap's `lastmod`. */
export function publicPageLastModified(page: PublicPageKind): string {
  if (page === "landing") {
    return PUBLIC_PAGE_KINDS.filter((other) => other !== "landing")
      .map(publicPageLastModified)
      .reduce((latest, date) => (date > latest ? date : latest));
  }
  if (isLegalPageKind(page)) {
    return LEGAL_UPDATED[page];
  }
  if (page === "help") {
    return Object.values(DOC_UPDATED).reduce((latest, date) => (date > latest ? date : latest));
  }
  if (page === "pricing") {
    return PRICING_UPDATED;
  }
  if (page === "compare/botghost") {
    return COMPARE_CHECKED_ON;
  }
  if (page === "templates" || templateSlugOf(page)) {
    return TEMPLATES_UPDATED;
  }
  const slug = docSlugOf(page);
  if (!slug) {
    throw new Error(`Unknown public page "${page}"`);
  }
  return DOC_UPDATED[slug];
}

function breadcrumbs(items: Array<{ name: string; url: string }>): JsonLd {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

function faqPage(locale: Locale, items: Array<{ question: string; answer: string }>): JsonLd {
  return {
    "@type": "FAQPage",
    inLanguage: LOCALE_META[locale].htmlLang,
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

function euros(cents: number): string {
  return (cents / 100).toFixed(2);
}

/** Disblock with one offer per plan, its monthly and yearly prices included. */
function softwareApplication(siteUrl: string, locale: Locale, url: string): JsonLd {
  return {
    "@type": "SoftwareApplication",
    name: "Disblock",
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web",
    inLanguage: LOCALE_META[locale].htmlLang,
    url: localeUrl(siteUrl, locale),
    description: LANDING_COPY[locale].seo.description,
    offers: PLAN_GRID.plans.map(({ plan, limits }) => ({
      "@type": "Offer",
      name: PLAN_NAMES[plan],
      price: euros(limits.price_month_cents),
      priceCurrency: "EUR",
      availability: "https://schema.org/InStock",
      url,
      priceSpecification: [
        { unit: "MON", cents: limits.price_month_cents },
        { unit: "ANN", cents: limits.price_year_cents },
      ].map((spec) => ({
        "@type": "UnitPriceSpecification",
        price: euros(spec.cents),
        priceCurrency: "EUR",
        valueAddedTaxIncluded: true,
        referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: spec.unit },
      })),
    })),
  };
}

/** The structured data of a public page. */
export function buildJsonLd(
  siteUrl: string,
  locale: Locale,
  page: PublicPageKind = "landing",
): JsonLd {
  const url = localeUrl(siteUrl, locale, page);
  const inLanguage = LOCALE_META[locale].htmlLang;
  const dateModified = publicPageLastModified(page);
  const home = { name: "Disblock", url: localeUrl(siteUrl, locale) };

  if (isLegalPageKind(page)) {
    const doc = LEGAL_COPY[locale][page];
    return {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: doc.seoTitle,
      description: doc.seoDescription,
      inLanguage,
      url,
      dateModified,
    };
  }

  if (page === "help") {
    const help = HELP_COPY[locale];
    return {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: help.seo.title,
      description: help.seo.description,
      inLanguage,
      url,
      dateModified,
      hasPart: DOC_SLUGS.map((slug) => ({
        "@type": "TechArticle",
        headline: DOCS_COPY[locale][slug].title,
        url: localeUrl(siteUrl, locale, docPageKind(slug)),
      })),
    };
  }

  if (page === "pricing") {
    const pricing = PRICING_COPY[locale];
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebPage",
          name: pricing.seo.title,
          description: pricing.seo.description,
          inLanguage,
          url,
          dateModified,
        },
        softwareApplication(siteUrl, locale, url),
        faqPage(locale, pricing.faq.items),
        breadcrumbs([home, { name: pricing.breadcrumb, url }]),
      ],
    };
  }

  if (page === "compare/botghost") {
    const compare = COMPARE_COPY[locale];
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebPage",
          name: compare.seo.title,
          description: compare.seo.description,
          inLanguage,
          url,
          dateModified,
          citation: COMPARE_SOURCES.map((source) => ({
            "@type": "WebPage",
            name: source.label,
            url: source.url,
          })),
        },
        breadcrumbs([home, { name: compare.breadcrumb, url }]),
      ],
    };
  }

  const templatesCopy = TEMPLATE_PAGES_COPY[locale];
  const templatesIndex = {
    name: templatesCopy.breadcrumb,
    url: localeUrl(siteUrl, locale, "templates"),
  };

  if (page === "templates") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          name: templatesCopy.seo.indexTitle,
          description: templatesCopy.seo.indexDescription,
          inLanguage,
          url,
          dateModified,
          mainEntity: {
            "@type": "ItemList",
            itemListElement: TEMPLATE_CATALOG.map((template, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name: template.name,
              url: localeUrl(siteUrl, locale, templatePageKind(templateSlug(template.id))),
            })),
          },
        },
        breadcrumbs([home, templatesIndex]),
      ],
    };
  }

  if (templateSlugOf(page)) {
    const template = templateOfPage(page);
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "HowTo",
          name: templatesCopy.howTo.name(template.name),
          description: templatesCopy.seo.pageDescription(template),
          inLanguage,
          url,
          dateModified,
          step: templatesCopy.howTo.steps.map((step, index) => ({
            "@type": "HowToStep",
            position: index + 1,
            name: step.name,
            text: step.text,
          })),
        },
        breadcrumbs([home, templatesIndex, { name: template.name, url }]),
      ],
    };
  }

  const slug = docSlugOf(page);
  if (slug) {
    const article = DOCS_COPY[locale][slug];
    const help = HELP_COPY[locale];
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "TechArticle",
          headline: article.title,
          description: article.seoDescription,
          inLanguage,
          url,
          dateModified,
          isPartOf: { "@type": "CollectionPage", url: localeUrl(siteUrl, locale, "help") },
        },
        breadcrumbs([
          { name: help.nav.helpCenter, url: localeUrl(siteUrl, locale, "help") },
          { name: article.title, url },
        ]),
      ],
    };
  }

  const copy = LANDING_COPY[locale];
  const prices = PLAN_GRID.plans.map(({ limits }) => limits.price_month_cents);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: "Disblock",
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Web",
        inLanguage,
        url,
        description: copy.seo.description,
        offers: {
          "@type": "AggregateOffer",
          lowPrice: euros(Math.min(...prices)),
          highPrice: euros(Math.max(...prices)),
          priceCurrency: "EUR",
          offerCount: PLAN_GRID.plans.length,
          availability: "https://schema.org/InStock",
        },
      },
      faqPage(locale, copy.faq.items),
    ],
  };
}
