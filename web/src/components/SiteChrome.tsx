import { latestRelease } from "../data/releasePosts.ts";
import { ReleaseBell } from "./ReleaseBell.tsx";
import { sayIn } from "../lib/say.ts";
import { useId } from "react";
import { ArrowRight, Menu } from "lucide-react";
import { Link } from "react-router";
import { type PublicPageKind, blogTagPageKind, publicRoutePath } from "../data/publicRoutes.ts";
import { LOCALE_META, type Locale, SUPPORTED_LOCALES } from "../i18n/locales.ts";
import { SITE_COPY } from "../data/siteCopy.ts";
import { STATUS_PAGE_URL } from "../data/supportLinks.ts";
import { loginUrl, trackEvent } from "../lib/analytics.ts";
import { cn, siteButtonClass } from "../lib/styles.ts";
import { CommunityLink } from "./CommunityLink.tsx";
import { DiscordIcon } from "./DiscordIcon.tsx";
import { Logo } from "./Logo.tsx";
import { LanguageSelect } from "./PublicChrome.tsx";
import { translated } from "../i18n/catalog.ts";

/** The area a marketing page belongs to, for the header's current-page marker. */
export type SiteSectionId = "pricing" | "templates" | "tools" | "blog";

const NAV_LINK =
  "rounded-md px-3 py-2 text-[14px] xl:max-2xl:px-2 leading-5 font-medium whitespace-nowrap transition-colors hover:bg-surface-3 hover:text-ink";

/** Header of the marketing pages: the links inline on a wide screen, in a menu below it. */
export function SiteHeader({
  locale,
  page,
  signedIn,
  section,
}: {
  locale: Locale;
  page: PublicPageKind;
  signedIn: boolean;
  section?: SiteSectionId;
}) {
  const menuId = useId();
  const { a11y, nav } = translated(SITE_COPY, "site", locale).landing;
  const help = translated(SITE_COPY, "site", locale).help.nav;
  const links: Array<{ id: SiteSectionId | "docs" | "help"; to: string; label: string }> = [
    { id: "templates", to: publicRoutePath(locale, "templates"), label: nav.templates },
    { id: "pricing", to: publicRoutePath(locale, "pricing"), label: nav.pricing },
    { id: "tools", to: publicRoutePath(locale, "tools"), label: nav.tools },
    { id: "blog", to: publicRoutePath(locale, "blog"), label: nav.blog },
    { id: "docs", to: publicRoutePath(locale, "docs/getting-started"), label: help.docs },
    { id: "help", to: publicRoutePath(locale, "help"), label: help.helpCenter },
  ];
  const renderLinks = (className: string) =>
    links.map((link) => (
      <li key={link.id}>
        <Link
          to={link.to}
          aria-current={section === link.id ? "page" : undefined}
          className={cn(
            NAV_LINK,
            className,
            section === link.id ? "bg-surface-3 text-ink" : "text-ink-muted",
          )}
        >
          {link.label}
        </Link>
      </li>
    ));

  return (
    <header className="sticky top-0 z-40 bg-surface-0/92 backdrop-blur-md">
      <a href="#main-heading" className="skip-link visually-hidden">
        {a11y.skipToContent}
      </a>
      <div className="mx-auto flex h-16 max-w-[88rem] items-center gap-3 px-4 sm:px-6">
        <Link to={publicRoutePath(locale, "landing")} className="shrink-0 rounded-md">
          <Logo />
        </Link>
        <nav aria-label={a11y.primaryNav} className="ml-4 hidden xl:block xl:max-2xl:ml-1">
          <ul className="flex items-center gap-0.5">{renderLinks("inline-block")}</ul>
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <ReleaseBell locale={locale} />
          <CommunityLink
            locale={locale}
            source="site_header"
            label="icon"
            className={siteButtonClass("line", "sm", "w-9 px-0! max-md:hidden")}
          />
          <LanguageSelect locale={locale} page={page} compact className="hidden sm:flex" />
          {signedIn ? (
            <Link to="/" className={siteButtonClass("ink", "sm")}>
              <span className="sr-only sm:not-sr-only">{nav.openDashboard}</span>
              <ArrowRight aria-hidden="true" />
            </Link>
          ) : (
            <a
              href={loginUrl()}
              onClick={() => trackEvent("login_started", { source: "site_header", page, locale })}
              className={siteButtonClass("ink", "sm")}
            >
              <DiscordIcon />
              <span className="sr-only sm:not-sr-only">{nav.signIn}</span>
            </a>
          )}
          <button
            type="button"
            popoverTarget={menuId}
            className={siteButtonClass("line", "sm", "xl:hidden")}
          >
            <Menu aria-hidden="true" />
            <span className="max-[419px]:sr-only">{a11y.menuButton}</span>
          </button>
        </div>
      </div>

      {/* A client-side navigation can reuse this header while its native popover is still open. */}
      <nav
        key={`${locale}:${page}`}
        id={menuId}
        popover="auto"
        aria-label={a11y.primaryNav}
        className="site-menu xl:hidden"
      >
        <ul className="grid gap-1">{renderLinks("block py-3 text-base")}</ul>
        <CommunityLink
          locale={locale}
          source="site_menu"
          className={cn(NAV_LINK, "mt-1 flex items-center gap-2 py-3 text-base text-ink-muted")}
        />
        <div className="mt-3 border-t border-line pt-3 sm:hidden">
          <LanguageSelect locale={locale} page={page} />
        </div>
      </nav>
    </header>
  );
}

