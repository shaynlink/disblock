import { CornerDownLeft, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  type BlockCatalogEntry,
  type WorkspaceBlockSummary,
  getBlockCategories,
} from "../blocks/catalog.ts";
import { BLOCK_SNIPPETS, type BlockSnippet } from "../blocks/snippets.ts";
import { requiresPaidPlan } from "../blocks/discordCapabilities.ts";
import { useBlockSearch } from "../blocks/useBlockSearch.ts";
import { useI18n } from "../lib/useI18n.ts";
import { Dialog, Input } from "./ui.tsx";
import { Tag } from "./Tag.tsx";

export type BlockSearchMode = "add" | "workspace" | "snippets";

export function BlockSearchDialog({
  open,
  initialMode,
  workspaceBlocks,
  markPaidBlocks = false,
  favoriteBlockTypes = [],
  blockAliases = {},
  onClose,
  onInsertBlock,
  onInsertSnippet,
  onFocusBlock,
}: {
  open: boolean;
  initialMode: BlockSearchMode;
  workspaceBlocks: WorkspaceBlockSummary[];
  /** Tag gateway and schedule blocks "Pro", for a bot on Free. */
  markPaidBlocks?: boolean;
  favoriteBlockTypes?: readonly string[];
  blockAliases?: Readonly<Record<string, string>>;
  onClose: () => void;
  onInsertBlock: (entry: BlockCatalogEntry) => void;
  onInsertSnippet?: (snippet: BlockSnippet) => void;
  onFocusBlock: (blockId: string) => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title="Block palette"
      description="Search any Discord block or snippet to insert, or jump directly to a block in your bot."
    >
      {open && (
        <BlockSearchBody
          key={initialMode}
          initialMode={initialMode}
          workspaceBlocks={workspaceBlocks}
          markPaidBlocks={markPaidBlocks}
          favoriteBlockTypes={favoriteBlockTypes}
          blockAliases={blockAliases}
          onClose={onClose}
          onInsertBlock={onInsertBlock}
          onInsertSnippet={onInsertSnippet}
          onFocusBlock={onFocusBlock}
        />
      )}
    </Dialog>
  );
}

