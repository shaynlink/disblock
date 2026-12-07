import { use, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Activity, Mail, Search } from "lucide-react";
import { Link } from "react-router";
import { DocInline } from "../components/DocContent.tsx";
import { SoloBlock } from "../components/LandingVisuals.tsx";
import { PublicSiteFooter, PublicSiteHeader } from "../components/PublicChrome.tsx";
import { DiscordIcon } from "../components/DiscordIcon.tsx";
import { BLOCK_REFERENCE_COPY, loadBlockDescriptions } from "../data/blockReferenceCopy.ts";
import type { BlockSearchHit } from "../data/blockSearch.ts";
import { loadDocArticles } from "../data/docsArticles.ts";
import { searchDocs, troubleshootingEntry } from "../data/docsSearch.ts";
import { HELP_COMMON_ISSUES, HELP_COPY, HELP_POPULAR } from "../data/docsData.ts";
import {
  DOC_SECTION_ARTICLES,
  DOC_SECTION_COLOURS,
  DOC_SECTION_IDS,
  type DocSlug,
  docSectionOf,
} from "../data/docsMeta.ts";
import { SUPPORT_EMAIL } from "../data/legalEntity.ts";
import { type Locale, blockDocsPath, docPageKind, publicRoutePath } from "../data/publicRoutes.ts";
import { STATUS_PAGE_URL, SUPPORT_DISCORD_URL } from "../data/supportLinks.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { appButtonClass, cn } from "../lib/styles.ts";
import { DEFAULT_THEME } from "../lib/useTheme.ts";

export interface HelpCenterPageProps {
  locale: Locale;
  signedIn?: boolean;
}

const QUICK_START_COLOURS = [
  "var(--block-trigger)",
  "var(--block-option)",
  "var(--block-logic)",
  "var(--block-action)",
];

type BlockSearcher = (query: string) => BlockSearchHit[];

/**
 * Searches the block reference once the reader starts typing: the blocks and their
 * descriptions in this language load then, so the help center does not carry them.
 */
