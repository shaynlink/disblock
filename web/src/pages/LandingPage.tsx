import { type CSSProperties, type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  AtSign,
  Check,
  Filter,
  Globe,
  KeyRound,
  Menu,
  Plus,
  X,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router";
import { LOGIN_URL } from "../api.ts";
import { DiscordIcon } from "../components/DiscordIcon.tsx";
import { LandingShowcase, SoloBlock } from "../components/LandingVisuals.tsx";
import { Logo } from "../components/Logo.tsx";
import { Tag } from "../components/ui.tsx";
import { HELP_COPY } from "../data/docsData.ts";
import {
  LANDING_COPY,
  LOCALE_META,
  type Locale,
  SUPPORTED_LOCALES,
  isLocale,
  publicRoutePath,
} from "../data/landingData.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { appButtonClass, cn } from "../lib/styles.ts";
import { DEFAULT_THEME } from "../lib/useTheme.ts";

export interface LandingPageProps {
  locale: Locale;
  signedIn?: boolean;
  onOpenDashboard?: () => void;
}

const NAV_LINK =
  "nav-link rounded-md px-3 py-2 text-[13px] leading-[18px] font-medium text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink";

const HERO_CTA = "h-11 text-[15px] [&_svg]:size-[18px]";

const SECURITY_ICONS = [KeyRound, Filter, AtSign, Activity];

const STEP_COLOURS = ["var(--block-trigger)", "var(--block-option)", "var(--block-action)"];

function SectionHeading({
  eyebrow,
  title,
  subtitle,
  id,
  align = "start",
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  id?: string;
  align?: "start" | "center";
}) {
  return (
    <div className={cn("max-w-2xl", align === "center" && "mx-auto text-center")}>
      <p className="text-xs font-semibold tracking-[0.12em] text-spark-ink uppercase">{eyebrow}</p>
      <h2
        id={id}
        className="mt-3 font-display text-[30px] leading-[1.1] font-bold tracking-[-0.025em] text-balance text-ink sm:text-[40px]"
      >
        {title}
      </h2>
      {subtitle && (
        <p className="mt-4 text-base leading-relaxed text-pretty text-ink-muted sm:text-[17px]">
          {subtitle}
        </p>
      )}
    </div>
  );
}

/** Decorative block stack for the closing call to action: shapes only, no words. */
function DecorativeStack() {
  const rows: Array<{ colour: string; fields: number[] }> = [
    { colour: "var(--block-trigger)", fields: [56, 88] },
    { colour: "var(--block-variable)", fields: [72] },
    { colour: "var(--block-action)", fields: [40, 104] },
  ];
  return (
    <div aria-hidden="true" className="hidden lg:block">
      {rows.map((row, index) => (
        <SoloBlock
          key={row.colour}
          colour={row.colour}
          above={index === 0 ? "var(--spark)" : (rows[index - 1]?.colour ?? "var(--spark)")}
        >
          {row.fields.map((width) => (
            <span
              key={width}
              className="lb-field"
              style={{ inlineSize: `${width}px` } as CSSProperties}
            />
          ))}
        </SoloBlock>
      ))}
    </div>
  );
}

export function LandingPage({ locale, signedIn = false, onOpenDashboard }: LandingPageProps) {
  const copy = LANDING_COPY[locale];
  const navigate = useNavigate();
  const location = useLocation();
  const menuId = useId();
  const langSelectId = useId();

  const headerRef = useRef<HTMLElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const [isWide, setIsWide] = useState(false);
  const cancelled = new URLSearchParams(location.search).get("login") === "cancelled";

  useEffect(() => {
    syncDocumentSeo(locale, "landing");
  }, [locale]);

  useEffect(() => {
    const header = headerRef.current;
    const inner = innerRef.current;
    const menu = menuRef.current;
    if (!header || !inner || !menu) {
      return;
    }

    let rafId = 0;
    let lastWidth = header.clientWidth;

    const measureLayout = (force: boolean) => {
      const currentWidth = header.clientWidth;
      const currentlyWide = header.classList.contains("is-wide");
      if (!force && !currentlyWide && currentWidth <= lastWidth) {
        lastWidth = currentWidth;
        return;
      }
      lastWidth = currentWidth;

      const wasOpen = !currentlyWide && menu.matches(":popover-open");
      if (wasOpen) {
        menu.hidePopover();
      }

      header.classList.add("is-measuring", "is-wide");
      menu.removeAttribute("popover");
      const fits = inner.scrollWidth <= inner.clientWidth;

      if (fits) {
        setIsWide(true);
      } else {
        header.classList.remove("is-wide");
        menu.setAttribute("popover", "auto");
        setIsWide(false);
        if (wasOpen) {
          try {
            menu.showPopover();
          } catch {
            // Ignore if browser cannot reopen popover during rapid resize.
          }
        }
      }

      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        header.classList.remove("is-measuring");
      });
    };

    measureLayout(true);

    const observer = new ResizeObserver(() => measureLayout(false));
    observer.observe(header);
    observer.observe(menu);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [locale, signedIn]);

  const closePopoverIfOpen = () => {
    const menu = menuRef.current;
    if (!isWide && menu && menu.matches(":popover-open")) {
      menu.hidePopover();
    }
  };

  const onLocaleChange = (nextValue: string) => {
    if (!isLocale(nextValue) || nextValue === locale) {
      return;
    }
    closePopoverIfOpen();
    void navigate(LOCALE_META[nextValue].routePath);
  };

  const renderPrimaryAuthAction = (className: string, label: ReactNode) => {
    if (signedIn) {
      return onOpenDashboard ? (
        <button type="button" onClick={onOpenDashboard} className={className}>
          {copy.nav.openDashboard}
          <ArrowRight aria-hidden="true" />
        </button>
      ) : (
        <Link to="/" className={className}>
          {copy.nav.openDashboard}
          <ArrowRight aria-hidden="true" />
        </Link>
      );
    }

    return (
      <a href={LOGIN_URL} className={className}>
        <DiscordIcon />
        {label}
      </a>
    );
  };

  const anchorLinks = [
    { href: "#how-it-works", label: copy.nav.howItWorks },
    { href: "#blocks", label: copy.nav.blocks },
    { href: "#pricing", label: copy.nav.pricing },
    { href: "#faq", label: copy.nav.faq },
  ];
  const resourceLinks = [
    { to: publicRoutePath(locale, "help"), label: HELP_COPY[locale].nav.helpCenter },
    { to: publicRoutePath(locale, "docs/getting-started"), label: HELP_COPY[locale].nav.docs },
  ];
  const legalLinks = [
    { to: publicRoutePath(locale, "legal"), label: copy.nav.legal },
    { to: publicRoutePath(locale, "privacy"), label: copy.nav.privacy },
    { to: publicRoutePath(locale, "terms"), label: copy.nav.terms },
  ];

  return (
    <div data-theme={DEFAULT_THEME} className="min-h-screen bg-surface-0 font-sans text-ink">
      <header
        ref={headerRef}
        className={cn(
          "site-header sticky top-0 z-40 border-b border-line bg-surface-0/85 backdrop-blur-md",
          isWide && "is-wide",
        )}
      >
        <a href="#main-heading" className="skip-link visually-hidden">
          {copy.a11y.skipToContent}
        </a>

        <div
          ref={innerRef}
          className="header-inner mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6"
        >
          <Link to={LOCALE_META[locale].routePath} className="rounded-md">
            <Logo />
          </Link>

          <nav className="site-nav flex items-center" aria-label={copy.a11y.primaryNav}>
            <button
              type="button"
              className={appButtonClass("outline", "sm", "menu-button")}
              popoverTarget={menuId}
              popoverTargetAction="toggle"
              aria-controls={menuId}
            >
              <Menu aria-hidden="true" />
              <span>{copy.a11y.menuButton}</span>
            </button>

            <ul
              id={menuId}
              ref={menuRef}
              {...(isWide ? {} : ({ popover: "auto" } as Record<string, string>))}
              className="site-menu"
            >
              {anchorLinks.map((link) => (
                <li key={link.href}>
                  <a href={link.href} onClick={closePopoverIfOpen} className={NAV_LINK}>
                    {link.label}
                  </a>
                </li>
              ))}
              <li>
                <Link
                  to={publicRoutePath(locale, "help")}
                  onClick={closePopoverIfOpen}
                  className={NAV_LINK}
                >
                  {HELP_COPY[locale].nav.helpCenter}
                </Link>
              </li>

              <li className="flex items-center">
                <label htmlFor={langSelectId} className="visually-hidden">
                  {copy.a11y.languageLabel}
                </label>
                <div className="relative flex w-full items-center">
                  <Globe
                    className="pointer-events-none absolute left-2.5 size-3.5 text-ink-muted"
                    aria-hidden="true"
                  />
                  <select
                    id={langSelectId}
                    value={locale}
                    onChange={(event) => onLocaleChange(event.target.value)}
                    className="h-8 w-full cursor-pointer rounded-md border border-line bg-surface-1 pr-3 pl-8 text-xs font-medium text-ink transition-colors hover:border-line-strong"
                  >
                    {SUPPORTED_LOCALES.map((code) => (
                      <option key={code} value={code}>
                        {LOCALE_META[code].label}
                      </option>
                    ))}
                  </select>
                </div>
              </li>

              <li className="md:ml-2">
                {renderPrimaryAuthAction(
                  appButtonClass("default", "sm", "w-full md:w-auto"),
                  copy.nav.signIn,
                )}
              </li>
            </ul>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative isolate overflow-hidden border-b border-line">
          <div
            aria-hidden="true"
            className="lb-canvas absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_70%_60%_at_50%_0%,black,transparent)]"
          />
          <div
            aria-hidden="true"
            className="absolute top-[-18rem] left-1/2 -z-10 size-[40rem] -translate-x-1/2 rounded-full bg-spark/15 blur-[120px]"
          />

          <div className="mx-auto max-w-6xl px-4 pt-16 pb-16 sm:px-6 sm:pt-24 sm:pb-24">
            <div className="mx-auto max-w-3xl text-center">
              <p className="inline-flex h-7 items-center gap-2 rounded-full border border-line-strong bg-surface-1 px-3 text-xs font-medium text-ink">
                <span className="size-1.5 rounded-full bg-status-online" aria-hidden="true" />
                {copy.hero.badge}
              </p>

              <h1
                id="main-heading"
                tabIndex={-1}
                className="mt-6 font-display text-[40px] leading-[1.02] font-bold tracking-[-0.035em] text-balance text-ink sm:text-[64px]"
              >
                {copy.hero.title}
              </h1>

              <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-pretty text-ink-muted sm:text-lg">
                {copy.hero.subtitle}
              </p>

              <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
                {renderPrimaryAuthAction(
                  appButtonClass("default", "lg", HERO_CTA),
                  copy.hero.primaryCta,
                )}
                <a href="#how-it-works" className={appButtonClass("outline", "lg", HERO_CTA)}>
                  {copy.hero.secondaryCta}
                  <ArrowRight aria-hidden="true" />
                </a>
              </div>

              {cancelled && (
                <p
                  role="status"
                  className="mx-auto mt-5 inline-flex items-center gap-2 rounded-md bg-warning-soft px-3.5 py-2 text-sm text-ink"
                >
                  <X className="size-4 shrink-0 text-warning" aria-hidden="true" />
                  <span>{copy.hero.cancelledNotice}</span>
                </p>
              )}

              <ul className="mt-9 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] text-ink-muted">
                {copy.hero.trustPoints.map((point) => (
                  <li key={point} className="inline-flex items-center gap-1.5">
                    <Check className="size-4 text-spark-ink" aria-hidden="true" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-14 sm:mt-16">
              <LandingShowcase copy={copy.showcase} />
            </div>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-20 py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionHeading
              eyebrow={copy.howItWorks.eyebrow}
              title={copy.howItWorks.title}
              subtitle={copy.howItWorks.subtitle}
            />

            <ol className="relative mt-14 grid gap-5 md:grid-cols-3">
              <span
                aria-hidden="true"
                className="absolute top-[22px] right-[16%] left-[16%] hidden border-t border-dashed border-line-strong md:block"
              />
              {copy.howItWorks.steps.map((step, index) => (
                <li
                  key={step.number}
                  className="relative rounded-xl border border-line bg-surface-1 p-6"
                >
                  <SoloBlock
                    colour={STEP_COLOURS[index] ?? "var(--block-flow)"}
                    above="var(--surface-1)"
                  >
                    <span className="font-mono text-[13px]">{step.number}</span>
                  </SoloBlock>
                  <h3 className="mt-6 font-display text-xl leading-7 font-semibold tracking-[-0.01em] text-ink">
                    {step.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
                    {step.description}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="blocks" className="scroll-mt-20 border-t border-line py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionHeading
              eyebrow={copy.capabilities.eyebrow}
              title={copy.capabilities.title}
              subtitle={copy.capabilities.subtitle}
            />

            <div className="mt-14 grid gap-5 md:grid-cols-2">
              {copy.capabilities.items.map((item) => (
                <article
                  key={item.category}
                  className="flex flex-col rounded-xl border border-line bg-surface-1 p-6 sm:p-7"
                >
                  <SoloBlock colour={item.color} above="var(--surface-1)">
                    {item.category}
                  </SoloBlock>
                  <h3 className="mt-6 font-display text-xl leading-7 font-semibold tracking-[-0.01em] text-ink">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
                    {item.description}
                  </p>
                  <ul className="mt-6 flex flex-wrap gap-2">
                    {item.tags.map((tag) => (
                      <li
                        key={tag}
                        className="rounded-full px-2.5 py-1 font-mono text-[11px] leading-4 font-medium text-white shadow-base"
                        style={{ backgroundColor: item.color }}
                      >
                        {tag}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="border-y border-line bg-surface-1 py-20 sm:py-28">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
            <SectionHeading
              eyebrow={copy.security.eyebrow}
              title={copy.security.title}
              subtitle={copy.security.subtitle}
            />
            <ul className="grid gap-x-8 gap-y-10 sm:grid-cols-2">
              {copy.security.items.map((item, index) => {
                const Icon = SECURITY_ICONS[index % SECURITY_ICONS.length] ?? KeyRound;
                return (
                  <li key={item.title}>
                    <span className="flex size-10 items-center justify-center rounded-md border border-line-strong bg-surface-2 text-spark-ink shadow-raise">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-base font-semibold text-ink">{item.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                      {item.description}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section id="pricing" className="scroll-mt-20 py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionHeading
              eyebrow={copy.pricing.eyebrow}
              title={copy.pricing.title}
              subtitle={copy.pricing.subtitle}
              align="center"
            />

            <div className="mx-auto mt-14 grid max-w-4xl gap-5 md:grid-cols-2">
              <article className="flex flex-col rounded-xl border border-spark-edge bg-surface-1 p-7 shadow-[0_0_0_1px_var(--spark-edge),var(--elev-float)] sm:p-8">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-semibold text-ink">
                    {copy.pricing.freePlan.name}
                  </h3>
                  <Tag tone="accent">{copy.pricing.freePlan.badge}</Tag>
                </div>
                <p className="mt-5 flex items-baseline gap-2">
                  <span className="font-display text-5xl font-bold tracking-[-0.03em] text-ink">
                    {copy.pricing.freePlan.price}
                  </span>
                  <span className="text-sm text-ink-muted">{copy.pricing.freePlan.period}</span>
                </p>
                <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                  {copy.pricing.freePlan.description}
                </p>
                <ul className="mt-7 flex-1 space-y-3 text-sm text-ink">
                  {copy.pricing.freePlan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-spark-ink" aria-hidden="true" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
                {renderPrimaryAuthAction(
                  appButtonClass("default", "lg", "mt-8 w-full"),
                  copy.pricing.freePlan.cta,
                )}
              </article>

              <article className="flex flex-col rounded-xl border border-line bg-surface-1 p-7 sm:p-8">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-semibold text-ink">
                    {copy.pricing.proPlan.name}
                  </h3>
                  <Tag tone="outline">{copy.pricing.proPlan.badge}</Tag>
                </div>
                <p className="mt-5 flex items-baseline gap-2">
                  <span className="font-display text-5xl font-bold tracking-[-0.03em] text-ink">
                    {copy.pricing.proPlan.price}
                  </span>
                  <span className="text-sm text-ink-muted">{copy.pricing.proPlan.period}</span>
                </p>
                <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                  {copy.pricing.proPlan.description}
                </p>
                <ul className="mt-7 flex-1 space-y-3 text-sm text-ink-muted">
                  {copy.pricing.proPlan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5">
                      <Plus className="mt-0.5 size-4 shrink-0 text-ink-faint" aria-hidden="true" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
                {renderPrimaryAuthAction(
                  appButtonClass("outline", "lg", "mt-8 w-full"),
                  copy.pricing.proPlan.cta,
                )}
              </article>
            </div>
          </div>
        </section>

        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="scroll-mt-20 border-t border-line py-20 sm:py-28"
        >
          <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
            <SectionHeading eyebrow={copy.faq.eyebrow} title={copy.faq.title} id="faq-heading" />
            <div className="faq-accordion border-t border-line">
              {copy.faq.items.map((item) => (
                <details key={item.question} className="faq-item border-b border-line">
                  <summary className="faq-summary py-5 text-left text-[15px] leading-6 font-semibold text-ink">
                    <span>{item.question}</span>
                  </summary>
                  <div className="faq-content pb-5 pl-7 text-sm leading-relaxed text-ink-muted">
                    <p>{item.answer}</p>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="px-4 pb-20 sm:px-6 sm:pb-28">
          <div className="mx-auto grid max-w-6xl items-center gap-10 overflow-hidden rounded-2xl bg-spark px-7 py-12 text-on-spark sm:px-12 sm:py-16 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div className="max-w-2xl">
              <h2 className="font-display text-[30px] leading-[1.08] font-bold tracking-[-0.03em] text-balance sm:text-[44px]">
                {copy.finalCta.title}
              </h2>
              <p className="mt-4 text-base leading-relaxed text-on-spark/80 sm:text-[17px]">
                {copy.finalCta.subtitle}
              </p>
              <div className="mt-8">
                {renderPrimaryAuthAction(
                  cn(
                    appButtonClass("default", "lg", HERO_CTA),
                    "border-[#151713]! bg-[#151713]! text-white! shadow-none! hover:bg-[#252822]!",
                  ),
                  copy.finalCta.cta,
                )}
              </div>
            </div>
            <DecorativeStack />
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-ink-muted">
              {copy.footer.tagline}
            </p>
          </div>

          <nav aria-label={copy.a11y.footerNav} className="contents">
            <ul className="space-y-2.5 text-sm">
              {anchorLinks.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="text-ink-muted transition-colors hover:text-ink">
                    {link.label}
                  </a>
                </li>
              ))}
              {resourceLinks.map((link) => (
                <li key={link.to}>
                  <Link to={link.to} className="text-ink-muted transition-colors hover:text-ink">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
            <ul className="space-y-2.5 text-sm">
              {legalLinks.map((link) => (
                <li key={link.to}>
                  <Link to={link.to} className="text-ink-muted transition-colors hover:text-ink">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
            <ul className="space-y-2.5 text-sm">
              {SUPPORTED_LOCALES.map((code) => (
                <li key={code}>
                  <Link
                    to={publicRoutePath(code, "landing")}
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
          </nav>
        </div>
        <div className="border-t border-line">
          <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-ink-faint sm:px-6">
            © {copy.footer.copyright}
          </p>
        </div>
      </footer>
    </div>
  );
}
