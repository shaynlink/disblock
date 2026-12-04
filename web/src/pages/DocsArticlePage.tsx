import { type CSSProperties, use, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronRight, Clock, Hash, LifeBuoy } from "lucide-react";
import { Link, useLocation } from "react-router";
import { DocBlockView } from "../components/DocContent.tsx";
import { SoloBlock } from "../components/LandingVisuals.tsx";
import { PublicSiteFooter, PublicSiteHeader } from "../components/PublicChrome.tsx";
import { loadDocArticles } from "../data/docsArticles.ts";
import { type DocArticles, HELP_COPY, readingMinutes } from "../data/docsData.ts";
import {
  DOC_READING_ORDER,
  DOC_SECTION_ARTICLES,
  DOC_SECTION_COLOURS,
  DOC_SECTION_IDS,
  type DocSlug,
  docSectionOf,
} from "../data/docsMeta.ts";
import { type Locale, docPageKind, publicRoutePath } from "../data/publicRoutes.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { appButtonClass, cn } from "../lib/styles.ts";
import { DEFAULT_THEME } from "../lib/useTheme.ts";

export interface DocsArticlePageProps {
  locale: Locale;
  slug: DocSlug;
  signedIn?: boolean;
}

/** Every article, grouped by section, with the current one marked. */
function DocsNav({
  locale,
  docs,
  current,
}: {
  locale: Locale;
  docs: DocArticles;
  current: DocSlug;
}) {
  const help = HELP_COPY[locale];
  return (
    <div className="space-y-7">
      {DOC_SECTION_IDS.map((section) => (
        <div key={section}>
          <p className="flex items-center gap-2 px-3 text-xs font-semibold tracking-[0.06em] text-ink uppercase">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-[3px]"
              style={{ backgroundColor: DOC_SECTION_COLOURS[section] }}
            />
            {help.sections[section].title}
          </p>
          <ul className="mt-2 space-y-px border-l border-line">
            {DOC_SECTION_ARTICLES[section].map((slug) => {
              const active = slug === current;
              return (
                <li key={slug}>
                  <Link
                    to={publicRoutePath(locale, docPageKind(slug))}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "-ml-px block border-l-2 py-1.5 pr-2 pl-4 text-[13px] leading-5 transition-colors",
                      active
                        ? "border-spark-ink font-medium text-ink"
                        : "border-transparent text-ink-muted hover:border-line-strong hover:text-ink",
                    )}
                  >
                    {docs[slug].title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** How far below the viewport's top a heading counts as reached: the header plus some air. */
const ACTIVE_SECTION_OFFSET = 120;

/**
 * The section being read, for the table of contents: the last heading that has scrolled past
 * the sticky header, or the last one once the page bottom is reached.
 */
function useActiveSection(ids: readonly string[]): string | null {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);

  useEffect(() => {
    const headings = ids
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => element !== null);
    if (headings.length === 0) {
      return;
    }

    let frame = 0;
    const update = () => {
      frame = 0;
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      let current = headings[0];
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top <= ACTIVE_SECTION_OFFSET) {
          current = heading;
        }
      }
      setActive((atBottom ? headings.at(-1) : current)?.id ?? null);
    };
    const schedule = () => {
      if (frame === 0) {
        frame = requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [ids]);

  return active;
}

export function DocsArticlePage({ locale, slug, signedIn = false }: DocsArticlePageProps) {
  const docs = use(loadDocArticles(locale));
  const help = HELP_COPY[locale];
  const article = docs[slug];
  const section = docSectionOf(slug);
  const page = docPageKind(slug);
  const location = useLocation();
  const sectionIds = useMemo(() => article.sections.map((item) => item.id), [article]);
  const activeSection = useActiveSection(sectionIds);

  const position = DOC_READING_ORDER.indexOf(slug);
  const previous = position > 0 ? DOC_READING_ORDER[position - 1] : undefined;
  const next = DOC_READING_ORDER[position + 1];

  useEffect(() => {
    syncDocumentSeo(locale, page, {
      title: article.seoTitle,
      description: article.seoDescription,
    });
  }, [locale, page, article]);

  // Client-side navigation does not scroll to a #fragment: do it, and open a targeted answer.
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) {
      return;
    }
    const target = document.getElementById(id);
    if (target instanceof HTMLDetailsElement) {
      target.open = true;
    }
    target?.scrollIntoView({ block: "start" });
  }, [location.hash, slug]);

  return (
    <div
      data-theme={DEFAULT_THEME}
      className="flex min-h-screen flex-col bg-surface-0 font-sans text-ink"
    >
      <PublicSiteHeader locale={locale} page={page} signedIn={signedIn} section="docs" />

      <div className="mx-auto grid w-full max-w-7xl flex-1 gap-10 px-4 sm:px-6 lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)_13rem]">
        <aside className="hidden lg:block">
          <nav
            aria-label={help.article.docsNav}
            className="sticky top-16 max-h-[calc(100dvh-4rem)] overflow-y-auto py-10 pr-2"
          >
            <DocsNav locale={locale} docs={docs} current={slug} />
          </nav>
        </aside>

        <main className="min-w-0 pt-6 pb-20 lg:pt-10">
          <details className="mb-6 rounded-lg border border-line bg-surface-1 lg:hidden">
            <summary className="faq-summary px-4 py-3 text-sm font-medium text-ink">
              <span>{help.article.browseDocs}</span>
            </summary>
            <nav aria-label={help.article.docsNav} className="border-t border-line px-1 py-4">
              <DocsNav locale={locale} docs={docs} current={slug} />
            </nav>
          </details>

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
                    to={publicRoutePath(
                      locale,
                      docPageKind(DOC_SECTION_ARTICLES[section][0] ?? slug),
                    )}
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

            <nav
              aria-label={help.article.docsNav}
              className="mt-14 grid gap-3 border-t border-line pt-8 sm:grid-cols-2"
            >
              {previous ? (
                <Link
                  to={publicRoutePath(locale, docPageKind(previous))}
                  className="group rounded-lg border border-line bg-surface-1 p-4 transition-colors hover:border-line-strong hover:bg-surface-2"
                >
                  <span className="flex items-center gap-1.5 text-xs text-ink-faint">
                    <ArrowLeft
                      className="size-3.5 transition-transform group-hover:-translate-x-0.5"
                      aria-hidden="true"
                    />
                    {help.article.previous}
                  </span>
                  <span className="mt-1 block text-sm font-semibold text-ink">
                    {docs[previous].title}
                  </span>
                </Link>
              ) : (
                <span aria-hidden="true" className="hidden sm:block" />
              )}
              {next && (
                <Link
                  to={publicRoutePath(locale, docPageKind(next))}
                  className="group rounded-lg border border-line bg-surface-1 p-4 text-right transition-colors hover:border-line-strong hover:bg-surface-2"
                >
                  <span className="flex items-center justify-end gap-1.5 text-xs text-ink-faint">
                    {help.article.next}
                    <ArrowRight
                      className="size-3.5 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="mt-1 block text-sm font-semibold text-ink">
                    {docs[next].title}
                  </span>
                </Link>
              )}
            </nav>

            <aside className="mt-8 flex flex-col gap-4 rounded-xl border border-line bg-surface-1 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-spark-soft text-spark-ink">
                  <LifeBuoy className="size-[18px]" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink">{help.article.stillStuck}</p>
                  <p className="mt-0.5 text-sm text-ink-muted">{help.article.stillStuckText}</p>
                </div>
              </div>
              <Link to={publicRoutePath(locale, "help")} className={appButtonClass("outline")}>
                {help.article.stillStuckCta}
              </Link>
            </aside>
          </article>
        </main>

        <aside className="hidden xl:block">
          <nav
            aria-label={help.article.onThisPage}
            className="sticky top-16 max-h-[calc(100dvh-4rem)] overflow-y-auto py-10"
          >
            <p className="text-xs font-semibold tracking-[0.06em] text-ink uppercase">
              {help.article.onThisPage}
            </p>
            <ul className="mt-3 space-y-px border-l border-line">
              {article.sections.map((item) => {
                const active = item.id === activeSection;
                return (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      aria-current={active ? "location" : undefined}
                      className={cn(
                        "-ml-px block border-l-2 py-1 pl-3 text-[13px] leading-5 transition-colors",
                        active
                          ? "border-spark-ink text-ink"
                          : "border-transparent text-ink-muted hover:text-ink",
                      )}
                    >
                      {item.heading}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
        </aside>
      </div>

      <PublicSiteFooter locale={locale} page={page} />
    </div>
  );
}
