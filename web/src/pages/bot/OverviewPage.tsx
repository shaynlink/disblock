import { type ReactNode, useState } from "react";
import { ArrowRight, Blocks, LayoutTemplate, Loader2, Play } from "lucide-react";
import { Link } from "react-router";
import { categorizeTrigger, formatTriggerLabel } from "../../blocks/programDiff.ts";
import { ActivityList } from "../../components/ActivityList.tsx";
import { WaitlistNotice } from "../../components/WaitlistNotice.tsx";
import { useExecutions } from "../../useExecutions.ts";
import { Notice, Panel, PanelBody, PanelHeader, Stat, StatGrid } from "../../components/ui.tsx";
import { Tag } from "../../components/Tag.tsx";
import { appButtonClass } from "../../lib/styles.ts";
import { gatewayGraceEnd, serverLimitExceeded } from "../../lib/plan.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { useBot } from "./context.ts";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)] gap-4 border-b border-line py-2.5 text-[13px] leading-[18px] last:border-b-0">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="min-w-0 font-medium break-words">{children}</dd>
    </div>
  );
}

export function OverviewPage() {
  const { locale, copy } = useI18n();
  const { bot, detail, billing } = useBot();
  const [openedAt] = useState(() => new Date());
  const dateFormat = new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : undefined, {
    dateStyle: "medium",
  });
  // The overview reports the live bot, which runs in production.
  const { entries } = useExecutions(bot.id, "production");
  const handlers = detail.program.handlers;
  const subflows = detail.program.subflows ?? [];

  const counts = {
    commands: 0,
    interactions: 0,
    messages: 0,
    members: 0,
    server: 0,
    schedules: 0,
  };
  for (const handler of handlers) {
    counts[categorizeTrigger(handler.trigger)] += 1;
  }

  const recentFailures = entries?.filter((entry) => !entry.success).length ?? 0;
  const usesGateway = counts.messages + counts.members + counts.server > 0;
  const graceEnd = usesGateway ? gatewayGraceEnd(billing, openedAt) : null;
  const serverLimit = serverLimitExceeded(billing);
  const upgrade = (
    <Link to="billing" className={appButtonClass("outline", "sm")}>
      {copy.plans.upgradeBot}
    </Link>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <WaitlistNotice className="lg:col-span-3" />
      {serverLimit && (
        <Notice tone="danger" action={upgrade} className="lg:col-span-3">
          {copy.plans.serverLimitNotice(serverLimit.servers, serverLimit.limit)}
        </Notice>
      )}
      {graceEnd && (
        <Notice tone="warning" action={upgrade} className="lg:col-span-3">
          {copy.plans.graceNotice(dateFormat.format(graceEnd))}
        </Notice>
      )}
      <Panel className="lg:col-span-2">
        <PanelHeader
          title={copy.overview.programTitle}
          description={copy.overview.programDescription}
          action={
            <>
              {handlers.length > 0 && (
                <Link to="blocks?simulate=0" className={appButtonClass("ghost", "sm")}>
                  <Play />
                  {copy.overview.simulate}
                </Link>
              )}
              <Link to="blocks?templates=1" className={appButtonClass("outline", "sm")}>
                <LayoutTemplate />
                {copy.overview.templates}
              </Link>
              <Link to="blocks" className={appButtonClass("default", "sm")}>
                <Blocks />
                {copy.overview.openEditor}
              </Link>
            </>
          }
        />
        <StatGrid className="grid-cols-2 border-b border-line sm:grid-cols-3">
          <Stat label={copy.overview.commandsMenus} value={counts.commands} />
          <Stat label={copy.overview.buttonsMenusModals} value={counts.interactions} />
          <Stat label={copy.overview.messagesReactions} value={counts.messages} />
          <Stat label={copy.overview.membersVoice} value={counts.members} />
          <Stat label={copy.overview.serverModEvents} value={counts.server} />
          <Stat
            label={copy.overview.schedulesSubflows}
            value={counts.schedules}
            hint={subflows.length > 0 ? `+ ${subflows.length} sf` : undefined}
          />
        </StatGrid>
        {(handlers.length > 0 || subflows.length > 0) && (
          <PanelBody className="flex flex-wrap gap-2">
            {handlers.map((handler, index) => (
              <Link
                key={`handler:${index}:${handler.trigger.type}`}
                to={`blocks?simulate=${index}`}
                title="Open in Block Editor simulator"
                className="inline-flex h-6 items-center rounded-xs bg-block-trigger px-2 text-xs leading-4 font-semibold text-white shadow-base transition-[filter] hover:brightness-110"
              >
                {formatTriggerLabel(handler.trigger)}
              </Link>
            ))}
            {subflows.map((subflow) => (
              <span
                key={`subflow:${subflow.name}`}
                className="inline-flex h-6 items-center rounded-xs bg-block-flow px-2 text-xs leading-4 font-semibold text-white shadow-base"
              >
                subflow: {subflow.name}
              </span>
            ))}
          </PanelBody>
        )}
      </Panel>

      <Panel>
        <PanelHeader title={copy.overview.information} />
        <PanelBody className="py-2">
          <dl>
            <Field label={copy.overview.applicationId}>
              <code className="font-mono text-xs">{bot.application_id}</code>
            </Field>
            <Field label={copy.overview.connectedOn}>
              {dateFormat.format(new Date(bot.created_at))}
            </Field>
            <Field label={copy.overview.hosting}>{copy.overview.statusText[bot.status]}</Field>
            <Field label={copy.overview.workspaceFootprint}>
              {handlers.length}{" "}
              {handlers.length === 1 ? copy.overview.triggerSingular : copy.overview.triggerPlural}{" "}
              · {subflows.length}{" "}
              {subflows.length === 1 ? copy.overview.subflowSingular : copy.overview.subflowPlural}
            </Field>
          </dl>
        </PanelBody>
      </Panel>

      <Panel className="lg:col-span-3">
        <PanelHeader
          title={copy.overview.recentActivity}
          description={copy.overview.recentDescription}
          action={
            <>
              {entries && entries.length > 0 && (
                <Tag tone={recentFailures > 0 ? "danger" : "accent"}>
                  {recentFailures > 0
                    ? `${recentFailures} error${recentFailures === 1 ? "" : "s"} in last ${entries.length}`
                    : `${entries.length} healthy runs`}
                </Tag>
              )}
              <Link to="activity" className={appButtonClass("ghost", "sm")}>
                {copy.overview.viewAll}
                <ArrowRight />
              </Link>
            </>
          }
        />
        <PanelBody>
          {entries ? (
            <ActivityList entries={entries.slice(0, 5)} />
          ) : (
            <div className="flex justify-center py-8">
              <Loader2 className="size-6 animate-spin text-spark-ink" />
            </div>
          )}
        </PanelBody>
      </Panel>
    </div>
  );
}
