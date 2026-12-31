import { ArrowRight, Check, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.ts";
import { InteractionsEndpoint } from "../../components/InteractionsEndpoint.tsx";
import { Tag, type TagTone } from "../../components/Tag.tsx";
import {
  Button,
  Dialog,
  Input,
  Notice,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  Segmented,
} from "../../components/ui.tsx";
import type { AppCopy } from "../../lib/i18nCopy.ts";
import { savedText } from "../../lib/say.ts";
import { cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import type {
  BotDeployment,
  BotEnvironment,
  BotVersionSummary,
  EnvironmentCommand,
} from "../../types.ts";
import { CommandTargetsSection } from "./CommandTargetsSection.tsx";
import { InstallationSection } from "./InstallationSection.tsx";
import { useBot } from "./context.ts";

const PRODUCTION = "production";
const TEST = "test";

interface EnvironmentDetails {
  commands: EnvironmentCommand[];
  deployments: BotDeployment[];
}

function timestamp(value: string, locale: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function statusLabel(environment: BotEnvironment, copy: AppCopy): string {
  return environment.token_rejected ? copy.tokenRejected.status : copy.status[environment.status];
}

function statusTone({ status, token_rejected }: BotEnvironment): TagTone {
  if (token_rejected || status === "error") {
    return "danger";
  }
  return status === "online" ? "accent" : "warning";
}

/** The last successful deployment before the live one: what a rollback restores. */
function previousDeployment(
  environment: BotEnvironment,
  deployments: readonly BotDeployment[],
): BotDeployment | undefined {
  return deployments.find(
    (deployment) =>
      deployment.outcome === "succeeded" &&
      deployment.version_id !== null &&
      deployment.version_id !== environment.deployed_version_id,
  );
}

function EnvironmentCard({
  environment,
  latest,
  deployments,
  busy,
  onDeploy,
  onRollback,
  onConfigureTest,
  onRemoveTest,
}: {
  environment: BotEnvironment;
  latest: BotVersionSummary | undefined;
  deployments: readonly BotDeployment[];
  busy: boolean;
  onDeploy: (versionId: number) => void;
  onRollback: (deploymentId: number) => void;
  onConfigureTest: (token: string) => void;
  onRemoveTest: () => void;
}) {
  const { locale, copy: appCopy } = useI18n();
  const copy = appCopy.environments;
  const text = appCopy.botPages.deployments;
  const latestIsLive = latest !== undefined && latest.id === environment.deployed_version_id;
  const previous = previousDeployment(environment, deployments);

  return (
    <Panel className="flex flex-col">
      <PanelHeader
        title={copy.name(environment.slug)}
        description={
          <span className="font-mono text-xs">{copy.application(environment.application_id)}</span>
        }
        action={<Tag tone={statusTone(environment)}>{statusLabel(environment, appCopy)}</Tag>}
      />
      <PanelBody className="flex flex-1 flex-col gap-4">
        {environment.status_detail && !environment.token_rejected && (
          <Notice tone="warning">
            {savedText(environment.status_detail, environment.status_detail_fr, locale)}
          </Notice>
        )}
        {environment.slug === TEST && environment.token_rejected && (
          <>
            <Notice tone="danger">{appCopy.tokenRejected.test}</Notice>
            <TestTokenForm busy={busy} onConfigure={onConfigureTest} />
          </>
        )}
        {environment.slug === TEST && (
          <div className="rounded-md border border-line bg-surface-1 p-4">
            <InteractionsEndpoint bot={environment} />
          </div>
        )}
        <div>
          <p className="text-[11px] leading-[14px] font-semibold tracking-[0.08em] text-ink-muted uppercase">
            {copy.liveVersion}
          </p>
          <p className="mt-1.5 font-display text-[24px] leading-7 font-[650] tracking-[-0.015em]">
            {environment.deployed_version !== null
              ? copy.version(environment.deployed_version)
              : environment.deployed_version_id !== null
                ? copy.prunedVersion
                : copy.notDeployed}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {text.updated(timestamp(environment.updated_at, locale))}
          </p>
        </div>
        <div className="mt-auto flex flex-wrap gap-2">
          {latestIsLive ? (
            <span className="inline-flex h-7 items-center gap-1.5 text-xs font-medium text-spark-ink">
              <Check className="size-3.5" aria-hidden="true" />
              {text.upToDate}
            </span>
          ) : (
            <Button
              size="sm"
              onClick={() => latest && onDeploy(latest.id)}
              disabled={busy || !latest}
            >
              {latest ? copy.deployVersion(latest.version) : copy.noSavedVersion}
            </Button>
          )}
          {previous && previous.version !== null && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onRollback(previous.id)}
              disabled={busy}
            >
              {text.rollBackTo(previous.version)}
            </Button>
          )}
          {environment.slug === TEST && (
            <Button variant="ghost" size="sm" onClick={onRemoveTest} disabled={busy}>
              <Trash2 aria-hidden="true" />
              {text.removeTest}
            </Button>
          )}
        </div>
      </PanelBody>
    </Panel>
  );
}

/** Connects the application the test environment runs, or gives it a new token. */
function TestTokenForm({
  busy,
  onConfigure,
}: {
  busy: boolean;
  onConfigure: (token: string) => void;
}) {
  const { copy: appCopy } = useI18n();
  const copy = appCopy.environments;
  const [token, setToken] = useState("");
  return (
    <form
      className="grid grid-cols-1 gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (token.trim()) onConfigure(token);
      }}
    >
      <label className="text-xs font-medium text-ink-muted" htmlFor="test-bot-token">
        {copy.tokenLabel}
      </label>
      <div className="flex flex-wrap gap-2">
        <Input
          id="test-bot-token"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={copy.tokenPlaceholder}
          className="min-w-48 flex-1"
        />
        <Button type="submit" variant="outline" disabled={busy || !token.trim()}>
          {busy && <Loader2 className="animate-spin" />}
          {copy.configure}
        </Button>
      </div>
      <p className="text-xs text-ink-muted">{copy.setupNotice}</p>
    </form>
  );
}

