import { type CSSProperties, use, useEffect, useMemo } from "react";
import { ChevronRight, Clock, Hash } from "lucide-react";
import { Link } from "react-router";
import { DocBlockView } from "../components/DocContent.tsx";
import { DocsPager, DocsShell, DocsStillStuck } from "../components/DocsLayout.tsx";
import { SoloBlock } from "../components/LandingVisuals.tsx";
import { loadDocArticles } from "../data/docsArticles.ts";
import { HELP_COPY, readingMinutes } from "../data/docsData.ts";
import {
  DOC_READING_ORDER,
  DOC_SECTION_ARTICLES,
  DOC_SECTION_COLOURS,
  type DocSlug,
  docSectionOf,
} from "../data/docsMeta.ts";
import { docPageKind, publicRoutePath } from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { useScrollToHash } from "../lib/useDocsScroll.ts";
import { translated } from "../i18n/catalog.ts";

export interface DocsArticlePageProps {
  locale: Locale;
  slug: DocSlug;
  signedIn?: boolean;
}

export function DocsArticlePage({ locale, slug, signedIn = false }: DocsArticlePageProps) {
  const docs = use(loadDocArticles(locale));
  const help = translated(HELP_COPY, "help", locale);
  const article = docs[slug];
  const section = docSectionOf(slug);
  const page = docPageKind(slug);
  const toc = useMemo(
    () => article.sections.map((item) => ({ id: item.id, heading: item.heading })),
    [article],
  );
  useScrollToHash(page);

  const position = DOC_READING_ORDER.indexOf(slug);
  const previous = position > 0 ? DOC_READING_ORDER[position - 1] : undefined;
  const next = DOC_READING_ORDER[position + 1];

  useEffect(() => {
    syncDocumentSeo(locale, page, {
      title: article.seoTitle,
      description: article.seoDescription,
    });
  }, [locale, page, article]);

  return (
    <DocsShell locale={locale} page={page} docs={docs} signedIn={signedIn} toc={toc}>
      <article
        className="mx-auto max-w-[46rem]"
        style={{ "--doc-colour": DOC_SECTION_COLOURS[section] } as CSSProperties}
      >
        <nav aria-label={help.article.breadcrumb}>
          <ol className="flex flex-wrap items-center gap-1.5 text-[13px] text-ink-muted">
            <li>
              <Link
                to={publicRoutePath(locale, "help")}
                className="transition-colors hover:text-ink"
              >
                {help.nav.helpCenter}
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="size-3.5 text-ink-faint" />
            </li>
            <li>
              <Link
                to={publicRoutePath(locale, docPageKind(DOC_SECTION_ARTICLES[section][0] ?? slug))}
                className="transition-colors hover:text-ink"
              >
                {help.sections[section].title}
              </Link>
            </li>
          </ol>
        </nav>

        <header className="mt-6 border-b border-line pb-8">
          <SoloBlock colour={DOC_SECTION_COLOURS[section]} above="var(--surface-0)">
            <span>{help.sections[section].title}</span>
            <span className="lb-field gap-1.5 text-xs">
              <Clock className="size-3.5" aria-hidden="true" />
              {help.article.readingTime(readingMinutes(article))}
            </span>
          </SoloBlock>
          <h1
            id="main-heading"
            tabIndex={-1}
            className="mt-6 font-display text-[32px] leading-[1.1] font-bold tracking-[-0.03em] text-balance text-ink sm:text-[42px]"
          >
            {article.title}
          </h1>
          <p className="mt-4 text-[17px] leading-relaxed text-pretty text-ink-muted">
            {article.summary}
          </p>
        </header>

        {article.sections.map((item) => (
          <section key={item.id} aria-labelledby={item.id} className="pt-10">
            <h2
              id={item.id}
              className="group flex scroll-mt-24 items-center gap-2 font-display text-[22px] leading-7 font-semibold tracking-[-0.015em] text-ink"
            >
              {item.heading}
              <a
                href={`#${item.id}`}
                data-markdown="skip"
                aria-label={item.heading}
                className="text-ink-faint opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
              >
                <Hash className="size-4" aria-hidden="true" />
              </a>
            </h2>
            <div className="mt-4 space-y-5">
              {item.blocks.map((block, index) => (
                <DocBlockView key={`${item.id}-${index}`} block={block} locale={locale} />
              ))}
            </div>
          </section>
        ))}

        <DocsPager
          label={help.article.docsNav}
          previous={
            previous && {
              to: publicRoutePath(locale, docPageKind(previous)),
              caption: help.article.previous,
              title: docs[previous].title,
            }
          }
          next={
            next && {
              to: publicRoutePath(locale, docPageKind(next)),
              caption: help.article.next,
              title: docs[next].title,
            }
          }
        />
        <DocsStillStuck locale={locale} />
      </article>
    </DocsShell>
  );
}
