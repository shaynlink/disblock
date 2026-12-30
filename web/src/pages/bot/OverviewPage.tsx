import { type ReactNode, useState } from "react";
import { ArrowRight, Check, ExternalLink } from "lucide-react";
import { Link } from "react-router";
import { avatarUrl, inviteUrl } from "../../api.ts";
import { formatPresenceActivity } from "../../blocks/activity.ts";
import {
  type TriggerCategory,
  categorizeTrigger,
  formatTriggerLabel,
  programRequiredIntents,
  programRequiredPermissions,
} from "../../blocks/programDiff.ts";
import { ActivityList } from "../../components/ActivityList.tsx";
import { Tag } from "../../components/Tag.tsx";
import { WaitlistNotice } from "../../components/WaitlistNotice.tsx";
import {
  Avatar,
  Button,
  CopyButton,
  Notice,
  Panel,
  PanelBody,
  PanelHeader,
} from "../../components/ui.tsx";
import { formatCount, formatLocale, gatewayGraceEnd, serverLimitExceeded } from "../../lib/plan.ts";
import { appButtonClass, cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { useExecutions } from "../../useExecutions.ts";
import { useBot } from "./context.ts";

const CATEGORY_ORDER: readonly TriggerCategory[] = [
  "commands",
  "interactions",
  "messages",
  "members",
  "server",
  "schedules",
];

const CHIP =
  "inline-flex h-7 items-center rounded-sm px-2.5 text-xs leading-4 font-semibold text-white shadow-base";

interface ChecklistItem {
  key: string;
  label: string;
  done: boolean;
  action: ReactNode;
}

function Checklist({ items }: { items: ChecklistItem[] }) {
  const { copy } = useI18n();
  const done = items.filter((item) => item.done).length;
  return (
    <Panel className="border-spark-edge">
      <PanelHeader
        title={copy.botPages.overview.checklistTitle}
        description={copy.botPages.overview.checklistProgress(done, items.length)}
      />
      <ol className="divide-y divide-line">
        {items.map((item) => (
          <li key={item.key} className="flex min-h-12 items-center gap-3 px-5 py-2.5">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full border",
                item.done
                  ? "border-spark-edge bg-spark text-on-spark"
                  : "border-line-strong bg-surface-2",
              )}
            >
              {item.done && <Check className="size-3" strokeWidth={3} />}
            </span>
            <span
              className={cn(
                "min-w-0 flex-1 text-[13px] leading-[18px]",
                item.done ? "text-ink-muted line-through" : "font-medium text-ink",
              )}
            >
              {item.label}
            </span>
            {!item.done && item.action}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 text-[13px] leading-[18px]">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium">{children}</dd>
    </div>
  );
}

export function OverviewPage() {
  const { locale, copy } = useI18n();
  const text = copy.botPages.overview;
  const { bot, detail, billing, intents, setEnabled } = useBot();
  const [openedAt] = useState(() => new Date());
  // The overview reports the live bot, which runs in production.
  const { entries } = useExecutions(bot.id, "production");

  const handlers = detail.program.handlers;
  const subflows = detail.program.subflows ?? [];
  const requiredIntents = programRequiredIntents(detail.program);
  const needsIntents = requiredIntents.members || requiredIntents.message_content;
  const dateFormat = new Intl.DateTimeFormat(formatLocale(locale), {
    dateStyle: "medium",
  });
  const invite = inviteUrl(bot.application_id, programRequiredPermissions(detail.program).bitmask);

  const groups = CATEGORY_ORDER.map((category) => ({
    category,
    handlers: handlers
      .map((handler, index) => ({ handler, index }))
      .filter(({ handler }) => categorizeTrigger(handler.trigger) === category),
  })).filter((group) => group.handlers.length > 0);

  const usesGateway = groups.some((group) =>
    ["messages", "members", "server"].includes(group.category),
  );
  const graceEnd = usesGateway ? gatewayGraceEnd(billing, openedAt) : null;
  const serverLimit = serverLimitExceeded(billing);
  const servers = billing?.approximate_guild_count ?? null;

  const checklist: ChecklistItem[] = [
    {
      key: "trigger",
      label: text.checkTrigger,
      done: handlers.length > 0,
      action: (
        <Link to="blocks" className={appButtonClass("outline", "sm")}>
          {text.checkTriggerAction}
        </Link>
      ),
    },
    {
      key: "endpoint",
      label: text.checkEndpoint,
      done: Boolean(bot.interactions_verified_at),
      action: (
        <Link to="settings/discord" className={appButtonClass("outline", "sm")}>
          {text.checkEndpointAction}
        </Link>
      ),
    },
  ];
  if (bot.token_rejected) {
    checklist.push({
      key: "token",
      label: copy.tokenRejected.checklist,
      done: false,
      action: (
        <Link to="settings/discord" className={appButtonClass("outline", "sm")}>
          {copy.tokenRejected.action}
        </Link>
      ),
    });
  }
  // Without an answer from Discord the checklist leaves intents out rather than guessing.
  if (needsIntents && intents) {
    checklist.push({
      key: "intents",
      label: text.checkIntents,
      done:
        (!requiredIntents.members || intents.members) &&
        (!requiredIntents.message_content || intents.message_content),
      action: (
        <Link to="settings/discord" className={appButtonClass("outline", "sm")}>
          {text.checkIntentsAction}
        </Link>
      ),
    });
  }
  if (servers !== null) {
    checklist.push({
      key: "server",
      label: text.checkServer,
      done: servers > 0,
      action: (
        <a
          href={invite}
          target="_blank"
          rel="noreferrer"
          className={appButtonClass("outline", "sm")}
        >
          {text.checkServerAction}
          <ExternalLink />
        </a>
      ),
    });
  }
  checklist.push({
    key: "running",
    label: text.checkRunning,
    done: bot.enabled,
    action: (
      <Button
        variant="outline"
        size="sm"
        onClick={() => void setEnabled(true)}
        disabled={Boolean(bot.suspension)}
      >
        {text.checkRunningAction}
      </Button>
    ),
  });
  const checklistDone = checklist.every((item) => item.done);

  const recentFailures = entries?.filter((entry) => !entry.success).length ?? 0;
  const presence =
    billing && !billing.limits.presence ? null : formatPresenceActivity(bot.presence, locale);
  const upgrade = (
    <Link to="billing" className={appButtonClass("outline", "sm")}>
      {copy.plans.upgradeBot}
    </Link>
  );

  const runLimit = billing ? billing.limits.monthly_executions + billing.extra_executions : 0;
  const usedShare = billing
    ? Math.min(1, billing.executions_this_month / Math.max(1, runLimit))
    : 0;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar src={avatarUrl(bot.application_id, bot.avatar)} kind="bot" size={56} />
          <div className="min-w-0">
            <h1 className="truncate font-display text-[30px] leading-[34px] font-bold tracking-[-0.015em]">
              {bot.name}
            </h1>
            <p className="mt-1 truncate text-sm text-ink-muted">
              {bot.token_rejected
                ? copy.tokenRejected.title
                : (presence ?? copy.overview.statusText[bot.status])}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={invite} target="_blank" rel="noreferrer" className={appButtonClass("outline")}>
            {copy.botHeader.addToServer}
            <ExternalLink />
          </a>
          <Link to="blocks" className={appButtonClass("default")}>
            {text.openEditor}
          </Link>
        </div>
      </div>

      <WaitlistNotice />
      {serverLimit && (
        <Notice tone="danger" action={upgrade}>
          {copy.plans.serverLimitNotice(serverLimit.servers, serverLimit.limit)}
        </Notice>
      )}
      {graceEnd && (
        <Notice tone="warning" action={upgrade}>
          {copy.plans.graceNotice(dateFormat.format(graceEnd))}
        </Notice>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 gap-6">
          <Panel>
            <PanelHeader
              title={text.programTitle}
              description={handlers.length > 0 ? text.programDescription : undefined}
              action={
                handlers.length > 0 && (
                  <Link to="blocks?simulate=0" className={appButtonClass("outline", "sm")}>
                    {text.testInSimulator}
                  </Link>
                )
              }
            />
            {groups.length === 0 && subflows.length === 0 ? (
              <PanelBody className="flex flex-col items-start gap-4">
                <div>
                  <p className="font-medium text-ink">{text.emptyTitle}</p>
                  <p className="mt-1 max-w-[60ch] text-sm text-ink-muted">{text.emptyBody}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to="blocks?templates=1" className={appButtonClass("default", "sm")}>
                    {text.startFromTemplate}
                  </Link>
                  <Link to="blocks" className={appButtonClass("outline", "sm")}>
                    {text.openEditor}
                  </Link>
                </div>
              </PanelBody>
            ) : (
              <dl className="divide-y divide-line">
                {groups.map((group) => (
                  <div
                    key={group.category}
                    className="grid gap-2 px-5 py-3.5 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-4"
                  >
                    <dt className="flex items-center gap-2 text-[13px] leading-7 font-medium text-ink-muted">
                      {text.triggerGroups[group.category]}
                      <span className="text-ink-faint tabular-nums">{group.handlers.length}</span>
                    </dt>
                    <dd className="flex flex-wrap gap-1.5">
                      {group.handlers.map(({ handler, index }) => {
                        const label = formatTriggerLabel(handler.trigger, locale);
                        return (
                          <Link
                            key={`${index}:${handler.trigger.type}`}
                            to={`blocks?simulate=${index}`}
                            title={text.openInSimulator(label)}
                            className={cn(
                              CHIP,
                              "bg-block-trigger transition-[filter] hover:brightness-110",
                            )}
                          >
                            {label}
                          </Link>
                        );
                      })}
                    </dd>
                  </div>
                ))}
                {subflows.length > 0 && (
                  <div className="grid gap-2 px-5 py-3.5 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-4">
                    <dt className="flex items-center gap-2 text-[13px] leading-7 font-medium text-ink-muted">
                      {text.subflows}
                      <span className="text-ink-faint tabular-nums">{subflows.length}</span>
                    </dt>
                    <dd className="flex flex-wrap gap-1.5">
                      {subflows.map((subflow) => (
                        <span key={subflow.name} className={cn(CHIP, "bg-block-flow")}>
                          {subflow.name}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </Panel>

          <Panel>
            <PanelHeader
              title={text.recentTitle}
              action={
                <>
                  {entries && entries.length > 0 && (
                    <Tag tone={recentFailures > 0 ? "danger" : "accent"}>
                      {recentFailures > 0
                        ? text.failedRuns(recentFailures, entries.length)
                        : text.healthyRuns(entries.length)}
                    </Tag>
                  )}
                  <Link to="activity" className={appButtonClass("ghost", "sm")}>
                    {text.viewAllActivity}
                    <ArrowRight />
                  </Link>
                </>
              }
            />
            <PanelBody>
              {entries ? (
                <ActivityList entries={entries.slice(0, 5)} />
              ) : (
                <div className="h-24 animate-pulse rounded-lg bg-surface-2" />
              )}
            </PanelBody>
          </Panel>
        </div>

        <div className="grid min-w-0 gap-6">
          {!checklistDone && <Checklist items={checklist} />}

          {billing && (
            <Panel>
              <PanelHeader title={text.usageTitle} />
              <PanelBody className="py-2">
                <dl className="divide-y divide-line">
                  <Fact label={text.plan}>
                    <Tag tone={billing.plan === "free" ? "neutral" : "accent"}>
                      {copy.plans.names[billing.plan]}
                    </Tag>
                  </Fact>
                  <div className="py-2.5 text-[13px] leading-[18px]">
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-ink-muted">{text.runsThisMonth}</dt>
                      <dd className="font-medium tabular-nums">
                        {formatCount(billing.executions_this_month, locale)} /{" "}
                        {formatCount(runLimit, locale)}
                      </dd>
                    </div>
                    <div
                      className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3"
                      role="progressbar"
                      aria-label={text.runsThisMonth}
                      aria-valuemin={0}
                      aria-valuemax={runLimit}
                      aria-valuenow={billing.executions_this_month}
                    >
                      <div
                        className={cn(
                          "h-full rounded-full",
                          usedShare >= 1 ? "bg-danger" : "bg-spark",
                        )}
                        style={{ width: `${usedShare * 100}%` }}
                      />
                    </div>
                  </div>
                  {servers !== null && (
                    <Fact label={text.servers}>
                      <span className="tabular-nums">
                        {formatCount(servers, locale)}
                        {billing.limits.max_guilds !== null &&
                          ` / ${formatCount(billing.limits.max_guilds, locale)}`}
                      </span>
                    </Fact>
                  )}
                </dl>
              </PanelBody>
              <div className="border-t border-line px-5 py-3">
                <Link to="billing" className={appButtonClass("outline", "sm")}>
                  {text.changePlan}
                </Link>
              </div>
            </Panel>
          )}

          <Panel>
            <PanelHeader title={text.detailsTitle} />
            <PanelBody className="py-2">
              <dl className="divide-y divide-line">
                <div className="grid gap-1.5 py-2.5 text-[13px] leading-[18px]">
                  <dt className="text-ink-muted">{text.applicationId}</dt>
                  <dd className="flex items-center justify-between gap-2">
                    <code className="truncate font-mono text-xs">{bot.application_id}</code>
                    <CopyButton value={bot.application_id} />
                  </dd>
                </div>
                <Fact label={text.addedOn}>{dateFormat.format(new Date(bot.created_at))}</Fact>
              </dl>
            </PanelBody>
          </Panel>
        </div>
      </div>
    </div>
  );
}
