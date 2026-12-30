import { type CSSProperties, type ReactNode, useEffect } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Link } from "react-router";
import type { FaqItem } from "../data/landingData.ts";
import type { LandingPlan } from "../data/plansCopy.ts";
import type { PublicPageKind } from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";
import { SITE_COPY } from "../data/siteCopy.ts";
import { loginUrl, trackEvent } from "../lib/analytics.ts";
import { cn, siteButtonClass } from "../lib/styles.ts";
import { SITE_THEME } from "../lib/useTheme.ts";
import { DiscordIcon } from "./DiscordIcon.tsx";
import { DocInline } from "./DocContent.tsx";
import { SiteFooter, SiteHeader, type SiteSectionId } from "./SiteChrome.tsx";
import { Tag } from "./Tag.tsx";
import { translated } from "../i18n/catalog.ts";

/** The width every marketing section lays its content out in. */
export const SITE_CONTAINER = "mx-auto w-full max-w-[76rem] px-5 sm:px-10";

export const SITE_HEADING =
  "font-display text-[32px] leading-[1.08] font-extrabold tracking-[-0.03em] text-balance text-ink sm:text-[48px]";

/** The colour of a section's block, and the classes that set its text on it. */
const TONES = {
  paper: { colour: "#ffffff", className: "site-paper" },
  indigo: { colour: "#4a46c4", className: "site-band" },
  green: { colour: "#17693a", className: "site-band" },
  orange: { colour: "#a8460c", className: "site-band" },
  blue: { colour: "#2355bd", className: "site-band" },
  pink: { colour: "#a82a69", className: "site-band" },
  slate: { colour: "#4b535d", className: "site-band" },
  ink: { colour: "#151713", className: "site-band" },
  spark: { colour: "#c6f135", className: "site-spark" },
} as const;

export type SiteTone = keyof typeof TONES;

export interface SiteBlockProps {
  tone?: SiteTone;
  /** The block it snaps under: its tab shows in this block's notch. */
  above?: SiteTone;
  id?: string;
  labelledBy?: string;
  label?: string;
  className?: string;
  children: ReactNode;
  /** Whether it only makes sense on screen: the page's Markdown leaves it out. */
  screenOnly?: boolean;
}

/** One section of a marketing page, drawn as a block of the page's stack. */
export function SiteBlock({
  tone = "paper",
  above = "paper",
  id,
  labelledBy,
  label,
  screenOnly = false,
  className,
  children,
}: SiteBlockProps) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      aria-label={label}
      data-markdown={screenOnly ? "skip" : undefined}
      className={cn(
        "site-block scroll-mt-20",
        above === tone && "site-seam",
        TONES[tone].className,
      )}
      style={
        {
          "--site-colour": TONES[tone].colour,
          "--site-above": TONES[above].colour,
        } as CSSProperties
      }
    >
      <div className={cn(SITE_CONTAINER, "py-16 sm:py-24", className)}>{children}</div>
    </section>
  );
}

const LIGHT_BROWSER_CHROME = "#f3f4ee";

/** Header, stacked sections and footer of a marketing page. */
export function PublicLayout({
  locale,
  page,
  signedIn,
  section,
  children,
}: {
  locale: Locale;
  page: PublicPageKind;
  signedIn: boolean;
  section?: SiteSectionId;
  children: ReactNode;
}) {
  // The document's colour is the app's, which is dark: the light pages set theirs while shown.
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      return;
    }
    const previous = meta.content;
    meta.content = LIGHT_BROWSER_CHROME;
    return () => {
      meta.content = previous;
    };
  }, []);

  return (
    <div
      data-theme={SITE_THEME}
      className="site flex min-h-screen flex-col font-sans text-[16px] text-ink"
    >
      <SiteHeader locale={locale} page={page} signedIn={signedIn} section={section} />
      <main className="site-stack flex-1">{children}</main>
      <SiteFooter locale={locale} page={page} />
    </div>
  );
}

