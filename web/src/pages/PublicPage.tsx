import {
  type Locale,
  type PublicPageKind,
  docSlugOf,
  isLegalPageKind,
} from "../data/landingData.ts";
import { DocsArticlePage } from "./DocsArticlePage.tsx";
import { HelpCenterPage } from "./HelpCenterPage.tsx";
import { LegalPage } from "./LegalPage.tsx";

export type SubPageKind = Exclude<PublicPageKind, "landing">;

/** The public pages other than the landing: legal documents, the help center and the docs. */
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
  const slug = docSlugOf(page);
  if (!slug) {
    throw new Error(`Unknown public page "${page}"`);
  }
  // One instance per article, so its scroll tracking starts fresh.
  return <DocsArticlePage key={slug} locale={locale} slug={slug} signedIn={signedIn} />;
}
