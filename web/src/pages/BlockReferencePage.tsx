import { type CSSProperties, type ReactNode, use, useEffect, useMemo } from "react";
import { ChevronRight, Hash, TriangleAlert } from "lucide-react";
import { Link } from "react-router";
import { getCapabilityForBlockType, requiresPaidPlan } from "../blocks/discordCapabilities.ts";
import { DocsPager, DocsShell, DocsStillStuck } from "../components/DocsLayout.tsx";
import { Tag } from "../components/Tag.tsx";
import { BLOCK_CATEGORY_SLUG_LIST, type BlockCategorySlug } from "../data/blockCategories.ts";
import {
  BLOCK_CATEGORIES,
  type BlockReferenceEntry,
  blockCategory,
  blockReferenceSeo,
  blocksOfCategory,
  blockReferenceLabel,
} from "../data/blockReference.ts";
import { BLOCK_REFERENCE_COPY, loadBlockDescriptions } from "../data/blockReferenceCopy.ts";
import { loadDocArticles } from "../data/docsArticles.ts";
import { HELP_COPY } from "../data/docsData.ts";
import { blockCategoryPageKind, publicRoutePath } from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { useScrollToHash } from "../lib/useDocsScroll.ts";
import { translated } from "../i18n/catalog.ts";

function Breadcrumbs({ locale, current }: { locale: Locale; current?: string }) {
  const help = translated(HELP_COPY, "help", locale);
  const copy = translated(BLOCK_REFERENCE_COPY, "blockReference", locale);
  return (
    <nav aria-label={help.article.breadcrumb}>
      <ol className="flex flex-wrap items-center gap-1.5 text-[13px] text-ink-muted">
        <li>
          <Link to={publicRoutePath(locale, "help")} className="transition-colors hover:text-ink">
            {help.nav.helpCenter}
          </Link>
        </li>
        {current && (
          <>
            <li aria-hidden="true">
              <ChevronRight className="size-3.5 text-ink-faint" />
            </li>
            <li>
              <Link
                to={publicRoutePath(locale, "docs/blocks")}
                className="transition-colors hover:text-ink"
              >
                {copy.title}
              </Link>
            </li>
          </>
        )}
      </ol>
    </nav>
  );
}

function PageHeader({
  eyebrow,
  title,
  intro,
}: {
  eyebrow: ReactNode;
  title: string;
  intro: string;
}) {
  return (
    <header className="mt-6 border-b border-line pb-8">
      {eyebrow}
      <h1
        id="main-heading"
        tabIndex={-1}
        className="mt-6 font-display text-[32px] leading-[1.1] font-bold tracking-[-0.03em] text-balance text-ink sm:text-[42px]"
      >
        {title}
      </h1>
      <p className="mt-4 text-[17px] leading-relaxed text-pretty text-ink-muted">{intro}</p>
    </header>
  );
}

/** A block as the editor draws it, in its category's colour. Spans, so a heading can hold it. */
function BlockShape({
  colour,
  trigger,
  children,
}: {
  colour: string;
  trigger: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={trigger ? "lb lb-hat block" : "lb lb-notched block"}
      style={{ "--lb-colour": colour, "--lb-above": "var(--surface-0)" } as CSSProperties}
    >
      <span className="lb-head">{children}</span>
    </span>
  );
}

