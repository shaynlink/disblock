import { useCallback, useEffect, useRef, useState } from "react";
import type { RunPage } from "../../../types.ts";

/**
 * A list read page after page. It starts again when `load` or `refresh` changes, still showing
 * the previous list, marked `busy`, until the new one is there. `load` must be memoized.
 */
export function useRunPages<T extends { id: number }>(
  load: (before: number | null) => Promise<RunPage<T>>,
  refresh: number,
  scope: string,
  failedMessage: string,
) {
  const [page, setPage] = useState<(RunPage<T> & { scope: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  /** The latest request: the answer of an earlier one is dropped. */
  const latest = useRef(0);

  const read = useCallback(
    async (before: number | null) => {
      const request = ++latest.current;
      setBusy(true);
      try {
        const next = await load(before);
        if (request !== latest.current) return;
        setPage((current) => ({
          scope,
          items: before !== null && current ? [...current.items, ...next.items] : next.items,
          more: next.more,
        }));
        setError(null);
      } catch (failure) {
        if (request !== latest.current) return;
        setError(failure instanceof Error ? failure.message : failedMessage);
      }
      setBusy(false);
    },
    [load, scope, failedMessage],
  );

  useEffect(() => {
    // The list follows the filters: they are what it is read again for.
    void Promise.resolve().then(() => read(null));
    return () => {
      latest.current += 1;
    };
  }, [read, refresh]);

  const shown = page?.scope === scope ? page : null;
  const last = shown?.items[shown.items.length - 1];
  return {
    items: shown?.items ?? null,
    more: shown?.more ?? false,
    error,
    busy,
    loadMore: () => (last ? read(last.id) : Promise.resolve()),
  };
}
