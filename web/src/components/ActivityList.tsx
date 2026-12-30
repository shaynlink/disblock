import { useState } from "react";
import { Check, ChevronDown, Clock, Copy, Play } from "lucide-react";
import { findHandlerIndexByTriggerLabel, loggedTriggerLabel } from "../blocks/activity.ts";
import { formatLocale } from "../lib/plan.ts";
import { savedText } from "../lib/say.ts";
import { cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import { useSay } from "../lib/useSay.ts";
import type { ExecutionEntry, Program } from "../types.ts";
import { Button } from "./ui.tsx";
import { Tag } from "./Tag.tsx";

/**
 * Renders execution log entries with expandable error/metadata details and optional Simulate replay.
 */
export function ActivityList({
  entries,
  program,
  onReplay,
  emptyMessage,
}: {
  entries: ExecutionEntry[];
  program?: Program;
  onReplay?: (entry: ExecutionEntry, handlerIndex: number | null) => void;
  emptyMessage?: string;
}) {
  const { locale } = useI18n();
  const say = useSay();
  const timeFormat = new Intl.DateTimeFormat(formatLocale(locale), {
    dateStyle: "short",
    timeStyle: "medium",
  });
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  if (entries.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-line-strong p-6 text-center text-sm text-ink-muted">
        {emptyMessage ??
          say(
            "Nothing ran yet. Use one of your bot's triggers in Discord and it shows up here.",
            "Rien ne s'est encore exécuté. Utilisez un des déclencheurs de votre bot dans Discord et il apparaîtra ici.",
          )}
      </p>
    );
  }

  const copyError = async (entry: ExecutionEntry) => {
    const error = savedText(entry.error, entry.error_fr, locale);
    if (!error || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(error);
      setCopiedId(entry.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === entry.id ? null : prev)), 1800);
    } catch {
      // Clipboard write may fail without secure context or permissions.
    }
  };

  return (
    <ul className="overflow-hidden rounded-lg border border-line">
      {entries.map((entry) => {
        const expanded = expandedId === entry.id;
        const matchedIndex = program
          ? findHandlerIndexByTriggerLabel(program, entry.trigger)
          : null;
        return (
          <li
            key={entry.id}
            className={cn(
              "border-b border-line bg-surface-1 last:border-b-0",
              !entry.success && "bg-danger-soft",
            )}
          >
            <div className="flex flex-wrap items-start gap-3 p-3">
              <span
                className={cn(
                  "mt-1.5 shrink-0",
                  entry.success
                    ? "size-2 rounded-full bg-status-online"
                    : "size-[7px] rotate-45 rounded-[1px] bg-status-error",
                )}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Tag tone={entry.success ? "accent" : "danger"}>
                    {entry.success ? say("Success", "Réussie") : say("Failed", "Échouée")}
                  </Tag>
                  <code className="rounded-xs bg-surface-3 px-1.5 py-0.5 font-mono text-xs font-medium">
                    {loggedTriggerLabel(entry.trigger, locale)}
                  </code>
                  <span className="text-xs text-muted-foreground">
                    {say("Run #{entryId}", "Exécution n° {entryId}", { entryId: entry.id })}
                  </span>
                </div>
                {entry.error && (
                  <p className={cn("mt-1.5 text-sm text-danger", !expanded && "line-clamp-2")}>
                    {savedText(entry.error, entry.error_fr, locale)}
                  </p>
                )}
                <p className="mt-1 flex items-center gap-1.5 font-mono text-xs text-ink-muted">
                  <Clock className="size-3" />
                  <span>{timeFormat.format(new Date(entry.created_at))}</span>
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="mr-1 font-mono text-xs font-medium text-ink-muted tabular-nums whitespace-nowrap">
                  {entry.duration_ms} ms
                </span>
                {onReplay && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onReplay(entry, matchedIndex)}
                    title={
                      matchedIndex !== null
                        ? say(
                            "Replay handler #{value} in Simulate",
                            "Rejouer le déclencheur n° {value} dans Simuler",
                            { value: matchedIndex + 1 },
                          )
                        : say(
                            "Open Simulate in Block Editor",
                            "Ouvrir Simuler dans l'éditeur de blocs",
                          )
                    }
                  >
                    <Play className="size-3.5" />
                    {say("Replay", "Rejouer")}
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : entry.id)}
                  aria-expanded={expanded}
                  aria-label={
                    expanded
                      ? say("Hide run details", "Masquer les détails de l'exécution")
                      : say("Show run details", "Afficher les détails de l'exécution")
                  }
                  className="inline-flex size-7 cursor-pointer items-center justify-center rounded-sm text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink"
                >
                  <ChevronDown
                    className={cn("size-4 transition-transform", expanded && "rotate-180")}
                  />
                </button>
              </div>
            </div>
            {expanded && (
              <div className="space-y-2 border-t border-line bg-surface-0 px-3 py-2.5 text-xs">
                <dl className="grid gap-2 sm:grid-cols-4">
                  <div>
                    <dt className="text-muted-foreground">
                      {say("Execution ID", "ID d'exécution")}
                    </dt>
                    <dd className="font-mono font-medium">#{entry.id}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{say("Trigger", "Déclencheur")}</dt>
                    <dd className="font-mono">{loggedTriggerLabel(entry.trigger, locale)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{say("Duration", "Durée")}</dt>
                    <dd className="font-mono">{entry.duration_ms} ms</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">
                      {say("Timestamp (UTC)", "Date (UTC)")}
                    </dt>
                    <dd className="font-mono">{entry.created_at}</dd>
                  </div>
                </dl>
                {entry.error && (
                  <div className="rounded-md bg-danger-soft p-2.5">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-medium text-danger">
                        {say("Error output", "Détail de l'erreur")}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyError(entry)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-xs px-1.5 py-0.5 text-[11px] text-ink-muted hover:bg-surface-3 hover:text-ink"
                      >
                        {copiedId === entry.id ? (
                          <>
                            <Check className="size-3 text-spark-ink" />
                            {say("Copied", "Copié")}
                          </>
                        ) : (
                          <>
                            <Copy className="size-3" />
                            {say("Copy", "Copier")}
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="font-mono text-[11px] break-words whitespace-pre-wrap text-danger">
                      {savedText(entry.error, entry.error_fr, locale)}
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
