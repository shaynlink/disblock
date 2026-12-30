import { latestRelease } from "../data/releasePosts.ts";
import { ReleaseBell } from "./ReleaseBell.tsx";
import { sayIn } from "../lib/say.ts";
import { useId, useOptimistic, useTransition } from "react";
import { ArrowRight, ChevronDown, Globe } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { loginUrl, trackEvent } from "../lib/analytics.ts";
import { type PublicPageKind, blogTagPageKind, publicRoutePath } from "../data/publicRoutes.ts";
import { LOCALE_META, type Locale, SUPPORTED_LOCALES, isLocale } from "../i18n/locales.ts";
import { SITE_COPY } from "../data/siteCopy.ts";
import { STATUS_PAGE_URL } from "../data/supportLinks.ts";
import { appButtonClass, cn } from "../lib/styles.ts";
import { CommunityLink } from "./CommunityLink.tsx";
import { DiscordIcon } from "./DiscordIcon.tsx";
import { Logo } from "./Logo.tsx";
import { translated } from "../i18n/catalog.ts";

/** Language picker of the public pages: switching keeps the reader on the same page. */
export function LanguageSelect({
  locale,
  page,
  className,
  compact = false,
}: {
  locale: Locale;
  page: PublicPageKind;
  className?: string;
  compact?: boolean;
}) {
  const navigate = useNavigate();
  const selectId = useId();
  const [, startTransition] = useTransition();
  // The language picked, shown while its texts load and the page is still in the previous one.
  const [shown, setShown] = useOptimistic(locale);

  const onChange = (nextValue: string) => {
    if (!isLocale(nextValue) || nextValue === shown) {
      return;
    }
    startTransition(async () => {
      setShown(nextValue);
      await navigate(publicRoutePath(nextValue, page));
    });
  };

  return (
    <div
      className={cn(
        "relative flex items-center h-8 gap-2 rounded-md border border-line bg-surface-1 px-2.5 text-xs font-medium text-ink transition-colors hover:border-line-strong focus-within:outline-2 focus-within:outline-focus",
        className,
      )}
    >
      <label htmlFor={selectId} className="visually-hidden">
        {translated(SITE_COPY, "site", locale).landing.a11y.languageLabel}
      </label>
      <Globe className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
      <span aria-hidden="true" className="flex-1 whitespace-nowrap">
        {compact ? LOCALE_META[shown].shortLabel : LOCALE_META[shown].label}
      </span>
      <ChevronDown className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
      <select
        id={selectId}
        value={shown}
        onChange={(event) => onChange(event.target.value)}
        title={LOCALE_META[shown].label}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      >
        {SUPPORTED_LOCALES.map((code) => (
          <option key={code} value={code}>
            {LOCALE_META[code].label}
          </option>
        ))}
      </select>
    </div>
  );
}

const HEADER_LINK =
  "rounded-md px-3 py-2 text-[13px] leading-[18px] font-medium transition-colors hover:bg-surface-2 hover:text-ink";

export type PublicSection = "pricing" | "templates" | "tools" | "blog" | "help" | "docs";

