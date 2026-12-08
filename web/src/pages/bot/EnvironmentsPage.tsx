import { ArrowLeft, Cloud, History, Loader2, RefreshCw, Rocket, Server } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.ts";
import { Button, Notice, Panel, PanelBody, PanelHeader } from "../../components/ui.tsx";
import { Tag } from "../../components/Tag.tsx";
import type {
  BotDeployment,
  BotEnvironment,
  BotVersionSummary,
  EnvironmentCommand,
} from "../../types.ts";
import { useBot } from "./context.ts";

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function timestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date);
}

function scopeLabel(command: EnvironmentCommand): string {
  return command.guild_id ? `Server ${command.guild_id}` : "Global";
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
      setError(failure instanceof Error ? failure.message : "Could not load this environment.");
    } finally {
      setLoading(false);
    }
  }, [bot.id, environment.slug]);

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
      setError(failure instanceof Error ? failure.message : "Could not deploy this version.");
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
      setError(failure instanceof Error ? failure.message : "Could not roll back this deployment.");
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
      setError(
        failure instanceof Error ? failure.message : "Could not promote test to production.",
      );
    } finally {
      setBusy(false);
    }
  };

  const latest = versions[0];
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
              <h2 className="font-semibold capitalize">{environment.slug}</h2>
              <p className="truncate text-xs text-muted-foreground">
                Application {environment.application_id}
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
            {environment.status}
          </Tag>
        }
      />
      <PanelBody className="space-y-5">
        {environment.status_detail && <Notice tone="warning">{environment.status_detail}</Notice>}
        {error && <Notice tone="danger">{error}</Notice>}
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">Live version</dt>
            <dd className="mt-1 font-medium">
              {environment.deployed_version_id
                ? `Version ${environment.deployed_version_id}`
                : "Not deployed"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Last synchronization</dt>
            <dd className="mt-1 font-medium">{timestamp(environment.updated_at)}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button onClick={() => latest && void deploy(latest.id)} disabled={busy || !latest}>
            {busy ? <Loader2 className="animate-spin" /> : <Rocket />} Deploy latest
          </Button>
          <Button
            variant="outline"
            onClick={() => previous && void rollback(previous.id)}
            disabled={busy || !previous}
          >
            <ArrowLeft /> Roll back
          </Button>
          {environment.slug === "test" && (
            <Button
              variant="outline"
              onClick={() => void promote()}
              disabled={busy || !environment.deployed_version_id}
            >
              <Rocket /> Promote to production
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void refresh()}
            disabled={loading || busy}
          >
            <RefreshCw className={loading ? "animate-spin" : undefined} /> Refresh
          </Button>
        </div>
        <section className="space-y-2 border-t pt-4">
          <div className="flex items-center gap-2">
            <Server className="size-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">Registered commands</h3>
          </div>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading commands…</p>
          ) : commands.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Discord has not reported any command for this environment yet.
            </p>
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
                    <Tag>{scopeLabel(command)}</Tag>
                    <Tag>{command.kind}</Tag>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            Server targeting is read-only until the command-target API lands in the targeting
            workstream.
          </p>
        </section>
        <section className="space-y-2 border-t pt-4">
          <div className="flex items-center gap-2">
            <History className="size-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">Deployment history</h3>
          </div>
          {loading ? null : deployments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No deployment has been recorded.</p>
          ) : (
            <ul className="space-y-2">
              {deployments.slice(0, 5).map((deployment) => (
                <li
                  key={deployment.id}
                  className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-2 text-sm"
                >
                  <span>
                    {deployment.version_id === null
                      ? "Pruned version"
                      : `Version ${deployment.version_id}`}{" "}
                    · {timestamp(deployment.created_at)}
                  </span>
                  <Tag tone={deployment.outcome === "succeeded" ? "accent" : "danger"}>
                    {deployment.outcome}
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
      setError(failure instanceof Error ? failure.message : "Could not load environments.");
    } finally {
      setLoading(false);
    }
  }, [bot.id]);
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
      setError(failure instanceof Error ? failure.message : "Could not configure the test app.");
    } finally {
      setConfiguringTest(false);
    }
  };
  const hasTest = environments.some((environment) => environment.slug === "test");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Environments</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Deploy a saved version independently and inspect what Discord has registered.
          </p>
        </div>
        <Button variant="outline" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw className={loading ? "animate-spin" : undefined} /> Refresh
        </Button>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
      {!hasTest && !loading && (
        <Panel>
          <PanelHeader title="Set up isolated test application" />
          <PanelBody className="space-y-3">
            <Notice tone="warning">
              Use a separate Discord application. Its commands, gateway presence and interactions
              stay isolated from production. A production application cannot be reused here.
            </Notice>
            <label className="block text-sm font-medium" htmlFor="test-bot-token">
              Test application bot token
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="test-bot-token"
                value={testToken}
                onChange={(event) => setTestToken(event.target.value)}
                type="password"
                autoComplete="off"
                placeholder="Paste the token from Discord Developer Portal"
                className="min-w-64 flex-1 rounded-md border bg-background px-3 py-2 text-sm"
              />
              <Button
                onClick={() => void configureTest()}
                disabled={configuringTest || !testToken.trim()}
              >
                {configuringTest ? <Loader2 className="animate-spin" /> : <Rocket />} Configure test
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
