import { useCallback, useEffect, useState } from "react";
import { Loader2, Play, Square } from "lucide-react";
import { Link, Outlet, useMatch, useNavigate, useParams } from "react-router";
import { ApiError, type BillingStatus, api, avatarUrl } from "../../api.ts";
import { SidebarBot, TopBar } from "../../components/AppChrome.tsx";
import { Button, Notice, StatusBadge } from "../../components/ui.tsx";
import { appButtonClass } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import type { Bot, BotDetail, DeployedEnvironment, Program } from "../../types.ts";
import { usePolling } from "../../usePolling.ts";
import type { BotOutlet } from "./context.ts";

export function BotLayout() {
  const { copy } = useI18n();
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const page = useMatch("/bots/:id/:page/*")?.params.page;
  const settingsSection = useMatch("/bots/:id/settings/:section")?.params.section;
  const isEditor = page === "blocks";
  // Keyed by bot id, so switching bots never shows the previous one.
  const [loaded, setLoaded] = useState<BotDetail | null>(null);
  const detail = loaded?.id === id ? loaded : null;
  const [bot, setBot] = useState<Bot | null>(null);
  const [loadedBilling, setLoadedBilling] = useState<{ id: string; status: BillingStatus } | null>(
    null,
  );
  const billing = loadedBilling?.id === id ? loadedBilling.status : null;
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
          setError(failure instanceof Error ? failure.message : "Could not load the bot");
        }
      });
    return () => {
      active = false;
    };
  }, [id, navigate]);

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

  usePolling(
    async () => {
      const current = (await api.bots()).find((item) => item.id === id);
      if (current) {
        setBot(current);
      }
    },
    4000,
    id,
  );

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
        setError(failure instanceof Error ? failure.message : "Could not change the bot");
        setBot((current) => current && { ...current, enabled: !enabled });
      } finally {
        setBusy(false);
      }
    },
    [id],
  );

  const resume = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await api.resumeBot(id);
      const current = (await api.bots()).find((item) => item.id === id);
      if (current) {
        setBot(current);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not resume the bot");
    } finally {
      setBusy(false);
    }
  }, [id]);

  const onProgramSaved = useCallback(
    (workspace: object, program: Program, environment: DeployedEnvironment) => {
      // `program` is what production runs: a save that went live in test leaves it.
      setLoaded(
        (current) =>
          current && {
            ...current,
            workspace,
            ...(environment === "production" ? { program } : {}),
          },
      );
    },
    [],
  );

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

  const outlet: BotOutlet = { bot, detail, billing, setEnabled, onProgramSaved, onBotUpdated };
  const pageLabel: Record<string, string> = {
    blocks: copy.nav.blocks,
    activity: copy.nav.activity,
    environments: copy.nav.environments,
    billing: copy.nav.billing,
    settings: copy.nav.settings,
  };
  const pageName = page ? pageLabel[page] : undefined;
  const suspension = bot.suspension;
  // The Discord settings hold the endpoint itself, so they need no reminder.
  const endpointMissing =
    !bot.interactions_verified_at && !(page === "settings" && settingsSection === "discord");
  const flush = isEditor ? "rounded-none" : undefined;
  const hasNotice =
    Boolean(suspension) ||
    Boolean(error) ||
    endpointMissing ||
    (bot.status === "error" && Boolean(bot.status_detail));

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
            <StatusBadge status={bot.status} detail={bot.status_detail} />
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
      <SidebarBot name={bot.name} avatar={avatarUrl(bot.application_id, bot.avatar)} />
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
            {bot.status === "error" && bot.status_detail && (
              <Notice tone="danger" className={flush}>
                {bot.status_detail}
              </Notice>
            )}
            {error && (
              <Notice tone="danger" className={flush}>
                {error}
              </Notice>
            )}
          </div>
        )}
        <Outlet context={outlet} />
      </div>
    </>
  );
}
