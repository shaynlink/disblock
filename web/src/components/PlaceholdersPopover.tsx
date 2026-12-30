import { Braces, Check, Copy, Search } from "lucide-react";
import { useMemo, useState } from "react";
import {
  PLACEHOLDER_GROUPS,
  PLACEHOLDER_GROUP_NAMES,
  type PlaceholderGroup,
  searchPlaceholders,
  placeholderExample,
} from "../blocks/placeholders.ts";
import { useI18n } from "../lib/useI18n.ts";
import { Tag } from "./Tag.tsx";
import { Button, Dialog, Input } from "./ui.tsx";
import { pairText } from "../i18n/catalog.ts";

/** Toolbar button and dialog listing every variable a text can use, to search and copy. */
export function PlaceholdersPopover({
  open: controlledOpen,
  onOpenChange,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
} = {}) {
  const { copy, locale } = useI18n();
  const text = copy.editor.variables;
  const [internalOpen, setInternalOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<PlaceholderGroup | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  const entries = useMemo(
    () =>
      searchPlaceholders(query, locale).filter((entry) => group === null || entry.group === group),
    [query, locale, group],
  );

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
      // The browser refuses the clipboard outside a secure page or without focus.
    }
  };

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        title={text.list.buttonTitle}
        aria-label={text.list.button}
        className="w-7 px-0"
      >
        <Braces aria-hidden="true" />
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={text.list.title}
        description={text.list.description}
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
              aria-label={text.search}
              placeholder={text.search}
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {([null, ...PLACEHOLDER_GROUPS] as const).map((item) => (
              <button
                key={item ?? "all"}
                type="button"
                aria-pressed={group === item}
                onClick={() => setGroup(item)}
                className={
                  group === item
                    ? "cursor-pointer rounded-md bg-surface-3 px-2.5 py-1 text-xs font-medium text-ink shadow-raise"
                    : "cursor-pointer rounded-md border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted"
                }
              >
                {item ? pairText(PLACEHOLDER_GROUP_NAMES[item], locale) : text.list.all}
              </button>
            ))}
          </div>

          <div className="max-h-[50dvh] divide-y overflow-y-auto rounded-lg border">
            {entries.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">{text.noMatch(query)}</p>
            ) : (
              entries.map((entry) => {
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
                        <Tag>{text.types[entry.type]}</Tag>
                        <span className="text-[11px] text-muted-foreground">
                          {pairText(PLACEHOLDER_GROUP_NAMES[entry.group], locale)}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {pairText(entry.description, locale)} ·{" "}
                        <span className="font-mono">
                          {text.example(placeholderExample(entry, locale))}
                        </span>
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void copyToken(entry.token)}
                      aria-label={text.list.copyToken(entry.token)}
                    >
                      {copied ? (
                        <>
                          <Check className="size-3.5 text-spark-ink" aria-hidden="true" />
                          {text.list.copied}
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" aria-hidden="true" />
                          {text.list.copy}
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
