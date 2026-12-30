import { useEffect, useState } from "react";

interface Settled<T> {
  load: () => Promise<T>;
  refresh: number;
  /** What the data is about: another bot or environment never shows it. */
  scope: string;
  data: T | null;
  error: string | null;
}

/**
 * Data that follows the filters: it loads again when `load` or `refresh` changes, and keeps
 * showing the previous answer of the same `scope`, marked `busy`, until the new one is there.
 * `load` must be memoized.
 */
export function useRemote<T>(
  load: () => Promise<T>,
  refresh: number,
  scope: string,
  failedMessage: string,
): { data: T | null; error: string | null; busy: boolean } {
  const [settled, setSettled] = useState<Settled<T> | null>(null);

  useEffect(() => {
    let active = true;
    load().then(
      (data) => {
        if (active) setSettled({ load, refresh, scope, data, error: null });
      },
      (failure: unknown) => {
        if (!active) return;
        const error = failure instanceof Error ? failure.message : failedMessage;
        setSettled((previous) => ({
          load,
          refresh,
          scope,
          data: previous?.scope === scope ? previous.data : null,
          error,
        }));
      },
    );
    return () => {
      active = false;
    };
  }, [load, refresh, scope, failedMessage]);

  const shown = settled?.scope === scope ? settled : null;
  return {
    data: shown?.data ?? null,
    error: shown?.error ?? null,
    busy: shown?.load !== load || shown.refresh !== refresh,
  };
}