function useBlockSearch(locale: Locale, query: string): BlockSearchHit[] {
  const [searcher, setSearcher] = useState<{ locale: Locale; search: BlockSearcher } | null>(null);
  const searching = query.trim().length > 0;
  const ready = searcher?.locale === locale;

  useEffect(() => {
    if (!searching || ready) {
      return;
    }
    let active = true;
    void Promise.all([import("../data/blockSearch.ts"), loadBlockDescriptions(locale)]).then(
      ([mod, descriptions]) => {
        if (active) {
          setSearcher({ locale, search: (text) => mod.searchBlocks(text, descriptions) });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [locale, searching, ready]);

  return useMemo(() => (searcher && ready ? searcher.search(query) : []), [searcher, ready, query]);
}

function articleHref(locale: Locale, slug: DocSlug, anchor?: string | null): string {
  return `${publicRoutePath(locale, docPageKind(slug))}${anchor ? `#${anchor}` : ""}`;
}

function SectionHeading({ eyebrow, title, id }: { eyebrow: string; title: string; id: string }) {
  return (
    <div>
      <p className="text-xs font-semibold tracking-[0.12em] text-spark-ink uppercase">{eyebrow}</p>
      <h2
        id={id}
        className="mt-2 font-display text-[26px] leading-[1.15] font-bold tracking-[-0.025em] text-ink sm:text-[32px]"
      >
        {title}
      </h2>
    </div>
  );
}

export function HelpCenterPage({ locale, signedIn = false }: HelpCenterPageProps) {
  const docs = use(loadDocArticles(locale));
  const help = HELP_COPY[locale];
  const searchId = useId();
  const resultsId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const hits = useMemo(() => searchDocs(docs, query), [docs, query]);
  const blockHits = useBlockSearch(locale, query);
  const blocksCopy = BLOCK_REFERENCE_COPY[locale];
  const searching = query.trim().length > 0;

  useEffect(() => {
    syncDocumentSeo(locale, "help", help.seo);
  }, [locale, help]);

  // "/" focuses the search, as in the editor, unless the reader is already typing.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.isContentEditable ||
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement;
      if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const commonIssues = HELP_COMMON_ISSUES.map((id) => troubleshootingEntry(docs, id)).filter(
    (entry) => entry !== null,
  );

  return (
    <div
      data-theme={DEFAULT_THEME}
      className="flex min-h-screen flex-col bg-surface-0 font-sans text-ink"
    >
      <PublicSiteHeader locale={locale} page="help" signedIn={signedIn} section="help" />

      <main className="flex-1">
        <section className="relative isolate overflow-hidden border-b border-line">
          <div
            aria-hidden="true"
            className="lb-canvas absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_70%_70%_at_50%_0%,black,transparent)]"
          />
          <div
            aria-hidden="true"
            className="absolute top-[-20rem] left-1/2 -z-10 size-[36rem] -translate-x-1/2 rounded-full bg-spark/12 blur-[120px]"
          />
          <div className="mx-auto max-w-3xl px-4 pt-14 pb-14 text-center sm:px-6 sm:pt-20 sm:pb-16">
            <p className="inline-flex h-7 items-center gap-2 rounded-full border border-line-strong bg-surface-1 px-3 text-xs font-medium text-ink">
              <span className="size-1.5 rounded-full bg-spark" aria-hidden="true" />
              {help.hero.eyebrow}
            </p>
            <h1
              id="main-heading"
              tabIndex={-1}
              className="mt-5 font-display text-[38px] leading-[1.05] font-bold tracking-[-0.035em] text-balance text-ink sm:text-[56px]"
            >
              {help.hero.title}
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-pretty text-ink-muted sm:text-[17px]">
              {help.hero.subtitle}
            </p>

            <form
              role="search"
              className="mx-auto mt-8 max-w-2xl text-left"
              onSubmit={(event) => event.preventDefault()}
            >
              <label htmlFor={searchId} className="visually-hidden">
                {help.hero.searchLabel}
              </label>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-faint"
                />
                <input
                  ref={inputRef}
                  id={searchId}
                  type="search"
                  autoComplete="off"
                  spellCheck={false}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={help.hero.searchPlaceholder}
                  aria-controls={resultsId}
                  className="h-14 w-full rounded-xl border border-line-strong bg-surface-1 pr-14 pl-12 text-[15px] text-ink shadow-float transition-colors outline-none placeholder:text-ink-faint hover:border-line-control focus-visible:border-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
                {query === "" && (
                  <kbd
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 right-4 hidden h-6 min-w-6 -translate-y-1/2 items-center justify-center rounded-[5px] border border-line-strong border-b-2 bg-surface-2 px-1.5 font-mono text-xs text-ink-muted sm:inline-flex"
                  >
                    {help.hero.searchShortcut}
                  </kbd>
                )}
              </div>

              <div id={resultsId} aria-live="polite">
                {searching && (
                  <div className="mt-3 overflow-hidden rounded-xl border border-line bg-surface-1 shadow-pop">
                    {hits.length === 0 && blockHits.length === 0 ? (
                      <div className="px-5 py-6 text-center">
                        <p className="text-sm font-medium text-ink">{help.hero.noResults}</p>
                        <p className="mt-1 text-sm text-ink-muted">{help.hero.noResultsHint}</p>
                      </div>
                    ) : (
                      <>
                        <ul aria-label={help.hero.resultsLabel} className="divide-y divide-line">
                          {hits.map((hit) => {
                            const section = docSectionOf(hit.slug);
                            return (
                              <li key={hit.slug}>
                                <Link
                                  to={articleHref(locale, hit.slug, hit.anchor)}
                                  className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2"
                                >
                                  <span
                                    aria-hidden="true"
                                    className="size-2.5 shrink-0 rounded-[3px]"
                                    style={{ backgroundColor: DOC_SECTION_COLOURS[section] }}
                                  />
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-semibold text-ink">
                                      {hit.title}
                                    </span>
                                    <span className="block truncate text-[13px] text-ink-muted">
                                      {hit.context}
                                    </span>
                                  </span>
                                  <ArrowRight
                                    aria-hidden="true"
                                    className="size-4 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                                  />
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                        {blockHits.length > 0 && (
                          <div className="border-t border-line">
                            <p className="px-4 pt-3 pb-1 text-xs font-semibold tracking-[0.06em] text-ink-muted uppercase">
                              {blocksCopy.searchHeading}
                            </p>
                            <ul
                              aria-label={blocksCopy.searchHeading}
                              className="divide-y divide-line"
                            >
                              {blockHits.map(({ block, description, colour }) => (
                                <li key={block.type}>
                                  <Link
                                    to={blockDocsPath(locale, block.category, block.type)}
                                    className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2"
                                  >
                                    <span
                                      aria-hidden="true"
                                      className="size-2.5 shrink-0 rounded-[3px]"
                                      style={{ backgroundColor: colour }}
                                    />
                                    <span className="min-w-0 flex-1">
                                      <span className="block truncate text-sm font-semibold text-ink">
                                        {block.label}
                                      </span>
                                      <span className="block truncate text-[13px] text-ink-muted">
                                        {blocksCopy.categories[block.category].name} · {description}
                                      </span>
                                    </span>
                                    <ArrowRight
                                      aria-hidden="true"
                                      className="size-4 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                                    />
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </form>

            <p className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[13px] text-ink-muted">
              <span>{help.hero.popularLabel}</span>
              {HELP_POPULAR[locale].map((item) => (
                <Link
                  key={item.label}
                  to={articleHref(locale, item.slug, item.anchor)}
                  className="rounded-full border border-line bg-surface-1 px-3 py-1 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-2"
                >
                  {item.label}
                </Link>
              ))}
            </p>
          </div>
        </section>

        <section aria-labelledby="quick-start-heading" className="border-b border-line">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <SectionHeading
                  eyebrow={help.quickStart.eyebrow}
                  title={help.quickStart.title}
                  id="quick-start-heading"
                />
                <p className="mt-2 text-[15px] text-ink-muted">{help.quickStart.subtitle}</p>
              </div>
              <Link
                to={articleHref(locale, "getting-started")}
                className={appButtonClass("outline")}
              >
                {help.quickStart.cta}
                <ArrowRight aria-hidden="true" />
              </Link>
            </div>

            <ol className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {help.quickStart.steps.map((step, index) => (
                <li key={step.title}>
                  <Link
                    to={articleHref(locale, step.slug)}
                    className="group flex h-full flex-col rounded-xl border border-line bg-(--card-surface) p-5 transition-colors [--card-surface:var(--surface-1)] hover:border-line-strong hover:[--card-surface:var(--surface-2)]"
                  >
                    <span aria-hidden="true" className="flex">
                      <SoloBlock
                        colour={QUICK_START_COLOURS[index] ?? "var(--block-flow)"}
                        above="var(--card-surface)"
                      >
                        <span className="font-mono text-[13px]">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                      </SoloBlock>
                    </span>
                    <span className="mt-5 text-[15px] leading-6 font-semibold text-ink">
                      {step.title}
                    </span>
                    <span className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                      {step.text}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="browse-heading" className="border-b border-line">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
            <SectionHeading
              eyebrow={help.browse.eyebrow}
              title={help.browse.title}
              id="browse-heading"
            />
            <div className="mt-10 grid gap-4 md:grid-cols-2">
              {DOC_SECTION_IDS.map((section) => {
                const articles = DOC_SECTION_ARTICLES[section];
                return (
                  <article
                    key={section}
                    className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface-1"
                  >
                    <div className="p-6 pb-5">
                      <SoloBlock colour={DOC_SECTION_COLOURS[section]} above="var(--surface-1)">
                        <h3>{help.sections[section].title}</h3>
                        <span className="lb-field text-xs">
                          {help.browse.articlesCount(articles.length)}
                        </span>
                      </SoloBlock>
                      <p className="mt-5 text-sm leading-relaxed text-ink-muted">
                        {help.sections[section].description}
                      </p>
                    </div>
                    <ul className="mt-auto divide-y divide-line border-t border-line">
                      {articles.map((slug) => (
                        <li key={slug}>
                          <Link
                            to={articleHref(locale, slug)}
                            className="group flex items-center justify-between gap-3 px-6 py-3 text-sm text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
                          >
                            <span>{docs[slug].title}</span>
                            <ArrowRight
                              aria-hidden="true"
                              className="size-4 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                            />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <Link
                to={publicRoutePath(locale, "docs/blocks")}
                className="group flex flex-col gap-4 rounded-xl border border-line bg-surface-1 p-6 transition-colors hover:border-line-strong hover:bg-surface-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <span>
                  <span className="block font-display text-lg font-semibold text-ink">
                    {blocksCopy.title}
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-ink-muted">
                    {blocksCopy.hero.subtitle}
                  </span>
                </span>
                <ArrowRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                />
              </Link>
              <Link
                to={publicRoutePath(locale, "tools")}
                className="group flex flex-col gap-4 rounded-xl border border-line bg-surface-1 p-6 transition-colors hover:border-line-strong hover:bg-surface-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <span>
                  <span className="block font-display text-lg font-semibold text-ink">
                    {help.browse.tools.title}
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-ink-muted">
                    {help.browse.tools.text}
                  </span>
                </span>
                <ArrowRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                />
              </Link>
            </div>
          </div>
        </section>

        <section aria-labelledby="common-issues-heading" className="border-b border-line">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
            <div>
              <SectionHeading
                eyebrow={help.commonIssues.eyebrow}
                title={help.commonIssues.title}
                id="common-issues-heading"
              />
              <p className="mt-3 text-[15px] text-ink-muted">{help.commonIssues.subtitle}</p>
              <Link
                to={articleHref(locale, "troubleshooting")}
                className={appButtonClass("outline", "default", "mt-6")}
              >
                {help.commonIssues.viewAll}
                <ArrowRight aria-hidden="true" />
              </Link>
            </div>
            <div className="border-t border-line">
              {commonIssues.map((entry) => (
                <details key={entry.id} className="faq-item border-b border-line">
                  <summary className="faq-summary py-5 text-[15px] leading-6 font-semibold text-ink">
                    <span>{entry.question}</span>
                  </summary>
                  <div className="faq-content space-y-3 pb-5 pl-7 text-sm leading-relaxed text-ink-muted">
                    {entry.answer.map((paragraph) => (
                      <p key={paragraph}>
                        <DocInline text={paragraph} locale={locale} />
                      </p>
                    ))}
                    <Link
                      to={articleHref(locale, "troubleshooting", entry.id)}
                      className="inline-flex items-center gap-1 text-[13px] font-medium text-spark-ink hover:underline"
                    >
                      {docs.troubleshooting.title}
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="contact-heading" className="px-4 py-16 sm:px-6 sm:py-20">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 rounded-2xl border border-line bg-surface-1 p-7 sm:p-10 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-spark text-on-spark shadow-base">
                <Mail className="size-5" aria-hidden="true" />
              </span>
              <div className="max-w-xl">
                <h2
                  id="contact-heading"
                  className="font-display text-xl leading-7 font-semibold tracking-[-0.015em] text-ink"
                >
                  {help.contact.title}
                </h2>
                <p className="mt-1.5 text-[15px] leading-relaxed text-ink-muted">
                  {SUPPORT_EMAIL ? help.contact.text : help.contact.noEmailText}
                </p>
                {SUPPORT_DISCORD_URL || STATUS_PAGE_URL ? (
                  <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                    {SUPPORT_DISCORD_URL && (
                      <a
                        href={SUPPORT_DISCORD_URL}
                        rel="noopener"
                        className="inline-flex items-center gap-1.5 font-medium text-spark-ink hover:underline"
                      >
                        <DiscordIcon />
                        {help.nav.community}
                      </a>
                    )}
                    {STATUS_PAGE_URL && (
                      <a
                        href={STATUS_PAGE_URL}
                        rel="noopener"
                        className="inline-flex items-center gap-1.5 font-medium text-spark-ink hover:underline"
                      >
                        <Activity className="size-4" aria-hidden="true" />
                        {help.nav.status}
                      </a>
                    )}
                  </p>
                ) : (
                  <p className="mt-3 text-[13px] text-ink-faint">{help.contact.communityNote}</p>
                )}
              </div>
            </div>
            {SUPPORT_EMAIL ? (
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className={cn(appButtonClass("default", "lg"), "self-start md:self-auto")}
              >
                <Mail aria-hidden="true" />
                {help.contact.emailCta}
              </a>
            ) : (
              <Link
                to={publicRoutePath(locale, "legal")}
                className={cn(appButtonClass("outline", "lg"), "self-start md:self-auto")}
              >
                {help.contact.legalCta}
                <ArrowRight aria-hidden="true" />
              </Link>
            )}
          </div>
        </section>
      </main>

      <PublicSiteFooter locale={locale} page="help" />
    </div>
  );
}
