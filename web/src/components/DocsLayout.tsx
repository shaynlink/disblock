import { type ReactNode, useMemo } from "react";
import { ArrowLeft, ArrowRight, LifeBuoy } from "lucide-react";
import { Link } from "react-router";
import { BLOCK_CATEGORY_SLUG_LIST } from "../data/blockCategories.ts";
import { BLOCK_REFERENCE_COPY } from "../data/blockReferenceCopy.ts";
import { type DocArticles, HELP_COPY } from "../data/docsData.ts";
import { DOC_SECTION_ARTICLES, DOC_SECTION_COLOURS, DOC_SECTION_IDS } from "../data/docsMeta.ts";
import {
  type PublicPageKind,
  blockCategoryPageKind,
  docPageKind,
  publicRoutePath,
} from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";
import { useActiveSection } from "../lib/useDocsScroll.ts";
import { appButtonClass, cn } from "../lib/styles.ts";
import { DEFAULT_THEME } from "../lib/useTheme.ts";
import { CommunityLink } from "./CommunityLink.tsx";
import { PublicSiteFooter, PublicSiteHeader } from "./PublicChrome.tsx";
import { translated } from "../i18n/catalog.ts";

const NAV_LINK = "-ml-px block border-l-2 py-1.5 pr-2 pl-4 text-[13px] leading-5 transition-colors";
const NAV_LINK_ACTIVE = "border-spark-ink font-medium text-ink";
const NAV_LINK_IDLE = "border-transparent text-ink-muted hover:border-line-strong hover:text-ink";

function NavHeading({ colour, children }: { colour: string; children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 px-3 text-xs font-semibold tracking-[0.06em] text-ink uppercase">
      <span
        aria-hidden="true"
        className="size-2.5 rounded-[3px]"
        style={{ backgroundColor: colour }}
      />
      {children}
    </p>
  );
}

function NavLink({ to, active, children }: { to: string; active: boolean; children: ReactNode }) {
  return (
    <li>
      <Link
        to={to}
        aria-current={active ? "page" : undefined}
        className={cn(NAV_LINK, active ? NAV_LINK_ACTIVE : NAV_LINK_IDLE)}
      >
        {children}
      </Link>
    </li>
  );
}

/** Every article grouped by section, then the block reference, with the current page marked. */
export function DocsNav({
  locale,
  docs,
  current,
}: {
  locale: Locale;
  docs: DocArticles;
  current: PublicPageKind;
}) {
  const help = translated(HELP_COPY, "help", locale);
  const blocks = translated(BLOCK_REFERENCE_COPY, "blockReference", locale);
  return (
    <div className="space-y-7">
      {DOC_SECTION_IDS.map((section) => (
        <div key={section}>
          <NavHeading colour={DOC_SECTION_COLOURS[section]}>
            {help.sections[section].title}
          </NavHeading>
          <ul className="mt-2 space-y-px border-l border-line">
            {DOC_SECTION_ARTICLES[section].map((slug) => (
              <NavLink
                key={slug}
                to={publicRoutePath(locale, docPageKind(slug))}
                active={docPageKind(slug) === current}
              >
                {docs[slug].title}
              </NavLink>
            ))}
          </ul>
        </div>
      ))}
      <div>
        <NavHeading colour="var(--block-option)">{blocks.title}</NavHeading>
        <ul className="mt-2 space-y-px border-l border-line">
          <NavLink to={publicRoutePath(locale, "docs/blocks")} active={current === "docs/blocks"}>
            {blocks.allCategories}
          </NavLink>
          {BLOCK_CATEGORY_SLUG_LIST.map((slug) => (
            <NavLink
              key={slug}
              to={publicRoutePath(locale, blockCategoryPageKind(slug))}
              active={blockCategoryPageKind(slug) === current}
            >
              {blocks.categories[slug].name}
            </NavLink>
          ))}
        </ul>
      </div>
    </div>
  );
}

export interface TocItem {
  id: string;
  heading: string;
}

