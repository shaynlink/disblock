import { useState } from "react";
import { Loader2, Pencil, Plus, Settings } from "lucide-react";
import { Link } from "react-router";
import { api, avatarUrl } from "../api.ts";
import { AddBotDialog } from "../components/AddBotDialog.tsx";
import { WaitlistNotice } from "../components/WaitlistNotice.tsx";
import { TopBar } from "../components/AppChrome.tsx";
import { Avatar, Button, Notice, PageHeader, StatusBadge, Switch, Tag } from "../components/ui.tsx";
import { appButtonClass } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import type { Bot } from "../types.ts";
import { usePolling } from "../usePolling.ts";

export function BotsPage() {
  const { copy } = useI18n();
  const [bots, setBots] = useState<Bot[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  usePolling(async () => setBots(await api.bots()), 5000);

  const setEnabled = async (bot: Bot, enabled: boolean) => {
    setBots(
      (current) =>
        current?.map((item) =>
          item.id === bot.id
            ? { ...item, enabled, status: enabled ? "starting" : "stopped" }
            : item,
        ) ?? null,
    );
    setError(null);
    try {
      await api.setEnabled(bot.id, enabled);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not change the bot");
    }
    setBots(await api.bots());
  };

  return (
    <>
      <TopBar crumbs={[{ label: copy.nav.bots }]} />
      <PageHeader
        title={copy.botsPage.title}
        description={copy.botsPage.description}
        action={
          bots && bots.length > 0 ? (
            <Button onClick={() => setAdding(true)}>
              <Plus />
              {copy.botsPage.newBot}
            </Button>
          ) : undefined
        }
      />

      <WaitlistNotice className="mb-6" />
      {error && (
        <Notice tone="danger" className="mb-6">
          {error}
        </Notice>
      )}

      {bots === null ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-8 animate-spin text-spark-ink" />
        </div>
      ) : bots.length === 0 ? (
        <div className="flex flex-col items-center rounded-lg border border-dashed border-line-strong px-6 py-16 text-center">
          <div className="mb-6 flex gap-1" aria-hidden="true">
            <span className="h-5 w-7 rounded-xs bg-surface-3" />
            <span className="h-5 w-7 rounded-xs bg-spark shadow-base" />
            <span className="h-5 w-7 rounded-xs bg-surface-3" />
          </div>
          <h2 className="max-w-[18ch] font-display text-[30px] leading-[34px] font-[750] tracking-[-0.02em]">
            {copy.botsPage.noBotTitle}
          </h2>
          <p className="mt-3 mb-6 max-w-[44ch] text-[15px] leading-[22px] text-ink-muted">
            {copy.botsPage.noBotDescription}
          </p>
          <Button size="lg" onClick={() => setAdding(true)}>
            <Plus />
            {copy.botsPage.connectFirst}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {bots.map((bot) => (
            <BotCard key={bot.id} bot={bot} onToggle={(enabled) => setEnabled(bot, enabled)} />
          ))}
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex min-h-[136px] cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line-strong text-[13px] leading-[18px] font-medium text-ink-muted transition-colors hover:border-ink-muted hover:bg-surface-1 hover:text-ink"
          >
            <Plus className="size-5" aria-hidden="true" />
            {copy.botsPage.newBot}
          </button>
        </div>
      )}

      <AddBotDialog
        open={adding}
        onClose={() => {
          setAdding(false);
          // A bot connected without finishing setup shows it at once.
          void api.bots().then(setBots, () => undefined);
        }}
      />
    </>
  );
}

function BotCard({ bot, onToggle }: { bot: Bot; onToggle: (enabled: boolean) => void }) {
  const { copy } = useI18n();
  return (
    <article className="flex flex-col rounded-lg border border-line bg-surface-1 transition-colors hover:border-line-strong">
      <div className="flex items-start gap-3 p-4">
        <Link to={`/bots/${bot.id}`} className="flex min-w-0 flex-1 items-start gap-3 rounded-md">
          <Avatar src={avatarUrl(bot.application_id, bot.avatar)} kind="bot" size={40} />
          <div className="min-w-0">
            <h3 className="truncate text-[15px] leading-5 font-semibold">{bot.name}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              {bot.suspension ? (
                <Tag tone="danger">{copy.suspension.tag}</Tag>
              ) : (
                <StatusBadge status={bot.status} detail={bot.status_detail} />
              )}
              <span className="text-ink-faint" aria-hidden="true">
                ·
              </span>
              <span className="truncate font-mono">{bot.application_id}</span>
              {!bot.interactions_verified_at && (
                <Tag tone="warning">{copy.connectBot.pendingTag}</Tag>
              )}
            </div>
          </div>
        </Link>
        <Link
          to={`/bots/${bot.id}/settings`}
          className={appButtonClass("ghost", "icon", "size-7")}
          aria-label={`${bot.name} ${copy.nav.settings}`}
        >
          <Settings />
        </Link>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
        <Switch
          checked={bot.enabled}
          onChange={onToggle}
          disabled={Boolean(bot.suspension)}
          label={`${copy.botsPage.statusLabel} ${bot.name}`}
        >
          {copy.nav.running}
        </Switch>
        <Link to={`/bots/${bot.id}/blocks`} className={appButtonClass("outline", "sm")}>
          <Pencil />
          {copy.botsPage.editBlocks}
        </Link>
      </div>
    </article>
  );
}
