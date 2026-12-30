import {
  templateCatalog,
  type TemplateInfo,
  templateBySlug,
  templateSlug,
} from "../blocks/templateCatalog.ts";
import { BLOCK_CATEGORY_SLUG_LIST, BLOCK_REFERENCE_UPDATED } from "../data/blockCategories.ts";
import { blockReferenceSeo } from "../data/blockReference.ts";
import { BLOCK_REFERENCE_COPY } from "../data/blockReferenceCopy.ts";
import { BLOG_COPY } from "../data/blogData.ts";
import {
  BLOG_META,
  BLOG_SLUGS_BY_DATE,
  blogLatestModified,
  blogPostsForTag,
} from "../data/blogMeta.ts";
import { blogPostsIn } from "../data/blogPostsAll.ts";
import { COMPARE_CHECKED_ON, COMPARE_COPY, COMPARE_SOURCES } from "../data/compareData.ts";
import { docsIn } from "../data/docsCopy.ts";
import { type DocArticle, HELP_COPY, stripInline } from "../data/docsData.ts";
import { DOC_SLUGS, DOC_UPDATED } from "../data/docsMeta.ts";
import { LANDING_COPY } from "../data/landingData.ts";
import { LEGAL_COPY, LEGAL_UPDATED } from "../data/legalCopy.ts";
import {
  PUBLIC_PAGE_KINDS,
  type PublicPageKind,
  blockCategoryOf,
  blockCategoryPageKind,
  blogPostPageKind,
  blogSlugOf,
  blogTagOf,
  docPageKind,
  docSlugOf,
  isBlockReferencePageKind,
  isLegalPageKind,
  localeUrl,
  templatePageKind,
  templateSlugOf,
  toolPageKind,
  toolSlugOf,
} from "../data/publicRoutes.ts";
import { LOCALE_META, type Locale } from "../i18n/locales.ts";
import { PLAN_GRID, PLAN_NAMES } from "../data/planGrid.ts";
import { PRICING_COPY, PRICING_UPDATED } from "../data/pricingData.ts";
import { TEMPLATE_PAGES_COPY, TEMPLATES_UPDATED } from "../data/templatePagesData.ts";
import { toolsCopyIn } from "../data/toolsCopyAll.ts";
import { TOOL_SLUGS, TOOL_UPDATED } from "../data/toolsMeta.ts";
import { ogImageFilePath } from "./build.ts";
import { sayIn } from "../lib/say.ts";
import { translated } from "../i18n/catalog.ts";

type JsonLd = Record<string, unknown>;

