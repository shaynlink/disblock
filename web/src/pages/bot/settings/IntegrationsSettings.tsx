import { useCallback, useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { api } from "../../../api.ts";
import { EnvironmentPicker, TestDataNotice } from "../../../components/EnvironmentPicker.tsx";
import { Tag } from "../../../components/Tag.tsx";
import {
  Button,
  CopyButton,
  Input,
  Notice,
  Panel,
  PanelBody,
  PanelHeader,
} from "../../../components/ui.tsx";
import { useI18n } from "../../../lib/useI18n.ts";
import { useSay } from "../../../lib/useSay.ts";
import type { BotSecretSummary, BotWebhookSummary } from "../../../types.ts";
import { useBot } from "../context.ts";
import { useEnvironmentSelection } from "../useEnvironmentSelection.ts";

const SECRET_NAME = /^[a-z][a-z0-9_]{0,63}$/;

function SecretsPanel({ environment }: { environment: string }) {
  const { copy } = useI18n();
  const say = useSay();
  const { bot } = useBot();
  const [secrets, setSecrets] = useState<BotSecretSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setSecrets(await api.botSecrets(bot.id, environment));
  }, [bot.id, environment]);

  useEffect(() => {
    let active = true;
    api.botSecrets(bot.id, environment).then(
      (loaded) => {
        if (!active) return;
        setSecrets(loaded);
        setError(null);
      },
      (failure: unknown) => {
        if (!active) return;
        setError(
          failure instanceof Error
            ? failure.message
            : say("Could not load bot secrets.", "Impossible de charger les secrets du bot."),
        );
      },
    );
    return () => {
      active = false;
    };
  }, [bot.id, environment, say]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.setBotSecret(bot.id, environment, name.trim(), value);
      setName("");
      setValue("");
      await refresh();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not save bot secret.", "Impossible d'enregistrer le secret du bot."),
      );
    } finally {
      setSaving(false);
    }
  };

  const remove = async (secret: string) => {
    setDeleting(secret);
    setError(null);
    try {
      await api.deleteBotSecret(bot.id, environment, secret);
      await refresh();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not remove bot secret.", "Impossible de supprimer le secret du bot."),
      );
    } finally {
      setDeleting(null);
    }
  };

  return (
    <Panel>
      <PanelHeader
        title={copy.settings.secretsTitle}
        description={copy.settings.secretsDescription}
      />
      <PanelBody className="grid gap-4">
        {error && <Notice tone="danger">{error}</Notice>}
        {secrets.length > 0 && (
          <ul className="divide-y divide-line rounded-md border border-line">
            {secrets.map((secret) => (
              <li key={secret.name} className="flex items-center justify-between gap-3 px-3 py-2">
                <code className="min-w-0 truncate font-mono text-xs text-ink">
                  {`{secret:${secret.name}}`}
                </code>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={deleting === secret.name}
                  onClick={() => void remove(secret.name)}
                >
                  {deleting === secret.name ? <Loader2 className="animate-spin" /> : <Trash2 />}
                  {copy.settings.deleteSecret}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          onSubmit={save}
          className="grid gap-2 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)_auto]"
        >
          <Input
            aria-label={copy.settings.secretNameLabel}
            autoCapitalize="none"
            autoComplete="off"
            pattern="[a-z][a-z0-9_]{0,63}"
            placeholder={copy.settings.secretNamePlaceholder}
            spellCheck={false}
            value={name}
            onChange={(event) => setName(event.target.value.toLowerCase())}
          />
          <Input
            aria-label={copy.settings.secretValueLabel}
            autoComplete="new-password"
            placeholder={copy.settings.secretValuePlaceholder}
            spellCheck={false}
            type="password"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <Button
            type="submit"
            variant="outline"
            disabled={saving || !SECRET_NAME.test(name) || !value}
          >
            {saving && <Loader2 className="animate-spin" />}
            {copy.settings.saveSecret}
          </Button>
        </form>
        <p className="text-xs text-ink-muted">{copy.settings.secretsHint}</p>
      </PanelBody>
    </Panel>
  );
}

function WebhookCard({
  hook,
  environment,
  onChanged,
  onError,
}: {
  hook: BotWebhookSummary;
  environment: string;
  onChanged: (webhooks: BotWebhookSummary[]) => void;
  onError: (message: string) => void;
}) {
  const { copy } = useI18n();
  const say = useSay();
  const { bot } = useBot();
  const [draft, setDraft] = useState("");
  const [generated, setGenerated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const requiresSecret = hook.signature_algorithm !== "none";

  const change = async (action: () => Promise<string | null>, fallback: string) => {
    setBusy(true);
    try {
      setGenerated(await action());
      setDraft("");
      onChanged(await api.botWebhooks(bot.id, environment));
    } catch (failure) {
      onError(failure instanceof Error ? failure.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  const save = (generate: boolean) =>
    void change(
      async () => {
        const result = await api.setWebhookSecret(
          bot.id,
          environment,
          hook.name,
          generate ? { generate: true } : { secret: draft },
        );
        return result.secret ?? null;
      },
      say(
        "Could not save webhook signing secret.",
        "Impossible d'enregistrer le secret de signature du webhook.",
      ),
    );

  const clear = () =>
    void change(
      async () => {
        await api.deleteWebhookSecret(bot.id, environment, hook.name);
        return null;
      },
      say(
        "Could not remove webhook signing secret.",
        "Impossible de supprimer le secret de signature du webhook.",
      ),
    );

  return (
    <li className="grid gap-3 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <code className="font-mono text-xs font-semibold text-ink">{hook.name}</code>
          <Tag>{hook.signature_algorithm}</Tag>
          {!hook.configured_in_program && (
            <Tag tone="warning">{copy.settings.webhookOrphanedBadge}</Tag>
          )}
        </div>
        <Tag tone={hook.has_secret ? "accent" : requiresSecret ? "warning" : undefined}>
          {hook.has_secret
            ? copy.settings.webhookSecretConfigured
            : requiresSecret
              ? copy.settings.webhookSecretRequired
              : copy.settings.webhookSecretMissing}
        </Tag>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 overflow-x-auto rounded-xs bg-surface-3 px-2 py-1.5 font-mono text-xs text-ink">
          {hook.url}
        </code>
        <CopyButton value={hook.url} label={copy.settings.copyEndpoint} />
      </div>

      {generated && (
        <div className="grid gap-1.5 rounded-md border border-spark-edge bg-spark-soft p-2.5">
          <p className="text-xs font-medium text-spark-ink">
            {copy.settings.webhookGeneratedNotice}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto font-mono text-xs text-ink">
              {generated}
            </code>
            <CopyButton value={generated} />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          aria-label={`${copy.settings.webhookSecretPlaceholder} (${hook.name})`}
          placeholder={copy.settings.webhookSecretPlaceholder}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="min-w-[200px] flex-1"
        />
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !draft.trim()}
          onClick={() => save(false)}
        >
          {busy && <Loader2 className="animate-spin" />}
          {copy.settings.webhookSaveSecret}
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => save(true)}>
          {copy.settings.webhookGenerateSecret}
        </Button>
        {hook.has_secret && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={clear}>
            <Trash2 />
            {copy.settings.webhookDeleteSecret}
          </Button>
        )}
      </div>
    </li>
  );
}

function WebhooksPanel({ environment }: { environment: string }) {
  const { copy } = useI18n();
  const say = useSay();
  const { bot, detail } = useBot();
  const [webhooks, setWebhooks] = useState<BotWebhookSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.botWebhooks(bot.id, environment).then(
      (loaded) => {
        if (!active) return;
        setWebhooks(loaded);
        setError(null);
      },
      (failure: unknown) => {
        if (!active) return;
        setError(
          failure instanceof Error
            ? failure.message
            : say("Could not load incoming webhooks.", "Impossible de charger les webhooks reçus."),
        );
      },
    );
    return () => {
      active = false;
    };
  }, [bot.id, environment, detail.program, say]);

  return (
    <Panel>
      <PanelHeader
        title={copy.settings.webhooksTitle}
        description={copy.settings.webhooksDescription}
      />
      {error && (
        <PanelBody className="pb-0">
          <Notice tone="danger">{error}</Notice>
        </PanelBody>
      )}
      {webhooks.length === 0 ? (
        <PanelBody>
          <p className="text-sm text-ink-muted">{copy.settings.webhooksEmpty}</p>
        </PanelBody>
      ) : (
        <ul className="divide-y divide-line">
          {webhooks.map((hook) => (
            <WebhookCard
              key={hook.name}
              hook={hook}
              environment={environment}
              onChanged={(next) => {
                setError(null);
                setWebhooks(next);
              }}
              onError={setError}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Values and endpoints the bot's blocks use to talk to other services, per environment. */
export function IntegrationsSettings() {
  const { copy } = useI18n();
  const { bot } = useBot();
  const { environment, slugs, setEnvironment } = useEnvironmentSelection(bot.id);
  return (
    <div className="grid gap-6">
      {slugs.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface-1 px-5 py-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink">{copy.environments.pickerLabel}</p>
            <p className="text-xs text-ink-muted">{copy.botPages.settings.environmentHint}</p>
          </div>
          <EnvironmentPicker slugs={slugs} value={environment} onChange={setEnvironment} />
        </div>
      )}
      <TestDataNotice environment={environment} />
      {/* Keyed by environment, so nothing typed for one environment is saved to another. */}
      <SecretsPanel key={`secrets:${environment}`} environment={environment} />
      <WebhooksPanel key={`webhooks:${environment}`} environment={environment} />
    </div>
  );
}
