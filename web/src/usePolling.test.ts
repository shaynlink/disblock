// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { IDLE_AFTER_MS, startPolling } from "./usePolling.ts";

const INTERVAL = 5000;

describe("startPolling", () => {
  let visibility: DocumentVisibilityState;
  let stop: () => void;
  const task = vi.fn<() => Promise<void>>();

  const show = (state: DocumentVisibilityState) => {
    visibility = state;
    document.dispatchEvent(new Event("visibilitychange"));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    task.mockReset().mockResolvedValue();
    stop = startPolling(task, INTERVAL);
  });

  afterEach(() => {
    stop();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("calls the task now and at each interval, even after a failure", async () => {
    expect(task).toHaveBeenCalledTimes(1);
    task.mockRejectedValueOnce(new Error("offline"));
    await vi.advanceTimersByTimeAsync(2 * INTERVAL);
    expect(task).toHaveBeenCalledTimes(3);
  });

  it("stops in a hidden tab and refreshes as soon as it is shown", async () => {
    show("hidden");
    await vi.advanceTimersByTimeAsync(10 * INTERVAL);
    expect(task).toHaveBeenCalledTimes(1);
    show("visible");
    expect(task).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(task).toHaveBeenCalledTimes(3);
  });

  it("stops in a tab left open and refreshes on the next input", async () => {
    await vi.advanceTimersByTimeAsync(IDLE_AFTER_MS + INTERVAL);
    const calls = task.mock.calls.length;
    await vi.advanceTimersByTimeAsync(IDLE_AFTER_MS);
    expect(task).toHaveBeenCalledTimes(calls);
    document.dispatchEvent(new Event("pointermove"));
    expect(task).toHaveBeenCalledTimes(calls + 1);
  });

  it("keeps polling while the tab is used", async () => {
    await vi.advanceTimersByTimeAsync(IDLE_AFTER_MS - INTERVAL);
    document.dispatchEvent(new Event("keydown"));
    const calls = task.mock.calls.length;
    await vi.advanceTimersByTimeAsync(4 * INTERVAL);
    expect(task).toHaveBeenCalledTimes(calls + 4);
  });

  it("never calls the task again once stopped", async () => {
    stop();
    await vi.advanceTimersByTimeAsync(INTERVAL);
    show("visible");
    document.dispatchEvent(new Event("pointermove"));
    expect(task).toHaveBeenCalledTimes(1);
  });
});