/** The template of a `templates/<slug>` page, in `locale`. */
export function templateOfPage(page: PublicPageKind, locale: Locale): TemplateInfo {
  const slug = templateSlugOf(page);
  const template = slug ? templateBySlug(slug, locale) : null;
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
    return translated(LANDING_COPY, "landing", locale).seo;
  }
  if (isLegalPageKind(page)) {
    const doc = translated(LEGAL_COPY, "legal", locale)[page];
    return withAlt({ title: doc.seoTitle, description: doc.seoDescription });
  }
  if (page === "help") {
    return withAlt(translated(HELP_COPY, "help", locale).seo);
  }
  if (page === "pricing") {
    return withAlt(translated(PRICING_COPY, "pricing", locale).seo);
  }
  if (page === "compare/botghost") {
    return withAlt(translated(COMPARE_COPY, "compare", locale).seo);
  }
  if (page === "tools") {
    return withAlt(toolsCopyIn(locale).index.seo);
  }
  const tool = toolSlugOf(page);
  if (tool) {
    const text = toolsCopyIn(locale).tools[tool];
    return withAlt({ title: text.seoTitle, description: text.seoDescription });
  }
  const blogCopy = translated(BLOG_COPY, "blogPage", locale);
  if (page === "blog") {
    return withAlt(blogCopy.index.seo);
  }
  const blogTag = blogTagOf(page);
  if (blogTag) {
    const tagName = blogCopy.tags[blogTag];
    return withAlt({
      title: blogCopy.tagPage.seoTitle(tagName),
      description: blogCopy.tagPage.seoDescription(tagName),
    });
  }
  const blogSlug = blogSlugOf(page);
  if (blogSlug) {
    const post = blogPostsIn(locale)[blogSlug];
    return withAlt({ title: post.seoTitle, description: post.seoDescription });
  }
  const templates = translated(TEMPLATE_PAGES_COPY, "templatePages", locale).seo;
  if (page === "templates") {
    return withAlt({ title: templates.indexTitle, description: templates.indexDescription });
  }
  if (templateSlugOf(page)) {
    const template = templateOfPage(page, locale);
    return withAlt({
      title: templates.pageTitle(template.name),
      description: templates.pageDescription(template.summary.replaceAll("`", ""), template.plan),
    });
  }
  if (isBlockReferencePageKind(page)) {
    return withAlt(blockReferenceSeo(locale, blockCategoryOf(page)));
  }
  const slug = docSlugOf(page);
  if (!slug) {
    throw new Error(`Unknown public page "${page}"`);
  }
  const article = docsIn(locale)[slug];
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
    return [...Object.values(DOC_UPDATED), BLOCK_REFERENCE_UPDATED].reduce((latest, date) =>
      date > latest ? date : latest,
    );
  }
  if (isBlockReferencePageKind(page)) {
    return BLOCK_REFERENCE_UPDATED;
  }
  if (page === "pricing") {
    return PRICING_UPDATED;
  }
  if (page === "compare/botghost") {
    return COMPARE_CHECKED_ON;
  }
  if (page === "tools") {
    return Object.values(TOOL_UPDATED).reduce((latest, date) => (date > latest ? date : latest));
  }
  const tool = toolSlugOf(page);
  if (tool) {
    return TOOL_UPDATED[tool];
  }
  if (page === "blog") {
    return blogLatestModified();
  }
  const blogTag = blogTagOf(page);
  if (blogTag) {
    const posts = blogPostsForTag(blogTag);
    return posts.length > 0
      ? posts.map((slug) => BLOG_META[slug].updated).reduce((a, b) => (b > a ? b : a))
      : blogLatestModified();
  }
  const blogSlug = blogSlugOf(page);
  if (blogSlug) {
    return BLOG_META[blogSlug].updated;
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

/** An article's step-by-step guide, when it has one: its first list of steps, as a `HowTo`. */
function articleHowTo(
  article: Pick<DocArticle, "summary" | "sections">,
  inLanguage: string,
  url: string,
): JsonLd[] {
  for (const section of article.sections) {
    for (const block of section.blocks) {
      if (block.type === "steps") {
        return [
          {
            "@type": "HowTo",
            name: stripInline(section.heading),
            description: article.summary,
            inLanguage,
            url: `${url}#${section.id}`,
            step: block.items.map((step, index) => ({
              "@type": "HowToStep",
              position: index + 1,
              name: stripInline(step.title),
              text: stripInline(step.text),
            })),
          },
        ];
      }
    }
  }
  return [];
}

/** An article's questions and answers, when it has some, as a `FAQPage`. */
function articleFaq(locale: Locale, article: DocArticle): JsonLd[] {
  const items = article.sections.flatMap((section) =>
    section.blocks.flatMap((block) =>
      block.type === "qa"
        ? block.items.map((item) => ({
            question: stripInline(item.question),
            answer: item.answer.map(stripInline).join(" "),
          }))
        : [],
    ),
  );
  return items.length > 0 ? [faqPage(locale, items)] : [];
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
    description: translated(LANDING_COPY, "landing", locale).seo.description,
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
    const doc = translated(LEGAL_COPY, "legal", locale)[page];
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
    const help = translated(HELP_COPY, "help", locale);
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
        headline: docsIn(locale)[slug].title,
        url: localeUrl(siteUrl, locale, docPageKind(slug)),
      })),
    };
  }

  if (page === "pricing") {
    const pricing = translated(PRICING_COPY, "pricing", locale);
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
    const compare = translated(COMPARE_COPY, "compare", locale);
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

  const tools = toolsCopyIn(locale);
  const toolsIndex = { name: tools.common.breadcrumb, url: localeUrl(siteUrl, locale, "tools") };

  if (page === "tools") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          name: tools.index.seo.title,
          description: tools.index.seo.description,
          inLanguage,
          url,
          dateModified,
          mainEntity: {
            "@type": "ItemList",
            itemListElement: TOOL_SLUGS.map((slug, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name: tools.tools[slug].name,
              url: localeUrl(siteUrl, locale, toolPageKind(slug)),
            })),
          },
        },
        breadcrumbs([home, toolsIndex]),
      ],
    };
  }

  const tool = toolSlugOf(page);
  if (tool) {
    const text = tools.tools[tool];
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebApplication",
          name: text.hero.title,
          description: text.seoDescription,
          applicationCategory: "DeveloperApplication",
          operatingSystem: "Web",
          browserRequirements: sayIn(locale)("Requires JavaScript", "Nécessite JavaScript"),
          isAccessibleForFree: true,
          offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
          publisher: { "@type": "Organization", name: "Disblock", url: home.url },
          inLanguage,
          url,
          dateModified,
        },
        ...articleHowTo(text, inLanguage, url),
        faqPage(locale, text.faq),
        breadcrumbs([home, toolsIndex, { name: text.name, url }]),
      ],
    };
  }

  const blogCopy = translated(BLOG_COPY, "blogPage", locale);
  const blogIndex = { name: blogCopy.breadcrumb, url: localeUrl(siteUrl, locale, "blog") };
  const blogPublisher = { "@type": "Organization", name: blogCopy.author, url: home.url };

  if (page === "blog") {
    const posts = blogPostsIn(locale);
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Blog",
          name: blogCopy.index.seo.title,
          description: blogCopy.index.seo.description,
          inLanguage,
          url,
          dateModified,
          publisher: blogPublisher,
          blogPost: BLOG_SLUGS_BY_DATE.map((slug) => ({
            "@type": "BlogPosting",
            headline: posts[slug].title,
            description: posts[slug].seoDescription,
            url: localeUrl(siteUrl, locale, blogPostPageKind(slug)),
            datePublished: BLOG_META[slug].published,
            dateModified: BLOG_META[slug].updated,
            author: blogPublisher,
          })),
        },
        breadcrumbs([home, blogIndex]),
      ],
    };
  }

  const blogTag = blogTagOf(page);
  if (blogTag) {
    const tagName = blogCopy.tags[blogTag];
    const posts = blogPostsIn(locale);
    const tagged = blogPostsForTag(blogTag);
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          name: blogCopy.tagPage.seoTitle(tagName),
          description: blogCopy.tagPage.seoDescription(tagName),
          inLanguage,
          url,
          dateModified,
          mainEntity: {
            "@type": "ItemList",
            itemListElement: tagged.map((slug, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name: posts[slug].title,
              url: localeUrl(siteUrl, locale, blogPostPageKind(slug)),
            })),
          },
        },
        breadcrumbs([home, blogIndex, { name: tagName, url }]),
      ],
    };
  }

  const blogSlug = blogSlugOf(page);
  if (blogSlug) {
    const post = blogPostsIn(locale)[blogSlug];
    const meta = BLOG_META[blogSlug];
    const imageUrl = `${siteUrl.replace(/\/+$/, "")}/${ogImageFilePath(locale, page)}`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "BlogPosting",
          headline: post.title,
          description: post.seoDescription,
          datePublished: meta.published,
          dateModified: meta.updated,
          inLanguage,
          url,
          image: imageUrl,
          author: blogPublisher,
          publisher: blogPublisher,
          keywords: meta.tags.map((tag) => blogCopy.tags[tag]),
        },
        ...articleHowTo(post, inLanguage, url),
        ...articleFaq(locale, post),
        breadcrumbs([home, blogIndex, { name: post.title, url }]),
      ],
    };
  }

  const templatesCopy = translated(TEMPLATE_PAGES_COPY, "templatePages", locale);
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
            itemListElement: templateCatalog(locale).map((template, index) => ({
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
    const template = templateOfPage(page, locale);
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "HowTo",
          name: templatesCopy.howTo.name(template.name),
          description: templatesCopy.seo.pageDescription(
            template.summary.replaceAll("`", ""),
            template.plan,
          ),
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

  const helpCenter = {
    name: translated(HELP_COPY, "help", locale).nav.helpCenter,
    url: localeUrl(siteUrl, locale, "help"),
  };

  if (isBlockReferencePageKind(page)) {
    const blocks = translated(BLOCK_REFERENCE_COPY, "blockReference", locale);
    const seo = blockReferenceSeo(locale, blockCategoryOf(page));
    const reference = { name: blocks.title, url: localeUrl(siteUrl, locale, "docs/blocks") };
    const category = blockCategoryOf(page);
    if (category === null) {
      return {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "CollectionPage",
            name: seo.title,
            description: seo.description,
            inLanguage,
            url,
            dateModified,
            mainEntity: {
              "@type": "ItemList",
              itemListElement: BLOCK_CATEGORY_SLUG_LIST.map((slug, index) => ({
                "@type": "ListItem",
                position: index + 1,
                name: blocks.categories[slug].name,
                url: localeUrl(siteUrl, locale, blockCategoryPageKind(slug)),
              })),
            },
          },
          breadcrumbs([helpCenter, reference]),
        ],
      };
    }
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "TechArticle",
          headline: blocks.categories[category].name,
          description: seo.description,
          inLanguage,
          url,
          dateModified,
          isPartOf: { "@type": "CollectionPage", url: reference.url },
        },
        breadcrumbs([helpCenter, reference, { name: blocks.categories[category].name, url }]),
      ],
    };
  }

  const slug = docSlugOf(page);
  if (slug) {
    const article = docsIn(locale)[slug];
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
          isPartOf: { "@type": "CollectionPage", url: helpCenter.url },
        },
        ...articleHowTo(article, inLanguage, url),
        ...articleFaq(locale, article),
        breadcrumbs([helpCenter, { name: article.title, url }]),
      ],
    };
  }

  const copy = translated(LANDING_COPY, "landing", locale);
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
