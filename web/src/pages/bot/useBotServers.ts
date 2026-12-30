import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api.ts";
import type { BotServer } from "../../types.ts";

interface Loaded {
  /** The bot and environment the servers belong to, so switching never shows the previous ones. */
  scope: string;
  servers: BotServer[];
  days: number;
  next: string | null;
}

/** The servers of a bot's environment, page after page as they are asked for. */
export function useBotServers(botId: string, environment: string, failedMessage: string) {
  const scope = `${botId}/${environment}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<{ scope: string; message: string } | null>(null);
  const [loading, setLoading] = useState(true);
  /** The latest request: the answer of an earlier one is dropped. */
  const latest = useRef(0);

  const load = useCallback(
    async (after: string | null) => {
      const request = ++latest.current;
      setLoading(true);
      setFailed(null);
      try {
        const page = await api.botServers(botId, environment, after);
        if (request !== latest.current) return;
        setLoaded((current) => ({
          scope,
          servers:
            after !== null && current?.scope === scope
              ? [...current.servers, ...page.servers]
              : page.servers,
          days: page.days,
          next: page.next,
        }));
      } catch (failure) {
        if (request !== latest.current) return;
        setFailed({ scope, message: failure instanceof Error ? failure.message : failedMessage });
      } finally {
        if (request === latest.current) setLoading(false);
      }
    },
    [botId, environment, scope, failedMessage],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void load(null), 0);
    return () => {
      window.clearTimeout(timer);
      latest.current += 1;
    };
  }, [load]);

  const current = loaded?.scope === scope ? loaded : null;
  const next = current?.next ?? null;
  return {
    servers: current?.servers ?? null,
    days: current?.days ?? 0,
    hasMore: next !== null,
    loading,
    error: failed?.scope === scope ? failed.message : null,
    loadMore: () => void load(next),
    reload: () => void load(null),
  };
}
