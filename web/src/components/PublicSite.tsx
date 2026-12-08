import type { ReactNode } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Link } from "react-router";
import { loginUrl, trackEvent } from "../lib/analytics.ts";
import type { FaqItem } from "../data/landingData.ts";
import { SITE_COPY } from "../data/siteCopy.ts";
import { type LandingPlan } from "../data/plansCopy.ts";
import { type Locale, type PublicPageKind } from "../data/publicRoutes.ts";
import { appButtonClass, cn } from "../lib/styles.ts";
import { DEFAULT_THEME } from "../lib/useTheme.ts";
import { DiscordIcon } from "./DiscordIcon.tsx";
import { PublicSiteFooter, PublicSiteHeader, type PublicSection } from "./PublicChrome.tsx";
import { Tag } from "./Tag.tsx";

/** Header, main landmark and footer of a public page. */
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
  section?: PublicSection;
  children: ReactNode;
}) {
  return (
    <div
      data-theme={DEFAULT_THEME}
      className="flex min-h-screen flex-col bg-surface-0 font-sans text-ink"
    >
      <PublicSiteHeader locale={locale} page={page} signedIn={signedIn} section={section} />
      <main className="flex-1">{children}</main>
      <PublicSiteFooter locale={locale} page={page} />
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
    <nav aria-label={SITE_COPY[locale].landing.nav.breadcrumb} className="text-sm text-ink-muted">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, index) => (
          <li key={item.label} className="flex items-center gap-1.5">
            {index > 0 && (
              <span aria-hidden="true" className="text-ink-faint">
                /
              </span>
            )}
            {item.to ? (
              <Link to={item.to} className="transition-colors hover:text-ink">
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className="text-ink">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The page's title block: an eyebrow, the one `<h1>` and an introduction. */
export function PublicHero({
  eyebrow,
  title,
  subtitle,
  before,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  /** Above the eyebrow, such as the breadcrumbs. */
  before?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="relative isolate overflow-hidden border-b border-line">
      <div
        aria-hidden="true"
        className="lb-canvas absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_70%_70%_at_50%_0%,black,transparent)]"
      />
      <div className="mx-auto max-w-6xl px-4 pt-10 pb-14 sm:px-6 sm:pt-14 sm:pb-16">
        {before}
        <p className="mt-8 text-xs font-semibold tracking-[0.12em] text-spark-ink uppercase">
          {eyebrow}
        </p>
        <h1
          id="main-heading"
          tabIndex={-1}
          className="mt-3 max-w-3xl font-display text-[36px] leading-[1.06] font-bold tracking-[-0.035em] text-balance text-ink sm:text-[52px]"
        >
          {title}
        </h1>
        {subtitle && (
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-pretty text-ink-muted sm:text-[17px]">
            {subtitle}
          </p>
        )}
        {children}
      </div>
    </section>
  );
}

/** Sign in with Discord, or open the dashboard once signed in. */
export function AuthLink({
  signedIn,
  label,
  className,
}: {
  signedIn: boolean;
  label: string;
  className: string;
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
      onClick={() => trackEvent("login_started", { source: "public_site" })}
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
  headingLevel = "h3",
}: {
  plans: LandingPlan[];
  action: (className: string, label: string) => ReactNode;
  headingLevel?: "h2" | "h3";
}) {
  const Heading = headingLevel;
  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
      {plans.map((plan) => (
        <article
          key={plan.name}
          className={cn(
            "flex flex-col rounded-xl border bg-surface-1 p-6",
            plan.featured
              ? "border-spark-edge shadow-[0_0_0_1px_var(--spark-edge),var(--elev-float)]"
              : "border-line",
          )}
        >
          <div className="flex min-h-6 items-center justify-between gap-2">
            <Heading className="font-display text-xl font-semibold text-ink">{plan.name}</Heading>
            {plan.badge && <Tag tone={plan.featured ? "accent" : "outline"}>{plan.badge}</Tag>}
          </div>
          <p className="mt-5 font-display text-4xl font-bold tracking-[-0.03em] text-ink">
            {plan.price}
          </p>
          <p className="mt-1 text-sm text-ink-muted">{plan.period}</p>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">{plan.description}</p>
          <ul className="mt-6 flex-1 space-y-3 text-sm text-ink">
            {plan.features.map((feature) => (
              <li key={feature} className="flex items-start gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0 text-spark-ink" aria-hidden="true" />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
          {action(
            appButtonClass(plan.featured ? "default" : "outline", "lg", "mt-8 w-full"),
            plan.cta,
          )}
        </article>
      ))}
    </div>
  );
}

/** Questions that open on click, as on the landing. */
export function FaqList({ items }: { items: FaqItem[] }) {
  return (
    <div className="faq-accordion border-t border-line">
      {items.map((item) => (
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
  );
}

/** The closing call to action of a public page. */
export function PublicCta({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <section className="px-4 pb-20 sm:px-6 sm:pb-24">
      <div className="mx-auto max-w-6xl rounded-2xl border border-line bg-surface-1 px-7 py-10 sm:px-12 sm:py-12">
        <h2 className="font-display text-[28px] leading-[1.1] font-bold tracking-[-0.025em] text-balance text-ink sm:text-[36px]">
          {title}
        </h2>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-muted">{subtitle}</p>
        <div className="mt-7 flex flex-wrap gap-3">{children}</div>
      </div>
    </section>
  );
}
