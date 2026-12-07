import { type ReactNode, useEffect, useState } from "react";
import { ArrowRight, BookOpen, Check, Copy, LayoutTemplate, ShieldCheck } from "lucide-react";
import { Link } from "react-router";
import { templateInfo, templateSlug } from "../blocks/templateCatalog.ts";
import { docPageKind, type Locale, publicRoutePath, toolPageKind } from "../data/publicRoutes.ts";
import type { ToolsCopy } from "../data/toolsData.ts";
import { TOOL_RELATED, type ToolSlug } from "../data/toolsMeta.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { appButtonClass } from "../lib/styles.ts";
import { DocBlockView } from "./DocContent.tsx";
import {
  AuthLink,
  Breadcrumbs,
  FaqList,
  PublicCta,
  PublicHero,
  PublicLayout,
} from "./PublicSite.tsx";

const SECTION_HEADING =
  "font-display text-[26px] leading-[1.1] font-bold tracking-[-0.025em] text-ink sm:text-[32px]";

/** A field's label above it, as every tool lays out its controls. */
export const TOOL_LABEL = "mb-1.5 block text-[13px] font-medium text-ink";
export const TOOL_INPUT =
  "w-full rounded-md border border-line-strong bg-surface-1 px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-faint focus-visible:border-spark-edge focus-visible:ring-2 focus-visible:ring-spark-edge/40 aria-invalid:border-danger";
export const TOOL_PANEL = "rounded-xl border border-line bg-surface-1 p-5 sm:p-6";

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
        eyebrow={tool.hero.eyebrow}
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
        <p className="mt-6 inline-flex max-w-2xl items-start gap-2 text-sm text-ink-muted">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-spark-ink" aria-hidden="true" />
          {copy.common.browserOnly}
        </p>
      </PublicHero>

      <section aria-label={copy.common.toolLabel(tool.name)} className="py-10 sm:py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">{children}</div>
      </section>

      {tool.sections.map((section) => (
        <section
          key={section.id}
          aria-labelledby={section.id}
          className="border-t border-line py-14 sm:py-16"
        >
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <h2 id={section.id} className={SECTION_HEADING}>
              {section.heading}
            </h2>
            <div className="mt-6 space-y-5">
              {section.blocks.map((block, index) => (
                <DocBlockView key={index} block={block} locale={locale} />
              ))}
            </div>
          </div>
        </section>
      ))}

      <section aria-labelledby="faq-heading" className="border-t border-line py-14 sm:py-16">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 id="faq-heading" className={SECTION_HEADING}>
            {copy.common.faqHeading}
          </h2>
          <div className="mt-6">
            <FaqList items={tool.faq} />
          </div>
        </div>
      </section>

      <section aria-labelledby="related-heading" className="border-t border-line py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 id="related-heading" className={SECTION_HEADING}>
            {copy.common.relatedHeading}
          </h2>
          <div className="mt-8 grid gap-5 md:grid-cols-2">
            <RelatedList
              title={copy.common.relatedDocs}
              icon={<BookOpen className="size-4" aria-hidden="true" />}
              links={related.docs.map((doc) => ({
                to: publicRoutePath(locale, docPageKind(doc)),
                label: copy.common.docTitles[doc],
              }))}
            />
            <RelatedList
              title={copy.common.relatedTemplates}
              icon={<LayoutTemplate className="size-4" aria-hidden="true" />}
              links={related.templates.map((id) => ({
                to: publicRoutePath(locale, `templates/${templateSlug(id)}`),
                label: templateInfo(id).name,
              }))}
            />
          </div>
          <Link
            to={publicRoutePath(locale, "tools")}
            className="mt-8 inline-flex items-center gap-1.5 text-sm font-medium text-spark-ink hover:underline"
          >
            {copy.common.allTools}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      <ToolsCta locale={locale} copy={copy} signedIn={signedIn} />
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
    <section className={TOOL_PANEL}>
      <h3 className="flex items-center gap-2 font-semibold text-ink">
        {icon}
        {title}
      </h3>
      <ul className="mt-4 space-y-2.5 text-sm">
        {links.map((link) => (
          <li key={link.to}>
            <Link to={link.to} className="text-ink-muted transition-colors hover:text-ink">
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
}: {
  locale: Locale;
  copy: ToolsCopy;
  signedIn: boolean;
}) {
  return (
    <PublicCta title={copy.common.cta.title} subtitle={copy.common.cta.subtitle}>
      <AuthLink
        signedIn={signedIn}
        label={copy.common.cta.button}
        className={appButtonClass("default", "lg")}
      />
      <Link to={publicRoutePath(locale, "templates")} className={appButtonClass("outline", "lg")}>
        {copy.common.cta.templates}
        <ArrowRight aria-hidden="true" />
      </Link>
    </PublicCta>
  );
}
