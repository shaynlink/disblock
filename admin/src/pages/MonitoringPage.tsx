import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Cpu,
  Database,
  ExternalLink,
  Eye,
  Loader2,
  Radio,
  RefreshCw,
} from "lucide-react";
import { adminApi, formatCount } from "../api.ts";
import { formatBytes, formatDateTime, formatDurationMs, providerStatusTone } from "../format.ts";
import { useI18n, useSay } from "../i18n.ts";
import type { MonitoringOverview, ProviderReport } from "../types.ts";
import {
  Button,
  Dialog,
  MetricCard,
  Notice,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  SimpleSvgChart,
  Tag,
} from "../ui.tsx";
import { savedText, serverSentence, serverWord } from "../serverTexts.ts";

export function MonitoringPage() {
  const { locale, copy } = useI18n();
  const say = useSay();
  const text = copy.monitoring;
  const [data, setData] = useState<MonitoringOverview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inspected, setInspected] = useState<ProviderReport | null>(null);

  const load = useCallback(
    async (forceRefresh = false) => {
      setBusy(true);
      setError(null);
      try {
        const result = await adminApi.monitoring(forceRefresh);
        setData(result);
      } catch (failure) {
        setError(
          failure instanceof Error
            ? failure.message
            : say("Could not load monitoring telemetry", "Impossible de charger la supervision"),
        );
      } finally {
        setBusy(false);
      }
    },
    [say],
  );

  useEffect(() => {
    let active = true;
    adminApi.monitoring(false).then(
      (result) => {
        if (active) setData(result);
      },
      (failure: unknown) => {
        if (active) {
          setError(
            failure instanceof Error
              ? failure.message
              : say("Could not load monitoring telemetry", "Impossible de charger la supervision"),
          );
        }
      },
    );
    return () => {
      active = false;
    };
  }, [say]);

  return (
    <div className="grid gap-6">
      <PageHeader
        title={text.title}
        description={text.description}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {data && (
              <span className="text-xs text-ink-muted">
                {text.lastUpdated(formatDateTime(data.generated_at, locale))}
              </span>
            )}
            <Button variant="outline" size="sm" onClick={() => void load(true)} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              {text.refreshLive}
            </Button>
          </div>
        }
      />

      {error && <Notice tone="danger">{error}</Notice>}

      {!data ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-8 animate-spin text-spark-ink" />
        </div>
      ) : (
        <>
          <Panel>
            <PanelHeader title={text.providersTitle} description={text.providersDescription} />
            <PanelBody>
              <div className="grid gap-4 md:grid-cols-2">
                {data.providers.map((provider) => (
                  <article
                    key={provider.provider}
                    className="flex flex-col justify-between rounded-lg border border-line bg-surface-2 p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="font-display text-base font-semibold text-ink">
                            {serverWord(provider.label, locale)}
                          </h3>
                          <p className="font-mono text-[11px] text-ink-faint">
                            {provider.provider} · {formatDateTime(provider.fetched_at, locale)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {provider.latency_ms != null && (
                            <span className="font-mono text-xs text-ink-muted">
                              {text.latencyMs(formatCount(provider.latency_ms, locale))}
                            </span>
                          )}
                          <Tag tone={providerStatusTone(provider.status)}>
                            {copy.providerStatus[provider.status]}
                          </Tag>
                        </div>
                      </div>

                      {provider.highlights.length > 0 && (
                        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-3 text-xs">
                          {provider.highlights.map((item) => (
                            <div key={item.label}>
                              <dt className="text-ink-muted">{serverWord(item.label, locale)}</dt>
                              <dd className="font-mono font-medium text-ink">
                                {serverSentence(item.value, locale)}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )}

                      {provider.error && (
                        <Notice tone="warning" className="mt-3">
                          {serverSentence(provider.error, locale)}
                        </Notice>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                      <a
                        href={provider.console_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-spark-ink hover:underline"
                      >
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                        {copy.common.openConsole}
                      </a>
                      <Button variant="ghost" size="sm" onClick={() => setInspected(provider)}>
                        <Eye />
                        {text.inspectDetails}
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            </PanelBody>
          </Panel>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label={text.runs24hLabel}
              value={formatCount(data.executions.runs_24h, locale)}
              hint={`${text.errors24hLabel}: ${formatCount(data.executions.errors_24h, locale)}`}
            />
            <MetricCard
              label={text.p50Label}
              value={formatDurationMs(data.executions.p50_duration_ms_24h, locale)}
              hint={`${text.p95Label}: ${formatDurationMs(data.executions.p95_duration_ms_24h, locale)}`}
            />
            <MetricCard
              label={text.pingLabel}
              value={formatDurationMs(data.database.ping_ms, locale)}
              hint={`${text.cacheHitLabel}: ${data.database.cache_hit_pct.toFixed(1)}%`}
            />
            <MetricCard
              label={text.sessionsLabel}
              value={formatCount(data.runtime.gateway_sessions, locale)}
              hint={`${text.botsTitle}: ${formatCount(data.bots.online, locale)}/${formatCount(data.bots.total, locale)}`}
            />
          </div>

          <Panel>
            <PanelHeader
              title={
                <span className="flex items-center gap-2">
                  <Activity className="size-4 text-spark-ink" aria-hidden="true" />
                  {text.executionsTitle}
                </span>
              }
            />
            <PanelBody>
              <SimpleSvgChart
                title={text.executionsTitle}
                summary={text.chartSummary(
                  formatCount(data.executions.runs_24h, locale),
                  formatCount(data.executions.errors_24h, locale),
                )}
                points={data.executions.hourly.map((pt) => ({
                  label: pt.hour,
                  value: pt.runs,
                  secondary: pt.errors,
                }))}
                valueLabel={text.runsSeriesLabel}
                secondaryLabel={text.errorsSeriesLabel}
                tableLabel={copy.common.toggleDataTable}
                formatValue={(v) => formatCount(v, locale)}
              />
            </PanelBody>
          </Panel>

          <div className="grid gap-6 lg:grid-cols-3">
            <Panel>
              <PanelHeader
                title={
                  <span className="flex items-center gap-2">
                    <Cpu className="size-4 text-ink-muted" aria-hidden="true" />
                    {text.serverTitle}
                  </span>
                }
              />
              <PanelBody>
                <dl className="grid gap-2.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">{text.releaseLabel}</dt>
                    <dd className="font-mono font-medium">{data.server.release}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">{text.listenLabel}</dt>
                    <dd className="font-mono">
                      {data.server.admin_host}:{data.server.admin_port ?? "—"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">{text.rssLabel}</dt>
                    <dd className="font-mono">
                      {formatBytes(data.server.process_rss_bytes, locale)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">PID</dt>
                    <dd className="font-mono">{data.server.process_pid}</dd>
                  </div>
                </dl>
              </PanelBody>
            </Panel>

            <Panel>
              <PanelHeader
                title={
                  <span className="flex items-center gap-2">
                    <Database className="size-4 text-ink-muted" aria-hidden="true" />
                    {text.databaseTitle}
                  </span>
                }
              />
              <PanelBody>
                <dl className="grid gap-2.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">{text.dbSizeLabel}</dt>
                    <dd className="font-mono">
                      {formatBytes(data.database.db_size_bytes, locale)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">{text.poolLabel}</dt>
                    <dd className="font-mono">
                      {data.database.pool_idle} / {data.database.pool_size}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">{say("Active queries", "Requêtes actives")}</dt>
                    <dd className="font-mono">{data.database.active_connections}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">{text.cacheHitLabel}</dt>
                    <dd className="font-mono">{data.database.cache_hit_pct.toFixed(2)}%</dd>
                  </div>
                </dl>
              </PanelBody>
            </Panel>

            <Panel>
              <PanelHeader
                title={
                  <span className="flex items-center gap-2">
                    <Radio className="size-4 text-ink-muted" aria-hidden="true" />
                    {text.runtimeTitle}
                  </span>
                }
              />
              <PanelBody>
                <dl className="grid gap-2.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">{text.sessionsLabel}</dt>
                    <dd className="font-mono">
                      {formatCount(data.runtime.gateway_sessions, locale)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">{text.heldLabel}</dt>
                    <dd className="font-mono">{formatCount(data.runtime.gateway_held, locale)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">{text.overLimitLabel}</dt>
                    <dd className="font-mono">
                      {formatCount(data.runtime.gateway_over_server_limit, locale)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">
                      {say("HTTP verified / Error / Suspended", "HTTP vérifié / Erreur / Suspendu")}
                    </dt>
                    <dd className="font-mono">
                      {data.bots.verified_http} / {data.bots.error} / {data.bots.suspended}
                    </dd>
                  </div>
                </dl>
              </PanelBody>
            </Panel>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel>
              <PanelHeader title={text.topErrorsTitle} />
              <PanelBody>
                {data.executions.top_errors_24h.length === 0 ? (
                  <p className="text-xs text-ink-muted">{text.noErrors}</p>
                ) : (
                  <div
                    tabIndex={0}
                    role="region"
                    aria-label={text.topErrorsTitle}
                    className="overflow-x-auto"
                  >
                    <table className="w-full text-left text-xs">
                      <thead className="text-ink-muted">
                        <tr>
                          <th scope="col" className="py-1.5 font-medium">
                            {text.errorBotCol}
                          </th>
                          <th scope="col" className="py-1.5 font-medium">
                            {text.errorMsgCol}
                          </th>
                          <th scope="col" className="py-1.5 text-right font-medium">
                            {text.errorCountCol}
                          </th>
                          <th scope="col" className="py-1.5 text-right font-medium">
                            {text.errorLastCol}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.executions.top_errors_24h.map((err, idx) => (
                          <tr key={`${err.bot_name}-${idx}`} className="border-t border-line">
                            <th scope="row" className="py-2 font-medium whitespace-nowrap">
                              {err.bot_name}
                            </th>
                            <td className="max-w-[240px] truncate py-2 font-mono text-danger">
                              {savedText(err.error, err.error_fr, locale)}
                            </td>
                            <td className="py-2 text-right tabular-nums">
                              {formatCount(err.count, locale)}
                            </td>
                            <td className="py-2 text-right whitespace-nowrap text-ink-muted">
                              {formatDateTime(err.last_seen, locale)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PanelBody>
            </Panel>

            <Panel>
              <PanelHeader title={text.tablesTitle} />
              <PanelBody>
                <div
                  tabIndex={0}
                  role="region"
                  aria-label={text.tablesTitle}
                  className="overflow-x-auto"
                >
                  <table className="w-full text-left text-xs">
                    <thead className="text-ink-muted">
                      <tr>
                        <th scope="col" className="py-1.5 font-medium">
                          {text.tableNameCol}
                        </th>
                        <th scope="col" className="py-1.5 text-right font-medium">
                          {text.tableRowsCol}
                        </th>
                        <th scope="col" className="py-1.5 text-right font-medium">
                          {text.tableSizeCol}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.database.tables.map((tbl) => (
                        <tr key={tbl.name} className="border-t border-line">
                          <th scope="row" className="py-2 font-mono font-medium">
                            {tbl.name}
                          </th>
                          <td className="py-2 text-right tabular-nums">
                            {formatCount(tbl.row_estimate, locale)}
                          </td>
                          <td className="py-2 text-right tabular-nums">
                            {formatBytes(tbl.total_bytes, locale)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PanelBody>
            </Panel>
          </div>
        </>
      )}

      <Dialog
        open={Boolean(inspected)}
        onClose={() => setInspected(null)}
        title={inspected ? `${serverWord(inspected.label, locale)} (${inspected.provider})` : ""}
        description={
          inspected
            ? `${copy.providerStatus[inspected.status]} · ${formatDateTime(inspected.fetched_at, locale)}`
            : undefined
        }
        closeLabel={copy.common.close}
      >
        {inspected && (
          <div className="space-y-4">
            <pre className="max-h-96 overflow-auto rounded-lg border border-line bg-surface-0 p-3 font-mono text-[11px] leading-relaxed text-ink">
              {JSON.stringify(inspected.details, null, 2)}
            </pre>
            <div className="flex justify-end gap-2">
              <a
                href={inspected.console_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-spark-ink hover:underline"
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
                {copy.common.openConsole}
              </a>
              <Button variant="outline" size="sm" onClick={() => setInspected(null)}>
                {copy.common.close}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