/** Header of the public pages other than the landing. */
export function PublicSiteHeader({
  locale,
  page,
  signedIn,
  section,
}: {
  locale: Locale;
  page: PublicPageKind;
  signedIn: boolean;
  /** Which area the page belongs to, for the current-page marker; none for the comparison. */
  section?: PublicSection;
}) {
  const help = translated(SITE_COPY, "site", locale).help;
  const landing = translated(SITE_COPY, "site", locale).landing;
  const links: Array<{ id: PublicSection; to: string; label: string }> = [
    { id: "pricing", to: publicRoutePath(locale, "pricing"), label: landing.nav.pricing },
    { id: "templates", to: publicRoutePath(locale, "templates"), label: landing.nav.templates },
    { id: "tools", to: publicRoutePath(locale, "tools"), label: landing.nav.tools },
    { id: "blog", to: publicRoutePath(locale, "blog"), label: landing.nav.blog },
    { id: "help", to: publicRoutePath(locale, "help"), label: help.nav.helpCenter },
    { id: "docs", to: publicRoutePath(locale, "docs/getting-started"), label: help.nav.docs },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface-0/85 backdrop-blur-md">
      <a href="#main-heading" className="skip-link visually-hidden">
        {landing.a11y.skipToContent}
      </a>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link to={publicRoutePath(locale, "landing")} className="shrink-0 rounded-md">
            <Logo />
          </Link>
          <span aria-hidden="true" className="hidden h-5 w-px bg-line-strong lg:block" />
          <nav aria-label={landing.a11y.primaryNav} className="hidden items-center lg:flex">
            {links.map((link) => (
              <Link
                key={link.id}
                to={link.to}
                aria-current={section === link.id ? "page" : undefined}
                className={cn(HEADER_LINK, section === link.id ? "text-ink" : "text-ink-muted")}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <ReleaseBell locale={locale} className="max-lg:hidden" />
          <CommunityLink
            locale={locale}
            source="public_header"
            label="icon"
            className={appButtonClass("ghost", "icon", "size-8 max-lg:hidden")}
          />
          <LanguageSelect locale={locale} page={page} compact />
          {signedIn ? (
            <Link to="/" className={appButtonClass("default", "sm")}>
              <span className="sr-only md:not-sr-only">{help.nav.openDashboard}</span>
              <ArrowRight aria-hidden="true" />
            </Link>
          ) : (
            <a
              href={loginUrl()}
              onClick={() => trackEvent("login_started", { source: "public_chrome", page })}
              className={appButtonClass("default", "sm")}
            >
              <DiscordIcon />
              <span className="sr-only md:not-sr-only">{help.nav.signIn}</span>
            </a>
          )}
        </div>
      </div>
      <nav
        aria-label={landing.a11y.primaryNav}
        className="flex gap-1 overflow-x-auto border-t border-line px-2 py-1.5 lg:hidden"
      >
        <ReleaseBell locale={locale} />
        {links.map((link) => (
          <Link
            key={link.id}
            to={link.to}
            aria-current={section === link.id ? "page" : undefined}
            className={cn(
              HEADER_LINK,
              "shrink-0 whitespace-nowrap",
              section === link.id ? "bg-surface-2 text-ink" : "text-ink-muted",
            )}
          >
            {link.label}
          </Link>
        ))}
        <CommunityLink
          locale={locale}
          source="public_menu"
          className={cn(
            HEADER_LINK,
            "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-ink-muted",
          )}
        />
      </nav>
    </header>
  );
}

/** Footer of the public pages other than the landing. */
export function PublicSiteFooter({ locale, page }: { locale: Locale; page: PublicPageKind }) {
  const help = translated(SITE_COPY, "site", locale).help;
  const landing = translated(SITE_COPY, "site", locale).landing;
  const links = [
    { to: publicRoutePath(locale, "landing"), label: help.nav.backToHome },
    { to: publicRoutePath(locale, "pricing"), label: landing.nav.pricing },
    { to: publicRoutePath(locale, "templates"), label: landing.nav.templates },
    { to: publicRoutePath(locale, "compare/botghost"), label: landing.nav.compare },
    { to: publicRoutePath(locale, "tools"), label: landing.nav.tools },
    { to: publicRoutePath(locale, "blog"), label: landing.nav.blog },
    ...(latestRelease
      ? [
          {
            to: publicRoutePath(locale, blogTagPageKind("changelog")),
            label: sayIn(locale)("Release notes", "Notes de version"),
          },
        ]
      : []),
    { to: publicRoutePath(locale, "help"), label: help.nav.helpCenter },
    { to: publicRoutePath(locale, "docs/getting-started"), label: help.nav.docs },
    { to: publicRoutePath(locale, "legal"), label: landing.nav.legal },
    { to: publicRoutePath(locale, "privacy"), label: landing.nav.privacy },
    { to: publicRoutePath(locale, "terms"), label: landing.nav.terms },
  ];
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div>
          <Logo size={24} />
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-ink-muted">
            {landing.footer.tagline}
          </p>
          <CommunityLink
            locale={locale}
            source="public_footer"
            className={appButtonClass("outline", "default", "mt-4")}
          />
        </div>
        <nav aria-label={landing.a11y.footerNav}>
          <ul className="grid grid-cols-2 gap-x-10 gap-y-2.5 text-sm wrap-anywhere sm:grid-cols-3">
            {links.map((link) => (
              <li key={link.to}>
                <Link to={link.to} className="text-ink-muted transition-colors hover:text-ink">
                  {link.label}
                </Link>
              </li>
            ))}
            {STATUS_PAGE_URL && (
              <li>
                <a
                  href={STATUS_PAGE_URL}
                  rel="noopener"
                  className="text-ink-muted transition-colors hover:text-ink"
                >
                  {help.nav.status}
                </a>
              </li>
            )}
          </ul>
        </nav>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 text-xs text-ink-faint sm:px-6">
          <p>© {landing.footer.copyright}</p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
            {SUPPORTED_LOCALES.map((code) => (
              <li key={code}>
                <Link
                  to={publicRoutePath(code, page)}
                  aria-current={code === locale ? "page" : undefined}
                  className={cn(
                    "transition-colors hover:text-ink",
                    code === locale ? "font-semibold text-ink" : "text-ink-muted",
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
