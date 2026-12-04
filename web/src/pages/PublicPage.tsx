import { templateBySlug } from "../blocks/templateCatalog.ts";
import {
  type Locale,
  type PublicPageKind,
  docSlugOf,
  isLegalPageKind,
  templateSlugOf,
} from "../data/landingData.ts";
import { ComparePage } from "./ComparePage.tsx";
import { DocsArticlePage } from "./DocsArticlePage.tsx";
import { HelpCenterPage } from "./HelpCenterPage.tsx";
import { LegalPage } from "./LegalPage.tsx";
import { PricingPage } from "./PricingPage.tsx";
import { TemplatePage, TemplatesPage } from "./TemplatePages.tsx";

export type SubPageKind = Exclude<PublicPageKind, "landing">;

/** The public pages other than the landing. */
export function PublicPage({
  locale,
  page,
  signedIn = false,
}: {
  locale: Locale;
  page: SubPageKind;
  signedIn?: boolean;
}) {
  if (isLegalPageKind(page)) {
    return <LegalPage locale={locale} kind={page} />;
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
  const templateSlug = templateSlugOf(page);
  if (templateSlug) {
    const template = templateBySlug(templateSlug);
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
  const slug = docSlugOf(page);
  if (!slug) {
    throw new Error(`Unknown public page "${page}"`);
  }
  // One instance per article, so its scroll tracking starts fresh.
  return <DocsArticlePage key={slug} locale={locale} slug={slug} signedIn={signedIn} />;
}
