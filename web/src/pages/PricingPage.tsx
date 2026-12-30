import { useEffect } from "react";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router";
import {
  AuthLink,
  Breadcrumbs,
  FaqList,
  PlanCards,
  PublicCta,
  PublicHero,
  PublicLayout,
  SITE_HEADING,
  SiteBlock,
  SiteTable,
} from "../components/PublicSite.tsx";
import { PLANS_COPY } from "../data/plansCopy.ts";
import { publicRoutePath } from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";
import { PLAN_GRID, PLAN_NAMES } from "../data/planGrid.ts";
import { PRICING_COPY, pricingValue } from "../data/pricingData.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { cn, siteButtonClass } from "../lib/styles.ts";
import { translated } from "../i18n/catalog.ts";

/** `/pricing`: the plans, every limit side by side, credits and billing questions. */
export function PricingPage({ locale, signedIn = false }: { locale: Locale; signedIn?: boolean }) {
  const copy = translated(PRICING_COPY, "pricing", locale);

  useEffect(() => {
    syncDocumentSeo(locale, "pricing", copy.seo);
  }, [locale, copy]);

  return (
    <PublicLayout locale={locale} page="pricing" signedIn={signedIn} section="pricing">
      <PublicHero
        tone="green"
        title={copy.hero.title}
        subtitle={copy.hero.subtitle}
        before={
          <Breadcrumbs
            locale={locale}
            items={[
              { label: "Disblock", to: publicRoutePath(locale, "landing") },
              { label: copy.breadcrumb },
            ]}
          />
        }
      />

      <SiteBlock above="green" labelledBy="plans-heading">
        <h2 id="plans-heading" className="visually-hidden">
          {copy.plansHeading}
        </h2>
        <PlanCards
          plans={translated(PLANS_COPY, "plans", locale).plans}
          action={(className, label) => (
            <AuthLink signedIn={signedIn} label={label} className={className} />
          )}
        />
      </SiteBlock>

      <SiteBlock labelledBy="compare-heading">
        <h2 id="compare-heading" className={SITE_HEADING}>
          {copy.table.heading}
        </h2>
        <div className="mt-10">
          <SiteTable caption={copy.table.caption}>
            <thead>
              <tr className="bg-surface-1">
                <th scope="col" className="p-4 font-medium text-ink-muted">
                  {copy.table.featureHeader}
                </th>
                {PLAN_GRID.plans.map(({ plan }) => (
                  <th
                    key={plan}
                    scope="col"
                    className={cn(
                      "p-4 font-display text-lg font-bold text-ink",
                      plan === "pro" && "bg-[#4a46c4] text-white",
                    )}
                  >
                    {PLAN_NAMES[plan]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {copy.table.rows.map((row) => (
                <tr key={row.label} className="border-t border-line">
                  <th scope="row" className="px-4 py-3.5 font-semibold text-ink">
                    {row.label}
                  </th>
                  {PLAN_GRID.plans.map(({ plan, limits }) => (
                    <td
                      key={plan}
                      className={cn(
                        "px-4 py-3.5",
                        plan === "pro" ? "bg-[#eeedfb] font-medium text-ink" : "text-ink-muted",
                      )}
                    >
                      {pricingValue(row.value, limits, plan, copy.table.words, locale)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </SiteTable>
        </div>
        <p className="mt-5 max-w-3xl text-[15px] leading-relaxed text-ink-muted">
          {copy.table.footnote}
        </p>
      </SiteBlock>

      <SiteBlock tone="indigo" labelledBy="credits-heading">
        <div className="grid items-start gap-10 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 id="credits-heading" className={SITE_HEADING}>
              {copy.credits.heading}
            </h2>
            <p className="mt-5 text-[17px] leading-relaxed text-ink-muted">{copy.credits.text}</p>
          </div>
          <div className="site-card rounded-2xl p-6 sm:p-8">
            <h3 className="font-display text-2xl font-bold tracking-[-0.02em]">
              {copy.credits.exampleTitle}
            </h3>
            <p className="mt-3 text-[17px] leading-relaxed text-ink-muted">
              {copy.credits.example}
            </p>
          </div>
        </div>
      </SiteBlock>

      <SiteBlock above="indigo" labelledBy="pricing-faq-heading">
        <div className="grid gap-10 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] lg:gap-16">
          <h2 id="pricing-faq-heading" className={SITE_HEADING}>
            {copy.faq.heading}
          </h2>
          <FaqList locale={locale} items={copy.faq.items} />
        </div>
      </SiteBlock>

      <PublicCta title={copy.cta.title} subtitle={copy.cta.subtitle}>
        <AuthLink signedIn={signedIn} label={copy.cta.button} className={siteButtonClass("ink")} />
        <Link
          to={publicRoutePath(locale, "docs/plans-and-billing")}
          className={siteButtonClass("line")}
        >
          {copy.cta.docs}
          <ArrowRight aria-hidden="true" />
        </Link>
      </PublicCta>
    </PublicLayout>
  );
}
