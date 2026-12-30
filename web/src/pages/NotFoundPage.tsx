import { useEffect } from "react";
import { ArrowRight } from "lucide-react";
import { Link, useLocation } from "react-router";
import { PublicHero, PublicLayout, SITE_HEADING, SiteBlock } from "../components/PublicSite.tsx";
import { NOT_FOUND_COPY } from "../data/notFoundCopy.ts";
import { type PublicPageKind, localeFromPath, publicRoutePath } from "../data/publicRoutes.ts";
import { SITE_COPY } from "../data/siteCopy.ts";
import { translated } from "../i18n/catalog.ts";
import { syncNotFoundSeo } from "../lib/seo.ts";
import { siteButtonClass } from "../lib/styles.ts";

/** What an address that names nothing shows: it says so, and leads to the site's main pages. */
export function NotFoundPage() {
  const { pathname } = useLocation();
  const locale = localeFromPath(pathname);
  const copy = translated(NOT_FOUND_COPY, "notFound", locale);
  const site = translated(SITE_COPY, "site", locale);
  const { nav } = site.landing;
  const help = site.help.nav;
  const links: Array<{ page: PublicPageKind; label: string }> = [
    { page: "docs/getting-started", label: help.docs },
    { page: "templates", label: nav.templates },
    { page: "tools", label: nav.tools },
    { page: "blog", label: nav.blog },
    { page: "pricing", label: nav.pricing },
    { page: "help", label: help.helpCenter },
  ];

  useEffect(() => syncNotFoundSeo(locale, copy.seoTitle), [locale, copy]);

  return (
    <PublicLayout locale={locale} page="landing" signedIn={false}>
      <PublicHero tone="slate" title={copy.title} subtitle={copy.text}>
        <p className="mt-8">
          <Link to={publicRoutePath(locale, "landing")} className={siteButtonClass("spark", "lg")}>
            {copy.home}
            <ArrowRight aria-hidden="true" />
          </Link>
        </p>
      </PublicHero>
      <SiteBlock above="slate" labelledBy="not-found-links">
        <h2 id="not-found-links" className={SITE_HEADING}>
          {copy.linksHeading}
        </h2>
        <ul className="mt-8 flex flex-wrap gap-3">
          {links.map(({ page, label }) => (
            <li key={page}>
              <Link to={publicRoutePath(locale, page)} className={siteButtonClass("line")}>
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </SiteBlock>
    </PublicLayout>
  );
}