/** The visible trail matching the page's `BreadcrumbList`. The last item is the page itself. */
export function Breadcrumbs({
  locale,
  items,
}: {
  locale: Locale;
  items: Array<{ label: string; to?: string }>;
}) {
  return (
    <nav
      aria-label={translated(SITE_COPY, "site", locale).landing.nav.breadcrumb}
      className="text-sm text-ink-muted"
    >
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, index) => (
          <li key={item.label} className="flex items-center gap-1.5">
            {index > 0 && (
              <span aria-hidden="true" className="text-ink-faint">
                /
              </span>
            )}
            {item.to ? (
              <Link to={item.to} className="underline-offset-4 hover:text-ink hover:underline">
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className="font-medium text-ink">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The page's opening block: where it sits, the one `<h1>` and an introduction. */
export function PublicHero({
  tone,
  title,
  subtitle,
  before,
  aside,
  children,
}: {
  tone: SiteTone;
  title: string;
  subtitle?: ReactNode;
  /** Above the title, such as the breadcrumbs. */
  before?: ReactNode;
  /** Beside the title on a wide screen. */
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <SiteBlock tone={tone} above={tone} labelledBy="main-heading" className="pt-8! sm:pt-10!">
      {before}
      <div
        className={cn(
          "mt-10 sm:mt-14",
          Boolean(aside) &&
            "grid items-end gap-10 grid-cols-1 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]",
        )}
      >
        <div>
          <h1
            id="main-heading"
            tabIndex={-1}
            className="max-w-4xl font-display text-[40px] leading-[0.98] font-extrabold tracking-[-0.04em] text-balance text-ink sm:text-[68px]"
          >
            {title}
          </h1>
          {subtitle && (
            <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-pretty text-ink-muted sm:text-lg">
              {subtitle}
            </p>
          )}
          {children}
        </div>
        {aside}
      </div>
    </SiteBlock>
  );
}

/** Sign in with Discord, or open the dashboard once signed in. */
export function AuthLink({
  signedIn,
  label,
  className,
  source = "public_site",
}: {
  signedIn: boolean;
  label: string;
  className: string;
  /** Where the visitor clicked, for the sign-in funnel. */
  source?: string;
}) {
  if (signedIn) {
    return (
      <Link to="/" className={className}>
        {label}
        <ArrowRight aria-hidden="true" />
      </Link>
    );
  }
  return (
    <a
      href={loginUrl()}
      onClick={() => trackEvent("login_started", { source })}
      className={className}
    >
      <DiscordIcon />
      {label}
    </a>
  );
}

/** The plan cards of the landing and the pricing page. */
export function PlanCards({
  plans,
  action,
}: {
  plans: LandingPlan[];
  action: (className: string, label: string) => ReactNode;
}) {
  return (
    <div className="-mb-4 grid grid-cols-1 gap-x-4 md:grid-cols-2 xl:grid-cols-[1fr_1.12fr_1fr_1fr]">
      {plans.map((plan) => (
        <article
          key={plan.name}
          className={cn(
            // Its six parts share the rows of the cards beside it: prices, lists and buttons line up.
            "row-span-6 mb-4 grid grid-cols-1 grid-rows-subgrid rounded-2xl p-6 sm:p-7",
            plan.featured ? "site-band bg-[#4a46c4]" : "bg-surface-1",
          )}
        >
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2 self-start">
            <h3 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
              {plan.name}
            </h3>
            {plan.badge && <Tag tone={plan.featured ? "accent" : "outline"}>{plan.badge}</Tag>}
          </div>
          <p className="mt-6 font-display text-5xl font-extrabold tracking-[-0.04em] text-ink">
            {plan.price}
          </p>
          <p className="mt-1.5 text-sm text-ink-muted">{plan.period}</p>
          <p className="mt-4 text-[15px] leading-relaxed text-ink">{plan.description}</p>
          <ul className="mt-6 space-y-3 border-t border-line pt-6 text-sm leading-snug text-ink">
            {plan.features.map((feature) => (
              <li key={feature} className="flex items-start gap-2.5">
                <Check className="size-4 shrink-0 text-spark-ink" aria-hidden="true" />
                <span className="min-w-0">{feature}</span>
              </li>
            ))}
          </ul>
          {action(
            siteButtonClass(
              plan.featured ? "spark" : "line",
              "lg",
              "mt-8 w-full px-3! text-sm! [&_svg]:hidden",
            ),
            plan.cta,
          )}
        </article>
      ))}
    </div>
  );
}

/** Questions that open on click. Their text may use the docs' inline syntax. */
export function FaqList({ items, locale }: { items: FaqItem[]; locale: Locale }) {
  return (
    <div className="faq-accordion border-t-2 border-ink">
      {items.map((item) => (
        <details key={item.question} className="faq-item border-b border-line-strong">
          <summary className="faq-summary py-5 text-left text-[17px] leading-6 font-semibold text-ink">
            <span>
              <DocInline text={item.question} locale={locale} />
            </span>
          </summary>
          <div className="faq-content max-w-[65ch] pb-6 pl-7 text-[15px] leading-relaxed text-ink-muted">
            <p>
              <DocInline text={item.answer} locale={locale} />
            </p>
          </div>
        </details>
      ))}
    </div>
  );
}

/** A comparison table that scrolls sideways on a narrow screen, or stacks its rows there. */
export function SiteTable({
  caption,
  stacked = false,
  children,
}: {
  caption: string;
  /** For a topic and two answers per row: nothing is left to scroll to. */
  stacked?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="relative overflow-x-auto rounded-2xl border border-line-strong">
      <table
        className={cn(
          "w-full min-w-[640px] border-collapse text-left text-[15px]",
          stacked && "site-table-stacked",
        )}
      >
        <caption className="visually-hidden">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

/** The lime block that closes every marketing page: one sentence, one action. */
export function PublicCta({
  title,
  subtitle,
  above = "paper",
  children,
}: {
  title: string;
  subtitle: string;
  above?: SiteTone;
  /** The primary action, then an optional secondary one. */
  children: ReactNode;
}) {
  return (
    <SiteBlock tone="spark" above={above}>
      <h2 className="max-w-3xl font-display text-[38px] leading-[1.06] font-extrabold tracking-[-0.04em] text-balance text-ink sm:text-[64px]">
        {title}
      </h2>
      <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-ink-muted sm:text-lg">
        {subtitle}
      </p>
      <div className="mt-9 flex flex-wrap gap-3">{children}</div>
    </SiteBlock>
  );
}
