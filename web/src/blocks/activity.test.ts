import { describe, expect, it } from "vite-plus/test";
import type { ExecutionEntry, Program } from "../types.ts";
import {
  computeExecutionStats,
  computeUsageStatsFromEntries,
  filterExecutions,
  findHandlerIndexByTriggerLabel,
  formatPresenceActivity,
} from "./activity.ts";

const SAMPLE_ENTRIES: ExecutionEntry[] = [
  {
    id: 10,
    trigger: "/ticket",
    success: true,
    error: null,
    error_fr: null,
    duration_ms: 40,
    created_at: "2026-11-30T15:00:00Z",
  },
  {
    id: 9,
    trigger: "audit log entry created",
    success: false,
    error: "Missing Permissions (HTTP 403): Manage Webhooks required",
    error_fr: null,
    duration_ms: 120,
    created_at: "2026-11-30T14:50:00Z",
  },
  {
    id: 8,
    trigger: "/hello",
    success: true,
    error: null,
    error_fr: null,
    duration_ms: 10,
    created_at: "2026-11-30T14:00:00Z",
  },
  {
    id: 7,
    trigger: "/ticket",
    success: true,
    error: null,
    error_fr: null,
    duration_ms: 30,
    created_at: "2026-11-30T13:00:00Z",
  },
];

describe("activity analytics and replay helpers", () => {
  it("computes counts, success rate, average latency, p95 latency, and sorted triggers", () => {
    expect(computeExecutionStats([])).toEqual({
      total: 0,
      successCount: 0,
      failedCount: 0,
      successRate: 0,
      avgDurationMs: 0,
      p95DurationMs: 0,
      distinctTriggers: [],
    });

    expect(computeExecutionStats(SAMPLE_ENTRIES)).toEqual({
      total: 4,
      successCount: 3,
      failedCount: 1,
      successRate: 75,
      avgDurationMs: 50,
      p95DurationMs: 120,
      distinctTriggers: ["/hello", "/ticket", "audit log entry created"],
    });
  });

  it("filters executions by status, trigger name, and search text", () => {
    expect(
      filterExecutions(SAMPLE_ENTRIES, { status: "failed", query: "", trigger: "all" }).map(
        (e) => e.id,
      ),
    ).toEqual([9]);

    expect(
      filterExecutions(SAMPLE_ENTRIES, { status: "success", query: "", trigger: "/ticket" }).map(
        (e) => e.id,
      ),
    ).toEqual([10, 7]);

    expect(
      filterExecutions(SAMPLE_ENTRIES, { status: "all", query: "webhooks", trigger: "all" }).map(
        (e) => e.id,
      ),
    ).toEqual([9]);
  });

  it("matches execution log trigger strings back to handler indices", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "slash_command", name: "hello", description: "Hi", options: [] },
          actions: [],
        },
        { trigger: { type: "member_join" }, actions: [] },
        { trigger: { type: "audit_log_entry_create" }, actions: [] },
        { trigger: { type: "button_click", id: "close_ticket" }, actions: [] },
      ],
    };

    expect(findHandlerIndexByTriggerLabel(program, "/hello")).toBe(0);
    expect(findHandlerIndexByTriggerLabel(program, "member join")).toBe(1);
    expect(findHandlerIndexByTriggerLabel(program, "audit log entry created")).toBe(2);
    expect(findHandlerIndexByTriggerLabel(program, "button close_ticket")).toBe(3);
    expect(findHandlerIndexByTriggerLabel(program, "/unknown")).toBeNull();
  });

  it("formats Discord presence activity labels cleanly", () => {
    expect(
      formatPresenceActivity(
        { status: "online", activity_type: "none", activity_text: "ignored" },
        "en",
      ),
    ).toBeNull();
    expect(
      formatPresenceActivity(
        { status: "idle", activity_type: "watching", activity_text: "/help" },
        "en",
      ),
    ).toBe("Watching /help");
    expect(
      formatPresenceActivity(
        {
          status: "dnd",
          activity_type: "custom",
          activity_text: "Maintenance",
        },
        "en",
      ),
    ).toBe("Maintenance");
  });

  it("aggregates daily usage series and trigger breakdown inside UTC windows", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const stats = computeUsageStatsFromEntries(
      [
        ...SAMPLE_ENTRIES,
        {
          id: 1,
          trigger: "/ancient",
          success: false,
          error: "Old",
          error_fr: null,
          duration_ms: 999,
          created_at: "2026-10-01T10:00:00Z",
        },
      ],
      7,
      now,
    );

    expect(stats.days).toBe(7);
    expect(stats.total_runs).toBe(4);
    expect(stats.success_runs).toBe(3);
    expect(stats.failed_runs).toBe(1);
    expect(stats.error_rate).toBe(25);
    expect(stats.avg_duration_ms).toBe(50);
    expect(stats.daily).toHaveLength(7);
    expect(stats.daily.find((d) => d.day === "2026-11-30")).toEqual({
      day: "2026-11-30",
      total_runs: 4,
      success_runs: 3,
      failed_runs: 1,
      avg_duration_ms: 50,
    });
    expect(stats.by_trigger[0]).toEqual({
      trigger: "/ticket",
      total_runs: 2,
      failed_runs: 0,
      error_rate: 0,
      avg_duration_ms: 35,
    });
  });
});