interface FooterLink {
  label: string;
  to?: string;
  href?: string;
}

/** Footer of the marketing pages: every public area, by what the reader came for. */
export function SiteFooter({ locale, page }: { locale: Locale; page: PublicPageKind }) {
  const { a11y, nav, footer } = translated(SITE_COPY, "site", locale).landing;
  const help = translated(SITE_COPY, "site", locale).help.nav;
  const groups: Array<{ title: string; links: FooterLink[] }> = [
    {
      title: footer.product,
      links: [
        { to: publicRoutePath(locale, "templates"), label: nav.templates },
        { to: publicRoutePath(locale, "pricing"), label: nav.pricing },
        { to: publicRoutePath(locale, "docs/blocks"), label: nav.blocks },
        { to: publicRoutePath(locale, "compare/botghost"), label: nav.compare },
      ],
    },
    {
      title: footer.resources,
      links: [
        { to: publicRoutePath(locale, "docs/getting-started"), label: help.docs },
        { to: publicRoutePath(locale, "help"), label: help.helpCenter },
        { to: publicRoutePath(locale, "tools"), label: nav.tools },
        { to: publicRoutePath(locale, "blog"), label: nav.blog },
        ...(latestRelease
          ? [
              {
                to: publicRoutePath(locale, blogTagPageKind("changelog")),
                label: sayIn(locale)("Release notes", "Notes de version"),
              },
            ]
          : []),
        ...(STATUS_PAGE_URL ? [{ href: STATUS_PAGE_URL, label: help.status }] : []),
      ],
    },
    {
      title: footer.legal,
      links: [
        { to: publicRoutePath(locale, "legal"), label: nav.legal },
        { to: publicRoutePath(locale, "privacy"), label: nav.privacy },
        { to: publicRoutePath(locale, "terms"), label: nav.terms },
      ],
    },
  ];
  const linkClass = "text-ink-muted transition-colors hover:text-ink hover:underline";

  return (
    <footer className="bg-surface-0">
      <div className="mx-auto w-full max-w-[88rem] px-4 pt-14 pb-10 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[minmax(0,1.5fr)_minmax(0,3fr)]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-muted">{footer.tagline}</p>
            <CommunityLink
              locale={locale}
              source="site_footer"
              className={siteButtonClass("line", "sm", "mt-5")}
            />
          </div>
          <nav aria-label={a11y.footerNav} className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {groups.map((group) => (
              <div key={group.title}>
                <p className="text-sm font-semibold text-ink">{group.title}</p>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {group.links.map((link) => (
                    <li key={link.label}>
                      {link.to ? (
                        <Link to={link.to} className={linkClass}>
                          {link.label}
                        </Link>
                      ) : (
                        <a href={link.href} rel="noopener" className={linkClass}>
                          {link.label}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="mt-12 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-t border-line-strong pt-5 text-[13px] text-ink-muted">
          <p>
            © {footer.copyright}. {footer.independence}
          </p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {SUPPORTED_LOCALES.map((code) => (
              <li key={code}>
                <Link
                  to={publicRoutePath(code, page)}
                  aria-current={code === locale ? "page" : undefined}
                  className={cn(
                    "transition-colors hover:text-ink",
                    code === locale && "font-semibold text-ink",
                  )}
                >
                  {LOCALE_META[code].label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
