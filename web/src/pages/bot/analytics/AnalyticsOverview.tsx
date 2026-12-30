import { type ReactNode, useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";
import { api } from "../../../api.ts";
import { loggedTriggerLabel } from "../../../blocks/activity.ts";
import { stepName } from "../../../blocks/stepNames.ts";
import { Tag } from "../../../components/Tag.tsx";
import {
  Notice,
  Panel,
  PanelBody,
  PanelHeader,
  Segmented,
  Stat,
  StatGrid,
} from "../../../components/ui.tsx";
import { formatCount, formatLocale, formatPercent } from "../../../lib/plan.ts";
import { savedText } from "../../../lib/say.ts";
import { cn } from "../../../lib/styles.ts";
import { useI18n } from "../../../lib/useI18n.ts";
import type { BotAnalytics } from "../../../types.ts";
import { useBot } from "../context.ts";
import { TimeChart } from "./TimeChart.tsx";
import { RANGES, change, errorRate, formatChange, formatDuration, rangeOf } from "./figures.ts";
import type { SectionProps } from "./section.ts";
import { useRemote } from "./useRemote.ts";

const DAY_SECONDS = 86_400;

/** A ranking row: its bar is its share of the first one. */
function Ranked({ label, share, children }: { label: string; share: number; children: ReactNode }) {
  return (
    <li className="relative flex items-center justify-between gap-3 rounded-sm px-2 py-1.5 text-xs">
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 rounded-sm bg-chart-1/15"
        style={{ width: `${Math.max(1, share * 100)}%` }}
      />
      <span className="relative min-w-0 truncate font-medium" title={label}>
        {label}
      </span>
      <span className="relative flex shrink-0 items-center gap-2 tabular-nums">{children}</span>
    </li>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-ink-muted">{children}</p>;
}

function Figures({ data }: { data: BotAnalytics }) {
  const { locale, copy } = useI18n();
  const text = copy.botPages.analytics;
  const { totals, previous, series } = data;
  const count = (value: number) => formatCount(value, locale);
  const duration = (ms: number) => formatDuration(ms, locale);
  const moved = (now: number | null, before: number | null | undefined) => {
    const ratio = change(now, before ?? null);
    return ratio === null ? undefined : formatChange(ratio, locale);
  };

  const { labels, details } = useMemo(() => {
    // Whole days are the server's, in UTC; shorter steps read better in local time.
    const daily = data.step_seconds >= DAY_SECONDS;
    const timeZone = daily ? "UTC" : undefined;
    const intl = formatLocale(locale);
    const long = new Intl.DateTimeFormat(intl, {
      dateStyle: "medium",
      timeStyle: daily ? undefined : "short",
      timeZone,
    });
    const short = new Intl.DateTimeFormat(intl, {
      ...(data.step_seconds < 6 * 3600
        ? { hour: "2-digit", minute: "2-digit" }
        : { day: "numeric", month: "short" }),
      timeZone,
    });
    const times = series.map((point) => new Date(point.at));
    return {
      labels: times.map((time) => short.format(time)),
      details: times.map((time) => long.format(time)),
    };
  }, [data.step_seconds, series, locale]);
  const seen = new Intl.DateTimeFormat(formatLocale(locale), {
    dateStyle: "short",
    timeStyle: "short",
  });

  const topTrigger = data.triggers[0]?.runs ?? 1;
  const slowest = data.actions[0]?.p95_ms || 1;
  const shown = (ms: number | null) => (ms === null ? "–" : duration(ms));

  return (
    <>
      <div>
        <StatGrid className="grid-cols-2 overflow-hidden rounded-lg border border-line lg:grid-cols-4">
          <Stat
            label={copy.activity.totalRuns}
            value={count(totals.runs)}
            hint={moved(totals.runs, previous?.runs)}
          />
          <Stat
            label={copy.activity.errorRate}
            value={formatPercent(errorRate(totals), locale)}
            hint={totals.failed > 0 ? `${count(totals.failed)} / ${count(totals.runs)}` : undefined}
            tone={totals.failed > 0 ? "danger" : "default"}
          />
          <Stat
            label={text.median}
            value={shown(totals.p50_ms)}
            hint={moved(totals.p50_ms, previous?.p50_ms)}
          />
          <Stat
            label={copy.activity.p95Latency}
            value={shown(totals.p95_ms)}
            hint={totals.p99_ms === null ? undefined : `P99 ${duration(totals.p99_ms)}`}
          />
        </StatGrid>
        {previous && previous.runs > 0 && (
          <p className="mt-2 text-xs text-ink-muted">{text.compared}</p>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <TimeChart
          title={text.runsChart}
          kind="columns"
          labels={labels}
          details={details}
          format={count}
          series={[
            {
              key: "succeeded",
              label: copy.activity.success,
              mark: "bg-chart-1",
              shape: "fill-chart-1",
              values: series.map((point) => point.runs - point.failed),
            },
            {
              key: "failed",
              label: copy.activity.failed,
              mark: "bg-chart-bad",
              shape: "fill-chart-bad",
              values: series.map((point) => point.failed),
            },
          ]}
        />
        <TimeChart
          title={text.durationChart}
          kind="lines"
          labels={labels}
          details={details}
          format={duration}
          series={[
            {
              key: "p50",
              label: text.median,
              mark: "bg-chart-1",
              shape: "text-chart-1",
              values: series.map((point) => point.p50_ms),
            },
            {
              key: "p95",
              label: copy.activity.p95Latency,
              mark: "bg-chart-2",
              shape: "text-chart-2",
              values: series.map((point) => point.p95_ms),
            },
          ]}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel>
          <PanelHeader title={copy.activity.topTriggers} />
          <PanelBody className="p-3">
            {data.triggers.length === 0 ? (
              <Empty>{copy.activity.noWindowRuns}</Empty>
            ) : (
              <ol className="grid gap-1">
                {data.triggers.map((row) => (
                  <Ranked
                    key={row.trigger}
                    label={loggedTriggerLabel(row.trigger, locale)}
                    share={row.runs / topTrigger}
                  >
                    {row.failed > 0 && (
                      <Tag tone="danger">{formatPercent(errorRate(row), locale)}</Tag>
                    )}
                    <span className="text-ink-muted">P95 {shown(row.p95_ms)}</span>
                    <span className="font-semibold">{count(row.runs)}</span>
                  </Ranked>
                ))}
              </ol>
            )}
          </PanelBody>
        </Panel>
        <Panel>
          <PanelHeader title={text.actionsTitle} description={text.actionsDescription} />
          <PanelBody className="p-3">
            {data.actions.length === 0 ? (
              <Empty>{text.actionsEmpty}</Empty>
            ) : (
              <ol className="grid gap-1">
                {data.actions.map((row) => (
                  <Ranked
                    key={row.kind}
                    label={stepName(row.kind, locale)}
                    share={row.p95_ms / slowest}
                  >
                    {row.failed > 0 && (
                      <Tag tone="danger">
                        {formatPercent(errorRate({ runs: row.count, failed: row.failed }), locale)}
                      </Tag>
                    )}
                    <span className="text-ink-muted">× {count(row.count)}</span>
                    <span className="font-semibold">{duration(row.p95_ms)}</span>
                  </Ranked>
                ))}
              </ol>
            )}
          </PanelBody>
        </Panel>
      </div>

      <Panel>
        <PanelHeader title={text.errorsTitle} />
        {data.errors.length === 0 ? (
          <Empty>{text.errorsEmpty}</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {data.errors.map((row) => (
              <li key={row.error} className="flex items-start gap-3 px-5 py-3">
                <Tag tone="danger" className="tabular-nums">
                  × {count(row.count)}
                </Tag>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] leading-[18px] break-words">
                    {savedText(row.error, row.error_fr, locale)}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {text.lastSeen(seen.format(new Date(row.last_seen)))}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {data.counters.length > 0 && (
        <Panel>
          <PanelHeader title={text.countersTitle} description={text.countersDescription} />
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4 lg:grid-cols-4">
            {data.counters.map((counter) => (
              <div key={counter.name} className="min-w-0">
                <dt className="truncate font-mono text-xs text-ink-muted" title={counter.name}>
                  {counter.name}
                </dt>
                <dd className="mt-1 text-lg leading-6 font-semibold tabular-nums">
                  {count(counter.value)}
                </dd>
              </div>
            ))}
          </dl>
        </Panel>
      )}
    </>
  );
}

export function AnalyticsOverview({ botId, environment, refresh }: SectionProps) {
  const { copy } = useI18n();
  const text = copy.botPages.analytics;
  const { billing } = useBot();
  const [searchParams, setSearchParams] = useSearchParams();
  const historyDays = billing?.limits.history_days ?? null;
  const range = rangeOf(searchParams.get("range"), historyDays);
  const load = useCallback(
    () => api.botAnalytics(botId, environment, range),
    [botId, environment, range],
  );
  const { data, error, busy } = useRemote(
    load,
    refresh,
    `${botId}/${environment}`,
    text.loadFailed,
  );
  const allowed = RANGES.filter(({ days }) => historyDays === null || days <= historyDays);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label={copy.botPages.activity.windowLabel}
          value={range}
          onChange={(next) =>
            setSearchParams(
              (current) => {
                const params = new URLSearchParams(current);
                params.set("range", next);
                return params;
              },
              { replace: true },
            )
          }
          options={allowed.map(({ value, days }) => ({
            value,
            label: days === 1 ? text.lastDay : copy.botPages.activity.windowDays(days),
          }))}
        />
        {historyDays !== null && allowed.length < RANGES.length && (
          <p className="text-xs text-ink-muted">{text.rangeKept(String(historyDays))}</p>
        )}
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
      {data ? (
        <div aria-busy={busy} className={cn("grid gap-6 transition-opacity", busy && "opacity-60")}>
          <Figures data={data} />
        </div>
      ) : (
        !error && <div className="h-[320px] animate-pulse rounded-lg bg-surface-1" />
      )}
    </>
  );
}
