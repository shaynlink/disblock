import { use, useEffect } from "react";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { loginUrl, trackEvent } from "../lib/analytics.ts";
import {
  templateCatalog,
  type TemplateInfo,
  paidOriginal,
  templateInfo,
  templateSlug,
} from "../blocks/templateCatalog.ts";
import { DocInline } from "../components/DocContent.tsx";
import { DiscordIcon } from "../components/DiscordIcon.tsx";
import {
  Breadcrumbs,
  FaqList,
  PublicHero,
  PublicLayout,
  SITE_HEADING,
  SiteBlock,
} from "../components/PublicSite.tsx";
import { Tag } from "../components/Tag.tsx";
import { type TemplatePageKind, publicRoutePath, templatePageKind } from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";
import { TEMPLATE_PAGES_COPY } from "../data/templatePagesData.ts";
import { type TemplateText, loadTemplateTexts } from "../data/templateText.ts";
import { rememberPendingTemplate } from "../lib/pendingTemplate.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { cn, siteButtonClass } from "../lib/styles.ts";
import { translated } from "../i18n/catalog.ts";

const SUB_HEADING =
  "font-display text-[26px] leading-[1.1] font-bold tracking-[-0.025em] text-ink sm:text-[32px]";

const TEXT_LINK =
  "inline-flex items-center gap-2 font-semibold text-ink underline decoration-2 underline-offset-4 hover:decoration-4 [&_svg]:size-4";

function templatePath(locale: Locale, template: TemplateInfo): string {
  return publicRoutePath(locale, templatePageKind(templateSlug(template.id)));
}

function PlanTag({ locale, template }: { locale: Locale; template: TemplateInfo }) {
  const copy = translated(TEMPLATE_PAGES_COPY, "templatePages", locale);
  return template.plan === "free" ? (
    <Tag tone="accent" title={copy.freeHint}>
      {copy.free}
    </Tag>
  ) : (
    <Tag tone="outline" title={copy.proHint}>
      {copy.pro}
    </Tag>
  );
}

function TemplateCard({
  locale,
  template,
  text,
}: {
  locale: Locale;
  template: TemplateInfo;
  text: TemplateText;
}) {
  return (
    <li>
      <Link
        to={templatePath(locale, template)}
        className="flex h-full flex-col rounded-2xl border border-line-strong bg-surface-2 p-5 transition-colors hover:border-ink sm:p-6"
      >
        <span className="flex items-center justify-between gap-3">
          <span className="font-display text-xl leading-tight font-bold tracking-[-0.02em] text-ink">
            {text.name}
          </span>
          <PlanTag locale={locale} template={template} />
        </span>
        <span className="mt-2.5 text-[15px] leading-relaxed wrap-anywhere text-ink-muted">
          <DocInline locale={locale} text={text.summary} />
        </span>
      </Link>
    </li>
  );
}

