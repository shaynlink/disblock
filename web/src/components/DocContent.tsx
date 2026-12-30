import { type ReactNode, Fragment } from "react";
import { ExternalLink, Info, Lightbulb, TriangleAlert } from "lucide-react";
import { Link } from "react-router";
import { type DocBlock, INLINE_BLOCK_PATTERN } from "../data/docsData.ts";
import { SITE_COPY } from "../data/siteCopy.ts";
import type { ShowcaseBlock } from "../data/landingData.ts";
import type { Locale } from "../i18n/locales.ts";
import { resolveDocHref } from "../lib/docLinks.ts";
import { cn } from "../lib/styles.ts";
import { BlockFigure, InlineBlock } from "./LandingVisuals.tsx";
import { translated } from "../i18n/catalog.ts";

const INLINE_PATTERN = new RegExp(
  `${INLINE_BLOCK_PATTERN.source}|\`([^\`]+)\`|\\*\\*([^*]+)\\*\\*|\\[([^\\]]+)\\]\\(([^)\\s]+)\\)`,
  "g",
);

const INLINE_CODE =
  "rounded-[5px] border border-line bg-surface-2 px-1.5 py-px font-mono text-[0.86em] text-ink";

const INLINE_LINK =
  "font-medium text-spark-ink underline decoration-spark-ink/35 underline-offset-[3px] transition-colors hover:decoration-spark-ink";

/** Renders the docs' inline syntax: [[kind:block]], `code`, **bold** and [label](target). */
export function DocInline({ text, locale }: { text: string; locale: Locale }) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    const index = match.index;
    if (index > cursor) {
      parts.push(text.slice(cursor, index));
    }
    const [, blockKind, blockLabel, code, bold, label, target] = match;
    if (blockKind !== undefined && blockLabel !== undefined) {
      parts.push(
        <InlineBlock key={index} kind={blockKind as ShowcaseBlock["kind"]}>
          {blockLabel}
        </InlineBlock>,
      );
    } else if (code !== undefined) {
      parts.push(
        <code key={index} className={INLINE_CODE}>
          {code}
        </code>,
      );
    } else if (bold !== undefined) {
      parts.push(
        <strong key={index} className="font-semibold text-ink">
          {bold}
        </strong>,
      );
    } else if (label !== undefined && target !== undefined) {
      const link = resolveDocHref(locale, target);
      parts.push(
        link.kind === "route" ? (
          <Link key={index} to={link.href} className={INLINE_LINK}>
            {label}
          </Link>
        ) : link.kind === "external" ? (
          <a key={index} href={link.href} target="_blank" rel="noreferrer" className={INLINE_LINK}>
            {label}
            <ExternalLink className="ml-0.5 inline size-3 align-[-1px]" aria-hidden="true" />
          </a>
        ) : (
          <a key={index} href={link.href} className={INLINE_LINK}>
            {label}
          </a>
        ),
      );
    }
    cursor = index + match[0].length;
  }
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }
  return <>{parts}</>;
}

const CALLOUT_TONES = {
  tip: { icon: Lightbulb, accent: "var(--spark-ink)", soft: "var(--spark-soft)" },
  note: { icon: Info, accent: "var(--info)", soft: "var(--info-soft)" },
  warning: { icon: TriangleAlert, accent: "var(--warning)", soft: "var(--warning-soft)" },
} as const;

const BODY_TEXT = "text-[15px] leading-[1.7] text-ink-muted";

function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="flex flex-wrap items-center justify-end gap-1">
      {keys.map((key, index) => (
        <Fragment key={key}>
          {index > 0 && (
            <span className="text-[11px] text-ink-faint" aria-hidden="true">
              +
            </span>
          )}
          <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-[5px] border border-line-strong border-b-2 bg-surface-2 px-1.5 font-mono text-[11px] font-medium text-ink">
            {key}
          </kbd>
        </Fragment>
      ))}
    </span>
  );
}

