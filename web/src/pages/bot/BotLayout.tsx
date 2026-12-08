import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Loader2, Play } from "lucide-react";
import { Link, Outlet, useMatch, useNavigate, useParams } from "react-router";
import { ApiError, type BillingStatus, api, avatarUrl, inviteUrl } from "../../api.ts";
import { formatPresenceActivity } from "../../blocks/activity.ts";
import { programRequiredPermissions } from "../../blocks/programDiff.ts";
import { SidebarBot, TopBar } from "../../components/AppChrome.tsx";
import { Avatar, Button, Notice, StatusBadge, Switch } from "../../components/ui.tsx";
import { appButtonClass } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import type { Bot, BotDetail, DeployedEnvironment, Program } from "../../types.ts";
import { usePolling } from "../../usePolling.ts";
import type { BotOutlet } from "./context.ts";

export function BotLayout() {
  const { copy } = useI18n();
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const page = useMatch("/bots/:id/:page")?.params.page;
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
  const avatar = avatarUrl(bot.application_id, bot.avatar);
  const pageLabel: Record<string, string> = {
    blocks: copy.nav.blocks,
    activity: copy.nav.activity,
    environments: copy.nav.environments,
    billing: copy.nav.billing,
    settings: copy.nav.settings,
  };
  const pageName = page ? pageLabel[page] : undefined;
  const presence = formatPresenceActivity(bot.presence);
  const suspension = bot.suspension;
  // The settings page holds the endpoint itself, so it needs no reminder.
  const endpointMissing = !bot.interactions_verified_at && page !== "settings";
  const notices = (
    <>
      {suspension && (
        <Notice
          tone="danger"
          title={copy.suspension.title}
          className={isEditor ? "rounded-none" : undefined}
          action={
            suspension.reason === "rate_limit" && (
              <Button variant="outline" size="sm" onClick={() => void resume()} disabled={busy}>
                {busy ? <Loader2 className="animate-spin" /> : <Play />}
                {copy.suspension.resume}
              </Button>
            )
          }
        >
          {suspension.reason === "rate_limit" ? copy.suspension.rateLimit : copy.suspension.admin}
          {suspension.note && <p className="mt-1">{copy.suspension.note(suspension.note)}</p>}
        </Notice>
      )}
      {endpointMissing && (
        <Notice
          tone="warning"
          title={copy.connectBot.pendingTitle}
          className={isEditor ? "rounded-none" : undefined}
          action={
            <Link to={`/bots/${bot.id}/settings`} className={appButtonClass("outline", "sm")}>
              {copy.connectBot.pendingAction}
            </Link>
          }
        >
          {copy.connectBot.pendingBody}
        </Notice>
      )}
      {bot.status === "error" && bot.status_detail && (
        <Notice tone="danger" className={isEditor ? "rounded-none" : undefined}>
          {bot.status_detail}
        </Notice>
      )}
      {error && (
        <Notice tone="danger" className={isEditor ? "rounded-none" : undefined}>
          {error}
        </Notice>
      )}
    </>
  );

  return (
    <>
      <TopBar
        crumbs={[
          { label: copy.nav.bots, to: "/" },
          pageName ? { label: bot.name, to: `/bots/${bot.id}` } : { label: bot.name },
          ...(pageName ? [{ label: pageName }] : []),
        ]}
        actions={
          <div className="flex items-center gap-2">
            <Link to={`/bots/${bot.id}/environments`} className={appButtonClass("outline", "sm")}>
              {copy.nav.environments}
            </Link>
            <Switch
              checked={bot.enabled}
              onChange={setEnabled}
              disabled={busy || Boolean(suspension)}
              label={bot.enabled ? copy.botHeader.stopBot : copy.botHeader.startBot}
            >
              {copy.nav.running}
            </Switch>
          </div>
        }
      />
      <SidebarBot name={bot.name} avatar={avatar} />
      {isEditor ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {notices}
          <Outlet context={outlet} />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-6">
            <div className="flex min-w-0 items-center gap-4">
              <Avatar src={avatar} kind="bot" size={56} />
              <div className="min-w-0">
                <h1 className="truncate font-display text-[30px] leading-[34px] font-bold tracking-[-0.015em]">
                  {bot.name}
                </h1>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <StatusBadge status={bot.status} detail={bot.status_detail} />
                  {presence && <span className="text-xs text-ink-muted">{presence}</span>}
                </div>
              </div>
            </div>
            <a
              href={inviteUrl(
                bot.application_id,
                programRequiredPermissions(detail.program).bitmask,
              )}
              target="_blank"
              rel="noreferrer"
              className={appButtonClass("outline")}
            >
              <ExternalLink />
              {copy.botHeader.addToServer}
            </a>
          </div>
          {(suspension ||
            error ||
            endpointMissing ||
            (bot.status === "error" && bot.status_detail)) && (
            <div className="mb-6 grid gap-2">{notices}</div>
          )}
          <Outlet context={outlet} />
        </div>
      )}
    </>
  );
}