function TestSetupCard({
  busy,
  onConfigure,
}: {
  busy: boolean;
  onConfigure: (token: string) => void;
}) {
  const { copy } = useI18n();
  const text = copy.botPages.deployments;
  return (
    <section className="flex min-w-0 flex-col justify-between gap-4 rounded-lg border border-dashed border-line-strong p-5">
      <div>
        <h3 className="text-sm leading-5 font-semibold text-ink">{text.testTitle}</h3>
        <p className="mt-1 text-[13px] leading-[18px] text-ink-muted">{text.testBody}</p>
      </div>
      <TestTokenForm busy={busy} onConfigure={onConfigure} />
    </section>
  );
}

function RemoveTestDialog({
  open,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { copy } = useI18n();
  const text = copy.botPages.deployments;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={text.removeTest}
      description={text.removeTestDescription}
    >
      <div className="grid gap-4">
        <Notice tone="warning">{text.removeTestSaves}</Notice>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {copy.settings.cancel}
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}
            {text.removeTest}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function RegisteredCommands({ commands }: { commands: readonly EnvironmentCommand[] }) {
  const { copy: appCopy } = useI18n();
  const copy = appCopy.environments;
  const text = appCopy.botPages.deployments;
  return (
    <Panel>
      <PanelHeader title={text.registeredTitle} description={text.registeredDescription} />
      {commands.length === 0 ? (
        <PanelBody>
          <p className="text-sm text-ink-muted">{copy.commandsEmpty}</p>
        </PanelBody>
      ) : (
        <ul className="divide-y divide-line">
          {commands.map((command) => (
            <li
              key={command.discord_command_id}
              className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5"
            >
              <span className="font-mono text-xs font-medium">
                {command.kind === "chat_input" ? "/" : ""}
                {command.name}
              </span>
              <Tag>{command.guild_id ? copy.serverScope(command.guild_id) : copy.globalScope}</Tag>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function DeploymentHistory({ deployments }: { deployments: readonly BotDeployment[] }) {
  const { locale, copy: appCopy } = useI18n();
  const copy = appCopy.environments;
  return (
    <Panel>
      <PanelHeader
        title={copy.historyTitle}
        description={appCopy.botPages.deployments.historyDescription}
      />
      {deployments.length === 0 ? (
        <PanelBody>
          <p className="text-sm text-ink-muted">{copy.historyEmpty}</p>
        </PanelBody>
      ) : (
        <ol className="divide-y divide-line">
          {deployments.slice(0, 8).map((deployment) => (
            <li
              key={deployment.id}
              className="flex items-center justify-between gap-3 px-5 py-2.5 text-[13px]"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {deployment.version === null
                    ? copy.prunedVersion
                    : copy.version(deployment.version)}
                </p>
                <p className="text-xs text-ink-muted">{timestamp(deployment.created_at, locale)}</p>
              </div>
              <Tag tone={deployment.outcome === "succeeded" ? "accent" : "danger"}>
                {copy.outcome(deployment.outcome)}
              </Tag>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

export function EnvironmentsPage() {
  const { bot } = useBot();
  const { copy: appCopy } = useI18n();
  const copy = appCopy.environments;
  const text = appCopy.botPages.deployments;
  const [environments, setEnvironments] = useState<BotEnvironment[]>([]);
  const [versions, setVersions] = useState<BotVersionSummary[]>([]);
  const [details, setDetails] = useState<Record<string, EnvironmentDetails>>({});
  const [selected, setSelected] = useState(PRODUCTION);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [removingTest, setRemovingTest] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [nextEnvironments, nextVersions] = await Promise.all([
        api.botEnvironments(bot.id),
        api.botVersions(bot.id),
      ]);
      const loaded = await Promise.all(
        nextEnvironments.map(async (environment) => {
          const [commands, deployments] = await Promise.all([
            api.environmentCommands(bot.id, environment.slug),
            api.environmentDeployments(bot.id, environment.slug),
          ]);
          return [environment.slug, { commands, deployments }] as const;
        }),
      );
      setEnvironments(nextEnvironments);
      setVersions(nextVersions);
      setDetails(Object.fromEntries(loaded));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [bot.id, copy.loadFailed]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  /** Runs one change, then reloads everything it can have moved. */
  const run = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  const production = environments.find((environment) => environment.slug === PRODUCTION);
  const test = environments.find((environment) => environment.slug === TEST);
  const latest = versions[0];
  const current = environments.find((environment) => environment.slug === selected) ?? production;
  const currentDetails = current ? details[current.slug] : undefined;

  const configureTest = (token: string) =>
    void run(() => api.configureTestEnvironment(bot.id, token), copy.configureFailed);

  const removeTest = async () => {
    await run(() => api.removeTestEnvironment(bot.id), text.removeTestFailed);
    setRemovingTest(false);
  };

  const card = (environment: BotEnvironment) => (
    <EnvironmentCard
      environment={environment}
      latest={latest}
      deployments={details[environment.slug]?.deployments ?? []}
      busy={busy}
      onDeploy={(versionId) =>
        void run(
          () => api.deployEnvironmentVersion(bot.id, environment.slug, versionId),
          copy.deployFailed,
        )
      }
      onRollback={(deploymentId) =>
        void run(
          () => api.rollbackEnvironmentDeployment(bot.id, environment.slug, deploymentId),
          copy.rollbackFailed,
        )
      }
      onConfigureTest={configureTest}
      onRemoveTest={() => setRemovingTest(true)}
    />
  );

  return (
    <div className="grid gap-6">
      <PageHeader
        title={text.title}
        description={text.description}
        action={
          <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw className={loading ? "animate-spin" : undefined} />
            {appCopy.botPages.refresh}
          </Button>
        }
      />
      {error && <Notice tone="danger">{error}</Notice>}

      {loading && environments.length === 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="h-56 animate-pulse rounded-lg bg-surface-1" />
          <div className="h-56 animate-pulse rounded-lg bg-surface-1" />
        </div>
      ) : (
        <>
          <div
            className={cn(
              "grid items-stretch gap-4",
              test
                ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,180px)_minmax(0,1fr)]"
                : "lg:grid-cols-2",
            )}
          >
            {test ? card(test) : <TestSetupCard busy={busy} onConfigure={configureTest} />}
            {test && (
              <div className="flex flex-col items-center justify-center gap-2 p-2 text-center">
                <ArrowRight
                  className="size-5 rotate-90 text-ink-faint lg:rotate-0"
                  aria-hidden="true"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void run(() => api.promoteTestEnvironment(bot.id), copy.promoteFailed)
                  }
                  disabled={busy || !test.deployed_version_id}
                >
                  {busy && <Loader2 className="animate-spin" />}
                  {copy.promote}
                </Button>
                <p className="text-xs text-ink-muted">{text.promoteHint}</p>
              </div>
            )}
            {production && card(production)}
          </div>

          {current && currentDetails && (
            <section className="grid gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-[19px] leading-6 font-[650] tracking-[-0.01em]">
                  {text.detailsTitle}
                </h2>
                {environments.length > 1 && (
                  <Segmented
                    label={copy.pickerLabel}
                    value={current.slug}
                    onChange={setSelected}
                    options={environments.map((environment) => ({
                      value: environment.slug,
                      label: copy.name(environment.slug),
                    }))}
                  />
                )}
              </div>
              <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="grid min-w-0 gap-6">
                  <CommandTargetsSection
                    key={`targets:${current.slug}`}
                    botId={bot.id}
                    slug={current.slug}
                    deployedVersionId={current.deployed_version_id}
                    onSaved={() => void refresh()}
                  />
                  <Panel>
                    <PanelBody className="[&>section]:border-t-0 [&>section]:pt-0">
                      <InstallationSection
                        key={`installation:${current.slug}`}
                        botId={bot.id}
                        slug={current.slug}
                        deployedVersionId={current.deployed_version_id}
                      />
                    </PanelBody>
                  </Panel>
                </div>
                <div className="grid min-w-0 gap-6">
                  <RegisteredCommands commands={currentDetails.commands} />
                  <DeploymentHistory deployments={currentDetails.deployments} />
                </div>
              </div>
            </section>
          )}
        </>
      )}
      <RemoveTestDialog
        open={removingTest}
        busy={busy}
        onClose={() => !busy && setRemovingTest(false)}
        onConfirm={() => void removeTest()}
      />
    </div>
  );
}
