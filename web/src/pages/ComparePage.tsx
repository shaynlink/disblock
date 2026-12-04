import { useEffect } from "react";
import { ArrowRight, Check, ExternalLink, Info } from "lucide-react";
import { Link } from "react-router";
import {
  AuthLink,
  Breadcrumbs,
  PublicCta,
  PublicHero,
  PublicLayout,
} from "../components/PublicSite.tsx";
import { COMPARE_COPY, COMPARE_SOURCES } from "../data/compareData.ts";
import { type Locale, publicRoutePath } from "../data/publicRoutes.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { appButtonClass } from "../lib/styles.ts";

const SECTION_HEADING =
  "font-display text-[26px] leading-[1.1] font-bold tracking-[-0.025em] text-ink sm:text-[32px]";

/** `/compare/botghost`: Disblock and BotGhost side by side, with dated sources. */
export function ComparePage({ locale, signedIn = false }: { locale: Locale; signedIn?: boolean }) {
  const copy = COMPARE_COPY[locale];

  useEffect(() => {
    syncDocumentSeo(locale, "compare/botghost", copy.seo);
  }, [locale, copy]);

  return (
    <PublicLayout locale={locale} page="compare/botghost" signedIn={signedIn}>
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
      >
        <p className="mt-6 inline-flex max-w-2xl items-start gap-2 text-sm text-ink-muted">
          <Info className="mt-0.5 size-4 shrink-0 text-ink-faint" aria-hidden="true" />
          {copy.checked}
        </p>
      </PublicHero>

      <section aria-label={copy.table.caption} className="py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <caption className="visually-hidden">{copy.table.caption}</caption>
              <thead className="bg-surface-1">
                <tr>
                  <td className="px-4 py-3" />
                  <th
                    scope="col"
                    className="px-4 py-3 font-display text-base font-semibold text-spark-ink"
                  >
                    {copy.table.disblock}
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 font-display text-base font-semibold text-ink"
                  >
                    {copy.table.botghost}
                  </th>
                </tr>
              </thead>
              <tbody>
                {copy.rows.map((row) => (
                  <tr key={row.topic} className="border-t border-line align-top">
                    <th scope="row" className="w-1/4 px-4 py-3 font-medium text-ink">
                      {row.topic}
                    </th>
                    <td className="px-4 py-3 leading-relaxed text-ink">{row.disblock}</td>
                    <td className="px-4 py-3 leading-relaxed text-ink-muted">{row.botghost}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section aria-labelledby="fit-heading" className="border-t border-line py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 id="fit-heading" className={SECTION_HEADING}>
            {copy.strengths.heading}
          </h2>
          <div className="mt-8 grid gap-5 md:grid-cols-2">
            {[copy.strengths.disblock, copy.strengths.botghost].map((side) => (
              <section key={side.title} className="rounded-xl border border-line bg-surface-1 p-6">
                <h3 className="font-semibold text-ink">{side.title}</h3>
                <ul className="mt-4 space-y-3 text-sm text-ink">
                  {side.items.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-spark-ink" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="sources-heading" className="border-t border-line py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 id="sources-heading" className={SECTION_HEADING}>
            {copy.sources.heading}
          </h2>
          <ul className="mt-5 space-y-2 text-sm">
            {COMPARE_SOURCES.map((source) => (
              <li key={source.url}>
                <a
                  href={source.url}
                  rel="noopener"
                  className="inline-flex items-center gap-1.5 text-spark-ink hover:underline"
                >
                  {source.label}
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-ink-faint">{copy.sources.note}</p>
        </div>
      </section>

      <PublicCta title={copy.cta.title} subtitle={copy.cta.subtitle}>
        <AuthLink
          signedIn={signedIn}
          label={copy.cta.button}
          className={appButtonClass("default", "lg")}
        />
        <Link to={publicRoutePath(locale, "pricing")} className={appButtonClass("outline", "lg")}>
          {copy.cta.pricing}
          <ArrowRight aria-hidden="true" />
        </Link>
      </PublicCta>
    </PublicLayout>
  );
}
