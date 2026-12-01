import type { ReactNode } from "react";
import { ArrowRight, Blocks, LayoutTemplate, Loader2, Play } from "lucide-react";
import { Link } from "react-router";
import { categorizeTrigger, formatTriggerLabel } from "../../blocks/programDiff.ts";
import { ActivityList } from "../../components/ActivityList.tsx";
import { useExecutions } from "../../useExecutions.ts";
import { Badge, Card, CardContent, CardHeader } from "../../components/ui.tsx";
import { buttonClass } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { useBot } from "./context.ts";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="mt-0.5 text-sm font-medium">{children}</div>
    </div>
  );
}

export function OverviewPage() {
  const { locale, copy } = useI18n();
  const { bot, detail } = useBot();
  const dateFormat = new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : undefined, {
    dateStyle: "medium",
  });
  const { entries } = useExecutions(bot.id);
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

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card>
        <CardHeader title={copy.overview.information} />
        <CardContent className="space-y-4">
          <Field label={copy.overview.applicationId}>
            <code>{bot.application_id}</code>
          </Field>
          <Field label={copy.overview.connectedOn}>
            {dateFormat.format(new Date(bot.created_at))}
          </Field>
          <Field label={copy.overview.hosting}>{copy.overview.statusText[bot.status]}</Field>
          <Field label={copy.overview.workspaceFootprint}>
            {handlers.length}{" "}
            {handlers.length === 1 ? copy.overview.triggerSingular : copy.overview.triggerPlural} ·{" "}
            {subflows.length}{" "}
            {subflows.length === 1 ? copy.overview.subflowSingular : copy.overview.subflowPlural}
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={copy.overview.programTitle}
          description={copy.overview.programDescription}
          action={
            <div className="flex flex-wrap gap-2">
              {handlers.length > 0 && (
                <Link to="blocks?simulate=0" className={buttonClass("outline", "sm")}>
                  <Play />
                  {copy.overview.simulate}
                </Link>
              )}
              <Link to="blocks?templates=1" className={buttonClass("outline", "sm")}>
                <LayoutTemplate />
                {copy.overview.templates}
              </Link>
              <Link to="blocks" className={buttonClass("default", "sm")}>
                <Blocks />
                {copy.overview.openEditor}
              </Link>
            </div>
          }
        />
        <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Field label={copy.overview.commandsMenus}>
            <span className="text-2xl font-bold">{counts.commands}</span>
          </Field>
          <Field label={copy.overview.buttonsMenusModals}>
            <span className="text-2xl font-bold">{counts.interactions}</span>
          </Field>
          <Field label={copy.overview.messagesReactions}>
            <span className="text-2xl font-bold">{counts.messages}</span>
          </Field>
          <Field label={copy.overview.membersVoice}>
            <span className="text-2xl font-bold">{counts.members}</span>
          </Field>
          <Field label={copy.overview.serverModEvents}>
            <span className="text-2xl font-bold">{counts.server}</span>
          </Field>
          <Field label={copy.overview.schedulesSubflows}>
            <span className="text-2xl font-bold">{counts.schedules}</span>
            {subflows.length > 0 && (
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                + {subflows.length} sf
              </span>
            )}
          </Field>
          {(handlers.length > 0 || subflows.length > 0) && (
            <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-3">
              {handlers.map((handler, index) => (
                <Link
                  key={`handler:${index}:${handler.trigger.type}`}
                  to={`blocks?simulate=${index}`}
                  title="Open in Block Editor simulator"
                  className="inline-flex items-center rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground transition-colors hover:bg-primary/15 hover:text-foreground"
                >
                  {formatTriggerLabel(handler.trigger)}
                </Link>
              ))}
              {subflows.map((subflow) => (
                <Badge
                  key={`subflow:${subflow.name}`}
                  className="border border-border bg-background text-muted-foreground"
                >
                  subflow: {subflow.name}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="md:col-span-2">
        <CardHeader
          title={copy.overview.recentActivity}
          description={copy.overview.recentDescription}
          action={
            <div className="flex flex-wrap items-center gap-2">
              {entries && entries.length > 0 && (
                <Badge
                  className={
                    recentFailures > 0
                      ? "bg-destructive/15 text-destructive"
                      : "bg-emerald-500/15 text-emerald-700"
                  }
                >
                  {recentFailures > 0
                    ? `${recentFailures} error${recentFailures === 1 ? "" : "s"} in last ${entries.length}`
                    : `${entries.length} healthy runs`}
                </Badge>
              )}
              <Link to="activity" className={buttonClass("outline", "sm")}>
                {copy.overview.viewAll}
                <ArrowRight />
              </Link>
            </div>
          }
        />
        <CardContent>
          {entries ? (
            <ActivityList entries={entries.slice(0, 5)} />
          ) : (
            <div className="flex justify-center py-8">
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
