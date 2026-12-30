import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Search } from "lucide-react";
import { adminApi, formatCount } from "../api.ts";
import { formatDateTime } from "../format.ts";
import { useI18n, useSay } from "../i18n.ts";
import type { AuditLogEntry } from "../types.ts";
import { Button, Input, Notice, PageHeader, Panel, PanelBody, Select, Tag } from "../ui.tsx";
import { AUDIT_ACTION_NAMES, auditAction } from "../serverTexts.ts";

export function AuditPage({ onOpenUser }: { onOpenUser: (id: string) => void }) {
  const { locale, copy } = useI18n();
  const say = useSay();
  const text = copy.audit;
  const [actionFilter, setActionFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<AuditLogEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const limit = 50;

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await adminApi.audit({
        action: actionFilter,
        q: query.trim(),
        limit,
        offset,
      });
      setTotal(res.total);
      setItems(res.items);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not load audit log", "Impossible de charger le journal d'audit"),
      );
    } finally {
      setBusy(false);
    }
  }, [actionFilter, offset, query, say]);

  useEffect(() => {
    let active = true;
    adminApi.audit({ action: actionFilter, q: query.trim(), limit, offset }).then(
      (res) => {
        if (!active) return;
        setTotal(res.total);
        setItems(res.items);
        setError(null);
      },
      (failure: unknown) => {
        if (active) {
          setError(
            failure instanceof Error
              ? failure.message
              : say("Could not load audit log", "Impossible de charger le journal d'audit"),
          );
        }
      },
    );
    return () => {
      active = false;
    };
  }, [actionFilter, offset, query, say]);

  const userTargetAction = (action: string) => action.includes("user") || action.includes("credit");

  return (
    <div className="grid gap-6">
      <PageHeader
        title={text.title}
        description={text.description}
        action={
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            {copy.shell.refresh}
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
              <div className="w-56">
                <Select
                  aria-label={text.actionFilterLabel}
                  value={actionFilter}
                  onChange={(e) => {
                    setOffset(0);
                    setActionFilter(e.target.value);
                  }}
                >
                  {["all", ...AUDIT_ACTION_NAMES].map((act) => (
                    <option key={act} value={act}>
                      {act === "all" ? text.allActions : auditAction(act, locale)}
                    </option>
                  ))}
                </Select>
              </div>
            </form>
          </search>

          {!items ? (
            <div className="flex justify-center py-12">
              <Loader2 className="size-8 animate-spin text-spark-ink" />
            </div>
          ) : items.length === 0 ? (
            <p className="text-xs text-ink-muted">{text.empty}</p>
          ) : (
            <div tabIndex={0} role="region" aria-label={text.title} className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-ink-muted">
                  <tr>
                    <th scope="col" className="py-1.5 font-medium">
                      {text.timeCol}
                    </th>
                    <th scope="col" className="py-1.5 font-medium">
                      {text.adminCol}
                    </th>
                    <th scope="col" className="py-1.5 font-medium">
                      {text.actionCol}
                    </th>
                    <th scope="col" className="py-1.5 font-medium">
                      {text.targetCol}
                    </th>
                    <th scope="col" className="py-1.5 font-medium">
                      {text.detailCol}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((entry) => (
                    <tr key={entry.id} className="border-t border-line align-top">
                      <td className="py-2 whitespace-nowrap text-ink-muted">
                        {formatDateTime(entry.created_at, locale)}
                      </td>
                      <td className="py-2 font-medium whitespace-nowrap">
                        {entry.admin_username ?? entry.admin_id ?? "—"}
                      </td>
                      <td className="py-2">
                        <Tag tone="outline">{auditAction(entry.action, locale)}</Tag>
                      </td>
                      <td className="py-2 font-mono">
                        {entry.target ? (
                          userTargetAction(entry.action) ? (
                            <button
                              type="button"
                              onClick={() => onOpenUser(entry.target!)}
                              className="cursor-pointer text-spark-ink hover:underline"
                            >
                              {entry.target_label ?? entry.target}
                            </button>
                          ) : (
                            <span>{entry.target_label ?? entry.target}</span>
                          )
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="max-w-md py-2 font-mono text-[11px] break-all text-ink-muted">
                        {JSON.stringify(entry.detail)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {total > limit && (
            <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-ink-muted">
              <span>
                {copy.common.pageOf(
                  formatCount(offset + 1, locale),
                  formatCount(Math.min(offset + limit, total), locale),
                  formatCount(total, locale),
                )}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset === 0}
                  onClick={() => setOffset((v) => Math.max(0, v - limit))}
                >
                  {copy.common.previous}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset + limit >= total}
                  onClick={() => setOffset((v) => v + limit)}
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
