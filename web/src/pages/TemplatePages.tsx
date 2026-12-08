import { useEffect } from "react";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { loginUrl, trackEvent } from "../lib/analytics.ts";
import {
  TEMPLATE_CATALOG,
  type TemplateInfo,
  paidOriginal,
  templateInfo,
  templateSlug,
} from "../blocks/templateCatalog.ts";
import { DocInline } from "../components/DocContent.tsx";
import { DiscordIcon } from "../components/DiscordIcon.tsx";
import { Breadcrumbs, PublicHero, PublicLayout } from "../components/PublicSite.tsx";
import { Tag } from "../components/Tag.tsx";
import {
  type Locale,
  type TemplatePageKind,
  publicRoutePath,
  templatePageKind,
} from "../data/publicRoutes.ts";
import { TEMPLATE_PAGES_COPY } from "../data/templatePagesData.ts";
import { rememberPendingTemplate } from "../lib/pendingTemplate.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { appButtonClass } from "../lib/styles.ts";

const SECTION_HEADING = "font-display text-xl font-semibold tracking-[-0.015em] text-ink";

function templatePath(locale: Locale, template: TemplateInfo): string {
  return publicRoutePath(locale, templatePageKind(templateSlug(template.id)));
}

function PlanTag({ locale, template }: { locale: Locale; template: TemplateInfo }) {
  const copy = TEMPLATE_PAGES_COPY[locale];
  return template.plan === "free" ? (
    <Tag tone="outline" title={copy.freeHint}>
      {copy.free}
    </Tag>
  ) : (
    <Tag tone="accent" title={copy.proHint}>
      {copy.pro}
    </Tag>
  );
}

function TemplateCard({ locale, template }: { locale: Locale; template: TemplateInfo }) {
  return (
    <li>
      <Link
        to={templatePath(locale, template)}
        className="flex h-full flex-col rounded-xl border border-line bg-surface-1 p-5 transition-colors hover:border-line-strong"
      >
        <span className="flex items-center justify-between gap-3">
          <span className="font-display text-lg font-semibold text-ink">{template.name}</span>
          <PlanTag locale={locale} template={template} />
        </span>
        <span className="mt-2 text-sm leading-relaxed text-ink-muted">
          <DocInline locale={locale} text={template.summary} />
        </span>
      </Link>
    </li>
  );
}

/** `/templates`: every template, by category, tagged Free or Pro. */
export function TemplatesPage({
  locale,
  signedIn = false,
}: {
  locale: Locale;
  signedIn?: boolean;
}) {
  const copy = TEMPLATE_PAGES_COPY[locale];
  const categories = [...new Set(TEMPLATE_CATALOG.map((template) => template.category))];

  useEffect(() => {
    syncDocumentSeo(locale, "templates", {
      title: copy.seo.indexTitle,
      description: copy.seo.indexDescription,
    });
  }, [locale, copy]);

  return (
    <PublicLayout locale={locale} page="templates" signedIn={signedIn} section="templates">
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
        <aside className="mt-8 max-w-3xl rounded-xl border border-line bg-surface-1 p-5 text-sm leading-relaxed">
          <h2 className="font-semibold text-ink">{copy.freeVsPro.title}</h2>
          <p className="mt-1.5 text-ink-muted">{copy.freeVsPro.text}</p>
          <Link
            to={publicRoutePath(locale, "pricing")}
            className="mt-3 inline-flex items-center gap-1.5 font-medium text-spark-ink hover:underline"
          >
            {copy.freeVsPro.pricingLink}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </aside>
      </PublicHero>

      <div className="mx-auto max-w-6xl space-y-12 px-4 py-14 sm:px-6 sm:py-16">
        {categories.map((category) => (
          <section key={category} aria-labelledby={`category-${category}`}>
            <h2 id={`category-${category}`} className={SECTION_HEADING}>
              {category}
            </h2>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {TEMPLATE_CATALOG.filter((template) => template.category === category).map(
                (template) => (
                  <TemplateCard key={template.id} locale={locale} template={template} />
                ),
              )}
            </ul>
          </section>
        ))}
      </div>
    </PublicLayout>
  );
}

