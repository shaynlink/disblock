import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useNavigate } from "react-router";
import { api, inviteUrl } from "../../api.ts";
import { programRequiredIntents, programRequiredPermissions } from "../../blocks/programDiff.ts";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Dialog,
  Switch,
} from "../../components/ui.tsx";
import { buttonClass } from "../../lib/styles.ts";
import type { BotIntents } from "../../types.ts";
import { useBot } from "./context.ts";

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
  const { bot, detail, setEnabled } = useBot();
  const navigate = useNavigate();
  const [removing, setRemoving] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [intents, setIntents] = useState<BotIntents | null>(null);
  const [intentsError, setIntentsError] = useState<string | null>(null);
  const [loadingIntents, setLoadingIntents] = useState(true);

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
