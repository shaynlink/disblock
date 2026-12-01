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
import { Badge, Button, Card, CardContent, CardHeader, Input } from "../../components/ui.tsx";
import { cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import type { BotUsageStats, ExecutionEntry } from "../../types.ts";
import { useExecutions } from "../../useExecutions.ts";
import { useBot } from "./context.ts";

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
  const { entries, refresh } = useExecutions(bot.id);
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

  const fetchUsageStats = useCallback(async (botId: string, days: number) => {
    setLoadingStats(true);
    setStatsError(null);
    try {
      setUsageStats(await api.botStats(botId, days));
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
      .botStats(bot.id, statsDays)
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
  }, [bot.id, statsDays]);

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
      await Promise.all([refresh(), fetchUsageStats(bot.id, statsDays)]);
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
      <Card>
        <CardHeader
          title={copy.activity.analyticsTitle}
          description={
            locale === "fr"
              ? `Exécutions agrégées, taux d'erreur et déclencheurs actifs sur les ${statsDays} derniers jours (UTC).`
              : `Aggregated runs, error rate, and top triggers over the last ${statsDays} days (UTC).`
          }
          action={
            <div
              className="flex items-center gap-1.5"
              role="group"
              aria-label="Analytics time range"
            >
              {STATS_WINDOWS.map((days) => (
                <button
                  key={days}
                  type="button"
                  aria-pressed={statsDays === days}
                  onClick={() => {
                    setStatsDays(days);
                    setStatsError(null);
                    setLoadingStats(true);
                  }}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                    statsDays === days
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {days}d
                </button>
              ))}
            </div>
          }
        />
        <CardContent className="space-y-4">
          {statsError ? (
            <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
              {statsError}
            </p>
          ) : loadingStats && !usageStats ? (
            <div className="flex justify-center py-6">
              <Loader2 className="size-5 animate-spin text-primary" />
            </div>
          ) : usageStats ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border bg-muted/20 p-3">
                  <p className="text-xs text-muted-foreground">
                    {copy.activity.totalRuns} ({usageStats.days}d)
                  </p>
                  <p className="mt-1 text-xl font-bold tabular-nums">{usageStats.total_runs}</p>
                </div>
                <div className="rounded-lg border bg-muted/20 p-3">
                  <p className="text-xs text-muted-foreground">{copy.activity.succeeded}</p>
                  <p className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
                    {usageStats.success_runs}
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/20 p-3">
                  <p className="text-xs text-muted-foreground">{copy.activity.errorRate}</p>
                  <p
                    className={cn(
                      "mt-1 text-xl font-bold tabular-nums",
                      usageStats.failed_runs > 0 ? "text-rose-600" : "text-emerald-700",
                    )}
                  >
                    {usageStats.error_rate}%
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/20 p-3">
                  <p className="text-xs text-muted-foreground">{copy.activity.avgDuration}</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">
                    {usageStats.avg_duration_ms}ms
                  </p>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                <div className="rounded-lg border p-3.5">
                  <div className="mb-3 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-foreground">
                      <BarChart3 className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      {copy.activity.dailyRuns}
                    </span>
                    <div className="flex items-center gap-3 text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <span className="inline-block size-2 rounded-xs bg-emerald-500" />
                        {copy.activity.success}
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="inline-block size-2 rounded-xs bg-rose-500" />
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
                              point.total_runs === 0 ? "bg-muted/70" : "bg-emerald-500",
                            )}
                          >
                            {failPct > 0 && (
                              <div
                                style={{ height: `${failPct}%` }}
                                className="w-full shrink-0 bg-rose-500"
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

                <div className="rounded-lg border p-3.5">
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
                                selected ? "bg-primary/10 text-foreground" : "hover:bg-muted/60",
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
                                  <Badge className="bg-rose-500/15 px-1.5 py-0 text-[10px] text-rose-700">
                                    {row.error_rate}% err
                                  </Badge>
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
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={copy.activity.activityTitle}
          description={
            entries
              ? locale === "fr"
                ? `${entries.length} dernières exécutions, les plus récentes d'abord.`
                : `Last ${entries.length} runs of your triggers, newest first.`
              : copy.activity.loading
          }
          action={
            <Button variant="outline" onClick={reload} disabled={refreshing}>
              <RefreshCw className={refreshing ? "animate-spin" : undefined} />
              {copy.activity.refresh}
            </Button>
          }
        />
        <CardContent className="space-y-4">
          {entries ? (
            <>
              {stats.total > 0 && (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-lg border bg-muted/20 p-3">
                      <p className="text-xs text-muted-foreground">{copy.activity.runs}</p>
                      <p className="mt-1 text-xl font-bold tabular-nums">{stats.total}</p>
                    </div>
                    <div className="rounded-lg border bg-muted/20 p-3">
                      <p className="text-xs text-muted-foreground">{copy.activity.successRate}</p>
                      <p
                        className={cn(
                          "mt-1 text-xl font-bold tabular-nums",
                          stats.failedCount > 0 ? "text-amber-600" : "text-green-600",
                        )}
                      >
                        {stats.successRate}%
                      </p>
                    </div>
                    <div className="rounded-lg border bg-muted/20 p-3">
                      <p className="text-xs text-muted-foreground">{copy.activity.avgLatency}</p>
                      <p className="mt-1 text-xl font-bold tabular-nums">{stats.avgDurationMs}ms</p>
                    </div>
                    <div className="rounded-lg border bg-muted/20 p-3">
                      <p className="text-xs text-muted-foreground">{copy.activity.p95Latency}</p>
                      <p className="mt-1 text-xl font-bold tabular-nums">{stats.p95DurationMs}ms</p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: "all", label: `${copy.activity.all} (${stats.total})` },
                          {
                            id: "success",
                            label: `${copy.activity.success} (${stats.successCount})`,
                          },
                          {
                            id: "failed",
                            label: `${copy.activity.failed} (${stats.failedCount})`,
                          },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setStatus(item.id)}
                          aria-pressed={status === item.id}
                          className={cn(
                            "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                            status === item.id
                              ? "border-primary bg-primary text-primary-foreground"
                              : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                          )}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                      <select
                        aria-label="Filter by trigger"
                        value={triggerFilter}
                        onChange={(e) => setTriggerFilter(e.target.value)}
                        className="h-9 rounded-md border border-input bg-background px-2.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      >
                        <option value="all">{copy.activity.allTriggers}</option>
                        {stats.distinctTriggers.map((trigger) => (
                          <option key={trigger} value={trigger}>
                            {trigger}
                          </option>
                        ))}
                      </select>

                      <div className="relative min-w-[190px] flex-1 sm:max-w-[260px]">
                        <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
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
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
