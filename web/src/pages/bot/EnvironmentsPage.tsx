import { ArrowLeft, Cloud, History, Loader2, RefreshCw, Rocket, Server } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.ts";
import { Button, Notice, Panel, PanelBody, PanelHeader } from "../../components/ui.tsx";
import { Tag } from "../../components/Tag.tsx";
import type { AppCopy } from "../../lib/i18nCopy.ts";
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

function timestamp(value: string, locale: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function scopeLabel(command: EnvironmentCommand, copy: AppCopy["environments"]): string {
  return command.guild_id ? copy.serverScope(command.guild_id) : copy.globalScope;
}

function statusLabel(status: string, copy: AppCopy["status"]): string {
  return status in copy ? copy[status as keyof AppCopy["status"]] : status;
}

function EnvironmentCard({
  environment,
  versions,
  onChanged,
}: {
  environment: BotEnvironment;
  versions: BotVersionSummary[];
  onChanged: () => void;
}) {
  const { bot } = useBot();
  const { locale, copy: appCopy } = useI18n();
  const copy = appCopy.environments;
  const [commands, setCommands] = useState<EnvironmentCommand[]>([]);
  const [deployments, setDeployments] = useState<BotDeployment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [nextCommands, nextDeployments] = await Promise.all([
        api.environmentCommands(bot.id, environment.slug),
        api.environmentDeployments(bot.id, environment.slug),
      ]);
      setCommands(nextCommands);
      setDeployments(nextDeployments);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.loadEnvironmentFailed);
    } finally {
      setLoading(false);
    }
  }, [bot.id, environment.slug, copy.loadEnvironmentFailed]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const deploy = async (versionId: number) => {
    setBusy(true);
    setError(null);
    try {
      await api.deployEnvironmentVersion(bot.id, environment.slug, versionId);
      await refresh();
      onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.deployFailed);
    } finally {
      setBusy(false);
    }
  };

  const rollback = async (deploymentId: number) => {
    setBusy(true);
    setError(null);
    try {
      await api.rollbackEnvironmentDeployment(bot.id, environment.slug, deploymentId);
      await refresh();
      onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.rollbackFailed);
    } finally {
      setBusy(false);
    }
  };

  const promote = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.promoteTestEnvironment(bot.id);
      onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.promoteFailed);
    } finally {
      setBusy(false);
    }
  };

  const latest = versions[0];
  const latestIsLive = latest !== undefined && latest.id === environment.deployed_version_id;
  const previous = deployments.find(
    (deployment) =>
      deployment.outcome === "succeeded" &&
      deployment.version_id !== null &&
      deployment.version_id !== environment.deployed_version_id,
  );

  return (
    <Panel>
      <PanelHeader
        title={
          <div className="flex min-w-0 items-center gap-3">
            <div className="rounded-md bg-spark/10 p-2 text-spark">
              <Cloud className="size-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-semibold">{copy.name(environment.slug)}</h2>
              <p className="truncate text-xs text-muted-foreground">
                {copy.application(environment.application_id)}
              </p>
            </div>
          </div>
        }
        action={
          <Tag
            tone={
              environment.status === "online"
                ? "accent"
                : environment.status === "error"
                  ? "danger"
                  : "warning"
            }
          >
            {statusLabel(environment.status, appCopy.status)}
          </Tag>
        }
      />
      <PanelBody className="space-y-5">
        {environment.status_detail && <Notice tone="warning">{environment.status_detail}</Notice>}
        {error && <Notice tone="danger">{error}</Notice>}
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">{copy.liveVersion}</dt>
            <dd className="mt-1 font-medium">
              {environment.deployed_version !== null
                ? copy.version(environment.deployed_version)
                : environment.deployed_version_id !== null
                  ? copy.prunedVersion
                  : copy.notDeployed}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{copy.lastSync}</dt>
            <dd className="mt-1 font-medium">{timestamp(environment.updated_at, locale)}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button
            onClick={() => latest && void deploy(latest.id)}
            disabled={busy || !latest || latestIsLive}
          >
            {busy ? <Loader2 className="animate-spin" /> : <Rocket />}{" "}
            {!latest
              ? copy.noSavedVersion
              : latestIsLive
                ? copy.latestLive
                : copy.deployVersion(latest.version)}
          </Button>
          <Button
            variant="outline"
            onClick={() => previous && void rollback(previous.id)}
            disabled={busy || !previous}
          >
            <ArrowLeft /> {copy.rollBack}
          </Button>
          {environment.slug === "test" && (
            <Button
              variant="outline"
              onClick={() => void promote()}
              disabled={busy || !environment.deployed_version_id}
            >
              <Rocket /> {copy.promote}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void refresh()}
            disabled={loading || busy}
          >
            <RefreshCw className={loading ? "animate-spin" : undefined} /> {copy.refresh}
          </Button>
        </div>
        <section className="space-y-2 border-t pt-4">
          <div className="flex items-center gap-2">
            <Server className="size-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">{copy.commandsTitle}</h3>
          </div>
          {loading ? (
            <p className="text-sm text-muted-foreground">{copy.commandsLoading}</p>
          ) : commands.length === 0 ? (
            <p className="text-sm text-muted-foreground">{copy.commandsEmpty}</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {commands.map((command) => (
                <li
                  key={command.discord_command_id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                >
                  <span className="font-medium">
                    {command.kind === "chat_input" ? "/" : ""}
                    {command.name}
                  </span>
                  <div className="flex gap-1">
                    <Tag>{scopeLabel(command, copy)}</Tag>
                    <Tag>{copy.commandKind(command.kind)}</Tag>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">{copy.commandsNote}</p>
        </section>
        <InstallationSection
          botId={bot.id}
          slug={environment.slug}
          deployedVersionId={environment.deployed_version_id}
        />
        <CommandTargetsSection
          botId={bot.id}
          slug={environment.slug}
          deployedVersionId={environment.deployed_version_id}
          onSaved={() => void refresh()}
        />
        <section className="space-y-2 border-t pt-4">
          <div className="flex items-center gap-2">
            <History className="size-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">{copy.historyTitle}</h3>
          </div>
          {loading ? null : deployments.length === 0 ? (
            <p className="text-sm text-muted-foreground">{copy.historyEmpty}</p>
          ) : (
            <ul className="space-y-2">
              {deployments.slice(0, 5).map((deployment) => (
                <li
                  key={deployment.id}
                  className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-2 text-sm"
                >
                  <span>
                    {deployment.version === null
                      ? copy.prunedVersion
                      : copy.version(deployment.version)}{" "}
                    · {timestamp(deployment.created_at, locale)}
                  </span>
                  <Tag tone={deployment.outcome === "succeeded" ? "accent" : "danger"}>
                    {copy.outcome(deployment.outcome)}
                  </Tag>
                </li>
              ))}
            </ul>
          )}
        </section>
      </PanelBody>
    </Panel>
  );
}

export function EnvironmentsPage() {
  const { bot } = useBot();
  const { copy: appCopy } = useI18n();
  const copy = appCopy.environments;
  const [environments, setEnvironments] = useState<BotEnvironment[]>([]);
  const [versions, setVersions] = useState<BotVersionSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [testToken, setTestToken] = useState("");
  const [configuringTest, setConfiguringTest] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [nextEnvironments, nextVersions] = await Promise.all([
        api.botEnvironments(bot.id),
        api.botVersions(bot.id),
      ]);
      setEnvironments(nextEnvironments);
      setVersions(nextVersions);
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
  const configureTest = async () => {
    if (!testToken.trim()) return;
    setConfiguringTest(true);
    setError(null);
    try {
      await api.configureTestEnvironment(bot.id, testToken);
      setTestToken("");
      await refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.configureFailed);
    } finally {
      setConfiguringTest(false);
    }
  };
  const hasTest = environments.some((environment) => environment.slug === "test");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{copy.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{copy.intro}</p>
        </div>
        <Button variant="outline" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw className={loading ? "animate-spin" : undefined} /> {copy.refresh}
        </Button>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
      {!hasTest && !loading && (
        <Panel>
          <PanelHeader title={copy.setupTitle} />
          <PanelBody className="space-y-3">
            <Notice tone="warning">{copy.setupNotice}</Notice>
            <label className="block text-sm font-medium" htmlFor="test-bot-token">
              {copy.tokenLabel}
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="test-bot-token"
                value={testToken}
                onChange={(event) => setTestToken(event.target.value)}
                type="password"
                autoComplete="off"
                placeholder={copy.tokenPlaceholder}
                className="min-w-64 flex-1 rounded-md border bg-background px-3 py-2 text-sm"
              />
              <Button
                onClick={() => void configureTest()}
                disabled={configuringTest || !testToken.trim()}
              >
                {configuringTest ? <Loader2 className="animate-spin" /> : <Rocket />}{" "}
                {copy.configure}
              </Button>
            </div>
          </PanelBody>
        </Panel>
      )}
      {loading && environments.length === 0 ? (
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin" />
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-2">
          {environments.map((environment) => (
            <EnvironmentCard
              key={environment.id}
              environment={environment}
              versions={versions}
              onChanged={() => void refresh()}
            />
          ))}
        </div>
      )}
    </div>
  );
}