/** `/templates`: every template, by category, tagged Free or Starter+. */
export function TemplatesPage({
  locale,
  signedIn = false,
}: {
  locale: Locale;
  signedIn?: boolean;
}) {
  const copy = translated(TEMPLATE_PAGES_COPY, "templatePages", locale);
  const texts = use(loadTemplateTexts(locale));
  const categories = [...new Set(templateCatalog(locale).map((template) => template.category))];

  useEffect(() => {
    syncDocumentSeo(locale, "templates", {
      title: copy.seo.indexTitle,
      description: copy.seo.indexDescription,
    });
  }, [locale, copy]);

  return (
    <PublicLayout locale={locale} page="templates" signedIn={signedIn} section="templates">
      <PublicHero
        tone="orange"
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
        aside={
          <aside className="site-card rounded-2xl p-6 text-[15px] leading-relaxed">
            <h2 className="text-lg font-semibold">{copy.freeVsPro.title}</h2>
            <p className="mt-2 text-ink-muted">{copy.freeVsPro.text}</p>
            <p className="mt-4">
              <Link to={publicRoutePath(locale, "pricing")} className={TEXT_LINK}>
                {copy.freeVsPro.pricingLink}
                <ArrowRight aria-hidden="true" />
              </Link>
            </p>
          </aside>
        }
      />

      <SiteBlock above="orange" label={copy.breadcrumb} className="pt-8! sm:pt-12!">
        {categories.map((category) => (
          <section
            key={category}
            aria-labelledby={`category-${category}`}
            className="grid gap-6 border-t-2 border-ink py-10 first:border-t-0 grid-cols-1 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10"
          >
            <h2 id={`category-${category}`} className={SUB_HEADING}>
              {category}
            </h2>
            <ul className="grid gap-4 sm:grid-cols-2">
              {templateCatalog(locale)
                .filter((template) => template.category === category)
                .map((template) => (
                  <TemplateCard
                    key={template.id}
                    locale={locale}
                    template={template}
                    text={texts[template.id]}
                  />
                ))}
            </ul>
          </section>
        ))}
      </SiteBlock>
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
  const copy = translated(TEMPLATE_PAGES_COPY, "templatePages", locale);
  const texts = use(loadTemplateTexts(locale));
  const text = texts[template.id];
  const navigate = useNavigate();
  const freeVersion = template.freeVariant ? templateInfo(template.freeVariant, locale) : null;
  const original = paidOriginal(template.id, locale);
  const related = templateCatalog(locale).filter(
    (other) =>
      other.id !== template.id &&
      (other.category === template.category ||
        other.id === template.freeVariant ||
        other.id === original?.id),
  );

  useEffect(() => {
    syncDocumentSeo(locale, page, {
      title: text.seoTitle,
      description: text.seoDescription,
    });
  }, [locale, page, text]);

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
        tone="orange"
        title={text.title}
        subtitle={<DocInline locale={locale} text={text.summary} />}
        before={
          <Breadcrumbs
            locale={locale}
            items={[
              { label: "Disblock", to: publicRoutePath(locale, "landing") },
              { label: copy.breadcrumb, to: publicRoutePath(locale, "templates") },
              { label: text.name },
            ]}
          />
        }
        aside={
          <aside className="site-card space-y-6 rounded-2xl p-6 text-[15px] leading-relaxed">
            <section aria-labelledby="plan">
              <div className="flex items-center justify-between gap-3">
                <h2 id="plan" className="text-lg font-semibold">
                  {copy.page.plan}
                </h2>
                <PlanTag locale={locale} template={template} />
              </div>
              <p className="mt-2 text-ink-muted">
                {template.plan === "free" ? copy.page.freePlan : copy.page.paidPlan}
              </p>
              {freeVersion && (
                <p className="mt-3">
                  <Link to={templatePath(locale, freeVersion)} className={TEXT_LINK}>
                    {copy.page.freeVersion(texts[freeVersion.id].name)}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </p>
              )}
              {original && (
                <p className="mt-3">
                  <Link to={templatePath(locale, original)} className={TEXT_LINK}>
                    {copy.page.proVersion(texts[original.id].name)}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </p>
              )}
            </section>
            <section aria-labelledby="intents">
              <h2 id="intents" className="text-lg font-semibold">
                {copy.page.intents}
              </h2>
              {template.intents.length === 0 ? (
                <p className="mt-2 text-ink-muted">{copy.page.intentsNone}</p>
              ) : (
                <>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {template.intents.map((intent) => (
                      <li key={intent}>
                        <Tag>{copy.page.intentLabels[intent]}</Tag>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2.5 text-ink-muted">{copy.page.intentsHint}</p>
                </>
              )}
            </section>
          </aside>
        }
      >
        <button
          type="button"
          onClick={startWithTemplate}
          className={siteButtonClass("spark", "lg", "mt-8")}
        >
          {signedIn ? <Sparkles aria-hidden="true" /> : <DiscordIcon />}
          {copy.page.use}
        </button>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-ink-muted">
          {copy.page.useHint}
          {text.name !== template.name && ` ${copy.page.editorName(template.name)}.`}
        </p>
      </PublicHero>

      <SiteBlock above="orange" label={text.name}>
        <div className="grid gap-14 lg:grid-cols-2 lg:gap-16">
          <section aria-labelledby="what-it-does">
            <h2 id="what-it-does" className={SUB_HEADING}>
              {copy.page.whatItDoes}
            </h2>
            <ul className="mt-6 space-y-4 text-[17px] leading-relaxed text-ink">
              {text.highlights.map((highlight) => (
                <li key={highlight} className="flex items-start gap-3">
                  <Check className="mt-1.5 size-4 shrink-0 text-spark-ink" aria-hidden="true" />
                  <span>
                    <DocInline locale={locale} text={highlight} />
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="setup">
            <h2 id="setup" className={SUB_HEADING}>
              {copy.page.setup}
            </h2>
            {template.fields.length === 0 ? (
              <p className="mt-6 text-[17px] text-ink-muted">{copy.page.setupNone}</p>
            ) : (
              <dl className="mt-6 divide-y divide-line border-y border-line-strong">
                {template.fields.map(({ key }) => (
                  <div key={key} className="py-4">
                    <dt className="font-semibold text-ink">{text.fields[key]?.label}</dt>
                    <dd className="mt-1 text-[15px] leading-relaxed text-ink-muted">
                      <DocInline locale={locale} text={text.fields[key]?.hint ?? ""} />
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </section>

          <section aria-labelledby="how-it-works">
            <h2 id="how-it-works" className={SUB_HEADING}>
              {copy.page.howItWorks}
            </h2>
            <ol className="mt-6 list-decimal space-y-4 pl-6 text-[17px] leading-relaxed text-ink marker:font-semibold">
              {text.how.map((step) => (
                <li key={step} className="pl-1.5">
                  <DocInline locale={locale} text={step} />
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="ideas">
            <h2 id="ideas" className={SUB_HEADING}>
              {copy.page.ideas}
            </h2>
            <ul className="mt-6 list-disc space-y-4 pl-6 text-[17px] leading-relaxed text-ink">
              {text.ideas.map((idea) => (
                <li key={idea} className="pl-1.5">
                  <DocInline locale={locale} text={idea} />
                </li>
              ))}
            </ul>
          </section>
        </div>
      </SiteBlock>

      <SiteBlock labelledBy="template-faq">
        <h2 id="template-faq" className={cn(SITE_HEADING, "max-w-2xl")}>
          {copy.page.faq}
        </h2>
        <div className="mt-10">
          <FaqList items={text.faq} locale={locale} />
        </div>
      </SiteBlock>

      {related.length > 0 && (
        <SiteBlock labelledBy="related">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <h2 id="related" className={cn(SITE_HEADING, "max-w-2xl")}>
              {copy.page.related}
            </h2>
            <Link to={publicRoutePath(locale, "templates")} className={TEXT_LINK}>
              {copy.page.allTemplates}
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((other) => (
              <TemplateCard
                key={other.id}
                locale={locale}
                template={other}
                text={texts[other.id]}
              />
            ))}
          </ul>
        </SiteBlock>
      )}
    </PublicLayout>
  );
}
