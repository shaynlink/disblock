import { useState } from "react";
import { Check, ChevronDown, Clock, Copy, Play } from "lucide-react";
import { findHandlerIndexByTriggerLabel } from "../blocks/activity.ts";
import { cn } from "../lib/styles.ts";
import type { ExecutionEntry, Program } from "../types.ts";
import { Badge, Button } from "./ui.tsx";

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "medium" });

/**
 * Renders execution log entries with expandable error/metadata details and optional Simulate replay.
 */
export function ActivityList({
  entries,
  program,
  onReplay,
  emptyMessage = "Nothing ran yet. Use one of your bot's triggers in Discord and it shows up here.",
}: {
  entries: ExecutionEntry[];
  program?: Program;
  onReplay?: (entry: ExecutionEntry, handlerIndex: number | null) => void;
  emptyMessage?: string;
}) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  if (entries.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        {emptyMessage}
      </p>
    );
  }

  const copyError = async (entry: ExecutionEntry) => {
    if (!entry.error || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(entry.error);
      setCopiedId(entry.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === entry.id ? null : prev)), 1800);
    } catch {
      // Clipboard write may fail without secure context or permissions.
    }
  };

  return (
    <ul className="space-y-2">
      {entries.map((entry) => {
        const expanded = expandedId === entry.id;
        const matchedIndex = program
          ? findHandlerIndexByTriggerLabel(program, entry.trigger)
          : null;
        return (
          <li key={entry.id} className="rounded-lg border bg-card">
            <div className="flex flex-wrap items-start gap-3 p-3">
              <span
                className={cn(
                  "mt-1.5 size-2 shrink-0 rounded-full",
                  entry.success ? "bg-green-500" : "bg-red-500",
                )}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge
                    className={
                      entry.success
                        ? "bg-green-500/15 text-green-700"
                        : "bg-destructive/15 text-destructive"
                    }
                  >
                    {entry.success ? "Success" : "Failed"}
                  </Badge>
                  <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium">
                    {entry.trigger}
                  </code>
                  <span className="text-xs text-muted-foreground">Run #{entry.id}</span>
                </div>
                {entry.error && (
                  <p className={cn("mt-1.5 text-sm text-destructive", !expanded && "line-clamp-2")}>
                    {entry.error}
                  </p>
                )}
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Clock className="size-3" />
                  <span>{timeFormat.format(new Date(entry.created_at))}</span>
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="mr-1 text-sm font-semibold tabular-nums whitespace-nowrap">
                  {entry.duration_ms}ms
                </span>
                {onReplay && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onReplay(entry, matchedIndex)}
                    title={
                      matchedIndex !== null
                        ? `Replay handler #${matchedIndex + 1} in Simulate`
                        : "Open Simulate in Block Editor"
                    }
                  >
                    <Play className="size-3.5" />
                    Replay
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : entry.id)}
                  aria-expanded={expanded}
                  aria-label={expanded ? "Hide run details" : "Show run details"}
                  className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <ChevronDown
                    className={cn("size-4 transition-transform", expanded && "rotate-180")}
                  />
                </button>
              </div>
            </div>
            {expanded && (
              <div className="space-y-2 border-t bg-muted/30 px-3 py-2.5 text-xs">
                <dl className="grid gap-2 sm:grid-cols-4">
                  <div>
                    <dt className="text-muted-foreground">Execution ID</dt>
                    <dd className="font-mono font-medium">#{entry.id}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Trigger</dt>
                    <dd className="font-mono">{entry.trigger}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Duration</dt>
                    <dd className="font-mono">{entry.duration_ms}ms</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Timestamp (UTC)</dt>
                    <dd className="font-mono">{entry.created_at}</dd>
                  </div>
                </dl>
                {entry.error && (
                  <div className="rounded-md border border-destructive/30 bg-destructive/5 p-2.5">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-medium text-destructive">Error output</span>
                      <button
                        type="button"
                        onClick={() => copyError(entry)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        {copiedId === entry.id ? (
                          <>
                            <Check className="size-3 text-green-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="size-3" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="whitespace-pre-wrap break-words font-mono text-[11px] text-destructive">
                      {entry.error}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
