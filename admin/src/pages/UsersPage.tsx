import { useCallback, useEffect, useState } from "react";
import { Download, Loader2, Search, ShieldCheck } from "lucide-react";
import { adminApi, formatCount } from "../api.ts";
import { discordAvatarUrl, formatDateTime, formatEuros } from "../format.ts";
import { useI18n, useSay } from "../i18n.ts";
import type {
  AdminUserListItem,
  SortDirection,
  UserPlanFilter,
  UserSortColumn,
  UserStatusFilter,
} from "../types.ts";
import {
  Button,
  Input,
  Notice,
  PageHeader,
  Panel,
  PanelBody,
  Select,
  type SortableColumn,
  SortableTable,
  Tag,
} from "../ui.tsx";

const PAGE_LIMIT = 50;

export function UsersPage({ onOpenUser }: { onOpenUser: (id: string) => void }) {
  const { locale, copy } = useI18n();
  const say = useSay();
  const text = copy.users;

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<UserStatusFilter>("all");
  const [plan, setPlan] = useState<UserPlanFilter>("all");
  const [sort, setSort] = useState<UserSortColumn>("created_at");
  const [dir, setDir] = useState<SortDirection>("desc");
  const [offset, setOffset] = useState(0);

  const [items, setItems] = useState<AdminUserListItem[] | null>(null);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await adminApi.users({
        q: query.trim() || undefined,
        status,
        plan,
        sort,
        dir,
        limit: PAGE_LIMIT,
        offset,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not load users directory", "Impossible de charger la liste des comptes"),
      );
    } finally {
      setBusy(false);
    }
  }, [dir, offset, plan, query, sort, status, say]);

  useEffect(() => {
    let active = true;
    adminApi
      .users({
        q: query.trim() || undefined,
        status,
        plan,
        sort,
        dir,
        limit: PAGE_LIMIT,
        offset,
      })
      .then(
        (res) => {
          if (!active) return;
          setItems(res.items);
          setTotal(res.total);
          setError(null);
        },
        (failure: unknown) => {
          if (active) {
            setError(
              failure instanceof Error
                ? failure.message
                : say(
                    "Could not load users directory",
                    "Impossible de charger la liste des comptes",
                  ),
            );
          }
        },
      );
    return () => {
      active = false;
    };
  }, [dir, offset, plan, query, sort, status, say]);

  const handleSort = (col: UserSortColumn) => {
    setOffset(0);
    if (sort === col) {
      setDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSort(col);
      setDir(col === "username" ? "asc" : "desc");
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      await adminApi.downloadUsersCsv({
        q: query.trim() || undefined,
        status,
        plan,
        sort,
        dir,
      });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not export users CSV", "Impossible d'exporter le CSV des comptes"),
      );
    } finally {
      setExporting(false);
    }
  };

  const columns: SortableColumn<AdminUserListItem, UserSortColumn>[] = [
    {
      key: "username",
      label: text.cols.username,
      render: (u) => (
        <button
          type="button"
          onClick={() => onOpenUser(u.id)}
          className="flex cursor-pointer items-center gap-2.5 text-left hover:underline"
        >
          <img
            src={discordAvatarUrl(u.discord_id, u.avatar)}
            alt=""
            width={28}
            height={28}
            className="size-7 shrink-0 rounded-full border border-line bg-surface-2 object-cover"
          />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 font-medium text-ink">
              {u.username}
              {u.has_admin_token && (
                <ShieldCheck
                  aria-label={text.accountStates.admin}
                  className="size-3.5 text-spark-ink"
                />
              )}
            </span>
            <span className="block font-mono text-[11px] font-normal text-ink-faint">
              {u.discord_id}
            </span>
          </span>
        </button>
      ),
    },
    {
      key: "bots",
      label: text.cols.bots,
      align: "right",
      render: (u) => (
        <span>
          <Tag
            tone={u.banned_at ? "danger" : u.admitted_at ? "accent" : "warning"}
            className="mr-2"
          >
            {u.banned_at
              ? text.accountStates.banned
              : u.admitted_at
                ? text.accountStates.active
                : text.accountStates.waitlisted}
          </Tag>
          <span className="font-mono">
            {formatCount(u.bots_count, locale)}
            {u.paid_bots_count > 0 && ` (${u.highest_plan})`}
          </span>
        </span>
      ),
    },
    {
      key: "executions",
      label: text.cols.executions,
      align: "right",
      render: (u) => formatCount(u.executions_30d, locale),
    },
    {
      key: "credits",
      label: text.cols.credits,
      align: "right",
      render: (u) => formatEuros(u.credit_balance_cents, locale),
    },
    {
      key: "created_at",
      label: text.cols.created,
      align: "right",
      render: (u) => (
        <span className="text-xs whitespace-nowrap text-ink-muted">
          {u.signup_source && (
            <Tag tone="outline" className="mr-1.5">
              {u.signup_source}
            </Tag>
          )}
          {formatDateTime(u.created_at, locale)}
        </span>
      ),
    },
  ];

  return (
    <div className="grid gap-6">
      <PageHeader
        title={text.title}
        description={text.description}
        action={
          <Button variant="outline" size="sm" onClick={() => void exportCsv()} disabled={exporting}>
            {exporting ? <Loader2 className="animate-spin" /> : <Download />}
            {text.exportCsv}
          </Button>
        }
      />

      {error && <Notice tone="danger">{error}</Notice>}

      <Panel>
        <PanelBody className="space-y-4">
          <search>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setOffset(0);
                void load();
              }}
              className="flex flex-wrap items-center gap-3"
            >
              <div className="relative min-w-[220px] flex-1">
                <Search
                  className="pointer-events-none absolute top-2.5 left-3 size-4 text-ink-faint"
                  aria-hidden="true"
                />
                <Input
                  aria-label={copy.common.search}
                  value={query}
                  onChange={(e) => {
                    setOffset(0);
                    setQuery(e.target.value);
                  }}
                  placeholder={text.searchPlaceholder}
                  className="pl-9"
                />
              </div>
              <div className="w-44">
                <Select
                  aria-label={text.statusFilterLabel}
                  value={status}
                  onChange={(e) => {
                    setOffset(0);
                    setStatus(e.target.value as UserStatusFilter);
                  }}
                >
                  {(Object.keys(text.statusOptions) as UserStatusFilter[]).map((key) => (
                    <option key={key} value={key}>
                      {text.statusOptions[key]}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="w-40">
                <Select
                  aria-label={text.planFilterLabel}
                  value={plan}
                  onChange={(e) => {
                    setOffset(0);
                    setPlan(e.target.value as UserPlanFilter);
                  }}
                >
                  {(Object.keys(text.planOptions) as UserPlanFilter[]).map((key) => (
                    <option key={key} value={key}>
                      {text.planOptions[key]}
                    </option>
                  ))}
                </Select>
              </div>
            </form>
          </search>

          {!items && busy ? (
            <div className="flex justify-center py-12">
              <Loader2 className="size-8 animate-spin text-spark-ink" />
            </div>
          ) : (
            <SortableTable
              caption={text.tableCaption}
              columns={columns}
              rows={items ?? []}
              rowKey={(u) => u.id}
              sortKey={sort}
              sortDir={dir}
              onSort={handleSort}
              sortAnnounce={copy.common.sortAnnounce}
              empty={<p className="text-xs text-ink-muted">{text.empty}</p>}
            />
          )}

          {total > PAGE_LIMIT && (
            <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-ink-muted">
              <span>
                {copy.common.pageOf(
                  formatCount(offset + 1, locale),
                  formatCount(Math.min(offset + PAGE_LIMIT, total), locale),
                  formatCount(total, locale),
                )}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset === 0}
                  onClick={() => setOffset((v) => Math.max(0, v - PAGE_LIMIT))}
                >
                  {copy.common.previous}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset + PAGE_LIMIT >= total}
                  onClick={() => setOffset((v) => v + PAGE_LIMIT)}
                >
                  {copy.common.next}
                </Button>
              </div>
            </div>
          )}
        </PanelBody>
      </Panel>
    </div>
  );
}
