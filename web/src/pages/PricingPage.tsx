import { useEffect } from "react";
import { ArrowRight, Calculator } from "lucide-react";
import { Link } from "react-router";
import {
  AuthLink,
  Breadcrumbs,
  FaqList,
  PlanCards,
  PublicCta,
  PublicHero,
  PublicLayout,
} from "../components/PublicSite.tsx";
import { PLANS_COPY } from "../data/plansCopy.ts";
import { type Locale, publicRoutePath } from "../data/publicRoutes.ts";
import { PLAN_GRID, PLAN_NAMES } from "../data/planGrid.ts";
import { PRICING_COPY } from "../data/pricingData.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { appButtonClass, cn } from "../lib/styles.ts";

const SECTION_HEADING =
  "font-display text-[26px] leading-[1.1] font-bold tracking-[-0.025em] text-ink sm:text-[32px]";

/** `/pricing`: the plans, every limit side by side, credits and billing questions. */
export function PricingPage({ locale, signedIn = false }: { locale: Locale; signedIn?: boolean }) {
  const copy = PRICING_COPY[locale];

  useEffect(() => {
    syncDocumentSeo(locale, "pricing", copy.seo);
  }, [locale, copy]);

  return (
    <PublicLayout locale={locale} page="pricing" signedIn={signedIn} section="pricing">
      <PublicHero
        eyebrow={copy.hero.eyebrow}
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

      <section aria-labelledby="plans-heading" className="py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 id="plans-heading" className="visually-hidden">
            {copy.plansHeading}
          </h2>
          <PlanCards
            plans={PLANS_COPY[locale].plans}
            headingLevel="h3"
            action={(className, label) => (
              <AuthLink signedIn={signedIn} label={label} className={className} />
            )}
          />
        </div>
      </section>

      <section aria-labelledby="compare-heading" className="border-t border-line py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 id="compare-heading" className={SECTION_HEADING}>
            {copy.table.heading}
          </h2>
          <div className="mt-8 overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <caption className="visually-hidden">{copy.table.caption}</caption>
              <thead className="bg-surface-1">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium text-ink-muted">
                    {copy.table.featureHeader}
                  </th>
                  {PLAN_GRID.plans.map(({ plan }) => (
                    <th
                      key={plan}
                      scope="col"
                      className={cn(
                        "px-4 py-3 font-display text-base font-semibold text-ink",
                        plan === "pro" && "text-spark-ink",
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
                    <th scope="row" className="px-4 py-3 font-medium text-ink">
                      {row.label}
                    </th>
                    {PLAN_GRID.plans.map(({ plan, limits }) => (
                      <td key={plan} className="px-4 py-3 text-ink-muted">
                        {row.value(limits, plan)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-ink-muted">
            {copy.table.footnote}
          </p>
        </div>
      </section>

      <section aria-labelledby="credits-heading" className="border-t border-line py-14 sm:py-16">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-2">
          <div>
            <h2 id="credits-heading" className={SECTION_HEADING}>
              {copy.credits.heading}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-ink-muted">{copy.credits.text}</p>
          </div>
          <div className="flex items-start gap-3 self-start rounded-xl border border-line bg-surface-1 p-5 text-sm">
            <Calculator className="mt-0.5 size-4 shrink-0 text-spark-ink" aria-hidden="true" />
            <p className="leading-relaxed text-ink-muted">
              <span className="font-semibold text-ink">{copy.credits.exampleTitle}.</span>{" "}
              {copy.credits.example}
            </p>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="pricing-faq-heading"
        className="border-t border-line py-14 sm:py-16"
      >
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <h2 id="pricing-faq-heading" className={SECTION_HEADING}>
            {copy.faq.heading}
          </h2>
          <FaqList items={copy.faq.items} />
        </div>
      </section>

      <PublicCta title={copy.cta.title} subtitle={copy.cta.subtitle}>
        <AuthLink
          signedIn={signedIn}
          label={copy.cta.button}
          className={appButtonClass("default", "lg")}
        />
        <Link
          to={publicRoutePath(locale, "docs/plans-and-billing")}
          className={appButtonClass("outline", "lg")}
        >
          {copy.cta.docs}
          <ArrowRight aria-hidden="true" />
        </Link>
      </PublicCta>
    </PublicLayout>
  );
}
