import type { ReactNode } from "react";
import { ArrowRight, Blocks, LayoutTemplate, Loader2, Play } from "lucide-react";
import { Link } from "react-router";
import { categorizeTrigger, formatTriggerLabel } from "../../blocks/programDiff.ts";
import { ActivityList } from "../../components/ActivityList.tsx";
import { useExecutions } from "../../useExecutions.ts";
import { Badge, Card, CardContent, CardHeader } from "../../components/ui.tsx";
import { buttonClass } from "../../lib/styles.ts";
import type { BotStatus } from "../../types.ts";
import { useBot } from "./context.ts";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

const STATUS_TEXT: Record<BotStatus, string> = {
  online: "Connected to Discord",
  starting: "Connecting to Discord…",
  stopped: "Stopped, it does not answer",
  error: "Stopped because of an error",
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="mt-0.5 text-sm font-medium">{children}</div>
    </div>
  );
}

export function OverviewPage() {
  const { bot, detail } = useBot();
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
        <CardHeader title="Information" />
        <CardContent className="space-y-4">
          <Field label="Application ID">
            <code>{bot.application_id}</code>
          </Field>
          <Field label="Connected on">{dateFormat.format(new Date(bot.created_at))}</Field>
          <Field label="Hosting">{STATUS_TEXT[bot.status]}</Field>
          <Field label="Workspace footprint">
            {handlers.length} {handlers.length === 1 ? "trigger" : "triggers"} · {subflows.length}{" "}
            {subflows.length === 1 ? "subflow" : "subflows"}
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title="Program"
          description="What your bot reacts to across commands, events, and subflows."
          action={
            <div className="flex flex-wrap gap-2">
              {handlers.length > 0 && (
                <Link to="blocks?simulate=0" className={buttonClass("outline", "sm")}>
                  <Play />
                  Simulate
                </Link>
              )}
              <Link to="blocks?templates=1" className={buttonClass("outline", "sm")}>
                <LayoutTemplate />
                Templates
              </Link>
              <Link to="blocks" className={buttonClass("default", "sm")}>
                <Blocks />
                Open the editor
              </Link>
            </div>
          }
        />
        <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Field label="Commands & menus">
            <span className="text-2xl font-bold">{counts.commands}</span>
          </Field>
          <Field label="Buttons, menus & modals">
            <span className="text-2xl font-bold">{counts.interactions}</span>
          </Field>
          <Field label="Messages & reactions">
            <span className="text-2xl font-bold">{counts.messages}</span>
          </Field>
          <Field label="Members & voice">
            <span className="text-2xl font-bold">{counts.members}</span>
          </Field>
          <Field label="Server & mod events">
            <span className="text-2xl font-bold">{counts.server}</span>
          </Field>
          <Field label="Schedules & subflows">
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
          title="Recent activity"
          description="The last 5 runs of your triggers."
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
                View all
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
