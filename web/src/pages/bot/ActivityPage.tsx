import { useMemo, useState } from "react";
import { Loader2, RefreshCw, Search, X } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import {
  computeExecutionStats,
  type ExecutionStatusFilter,
  filterExecutions,
} from "../../blocks/activity.ts";
import { ActivityList } from "../../components/ActivityList.tsx";
import { Button, Card, CardContent, CardHeader, Input } from "../../components/ui.tsx";
import { cn } from "../../lib/styles.ts";
import type { ExecutionEntry } from "../../types.ts";
import { useExecutions } from "../../useExecutions.ts";
import { useBot } from "./context.ts";

/**
 * Execution observability page: summary latency/health stats, search/status/trigger filters,
 * expandable error inspection, and one-click replay into Block Editor Simulate.
 */
export function ActivityPage() {
  const { bot, detail } = useBot();
  const { entries, refresh } = useExecutions(bot.id);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState<ExecutionStatusFilter>("all");
  const [triggerFilter, setTriggerFilter] = useState("all");
  const [query, setQuery] = useState("");

  const stats = useMemo(() => computeExecutionStats(entries ?? []), [entries]);
  const filtered = useMemo(
    () => filterExecutions(entries ?? [], { status, query, trigger: triggerFilter }),
    [entries, status, query, triggerFilter],
  );
  const hasActiveFilter = status !== "all" || triggerFilter !== "all" || query.trim() !== "";

  const reload = async () => {
    setRefreshing(true);
    try {
      await refresh();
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

  return (
    <Card>
      <CardHeader
        title="Activity"
        description={
          entries ? `Last ${entries.length} runs of your triggers, newest first.` : "Loading…"
        }
        action={
          <Button variant="outline" onClick={reload} disabled={refreshing}>
            <RefreshCw className={refreshing ? "animate-spin" : undefined} />
            Refresh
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
                    <p className="text-xs text-muted-foreground">Runs</p>
                    <p className="mt-1 text-xl font-bold tabular-nums">{stats.total}</p>
                  </div>
                  <div className="rounded-lg border bg-muted/20 p-3">
                    <p className="text-xs text-muted-foreground">Success rate</p>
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
                    <p className="text-xs text-muted-foreground">Avg latency</p>
                    <p className="mt-1 text-xl font-bold tabular-nums">{stats.avgDurationMs}ms</p>
                  </div>
                  <div className="rounded-lg border bg-muted/20 p-3">
                    <p className="text-xs text-muted-foreground">P95 latency</p>
                    <p className="mt-1 text-xl font-bold tabular-nums">{stats.p95DurationMs}ms</p>
                  </div>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: "all", label: `All (${stats.total})` },
                        { id: "success", label: `Success (${stats.successCount})` },
                        { id: "failed", label: `Failed (${stats.failedCount})` },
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
                      <option value="all">All triggers</option>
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
                        placeholder="Search trigger or error…"
                        aria-label="Search executions"
                        className="pl-8"
                      />
                    </div>

                    {hasActiveFilter && (
                      <Button size="sm" variant="ghost" onClick={resetFilters}>
                        <X className="size-3.5" />
                        Clear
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
              emptyMessage={
                hasActiveFilter
                  ? "No runs match the current filters."
                  : "Nothing ran yet. Use one of your bot's triggers in Discord and it shows up here."
              }
            />
          </>
        ) : (
          <div className="flex justify-center py-8">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
