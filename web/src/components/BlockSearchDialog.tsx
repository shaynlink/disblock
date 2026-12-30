import { CornerDownLeft, Search } from "lucide-react";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import type { BlockCatalogEntry, WorkspaceBlockSummary } from "../blocks/catalog.ts";
import { PLACEHOLDER_GROUP_NAMES } from "../blocks/placeholders.ts";
import { BLOCK_CATEGORY_SLUG_LIST, type BlockCategorySlug } from "../data/blockCategories.ts";
import { BLOCK_REFERENCE_COPY } from "../data/blockReferenceCopy.ts";
import { blockSnippets, type BlockSnippet } from "../blocks/snippets.ts";
import { requiresPaidPlan } from "../blocks/discordCapabilities.ts";
import type { TemplateId } from "../blocks/templateCatalog.ts";
import { useI18n } from "../lib/useI18n.ts";
import { useSay } from "../lib/useSay.ts";
import type { SearchKind } from "../search/searchDocuments.ts";
import { type SearchResult, searchResults } from "../search/searchResults.ts";
import { useEditorSearch } from "../search/useEditorSearch.ts";
import { Dialog, Input } from "./ui.tsx";
import { Tag } from "./Tag.tsx";
import { pairText, translated } from "../i18n/catalog.ts";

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
  onOpenTemplate,
  onFocusBlock,
}: {
  open: boolean;
  initialMode: BlockSearchMode;
  workspaceBlocks: WorkspaceBlockSummary[];
  /** Tag gateway and schedule blocks, for a bot whose plan leaves them out. */
  markPaidBlocks?: boolean;
  favoriteBlockTypes?: readonly string[];
  blockAliases?: Readonly<Record<string, string>>;
  onClose: () => void;
  onInsertBlock: (entry: BlockCatalogEntry) => void;
  onInsertSnippet?: (snippet: BlockSnippet) => void;
  onOpenTemplate?: (id: TemplateId) => void;
  onFocusBlock: (blockId: string) => void;
}) {
  const text = useI18n().copy.editor.search;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={text.title}
      description={text.description}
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
          onOpenTemplate={onOpenTemplate}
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
  favoriteBlockTypes: _favoriteBlockTypes,
  blockAliases: _blockAliases,
  onClose,
  onInsertBlock,
  onInsertSnippet,
  onOpenTemplate,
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
  onOpenTemplate?: (id: TemplateId) => void;
  onFocusBlock: (blockId: string) => void;
}) {
  const { copy, locale } = useI18n();
  const say = useSay();
  const snippets = blockSnippets(locale);
  const text = copy.editor.search;
  const [mode, setMode] = useState<BlockSearchMode>(initialMode);
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<BlockCategorySlug | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [status, setStatus] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const inputId = useId();
  const listboxId = useId();
  const optionIdPrefix = useId();
  const groupIdPrefix = useId();

  const categories = translated(BLOCK_REFERENCE_COPY, "blockReference", locale).categories;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const search = useEditorSearch(mode === "add" ? query : "", locale);

  const allResults = useMemo(
    () =>
      searchResults({
        query,
        category: selectedCategory,
        locale,
        hits: search.hits,
        documents: search.documents,
        withSnippets: onInsertSnippet !== undefined,
        withTemplates: onOpenTemplate !== undefined,
      }),
    [
      query,
      selectedCategory,
      locale,
      search.hits,
      search.documents,
      onInsertSnippet,
      onOpenTemplate,
    ],
  );

  const workspaceResults = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      return workspaceBlocks;
    }
    return workspaceBlocks.filter((item) => {
      const itemText =
        `${item.label} ${categories[item.category].name} ${item.type} ${item.type.replace(/_/g, " ")}`.toLowerCase();
      return tokens.every((token) => itemText.includes(token));
    });
  }, [query, workspaceBlocks, categories]);

  const snippetResults = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      return snippets;
    }
    return snippets.filter((item) => {
      const itemText =
        `${item.title} ${categories[item.category].name} ${item.description} ${item.searchText}`.toLowerCase();
      return tokens.every((token) => itemText.includes(token));
    });
  }, [query, categories, snippets]);

  const resultCount =
    mode === "add"
      ? allResults.length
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

  const runResult = (item: SearchResult) => {
    switch (item.kind) {
      case "block":
        onInsertBlock(item.entry);
        onClose();
        return;
      case "snippet":
        onInsertSnippet?.(item.snippet);
        onClose();
        return;
      case "template":
        onOpenTemplate?.(item.template.id);
        onClose();
        return;
      case "placeholder":
        void copyText(item.entry.token).then((copied) =>
          setStatus(copied ? text.copied(item.entry.token) : text.copyFailed),
        );
        return;
      case "doc":
        window.open(item.href, "_blank", "noopener,noreferrer");
        onClose();
    }
  };

  const selectCurrent = (index: number) => {
    if (mode === "add") {
      const item = allResults[index];
      if (item) {
        runResult(item);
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

  const switchMode = (next: BlockSearchMode) => {
    setMode(next);
    setActiveIndex(0);
    setStatus(null);
    inputRef.current?.focus();
  };

  const option = (index: number, key: string, content: ReactNode, action: string) => {
    const active = index === clampedActiveIndex;
    return (
      <button
        key={key}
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
        {content}
        <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
          {action}
          <CornerDownLeft aria-hidden="true" className="size-3.5" />
        </span>
      </button>
    );
  };

  const resultContent = (item: SearchResult): { content: ReactNode; action: string } => {
    switch (item.kind) {
      case "block":
        return {
          action: text.insert,
          content: (
            <ResultText
              colour={item.entry.colour}
              title={item.entry.label}
              tags={
                <>
                  <Tag>{categories[item.entry.category].name}</Tag>
                  {markPaidBlocks && requiresPaidPlan(item.entry.type) && (
                    <Tag tone="accent" title={copy.plans.paidBlockHint}>
                      {copy.plans.paidBadge}
                    </Tag>
                  )}
                </>
              }
              detail={search.translatedBlocks?.[item.entry.type] ?? item.entry.description}
            />
          ),
        };
      case "snippet":
        return {
          action: text.insertSnippet,
          content: (
            <ResultText
              colour={item.snippet.colour}
              title={item.snippet.title}
              tags={<Tag>{categories[item.snippet.category].name}</Tag>}
              detail={item.snippet.description}
            />
          ),
        };
      case "template":
        return {
          action: text.openTemplate,
          content: (
            <ResultText
              title={item.template.name}
              tags={
                <>
                  <Tag>{item.template.category}</Tag>
                  {item.template.plan === "paid" && (
                    <Tag tone="accent" title={copy.plans.paidBlockHint}>
                      {copy.plans.paidBadge}
                    </Tag>
                  )}
                </>
              }
              detail={item.template.summary}
            />
          ),
        };
      case "placeholder":
        return {
          action: text.copy,
          content: (
            <ResultText
              title={<code className="font-mono text-[13px]">{item.entry.token}</code>}
              tags={<Tag>{pairText(PLACEHOLDER_GROUP_NAMES[item.entry.group], locale)}</Tag>}
              detail={pairText(item.entry.description, locale)}
            />
          ),
        };
      case "doc":
        return {
          action: text.openDoc,
          content: <ResultText title={item.doc.title} detail={item.excerpt} />,
        };
    }
  };

  const groupedResults = () => {
    const groups: Array<{ kind: SearchKind; items: Array<{ item: SearchResult; index: number }> }> =
      [];
    allResults.forEach((item, index) => {
      const last = groups.at(-1);
      if (last?.kind === item.kind) {
        last.items.push({ item, index });
      } else {
        groups.push({ kind: item.kind, items: [{ item, index }] });
      }
    });
    return groups.map((group) => {
      const labelId = `${groupIdPrefix}-${group.kind}`;
      return (
        <div key={group.kind} role="group" aria-labelledby={labelId} className="space-y-1">
          <p
            id={labelId}
            className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-[0.08em] text-ink-muted uppercase"
          >
            {text.groups[group.kind]}
          </p>
          {group.items.map(({ item, index }) => {
            const { content, action } = resultContent(item);
            return option(index, item.id, content, action);
          })}
        </div>
      );
    });
  };

  const modeButton = (value: BlockSearchMode, label: string) => (
    <button
      type="button"
      aria-pressed={mode === value}
      onClick={() => switchMode(value)}
      className={`min-h-7 cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
        mode === value
          ? "bg-background text-foreground shadow-xs"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border bg-muted/40 p-1">
          {modeButton("add", text.modeAll)}
          {modeButton("workspace", text.modeWorkspace(workspaceBlocks.length))}
          {onInsertSnippet && modeButton("snippets", text.modeSnippets(snippets.length))}
        </div>
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {text.results(resultCount)}
        </span>
      </div>

      <div className="relative">
        <label htmlFor={inputId} className="visually-hidden">
          {mode === "add"
            ? text.inputLabelAll
            : mode === "snippets"
              ? text.inputLabelSnippets
              : text.inputLabelWorkspace}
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
            setStatus(null);
          }}
          onKeyDown={handleInputKeyDown}
          placeholder={
            mode === "add"
              ? text.placeholderAll
              : mode === "snippets"
                ? text.placeholderSnippets
                : text.placeholderWorkspace
          }
          className="h-10 pl-9"
        />
      </div>

      {mode === "add" && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={text.categoryFilter}>
          <CategoryChip
            active={selectedCategory === null}
            onClick={() => {
              setSelectedCategory(null);
              setActiveIndex(0);
            }}
          >
            {text.allCategories}
          </CategoryChip>
          {BLOCK_CATEGORY_SLUG_LIST.map((category) => {
            const active = selectedCategory === category;
            return (
              <CategoryChip
                key={category}
                active={active}
                onClick={() => {
                  setSelectedCategory(active ? null : category);
                  setActiveIndex(0);
                }}
              >
                {categories[category].name}
              </CategoryChip>
            );
          })}
        </div>
      )}

      <div
        id={listboxId}
        role="listbox"
        aria-label={
          mode === "add"
            ? text.listAll
            : mode === "snippets"
              ? text.listSnippets
              : text.listWorkspace
        }
        className="max-h-[340px] space-y-1 overflow-y-auto rounded-lg border bg-muted/20 p-1.5"
      >
        {resultCount === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">
            {mode === "add"
              ? text.emptyAll
              : mode === "snippets"
                ? text.emptySnippets
                : text.emptyWorkspace}
          </p>
        ) : mode === "add" ? (
          groupedResults()
        ) : mode === "snippets" ? (
          snippetResults.map((snippet, index) =>
            option(
              index,
              snippet.id,
              <ResultText
                colour={snippet.colour}
                title={snippet.title}
                tags={<Tag>{categories[snippet.category].name}</Tag>}
                detail={snippet.description}
              />,
              text.insertSnippet,
            ),
          )
        ) : (
          workspaceResults.map((item, index) =>
            option(
              index,
              item.blockId,
              <ResultText
                colour={item.colour}
                title={item.label}
                tags={
                  <>
                    <Tag>{categories[item.category].name}</Tag>
                    {item.disabled && <Tag>{text.disabled}</Tag>}
                  </>
                }
              />,
              text.jump,
            ),
          )
        )}
      </div>

      <p role="status" className="text-xs text-spark-ink empty:hidden">
        {status}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground">
        <span>{mode === "add" && search.meaning ? text.meaning : text.tip}</span>
        <span className="flex items-center gap-2">
          <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px]">↑↓</kbd>
          {text.navigate}
          <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px]">
            {say("Enter", "Entrée")}
          </kbd>
          {text.select}
          <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px]">
            {say("Esc", "Échap")}
          </kbd>
          {text.close}
        </span>
      </div>
    </div>
  );
}

function CategoryChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-7 cursor-pointer rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
        active
          ? "border-line-strong bg-surface-3 text-ink shadow-raise"
          : "border-border bg-background text-muted-foreground hover:bg-muted/70 hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function ResultText({
  colour,
  title,
  tags,
  detail,
}: {
  colour?: string;
  title: ReactNode;
  tags?: ReactNode;
  detail?: string;
}) {
  return (
    <div className="min-w-0 space-y-0.5">
      <div className="flex flex-wrap items-center gap-2">
        {colour && (
          <span
            aria-hidden="true"
            className="size-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: colour }}
          />
        )}
        <span className="text-sm font-medium">{title}</span>
        {tags}
      </div>
      {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}
