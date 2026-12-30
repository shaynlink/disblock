import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ChevronDown, ExternalLink, Loader2, RefreshCw, Search } from "lucide-react";
import { api, inviteUrl } from "../../api.ts";
import { loggedTriggerLabel } from "../../blocks/activity.ts";
import { programRequiredPermissions } from "../../blocks/programDiff.ts";
import { EnvironmentPicker } from "../../components/EnvironmentPicker.tsx";
import { Tag } from "../../components/Tag.tsx";
import {
  Button,
  CopyButton,
  Input,
  Notice,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  Segmented,
  Stat,
  StatGrid,
} from "../../components/ui.tsx";
import { type PermissionKey, permissionFlag } from "../../discord/permissions.ts";
import { pairText } from "../../i18n/catalog.ts";
import { formatCount, formatLocale, formatPercent } from "../../lib/plan.ts";
import { appButtonClass, cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import type { BotServer, BotServerActivity, BotServerDetails } from "../../types.ts";
import { useBot } from "./context.ts";
import {
  type ServerSort,
  filterServers,
  missingPermissions,
  roleColor,
  serverCreatedAt,
  serverIconUrl,
  serverInitials,
  serverPermissions,
  serverTotals,
  sortServers,
} from "./servers.ts";
import { useBotServers } from "./useBotServers.ts";
import { useEnvironmentSelection } from "./useEnvironmentSelection.ts";

/** Servers are rounded squares, as on Discord; one without an icon shows its initials. */
function ServerIcon({ server }: { server: BotServer }) {
  const url = serverIconUrl(server);
  if (url) {
    return (
      <img src={url} alt="" className="size-9 shrink-0 rounded-md bg-surface-3 object-cover" />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-md bg-surface-3 text-xs font-semibold text-ink-muted"
    >
      {serverInitials(server.name)}
    </span>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs leading-4 text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-[13px] leading-[18px] font-medium break-words">{children}</dd>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2">
      <h4 className="text-xs leading-4 font-semibold text-ink">{title}</h4>
      {children}
    </section>
  );
}

function Activity({ activity }: { activity: BotServerActivity }) {
  const { locale, copy } = useI18n();
  const text = copy.botPages.servers;
  if (activity.runs === 0 || !activity.last_run_at) {
    return <p className="text-[13px] leading-[18px] text-ink-muted">{text.noRuns}</p>;
  }
  const errorRate = (activity.failed_runs / activity.runs) * 100;
  return (
    <>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        <Fact label={text.runs}>{formatCount(activity.runs, locale)}</Fact>
        <Fact label={copy.activity.failed}>
          <span className={activity.failed_runs > 0 ? "text-danger" : undefined}>
            {formatCount(activity.failed_runs, locale)} (
            {formatPercent(Math.round(errorRate * 10) / 10, locale)})
          </span>
        </Fact>
        <Fact label={copy.activity.avgDuration}>
          {formatCount(activity.avg_duration_ms, locale)} ms
        </Fact>
        <Fact label={text.lastRun}>
          {new Intl.DateTimeFormat(formatLocale(locale), {
            dateStyle: "medium",
            timeStyle: "short",
          }).format(new Date(activity.last_run_at))}
        </Fact>
      </dl>
      <div className="mt-2 max-w-[480px]">
        <h5 className="text-xs leading-4 text-ink-muted">{copy.activity.topTriggers}</h5>
        <ul className="mt-1 divide-y divide-line">
          {activity.top_triggers.map(({ trigger, runs }) => (
            <li
              key={trigger}
              className="flex items-center justify-between gap-3 py-1.5 text-[13px] leading-[18px]"
            >
              <span className="truncate font-mono text-xs">
                {loggedTriggerLabel(trigger, locale)}
              </span>
              <span className="font-medium tabular-nums">{formatCount(runs, locale)}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

/** What Discord tells about one server and what the bot did there, asked when its row opens. */
function ServerDetails({ environment, server }: { environment: string; server: BotServer }) {
  const { bot, detail } = useBot();
  const botId = bot.id;
  const { locale, copy } = useI18n();
  const text = copy.botPages.servers;
  const [details, setDetails] = useState<BotServerDetails | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .botServer(botId, server.id, environment)
      .then((loaded) => {
        if (active) setDetails(loaded);
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : text.loadFailed);
      });
    return () => {
      active = false;
    };
  }, [botId, environment, server.id, text.loadFailed]);

  const day = (date: Date) =>
    new Intl.DateTimeFormat(formatLocale(locale), { dateStyle: "medium" }).format(date);
  const created = serverCreatedAt(server.id);
  const count = (value: number) => formatCount(value, locale);
  const labels = (keys: PermissionKey[]) =>
    keys.map((key) => ({ key, label: pairText(permissionFlag(key).label, locale) }));
  // The program at hand is the one production runs.
  const required = programRequiredPermissions(detail.program).bitmask;
  const missing = environment === "production" ? labels(missingPermissions(server, required)) : [];

  return (
    <div className="grid gap-5 border-t border-line bg-surface-0 px-5 py-4">
      {error ? (
        <Notice tone="danger">{error}</Notice>
      ) : details ? (
        <>
          {details.description && (
            <p className="max-w-[70ch] text-[13px] leading-[18px] text-ink-muted">
              {details.description}
            </p>
          )}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
            <Fact label={text.owner}>{details.owner_name ?? details.owner_id}</Fact>
            {details.bot?.joined_at && (
              <Fact label={text.joined}>{day(new Date(details.bot.joined_at))}</Fact>
            )}
            {details.bot?.nickname && <Fact label={text.nickname}>{details.bot.nickname}</Fact>}
            {created && <Fact label={text.created}>{day(created)}</Fact>}
            <Fact label={text.language}>
              {new Intl.DisplayNames(formatLocale(locale), { type: "language" }).of(
                details.preferred_locale,
              )}
            </Fact>
            {details.channels !== null && (
              <Fact label={text.channels}>{count(details.channels)}</Fact>
            )}
            <Fact label={text.roles}>{count(details.roles)}</Fact>
            <Fact label={text.boosts}>
              {text.boostsValue(count(details.boosts), details.boost_level)}
            </Fact>
            <Fact label={text.serverId}>
              <span className="font-mono text-xs">{server.id}</span>
            </Fact>
          </dl>
          <Group title={text.activityTitle(details.activity.days)}>
            <Activity activity={details.activity} />
          </Group>
          {details.bot && (
            <Group title={text.botRoles}>
              {details.bot.roles.length === 0 ? (
                <p className="text-[13px] leading-[18px] text-ink-muted">{text.noRoles}</p>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {details.bot.roles.map((role) => (
                    <li key={role.id}>
                      <Tag tone="outline" className="text-ink">
                        <span
                          aria-hidden="true"
                          className="size-2 rounded-full bg-ink-faint"
                          style={{ backgroundColor: roleColor(role.color) ?? undefined }}
                        />
                        {role.name}
                      </Tag>
                    </li>
                  ))}
                </ul>
              )}
            </Group>
          )}
          <Group title={text.permissions}>
            {missing.length > 0 && (
              <Notice
                tone="warning"
                action={
                  <a
                    href={inviteUrl(bot.application_id, required, server.id)}
                    target="_blank"
                    rel="noreferrer"
                    className={appButtonClass("outline", "sm")}
                  >
                    {copy.botPages.overview.checkServerAction}
                    <ExternalLink />
                  </a>
                }
              >
                {text.missing(missing.map(({ label }) => label).join(", "))}
              </Notice>
            )}
            <ul className="flex flex-wrap gap-1.5">
              {labels(serverPermissions(server).held).map(({ key, label }) => (
                <li key={key}>
                  <Tag tone={key === "ADMINISTRATOR" ? "warning" : "neutral"}>{label}</Tag>
                </li>
              ))}
            </ul>
          </Group>
        </>
      ) : (
        <div className="h-20 animate-pulse rounded-lg bg-surface-2" />
      )}
      <div className="flex flex-wrap gap-2">
        <CopyButton value={server.id} label={text.copyId} />
        <a
          href={`https://discord.com/channels/${server.id}`}
          target="_blank"
          rel="noreferrer"
          className={appButtonClass("outline", "sm")}
        >
          {text.openInDiscord}
          <ExternalLink />
        </a>
      </div>
    </div>
  );
}

function ServerRow({ environment, server }: { environment: string; server: BotServer }) {
  const { locale, copy } = useI18n();
  const text = copy.botPages.servers;
  const [open, setOpen] = useState(false);
  const count = (value: number | null) => (value === null ? "–" : formatCount(value, locale));

  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full cursor-pointer items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-surface-2"
      >
        <ServerIcon server={server} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm leading-5 font-medium text-ink">{server.name}</span>
            {serverPermissions(server).administrator && (
              <Tag tone="warning">{text.administrator}</Tag>
            )}
          </span>
          <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs leading-4 text-ink-muted tabular-nums">
            <span>
              {text.members} {count(server.members)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-status-online" aria-hidden="true" />
              {text.online} {count(server.online)}
            </span>
            <span>
              {text.runs} {count(server.runs)}
            </span>
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-4 shrink-0 text-ink-muted transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open && <ServerDetails environment={environment} server={server} />}
    </li>
  );
}

/** Every Discord server the bot is in, with what Discord tells about each. */
export function ServersPage() {
  const { locale, copy } = useI18n();
  const text = copy.botPages.servers;
  const { bot, detail } = useBot();
  const { environment, slugs, setEnvironment } = useEnvironmentSelection(bot.id);
  const { servers, days, hasMore, loading, error, loadMore, reload } = useBotServers(
    bot.id,
    environment,
    text.loadFailed,
  );
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ServerSort>("members");

  const shown = useMemo(
    () => sortServers(filterServers(servers ?? [], query), sort, formatLocale(locale)),
    [servers, query, sort, locale],
  );
  const totals = useMemo(() => serverTotals(servers ?? []), [servers]);
  // Until the last page is loaded, a total is a minimum.
  const total = (value: number) => `${formatCount(value, locale)}${hasMore ? "+" : ""}`;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={text.title}
        description={text.description}
        action={
          <>
            <EnvironmentPicker slugs={slugs} value={environment} onChange={setEnvironment} />
            <Button variant="outline" size="sm" onClick={reload} disabled={loading}>
              <RefreshCw className={loading ? "animate-spin" : undefined} />
              {copy.botPages.refresh}
            </Button>
          </>
        }
      />

      {error && <Notice tone="danger">{error}</Notice>}

      {servers === null ? (
        !error && <div className="h-[260px] animate-pulse rounded-lg bg-surface-1" />
      ) : servers.length === 0 ? (
        <Panel>
          <PanelBody className="flex flex-col items-start gap-4">
            <p className="font-medium text-ink">{text.empty}</p>
            {environment === "production" && (
              <a
                href={inviteUrl(
                  bot.application_id,
                  programRequiredPermissions(detail.program).bitmask,
                )}
                target="_blank"
                rel="noreferrer"
                className={appButtonClass("default", "sm")}
              >
                {copy.botHeader.addToServer}
                <ExternalLink />
              </a>
            )}
          </PanelBody>
        </Panel>
      ) : (
        <>
          <StatGrid className="grid-cols-1 overflow-hidden rounded-lg border border-line sm:grid-cols-4">
            <Stat label={text.title} value={total(servers.length)} />
            <Stat label={text.members} value={total(totals.members)} />
            <Stat label={text.online} value={total(totals.online)} />
            <Stat
              label={text.runs}
              value={total(totals.runs)}
              hint={copy.botPages.activity.windowDays(days)}
            />
          </StatGrid>

          <Panel>
            <PanelHeader
              title={copy.editor.status.servers(shown.length)}
              description={hasMore ? text.partial : undefined}
              action={
                <>
                  <Segmented<ServerSort>
                    label={text.sortLabel}
                    value={sort}
                    onChange={setSort}
                    options={[
                      { value: "members", label: text.members },
                      { value: "runs", label: text.runs },
                      { value: "name", label: text.sortName },
                    ]}
                  />
                  <div className="relative w-[240px] max-w-full">
                    <Search className="pointer-events-none absolute top-[9px] left-2.5 size-4 text-ink-muted" />
                    <Input
                      type="search"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder={text.search}
                      aria-label={text.search}
                      className="pl-8"
                    />
                  </div>
                </>
              }
            />
            {shown.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-muted">{text.noMatch}</p>
            ) : (
              <ul className="divide-y divide-line">
                {shown.map((server) => (
                  <ServerRow
                    key={`${environment}:${server.id}`}
                    environment={environment}
                    server={server}
                  />
                ))}
              </ul>
            )}
            {hasMore && (
              <div className="flex justify-center border-t border-line p-4">
                <Button variant="outline" size="sm" onClick={loadMore} disabled={loading}>
                  {loading && <Loader2 className="animate-spin" />}
                  {text.loadMore}
                </Button>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
