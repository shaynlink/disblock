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
import type { BotIntents, BotPresence, PresenceActivityType, PresenceStatus } from "../../types.ts";
import { useBot } from "./context.ts";

const PRESENCE_STATUS_META: Record<PresenceStatus, { label: string; dotClass: string }> = {
  online: { label: "Online", dotClass: "bg-emerald-500" },
  idle: { label: "Idle", dotClass: "bg-amber-400" },
  dnd: { label: "Do Not Disturb", dotClass: "bg-rose-500" },
  invisible: { label: "Invisible", dotClass: "bg-zinc-400" },
};

function IntentBadge({ enabled, needed }: { enabled: boolean; needed: boolean }) {
  if (enabled) {
    return (
      <Badge className="bg-emerald-500/15 text-emerald-700">
        <CheckCircle2 className="mr-1 size-3" aria-hidden="true" />
        Enabled on Discord
      </Badge>
    );
  }
  if (needed) {
    return (
      <Badge className="bg-amber-500/15 text-amber-800">
        <AlertTriangle className="mr-1 size-3" aria-hidden="true" />
        Required by triggers
      </Badge>
    );
  }
  return <Badge className="bg-muted text-muted-foreground">Disabled (not used)</Badge>;
}

export function SettingsPage() {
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
  const presenceMeta = PRESENCE_STATUS_META[presenceStatus];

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
          title="Hosting"
          description="When it is off, the bot disconnects from Discord and stops answering."
          action={
            <Switch
              checked={bot.enabled}
              onChange={setEnabled}
              label={bot.enabled ? "Stop the bot" : "Start the bot"}
            />
          }
        />
        <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
          <div>
            <span className="text-muted-foreground">Application ID: </span>
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{bot.application_id}</code>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={copyAppId}>
            {copiedId ? (
              <Check className="size-3.5 text-emerald-600" />
            ) : (
              <Copy className="size-3.5" />
            )}
            {copiedId ? "Copied" : "Copy ID"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title="Bot presence"
          description="Set the online status and Discord activity shown on your bot's profile."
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
                    presenceMeta.dotClass,
                  )}
                />
              </div>
              <span className="font-medium text-foreground">{presenceMeta.label}</span>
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
                Status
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
                  <option value="online">Online</option>
                  <option value="idle">Idle</option>
                  <option value="dnd">Do Not Disturb</option>
                  <option value="invisible">Invisible</option>
                </select>
              </label>

              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                Activity type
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
                  <option value="none">None</option>
                  <option value="playing">Playing</option>
                  <option value="listening">Listening to</option>
                  <option value="watching">Watching</option>
                  <option value="competing">Competing in</option>
                  <option value="custom">Custom Status</option>
                </select>
              </label>

              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                <span className="flex items-center justify-between">
                  <span>Activity text</span>
                  <span className="tabular-nums">{activityText.length}/128</span>
                </span>
                <Input
                  aria-label="Bot activity text"
                  value={activityType === "none" ? "" : activityText}
                  disabled={activityType === "none"}
                  maxLength={128}
                  placeholder={
                    activityType === "none"
                      ? "Choose an activity type"
                      : "e.g. /help or server tickets"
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
              <p className="text-xs text-muted-foreground">
                Updates apply live while the bot is connected and persist across restarts.
              </p>
              <div className="flex items-center gap-2.5">
                {presenceSaved && (
                  <span className="flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    Presence saved
                  </span>
                )}
                <Button type="submit" size="sm" disabled={savingPresence}>
                  {savingPresence ? <Loader2 className="animate-spin" /> : <Radio />}
                  Save presence
                </Button>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title="Bot token"
          description="If you reset your bot token in the Discord Developer Portal, paste the replacement here without losing your blocks or variables."
          action={
            <a
              href={`https://discord.com/developers/applications/${bot.application_id}/bot`}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("outline", "sm")}
            >
              <ExternalLink />
              Discord Bot page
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
                  placeholder="Paste replacement bot token…"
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
                  aria-label={showToken ? "Hide bot token" : "Show bot token"}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                >
                  {showToken ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <Button type="submit" size="sm" disabled={replacingToken || !newToken.trim()}>
                {replacingToken ? <Loader2 className="animate-spin" /> : <KeyRound />}
                Replace token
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
                Token replaced and verified with Discord.
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title="Servers"
          description="Invite the bot with permissions automatically matched to the blocks in your program."
          action={
            <a
              href={inviteUrl(bot.application_id, requiredPermissions.bitmask)}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("outline")}
            >
              <ExternalLink />
              Add to a server
            </a>
          }
        />
        <CardContent className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Included permissions:</span>
          <Badge className="bg-secondary text-secondary-foreground">Core messages & roles</Badge>
          {requiredPermissions.extraLabels.map((label) => (
            <Badge key={label} className="bg-primary/10 text-foreground">
              {label}
            </Badge>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title="Privileged intents"
          description="Some triggers need Discord's permission to receive their events."
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={refreshIntents}
              disabled={loadingIntents}
            >
              <RefreshCw className={loadingIntents ? "animate-spin" : undefined} />
              Refresh status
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
                <p className="font-medium text-foreground">Server Members Intent</p>
                <p className="text-xs text-muted-foreground">
                  Needed by member join, member leave, and member update triggers.
                </p>
              </div>
              {intents ? (
                <IntentBadge enabled={intents.members} needed={requiredIntents.members} />
              ) : (
                <span className="text-xs text-muted-foreground">Checking…</span>
              )}
            </li>
            <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5">
              <div>
                <p className="font-medium text-foreground">Message Content Intent</p>
                <p className="text-xs text-muted-foreground">
                  Needed by message contains and message edit triggers.
                </p>
              </div>
              {intents ? (
                <IntentBadge
                  enabled={intents.message_content}
                  needed={requiredIntents.message_content}
                />
              ) : (
                <span className="text-xs text-muted-foreground">Checking…</span>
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
            Open the bot's intents
          </a>
        </CardContent>
      </Card>

      <Card className="border-destructive/30">
        <CardHeader
          title="Remove the bot"
          description="Disblock stops hosting it and deletes its slash commands from Discord. The bot itself stays in the developer portal."
          action={
            <Button
              variant="destructive"
              onClick={() => setConfirmRemoveOpen(true)}
              disabled={removing}
            >
              {removing ? <Loader2 className="animate-spin" /> : <Trash2 />}
              Remove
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
        description="Disblock will stop hosting this bot and delete its slash commands from Discord. The application stays in your Discord Developer Portal."
      >
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={() => setConfirmRemoveOpen(false)} disabled={removing}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={remove} disabled={removing}>
            {removing ? <Loader2 className="animate-spin" /> : <Trash2 />}
            Remove bot
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