/**
 * The documentation's page frame: the site header, the docs navigation on the left (a
 * collapsible list on small screens), the page, a table of contents on wide screens, the footer.
 */
export function DocsShell({
  locale,
  page,
  docs,
  signedIn,
  toc,
  children,
}: {
  locale: Locale;
  page: PublicPageKind;
  docs: DocArticles;
  signedIn: boolean;
  /** The page's sections, for the table of contents: memoize it, it keys the scroll tracking. */
  toc: readonly TocItem[];
  children: ReactNode;
}) {
  const help = translated(HELP_COPY, "help", locale);
  const tocIds = useMemo(() => toc.map((item) => item.id), [toc]);
  const activeSection = useActiveSection(tocIds);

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
            <DocsNav locale={locale} docs={docs} current={page} />
          </nav>
        </aside>

        <main className="min-w-0 pt-6 pb-20 lg:pt-10">
          <details
            data-markdown="skip"
            className="mb-6 rounded-lg border border-line bg-surface-1 lg:hidden"
          >
            <summary className="faq-summary px-4 py-3 text-sm font-medium text-ink">
              <span>{help.article.browseDocs}</span>
            </summary>
            <nav aria-label={help.article.docsNav} className="border-t border-line px-1 py-4">
              <DocsNav locale={locale} docs={docs} current={page} />
            </nav>
          </details>
          {children}
        </main>

        <aside className="hidden xl:block">
          {toc.length > 0 && (
            <nav
              aria-label={help.article.onThisPage}
              className="sticky top-16 max-h-[calc(100dvh-4rem)] overflow-y-auto py-10"
            >
              <p className="text-xs font-semibold tracking-[0.06em] text-ink uppercase">
                {help.article.onThisPage}
              </p>
              <ul className="mt-3 space-y-px border-l border-line">
                {toc.map((item) => {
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
          )}
        </aside>
      </div>

      <PublicSiteFooter locale={locale} page={page} />
    </div>
  );
}

/** Links to the page before and after this one. */
export function DocsPager({
  label,
  previous,
  next,
}: {
  label: string;
  previous?: { to: string; caption: string; title: string };
  next?: { to: string; caption: string; title: string };
}) {
  return (
    <nav aria-label={label} className="mt-14 grid gap-3 border-t border-line pt-8 sm:grid-cols-2">
      {previous ? (
        <Link
          to={previous.to}
          className="group rounded-lg border border-line bg-surface-1 p-4 transition-colors hover:border-line-strong hover:bg-surface-2"
        >
          <span className="flex items-center gap-1.5 text-xs text-ink-faint">
            <ArrowLeft
              className="size-3.5 transition-transform group-hover:-translate-x-0.5"
              aria-hidden="true"
            />
            {previous.caption}
          </span>
          <span className="mt-1 block text-sm font-semibold text-ink">{previous.title}</span>
        </Link>
      ) : (
        <span aria-hidden="true" className="hidden sm:block" />
      )}
      {next && (
        <Link
          to={next.to}
          className="group rounded-lg border border-line bg-surface-1 p-4 text-right transition-colors hover:border-line-strong hover:bg-surface-2"
        >
          <span className="flex items-center justify-end gap-1.5 text-xs text-ink-faint">
            {next.caption}
            <ArrowRight
              className="size-3.5 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
          <span className="mt-1 block text-sm font-semibold text-ink">{next.title}</span>
        </Link>
      )}
    </nav>
  );
}

/** "Didn't find your answer?": the way back to the help center, closing every docs page. */
export function DocsStillStuck({ locale }: { locale: Locale }) {
  const help = translated(HELP_COPY, "help", locale);
  return (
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
      <div className="flex shrink-0 flex-wrap gap-2">
        <CommunityLink
          locale={locale}
          source="docs_article"
          label="join"
          className={appButtonClass("default")}
        />
        <Link to={publicRoutePath(locale, "help")} className={appButtonClass("outline")}>
          {help.article.stillStuckCta}
        </Link>
      </div>
    </aside>
  );
}
