import { useCallback, useEffect, useState } from "react";
import { Loader2, Play, Square } from "lucide-react";
import { Link, Outlet, useMatch, useNavigate, useParams } from "react-router";
import { ApiError, type BillingStatus, api } from "../../api.ts";
import { TopBar } from "../../components/AppChrome.tsx";
import { BotSwitcher } from "../../components/BotSwitcher.tsx";
import { Button, Notice, StatusBadge } from "../../components/ui.tsx";
import { CloudBotContext } from "../../lib/cloudBot.ts";
import { savedText } from "../../lib/say.ts";
import { appButtonClass } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { useSay } from "../../lib/useSay.ts";
import type { Bot, BotDetail, BotIntents, Program, SavedProgram } from "../../types.ts";
import { usePolling } from "../../usePolling.ts";
import type { BotOutlet } from "./context.ts";

export function BotLayout() {
  const { locale, copy } = useI18n();
  const say = useSay();
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const page = useMatch("/bots/:id/:page/*")?.params.page;
  const settingsSection = useMatch("/bots/:id/settings/:section")?.params.section;
  const isEditor = page === "blocks";
  // Keyed by bot id, so switching bots never shows the previous one.
  const [loaded, setLoaded] = useState<BotDetail | null>(null);
  const detail = loaded?.id === id ? loaded : null;
  const [bot, setBot] = useState<Bot | null>(null);
  const [bots, setBots] = useState<Bot[]>([]);
  const [loadedBilling, setLoadedBilling] = useState<{ id: string; status: BillingStatus } | null>(
    null,
  );
  const billing = loadedBilling?.id === id ? loadedBilling.status : null;
  const [loadedIntents, setLoadedIntents] = useState<{ id: string; intents: BotIntents } | null>(
    null,
  );
  const intents = loadedIntents?.id === id ? loadedIntents.intents : null;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .bot(id)
      .then((bot) => {
        if (active) {
          setLoaded(bot);
          setBot(bot);
        }
      })
      .catch((failure: unknown) => {
        if (!active) {
          return;
        }
        if (failure instanceof ApiError && failure.status === 404) {
          void navigate("/", { replace: true });
        } else {
          setError(
            failure instanceof Error
              ? failure.message
              : say("Could not load the bot", "Impossible de charger le bot"),
          );
        }
      });
    return () => {
      active = false;
    };
  }, [id, navigate, say]);

  useEffect(() => {
    let active = true;
    // Only the plan hints in the pages depend on it: the server enforces every limit.
    api.billingStatus(id).then(
      (status) => active && setLoadedBilling({ id, status }),
      () => active && setLoadedBilling(null),
    );
    return () => {
      active = false;
    };
  }, [id]);

  const refreshBots = useCallback(async () => {
    const listed = await api.bots();
    setBots(listed);
    const current = listed.find((item) => item.id === id);
    if (current) {
      setBot(current);
    }
  }, [id]);

  usePolling(refreshBots, 4000, id);

  // Reading the intents asks Discord with the bot's token, so opening a bot also tells whether
  // that token still works. A new token is checked again.
  const tokenRejected = bot?.id === id && bot.token_rejected;
  useEffect(() => {
    let active = true;
    api.botIntents(id).then(
      (loaded) => active && setLoadedIntents({ id, intents: loaded }),
      () => {
        if (active) {
          setLoadedIntents(null);
          void refreshBots().catch(() => undefined);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [id, tokenRejected, refreshBots]);

  const setEnabled = useCallback(
    async (enabled: boolean) => {
      setBusy(true);
      setError(null);
      setBot(
        (current) => current && { ...current, enabled, status: enabled ? "starting" : "stopped" },
      );
      try {
        await api.setEnabled(id, enabled);
      } catch (failure) {
        setError(
          failure instanceof Error
            ? failure.message
            : say("Could not change the bot", "Impossible de modifier le bot"),
        );
        setBot((current) => current && { ...current, enabled: !enabled });
      } finally {
        setBusy(false);
      }
    },
    [id, say],
  );

  const resume = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await api.resumeBot(id);
      await refreshBots();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not resume the bot", "Impossible de relancer le bot"),
      );
    } finally {
      setBusy(false);
    }
  }, [id, refreshBots, say]);

  const onProgramSaved = useCallback((workspace: object, program: Program, saved: SavedProgram) => {
    // `program` is what production runs: a save that went live in test leaves it.
    setLoaded(
      (current) =>
        current && {
          ...current,
          workspace,
          latest_version: saved.version,
          unopened_version: null,
          ...(saved.environment === "production" ? { program } : {}),
        },
    );
  }, []);

  const onBotUpdated = useCallback((summary: Bot) => {
    setBot(summary);
    setLoaded((current) => (current ? { ...current, ...summary } : current));
  }, []);

  useEffect(() => {
    if (bot) {
      document.title = `${bot.name} — Disblock`;
    }
  }, [bot]);

  if (!detail || !bot) {
    return (
      <>
        <TopBar crumbs={[{ label: copy.nav.bots, to: "/" }, { label: "…" }]} />
        {error ? (
          <Notice tone="danger" className={isEditor ? "m-4" : undefined}>
            {error}
          </Notice>
        ) : (
          <div className="flex flex-1 justify-center py-12">
            <Loader2 className="size-8 animate-spin text-spark-ink" />
          </div>
        )}
      </>
    );
  }

  const outlet: BotOutlet = {
    bot,
    detail,
    billing,
    intents,
    setEnabled,
    onProgramSaved,
    onBotUpdated,
  };
  const pageLabel: Record<string, string> = {
    blocks: copy.nav.blocks,
    activity: copy.nav.activity,
    analytics: copy.nav.analytics,
    environments: copy.nav.environments,
    cloud: copy.nav.cloud,
    servers: copy.nav.servers,
    billing: copy.nav.billing,
    settings: copy.nav.settings,
  };
  const pageName = page ? pageLabel[page] : undefined;
  const suspension = bot.suspension;
  // The Discord settings hold the endpoint and the token, so they need no link to them.
  const onDiscordSettings = page === "settings" && settingsSection === "discord";
  const endpointMissing = !bot.interactions_verified_at && !onDiscordSettings;
  const failure =
    bot.status === "error" && !bot.token_rejected && bot.status_detail
      ? savedText(bot.status_detail, bot.status_detail_fr, locale)
      : null;
  const flush = isEditor ? "rounded-none" : undefined;
  const hasNotice =
    Boolean(suspension) ||
    Boolean(error) ||
    endpointMissing ||
    bot.token_rejected ||
    Boolean(failure);

  return (
    <>
      <TopBar
        crumbs={[
          { label: copy.nav.bots, to: "/" },
          pageName ? { label: bot.name, to: `/bots/${bot.id}` } : { label: bot.name },
          ...(pageName ? [{ label: pageName }] : []),
        ]}
        actions={
          <div className="flex items-center gap-3">
            <StatusBadge bot={bot} />
            <Button
              variant="outline"
              size="sm"
              onClick={() => void setEnabled(!bot.enabled)}
              disabled={busy || Boolean(suspension)}
            >
              {busy ? <Loader2 className="animate-spin" /> : bot.enabled ? <Square /> : <Play />}
              {bot.enabled ? copy.botHeader.stopBot : copy.botHeader.startBot}
            </Button>
          </div>
        }
      />
      <BotSwitcher bot={bot} bots={bots.length > 0 ? bots : [bot]} page={page ? `/${page}` : ""} />
      <div className="flex min-h-0 flex-1 flex-col">
        {hasNotice && (
          <div className={isEditor ? "grid" : "mb-6 grid gap-2"}>
            {suspension && (
              <Notice
                tone="danger"
                title={copy.suspension.title}
                className={flush}
                action={
                  suspension.reason === "rate_limit" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void resume()}
                      disabled={busy}
                    >
                      {busy ? <Loader2 className="animate-spin" /> : <Play />}
                      {copy.suspension.resume}
                    </Button>
                  )
                }
              >
                {suspension.reason === "rate_limit"
                  ? copy.suspension.rateLimit
                  : copy.suspension.admin}
                {suspension.note && <p className="mt-1">{copy.suspension.note(suspension.note)}</p>}
              </Notice>
            )}
            {bot.token_rejected && (
              <Notice
                tone="danger"
                title={copy.tokenRejected.title}
                className={flush}
                action={
                  !onDiscordSettings && (
                    <Link
                      to={`/bots/${bot.id}/settings/discord`}
                      className={appButtonClass("outline", "sm")}
                    >
                      {copy.tokenRejected.action}
                    </Link>
                  )
                }
              >
                {copy.tokenRejected.body}
              </Notice>
            )}
            {endpointMissing && (
              <Notice
                tone="warning"
                title={copy.connectBot.pendingTitle}
                className={flush}
                action={
                  <Link
                    to={`/bots/${bot.id}/settings/discord`}
                    className={appButtonClass("outline", "sm")}
                  >
                    {copy.connectBot.pendingAction}
                  </Link>
                }
              >
                {copy.connectBot.pendingBody}
              </Notice>
            )}
            {failure && (
              <Notice tone="danger" className={flush}>
                {failure}
              </Notice>
            )}
            {error && (
              <Notice tone="danger" className={flush}>
                {error}
              </Notice>
            )}
          </div>
        )}
        <CloudBotContext.Provider value={bot.id}>
          <Outlet context={outlet} />
        </CloudBotContext.Provider>
      </div>
    </>
  );
}
