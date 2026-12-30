import type { Locale } from "../i18n/locales.ts";
import { BookOpen, ExternalLink, LifeBuoy, Plus, Search, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { type BlockCatalogEntry, searchBlockCatalog } from "../blocks/catalog.ts";
import {
  PLACEHOLDER_GROUP_NAMES,
  placeholderExample,
  searchPlaceholders,
} from "../blocks/placeholders.ts";
import { BLOCK_CATEGORY_SLUG_LIST, type BlockCategorySlug } from "../data/blockCategories.ts";
import { BLOCK_REFERENCE_COPY } from "../data/blockReferenceCopy.ts";
import { blockDocsPath, docPageKind, publicRoutePath } from "../data/publicRoutes.ts";

import { useI18n } from "../lib/useI18n.ts";
import { useSay } from "../lib/useSay.ts";
import { Button, Dialog, Input } from "./ui.tsx";
import { Tag } from "./Tag.tsx";
import { pairText, translated } from "../i18n/catalog.ts";

type DocsTab = "blocks" | "placeholders" | "support";

/**
 * Interactive Block Reference, Placeholder Cheat Sheet, and Troubleshooting Guide.
 * Works both standalone from the app header and embedded inside the Block Editor with 1-click insert.
 */
export function BlockDocsDialog({
  open,
  onClose,
  onInsertBlock,
}: {
  open: boolean;
  onClose: () => void;
  onInsertBlock?: (entry: BlockCatalogEntry) => void;
}) {
  const { copy, locale } = useI18n();
  const say = useSay();
  const [tab, setTab] = useState<DocsTab>("blocks");
  const [category, setCategory] = useState<BlockCategorySlug | null>(null);
  const [query, setQuery] = useState("");

  const categories = translated(BLOCK_REFERENCE_COPY, "blockReference", locale).categories;
  const blocks = useMemo(() => searchBlockCatalog(query, category), [query, category]);
  const placeholders = useMemo(() => {
    return searchPlaceholders(query, locale);
  }, [query, locale]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={say("Block Reference & Support", "Référence des blocs et aide")}
      description={say(
        "Browse every visual block, message placeholder, and Discord troubleshooting tip.",
        "Parcourez tous les blocs, les placeholders des messages et les conseils de dépannage Discord.",
      )}
    >
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border bg-muted/40 p-1" role="tablist">
            {(
              [
                { id: "blocks", label: say("Blocks", "Blocs"), icon: BookOpen },
                {
                  id: "placeholders",
                  label: say("Placeholders", "Placeholders"),
                  icon: ShieldCheck,
                },
                { id: "support", label: say("Help & Support", "Aide et support"), icon: LifeBuoy },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {tab === "blocks" && (
            <span className="text-xs text-muted-foreground">
              {blocks.length} {blocks.length === 1 ? "block" : "blocks"}
            </span>
          )}
        </div>

        {tab !== "support" && (
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label={say("Search documentation", "Rechercher dans la documentation")}
              placeholder={
                tab === "blocks"
                  ? say(
                      "Search blocks (permission, cooldown, webhook, embed)…",
                      "Rechercher un bloc (permission, délai, webhook, embed)…",
                    )
                  : say(
                      "Filter placeholders ({user}, {cooldown}, {var:…})…",
                      "Filtrer les placeholders ({user}, {cooldown}, {var:…})…",
                    )
              }
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="pl-9"
            />
          </div>
        )}

        {tab === "blocks" && (
          <>
            <div
              className="flex flex-wrap gap-1.5"
              aria-label={say("Filter docs by category", "Filtrer la documentation par catégorie")}
            >
              <button
                type="button"
                aria-pressed={category === null}
                onClick={() => setCategory(null)}
                className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                  category === null
                    ? "border-line-strong bg-surface-3 text-ink shadow-raise"
                    : "border-border bg-background text-muted-foreground hover:bg-muted/70"
                }`}
              >
                {say("All categories", "Toutes les catégories")}
              </button>
              {BLOCK_CATEGORY_SLUG_LIST.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={category === cat}
                  onClick={() => setCategory(category === cat ? null : cat)}
                  className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                    category === cat
                      ? "border-line-strong bg-surface-3 text-ink shadow-raise"
                      : "border-border bg-background text-muted-foreground hover:bg-muted/70"
                  }`}
                >
                  {categories[cat].name}
                </button>
              ))}
            </div>

            <div className="max-h-[340px] divide-y overflow-y-auto rounded-lg border">
              {blocks.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  {say('No blocks match "{query}".', "Aucun bloc ne correspond à « {query} ».", {
                    query,
                  })}
                </p>
              ) : (
                blocks.map((entry) => (
                  <div
                    key={entry.type}
                    className="flex flex-wrap items-start justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: entry.colour }}
                          aria-hidden="true"
                        />
                        <span className="text-sm font-medium text-foreground">{entry.label}</span>
                        <Tag>{categories[entry.category].name}</Tag>
                      </div>
                      {entry.description && (
                        <p className="text-xs text-muted-foreground">{entry.description}</p>
                      )}
                    </div>
                    <BlockDocsLink locale={locale} entry={entry} label={copy.blockHelp.docsLink} />
                    {onInsertBlock && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          onInsertBlock(entry);
                          onClose();
                        }}
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                        {say("Insert", "Insérer")}
                      </Button>
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {tab === "placeholders" && (
          <div className="max-h-[380px] divide-y overflow-y-auto rounded-lg border">
            {placeholders.map((entry) => (
              <div
                key={entry.token}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <code className="rounded bg-muted px-1.5 py-0.5 font-mono font-semibold text-foreground">
                      {entry.token}
                    </code>
                    <Tag>{pairText(PLACEHOLDER_GROUP_NAMES[entry.group], locale)}</Tag>
                  </div>
                  <p className="text-muted-foreground">{pairText(entry.description, locale)}</p>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {copy.editor.variables.example(placeholderExample(entry, locale))}
                </span>
              </div>
            ))}
          </div>
        )}

        {tab === "support" && (
          <ul className="grid gap-2.5 sm:grid-cols-3">
            {[
              {
                href: publicRoutePath(locale, "docs/blocks"),
                title: copy.blockHelp.referenceTitle,
                text: copy.blockHelp.referenceText,
              },
              {
                href: publicRoutePath(locale, docPageKind("troubleshooting")),
                title: copy.blockHelp.troubleshootingTitle,
                text: copy.blockHelp.troubleshootingText,
              },
              {
                href: publicRoutePath(locale, "help"),
                title: copy.blockHelp.helpCenterTitle,
                text: copy.blockHelp.helpCenterText,
              },
            ].map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  target="_blank"
                  rel="noopener"
                  className="flex h-full flex-col rounded-lg border bg-muted/20 p-3.5 transition-colors hover:bg-muted/40"
                >
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
                    {item.title}
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </span>
                  <span className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {item.text}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

/** Opens a block's section of the block reference in a new tab, keeping the editor open. */
function BlockDocsLink({
  locale,
  entry,
  label,
}: {
  locale: Locale;
  entry: BlockCatalogEntry;
  label: (block: string) => string;
}) {
  return (
    <a
      href={blockDocsPath(locale, entry.category, entry.type)}
      target="_blank"
      rel="noopener"
      aria-label={label(entry.label)}
      title={label(entry.label)}
      className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <BookOpen className="size-4" aria-hidden="true" />
    </a>
  );
}
