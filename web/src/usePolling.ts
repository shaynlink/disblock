import { useEffect, useRef } from "react";

/**
 * Without any input for this long, a visible tab counts as left open: polling
 * on would keep the database awake for nobody.
 */
export const IDLE_AFTER_MS = 10 * 60_000;

const INPUT_EVENTS = ["pointermove", "pointerdown", "wheel", "keydown"] as const;

/**
 * Call `task` now and then every `intervalMs` while someone is there. In a
 * hidden or idle tab it stops, and starts again at once when the tab is shown
 * or used. Returns how to stop for good.
 */
export function startPolling(task: () => Promise<void>, intervalMs: number): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastInput = Date.now();
  let paused = false;
  let stopped = false;

  const attended = () =>
    document.visibilityState === "visible" && Date.now() - lastInput < IDLE_AFTER_MS;

  const tick = async () => {
    if (!attended()) {
      paused = true;
      return;
    }
    try {
      await task();
    } catch {
      // A failed refresh is retried on the next tick.
    }
    if (!stopped) {
      timer = setTimeout(tick, intervalMs);
    }
  };

  const resume = () => {
    if (document.visibilityState !== "visible") {
      return;
    }
    lastInput = Date.now();
    if (paused) {
      paused = false;
      void tick();
    }
  };

  document.addEventListener("visibilitychange", resume);
  for (const event of INPUT_EVENTS) {
    document.addEventListener(event, resume, { capture: true, passive: true });
  }
  void tick();

  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", resume);
    for (const event of INPUT_EVENTS) {
      document.removeEventListener(event, resume, { capture: true });
    }
  };
}

/** Poll with the latest `task` while the component is mounted, starting over when `key` changes. */
export function usePolling(
  task: () => Promise<void>,
  intervalMs: number,
  key: unknown = null,
): void {
  const latest = useRef(task);
  useEffect(() => {
    latest.current = task;
  });

  useEffect(() => startPolling(() => latest.current(), intervalMs), [intervalMs, key]);
}
