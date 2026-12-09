import { useCallback, useState } from "react";
import { api } from "./api.ts";
import type { ExecutionEntry } from "./types.ts";
import { usePolling } from "./usePolling.ts";

/**
 * An environment's execution history, refreshed every few seconds. Switching
 * environments shows nothing until the new one has loaded, never the previous
 * environment's runs.
 */
export function useExecutions(botId: string, environment: string) {
  const key = `${botId}:${environment}`;
  const [loaded, setLoaded] = useState<{ key: string; entries: ExecutionEntry[] } | null>(null);
  const refresh = useCallback(async () => {
    const entries = await api.executions(botId, environment);
    setLoaded({ key: `${botId}:${environment}`, entries });
  }, [botId, environment]);
  usePolling(refresh, 5000, key);
  return { entries: loaded?.key === key ? loaded.entries : null, refresh };
}