/** `/templates/<slug>`: what one template does, what it needs, and a way to use it. */
export function TemplatePage({
  locale,
  page,
  template,
  signedIn = false,
}: {
  locale: Locale;
  page: TemplatePageKind;
  template: TemplateInfo;
  signedIn?: boolean;
}) {
  const copy = TEMPLATE_PAGES_COPY[locale];
  const navigate = useNavigate();
  const freeVersion = template.freeVariant ? templateInfo(template.freeVariant) : null;
  const original = paidOriginal(template.id);
  const related = TEMPLATE_CATALOG.filter(
    (other) =>
      other.id !== template.id &&
      (other.category === template.category ||
        other.id === template.freeVariant ||
        other.id === original?.id),
  );

  useEffect(() => {
    syncDocumentSeo(locale, page, {
      title: copy.seo.pageTitle(template),
      description: copy.seo.pageDescription(template),
    });
  }, [locale, page, copy, template]);

  const startWithTemplate = () => {
    trackEvent("template_cta_clicked", { template_id: template.id, locale, signed_in: signedIn });
    rememberPendingTemplate(template.id);
    if (signedIn) {
      void navigate("/");
    } else {
      window.location.assign(loginUrl());
    }
  };

  return (
    <PublicLayout locale={locale} page={page} signedIn={signedIn} section="templates">
      <PublicHero
        eyebrow={copy.page.eyebrow(template.category)}
        title={template.name}
        before={
          <Breadcrumbs
            locale={locale}
            items={[
              { label: "Disblock", to: publicRoutePath(locale, "landing") },
              { label: copy.breadcrumb, to: publicRoutePath(locale, "templates") },
              { label: template.name },
            ]}
          />
        }
      >
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-pretty text-ink-muted sm:text-[17px]">
          <DocInline locale={locale} text={template.summary} />
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={startWithTemplate}
            className={appButtonClass("default", "lg")}
          >
            {signedIn ? <Sparkles aria-hidden="true" /> : <DiscordIcon />}
            {copy.page.use}
          </button>
          <PlanTag locale={locale} template={template} />
        </div>
        <p className="mt-3 text-sm text-ink-muted">{copy.page.useHint}</p>
      </PublicHero>

      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 sm:py-16 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-10">
          <section aria-labelledby="what-it-does">
            <h2 id="what-it-does" className={SECTION_HEADING}>
              {copy.page.whatItDoes}
            </h2>
            <ul className="mt-4 space-y-3 text-[15px] text-ink">
              {template.highlights.map((highlight) => (
                <li key={highlight} className="flex items-start gap-2.5">
                  <Check className="mt-1 size-4 shrink-0 text-spark-ink" aria-hidden="true" />
                  <span>
                    <DocInline locale={locale} text={highlight} />
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="setup">
            <h2 id="setup" className={SECTION_HEADING}>
              {copy.page.setup}
            </h2>
            {template.fields.length === 0 ? (
              <p className="mt-4 text-[15px] text-ink-muted">{copy.page.setupNone}</p>
            ) : (
              <dl className="mt-4 divide-y divide-line rounded-xl border border-line">
                {template.fields.map((field) => (
                  <div key={field.key} className="px-4 py-3">
                    <dt className="text-sm font-medium text-ink">{field.label}</dt>
                    <dd className="mt-0.5 text-sm text-ink-muted">
                      <DocInline locale={locale} text={field.hint} />
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        </div>

        <aside className="space-y-6 self-start rounded-xl border border-line bg-surface-1 p-5 text-sm">
          <section aria-labelledby="plan">
            <h2 id="plan" className="font-semibold text-ink">
              {copy.page.plan}
            </h2>
            <p className="mt-1.5 leading-relaxed text-ink-muted">
              {template.plan === "free" ? copy.page.freePlan : copy.page.paidPlan}
            </p>
            {freeVersion && (
              <Link
                to={templatePath(locale, freeVersion)}
                className="mt-2 inline-flex items-center gap-1.5 font-medium text-spark-ink hover:underline"
              >
                {copy.page.freeVersion(freeVersion.name)}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            )}
            {original && (
              <Link
                to={templatePath(locale, original)}
                className="mt-2 inline-flex items-center gap-1.5 font-medium text-spark-ink hover:underline"
              >
                {copy.page.proVersion(original.name)}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            )}
          </section>
          <section aria-labelledby="intents">
            <h2 id="intents" className="font-semibold text-ink">
              {copy.page.intents}
            </h2>
            {template.intents.length === 0 ? (
              <p className="mt-1.5 text-ink-muted">{copy.page.intentsNone}</p>
            ) : (
              <>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {template.intents.map((intent) => (
                    <li key={intent}>
                      <Tag>{copy.page.intentLabels[intent]}</Tag>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 leading-relaxed text-ink-muted">{copy.page.intentsHint}</p>
              </>
            )}
          </section>
        </aside>
      </div>

      {related.length > 0 && (
        <section aria-labelledby="related" className="border-t border-line py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 id="related" className={SECTION_HEADING}>
                {copy.page.related}
              </h2>
              <Link
                to={publicRoutePath(locale, "templates")}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-spark-ink hover:underline"
              >
                {copy.page.allTemplates}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((other) => (
                <TemplateCard key={other.id} locale={locale} template={other} />
              ))}
            </ul>
          </div>
        </section>
      )}
    </PublicLayout>
  );
}
