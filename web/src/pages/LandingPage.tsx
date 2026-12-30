import { type ReactNode, useEffect } from "react";
import { ArrowDown, ArrowRight, Check, CircleCheck, CircleX, History, X } from "lucide-react";
import { Link, useLocation } from "react-router";
import { templateInfo, templateSlug } from "../blocks/templateCatalog.ts";
import { BlockPlayground } from "../components/BlockPlayground.tsx";
import { CommunityLink } from "../components/CommunityLink.tsx";
import { DiscordIcon } from "../components/DiscordIcon.tsx";
import { BlockFigure } from "../components/LandingVisuals.tsx";
import {
  AuthLink,
  FaqList,
  PlanCards,
  PublicCta,
  PublicLayout,
  SITE_HEADING,
  SiteBlock,
  SiteTable,
} from "../components/PublicSite.tsx";
import { Tag } from "../components/Tag.tsx";
import { COMPARE_COPY, LANDING_COMPARE_ROWS } from "../data/compareData.ts";
import { LANDING_COPY, type LandingCopy, type LandingTemplate } from "../data/landingData.ts";
import { publicRoutePath, templatePageKind } from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";
import { TEMPLATE_PAGES_COPY } from "../data/templatePagesData.ts";
import { loginUrl, trackEvent } from "../lib/analytics.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { cn, siteButtonClass } from "../lib/styles.ts";
import { useHydrated } from "../lib/useHydrated.ts";
import { translated } from "../i18n/catalog.ts";

export interface LandingPageProps {
  locale: Locale;
  signedIn?: boolean;
  onOpenDashboard?: () => void;
}

const LEAD = "mt-5 max-w-2xl text-[17px] leading-relaxed text-pretty text-ink-muted sm:text-lg";

const TEXT_LINK =
  "inline-flex items-center gap-2 font-semibold text-ink underline decoration-2 underline-offset-4 hover:decoration-4 [&_svg]:size-4";

function TemplateTile({ locale, item }: { locale: Locale; item: LandingTemplate }) {
  const template = templateInfo(item.id, locale);
  const copy = translated(TEMPLATE_PAGES_COPY, "templatePages", locale);
  const free = template.plan === "free";
  return (
    <li className="group relative row-span-2 mb-4 grid grid-cols-1 grid-rows-subgrid overflow-hidden rounded-2xl border border-line-strong bg-surface-2 transition-colors focus-within:border-ink hover:border-ink">
      <div className="lb-canvas flex min-h-56 items-center border-b border-line px-5 py-7">
        <div aria-hidden="true" className="max-w-full">
          <BlockFigure blocks={item.blocks} />
        </div>
      </div>
      <div className="p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-xl font-bold tracking-[-0.02em] text-ink">
            <Link
              to={publicRoutePath(locale, templatePageKind(templateSlug(item.id)))}
              className="after:absolute after:inset-0 focus-visible:outline-none"
            >
              {item.name}
            </Link>
          </h3>
          <Tag tone={free ? "accent" : "outline"} title={free ? copy.freeHint : copy.proHint}>
            {free ? copy.free : copy.pro}
          </Tag>
        </div>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">{item.text}</p>
      </div>
    </li>
  );
}

/** What each of the three steps looks like in the app, drawn small. */
function StepFigures({ copy }: { copy: LandingCopy["steps"] }): ReactNode[] {
  return [
    <div key="token" className="w-full">
      <p className="text-[13px] font-semibold text-ink">{copy.tokenLabel}</p>
      <p className="mt-1.5 flex items-center justify-between gap-2 rounded-md border border-line-strong bg-surface-1 px-3 py-2">
        <span className="overflow-hidden font-mono text-[13px] tracking-widest whitespace-nowrap text-ink-muted">
          ••••••••••••••
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-spark-ink">
          <Check className="size-4" aria-hidden="true" />
          {copy.tokenState}
        </span>
      </p>
    </div>,
    <div key="check" className="w-full">
      <div className="flex gap-1.5">
        {["trigger", "variable", "logic", "action"].map((colour) => (
          <span
            key={colour}
            className="h-9 flex-1 rounded-md shadow-[inset_0_-3px_0_rgb(0_0_0/0.2)]"
            style={{ backgroundColor: `var(--block-${colour})` }}
          />
        ))}
      </div>
      <p className="mt-2.5 flex items-center gap-1.5 text-[13px] font-semibold text-spark-ink">
        <Check className="size-4" aria-hidden="true" />
        {copy.checked}
      </p>
    </div>,
    <div key="save" className="flex w-full flex-wrap items-center justify-between gap-3">
      <span className="rounded-md bg-[#c6f135] px-4 py-2 text-sm font-semibold text-[#141a00] shadow-[inset_0_-3px_0_rgb(20_26_0/0.28)]">
        {copy.save}
      </span>
      <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-ink">
        <span className="size-2.5 rounded-full bg-[#1b7f45]" />
        {copy.saved}
      </span>
    </div>,
  ];
}

