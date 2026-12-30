import { type ReactNode, useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  LayoutTemplate,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { Link } from "react-router";
import { templateInfo, templateSlug } from "../blocks/templateCatalog.ts";
import { docPageKind, publicRoutePath, toolPageKind } from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";
import type { ToolsCopy } from "../data/toolsData.ts";
import { TOOL_RELATED, type ToolSlug } from "../data/toolsMeta.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { appButtonClass, siteButtonClass } from "../lib/styles.ts";
import { DocBlockView } from "./DocContent.tsx";
import {
  AuthLink,
  Breadcrumbs,
  FaqList,
  PublicCta,
  PublicHero,
  PublicLayout,
  SITE_HEADING,
  SiteBlock,
  type SiteTone,
} from "./PublicSite.tsx";

/** A field's label above it, as every tool lays out its controls. */
export const TOOL_LABEL = "mb-1.5 block text-[13px] font-medium text-ink";
export const TOOL_INPUT =
  "w-full rounded-md border border-line-strong bg-surface-2 px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-faint focus-visible:border-spark-edge focus-visible:ring-2 focus-visible:ring-spark-edge/40 aria-invalid:border-danger";
export const TOOL_PANEL = "rounded-2xl border border-line bg-surface-1 p-5 sm:p-6";

/**
 * Copies `text` to the clipboard and says so for two seconds. Clipboard access needs a
 * click, so it never runs while the page renders.
 */
export function CopyButton({
  text,
  label,
  copiedLabel,
  ariaLabel,
  className,
}: {
  text: string;
  label: string;
  copiedLabel: string;
  /** What the button copies, when its label alone does not say. */
  ariaLabel?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => setCopied(true));
      }}
      className={className ?? appButtonClass("outline", "sm")}
    >
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </button>
  );
}

/**
 * A tool's page: its title, the tool, how it works, its questions, where to go next and the
 * call to build it into a bot.
 */
export function ToolLayout({
  locale,
  slug,
  copy,
  signedIn,
  children,
}: {
  locale: Locale;
  slug: ToolSlug;
  copy: ToolsCopy;
  signedIn: boolean;
  children: ReactNode;
}) {
  const tool = copy.tools[slug];
  const page = toolPageKind(slug);
  const related = TOOL_RELATED[slug];

  useEffect(() => {
    syncDocumentSeo(locale, page, { title: tool.seoTitle, description: tool.seoDescription });
  }, [locale, page, tool]);

  return (
    <PublicLayout locale={locale} page={page} signedIn={signedIn} section="tools">
      <PublicHero
        tone="blue"
        title={tool.hero.title}
        subtitle={tool.hero.subtitle}
        before={
          <Breadcrumbs
            locale={locale}
            items={[
              { label: "Disblock", to: publicRoutePath(locale, "landing") },
              { label: copy.common.breadcrumb, to: publicRoutePath(locale, "tools") },
              { label: tool.name },
            ]}
          />
        }
      >
        <p className="mt-6 flex max-w-2xl items-start gap-2 text-[15px] leading-relaxed text-ink-muted">
          <ShieldCheck className="mt-1 size-4 shrink-0" aria-hidden="true" />
          {copy.common.browserOnly}
        </p>
      </PublicHero>

      <SiteBlock
        above="blue"
        label={copy.common.toolLabel(tool.name)}
        screenOnly
        className="px-3! pt-12! pb-12! sm:px-10! sm:pt-16! sm:pb-16!"
      >
        {children}
      </SiteBlock>

      <SiteBlock>
        {tool.sections.map((section) => (
          <section
            key={section.id}
            aria-labelledby={section.id}
            className="grid gap-x-16 gap-y-6 border-t-2 border-ink py-12 first:border-t-0 first:pt-0 last:pb-0 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]"
          >
            <h2
              id={section.id}
              className="font-display text-[28px] leading-[1.08] font-bold tracking-[-0.025em] text-balance text-ink sm:text-[36px]"
            >
              {section.heading}
            </h2>
            <div className="min-w-0 space-y-5">
              {section.blocks.map((block, index) => (
                <DocBlockView key={index} block={block} locale={locale} />
              ))}
            </div>
          </section>
        ))}
      </SiteBlock>

      <SiteBlock labelledBy="faq-heading">
        <div className="grid gap-10 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] lg:gap-16">
          <h2 id="faq-heading" className={SITE_HEADING}>
            {copy.common.faqHeading}
          </h2>
          <FaqList locale={locale} items={tool.faq} />
        </div>
      </SiteBlock>

      <SiteBlock tone="ink" labelledBy="related-heading">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <h2 id="related-heading" className={SITE_HEADING}>
            {copy.common.relatedHeading}
          </h2>
          <Link to={publicRoutePath(locale, "tools")} className={siteButtonClass("line")}>
            {copy.common.allTools}
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
        <div className="mt-10 grid gap-10 md:grid-cols-3">
          <RelatedList
            title={copy.common.relatedTools}
            icon={<Wrench className="size-5" aria-hidden="true" />}
            links={related.tools.map((other) => ({
              to: publicRoutePath(locale, toolPageKind(other)),
              label: copy.tools[other].name,
            }))}
          />
          <RelatedList
            title={copy.common.relatedDocs}
            icon={<BookOpen className="size-5" aria-hidden="true" />}
            links={related.docs.map((doc) => ({
              to: publicRoutePath(locale, docPageKind(doc)),
              label: copy.common.docTitles[doc],
            }))}
          />
          <RelatedList
            title={copy.common.relatedTemplates}
            icon={<LayoutTemplate className="size-5" aria-hidden="true" />}
            links={related.templates.map((id) => ({
              to: publicRoutePath(locale, `templates/${templateSlug(id)}`),
              label: templateInfo(id, locale).name,
            }))}
          />
        </div>
      </SiteBlock>

      <ToolsCta locale={locale} copy={copy} signedIn={signedIn} above="ink" />
    </PublicLayout>
  );
}

function RelatedList({
  title,
  icon,
  links,
}: {
  title: string;
  icon: ReactNode;
  links: Array<{ to: string; label: string }>;
}) {
  return (
    <section className="border-t-2 border-ink pt-5">
      <h3 className="flex items-center gap-2 text-lg font-semibold text-ink">
        {icon}
        {title}
      </h3>
      <ul className="mt-4 space-y-3">
        {links.map((link) => (
          <li key={link.to}>
            <Link
              to={link.to}
              className="text-ink-muted underline-offset-4 hover:text-ink hover:underline"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The tools' closing call to action. */
export function ToolsCta({
  locale,
  copy,
  signedIn,
  above,
}: {
  locale: Locale;
  copy: ToolsCopy;
  signedIn: boolean;
  above?: SiteTone;
}) {
  return (
    <PublicCta title={copy.common.cta.title} subtitle={copy.common.cta.subtitle} above={above}>
      <AuthLink
        signedIn={signedIn}
        label={copy.common.cta.button}
        className={siteButtonClass("ink")}
      />
      <Link to={publicRoutePath(locale, "templates")} className={siteButtonClass("line")}>
        {copy.common.cta.templates}
        <ArrowRight aria-hidden="true" />
      </Link>
    </PublicCta>
  );
}
