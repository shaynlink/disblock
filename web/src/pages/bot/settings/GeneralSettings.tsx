import { useId, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { api, avatarUrl, developerPortalUrl, inviteUrl } from "../../../api.ts";
import { formatPresenceActivity } from "../../../blocks/activity.ts";
import { programRequiredPermissions } from "../../../blocks/programDiff.ts";
import { LOCKED_PRESENCE } from "../../../blocks/watermark.ts";
import { Tag } from "../../../components/Tag.tsx";
import {
  Avatar,
  Button,
  CopyButton,
  Dialog,
  Input,
  Notice,
  Panel,
  PanelBody,
  PanelHeader,
} from "../../../components/ui.tsx";
import { permissionFlag } from "../../../discord/permissions.ts";
import { SELECT_CLASS, appButtonClass, cn } from "../../../lib/styles.ts";
import { useI18n } from "../../../lib/useI18n.ts";
import { useSay } from "../../../lib/useSay.ts";
import type { BotPresence, PresenceActivityType, PresenceStatus } from "../../../types.ts";
import { useBot } from "../context.ts";
import { pairText } from "../../../i18n/catalog.ts";

const PRESENCE_DOT_CLASS: Record<PresenceStatus, string> = {
  online: "bg-status-online",
  idle: "bg-warning",
  dnd: "bg-danger",
  invisible: "bg-status-stopped",
};

function PresencePanel() {
  const { copy, locale } = useI18n();
  const say = useSay();
  const { bot, billing, onBotUpdated } = useBot();
  const locked = billing ? !billing.limits.presence : false;
  const [status, setStatus] = useState<PresenceStatus>(bot.presence.status);
  const [activityType, setActivityType] = useState<PresenceActivityType>(
    bot.presence.activity_type,
  );
  const [activityText, setActivityText] = useState(bot.presence.activity_text);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const fieldId = useId();

  const edited = () => {
    setSaved(false);
    setError(null);
  };

  const draft: BotPresence = {
    status,
    activity_type: activityType,
    activity_text: activityType === "none" ? "" : activityText,
  };
  const shown = locked ? LOCKED_PRESENCE : draft;
  const previewActivity = formatPresenceActivity(shown, locale);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    edited();
    try {
      const updated = await api.updatePresence(bot.id, {
        status,
        activity_type: activityType,
        activity_text: activityType === "none" ? "" : activityText.trim(),
      });
      onBotUpdated(updated);
      setStatus(updated.presence.status);
      setActivityType(updated.presence.activity_type);
      setActivityText(updated.presence.activity_text);
      setSaved(true);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not update bot presence.", "Impossible de modifier le statut du bot."),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel>
      <PanelHeader
        title={copy.settings.presenceTitle}
        description={copy.settings.presenceDescription}
      />
      <PanelBody>
        <form onSubmit={save}>
          <fieldset disabled={locked} className="grid min-w-0 gap-4">
            {locked && (
              <Notice
                action={
                  <Link to={`/bots/${bot.id}/billing`} className={appButtonClass("outline", "sm")}>
                    {copy.plans.upgradeBot}
                  </Link>
                }
              >
                {copy.plans.presenceLocked}
              </Notice>
            )}
            <div className="flex items-center gap-3 rounded-md border border-line bg-surface-2 px-3 py-2.5">
              <div className="relative shrink-0">
                <Avatar src={avatarUrl(bot.application_id, bot.avatar)} kind="bot" size={32} />
                <span
                  className={cn(
                    "absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-surface-2",
                    PRESENCE_DOT_CLASS[shown.status],
                  )}
                />
              </div>
              <div className="min-w-0 text-[13px] leading-[18px]">
                <p className="truncate font-semibold text-ink">{bot.name}</p>
                <p className="truncate text-ink-muted">
                  {previewActivity ?? copy.settings.statuses[shown.status]}
                </p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="grid gap-1.5 text-xs font-medium text-ink-muted">
                <label htmlFor={`${fieldId}-status`}>{copy.settings.statusLabel}</label>
                <select
                  id={`${fieldId}-status`}
                  value={shown.status}
                  onChange={(event) => {
                    setStatus(event.target.value as PresenceStatus);
                    edited();
                  }}
                  className={SELECT_CLASS}
                >
                  <option value="online">{copy.settings.statuses.online}</option>
                  <option value="idle">{copy.settings.statuses.idle}</option>
                  <option value="dnd">{copy.settings.statuses.dnd}</option>
                  <option value="invisible">{copy.settings.statuses.invisible}</option>
                </select>
              </div>
              <div className="grid gap-1.5 text-xs font-medium text-ink-muted">
                <label htmlFor={`${fieldId}-type`}>{copy.settings.activityTypeLabel}</label>
                <select
                  id={`${fieldId}-type`}
                  value={shown.activity_type}
                  onChange={(event) => {
                    setActivityType(event.target.value as PresenceActivityType);
                    edited();
                  }}
                  className={SELECT_CLASS}
                >
                  <option value="none">{copy.settings.activities.none}</option>
                  <option value="playing">{copy.settings.activities.playing}</option>
                  <option value="listening">{copy.settings.activities.listening}</option>
                  <option value="watching">{copy.settings.activities.watching}</option>
                  <option value="competing">{copy.settings.activities.competing}</option>
                  <option value="custom">{copy.settings.activities.custom}</option>
                </select>
              </div>
              <div className="grid gap-1.5 text-xs font-medium text-ink-muted">
                <span className="flex items-center justify-between">
                  <label htmlFor={`${fieldId}-text`}>{copy.settings.activityTextLabel}</label>
                  <span className="tabular-nums">
                    {(locked ? shown.activity_text : activityText).length}/128
                  </span>
                </span>
                <Input
                  id={`${fieldId}-text`}
                  value={shown.activity_text}
                  disabled={activityType === "none"}
                  maxLength={128}
                  placeholder={
                    activityType === "none"
                      ? copy.settings.activityPlaceholderNone
                      : copy.settings.activityPlaceholderExample
                  }
                  onChange={(event) => {
                    setActivityText(event.target.value);
                    edited();
                  }}
                />
              </div>
            </div>
            {error && <Notice tone="danger">{error}</Notice>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-ink-muted">{copy.settings.presenceHint}</p>
              <div className="flex items-center gap-2.5">
                {saved && (
                  <span className="flex items-center gap-1 text-xs font-medium text-spark-ink">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    {copy.settings.presenceSaved}
                  </span>
                )}
                <Button type="submit" variant="outline" size="sm" disabled={saving}>
                  {saving && <Loader2 className="animate-spin" />}
                  {copy.settings.savePresence}
                </Button>
              </div>
            </div>
          </fieldset>
        </form>
      </PanelBody>
    </Panel>
  );
}

/** Appearance on Discord, where the bot is invited, its application, and its removal. */
export function GeneralSettings() {
  const { copy, locale } = useI18n();
  const say = useSay();
  const { bot, detail } = useBot();
  const navigate = useNavigate();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const permissions = programRequiredPermissions(detail.program);

  const remove = async () => {
    setRemoving(true);
    setError(null);
    try {
      await api.deleteBot(bot.id);
      await navigate("/", { replace: true });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not remove the bot", "Impossible de supprimer le bot"),
      );
      setRemoving(false);
      setConfirmOpen(false);
    }
  };

  return (
    <div className="grid gap-6">
      <PresencePanel />

      <Panel>
        <PanelHeader
          title={copy.settings.serversTitle}
          description={copy.settings.serversDescription}
          action={
            <a
              href={inviteUrl(bot.application_id, permissions.bitmask)}
              target="_blank"
              rel="noreferrer"
              className={appButtonClass("outline", "sm")}
            >
              {copy.botHeader.addToServer}
              <ExternalLink />
            </a>
          }
        />
        <PanelBody className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
          <span className="mr-1 font-medium text-ink">{copy.settings.includedPermissions}</span>
          <Tag tone="outline">{copy.settings.corePermissions}</Tag>
          {permissions.extra.map((key) => (
            <Tag key={key} tone="info">
              {pairText(permissionFlag(key).label, locale)}
            </Tag>
          ))}
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader
          title={copy.botPages.settings.identityTitle}
          description={copy.botPages.settings.identityDescription}
          action={
            <a
              href={developerPortalUrl(bot.application_id)}
              target="_blank"
              rel="noreferrer"
              className={appButtonClass("ghost", "sm")}
            >
              {copy.botPages.settings.developerPortal}
              <ExternalLink />
            </a>
          }
        />
        <PanelBody className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="min-w-0">
            <span className="text-ink-muted">{copy.settings.applicationId} </span>
            <code className="rounded-xs bg-surface-3 px-1.5 py-0.5 font-mono text-xs">
              {bot.application_id}
            </code>
          </div>
          <CopyButton value={bot.application_id} />
        </PanelBody>
      </Panel>

      <section className="grid gap-3">
        <h2 className="text-[11px] leading-[14px] font-semibold tracking-[0.08em] text-danger uppercase">
          {copy.botPages.settings.dangerTitle}
        </h2>
        <Panel className="border-danger/40">
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
            <div className="min-w-0 flex-[1_1_240px]">
              <h3 className="text-sm leading-5 font-semibold text-ink">
                {copy.settings.removeTitle}
              </h3>
              <p className="mt-0.5 text-[13px] leading-[18px] text-ink-muted">
                {copy.settings.removeDescription}
              </p>
            </div>
            <Button variant="destructive" onClick={() => setConfirmOpen(true)} disabled={removing}>
              {copy.settings.remove}
            </Button>
          </div>
          {error && (
            <PanelBody className="pt-0">
              <Notice tone="danger">{error}</Notice>
            </PanelBody>
          )}
        </Panel>
      </section>

      <Dialog
        open={confirmOpen}
        onClose={() => !removing && setConfirmOpen(false)}
        title={`${copy.settings.removeBot} — ${bot.name}`}
        description={copy.settings.removeConfirmDesc}
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmOpen(false)} disabled={removing}>
            {copy.settings.cancel}
          </Button>
          <Button variant="destructive" onClick={() => void remove()} disabled={removing}>
            {removing && <Loader2 className="animate-spin" />}
            {copy.settings.removeBot}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
