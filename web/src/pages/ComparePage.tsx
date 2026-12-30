import { useEffect } from "react";
import { ArrowRight, Check, ExternalLink } from "lucide-react";
import { Link } from "react-router";
import {
  AuthLink,
  Breadcrumbs,
  PublicCta,
  PublicHero,
  PublicLayout,
  SITE_HEADING,
  SiteBlock,
  SiteTable,
} from "../components/PublicSite.tsx";
import { COMPARE_COPY, COMPARE_SOURCES } from "../data/compareData.ts";
import { publicRoutePath } from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { cn, siteButtonClass } from "../lib/styles.ts";
import { translated } from "../i18n/catalog.ts";

/** `/compare/botghost`: Disblock and BotGhost side by side, with dated sources. */
export function ComparePage({ locale, signedIn = false }: { locale: Locale; signedIn?: boolean }) {
  const copy = translated(COMPARE_COPY, "compare", locale);

  useEffect(() => {
    syncDocumentSeo(locale, "compare/botghost", copy.seo);
  }, [locale, copy]);

  return (
    <PublicLayout locale={locale} page="compare/botghost" signedIn={signedIn}>
      <PublicHero
        tone="ink"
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
        <p className="mt-6 max-w-2xl text-[15px] leading-relaxed text-ink-faint">{copy.checked}</p>
      </PublicHero>

      <SiteBlock above="ink" label={copy.table.caption}>
        <SiteTable caption={copy.table.caption}>
          <thead>
            <tr>
              <td className="p-4" />
              <th
                scope="col"
                className="bg-[#c6f135] p-4 font-display text-xl font-bold text-[#141a00]"
              >
                {copy.table.disblock}
              </th>
              <th scope="col" className="p-4 font-display text-xl font-bold text-ink">
                {copy.table.botghost}
              </th>
            </tr>
          </thead>
          <tbody>
            {copy.rows.map((row) => (
              <tr key={row.id} className="border-t border-line align-top">
                <th scope="row" className="w-1/4 p-4 font-semibold text-ink">
                  {row.topic}
                </th>
                <td className="w-[37%] bg-[#f3fbd6] p-4 leading-relaxed font-medium text-ink">
                  {row.disblock}
                </td>
                <td className="p-4 leading-relaxed text-ink-muted">{row.botghost}</td>
              </tr>
            ))}
          </tbody>
        </SiteTable>
      </SiteBlock>

      <SiteBlock tone="indigo" labelledBy="fit-heading">
        <h2 id="fit-heading" className={cn(SITE_HEADING, "max-w-3xl")}>
          {copy.strengths.heading}
        </h2>
        <div className="mt-12 grid gap-4 md:grid-cols-2">
          {[copy.strengths.disblock, copy.strengths.botghost].map((side) => (
            <section key={side.title} className="site-card rounded-2xl p-6 sm:p-8">
              <h3 className="font-display text-2xl font-bold tracking-[-0.02em]">{side.title}</h3>
              <ul className="mt-5 space-y-3.5 text-base leading-snug">
                {side.items.map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <Check className="mt-0.5 size-4 shrink-0 text-spark-ink" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </SiteBlock>

      <SiteBlock above="indigo" labelledBy="sources-heading">
        <h2 id="sources-heading" className={SITE_HEADING}>
          {copy.sources.heading}
        </h2>
        <ul className="mt-7 space-y-3">
          {COMPARE_SOURCES.map((source) => (
            <li key={source.url}>
              <a
                href={source.url}
                rel="noopener"
                className="inline-flex items-center gap-2 font-semibold underline decoration-2 underline-offset-4 hover:decoration-4"
              >
                {source.label}
                <ExternalLink className="size-4" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-3xl text-[15px] leading-relaxed text-ink-muted">
          {copy.sources.note}
        </p>
      </SiteBlock>

      <PublicCta title={copy.cta.title} subtitle={copy.cta.subtitle}>
        <AuthLink signedIn={signedIn} label={copy.cta.button} className={siteButtonClass("ink")} />
        <Link to={publicRoutePath(locale, "pricing")} className={siteButtonClass("line")}>
          {copy.cta.pricing}
          <ArrowRight aria-hidden="true" />
        </Link>
      </PublicCta>
    </PublicLayout>
  );
}
