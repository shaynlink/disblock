import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Radio,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useNavigate } from "react-router";
import { api, avatarUrl, inviteUrl } from "../../api.ts";
import { formatPresenceActivity } from "../../blocks/activity.ts";
import { programRequiredIntents, programRequiredPermissions } from "../../blocks/programDiff.ts";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Dialog,
  Input,
  Switch,
} from "../../components/ui.tsx";
import { buttonClass, cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import type { BotIntents, BotPresence, PresenceActivityType, PresenceStatus } from "../../types.ts";
import { useBot } from "./context.ts";

const PRESENCE_DOT_CLASS: Record<PresenceStatus, string> = {
  online: "bg-emerald-500",
  idle: "bg-amber-400",
  dnd: "bg-rose-500",
  invisible: "bg-zinc-400",
};

function IntentBadge({ enabled, needed }: { enabled: boolean; needed: boolean }) {
  const { copy } = useI18n();
  if (enabled) {
    return (
      <Badge className="bg-emerald-500/15 text-emerald-700">
        <CheckCircle2 className="mr-1 size-3" aria-hidden="true" />
        {copy.settings.enabledOnDiscord}
      </Badge>
    );
  }
  if (needed) {
    return (
      <Badge className="bg-amber-500/15 text-amber-800">
        <AlertTriangle className="mr-1 size-3" aria-hidden="true" />
        {copy.settings.requiredByTriggers}
      </Badge>
    );
  }
  return <Badge className="bg-muted text-muted-foreground">{copy.settings.disabledNotUsed}</Badge>;
}

export function SettingsPage() {
  const { copy } = useI18n();
  const { bot, detail, setEnabled, onBotUpdated } = useBot();
  const navigate = useNavigate();
  const [removing, setRemoving] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [intents, setIntents] = useState<BotIntents | null>(null);
  const [intentsError, setIntentsError] = useState<string | null>(null);
  const [loadingIntents, setLoadingIntents] = useState(true);

  const [presenceStatus, setPresenceStatus] = useState<PresenceStatus>(bot.presence.status);
  const [activityType, setActivityType] = useState<PresenceActivityType>(
    bot.presence.activity_type,
  );
  const [activityText, setActivityText] = useState(bot.presence.activity_text);
  const [savingPresence, setSavingPresence] = useState(false);
  const [presenceError, setPresenceError] = useState<string | null>(null);
  const [presenceSaved, setPresenceSaved] = useState(false);

  const [newToken, setNewToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [replacingToken, setReplacingToken] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [tokenReplaced, setTokenReplaced] = useState(false);

  const requiredIntents = programRequiredIntents(detail.program);
  const requiredPermissions = programRequiredPermissions(detail.program);

  const refreshIntents = useCallback(async () => {
    setLoadingIntents(true);
    setIntentsError(null);
    try {
      setIntents(await api.botIntents(bot.id));
    } catch (failure) {
      setIntentsError(
        failure instanceof Error ? failure.message : "Could not check Discord intents.",
      );
    } finally {
      setLoadingIntents(false);
    }
  }, [bot.id]);

  useEffect(() => {
    let active = true;
    api
      .botIntents(bot.id)
      .then((loaded) => {
        if (!active) return;
        setIntents(loaded);
        setIntentsError(null);
      })
      .catch((failure) => {
        if (!active) return;
        setIntentsError(
          failure instanceof Error ? failure.message : "Could not check Discord intents.",
        );
      })
      .finally(() => {
        if (active) setLoadingIntents(false);
      });
    return () => {
      active = false;
    };
  }, [bot.id]);

  const copyAppId = async () => {
    try {
      await navigator.clipboard.writeText(bot.application_id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts.
    }
  };

  const remove = async () => {
    setRemoving(true);
    setError(null);
    try {
      await api.deleteBot(bot.id);
      await navigate("/", { replace: true });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not remove the bot");
      setRemoving(false);
      setConfirmRemoveOpen(false);
    }
  };

  const draftPresence: BotPresence = {
    status: presenceStatus,
    activity_type: activityType,
    activity_text: activityType === "none" ? "" : activityText,
  };
  const previewActivity = formatPresenceActivity(draftPresence);
  const presenceDotClass = PRESENCE_DOT_CLASS[presenceStatus];
  const presenceStatusLabel = copy.settings.statuses[presenceStatus];

  const savePresence = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingPresence(true);
    setPresenceError(null);
    setPresenceSaved(false);
    try {
      const updated = await api.updatePresence(bot.id, {
        status: presenceStatus,
        activity_type: activityType,
        activity_text: activityType === "none" ? "" : activityText.trim(),
      });
      onBotUpdated(updated);
      setPresenceStatus(updated.presence.status);
      setActivityType(updated.presence.activity_type);
      setActivityText(updated.presence.activity_text);
      setPresenceSaved(true);
    } catch (failure) {
      setPresenceError(
        failure instanceof Error ? failure.message : "Could not update bot presence.",
      );
    } finally {
      setSavingPresence(false);
    }
  };

  const submitToken = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newToken.trim()) {
      setTokenError("Paste the new bot token from the Discord developer portal.");
      return;
    }
    setReplacingToken(true);
    setTokenError(null);
    setTokenReplaced(false);
    try {
      const updated = await api.replaceToken(bot.id, newToken);
      onBotUpdated(updated);
      setNewToken("");
      setShowToken(false);
      setTokenReplaced(true);
    } catch (failure) {
      setTokenError(
        failure instanceof Error ? failure.message : "Could not replace the bot token.",
      );
    } finally {
      setReplacingToken(false);
    }
  };

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader
          title={copy.settings.hostingTitle}
          description={copy.settings.hostingDescription}
          action={
            <Switch
              checked={bot.enabled}
              onChange={setEnabled}
              label={bot.enabled ? copy.botHeader.stopBot : copy.botHeader.startBot}
            />
          }
        />
        <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
          <div>
            <span className="text-muted-foreground">{copy.settings.applicationId} </span>
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{bot.application_id}</code>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={copyAppId}>
            {copiedId ? (
              <Check className="size-3.5 text-emerald-600" />
            ) : (
              <Copy className="size-3.5" />
            )}
            {copiedId ? copy.settings.copied : copy.settings.copyId}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={copy.settings.presenceTitle}
          description={copy.settings.presenceDescription}
          action={
            <div className="flex items-center gap-2 rounded-full border bg-muted/30 px-3 py-1 text-xs">
              <div className="relative shrink-0">
                <img
                  className="size-5 rounded-full bg-muted"
                  src={avatarUrl(bot.application_id, bot.avatar)}
                  alt=""
                />
                <span
                  className={cn(
                    "absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-background",
                    presenceDotClass,
                  )}
                />
              </div>
              <span className="font-medium text-foreground">{presenceStatusLabel}</span>
              {previewActivity && (
                <span className="max-w-[200px] truncate text-muted-foreground">
                  · {previewActivity}
                </span>
              )}
            </div>
          }
        />
        <CardContent>
          <form onSubmit={savePresence} className="grid gap-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                {copy.settings.statusLabel}
                <select
                  aria-label="Bot presence status"
                  value={presenceStatus}
                  onChange={(event) => {
                    setPresenceStatus(event.target.value as PresenceStatus);
                    setPresenceSaved(false);
                    setPresenceError(null);
                  }}
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <option value="online">{copy.settings.statuses.online}</option>
                  <option value="idle">{copy.settings.statuses.idle}</option>
                  <option value="dnd">{copy.settings.statuses.dnd}</option>
                  <option value="invisible">{copy.settings.statuses.invisible}</option>
                </select>
              </label>

              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                {copy.settings.activityTypeLabel}
                <select
                  aria-label="Bot activity type"
                  value={activityType}
                  onChange={(event) => {
                    setActivityType(event.target.value as PresenceActivityType);
                    setPresenceSaved(false);
                    setPresenceError(null);
                  }}
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <option value="none">{copy.settings.activities.none}</option>
                  <option value="playing">{copy.settings.activities.playing}</option>
                  <option value="listening">{copy.settings.activities.listening}</option>
                  <option value="watching">{copy.settings.activities.watching}</option>
                  <option value="competing">{copy.settings.activities.competing}</option>
                  <option value="custom">{copy.settings.activities.custom}</option>
                </select>
              </label>

              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                <span className="flex items-center justify-between">
                  <span>{copy.settings.activityTextLabel}</span>
                  <span className="tabular-nums">{activityText.length}/128</span>
                </span>
                <Input
                  aria-label="Bot activity text"
                  value={activityType === "none" ? "" : activityText}
                  disabled={activityType === "none"}
                  maxLength={128}
                  placeholder={
                    activityType === "none"
                      ? copy.settings.activityPlaceholderNone
                      : copy.settings.activityPlaceholderExample
                  }
                  onChange={(event) => {
                    setActivityText(event.target.value);
                    setPresenceSaved(false);
                    setPresenceError(null);
                  }}
                />
              </label>
            </div>

            {presenceError && (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                {presenceError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">{copy.settings.presenceHint}</p>
              <div className="flex items-center gap-2.5">
                {presenceSaved && (
                  <span className="flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    {copy.settings.presenceSaved}
                  </span>
                )}
                <Button type="submit" size="sm" disabled={savingPresence}>
                  {savingPresence ? <Loader2 className="animate-spin" /> : <Radio />}
                  {copy.settings.savePresence}
                </Button>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={copy.settings.tokenTitle}
          description={copy.settings.tokenDescription}
          action={
            <a
              href={`https://discord.com/developers/applications/${bot.application_id}/bot`}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("outline", "sm")}
            >
              <ExternalLink />
              {copy.settings.discordBotPage}
            </a>
          }
        />
        <CardContent>
          <form onSubmit={submitToken} className="grid gap-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Input
                  type={showToken ? "text" : "password"}
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="New bot token"
                  placeholder={copy.settings.tokenPlaceholder}
                  value={newToken}
                  onChange={(event) => {
                    setNewToken(event.target.value);
                    setTokenError(null);
                    setTokenReplaced(false);
                  }}
                  className="pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  aria-label={showToken ? copy.settings.hideToken : copy.settings.showToken}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                >
                  {showToken ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <Button type="submit" size="sm" disabled={replacingToken || !newToken.trim()}>
                {replacingToken ? <Loader2 className="animate-spin" /> : <KeyRound />}
                {copy.settings.replaceToken}
              </Button>
            </div>
            {tokenError && (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                {tokenError}
              </p>
            )}
            {tokenReplaced && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                {copy.settings.tokenReplaced}
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={copy.settings.serversTitle}
          description={copy.settings.serversDescription}
          action={
            <a
              href={inviteUrl(bot.application_id, requiredPermissions.bitmask)}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("outline")}
            >
              <ExternalLink />
              {copy.botHeader.addToServer}
            </a>
          }
        />
        <CardContent className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{copy.settings.includedPermissions}</span>
          <Badge className="bg-secondary text-secondary-foreground">
            {copy.settings.corePermissions}
          </Badge>
          {requiredPermissions.extraLabels.map((label) => (
            <Badge key={label} className="bg-primary/10 text-foreground">
              {label}
            </Badge>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={copy.settings.intentsTitle}
          description={copy.settings.intentsDescription}
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={refreshIntents}
              disabled={loadingIntents}
            >
              <RefreshCw className={loadingIntents ? "animate-spin" : undefined} />
              {copy.settings.refreshStatus}
            </Button>
          }
        />
        <CardContent>
          {intentsError && (
            <p className="mb-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
              {intentsError}
            </p>
          )}
          <ul className="space-y-3 text-sm text-muted-foreground">
            <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5">
              <div>
                <p className="font-medium text-foreground">{copy.settings.membersIntent}</p>
                <p className="text-xs text-muted-foreground">{copy.settings.membersIntentDesc}</p>
              </div>
              {intents ? (
                <IntentBadge enabled={intents.members} needed={requiredIntents.members} />
              ) : (
                <span className="text-xs text-muted-foreground">{copy.settings.checking}</span>
              )}
            </li>
            <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5">
              <div>
                <p className="font-medium text-foreground">{copy.settings.messageIntent}</p>
                <p className="text-xs text-muted-foreground">{copy.settings.messageIntentDesc}</p>
              </div>
              {intents ? (
                <IntentBadge
                  enabled={intents.message_content}
                  needed={requiredIntents.message_content}
                />
              ) : (
                <span className="text-xs text-muted-foreground">{copy.settings.checking}</span>
              )}
            </li>
          </ul>
          <a
            href={`https://discord.com/developers/applications/${bot.application_id}/bot`}
            target="_blank"
            rel="noreferrer"
            className={buttonClass("outline", "sm", "mt-4")}
          >
            <ExternalLink />
            {copy.settings.openIntents}
          </a>
        </CardContent>
      </Card>

      <Card className="border-destructive/30">
        <CardHeader
          title={copy.settings.removeTitle}
          description={copy.settings.removeDescription}
          action={
            <Button
              variant="destructive"
              onClick={() => setConfirmRemoveOpen(true)}
              disabled={removing}
            >
              {removing ? <Loader2 className="animate-spin" /> : <Trash2 />}
              {copy.settings.remove}
            </Button>
          }
        />
        {error && (
          <CardContent>
            <p className="text-sm text-destructive">{error}</p>
          </CardContent>
        )}
      </Card>

      <Dialog
        open={confirmRemoveOpen}
        onClose={() => !removing && setConfirmRemoveOpen(false)}
        title={`Remove ${bot.name}?`}
        description={copy.settings.removeConfirmDesc}
      >
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={() => setConfirmRemoveOpen(false)} disabled={removing}>
            {copy.settings.cancel}
          </Button>
          <Button variant="destructive" onClick={remove} disabled={removing}>
            {removing ? <Loader2 className="animate-spin" /> : <Trash2 />}
            {copy.settings.removeBot}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
