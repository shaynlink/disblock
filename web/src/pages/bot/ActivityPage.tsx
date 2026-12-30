import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, X } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import { api } from "../../api.ts";
import {
  computeExecutionStats,
  type ExecutionStatusFilter,
  filterExecutions,
  loggedTriggerLabel,
} from "../../blocks/activity.ts";
import { ActivityList } from "../../components/ActivityList.tsx";
import { EnvironmentPicker, TestDataNotice } from "../../components/EnvironmentPicker.tsx";
import {
  Button,
  Input,
  Notice,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  Segmented,
  Stat,
  StatGrid,
} from "../../components/ui.tsx";
import { Tag } from "../../components/Tag.tsx";
import { formatPercent, formatUtcDay } from "../../lib/plan.ts";
import { SELECT_CLASS, cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { useSay } from "../../lib/useSay.ts";
import type { BotUsageStats, ExecutionEntry } from "../../types.ts";
import { useExecutions } from "../../useExecutions.ts";
import { useBot } from "./context.ts";
import { useEnvironmentSelection } from "./useEnvironmentSelection.ts";

const STATS_WINDOWS = [7, 14, 30] as const;

/**
 * Execution observability: server-aggregated usage over a time range, the
 * busiest triggers, and the run log with filters, errors and replay into the
 * editor's simulator.
 */
export function ActivityPage() {
  const { locale, copy } = useI18n();
  const say = useSay();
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

  const fetchUsageStats = useCallback(
    async (botId: string, scope: string, days: number) => {
      setLoadingStats(true);
      setStatsError(null);
      try {
        setUsageStats(await api.botStats(botId, scope, days));
      } catch (failure) {
        setStatsError(
          failure instanceof Error
            ? failure.message
            : say(
                "Could not load usage statistics.",
                "Impossible de charger les statistiques d'utilisation.",
              ),
        );
      } finally {
        setLoadingStats(false);
      }
    },
    [say],
  );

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
            failure instanceof Error
              ? failure.message
              : say(
                  "Could not load usage statistics.",
                  "Impossible de charger les statistiques d'utilisation.",
                ),
          );
        }
      })
      .finally(() => {
        if (active) setLoadingStats(false);
      });
    return () => {
      active = false;
    };
  }, [bot.id, environment, statsDays, say]);

  const stats = useMemo(() => computeExecutionStats(entries ?? []), [entries]);
  const filtered = useMemo(
    () => filterExecutions(entries ?? [], { status, query, trigger: triggerFilter }, locale),
    [entries, status, query, triggerFilter, locale],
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

  const text = copy.botPages.activity;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={text.title}
        description={text.description}
        action={
          <>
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
              label={text.windowLabel}
              value={String(statsDays)}
              onChange={(next) => {
                const days = STATS_WINDOWS.find((window) => String(window) === next);
                if (days) {
                  setStatsDays(days);
                  setStatsError(null);
                  setLoadingStats(true);
                }
              }}
              options={STATS_WINDOWS.map((days) => ({
                value: String(days),
                label: text.windowDays(days),
              }))}
            />
            <Button variant="outline" size="sm" onClick={reload} disabled={refreshing}>
              <RefreshCw className={refreshing ? "animate-spin" : undefined} />
              {copy.botPages.refresh}
            </Button>
          </>
        }
      />
      <TestDataNotice environment={environment} />

      {statsError ? (
        <Notice tone="danger">{statsError}</Notice>
      ) : loadingStats && !usageStats ? (
        <div className="h-[260px] animate-pulse rounded-lg bg-surface-1" />
      ) : usageStats ? (
        <>
          <StatGrid className="grid-cols-2 overflow-hidden rounded-lg border border-line sm:grid-cols-4">
            <Stat label={copy.activity.totalRuns} value={usageStats.total_runs} />
            <Stat label={copy.activity.succeeded} value={usageStats.success_runs} tone="positive" />
            <Stat
              label={copy.activity.errorRate}
              value={formatPercent(usageStats.error_rate, locale)}
              tone={usageStats.failed_runs > 0 ? "danger" : "positive"}
            />
            <Stat label={copy.activity.avgDuration} value={`${usageStats.avg_duration_ms} ms`} />
          </StatGrid>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Panel>
              <PanelHeader
                title={copy.activity.dailyRuns}
                action={
                  <div className="flex items-center gap-3 text-xs text-ink-muted">
                    <span className="flex items-center gap-1.5">
                      <span className="inline-block size-2 rounded-xs bg-status-online" />
                      {copy.activity.success}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="inline-block size-2 rounded-xs bg-danger" />
                      {copy.activity.failed}
                    </span>
                  </div>
                }
              />
              <PanelBody>
                <div
                  role="img"
                  aria-label={text.dailyChart(usageStats.days)}
                  className="flex h-32 items-end gap-1"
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
                    return (
                      <div
                        key={point.day}
                        title={text.dayTooltip(
                          formatUtcDay(point.day, locale),
                          point.total_runs,
                          point.failed_runs,
                        )}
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
                  <div className="mt-2 flex items-center justify-between text-[11px] text-ink-muted tabular-nums">
                    <span>{formatUtcDay(firstDay, locale)}</span>
                    <span>{text.peak(maxDailyRuns)}</span>
                    <span>{formatUtcDay(lastDay, locale)}</span>
                  </div>
                )}
              </PanelBody>
            </Panel>

            <Panel>
              <PanelHeader
                title={copy.activity.topTriggers}
                description={copy.activity.clickToFilter}
              />
              <PanelBody>
                {usageStats.by_trigger.length === 0 ? (
                  <p className="py-6 text-center text-sm text-ink-muted">
                    {copy.activity.noWindowRuns}
                  </p>
                ) : (
                  <ul className="-mx-2 grid gap-0.5 text-xs">
                    {usageStats.by_trigger.slice(0, 6).map((row) => {
                      const selected = triggerFilter === row.trigger;
                      return (
                        <li key={row.trigger}>
                          <button
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              setTriggerFilter((prev) =>
                                prev === row.trigger ? "all" : row.trigger,
                              )
                            }
                            className={cn(
                              "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors",
                              selected ? "bg-spark-soft text-ink" : "hover:bg-surface-3",
                            )}
                          >
                            <span className="truncate font-mono text-[11px] font-medium">
                              {loggedTriggerLabel(row.trigger, locale)}
                            </span>
                            <span className="flex shrink-0 items-center gap-2 tabular-nums">
                              <span className="text-ink-muted">{row.avg_duration_ms} ms</span>
                              {row.failed_runs > 0 && (
                                <Tag tone="danger">{formatPercent(row.error_rate, locale)}</Tag>
                              )}
                              <span className="font-semibold text-ink">{row.total_runs}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </PanelBody>
            </Panel>
          </div>
        </>
      ) : null}

      <Panel>
        <PanelHeader
          title={text.logTitle}
          description={entries ? text.logDescription(entries.length) : copy.activity.loading}
        />
        <PanelBody className="space-y-4">
          {entries ? (
            <>
              {stats.total > 0 && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <Segmented<ExecutionStatusFilter>
                    label={text.statusFilter}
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
                      aria-label={text.triggerFilter}
                      value={triggerFilter}
                      onChange={(e) => setTriggerFilter(e.target.value)}
                      className={SELECT_CLASS}
                    >
                      <option value="all">{copy.activity.allTriggers}</option>
                      {stats.distinctTriggers.map((trigger) => (
                        <option key={trigger} value={trigger}>
                          {loggedTriggerLabel(trigger, locale)}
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
                        <X />
                        {copy.activity.clear}
                      </Button>
                    )}
                  </div>
                </div>
              )}

              <ActivityList
                entries={filtered}
                program={detail.program}
                onReplay={handleReplay}
                emptyMessage={hasActiveFilter ? copy.activity.noMatch : copy.activity.noRunsYet}
              />
            </>
          ) : (
            <div className="h-24 animate-pulse rounded-lg bg-surface-2" />
          )}
        </PanelBody>
      </Panel>
    </div>
  );
}
