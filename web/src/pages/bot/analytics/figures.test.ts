import { describe, expect, it } from "vite-plus/test";
import {
  axisTicks,
  change,
  errorRate,
  formatChange,
  formatDuration,
  labelIndexes,
  rangeOf,
  segments,
  stepSpan,
  traceLength,
} from "./figures.ts";

describe("analytics figures", () => {
  it("falls back to 7 days for a range the plan does not keep", () => {
    expect(rangeOf("30d", 30)).toBe("30d");
    expect(rangeOf("90d", 30)).toBe("7d");
    expect(rangeOf("90d", null)).toBe("90d");
    expect(rangeOf("1y", 180)).toBe("7d");
    expect(rangeOf(null, 7)).toBe("7d");
  });

  it("writes durations in a readable unit", () => {
    expect(formatDuration(85.4, "en")).toBe("85 ms");
    expect(formatDuration(1240, "en")).toBe("1.2s");
    expect(formatDuration(90_000, "en")).toBe("1.5m");
  });

  it("compares with the period before", () => {
    expect(change(12, 10)).toBeCloseTo(0.2);
    expect(change(5, 0)).toBeNull();
    expect(change(null, 5)).toBeNull();
    expect(formatChange(0.2, "en")).toBe("+20%");
    expect(formatChange(0, "en")).toBe("0%");
    expect(errorRate({ runs: 0, failed: 0 })).toBe(0);
    expect(errorRate({ runs: 200, failed: 3 })).toBe(1.5);
  });

  it("chooses round axis values that hold the highest one", () => {
    expect(axisTicks(0)).toEqual([0, 1]);
    expect(axisTicks(3)).toEqual([0, 1, 2, 3]);
    expect(axisTicks(87)).toEqual([0, 50, 100]);
    expect(axisTicks(1240)).toEqual([0, 500, 1000, 1500]);
  });

  it("spaces labels and breaks lines", () => {
    expect(labelIndexes(24, 6)).toEqual([0, 4, 8, 12, 16, 20]);
    expect(labelIndexes(3, 6)).toEqual([0, 1, 2]);
    expect(segments([1, 2, null, null, 3, null, 0])).toEqual([[0, 1], [4], [6]]);
    expect(segments([null])).toEqual([]);
  });

  it("places steps on the time line of their run", () => {
    const steps = [
      { kind: "reply", at_ms: 0, ms: 50 },
      { kind: "wait", at_ms: 50, ms: 150 },
    ];
    expect(traceLength(120, steps)).toBe(200);
    expect(stepSpan(steps[1], 200)).toEqual({ left: 25, width: 75 });
    expect(traceLength(0, [])).toBe(1);
  });
});