function BlockSearchBody({
  initialMode,
  workspaceBlocks,
  markPaidBlocks,
  favoriteBlockTypes,
  blockAliases,
  onClose,
  onInsertBlock,
  onInsertSnippet,
  onFocusBlock,
}: {
  initialMode: BlockSearchMode;
  workspaceBlocks: WorkspaceBlockSummary[];
  markPaidBlocks: boolean;
  favoriteBlockTypes: readonly string[];
  blockAliases: Readonly<Record<string, string>>;
  onClose: () => void;
  onInsertBlock: (entry: BlockCatalogEntry) => void;
  onInsertSnippet?: (snippet: BlockSnippet) => void;
  onFocusBlock: (blockId: string) => void;
}) {
  const { copy } = useI18n();
  const [mode, setMode] = useState<BlockSearchMode>(initialMode);
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const inputId = useId();
  const listboxId = useId();
  const optionIdPrefix = useId();

  const categories = useMemo(() => getBlockCategories(), []);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const searchedBlocks = useBlockSearch(query, selectedCategory);
  const addResults = useMemo(() => {
    const favorites = new Set(favoriteBlockTypes);
    return [...searchedBlocks].sort(
      (left, right) => Number(favorites.has(right.type)) - Number(favorites.has(left.type)),
    );
  }, [favoriteBlockTypes, searchedBlocks]);

  const workspaceResults = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      return workspaceBlocks;
    }
    return workspaceBlocks.filter((item) => {
      const text =
        `${item.label} ${item.category} ${item.type} ${item.type.replace(/_/g, " ")}`.toLowerCase();
      return tokens.every((token) => text.includes(token));
    });
  }, [query, workspaceBlocks]);

  const snippetResults = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      return BLOCK_SNIPPETS;
    }
    return BLOCK_SNIPPETS.filter((item) => {
      const text =
        `${item.title} ${item.category} ${item.description} ${item.searchText}`.toLowerCase();
      return tokens.every((token) => text.includes(token));
    });
  }, [query]);

  const resultCount =
    mode === "add"
      ? addResults.length
      : mode === "snippets"
        ? snippetResults.length
        : workspaceResults.length;
  const clampedActiveIndex = resultCount > 0 ? Math.min(activeIndex, resultCount - 1) : 0;

  useEffect(() => {
    const el = optionRefs.current[clampedActiveIndex];
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [clampedActiveIndex, resultCount]);

  const selectCurrent = (index: number) => {
    if (mode === "add") {
      const entry = addResults[index];
      if (entry) {
        onInsertBlock(entry);
        onClose();
      }
      return;
    }
    if (mode === "snippets") {
      const snippet = snippetResults[index];
      if (snippet && onInsertSnippet) {
        onInsertSnippet(snippet);
        onClose();
      }
      return;
    }
    const block = workspaceResults[index];
    if (block) {
      onFocusBlock(block.blockId);
      onClose();
    }
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (resultCount > 0) {
        setActiveIndex((clampedActiveIndex + 1) % resultCount);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (resultCount > 0) {
        setActiveIndex((clampedActiveIndex - 1 + resultCount) % resultCount);
      }
      return;
    }
    if (event.key === "Home") {
      if (resultCount > 0) {
        event.preventDefault();
        setActiveIndex(0);
      }
      return;
    }
    if (event.key === "End") {
      if (resultCount > 0) {
        event.preventDefault();
        setActiveIndex(resultCount - 1);
      }
      return;
    }
    if (event.key === "Enter") {
      if (resultCount > 0) {
        event.preventDefault();
        selectCurrent(clampedActiveIndex);
      }
    }
  };

  const activeOptionId = resultCount > 0 ? `${optionIdPrefix}-${clampedActiveIndex}` : undefined;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border bg-muted/40 p-1">
          <button
            type="button"
            aria-pressed={mode === "add"}
            onClick={() => {
              setMode("add");
              setActiveIndex(0);
              inputRef.current?.focus();
            }}
            className={`min-h-7 cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
              mode === "add"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Add block
          </button>
          <button
            type="button"
            aria-pressed={mode === "workspace"}
            onClick={() => {
              setMode("workspace");
              setActiveIndex(0);
              inputRef.current?.focus();
            }}
            className={`min-h-7 cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
              mode === "workspace"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            In workspace ({workspaceBlocks.length})
          </button>
          {onInsertSnippet && (
            <button
              type="button"
              aria-pressed={mode === "snippets"}
              onClick={() => {
                setMode("snippets");
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              className={`min-h-7 cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
                mode === "snippets"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Snippets ({BLOCK_SNIPPETS.length})
            </button>
          )}
        </div>
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {resultCount} {resultCount === 1 ? "result" : "results"}
        </span>
      </div>

      <div className="relative">
        <label htmlFor={inputId} className="visually-hidden">
          {mode === "add" ? "Search blocks to insert" : "Search blocks in workspace"}
        </label>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={inputRef}
          id={inputId}
          type="search"
          autoFocus
          role="combobox"
          aria-expanded={true}
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleInputKeyDown}
          placeholder={
            mode === "add"
              ? "Search triggers, embeds, buttons, moderation, variables…"
              : mode === "snippets"
                ? "Search reusable block snippets (guard, embed, confirm, XP)…"
                : "Filter triggers or blocks in this bot…"
          }
          className="h-10 pl-9"
        />
      </div>

      {mode === "add" && (
        <div className="flex flex-wrap gap-1.5" aria-label="Filter by category">
          <button
            type="button"
            aria-pressed={selectedCategory === null}
            onClick={() => {
              setSelectedCategory(null);
              setActiveIndex(0);
            }}
            className={`min-h-7 cursor-pointer rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
              selectedCategory === null
                ? "border-line-strong bg-surface-3 text-ink shadow-raise"
                : "border-border bg-background text-muted-foreground hover:bg-muted/70 hover:text-foreground"
            }`}
          >
            All
          </button>
          {categories.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSelectedCategory(active ? null : category);
                  setActiveIndex(0);
                }}
                className={`min-h-7 cursor-pointer rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
                  active
                    ? "border-line-strong bg-surface-3 text-ink shadow-raise"
                    : "border-border bg-background text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      )}

      <div
        id={listboxId}
        role="listbox"
        aria-label={mode === "add" ? "Available blocks" : "Blocks in workspace"}
        className="max-h-[340px] space-y-1 overflow-y-auto rounded-lg border bg-muted/20 p-1.5"
      >
        {resultCount === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">
            {mode === "add"
              ? "No blocks match that search."
              : mode === "snippets"
                ? "No snippets match that search."
                : "No blocks in this workspace match that filter."}
          </p>
        ) : mode === "add" ? (
          addResults.map((entry, index) => {
            const active = index === clampedActiveIndex;
            return (
              <button
                key={entry.type}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                id={`${optionIdPrefix}-${index}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={active}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => selectCurrent(index)}
                className={`flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-left transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
                  active ? "bg-accent text-accent-foreground" : "hover:bg-accent/60"
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: entry.colour }}
                    />
                    <span className="text-sm font-medium">
                      {blockAliases[entry.type] || entry.label}
                    </span>
                    {blockAliases[entry.type] && (
                      <span className="text-xs text-muted-foreground">{entry.label}</span>
                    )}
                    <Tag>{entry.category}</Tag>
                    {favoriteBlockTypes.includes(entry.type) && <Tag tone="accent">Favorite</Tag>}
                    {markPaidBlocks && requiresPaidPlan(entry.type) && (
                      <Tag tone="accent" title={copy.plans.paidBlockHint}>
                        {copy.plans.paidBadge}
                      </Tag>
                    )}
                  </div>
                  {entry.description && (
                    <p className="truncate text-xs text-muted-foreground">{entry.description}</p>
                  )}
                </div>
                <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
                  Insert
                  <CornerDownLeft aria-hidden="true" className="size-3.5" />
                </span>
              </button>
            );
          })
        ) : mode === "snippets" ? (
          snippetResults.map((snippet, index) => {
            const active = index === clampedActiveIndex;
            return (
              <button
                key={snippet.id}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                id={`${optionIdPrefix}-${index}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={active}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => selectCurrent(index)}
                className={`flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-left transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
                  active ? "bg-accent text-accent-foreground" : "hover:bg-accent/60"
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: snippet.colour }}
                    />
                    <span className="text-sm font-medium">{snippet.title}</span>
                    <Tag>{snippet.category}</Tag>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">{snippet.description}</p>
                </div>
                <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
                  Insert snippet
                  <CornerDownLeft aria-hidden="true" className="size-3.5" />
                </span>
              </button>
            );
          })
        ) : (
          workspaceResults.map((item, index) => {
            const active = index === clampedActiveIndex;
            return (
              <button
                key={item.blockId}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                id={`${optionIdPrefix}-${index}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={active}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => selectCurrent(index)}
                className={`flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-left transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
                  active ? "bg-accent text-accent-foreground" : "hover:bg-accent/60"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.colour }}
                  />
                  <span className="truncate text-sm font-medium">{item.label}</span>
                  <Tag>{item.category}</Tag>
                  {item.disabled && <Tag>Disabled</Tag>}
                </div>
                <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
                  Jump
                  <CornerDownLeft aria-hidden="true" className="size-3.5" />
                </span>
              </button>
            );
          })
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground">
        <span>
          Tip: select a block first to auto-connect new actions, options, embeds, or buttons.
        </span>
        <span className="flex items-center gap-2">
          <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px]">↑↓</kbd>
          navigate
          <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px]">Enter</kbd>
          select
          <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px]">Esc</kbd>
          close
        </span>
      </div>
    </div>
  );
}
