import { useCallback } from "react";
import { api } from "../../../api.ts";
import { stepName } from "../../../blocks/stepNames.ts";
import { Tag } from "../../../components/Tag.tsx";
import { Notice } from "../../../components/ui.tsx";
import { savedText } from "../../../lib/say.ts";
import { cn } from "../../../lib/styles.ts";
import { useI18n } from "../../../lib/useI18n.ts";
import { useSay } from "../../../lib/useSay.ts";
import type { RunStep } from "../../../types.ts";
import { formatDuration, stepSpan, traceLength } from "./figures.ts";
import { useRemote } from "./useRemote.ts";

function Step({ step, totalMs }: { step: RunStep; totalMs: number }) {
  const { locale } = useI18n();
  const say = useSay();
  const { left, width } = stepSpan(step, totalMs);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-1.5 sm:grid-cols-[minmax(0,260px)_minmax(0,1fr)_72px]">
      <div className="min-w-0" style={{ paddingLeft: (step.depth ?? 0) * 14 }}>
        <p className="flex items-center gap-2 text-xs font-medium">
          <span className="truncate">{stepName(step.kind, locale)}</span>
          {step.failed && <Tag tone="danger">{say("Failed", "Échouée")}</Tag>}
        </p>
        {step.detail && (
          <p className="font-mono text-[11px] leading-4 break-words text-ink-muted">
            {step.detail}
          </p>
        )}
      </div>
      <div className="relative order-last col-span-2 h-2 rounded-xs bg-surface-3 sm:order-none sm:col-span-1">
        <span
          className={cn(
            "absolute inset-y-0 min-w-0.5 rounded-xs",
            step.failed ? "bg-chart-bad" : "bg-chart-1",
          )}
          style={{ left: `min(${left}%, calc(100% - 2px))`, width: `${width}%` }}
        />
      </div>
      <span className="text-right font-mono text-xs text-ink-muted tabular-nums">
        {formatDuration(step.ms, locale)}
      </span>
    </li>
  );
}

/** What a run did, action by action, on its time line. */
export function RunTraceView({ botId, runId }: { botId: string; runId: number }) {
  const { locale, copy } = useI18n();
  const text = copy.botPages.analytics;
  const load = useCallback(() => api.botRun(botId, runId), [botId, runId]);
  const { data, error } = useRemote(load, 0, `${botId}/${runId}`, text.loadFailed);

  if (error) return <Notice tone="danger">{error}</Notice>;
  if (!data) return <div className="h-16 animate-pulse rounded-md bg-surface-2" />;
  const steps = data.steps ?? [];
  const totalMs = traceLength(data.duration_ms, steps);
  return (
    <div>
      {data.error && (
        <p className="mb-2 rounded-md bg-danger-soft px-2.5 py-2 text-xs break-words text-danger">
          {savedText(data.error, data.error_fr, locale)}
        </p>
      )}
      {steps.length === 0 ? (
        <p className="py-2 text-xs text-ink-muted">{text.noTrace}</p>
      ) : (
        <ol className="divide-y divide-line">
          {steps.map((step, index) => (
            // Steps never move: a trace is written once.
            <Step key={index} step={step} totalMs={totalMs} />
          ))}
        </ol>
      )}
    </div>
  );
}
