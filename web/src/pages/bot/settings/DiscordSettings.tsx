import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { api } from "../../../api.ts";
import { programRequiredIntents } from "../../../blocks/programDiff.ts";
import {
  InteractionsEndpoint,
  InteractionsStatusTag,
} from "../../../components/InteractionsEndpoint.tsx";
import { Tag } from "../../../components/Tag.tsx";
import { Button, Input, Notice, Panel, PanelBody, PanelHeader } from "../../../components/ui.tsx";
import { appButtonClass } from "../../../lib/styles.ts";
import { useI18n } from "../../../lib/useI18n.ts";
import { useSay } from "../../../lib/useSay.ts";
import type { BotIntents } from "../../../types.ts";
import { useBot } from "../context.ts";

function IntentBadge({ enabled, needed }: { enabled: boolean; needed: boolean }) {
  const { copy } = useI18n();
  if (enabled) {
    return (
      <Tag tone="accent">
        <CheckCircle2 aria-hidden="true" />
        {copy.settings.enabledOnDiscord}
      </Tag>
    );
  }
  if (needed) {
    return (
      <Tag tone="warning">
        <AlertTriangle aria-hidden="true" />
        {copy.settings.requiredByTriggers}
      </Tag>
    );
  }
  return <Tag>{copy.settings.disabledNotUsed}</Tag>;
}

function IntentsPanel() {
  const { copy } = useI18n();
  const say = useSay();
  const { bot, detail } = useBot();
  const required = programRequiredIntents(detail.program);
  const [intents, setIntents] = useState<BotIntents | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setIntents(await api.botIntents(bot.id));
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not check Discord intents.", "Impossible de vérifier les intents Discord."),
      );
    } finally {
      setLoading(false);
    }
  }, [bot.id, say]);

  // A replaced token can read what the rejected one could not.
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh, bot.token_rejected]);

  const rows = [
    {
      key: "members",
      title: copy.settings.membersIntent,
      description: copy.settings.membersIntentDesc,
      enabled: intents?.members,
      needed: required.members,
    },
    {
      key: "message_content",
      title: copy.settings.messageIntent,
      description: copy.settings.messageIntentDesc,
      enabled: intents?.message_content,
      needed: required.message_content,
    },
  ];

  return (
    <Panel>
      <PanelHeader
        title={copy.settings.intentsTitle}
        description={copy.settings.intentsDescription}
        action={
          <Button variant="ghost" size="sm" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw className={loading ? "animate-spin" : undefined} />
            {copy.settings.refreshStatus}
          </Button>
        }
      />
      {error && (
        <PanelBody className="pb-0">
          <Notice tone="danger">{bot.token_rejected ? copy.tokenRejected.title : error}</Notice>
        </PanelBody>
      )}
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li key={row.key} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">{row.title}</p>
              <p className="text-xs text-ink-muted">{row.description}</p>
            </div>
            {row.enabled === undefined ? (
              <span className="text-xs text-ink-muted">{copy.settings.checking}</span>
            ) : (
              <IntentBadge enabled={row.enabled} needed={row.needed} />
            )}
          </li>
        ))}
      </ul>
      <div className="border-t border-line px-5 py-3">
        <a
          href={`https://discord.com/developers/applications/${bot.application_id}/bot`}
          target="_blank"
          rel="noreferrer"
          className={appButtonClass("outline", "sm")}
        >
          {copy.settings.openIntents}
          <ExternalLink />
        </a>
      </div>
    </Panel>
  );
}

function TokenPanel() {
  const { copy } = useI18n();
  const say = useSay();
  const { bot, onBotUpdated } = useBot();
  const [token, setToken] = useState("");
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replaced, setReplaced] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token.trim()) {
      return;
    }
    setSaving(true);
    setError(null);
    setReplaced(false);
    try {
      onBotUpdated(await api.replaceToken(bot.id, token));
      setToken("");
      setVisible(false);
      setReplaced(true);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not replace the bot token.", "Impossible de remplacer le token du bot."),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel className={bot.token_rejected ? "order-first" : undefined}>
      <PanelHeader
        title={copy.settings.tokenTitle}
        description={copy.settings.tokenDescription}
        action={
          <a
            href={`https://discord.com/developers/applications/${bot.application_id}/bot`}
            target="_blank"
            rel="noreferrer"
            className={appButtonClass("ghost", "sm")}
          >
            {copy.settings.discordBotPage}
            <ExternalLink />
          </a>
        }
      />
      <PanelBody>
        <form onSubmit={submit} className="grid gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Input
                type={visible ? "text" : "password"}
                autoComplete="off"
                spellCheck={false}
                aria-label={copy.settings.tokenTitle}
                placeholder={copy.settings.tokenPlaceholder}
                value={token}
                onChange={(event) => {
                  setToken(event.target.value);
                  setError(null);
                  setReplaced(false);
                }}
                className="pr-9"
              />
              <button
                type="button"
                onClick={() => setVisible((prev) => !prev)}
                aria-label={visible ? copy.settings.hideToken : copy.settings.showToken}
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-xs p-1 text-ink-muted hover:text-ink"
              >
                {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            <Button type="submit" variant="outline" disabled={saving || !token.trim()}>
              {saving && <Loader2 className="animate-spin" />}
              {copy.settings.replaceToken}
            </Button>
          </div>
          {error && <Notice tone="danger">{error}</Notice>}
          {replaced && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-spark-ink">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {copy.settings.tokenReplaced}
            </p>
          )}
        </form>
      </PanelBody>
    </Panel>
  );
}

/** How Discord reaches the bot: its interactions endpoint, privileged intents and token. */
export function DiscordSettings() {
  const { copy } = useI18n();
  const { bot } = useBot();
  return (
    <div className="grid gap-6">
      <Panel>
        <PanelHeader
          title={copy.settings.interactionsTitle}
          description={copy.settings.interactionsDescription}
          action={<InteractionsStatusTag bot={bot} />}
        />
        <PanelBody>
          <InteractionsEndpoint bot={bot} />
        </PanelBody>
      </Panel>
      <IntentsPanel />
      <TokenPanel />
    </div>
  );
}
