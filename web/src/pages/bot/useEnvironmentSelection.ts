import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { api } from "../../api.ts";

const PARAM = "environment";
const PRODUCTION = "production";

/**
 * The environment whose runs, secrets and webhooks a bot page shows. It lives
 * in the URL, so a reload or a shared link keeps it, and falls back to
 * production when the bot has no environment by that name.
 */
export function useEnvironmentSelection(botId: string) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [slugs, setSlugs] = useState<string[]>([PRODUCTION]);

  useEffect(() => {
    let active = true;
    api
      .botEnvironments(botId)
      .then((environments) => {
        if (active) setSlugs(environments.map((environment) => environment.slug));
      })
      .catch(() => {
        // Production stays selectable: it is the environment every bot has.
      });
    return () => {
      active = false;
    };
  }, [botId]);

  const requested = searchParams.get(PARAM) ?? PRODUCTION;
  const environment = slugs.includes(requested) ? requested : PRODUCTION;

  const setEnvironment = useCallback(
    (next: string) => {
      setSearchParams(
        (current) => {
          const params = new URLSearchParams(current);
          if (next === PRODUCTION) params.delete(PARAM);
          else params.set(PARAM, next);
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  return { environment, slugs, setEnvironment };
}
