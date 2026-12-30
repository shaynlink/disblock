import { type ReactNode, useCallback, useState } from "react";
import { api } from "../../../api.ts";
import { Tag } from "../../../components/Tag.tsx";
import { Notice, Panel, PanelBody, PanelHeader, StatusBadge } from "../../../components/ui.tsx";
import { formatCount, formatLocale } from "../../../lib/plan.ts";
import { savedText } from "../../../lib/say.ts";
import { cn } from "../../../lib/styles.ts";
import { useI18n } from "../../../lib/useI18n.ts";
import type { BotHealth } from "../../../types.ts";
import { usePolling } from "../../../usePolling.ts";
import { useBot } from "../context.ts";
import type { SectionProps } from "./section.ts";
import { useRemote } from "./useRemote.ts";

const HEALTH_POLL_MS = 15_000;

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 text-[13px] leading-[18px]">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium tabular-nums">{children}</dd>
    </div>
  );
}

/** The runs of the month, which both environments use up. */
function Quota() {
  const { locale, copy } = useI18n();
  const { billing } = useBot();
  if (!billing) return null;
  const used = billing.executions_this_month;
  const limit = billing.limits.monthly_executions + billing.extra_executions;
  const share = Math.min(100, (used / limit) * 100);
  return (
    <div className="border-t border-line py-3">
      <p className="flex justify-between gap-3 text-[13px] leading-[18px]">
        <span className="text-ink-muted">{copy.billing.usageTitle}</span>
        <span className="font-medium tabular-nums">
          {copy.billing.runsUsed(formatCount(used, locale), formatCount(limit, locale))}
        </span>
      </p>
      <div className="mt-2 h-2 overflow-hidden rounded-xs bg-surface-3">
        <div
          className={cn("h-full rounded-xs", share >= 90 ? "bg-chart-bad" : "bg-chart-1")}
          style={{ width: `${share}%` }}
        />
      </div>
    </div>
  );
}

function Health({ health }: { health: BotHealth }) {
  const { locale, copy } = useI18n();
  const text = copy.botPages.analytics;
  const { billing } = useBot();
  const count = (value: number) => formatCount(value, locale);
  const format = new Intl.DateTimeFormat(formatLocale(locale), {
    dateStyle: "short",
    timeStyle: "medium",
  });
  const date = (at: string | null) => (at === null ? text.never : format.format(new Date(at)));
  const problem = savedText(health.status_detail, health.status_detail_fr, locale);
  return (
    <>
      {problem && <Notice tone={health.status === "error" ? "danger" : "info"}>{problem}</Notice>}
      <dl className="grid gap-x-10 divide-y divide-line sm:grid-cols-2 sm:[&>*:nth-child(2)]:border-t-0">
        <Fact label={text.status}>
          <StatusBadge bot={health} />
        </Fact>
        <Fact label={copy.environments.liveVersion}>
          {health.deployed_version === null
            ? copy.environments.notDeployed
            : copy.environments.version(health.deployed_version)}
        </Fact>
        <Fact label={text.lastRun}>{date(health.last_run_at)}</Fact>
        <Fact label={text.lastFailure}>{date(health.last_failure_at)}</Fact>
        <Fact label={text.lastHour}>
          {text.runsAndFailed(count(health.hour_runs), count(health.hour_failed))}
        </Fact>
        <Fact label={text.pendingTasks}>{count(health.pending_tasks)}</Fact>
        <Fact label={text.connections}>{count(health.gateway_connections)}</Fact>
        <Fact label={text.lastEvent}>{date(health.gateway_event_at)}</Fact>
        {billing && (
          <Fact label={text.historyKept}>
            {copy.botPages.activity.windowDays(billing.limits.history_days)}
          </Fact>
        )}
      </dl>
    </>
  );
}

/** How the environment is doing now, refreshed while the page is open, and what was deployed. */
export function MonitoringSection({ botId, environment, refresh }: SectionProps) {
  const { locale, copy } = useI18n();
  const text = copy.botPages.analytics;
  const scope = `${botId}/${environment}`;
  const [tick, setTick] = useState(0);
  // Each poll asks for the figures again, and keeps the last ones when it fails.
  usePolling(async () => setTick((current) => current + 1), HEALTH_POLL_MS, scope);
  const loadHealth = useCallback(() => api.botHealth(botId, environment), [botId, environment]);
  const health = useRemote(loadHealth, tick + refresh, scope, text.loadFailed);
  const loadDeployments = useCallback(
    () => api.environmentDeployments(botId, environment),
    [botId, environment],
  );
  const deployments = useRemote(loadDeployments, refresh, scope, text.loadFailed);
  const date = new Intl.DateTimeFormat(formatLocale(locale), {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <>
      <Panel>
        <PanelHeader title={text.monitoring} />
        <PanelBody className="grid gap-3 py-3">
          {health.error && <Notice tone="danger">{health.error}</Notice>}
          {health.data ? (
            <Health health={health.data} />
          ) : (
            !health.error && <div className="h-40 animate-pulse rounded-md bg-surface-2" />
          )}
          <Quota />
        </PanelBody>
      </Panel>
      <Panel>
        <PanelHeader
          title={copy.environments.historyTitle}
          description={copy.botPages.deployments.historyDescription}
        />
        {deployments.error ? (
          <Notice tone="danger" className="m-5">
            {deployments.error}
          </Notice>
        ) : deployments.data === null ? (
          <div className="m-5 h-20 animate-pulse rounded-md bg-surface-2" />
        ) : deployments.data.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-ink-muted">
            {copy.environments.historyEmpty}
          </p>
        ) : (
          <ul className="max-h-80 divide-y divide-line overflow-y-auto">
            {deployments.data.map((deployment) => {
              const detail = savedText(deployment.detail, deployment.detail_fr, locale);
              return (
                <li key={deployment.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5">
                  <Tag tone={deployment.outcome === "succeeded" ? "accent" : "danger"}>
                    {copy.environments.outcome(deployment.outcome)}
                  </Tag>
                  <span className="text-[13px] font-medium">
                    {deployment.version === null
                      ? copy.environments.prunedVersion
                      : copy.environments.version(deployment.version)}
                  </span>
                  <span className="text-xs text-ink-muted tabular-nums">
                    {date.format(new Date(deployment.created_at))}
                  </span>
                  {detail && <p className="w-full text-xs break-words text-danger">{detail}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
