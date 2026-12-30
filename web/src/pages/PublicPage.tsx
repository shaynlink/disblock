import { Suspense, lazy, use, useEffect } from "react";
import { templateBySlug } from "../blocks/templateCatalog.ts";
import {
  type PublicPageKind,
  blockCategoryOf,
  blogSlugOf,
  blogTagOf,
  docSlugOf,
  isLegalPageKind,
  templateSlugOf,
  toolSlugOf,
} from "../data/publicRoutes.ts";
import { loadLocale, localeLoaded } from "../i18n/catalog.ts";
import type { Locale } from "../i18n/locales.ts";
import type { ToolSlug } from "../data/toolsMeta.ts";
import { offerPageTools } from "../webmcp/pageTools.ts";
import { PUBLIC_PAGE_MODULES } from "./publicPageModules.ts";

const LandingPage = lazy(() =>
  PUBLIC_PAGE_MODULES.landing().then((mod) => ({ default: mod.LandingPage })),
);
const PricingPage = lazy(() =>
  PUBLIC_PAGE_MODULES.pricing().then((mod) => ({ default: mod.PricingPage })),
);
const TemplatesPage = lazy(() =>
  PUBLIC_PAGE_MODULES.templates().then((mod) => ({ default: mod.TemplatesPage })),
);
const TemplatePage = lazy(() =>
  PUBLIC_PAGE_MODULES.templates().then((mod) => ({ default: mod.TemplatePage })),
);
const ComparePage = lazy(() =>
  PUBLIC_PAGE_MODULES.compare().then((mod) => ({ default: mod.ComparePage })),
);
const LegalPage = lazy(() =>
  PUBLIC_PAGE_MODULES.legal().then((mod) => ({ default: mod.LegalPage })),
);
const HelpCenterPage = lazy(() =>
  PUBLIC_PAGE_MODULES.help().then((mod) => ({ default: mod.HelpCenterPage })),
);
const BlockReferenceIndexPage = lazy(() =>
  PUBLIC_PAGE_MODULES.blocks().then((mod) => ({ default: mod.BlockReferenceIndexPage })),
);
const BlockCategoryPage = lazy(() =>
  PUBLIC_PAGE_MODULES.blocks().then((mod) => ({ default: mod.BlockCategoryPage })),
);
const DocsArticlePage = lazy(() =>
  PUBLIC_PAGE_MODULES.docs().then((mod) => ({ default: mod.DocsArticlePage })),
);
const ToolsIndexPage = lazy(() =>
  PUBLIC_PAGE_MODULES.tools().then((mod) => ({ default: mod.ToolsIndexPage })),
);
const BlogIndexPage = lazy(() =>
  PUBLIC_PAGE_MODULES.blog().then((mod) => ({ default: mod.BlogIndexPage })),
);
const BlogPostPage = lazy(() =>
  PUBLIC_PAGE_MODULES["blog/post"]().then((mod) => ({ default: mod.BlogPostPage })),
);

function toolPage(slug: ToolSlug) {
  return lazy(() =>
    PUBLIC_PAGE_MODULES[`tools/${slug}`]().then((mod) => ({ default: mod.ToolPage })),
  );
}

/** Each tool is a page of its own, with its own chunk. */
const TOOL_PAGES = {
  "discord-embed-builder": toolPage("discord-embed-builder"),
  "discord-permissions-calculator": toolPage("discord-permissions-calculator"),
  "discord-timestamp-generator": toolPage("discord-timestamp-generator"),
  "discord-text-formatting": toolPage("discord-text-formatting"),
  "discord-components-builder": toolPage("discord-components-builder"),
  "discord-snowflake-decoder": toolPage("discord-snowflake-decoder"),
  "discord-color-picker": toolPage("discord-color-picker"),
  "discord-slash-command-builder": toolPage("discord-slash-command-builder"),
} satisfies Record<ToolSlug, unknown>;

interface PublicPageProps {
  locale: Locale;
  page: PublicPageKind;
  signedIn?: boolean;
  /** The landing's dashboard button, for a signed-in visitor. */
  onOpenDashboard?: () => void;
}

/**
 * A public page, its code and the texts of its language loaded on demand. The build prerenders
 * it whole, and hydration keeps that HTML on screen until the page's chunk arrives. Moving to a
 * page not loaded yet keeps the current one: router navigations are transitions.
 *
 * An assistant built into the browser gets tools to search the site and read its pages.
 */
export function PublicPage(props: PublicPageProps) {
  const { locale } = props;
  useEffect(() => {
    const controller = new AbortController();
    offerPageTools(async () => {
      const { siteTools } = await import("../webmcp/siteTools.ts");
      return siteTools(locale);
    }, controller.signal);
    return () => controller.abort();
  }, [locale]);

  return (
    <Suspense fallback={null}>
      <PublicPageContent {...props} />
    </Suspense>
  );
}

function PublicPageContent({ locale, page, signedIn = false, onOpenDashboard }: PublicPageProps) {
  // `main.tsx` loads the first page's language; one picked later loads here.
  if (!localeLoaded(locale)) {
    use(loadLocale(locale));
  }
  if (page === "landing") {
    return <LandingPage locale={locale} signedIn={signedIn} onOpenDashboard={onOpenDashboard} />;
  }
  if (isLegalPageKind(page)) {
    return <LegalPage locale={locale} kind={page} signedIn={signedIn} />;
  }
  if (page === "help") {
    return <HelpCenterPage locale={locale} signedIn={signedIn} />;
  }
  if (page === "pricing") {
    return <PricingPage locale={locale} signedIn={signedIn} />;
  }
  if (page === "templates") {
    return <TemplatesPage locale={locale} signedIn={signedIn} />;
  }
  if (page === "compare/botghost") {
    return <ComparePage locale={locale} signedIn={signedIn} />;
  }
  if (page === "tools") {
    return <ToolsIndexPage locale={locale} signedIn={signedIn} />;
  }
  const tool = toolSlugOf(page);
  if (tool) {
    const ToolPage = TOOL_PAGES[tool];
    return <ToolPage key={tool} locale={locale} signedIn={signedIn} />;
  }
  if (page === "blog") {
    return <BlogIndexPage locale={locale} signedIn={signedIn} />;
  }
  const blogTag = blogTagOf(page);
  if (blogTag) {
    return <BlogIndexPage key={blogTag} locale={locale} tag={blogTag} signedIn={signedIn} />;
  }
  const blogSlug = blogSlugOf(page);
  if (blogSlug) {
    return <BlogPostPage key={blogSlug} locale={locale} slug={blogSlug} signedIn={signedIn} />;
  }
  const templateSlug = templateSlugOf(page);
  if (templateSlug) {
    const template = templateBySlug(templateSlug, locale);
    if (!template) {
      throw new Error(`Unknown template page "${page}"`);
    }
    return (
      <TemplatePage
        key={template.id}
        locale={locale}
        page={`templates/${templateSlug}`}
        template={template}
        signedIn={signedIn}
      />
    );
  }
  if (page === "docs/blocks") {
    return <BlockReferenceIndexPage locale={locale} signedIn={signedIn} />;
  }
  const category = blockCategoryOf(page);
  if (category) {
    // One instance per category, so its scroll tracking starts fresh.
    return (
      <BlockCategoryPage key={category} locale={locale} category={category} signedIn={signedIn} />
    );
  }
  const slug = docSlugOf(page);
  if (!slug) {
    throw new Error(`Unknown public page "${page}"`);
  }
  // One instance per article, so its scroll tracking starts fresh.
  return <DocsArticlePage key={slug} locale={locale} slug={slug} signedIn={signedIn} />;
}