function ProofRow({
  title,
  text,
  flipped = false,
  children,
}: {
  title: string;
  text: string;
  flipped?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 items-center gap-8 border-t-2 border-ink py-10 last:pb-0 lg:grid-cols-2 lg:gap-16 lg:py-14">
      <div className={cn(flipped && "lg:order-2")}>
        <h3 className="max-w-md font-display text-[26px] leading-[1.08] font-bold tracking-[-0.025em] text-balance text-ink sm:text-[32px]">
          {title}
        </h3>
        <p className="mt-4 max-w-lg text-[17px] leading-relaxed text-ink-muted">{text}</p>
      </div>
      {/* Drawn from the app, for the eye: the paragraph beside it says the same. */}
      <div
        aria-hidden="true"
        className="rounded-2xl border border-line-strong bg-surface-1 p-4 text-[15px] sm:p-6"
      >
        {children}
      </div>
    </div>
  );
}

function ProofSection({ copy }: { copy: LandingCopy["proof"] }) {
  const { simulator, history, activity } = copy;
  return (
    <SiteBlock above="green" labelledBy="proof-heading">
      <h2 id="proof-heading" className={cn(SITE_HEADING, "max-w-3xl")}>
        {copy.title}
      </h2>
      <p className={LEAD}>{copy.subtitle}</p>

      <div className="mt-14">
        <ProofRow title={simulator.title} text={simulator.text}>
          <p className="font-semibold text-ink">{simulator.scenario}</p>
          <ul className="mt-4 space-y-2">
            {simulator.steps.map((step, index) => (
              <li
                key={step}
                className="rounded-md px-3 py-2 font-semibold text-white shadow-[inset_0_-2px_0_rgb(0_0_0/0.2)]"
                style={{
                  backgroundColor: ["#c2337a", "#1873b8", "#1b7f45"][index],
                  marginInlineStart: `${index * 1}rem`,
                }}
              >
                {step}
              </li>
            ))}
          </ul>
          <p className="mt-4 flex items-center gap-2 font-semibold text-spark-ink">
            <CircleCheck className="size-5" />
            {simulator.passed}
          </p>
        </ProofRow>

        <ProofRow title={history.title} text={history.text} flipped>
          <ul className="divide-y divide-line-strong">
            {history.versions.map((version, index) => (
              <li
                key={version.name}
                className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
              >
                <span className="min-w-0">
                  <span className="block font-semibold text-ink">{version.name}</span>
                  <span className="block text-sm text-ink-muted">{version.change}</span>
                </span>
                {index === 0 ? (
                  <Tag tone="accent">{history.current}</Tag>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-line-strong bg-surface-2 px-2.5 py-1 text-[13px] font-semibold text-ink">
                    <History className="size-3.5" />
                    {history.restore}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </ProofRow>

        <ProofRow title={activity.title} text={activity.text}>
          <ul className="divide-y divide-line-strong">
            {activity.runs.map((run) => {
              const Icon = run.ok ? CircleCheck : CircleX;
              return (
                <li key={run.trigger} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <Icon
                    className={cn(
                      "mt-0.5 size-5 shrink-0",
                      run.ok ? "text-spark-ink" : "text-danger",
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-sm font-semibold text-ink">
                      {run.trigger}
                    </span>
                    <span
                      className={cn("block text-sm", run.ok ? "text-ink-muted" : "text-danger")}
                    >
                      {run.detail}
                    </span>
                  </span>
                  <span className="max-w-[45%] text-right text-sm font-semibold text-ink-muted">
                    {run.ok ? activity.ok : activity.failed}
                  </span>
                </li>
              );
            })}
          </ul>
        </ProofRow>
      </div>
    </SiteBlock>
  );
}

function CompareSection({ locale, copy }: { locale: Locale; copy: LandingCopy["compare"] }) {
  const compare = translated(COMPARE_COPY, "compare", locale);
  const rows = LANDING_COMPARE_ROWS.map((id) => compare.rows.find((row) => row.id === id)).filter(
    (row) => row !== undefined,
  );
  return (
    <SiteBlock tone="ink" labelledBy="compare-heading">
      <div className="grid gap-10 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] xl:gap-16">
        <div>
          <h2 id="compare-heading" className={SITE_HEADING}>
            {copy.title}
          </h2>
          <p className={LEAD}>{copy.subtitle}</p>
          <p className="mt-5 text-[15px] leading-relaxed text-ink-muted">{copy.tradeoff}</p>
          <p className="mt-7">
            <Link to={publicRoutePath(locale, "compare/botghost")} className={TEXT_LINK}>
              {copy.link}
              <ArrowRight aria-hidden="true" />
            </Link>
          </p>
        </div>
        <div>
          <SiteTable caption={compare.table.caption} stacked>
            <thead>
              <tr>
                <td className="p-4" />
                <th
                  scope="col"
                  className="bg-[#c6f135] p-4 font-display text-lg font-bold text-[#141a00]"
                >
                  {compare.table.disblock}
                </th>
                <th scope="col" className="p-4 font-display text-lg font-bold text-ink">
                  {compare.table.botghost}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-line align-top">
                  <th scope="row" className="w-[28%] p-4 font-semibold text-ink">
                    {row.topic}
                  </th>
                  <td className="w-[38%] border-t border-[#141a00]/20 bg-[#c6f135] p-4 leading-relaxed font-medium text-[#141a00]">
                    {row.disblock}
                  </td>
                  <td className="p-4 leading-relaxed text-ink-muted">{row.botghost}</td>
                </tr>
              ))}
            </tbody>
          </SiteTable>
          <p className="mt-4 text-[13px] leading-relaxed text-ink-faint">{compare.checked}</p>
        </div>
      </div>
    </SiteBlock>
  );
}

/** `/` and `/fr`: the product, playable, then what a visitor needs to decide. */
export function LandingPage({ locale, signedIn = false, onOpenDashboard }: LandingPageProps) {
  const copy = translated(LANDING_COPY, "landing", locale);
  const location = useLocation();
  // The build prerenders the landing without a query string.
  const hydrated = useHydrated();
  const cancelled = hydrated && new URLSearchParams(location.search).get("login") === "cancelled";

  useEffect(() => {
    syncDocumentSeo(locale, "landing", copy.seo);
  }, [locale, copy]);

  const authAction = (source: string, className: string, label: string) =>
    signedIn && onOpenDashboard ? (
      <button type="button" onClick={onOpenDashboard} className={className}>
        {label}
        <ArrowRight aria-hidden="true" />
      </button>
    ) : signedIn ? (
      <AuthLink signedIn label={label} className={className} />
    ) : (
      <a
        href={loginUrl()}
        onClick={() => trackEvent("login_started", { source, locale })}
        className={className}
      >
        <DiscordIcon />
        {label}
      </a>
    );

  const stepFigures = StepFigures({ copy: copy.steps });

  return (
    <PublicLayout locale={locale} page="landing" signedIn={signedIn}>
      <SiteBlock
        tone="indigo"
        above="indigo"
        labelledBy="main-heading"
        className="pt-10! sm:pt-12!"
      >
        <div className="grid items-end gap-x-12 gap-y-7 grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <h1
            id="main-heading"
            tabIndex={-1}
            className="font-display text-[42px] leading-[1.06] max-[359px]:text-[36px] max-[359px]:hyphens-auto font-extrabold tracking-[-0.045em] text-balance text-ink sm:text-[64px] lg:text-[56px] xl:text-[72px]"
          >
            {copy.hero.title}
          </h1>
          <div>
            <p className="text-[17px] leading-relaxed text-pretty text-ink-muted sm:text-lg">
              {copy.hero.subtitle}
            </p>
            <div className="mt-7 flex flex-wrap gap-3 *:grow sm:max-lg:*:grow-0">
              {authAction("landing_hero", siteButtonClass("spark"), copy.hero.primaryCta)}
              <a href="#playground" className={siteButtonClass("line")}>
                {copy.hero.secondaryCta}
                <ArrowDown aria-hidden="true" />
              </a>
            </div>
            <p className="mt-4 text-sm text-ink-muted">{copy.hero.note}</p>
            {cancelled && (
              <p
                role="status"
                className="site-card mt-5 flex items-start gap-2 rounded-md px-3.5 py-2.5 text-sm"
              >
                <X className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
                <span>{copy.hero.cancelledNotice}</span>
              </p>
            )}
          </div>
        </div>
        <div id="playground" data-markdown="skip" className="mt-10 scroll-mt-20 sm:mt-12">
          {/* One instance per language, so its blocks start in the page's words. */}
          <BlockPlayground key={locale} copy={copy.playground} />
        </div>
      </SiteBlock>

      <SiteBlock above="indigo" labelledBy="templates-heading">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
          <div className="min-w-0">
            <h2 id="templates-heading" className={SITE_HEADING}>
              {copy.templates.title}
            </h2>
            <p className={LEAD}>{copy.templates.subtitle}</p>
          </div>
          <Link to={publicRoutePath(locale, "templates")} className={siteButtonClass("line")}>
            {copy.templates.all}
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
        <ul className="mt-12 -mb-4 grid grid-cols-1 gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
          {copy.templates.items.map((item) => (
            <TemplateTile key={item.id} locale={locale} item={item} />
          ))}
        </ul>
      </SiteBlock>

      <SiteBlock tone="green" labelledBy="steps-heading">
        <h2 id="steps-heading" className={SITE_HEADING}>
          {copy.steps.title}
        </h2>
        <p className={LEAD}>{copy.steps.subtitle}</p>
        <ol className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-3">
          {copy.steps.items.map((step, index) => (
            <li key={step.title} className="flex flex-col rounded-2xl bg-surface-1 p-5 sm:p-6">
              <div
                aria-hidden="true"
                className="site-card flex min-h-32 items-center rounded-xl px-5 py-5"
              >
                {stepFigures[index]}
              </div>
              <h3 className="mt-6 font-display text-2xl font-bold tracking-[-0.02em] text-ink">
                {index + 1}. {step.title}
              </h3>
              <p className="mt-2 text-base leading-relaxed text-ink-muted">{step.text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-8 flex flex-wrap gap-x-8 gap-y-3">
          <Link to={publicRoutePath(locale, "docs/getting-started")} className={TEXT_LINK}>
            {copy.steps.guide}
            <ArrowRight aria-hidden="true" />
          </Link>
          <Link to={publicRoutePath(locale, "docs/blocks")} className={TEXT_LINK}>
            {copy.steps.blocks}
            <ArrowRight aria-hidden="true" />
          </Link>
        </p>
      </SiteBlock>

      <ProofSection copy={copy.proof} />

      <CompareSection locale={locale} copy={copy.compare} />

      <SiteBlock id="pricing" above="ink" labelledBy="pricing-heading">
        <h2 id="pricing-heading" className={cn(SITE_HEADING, "max-w-3xl")}>
          {copy.pricing.title}
        </h2>
        <p className={LEAD}>{copy.pricing.subtitle}</p>
        <div className="mt-12">
          <PlanCards
            plans={copy.pricing.plans}
            action={(className, label) => authAction("landing_pricing", className, label)}
          />
        </div>
        <div className="mt-8 flex flex-wrap items-start justify-between gap-x-12 gap-y-5">
          <p className="max-w-2xl text-[15px] leading-relaxed text-ink-muted">
            <span className="font-semibold text-ink">{copy.pricing.credits.title}.</span>{" "}
            {copy.pricing.credits.text}
          </p>
          <Link to={publicRoutePath(locale, "pricing")} className={TEXT_LINK}>
            {copy.pricing.compareAll}
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </SiteBlock>

      <SiteBlock tone="pink" labelledBy="security-heading">
        <h2 id="security-heading" className={cn(SITE_HEADING, "max-w-3xl")}>
          {copy.security.title}
        </h2>
        <ul className="mt-12 grid grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-3">
          {copy.security.items.map((item) => (
            <li key={item.title} className="border-t-2 border-ink pt-5">
              <h3 className="text-lg font-semibold text-ink">{item.title}</h3>
              <p className="mt-2 text-base leading-relaxed text-ink-muted">{item.description}</p>
            </li>
          ))}
        </ul>
      </SiteBlock>

      <SiteBlock id="faq" above="pink" labelledBy="faq-heading">
        <div className="grid gap-10 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] lg:gap-16">
          <div>
            <h2 id="faq-heading" className={SITE_HEADING}>
              {copy.faq.title}
            </h2>
            <p className="mt-6">
              <Link to={publicRoutePath(locale, "help")} className={TEXT_LINK}>
                {copy.faq.help}
                <ArrowRight aria-hidden="true" />
              </Link>
            </p>
            <CommunityLink
              locale={locale}
              source="landing_faq"
              label="join"
              className={cn(TEXT_LINK, "mt-4")}
            />
          </div>
          <FaqList locale={locale} items={copy.faq.items} />
        </div>
      </SiteBlock>

      <PublicCta title={copy.finalCta.title} subtitle={copy.finalCta.subtitle}>
        {authAction("landing_final", siteButtonClass("ink"), copy.finalCta.cta)}
      </PublicCta>
    </PublicLayout>
  );
}
