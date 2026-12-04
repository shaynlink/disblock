import { BookOpen, ExternalLink, LifeBuoy, Plus, Search, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import {
  type BlockCatalogEntry,
  getBlockCategories,
  searchBlockCatalog,
} from "../blocks/catalog.ts";
import { PLACEHOLDER_ENTRIES } from "../blocks/placeholders.ts";
import { publicRoutePath } from "../data/publicRoutes.ts";
import { useI18n } from "../lib/useI18n.ts";
import { Button, Dialog, Input } from "./ui.tsx";
import { Tag } from "./Tag.tsx";

type DocsTab = "blocks" | "placeholders" | "support";

const TROUBLESHOOTING_ITEMS = [
  {
    title: "Slash command not showing up or grayed out",
    detail:
      "Check the 'who can run' permission on the slash command block. Wait up to a minute after saving for Discord global command propagation, or verify Bot scope & applications.commands in your invite URL.",
  },
  {
    title: "Member join or message triggers never fire",
    detail:
      "Open Settings → Privileged intents and confirm Server Members Intent and Message Content Intent are enabled in your Discord Developer Portal.",
  },
  {
    title: "Missing Permissions (HTTP 403) when moderating or posting",
    detail:
      "Move the bot's Discord role above any target roles it assigns or moderates, and re-invite using Settings → Add to a server for updated permission bitmasks.",
  },
  {
    title: "Bot token rejected or bot disconnects with 4004",
    detail:
      "Paste the reset token directly in Settings → Bot token without deleting your bot or losing saved blocks and variables.",
  },
] as const;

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
  const { locale } = useI18n();
  const [tab, setTab] = useState<DocsTab>("blocks");
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const categories = useMemo(() => getBlockCategories(), []);
  const blocks = useMemo(() => searchBlockCatalog(query, category), [query, category]);
  const placeholders = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PLACEHOLDER_ENTRIES;
    return PLACEHOLDER_ENTRIES.filter((entry) =>
      `${entry.token} ${entry.category} ${entry.description}`.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title="Block Reference & Support"
      description="Browse every visual block, message placeholder, and Discord troubleshooting tip."
    >
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border bg-muted/40 p-1" role="tablist">
            {(
              [
                { id: "blocks", label: "Blocks", icon: BookOpen },
                { id: "placeholders", label: "Placeholders", icon: ShieldCheck },
                { id: "support", label: "Help & Support", icon: LifeBuoy },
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
              aria-label="Search documentation"
              placeholder={
                tab === "blocks"
                  ? "Search blocks (permission, cooldown, webhook, embed)…"
                  : "Filter placeholders ({user}, {cooldown}, {var:…})…"
              }
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="pl-9"
            />
          </div>
        )}

        {tab === "blocks" && (
          <>
            <div className="flex flex-wrap gap-1.5" aria-label="Filter docs by category">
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
                All categories
              </button>
              {categories.map((cat) => (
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
                  {cat}
                </button>
              ))}
            </div>

            <div className="max-h-[340px] divide-y overflow-y-auto rounded-lg border">
              {blocks.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  No blocks match "{query}".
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
                        <Tag>{entry.category}</Tag>
                      </div>
                      {entry.description && (
                        <p className="text-xs text-muted-foreground">{entry.description}</p>
                      )}
                    </div>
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
                        Insert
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
                    <Tag>{entry.category}</Tag>
                  </div>
                  <p className="text-muted-foreground">{entry.description}</p>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                  e.g. {entry.example}
                </span>
              </div>
            ))}
          </div>
        )}

        {tab === "support" && (
          <div className="grid gap-3">
            <div className="grid gap-2.5 sm:grid-cols-2">
              {TROUBLESHOOTING_ITEMS.map((item) => (
                <div key={item.title} className="rounded-lg border bg-muted/20 p-3.5">
                  <p className="text-sm font-medium text-foreground">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-4 py-3 text-xs">
              <div>
                <p className="font-medium text-foreground">Help center & guides</p>
                <p className="text-muted-foreground">
                  Step-by-step guides for setup, intents, plans and limits, and every
                  troubleshooting fix.
                </p>
              </div>
              <a
                href={publicRoutePath(locale, "help")}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-spark-ink hover:underline"
              >
                Open the help center
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
