import { type ReactNode, useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { loggedTriggerLabel } from "../../../blocks/activity.ts";
import { formatLocale } from "../../../lib/plan.ts";
import { cn } from "../../../lib/styles.ts";
import { useI18n } from "../../../lib/useI18n.ts";
import type { ExecutionEntry } from "../../../types.ts";
import { RunTraceView } from "./RunTraceView.tsx";
import { formatDuration } from "./figures.ts";

/** A run in a list: a click shows its trace. `children` are always shown, under its first line. */
export function RunRow({
  botId,
  run,
  children,
}: {
  botId: string;
  run: ExecutionEntry;
  children?: ReactNode;
}) {
  const { locale, copy } = useI18n();
  const [open, setOpen] = useState(false);
  const traceId = useId();
  const time = new Intl.DateTimeFormat(formatLocale(locale), {
    dateStyle: "short",
    timeStyle: "medium",
  }).format(new Date(run.created_at));

  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={traceId}
        onClick={() => setOpen(!open)}
        className="grid w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 px-5 py-2.5 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
      >
        <span
          role="img"
          aria-label={run.success ? copy.activity.success : copy.activity.failed}
          title={run.success ? copy.activity.success : copy.activity.failed}
          className={cn(
            "mt-1.5",
            run.success
              ? "size-2 rounded-full bg-status-online"
              : "size-[7px] rotate-45 rounded-[1px] bg-status-error",
          )}
        />
        <span className="min-w-0">
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <span className="min-w-0 truncate font-mono text-xs font-medium">
              {loggedTriggerLabel(run.trigger, locale)}
            </span>
            <span className="text-xs text-ink-muted tabular-nums">{time}</span>
          </span>
          {children}
        </span>
        <span className="flex items-center gap-2 font-mono text-xs text-ink-muted tabular-nums">
          {formatDuration(run.duration_ms, locale)}
          <ChevronDown
            aria-hidden="true"
            className={cn("size-4 transition-transform", open && "rotate-180")}
          />
        </span>
      </button>
      <div id={traceId} hidden={!open} className="border-t border-line bg-surface-0 px-5 py-3">
        {open && <RunTraceView botId={botId} runId={run.id} />}
      </div>
    </li>
  );
}
