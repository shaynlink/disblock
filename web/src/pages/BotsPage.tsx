import { useState } from "react";
import { Loader2, Pencil, Plus, Settings } from "lucide-react";
import { Link } from "react-router";
import { api, avatarUrl } from "../api.ts";
import { type TemplateId, templateInfo } from "../blocks/templateCatalog.ts";
import { AddBotDialog } from "../components/AddBotDialog.tsx";
import { WaitlistNotice } from "../components/WaitlistNotice.tsx";
import { TopBar } from "../components/AppChrome.tsx";
import { Avatar, Button, Notice, PageHeader, StatusBadge, Switch } from "../components/ui.tsx";
import { Tag } from "../components/Tag.tsx";
import { type PendingImportKind, clearPendingImport, pendingImport } from "../lib/pendingImport.ts";
import { clearPendingTemplate, pendingTemplate } from "../lib/pendingTemplate.ts";
import { appButtonClass } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import { useSay } from "../lib/useSay.ts";
import type { Bot } from "../types.ts";
import { usePolling } from "../usePolling.ts";

export function BotsPage() {
  const { copy, locale } = useI18n();
  const say = useSay();
  const [bots, setBots] = useState<Bot[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [template, setTemplate] = useState(pendingTemplate);
  const dismissTemplate = () => {
    clearPendingTemplate();
    setTemplate(null);
  };
  const [pendingKind, setPendingKind] = useState<PendingImportKind | null>(
    () => pendingImport()?.kind ?? null,
  );
  const dismissImport = () => {
    clearPendingImport();
    setPendingKind(null);
  };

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
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not change the bot", "Impossible de modifier le bot"),
      );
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
      {template && (
        <Notice
          className="mb-6"
          title={copy.botsPage.pendingTemplateTitle(templateInfo(template, locale).name)}
          action={
            <Button variant="ghost" size="sm" onClick={dismissTemplate}>
              {copy.botsPage.pendingTemplateDismiss}
            </Button>
          }
        >
          {copy.botsPage.pendingTemplateText}
        </Notice>
      )}
      {pendingKind && (
        <Notice
          className="mb-6"
          title={copy.botsPage.pendingImportTitle[pendingKind]}
          action={
            <Button variant="ghost" size="sm" onClick={dismissImport}>
              {copy.botsPage.pendingTemplateDismiss}
            </Button>
          }
        >
          {copy.botsPage.pendingImportText[pendingKind]}
        </Notice>
      )}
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
            <BotCard
              key={bot.id}
              bot={bot}
              template={template}
              pendingKind={pendingKind}
              onToggle={(enabled) => setEnabled(bot, enabled)}
            />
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

function BotCard({
  bot,
  template,
  pendingKind,
  onToggle,
}: {
  bot: Bot;
  /** A template chosen on the public site, opened in the editor of the bot picked for it. */
  template: TemplateId | null;
  /** A message or command built with a public tool, added to the editor of the bot picked. */
  pendingKind: PendingImportKind | null;
  onToggle: (enabled: boolean) => void;
}) {
  const { copy } = useI18n();
  const editorQuery = template
    ? `?templates=${template}`
    : pendingKind
      ? `?import=${pendingKind}`
      : "";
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
                <StatusBadge bot={bot} />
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
        <Link
          to={`/bots/${bot.id}/blocks${editorQuery}`}
          onClick={template ? clearPendingTemplate : undefined}
          className={appButtonClass(editorQuery ? "default" : "outline", "sm")}
        >
          <Pencil />
          {copy.botsPage.editBlocks}
        </Link>
      </div>
    </article>
  );
}
