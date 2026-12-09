import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, Loader2, RefreshCw, Search, X } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import { api } from "../../api.ts";
import {
  computeExecutionStats,
  type ExecutionStatusFilter,
  filterExecutions,
} from "../../blocks/activity.ts";
import { ActivityList } from "../../components/ActivityList.tsx";
import { EnvironmentPicker, TestDataNotice } from "../../components/EnvironmentPicker.tsx";
import {
  Button,
  Input,
  Notice,
  Panel,
  PanelBody,
  PanelHeader,
  Segmented,
  Stat,
  StatGrid,
} from "../../components/ui.tsx";
import { Tag } from "../../components/Tag.tsx";
import { SELECT_CLASS, cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import type { BotUsageStats, ExecutionEntry } from "../../types.ts";
import { useExecutions } from "../../useExecutions.ts";
import { useBot } from "./context.ts";
import { useEnvironmentSelection } from "./useEnvironmentSelection.ts";

const STATS_WINDOWS = [7, 14, 30] as const;

function formatShortUtcDay(isoDay: string): string {
  const [, month, day] = isoDay.split("-");
  return month && day ? `${month}/${day}` : isoDay;
}

/**
 * Execution observability page: server-aggregated daily usage analytics,
 * top triggers breakdown, search/status/trigger filters, error inspection,
 * and one-click replay into Block Editor Simulate.
 */
export function ActivityPage() {
  const { locale, copy } = useI18n();
  const { bot, detail } = useBot();
  const { environment, slugs, setEnvironment } = useEnvironmentSelection(bot.id);
  const { entries, refresh } = useExecutions(bot.id, environment);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [refreshing, setRefreshing] = useState(false);
  const [statsDays, setStatsDays] = useState<(typeof STATS_WINDOWS)[number]>(14);
  const [usageStats, setUsageStats] = useState<BotUsageStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [status, setStatus] = useState<ExecutionStatusFilter>("all");
  const [triggerFilter, setTriggerFilter] = useState("all");
  const [query, setQuery] = useState("");

  const fetchUsageStats = useCallback(async (botId: string, scope: string, days: number) => {
    setLoadingStats(true);
    setStatsError(null);
    try {
      setUsageStats(await api.botStats(botId, scope, days));
    } catch (failure) {
      setStatsError(
        failure instanceof Error ? failure.message : "Could not load usage statistics.",
      );
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .botStats(bot.id, environment, statsDays)
      .then((loaded) => {
        if (active) {
          setUsageStats(loaded);
          setStatsError(null);
        }
      })
      .catch((failure) => {
        if (active) {
          setStatsError(
            failure instanceof Error ? failure.message : "Could not load usage statistics.",
          );
        }
      })
      .finally(() => {
        if (active) setLoadingStats(false);
      });
    return () => {
      active = false;
    };
  }, [bot.id, environment, statsDays]);

  const stats = useMemo(() => computeExecutionStats(entries ?? []), [entries]);
  const filtered = useMemo(
    () => filterExecutions(entries ?? [], { status, query, trigger: triggerFilter }),
    [entries, status, query, triggerFilter],
  );
  const hasActiveFilter = status !== "all" || triggerFilter !== "all" || query.trim() !== "";
  const maxDailyRuns = useMemo(
    () => Math.max(1, ...(usageStats?.daily.map((d) => d.total_runs) ?? [1])),
    [usageStats],
  );

  const reload = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refresh(), fetchUsageStats(bot.id, environment, statsDays)]);
    } finally {
      setRefreshing(false);
    }
  };

  const resetFilters = () => {
    setStatus("all");
    setTriggerFilter("all");
    setQuery("");
  };

  const handleReplay = (entry: ExecutionEntry, matchedIndex: number | null) => {
    const next = new URLSearchParams();
    if (searchParams.get("mock") === "1") {
      next.set("mock", "1");
    }
    next.set("simulate", String(matchedIndex ?? 0));
    next.set("replayTrigger", entry.trigger);
    void navigate(`../blocks?${next.toString()}`);
  };

  const firstDay = usageStats?.daily[0]?.day;
  const lastDay = usageStats?.daily[usageStats.daily.length - 1]?.day;

  return (
    <div className="grid gap-6">
      <Panel>
        <PanelHeader
          title={copy.activity.analyticsTitle}
          description={
            locale === "fr"
              ? `Exécutions agrégées, taux d'erreur et déclencheurs actifs sur les ${statsDays} derniers jours (UTC).`
              : `Aggregated runs, error rate, and top triggers over the last ${statsDays} days (UTC).`
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              <EnvironmentPicker
                slugs={slugs}
                value={environment}
                onChange={(next) => {
                  setEnvironment(next);
                  setUsageStats(null);
                  setStatsError(null);
                  setLoadingStats(true);
                }}
              />
              <Segmented
                label="Analytics time range"
                value={String(statsDays)}
                onChange={(next) => {
                  const days = STATS_WINDOWS.find((window) => String(window) === next);
                  if (days) {
                    setStatsDays(days);
                    setStatsError(null);
                    setLoadingStats(true);
                  }
                }}
                options={STATS_WINDOWS.map((days) => ({ value: String(days), label: `${days}d` }))}
              />
            </div>
          }
        />
        <PanelBody className="space-y-4">
          <TestDataNotice environment={environment} />
          {statsError ? (
            <Notice tone="danger">{statsError}</Notice>
          ) : loadingStats && !usageStats ? (
            <div className="flex justify-center py-6">
              <Loader2 className="size-5 animate-spin text-spark-ink" />
            </div>
          ) : usageStats ? (
            <>
              <StatGrid className="grid-cols-2 overflow-hidden rounded-lg border border-line sm:grid-cols-4">
                <Stat
                  label={`${copy.activity.totalRuns} (${usageStats.days}d)`}
                  value={usageStats.total_runs}
                />
                <Stat
                  label={copy.activity.succeeded}
                  value={usageStats.success_runs}
                  tone="positive"
                />
                <Stat
                  label={copy.activity.errorRate}
                  value={`${usageStats.error_rate}%`}
                  tone={usageStats.failed_runs > 0 ? "danger" : "positive"}
                />
                <Stat label={copy.activity.avgDuration} value={`${usageStats.avg_duration_ms}ms`} />
              </StatGrid>

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                <div className="rounded-lg border border-line bg-surface-0 p-3.5">
                  <div className="mb-3 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-foreground">
                      <BarChart3 className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      {copy.activity.dailyRuns}
                    </span>
                    <div className="flex items-center gap-3 text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <span className="inline-block size-2 rounded-xs bg-status-online" />
                        {copy.activity.success}
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="inline-block size-2 rounded-xs bg-danger" />
                        {copy.activity.failed}
                      </span>
                    </div>
                  </div>
                  <div
                    role="img"
                    aria-label={`Daily executions chart over the last ${usageStats.days} days`}
                    className="flex h-28 items-end gap-1"
                  >
                    {usageStats.daily.map((point) => {
                      const heightPct =
                        point.total_runs > 0
                          ? Math.max(10, Math.round((point.total_runs / maxDailyRuns) * 100))
                          : 4;
                      const failPct =
                        point.total_runs > 0
                          ? Math.round((point.failed_runs / point.total_runs) * 100)
                          : 0;
                      const title = `${point.day}: ${point.total_runs} runs (${point.success_runs} ok, ${point.failed_runs} failed)`;
                      return (
                        <div
                          key={point.day}
                          title={title}
                          className="group relative flex h-full flex-1 flex-col justify-end"
                        >
                          <div
                            style={{ height: `${heightPct}%` }}
                            className={cn(
                              "flex w-full flex-col overflow-hidden rounded-t-xs transition-opacity group-hover:opacity-85",
                              point.total_runs === 0 ? "bg-surface-3" : "bg-status-online",
                            )}
                          >
                            {failPct > 0 && (
                              <div
                                style={{ height: `${failPct}%` }}
                                className="w-full shrink-0 bg-danger"
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {firstDay && lastDay && (
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                      <span>{formatShortUtcDay(firstDay)}</span>
                      <span>
                        Peak: {maxDailyRuns} / {locale === "fr" ? "jour" : "day"}
                      </span>
                      <span>{formatShortUtcDay(lastDay)}</span>
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-line bg-surface-0 p-3.5">
                  <div className="mb-2.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">{copy.activity.topTriggers}</span>
                    <span className="text-muted-foreground">{copy.activity.clickToFilter}</span>
                  </div>
                  {usageStats.by_trigger.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted-foreground">
                      {copy.activity.noWindowRuns}
                    </p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {usageStats.by_trigger.slice(0, 6).map((row) => {
                        const selected = triggerFilter === row.trigger;
                        return (
                          <li key={row.trigger}>
                            <button
                              type="button"
                              onClick={() =>
                                setTriggerFilter((prev) =>
                                  prev === row.trigger ? "all" : row.trigger,
                                )
                              }
                              className={cn(
                                "flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors",
                                selected ? "bg-spark-soft text-foreground" : "hover:bg-surface-3",
                              )}
                            >
                              <span className="truncate font-mono text-[11px] font-medium">
                                {row.trigger}
                              </span>
                              <span className="flex shrink-0 items-center gap-2 tabular-nums">
                                <span className="text-muted-foreground">
                                  {row.avg_duration_ms}ms
                                </span>
                                {row.failed_runs > 0 && (
                                  <Tag tone="danger">{row.error_rate}% err</Tag>
                                )}
                                <span className="font-semibold text-foreground">
                                  {row.total_runs}
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </>
          ) : null}
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader
          title={copy.activity.activityTitle}
          description={
            entries
              ? locale === "fr"
                ? `${entries.length} dernières exécutions, les plus récentes d'abord.`
                : `Last ${entries.length} runs of your triggers, newest first.`
              : copy.activity.loading
          }
          action={
            <Button variant="outline" size="sm" onClick={reload} disabled={refreshing}>
              <RefreshCw className={refreshing ? "animate-spin" : undefined} />
              {copy.activity.refresh}
            </Button>
          }
        />
        <PanelBody className="space-y-4">
          {entries ? (
            <>
              {stats.total > 0 && (
                <>
                  <StatGrid className="grid-cols-2 overflow-hidden rounded-lg border border-line sm:grid-cols-4">
                    <Stat label={copy.activity.runs} value={stats.total} />
                    <Stat
                      label={copy.activity.successRate}
                      value={`${stats.successRate}%`}
                      tone={stats.failedCount > 0 ? "warning" : "positive"}
                    />
                    <Stat label={copy.activity.avgLatency} value={`${stats.avgDurationMs}ms`} />
                    <Stat label={copy.activity.p95Latency} value={`${stats.p95DurationMs}ms`} />
                  </StatGrid>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <Segmented<ExecutionStatusFilter>
                      label={copy.activity.all}
                      value={status}
                      onChange={setStatus}
                      options={
                        [
                          { value: "all", label: `${copy.activity.all} (${stats.total})` },
                          {
                            value: "success",
                            label: `${copy.activity.success} (${stats.successCount})`,
                          },
                          {
                            value: "failed",
                            label: `${copy.activity.failed} (${stats.failedCount})`,
                          },
                        ] as const
                      }
                    />

                    <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                      <select
                        aria-label="Filter by trigger"
                        value={triggerFilter}
                        onChange={(e) => setTriggerFilter(e.target.value)}
                        className={SELECT_CLASS}
                      >
                        <option value="all">{copy.activity.allTriggers}</option>
                        {stats.distinctTriggers.map((trigger) => (
                          <option key={trigger} value={trigger}>
                            {trigger}
                          </option>
                        ))}
                      </select>

                      <div className="relative min-w-[190px] flex-1 sm:max-w-[260px]">
                        <Search className="pointer-events-none absolute top-[9px] left-2.5 size-4 text-ink-muted" />
                        <Input
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder={copy.activity.searchPlaceholder}
                          aria-label={copy.activity.searchAria}
                          className="pl-8"
                        />
                      </div>

                      {hasActiveFilter && (
                        <Button size="sm" variant="ghost" onClick={resetFilters}>
                          <X className="size-3.5" />
                          {copy.activity.clear}
                        </Button>
                      )}
                    </div>
                  </div>
                </>
              )}

              <ActivityList
                entries={filtered}
                program={detail.program}
                onReplay={handleReplay}
                emptyMessage={hasActiveFilter ? copy.activity.noMatch : copy.activity.noRunsYet}
              />
            </>
          ) : (
            <div className="flex justify-center py-8">
              <Loader2 className="size-6 animate-spin text-spark-ink" />
            </div>
          )}
        </PanelBody>
      </Panel>
    </div>
  );
}
