import { useMemo, useState } from "react";
import { Braces, Check, Copy, Search } from "lucide-react";
import { PLACEHOLDER_ENTRIES } from "../blocks/placeholders.ts";
import { Button, Dialog, Input } from "./ui.tsx";

const CATEGORIES = [
  "All",
  "User & Role",
  "Channel & Message",
  "Command & UI",
  "Created Resources",
  "Variables",
] as const;

/**
 * Toolbar trigger + searchable reference dialog listing all dynamic Disblock placeholders.
 */
export function PlaceholdersPopover({
  open: controlledOpen,
  onOpenChange,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
} = {}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PLACEHOLDER_ENTRIES.filter((entry) => {
      if (category !== "All" && entry.category !== category) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        entry.token.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  const copyToken = async (token: string) => {
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(token);
      setCopiedToken(token);
      window.setTimeout(() => {
        setCopiedToken((current) => (current === token ? null : current));
      }, 1500);
    } catch {
      // Clipboard API requires secure context / focus permissions.
    }
  };

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        title="Browse dynamic placeholders"
        aria-label="Placeholders"
        className="w-7 px-0"
      >
        <Braces aria-hidden="true" />
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Dynamic placeholders"
        description="Click Copy to grab a placeholder token and paste it into any text, embed, channel ID, or role ID field."
        size="xl"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search placeholders (e.g. created.channel, option, var)…"
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={
                  category === cat
                    ? "cursor-pointer rounded-md bg-surface-3 px-2.5 py-1 text-xs font-medium text-ink shadow-raise"
                    : "cursor-pointer rounded-md border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted"
                }
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="max-h-[50dvh] divide-y overflow-y-auto rounded-lg border">
            {filtered.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                No placeholders match "{query}".
              </p>
            ) : (
              filtered.map((entry) => {
                const copied = copiedToken === entry.token;
                return (
                  <div
                    key={entry.token}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground">
                          {entry.token}
                        </code>
                        <span className="text-[11px] text-muted-foreground">{entry.category}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {entry.description} · e.g.{" "}
                        <span className="font-mono">{entry.example}</span>
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void copyToken(entry.token)}
                      aria-label={`Copy ${entry.token}`}
                    >
                      {copied ? (
                        <>
                          <Check className="size-3.5 text-spark-ink" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" aria-hidden="true" />
                          Copy
                        </>
                      )}
                    </Button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Dialog>
    </>
  );
}
