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
import { Link, useNavigate } from "react-router";
import { api, avatarUrl, inviteUrl } from "../../api.ts";
import { formatPresenceActivity } from "../../blocks/activity.ts";
import {
  InteractionsEndpoint,
  InteractionsStatusTag,
} from "../../components/InteractionsEndpoint.tsx";
import { programRequiredIntents, programRequiredPermissions } from "../../blocks/programDiff.ts";
import {
  Avatar,
  Button,
  Dialog,
  Input,
  Notice,
  Panel,
  PanelBody,
  PanelHeader,
  Switch,
} from "../../components/ui.tsx";
import { EnvironmentPicker, TestDataNotice } from "../../components/EnvironmentPicker.tsx";
import { Tag } from "../../components/Tag.tsx";
import { permissionFlag } from "../../discord/permissions.ts";
import { SELECT_CLASS, appButtonClass, cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import type {
  BotIntents,
  BotPresence,
  BotSecretSummary,
  BotWebhookSummary,
  PresenceActivityType,
  PresenceStatus,
} from "../../types.ts";
import { useBot } from "./context.ts";
import { useEnvironmentSelection } from "./useEnvironmentSelection.ts";

const PRESENCE_DOT_CLASS: Record<PresenceStatus, string> = {
  online: "bg-status-online",
  idle: "bg-warning",
  dnd: "bg-danger",
  invisible: "bg-status-stopped",
};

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

export function SettingsPage() {
  const { copy, locale } = useI18n();
  const { bot, detail, billing, setEnabled, onBotUpdated } = useBot();
  const presenceLocked = billing ? !billing.limits.presence : false;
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

  const [webhooks, setWebhooks] = useState<BotWebhookSummary[]>([]);
  const [webhooksError, setWebhooksError] = useState<string | null>(null);
  const [webhookSecrets, setWebhookSecrets] = useState<Record<string, string>>({});
  const [generatedSecrets, setGeneratedSecrets] = useState<Record<string, string>>({});
  const [savingWebhook, setSavingWebhook] = useState<string | null>(null);
  const [copiedWebhookKey, setCopiedWebhookKey] = useState<string | null>(null);
  const [secrets, setSecrets] = useState<BotSecretSummary[]>([]);
  const [secretsError, setSecretsError] = useState<string | null>(null);
  const [secretName, setSecretName] = useState("");
  const [secretValue, setSecretValue] = useState("");
  const [savingSecret, setSavingSecret] = useState(false);
  const [deletingSecret, setDeletingSecret] = useState<string | null>(null);

  const { environment, slugs, setEnvironment } = useEnvironmentSelection(bot.id);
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

  useEffect(() => {
    let active = true;
    api
      .botWebhooks(bot.id, environment)
      .then((loaded) => {
        if (!active) return;
        setWebhooks(loaded);
        setWebhooksError(null);
      })
      .catch((failure) => {
        if (!active) return;
        setWebhooksError(
          failure instanceof Error ? failure.message : "Could not load incoming webhooks.",
        );
      });
    return () => {
      active = false;
    };
  }, [bot.id, environment, detail.program]);

  const refreshSecrets = useCallback(async () => {
    setSecrets(await api.botSecrets(bot.id, environment));
  }, [bot.id, environment]);

  useEffect(() => {
    let active = true;
    api
      .botSecrets(bot.id, environment)
      .then((loaded) => {
        if (!active) return;
        setSecrets(loaded);
        setSecretsError(null);
      })
      .catch((failure) => {
        if (!active) return;
        setSecretsError(failure instanceof Error ? failure.message : "Could not load bot secrets.");
      });
    return () => {
      active = false;
    };
  }, [bot.id, environment]);

  /** Drop what belongs to the previous environment before the next one loads. */
  const switchEnvironment = (next: string) => {
    setEnvironment(next);
    setSecrets([]);
    setSecretsError(null);
    setWebhooks([]);
    setWebhooksError(null);
    setWebhookSecrets({});
    setGeneratedSecrets({});
  };

  const copyAppId = async () => {
    try {
      await navigator.clipboard.writeText(bot.application_id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts.
    }
  };

  const copyWebhookText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedWebhookKey(key);
      setTimeout(() => setCopiedWebhookKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts.
    }
  };

  const saveWebhookSecret = async (name: string, generate: boolean) => {
    setSavingWebhook(name);
    setWebhooksError(null);
    try {
      const result = await api.setWebhookSecret(bot.id, environment, name, {
        ...(generate ? { generate: true } : { secret: webhookSecrets[name] ?? "" }),
      });
      setWebhookSecrets((prev) => ({ ...prev, [name]: "" }));
      if (result.secret) {
        const secret = result.secret;
        setGeneratedSecrets((prev) => ({ ...prev, [name]: secret }));
      } else {
        setGeneratedSecrets((prev) => {
          const next = { ...prev };
          delete next[name];
          return next;
        });
      }
      setWebhooks(await api.botWebhooks(bot.id, environment));
    } catch (failure) {
      setWebhooksError(
        failure instanceof Error ? failure.message : "Could not save webhook signing secret.",
      );
    } finally {
      setSavingWebhook(null);
    }
  };

  const clearWebhookSecret = async (name: string) => {
    setSavingWebhook(name);
    setWebhooksError(null);
    try {
      await api.deleteWebhookSecret(bot.id, environment, name);
      setGeneratedSecrets((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
      setWebhooks(await api.botWebhooks(bot.id, environment));
    } catch (failure) {
      setWebhooksError(
        failure instanceof Error ? failure.message : "Could not remove webhook signing secret.",
      );
    } finally {
      setSavingWebhook(null);
    }
  };

  const saveSecret = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingSecret(true);
    setSecretsError(null);
    try {
      await api.setBotSecret(bot.id, environment, secretName.trim(), secretValue);
      setSecretName("");
      setSecretValue("");
      await refreshSecrets();
    } catch (failure) {
      setSecretsError(failure instanceof Error ? failure.message : "Could not save bot secret.");
    } finally {
      setSavingSecret(false);
    }
  };

  const removeSecret = async (name: string) => {
    setDeletingSecret(name);
    setSecretsError(null);
    try {
      await api.deleteBotSecret(bot.id, environment, name);
      await refreshSecrets();
    } catch (failure) {
      setSecretsError(failure instanceof Error ? failure.message : "Could not remove bot secret.");
    } finally {
      setDeletingSecret(null);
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
      <Panel>
        <PanelHeader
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
        <PanelBody className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div>
            <span className="text-ink-muted">{copy.settings.applicationId} </span>
            <code className="rounded-xs bg-surface-3 px-1.5 py-0.5 font-mono text-xs">
              {bot.application_id}
            </code>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={copyAppId}>
            {copiedId ? (
              <Check className="size-3.5 text-spark-ink" />
            ) : (
              <Copy className="size-3.5" />
            )}
            {copiedId ? copy.settings.copied : copy.settings.copyId}
          </Button>
        </PanelBody>
      </Panel>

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

      <Panel>
        <PanelHeader
          title={copy.settings.secretsTitle}
          description={copy.settings.secretsDescription}
          action={
            <EnvironmentPicker slugs={slugs} value={environment} onChange={switchEnvironment} />
          }
        />
        <PanelBody className="grid gap-4">
          <TestDataNotice environment={environment} />
          {secretsError && <Notice tone="danger">{secretsError}</Notice>}
          <form
            onSubmit={saveSecret}
            className="grid gap-2 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)_auto]"
          >
            <Input
              aria-label={copy.settings.secretNameLabel}
              autoCapitalize="none"
              autoComplete="off"
              pattern="[a-z][a-z0-9_]{0,63}"
              placeholder={copy.settings.secretNamePlaceholder}
              spellCheck={false}
              value={secretName}
              onChange={(event) => setSecretName(event.target.value.toLowerCase())}
            />
            <Input
              aria-label={copy.settings.secretValueLabel}
              autoComplete="new-password"
              placeholder={copy.settings.secretValuePlaceholder}
              spellCheck={false}
              type="password"
              value={secretValue}
              onChange={(event) => setSecretValue(event.target.value)}
            />
            <Button
              type="submit"
              variant="outline"
              disabled={savingSecret || !/^[a-z][a-z0-9_]{0,63}$/.test(secretName) || !secretValue}
            >
              {savingSecret ? <Loader2 className="animate-spin" /> : <KeyRound />}
              {copy.settings.saveSecret}
            </Button>
          </form>
          <p className="text-xs text-ink-muted">{copy.settings.secretsHint}</p>
          {secrets.length > 0 && (
            <ul className="grid gap-2">
              {secrets.map((secret) => (
                <li
                  key={secret.name}
                  className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface-2 px-3 py-2"
                >
                  <code className="min-w-0 truncate font-mono text-xs text-ink">
                    {`{secret:${secret.name}}`}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={deletingSecret === secret.name}
                    onClick={() => void removeSecret(secret.name)}
                  >
                    {deletingSecret === secret.name ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <Trash2 />
                    )}
                    {copy.settings.deleteSecret}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader
          title={copy.settings.webhooksTitle}
          description={copy.settings.webhooksDescription}
          action={
            <EnvironmentPicker slugs={slugs} value={environment} onChange={switchEnvironment} />
          }
        />
        <PanelBody className="grid gap-4">
          <TestDataNotice environment={environment} />
          {webhooksError && <Notice tone="danger">{webhooksError}</Notice>}
          {webhooks.length === 0 ? (
            <p className="text-sm text-ink-muted">{copy.settings.webhooksEmpty}</p>
          ) : (
            <div className="grid gap-3">
              {webhooks.map((hook) => {
                const url = hook.url;
                const generated = generatedSecrets[hook.name];
                const requiresSecret = hook.signature_algorithm !== "none";
                const draftSecret = webhookSecrets[hook.name] ?? "";
                const busy = savingWebhook === hook.name;
                return (
                  <div
                    key={hook.name}
                    className="grid gap-3 rounded-md border border-line bg-surface-2 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="font-mono text-xs font-semibold text-ink">
                          {hook.name}
                        </code>
                        <Tag>{hook.signature_algorithm}</Tag>
                        {!hook.configured_in_program && (
                          <Tag tone="warning">{copy.settings.webhookOrphanedBadge}</Tag>
                        )}
                      </div>
                      <Tag
                        tone={hook.has_secret ? "accent" : requiresSecret ? "warning" : undefined}
                      >
                        {hook.has_secret
                          ? copy.settings.webhookSecretConfigured
                          : requiresSecret
                            ? copy.settings.webhookSecretRequired
                            : copy.settings.webhookSecretMissing}
                      </Tag>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <code className="min-w-0 flex-1 overflow-x-auto rounded-xs bg-surface-3 px-2 py-1.5 font-mono text-xs text-ink">
                        {url}
                      </code>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void copyWebhookText(`url:${hook.name}`, url)}
                      >
                        {copiedWebhookKey === `url:${hook.name}` ? (
                          <Check className="size-3.5 text-spark-ink" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                        {copiedWebhookKey === `url:${hook.name}`
                          ? copy.settings.copied
                          : copy.settings.copyEndpoint}
                      </Button>
                    </div>

                    {generated && (
                      <div className="grid gap-1.5 rounded-xs border border-spark-ink/30 bg-surface-3 p-2.5">
                        <p className="text-xs font-medium text-spark-ink">
                          {copy.settings.webhookGeneratedNotice}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <code className="min-w-0 flex-1 overflow-x-auto font-mono text-xs text-ink">
                            {generated}
                          </code>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void copyWebhookText(`secret:${hook.name}`, generated)}
                          >
                            {copiedWebhookKey === `secret:${hook.name}` ? (
                              <Check className="size-3.5 text-spark-ink" />
                            ) : (
                              <Copy className="size-3.5" />
                            )}
                            {copiedWebhookKey === `secret:${hook.name}`
                              ? copy.settings.copied
                              : copy.settings.copyId}
                          </Button>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        aria-label={`Signing secret for ${hook.name}`}
                        placeholder={copy.settings.webhookSecretPlaceholder}
                        value={draftSecret}
                        onChange={(event) =>
                          setWebhookSecrets((prev) => ({
                            ...prev,
                            [hook.name]: event.target.value,
                          }))
                        }
                        className="min-w-[200px] flex-1"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy || !draftSecret.trim()}
                        onClick={() => void saveWebhookSecret(hook.name, false)}
                      >
                        {busy ? <Loader2 className="animate-spin" /> : <KeyRound />}
                        {copy.settings.webhookSaveSecret}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => void saveWebhookSecret(hook.name, true)}
                      >
                        <RefreshCw />
                        {copy.settings.webhookGenerateSecret}
                      </Button>
                      {hook.has_secret && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => void clearWebhookSecret(hook.name)}
                        >
                          <Trash2 />
                          {copy.settings.webhookDeleteSecret}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader
          title={copy.settings.presenceTitle}
          description={copy.settings.presenceDescription}
          action={
            <div className="flex items-center gap-2 rounded-md border border-line bg-surface-2 px-2.5 py-1 text-xs">
              <div className="relative shrink-0">
                <Avatar src={avatarUrl(bot.application_id, bot.avatar)} kind="bot" size={20} />
                <span
                  className={cn(
                    "absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-surface-2",
                    presenceDotClass,
                  )}
                />
              </div>
              <span className="font-medium text-ink">{presenceStatusLabel}</span>
              {previewActivity && (
                <span className="max-w-[200px] truncate text-ink-muted">· {previewActivity}</span>
              )}
            </div>
          }
        />
        <PanelBody>
          <form onSubmit={savePresence}>
            <fieldset disabled={presenceLocked} className="grid min-w-0 gap-4">
              {presenceLocked && (
                <Notice
                  action={
                    <Link
                      to={`/bots/${bot.id}/billing`}
                      className={appButtonClass("outline", "sm")}
                    >
                      {copy.plans.upgradeBot}
                    </Link>
                  }
                >
                  {copy.plans.presenceLocked}
                </Notice>
              )}
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="grid gap-1.5 text-xs font-medium text-ink-muted">
                  {copy.settings.statusLabel}
                  <select
                    aria-label="Bot presence status"
                    value={presenceStatus}
                    onChange={(event) => {
                      setPresenceStatus(event.target.value as PresenceStatus);
                      setPresenceSaved(false);
                      setPresenceError(null);
                    }}
                    className={SELECT_CLASS}
                  >
                    <option value="online">{copy.settings.statuses.online}</option>
                    <option value="idle">{copy.settings.statuses.idle}</option>
                    <option value="dnd">{copy.settings.statuses.dnd}</option>
                    <option value="invisible">{copy.settings.statuses.invisible}</option>
                  </select>
                </label>

                <label className="grid gap-1.5 text-xs font-medium text-ink-muted">
                  {copy.settings.activityTypeLabel}
                  <select
                    aria-label="Bot activity type"
                    value={activityType}
                    onChange={(event) => {
                      setActivityType(event.target.value as PresenceActivityType);
                      setPresenceSaved(false);
                      setPresenceError(null);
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
                </label>

                <label className="grid gap-1.5 text-xs font-medium text-ink-muted">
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

              {presenceError && <Notice tone="danger">{presenceError}</Notice>}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-ink-muted">{copy.settings.presenceHint}</p>
                <div className="flex items-center gap-2.5">
                  {presenceSaved && (
                    <span className="flex items-center gap-1 text-xs font-medium text-spark-ink">
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      {copy.settings.presenceSaved}
                    </span>
                  )}
                  <Button type="submit" variant="outline" size="sm" disabled={savingPresence}>
                    {savingPresence ? <Loader2 className="animate-spin" /> : <Radio />}
                    {copy.settings.savePresence}
                  </Button>
                </div>
              </div>
            </fieldset>
          </form>
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader
          title={copy.settings.tokenTitle}
          description={copy.settings.tokenDescription}
          action={
            <a
              href={`https://discord.com/developers/applications/${bot.application_id}/bot`}
              target="_blank"
              rel="noreferrer"
              className={appButtonClass("outline", "sm")}
            >
              <ExternalLink />
              {copy.settings.discordBotPage}
            </a>
          }
        />
        <PanelBody>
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
                  className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-xs p-1 text-ink-muted hover:text-ink"
                >
                  {showToken ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <Button type="submit" variant="outline" disabled={replacingToken || !newToken.trim()}>
                {replacingToken ? <Loader2 className="animate-spin" /> : <KeyRound />}
                {copy.settings.replaceToken}
              </Button>
            </div>
            {tokenError && <Notice tone="danger">{tokenError}</Notice>}
            {tokenReplaced && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-spark-ink">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                {copy.settings.tokenReplaced}
              </p>
            )}
          </form>
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader
          title={copy.settings.serversTitle}
          description={copy.settings.serversDescription}
          action={
            <a
              href={inviteUrl(bot.application_id, requiredPermissions.bitmask)}
              target="_blank"
              rel="noreferrer"
              className={appButtonClass("outline")}
            >
              <ExternalLink />
              {copy.botHeader.addToServer}
            </a>
          }
        />
        <PanelBody className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
          <span className="mr-1 font-medium text-ink">{copy.settings.includedPermissions}</span>
          <Tag tone="outline">{copy.settings.corePermissions}</Tag>
          {requiredPermissions.extra.map((key) => (
            <Tag key={key} tone="info">
              {permissionFlag(key).label[locale]}
            </Tag>
          ))}
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader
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
        <PanelBody>
          {intentsError && (
            <Notice tone="danger" className="mb-3">
              {intentsError}
            </Notice>
          )}
          <ul className="overflow-hidden rounded-lg border border-line text-sm text-ink-muted">
            <li className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-2.5 last:border-b-0">
              <div>
                <p className="font-medium text-ink">{copy.settings.membersIntent}</p>
                <p className="text-xs text-ink-muted">{copy.settings.membersIntentDesc}</p>
              </div>
              {intents ? (
                <IntentBadge enabled={intents.members} needed={requiredIntents.members} />
              ) : (
                <span className="text-xs text-ink-muted">{copy.settings.checking}</span>
              )}
            </li>
            <li className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-2.5 last:border-b-0">
              <div>
                <p className="font-medium text-ink">{copy.settings.messageIntent}</p>
                <p className="text-xs text-ink-muted">{copy.settings.messageIntentDesc}</p>
              </div>
              {intents ? (
                <IntentBadge
                  enabled={intents.message_content}
                  needed={requiredIntents.message_content}
                />
              ) : (
                <span className="text-xs text-ink-muted">{copy.settings.checking}</span>
              )}
            </li>
          </ul>
          <a
            href={`https://discord.com/developers/applications/${bot.application_id}/bot`}
            target="_blank"
            rel="noreferrer"
            className={appButtonClass("outline", "sm", "mt-4")}
          >
            <ExternalLink />
            {copy.settings.openIntents}
          </a>
        </PanelBody>
      </Panel>

      <Panel className="border-danger/40">
        <PanelHeader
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
          <PanelBody>
            <Notice tone="danger">{error}</Notice>
          </PanelBody>
        )}
      </Panel>

      <Dialog
        open={confirmRemoveOpen}
        onClose={() => !removing && setConfirmRemoveOpen(false)}
        title={`Remove ${bot.name}?`}
        description={copy.settings.removeConfirmDesc}
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmRemoveOpen(false)} disabled={removing}>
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