/** One content block of an article. */
export function DocBlockView({ block, locale }: { block: DocBlock; locale: Locale }) {
  const labels = translated(SITE_COPY, "site", locale).help.article;

  switch (block.type) {
    case "p":
      return (
        <p className={BODY_TEXT}>
          <DocInline text={block.text} locale={locale} />
        </p>
      );

    case "list": {
      const ListTag = block.ordered ? "ol" : "ul";
      return (
        <ListTag
          className={cn(
            BODY_TEXT,
            "space-y-2 pl-5",
            block.ordered
              ? "list-decimal marker:font-semibold marker:text-ink-faint"
              : "list-disc marker:text-spark-ink",
          )}
        >
          {block.items.map((item) => (
            <li key={item} className="pl-1.5">
              <DocInline text={item} locale={locale} />
            </li>
          ))}
        </ListTag>
      );
    }

    case "steps":
      return (
        <ol className="relative space-y-6">
          {block.items.map((item, index) => (
            <li key={item.title} className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-4">
              {index < block.items.length - 1 && (
                <span
                  aria-hidden="true"
                  className="absolute top-9 bottom-[-1.25rem] left-[15.5px] w-px bg-line-strong"
                />
              )}
              <span
                aria-hidden="true"
                className="lb-chip mt-1 self-start justify-self-center font-mono text-[16px] [--lb-colour:var(--doc-colour,var(--block-flow))]"
              >
                <span className="lb-chip-body">{index + 1}</span>
              </span>
              <div>
                <p className="text-[15px] leading-6 font-semibold text-ink">
                  <DocInline text={item.title} locale={locale} />
                </p>
                <p className={cn(BODY_TEXT, "mt-1")}>
                  <DocInline text={item.text} locale={locale} />
                </p>
              </div>
            </li>
          ))}
        </ol>
      );

    case "callout": {
      const tone = CALLOUT_TONES[block.tone];
      const Icon = tone.icon;
      return (
        <aside
          className="flex gap-3.5 rounded-lg border border-line border-l-[3px] bg-surface-1 p-4"
          style={{ borderLeftColor: tone.accent }}
        >
          <span
            className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md"
            style={{ backgroundColor: tone.soft, color: tone.accent }}
            aria-hidden="true"
          >
            <Icon className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">
              <span className="visually-hidden">{labels.calloutLabels[block.tone]}: </span>
              <DocInline text={block.title} locale={locale} />
            </p>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              <DocInline text={block.text} locale={locale} />
            </p>
          </div>
        </aside>
      );
    }

    case "table":
      return (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
            <thead className="bg-surface-1">
              <tr>
                {block.head.map((cell, index) => (
                  <th
                    key={`${cell}-${index}`}
                    scope="col"
                    className="border-b border-line px-4 py-2.5 text-xs font-semibold tracking-[0.04em] text-ink-muted uppercase"
                  >
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {block.rows.map((row) => (
                <tr key={row.join("|")} className="align-top">
                  {row.map((cell, index) => {
                    const CellTag = index === 0 ? "th" : "td";
                    return (
                      <CellTag
                        key={`${cell}-${index}`}
                        {...(index === 0 ? { scope: "row" } : {})}
                        className={cn(
                          "px-4 py-3 leading-relaxed",
                          index === 0 ? "font-medium text-ink" : "text-ink-muted",
                        )}
                      >
                        <DocInline text={cell} locale={locale} />
                      </CellTag>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

    case "blocks":
      return (
        <figure className="overflow-hidden rounded-lg border border-line">
          <div className="lb-canvas overflow-x-auto px-5 pt-3 pb-7 sm:px-7">
            <BlockFigure blocks={block.blocks} />
          </div>
          <figcaption className="flex items-baseline gap-2 border-t border-line bg-surface-1 px-4 py-2.5 text-[13px] text-ink-muted">
            <span className="text-[11px] font-semibold tracking-[0.08em] text-spark-ink uppercase">
              {labels.exampleLabel}
            </span>
            {block.caption}
          </figcaption>
        </figure>
      );

    case "keys":
      return (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {block.items.map((item) => (
            <li
              key={item.label}
              className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm text-ink-muted"
            >
              <span>{item.label}</span>
              <Keys keys={item.keys} />
            </li>
          ))}
        </ul>
      );

    case "qa":
      return (
        <div className="border-t border-line">
          {block.items.map((item) => (
            <details
              key={item.id}
              id={item.id}
              className="faq-item scroll-mt-24 border-b border-line"
            >
              <summary className="faq-summary py-4 text-[15px] leading-6 font-semibold text-ink">
                <span>{item.question}</span>
              </summary>
              <div className="faq-content space-y-3 pb-5 pl-7 text-sm leading-relaxed text-ink-muted">
                {item.answer.map((paragraph) => (
                  <p key={paragraph}>
                    <DocInline text={paragraph} locale={locale} />
                  </p>
                ))}
              </div>
            </details>
          ))}
        </div>
      );
  }
}