/** Placeholders like `{user.id}` set in code, the rest as text. */
function DescriptionText({ text }: { text: string }) {
  const parts = text.split(/(\{[^{}\s]+\})/g);
  return (
    <>
      {parts.map((part, index) =>
        /^\{[^{}\s]+\}$/.test(part) ? (
          <code key={index} className="rounded-xs bg-surface-2 px-1 py-px font-mono text-[0.9em]">
            {part}
          </code>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** `SEND_MESSAGES` → "Send Messages", as the Developer Portal names permissions. */
function permissionName(flag: string): string {
  return flag
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function BlockEntry({
  locale,
  block,
  colour,
  description,
}: {
  locale: Locale;
  block: BlockReferenceEntry;
  colour: string;
  description: string;
}) {
  const copy = translated(BLOCK_REFERENCE_COPY, "blockReference", locale).block;
  const capability = getCapabilityForBlockType(block.type);
  const paid = requiresPaidPlan(block.type);
  return (
    <section aria-labelledby={block.type} className="border-b border-line py-8">
      <h2 id={block.type} className="group flex scroll-mt-24 items-center gap-2">
        <BlockShape colour={colour} trigger={block.trigger}>
          <span>{blockReferenceLabel(block, locale)}</span>
        </BlockShape>
        <a
          href={`#${block.type}`}
          data-markdown="skip"
          aria-label={copy.anchor(blockReferenceLabel(block, locale))}
          className="text-ink-faint opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
        >
          <Hash className="size-4" aria-hidden="true" />
        </a>
      </h2>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <code className="font-mono text-xs text-ink-muted">{block.type}</code>
        {paid ? (
          <Tag tone="accent" title={copy.proHint}>
            {copy.pro}
          </Tag>
        ) : (
          <Tag tone="outline" title={copy.freeHint}>
            {copy.free}
          </Tag>
        )}
      </div>
      <p className="mt-4 text-[15px] leading-relaxed text-ink">
        <DescriptionText text={description} />
      </p>
      {capability && (
        <dl className="mt-4 grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]">
          <dt className="text-ink-muted">{copy.discord}</dt>
          <dd className="text-ink">{copy.transport[capability.transport]}</dd>
          {capability.intents.length > 0 && (
            <>
              <dt className="text-ink-muted">{copy.intents}</dt>
              <dd className="flex flex-wrap items-center gap-1.5 text-ink">
                {capability.intents.map((intent) => (
                  <code
                    key={intent}
                    className="rounded-xs bg-surface-2 px-1 py-px font-mono text-xs"
                  >
                    {intent}
                  </code>
                ))}
              </dd>
            </>
          )}
          {capability.permissions.length > 0 && (
            <>
              <dt className="text-ink-muted">{copy.permissions}</dt>
              <dd className="text-ink">{capability.permissions.map(permissionName).join(", ")}</dd>
            </>
          )}
        </dl>
      )}
      {capability?.privileged && (
        <p className="mt-3 flex items-start gap-2 text-sm text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {copy.privileged}
        </p>
      )}
    </section>
  );
}

/** `/docs/blocks`: the palette's categories, each with its blocks counted. */
export function BlockReferenceIndexPage({
  locale,
  signedIn = false,
}: {
  locale: Locale;
  signedIn?: boolean;
}) {
  const docs = use(loadDocArticles(locale));
  const copy = translated(BLOCK_REFERENCE_COPY, "blockReference", locale);
  useScrollToHash("docs/blocks");

  useEffect(() => {
    syncDocumentSeo(locale, "docs/blocks", blockReferenceSeo(locale, null));
  }, [locale]);

  return (
    <DocsShell locale={locale} page="docs/blocks" docs={docs} signedIn={signedIn} toc={[]}>
      <article className="mx-auto max-w-[46rem]">
        <Breadcrumbs locale={locale} />
        <PageHeader
          eyebrow={
            <p className="text-xs font-semibold tracking-[0.12em] text-spark-ink uppercase">
              {copy.hero.eyebrow}
            </p>
          }
          title={copy.hero.title}
          intro={copy.hero.subtitle}
        />
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {BLOCK_CATEGORIES.map((category) => (
            <li key={category.slug}>
              <Link
                to={publicRoutePath(locale, blockCategoryPageKind(category.slug))}
                className="flex h-full flex-col rounded-xl border border-line bg-surface-1 p-5 transition-colors hover:border-line-strong"
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                    <span
                      aria-hidden="true"
                      className="size-3 rounded-[3px]"
                      style={{ backgroundColor: category.colour }}
                    />
                    {copy.categories[category.slug].name}
                  </span>
                  <Tag>{copy.blocksCount(blocksOfCategory(category.slug).length)}</Tag>
                </span>
                <span className="mt-2 text-sm leading-relaxed text-ink-muted">
                  {copy.categories[category.slug].intro}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <DocsStillStuck locale={locale} />
      </article>
    </DocsShell>
  );
}

/** `/docs/blocks/<category>`: every block of one palette category, each at its own anchor. */
export function BlockCategoryPage({
  locale,
  category,
  signedIn = false,
}: {
  locale: Locale;
  category: BlockCategorySlug;
  signedIn?: boolean;
}) {
  const docs = use(loadDocArticles(locale));
  const descriptions = use(loadBlockDescriptions(locale));
  const copy = translated(BLOCK_REFERENCE_COPY, "blockReference", locale);
  const page = blockCategoryPageKind(category);
  const { colour } = blockCategory(category);
  const blocks = useMemo(() => blocksOfCategory(category), [category]);
  const toc = useMemo(
    () => blocks.map((block) => ({ id: block.type, heading: blockReferenceLabel(block, locale) })),
    [blocks, locale],
  );
  useScrollToHash(page);

  const position = BLOCK_CATEGORY_SLUG_LIST.indexOf(category);
  const previous = position > 0 ? BLOCK_CATEGORY_SLUG_LIST[position - 1] : undefined;
  const next = BLOCK_CATEGORY_SLUG_LIST[position + 1];

  useEffect(() => {
    syncDocumentSeo(locale, page, blockReferenceSeo(locale, category));
  }, [locale, page, category]);

  return (
    <DocsShell locale={locale} page={page} docs={docs} signedIn={signedIn} toc={toc}>
      <article className="mx-auto max-w-[46rem]">
        <Breadcrumbs locale={locale} current={copy.categories[category].name} />
        <PageHeader
          eyebrow={
            <span className="flex">
              <BlockShape colour={colour} trigger={blocks[0]?.trigger === true}>
                <span>{copy.title}</span>
                <span className="lb-field text-xs">{copy.blocksCount(blocks.length)}</span>
              </BlockShape>
            </span>
          }
          title={copy.categories[category].name}
          intro={copy.categories[category].intro}
        />
        {blocks.map((block) => (
          <BlockEntry
            key={block.type}
            locale={locale}
            block={block}
            colour={colour}
            description={descriptions?.[block.type] ?? block.description}
          />
        ))}
        <DocsPager
          label={copy.title}
          previous={
            previous && {
              to: publicRoutePath(locale, blockCategoryPageKind(previous)),
              caption: copy.previous,
              title: copy.categories[previous].name,
            }
          }
          next={
            next && {
              to: publicRoutePath(locale, blockCategoryPageKind(next)),
              caption: copy.next,
              title: copy.categories[next].name,
            }
          }
        />
        <DocsStillStuck locale={locale} />
      </article>
    </DocsShell>
  );
}
