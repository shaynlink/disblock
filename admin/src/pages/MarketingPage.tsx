import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Gift,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  TrendingUp,
} from "lucide-react";
import { adminApi, formatCount } from "../api.ts";
import { formatDateTime, formatEuros, formatShortDate } from "../format.ts";
import { useI18n, useSay } from "../i18n.ts";
import type {
  AdminReferralRow,
  AttributionRow,
  CapacityUpdateRequest,
  CreateCampaignRequest,
  MarketingOverview,
  SortDirection,
  TemplateAdoptionRow,
} from "../types.ts";
import {
  Button,
  Dialog,
  Input,
  MetricCard,
  Notice,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  Segmented,
  SimpleSvgChart,
  type SortableColumn,
  SortableTable,
  Tag,
  Textarea,
} from "../ui.tsx";
import { serverWord } from "../serverTexts.ts";

type AttrSortKey = "source" | "users" | "paying_users" | "estimated_mrr_cents";
type TplSortKey = "template" | "bots" | "online_or_verified" | "paid_bots";

const EMPTY_CAMPAIGN: CreateCampaignRequest = {
  slug: "",
  name: "",
  channel: "",
  utm_source: "",
  utm_medium: "",
  utm_campaign: "",
  target_path: "/",
  promo_code: null,
  bonus_credits_cents: 500,
  budget_cents: 0,
  notes: "",
  discount_percent_off: null,
};

function sortList<T>(
  list: readonly T[],
  dir: SortDirection,
  pick: (row: T) => string | number,
): T[] {
  return [...list].sort((a, b) => {
    const av = pick(a);
    const bv = pick(b);
    const cmp =
      typeof av === "number" && typeof bv === "number"
        ? av - bv
        : String(av).localeCompare(String(bv));
    return dir === "asc" ? cmp : -cmp;
  });
}

export function MarketingPage({ onOpenUser }: { onOpenUser: (id: string) => void }) {
  const { locale, copy } = useI18n();
  const say = useSay();
  const text = copy.marketing;

  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const [data, setData] = useState<MarketingOverview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "positive" | "danger"; message: string } | null>(
    null,
  );
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  const [attrSort, setAttrSort] = useState<{ key: AttrSortKey; dir: SortDirection }>({
    key: "users",
    dir: "desc",
  });
  const [tplSort, setTplSort] = useState<{ key: TplSortKey; dir: SortDirection }>({
    key: "bots",
    dir: "desc",
  });

  const [newOpen, setNewOpen] = useState(false);
  const [form, setForm] = useState<CreateCampaignRequest>(EMPTY_CAMPAIGN);

  const [rejectTarget, setRejectTarget] = useState<AdminReferralRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const [capForm, setCapForm] = useState<CapacityUpdateRequest | null>(null);

  const load = useCallback(async () => {
    setBusy("load");
    try {
      const overview = await adminApi.marketing(Number(days));
      setData(overview);
      setCapForm({
        monthly_infra_cost_cents: overview.capacity.monthly_infra_cost_cents,
        free_bot_monthly_cost_cents: overview.capacity.free_bot_monthly_cost_cents,
        target_gross_margin_pct: overview.capacity.target_gross_margin_pct,
      });
    } catch (failure) {
      setNotice({
        tone: "danger",
        message:
          failure instanceof Error
            ? failure.message
            : say("Could not load marketing overview", "Impossible de charger le marketing"),
      });
    } finally {
      setBusy(null);
    }
  }, [days, say]);

  useEffect(() => {
    let active = true;
    adminApi.marketing(Number(days)).then(
      (overview) => {
        if (!active) return;
        setData(overview);
        setCapForm({
          monthly_infra_cost_cents: overview.capacity.monthly_infra_cost_cents,
          free_bot_monthly_cost_cents: overview.capacity.free_bot_monthly_cost_cents,
          target_gross_margin_pct: overview.capacity.target_gross_margin_pct,
        });
      },
      (failure: unknown) => {
        if (active) {
          setNotice({
            tone: "danger",
            message:
              failure instanceof Error
                ? failure.message
                : say("Could not load marketing overview", "Impossible de charger le marketing"),
          });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [days, say]);

  const sortedAttribution = useMemo(() => {
    if (!data) return [];
    const pickers: Record<AttrSortKey, (r: AttributionRow) => string | number> = {
      source: (r) => `${r.source}:${r.campaign}`,
      users: (r) => r.users,
      paying_users: (r) => r.paying_users,
      estimated_mrr_cents: (r) => r.estimated_mrr_cents,
    };
    return sortList(data.attribution, attrSort.dir, pickers[attrSort.key]);
  }, [data, attrSort]);

  const sortedTemplates = useMemo(() => {
    if (!data) return [];
    const pickers: Record<TplSortKey, (r: TemplateAdoptionRow) => string | number> = {
      template: (r) => r.template,
      bots: (r) => r.bots,
      online_or_verified: (r) => r.online_or_verified,
      paid_bots: (r) => r.paid_bots,
    };
    return sortList(data.templates, tplSort.dir, pickers[tplSort.key]);
  }, [data, tplSort]);

  const simulatedCap = useMemo(() => {
    if (!data || !capForm) return null;
    const mrr = data.capacity.estimated_mrr_cents;
    const keepPct = Math.max(5, Math.min(100, 100 - capForm.target_gross_margin_pct));
    const allowableCost = Math.floor((mrr * keepPct) / 100);
    const freeBudget = Math.max(0, allowableCost - capForm.monthly_infra_cost_cents);
    const recCap =
      capForm.free_bot_monthly_cost_cents > 0
        ? Math.floor(freeBudget / capForm.free_bot_monthly_cost_cents)
        : data.capacity.max_active_free_bots;
    const netMargin =
      mrr -
      capForm.monthly_infra_cost_cents -
      data.capacity.active_free_bots * capForm.free_bot_monthly_cost_cents;
    return { recCap, netMargin };
  }, [data, capForm]);

  const copyTrackingUrl = async (slug: string, trackingUrl: string) => {
    try {
      await navigator.clipboard.writeText(trackingUrl);
      setCopiedSlug(slug);
      window.setTimeout(() => setCopiedSlug(null), 2000);
    } catch {
      // Ignore clipboard access denial.
    }
  };

  const createCampaign = async (event: FormEvent) => {
    event.preventDefault();
    setBusy("create-campaign");
    setNotice(null);
    try {
      await adminApi.createCampaign({
        ...form,
        promo_code: form.promo_code?.trim() ? form.promo_code.trim().toUpperCase() : null,
      });
      setNewOpen(false);
      setForm(EMPTY_CAMPAIGN);
      setNotice({ tone: "positive", message: copy.common.saved });
      await load();
    } catch (failure) {
      setNotice({
        tone: "danger",
        message:
          failure instanceof Error
            ? failure.message
            : say("Could not create campaign", "Impossible de créer la campagne"),
      });
    } finally {
      setBusy(null);
    }
  };

  const toggleCampaign = async (id: string, nextActive: boolean) => {
    setBusy(id);
    try {
      await adminApi.updateCampaign(id, { active: nextActive });
      await load();
    } catch (failure) {
      setNotice({
        tone: "danger",
        message:
          failure instanceof Error
            ? failure.message
            : say("Could not update campaign", "Impossible de modifier la campagne"),
      });
    } finally {
      setBusy(null);
    }
  };

  const saveCapacity = async (event: FormEvent) => {
    event.preventDefault();
    if (!capForm) return;
    setBusy("capacity");
    setNotice(null);
    try {
      await adminApi.updateCapacity(capForm);
      setNotice({ tone: "positive", message: copy.common.saved });
      await load();
    } catch (failure) {
      setNotice({
        tone: "danger",
        message:
          failure instanceof Error
            ? failure.message
            : say("Could not save unit economics", "Impossible d'enregistrer les coûts unitaires"),
      });
    } finally {
      setBusy(null);
    }
  };

  const handleReferralAction = async (
    id: string,
    action: "approve" | "reject",
    reason?: string,
  ) => {
    setBusy(id);
    setNotice(null);
    try {
      await adminApi.reviewReferral(id, action, reason);
      setRejectTarget(null);
      setRejectReason("");
      await load();
    } catch (failure) {
      setNotice({
        tone: "danger",
        message:
          failure instanceof Error
            ? failure.message
            : say("Could not update referral", "Impossible de modifier le parrainage"),
      });
    } finally {
      setBusy(null);
    }
  };

  const attrColumns: SortableColumn<AttributionRow, AttrSortKey>[] = [
    {
      key: "source",
      label: `${text.attrSourceCol} / ${text.attrCampaignCol}`,
      render: (r) => (
        <div>
          <span className="font-mono font-medium">{r.source}</span>
          <span className="ml-2 text-xs text-ink-muted">{r.campaign}</span>
        </div>
      ),
    },
    {
      key: "users",
      label: text.attrUsersCol,
      align: "right",
      render: (r) => `${formatCount(r.users, locale)} (${formatCount(r.bots, locale)} bots)`,
    },
    {
      key: "paying_users",
      label: text.attrPayingCol,
      align: "right",
      render: (r) => formatCount(r.paying_users, locale),
    },
    {
      key: "estimated_mrr_cents",
      label: text.attrMrrCol,
      align: "right",
      render: (r) => formatEuros(r.estimated_mrr_cents, locale),
    },
  ];

  const tplColumns: SortableColumn<TemplateAdoptionRow, TplSortKey>[] = [
    {
      key: "template",
      label: text.tplNameCol,
      render: (r) => <span className="font-mono">{r.template}</span>,
    },
    {
      key: "bots",
      label: text.tplBotsCol,
      align: "right",
      render: (r) => formatCount(r.bots, locale),
    },
    {
      key: "online_or_verified",
      label: text.tplVerifiedCol,
      align: "right",
      render: (r) => formatCount(r.online_or_verified, locale),
    },
    {
      key: "paid_bots",
      label: text.tplPaidCol,
      align: "right",
      render: (r) => formatCount(r.paid_bots, locale),
    },
  ];

  return (
    <div className="grid gap-6">
      <PageHeader
        title={text.title}
        description={text.description}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<"7" | "30" | "90">
              label={text.windowLabel}
              value={days}
              onChange={setDays}
              options={[
                { value: "7", label: text.windowDays(7) },
                { value: "30", label: text.windowDays(30) },
                { value: "90", label: text.windowDays(90) },
              ]}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => void load()}
              disabled={busy === "load"}
            >
              {busy === "load" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              {copy.shell.refresh}
            </Button>
          </div>
        }
      />

      {notice && <Notice tone={notice.tone}>{notice.message}</Notice>}

      {!data ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-8 animate-spin text-spark-ink" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label={text.kpiMrr}
              value={formatEuros(data.revenue.estimated_mrr_cents, locale)}
              hint={text.kpiArrHint(formatEuros(data.revenue.estimated_arr_cents, locale))}
            />
            <MetricCard
              label={text.kpiTopUpsPeriod}
              value={formatEuros(data.revenue.top_ups_period_cents, locale)}
              hint={text.kpiAllTimeTopUps(formatEuros(data.revenue.top_ups_all_time_cents, locale))}
            />
            <MetricCard
              label={text.kpiWallets}
              value={formatEuros(data.revenue.outstanding_wallet_cents, locale)}
              hint={text.kpiSpentCredits(
                formatEuros(data.revenue.credits_spent_period_cents, locale),
              )}
            />
            <MetricCard
              label="PostHog"
              value={
                data.posthog.query_enabled ? formatCount(data.posthog.visitors_period, locale) : "—"
              }
              hint={
                data.posthog.query_enabled
                  ? text.kpiVisitors(
                      formatCount(data.posthog.visitors_period, locale),
                      formatCount(data.posthog.pageviews_period, locale),
                    )
                  : text.posthogUnconfigured
              }
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel>
              <PanelHeader title={text.funnelTitle} description={text.funnelDescription} />
              <PanelBody className="space-y-3">
                {[
                  {
                    key: "all",
                    label: text.funnelStages.signedUpAll,
                    val: data.funnel.signed_up_all,
                  },
                  {
                    key: "period",
                    label: text.funnelStages.signedUpPeriod,
                    val: data.funnel.signed_up_period,
                  },
                  { key: "admitted", label: text.funnelStages.admitted, val: data.funnel.admitted },
                  {
                    key: "bot",
                    label: text.funnelStages.createdBot,
                    val: data.funnel.created_bot,
                  },
                  {
                    key: "saved",
                    label: text.funnelStages.savedProgram,
                    val: data.funnel.saved_program,
                  },
                  {
                    key: "verified",
                    label: text.funnelStages.verifiedOnline,
                    val: data.funnel.verified_or_online,
                  },
                  { key: "paying", label: text.funnelStages.paying, val: data.funnel.paying },
                ].map((stage) => {
                  const base = Math.max(1, data.funnel.signed_up_all);
                  const pct = Math.min(100, Math.round((stage.val / base) * 100));
                  return (
                    <div key={stage.key} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-ink">{stage.label}</span>
                        <span className="font-mono text-ink-muted tabular-nums">
                          {formatCount(stage.val, locale)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                        <div
                          className="h-full rounded-full bg-spark"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </PanelBody>
            </Panel>

            <Panel>
              <PanelHeader
                title={
                  <span className="flex items-center gap-2">
                    <TrendingUp className="size-4 text-spark-ink" aria-hidden="true" />
                    {text.dailyChartTitle}
                  </span>
                }
              />
              <PanelBody>
                <SimpleSvgChart
                  title={text.dailyChartTitle}
                  summary={text.dailyChartSummary(
                    formatCount(
                      data.daily_series.reduce((s, d) => s + d.signups, 0),
                      locale,
                    ),
                    formatCount(
                      data.daily_series.reduce((s, d) => s + d.bots_created, 0),
                      locale,
                    ),
                  )}
                  points={data.daily_series.map((d) => ({
                    label: formatShortDate(d.date, locale),
                    value: d.signups,
                    secondary: d.bots_created,
                  }))}
                  valueLabel={text.dailySignupsCol}
                  secondaryLabel={text.dailyBotsCol}
                  tableLabel={copy.common.toggleDataTable}
                  formatValue={(v) => formatCount(v, locale)}
                />
              </PanelBody>
            </Panel>
          </div>

          <Panel>
            <PanelHeader
              title={text.posthogTitle}
              description={text.posthogDescription}
              action={
                data.posthog.app_url && (
                  <a
                    href={data.posthog.app_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-spark-ink hover:underline"
                  >
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                    {copy.common.openConsole}
                  </a>
                )
              }
            />
            <PanelBody className="space-y-4">
              {!data.posthog.query_enabled ? (
                <Notice tone="info">{data.posthog.error ?? text.posthogUnconfigured}</Notice>
              ) : (
                <div className="grid gap-6 md:grid-cols-3">
                  <div>
                    <h3 className="mb-2 text-xs font-semibold text-ink-muted">
                      {text.posthogTopPages}
                    </h3>
                    <ul className="space-y-1.5 text-xs">
                      {data.posthog.top_pages.map((item) => (
                        <li key={item.name} className="flex justify-between gap-2">
                          <span className="truncate font-mono">{item.name}</span>
                          <span className="tabular-nums text-ink-muted">
                            {formatCount(item.count, locale)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="mb-2 text-xs font-semibold text-ink-muted">
                      {text.posthogReferrers}
                    </h3>
                    <ul className="space-y-1.5 text-xs">
                      {data.posthog.top_referrers.map((item) => (
                        <li key={item.name} className="flex justify-between gap-2">
                          <span className="truncate font-mono">{item.name}</span>
                          <span className="tabular-nums text-ink-muted">
                            {formatCount(item.count, locale)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="mb-2 text-xs font-semibold text-ink-muted">
                      {text.posthogEvents}
                    </h3>
                    <ul className="space-y-1.5 text-xs">
                      {data.posthog.funnel_events.map((item) => (
                        <li key={item.name} className="flex justify-between gap-2">
                          <span className="truncate font-mono">{item.name}</span>
                          <span className="tabular-nums text-ink-muted">
                            {formatCount(item.count, locale)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </PanelBody>
          </Panel>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel>
              <PanelHeader title={text.attributionTitle} />
              <PanelBody>
                <SortableTable
                  caption={text.attributionTitle}
                  columns={attrColumns}
                  rows={sortedAttribution}
                  rowKey={(r) => `${r.source}:${r.campaign}`}
                  sortKey={attrSort.key}
                  sortDir={attrSort.dir}
                  onSort={(key) =>
                    setAttrSort((cur) => ({
                      key,
                      dir: cur.key === key && cur.dir === "desc" ? "asc" : "desc",
                    }))
                  }
                  sortAnnounce={copy.common.sortAnnounce}
                  empty={<p className="text-xs text-ink-muted">{text.attributionEmpty}</p>}
                />
              </PanelBody>
            </Panel>

            <Panel>
              <PanelHeader title={text.templatesTitle} />
              <PanelBody>
                <SortableTable
                  caption={text.templatesTitle}
                  columns={tplColumns}
                  rows={sortedTemplates}
                  rowKey={(r) => r.template}
                  sortKey={tplSort.key}
                  sortDir={tplSort.dir}
                  onSort={(key) =>
                    setTplSort((cur) => ({
                      key,
                      dir: cur.key === key && cur.dir === "desc" ? "asc" : "desc",
                    }))
                  }
                  sortAnnounce={copy.common.sortAnnounce}
                  empty={<p className="text-xs text-ink-muted">{text.templatesEmpty}</p>}
                />
              </PanelBody>
            </Panel>
          </div>

          <Panel>
            <PanelHeader
              title={text.campaignsTitle}
              description={text.campaignsDescription}
              action={
                <Button size="sm" onClick={() => setNewOpen(true)}>
                  <Plus />
                  {text.newCampaign}
                </Button>
              }
            />
            <PanelBody>
              {data.campaigns.length === 0 ? (
                <p className="text-xs text-ink-muted">{copy.common.noData}</p>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-label={text.campaignsTitle}
                  className="overflow-x-auto"
                >
                  <table className="w-full text-left text-xs">
                    <thead className="text-ink-muted">
                      <tr>
                        <th scope="col" className="py-1.5 font-medium">
                          {text.campaignName}
                        </th>
                        <th scope="col" className="py-1.5 font-medium">
                          {text.campaignPromoCode}
                        </th>
                        <th scope="col" className="py-1.5 text-right font-medium">
                          {text.campaignStatsCol}
                        </th>
                        <th scope="col" className="py-1.5 text-right font-medium">
                          {text.campaignBudgetCol}
                        </th>
                        <th scope="col" className="py-1.5 text-right font-medium">
                          <span className="sr-only">{text.toggleActive}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.campaigns.map((camp) => (
                        <tr key={camp.id} className="border-t border-line align-middle">
                          <th scope="row" className="py-2 font-medium">
                            <div className="flex items-center gap-2">
                              <span>{camp.name}</span>
                              <Tag tone={camp.active ? "accent" : "outline"}>
                                {camp.active ? text.campaignActive : text.campaignPaused}
                              </Tag>
                            </div>
                            <p className="mt-0.5 font-mono text-[11px] text-ink-faint">
                              {camp.channel} · {camp.slug}
                            </p>
                          </th>
                          <td className="py-2 font-mono">
                            {camp.promo_code ? (
                              <Tag tone="info">
                                {camp.promo_code} (+
                                {formatEuros(camp.bonus_credits_cents, locale)})
                              </Tag>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums">
                            {camp.signups} / {camp.paying_users} / {camp.redemptions}
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums">
                            {formatEuros(camp.budget_cents, locale)} /{" "}
                            {formatEuros(camp.estimated_mrr_cents, locale)}
                          </td>
                          <td className="py-2 text-right whitespace-nowrap">
                            <div className="inline-flex gap-1.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => void copyTrackingUrl(camp.slug, camp.tracking_url)}
                              >
                                {copiedSlug === camp.slug ? <Check /> : <Copy />}
                                {copiedSlug === camp.slug ? copy.common.copied : text.copyLink}
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busy !== null}
                                onClick={() => void toggleCampaign(camp.id, !camp.active)}
                              >
                                {camp.active ? text.campaignPaused : text.campaignActive}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </PanelBody>
          </Panel>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel>
              <PanelHeader
                title={
                  <span className="flex items-center gap-2">
                    <Gift className="size-4 text-spark-ink" aria-hidden="true" />
                    {text.referralsTitle}
                  </span>
                }
                description={text.referralsSummary(
                  formatCount(data.referrals.rewarded_count, locale),
                  formatCount(data.referrals.pending_count, locale),
                  formatEuros(data.referrals.total_rewarded_cents, locale),
                )}
              />
              <PanelBody>
                <p className="mb-3 text-xs text-ink-muted">{text.referralsDescription}</p>
                {data.referrals.recent.length === 0 ? (
                  <p className="text-xs text-ink-muted">{copy.common.noData}</p>
                ) : (
                  <div
                    tabIndex={0}
                    role="region"
                    aria-label={text.referralsTitle}
                    className="overflow-x-auto"
                  >
                    <table className="w-full text-left text-xs">
                      <thead className="text-ink-muted">
                        <tr>
                          <th scope="col" className="py-1.5 font-medium">
                            {text.refReferrerCol}
                          </th>
                          <th scope="col" className="py-1.5 font-medium">
                            {text.refReferredCol}
                          </th>
                          <th scope="col" className="py-1.5 font-medium">
                            {text.refStatusCol}
                          </th>
                          <th scope="col" className="py-1.5 text-right font-medium">
                            {text.refActionCol}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.referrals.recent.map((refRow) => (
                          <tr key={refRow.id} className="border-t border-line align-middle">
                            <td className="py-2">
                              <button
                                type="button"
                                onClick={() => onOpenUser(refRow.referrer_id)}
                                className="cursor-pointer font-medium text-spark-ink hover:underline"
                              >
                                {refRow.referrer_username}
                              </button>
                            </td>
                            <td className="py-2">
                              <button
                                type="button"
                                onClick={() => onOpenUser(refRow.referred_id)}
                                className="cursor-pointer text-ink hover:underline"
                              >
                                {refRow.referred_username}
                              </button>
                            </td>
                            <td className="py-2">
                              <Tag
                                tone={
                                  refRow.status === "rewarded"
                                    ? "accent"
                                    : refRow.status === "rejected"
                                      ? "danger"
                                      : "warning"
                                }
                              >
                                {serverWord(refRow.status, locale)}
                              </Tag>
                              {refRow.rewarded_at && (
                                <span className="ml-1.5 text-[11px] text-ink-faint">
                                  {formatDateTime(refRow.rewarded_at, locale)}
                                </span>
                              )}
                            </td>
                            <td className="py-2 text-right whitespace-nowrap">
                              {refRow.status === "pending" ? (
                                <div className="inline-flex gap-1.5">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={busy !== null}
                                    onClick={() => void handleReferralAction(refRow.id, "approve")}
                                  >
                                    {text.approve}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={busy !== null}
                                    onClick={() => {
                                      setRejectTarget(refRow);
                                      setRejectReason("");
                                    }}
                                  >
                                    {text.reject}
                                  </Button>
                                </div>
                              ) : (
                                <span className="font-mono text-ink-muted">
                                  {formatEuros(refRow.reward_cents, locale)}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PanelBody>
            </Panel>

            {capForm && (
              <Panel>
                <PanelHeader title={text.capacityTitle} description={text.capacityDescription} />
                <PanelBody>
                  <form onSubmit={(e) => void saveCapacity(e)} className="grid gap-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="grid gap-1">
                        <label htmlFor="cap-infra" className="text-xs font-medium">
                          {text.monthlyInfraCents}
                        </label>
                        <Input
                          id="cap-infra"
                          type="number"
                          min={0}
                          value={capForm.monthly_infra_cost_cents}
                          onChange={(e) =>
                            setCapForm((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    monthly_infra_cost_cents: Number(e.target.value) || 0,
                                  }
                                : prev,
                            )
                          }
                        />
                      </div>
                      <div className="grid gap-1">
                        <label htmlFor="cap-free-cost" className="text-xs font-medium">
                          {text.freeBotCostCents}
                        </label>
                        <Input
                          id="cap-free-cost"
                          type="number"
                          min={0}
                          value={capForm.free_bot_monthly_cost_cents}
                          onChange={(e) =>
                            setCapForm((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    free_bot_monthly_cost_cents: Number(e.target.value) || 0,
                                  }
                                : prev,
                            )
                          }
                        />
                      </div>
                      <div className="grid gap-1">
                        <label htmlFor="cap-margin" className="text-xs font-medium">
                          {text.targetMarginPct}
                        </label>
                        <Input
                          id="cap-margin"
                          type="number"
                          min={5}
                          max={95}
                          value={capForm.target_gross_margin_pct}
                          onChange={(e) =>
                            setCapForm((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    target_gross_margin_pct: Number(e.target.value) || 50,
                                  }
                                : prev,
                            )
                          }
                        />
                      </div>
                    </div>

                    {simulatedCap && (
                      <div className="grid gap-3 rounded-lg border border-line bg-surface-2 p-3 sm:grid-cols-2">
                        <div>
                          <p className="text-xs text-ink-muted">{text.recommendedCapLabel}</p>
                          <p className="font-display text-xl font-bold text-spark-ink tabular-nums">
                            {formatCount(simulatedCap.recCap, locale)}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-ink-muted">{text.netMarginLabel}</p>
                          <p
                            className={`font-display text-xl font-bold tabular-nums ${simulatedCap.netMargin < 0 ? "text-danger" : "text-ink"}`}
                          >
                            {formatEuros(simulatedCap.netMargin, locale, true)}
                          </p>
                        </div>
                      </div>
                    )}

                    <div>
                      <Button type="submit" disabled={busy !== null}>
                        {busy === "capacity" ? <Loader2 className="animate-spin" /> : <Save />}
                        {text.saveCapacity}
                      </Button>
                    </div>
                  </form>
                </PanelBody>
              </Panel>
            )}
          </div>
        </>
      )}

      <Dialog
        open={newOpen}
        onClose={() => !busy && setNewOpen(false)}
        title={text.createCampaignTitle}
        closeLabel={copy.common.close}
      >
        <form onSubmit={(e) => void createCampaign(e)} className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1">
              <label htmlFor="camp-slug" className="text-xs font-medium">
                {text.campaignSlug}
              </label>
              <Input
                id="camp-slug"
                required
                value={form.slug}
                onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                placeholder="spring-discord"
              />
            </div>
            <div className="grid gap-1">
              <label htmlFor="camp-channel" className="text-xs font-medium">
                {text.campaignChannel}
              </label>
              <Input
                id="camp-channel"
                required
                value={form.channel}
                onChange={(e) => setForm((f) => ({ ...f, channel: e.target.value }))}
                placeholder="YouTube"
              />
            </div>
          </div>
          <div className="grid gap-1">
            <label htmlFor="camp-name" className="text-xs font-medium">
              {text.campaignName}
            </label>
            <Input
              id="camp-name"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1">
              <label htmlFor="camp-source" className="text-xs font-medium">
                {text.campaignSource}
              </label>
              <Input
                id="camp-source"
                value={form.utm_source}
                onChange={(e) => setForm((f) => ({ ...f, utm_source: e.target.value }))}
              />
            </div>
            <div className="grid gap-1">
              <label htmlFor="camp-medium" className="text-xs font-medium">
                {text.campaignMedium}
              </label>
              <Input
                id="camp-medium"
                value={form.utm_medium}
                onChange={(e) => setForm((f) => ({ ...f, utm_medium: e.target.value }))}
              />
            </div>
            <div className="grid gap-1">
              <label htmlFor="camp-utm" className="text-xs font-medium">
                {text.campaignUtmCampaign}
              </label>
              <Input
                id="camp-utm"
                value={form.utm_campaign}
                onChange={(e) => setForm((f) => ({ ...f, utm_campaign: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1">
              <label htmlFor="camp-path" className="text-xs font-medium">
                {text.campaignTargetPath}
              </label>
              <Input
                id="camp-path"
                value={form.target_path}
                onChange={(e) => setForm((f) => ({ ...f, target_path: e.target.value }))}
              />
            </div>
            <div className="grid gap-1">
              <label htmlFor="camp-promo" className="text-xs font-medium">
                {text.campaignPromoCode}
              </label>
              <Input
                id="camp-promo"
                value={form.promo_code ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, promo_code: e.target.value || null }))}
                className="font-mono uppercase"
              />
            </div>
            <div className="grid gap-1">
              <label htmlFor="camp-bonus" className="text-xs font-medium">
                {text.campaignBonusCents}
              </label>
              <Input
                id="camp-bonus"
                type="number"
                min={0}
                value={form.bonus_credits_cents}
                onChange={(e) =>
                  setForm((f) => ({ ...f, bonus_credits_cents: Number(e.target.value) || 0 }))
                }
              />
            </div>
          </div>
          <div className="grid gap-1">
            <label htmlFor="camp-notes" className="text-xs font-medium">
              {text.campaignNotes}
            </label>
            <Textarea
              id="camp-notes"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setNewOpen(false)}>
              {copy.common.cancel}
            </Button>
            <Button type="submit" disabled={busy !== null}>
              {busy === "create-campaign" && <Loader2 className="animate-spin" />}
              {copy.common.save}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(rejectTarget)}
        onClose={() => !busy && setRejectTarget(null)}
        title={rejectTarget ? `${text.reject} · ${rejectTarget.referrer_username}` : text.reject}
        closeLabel={copy.common.close}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (rejectTarget) {
              void handleReferralAction(
                rejectTarget.id,
                "reject",
                rejectReason.trim() || undefined,
              );
            }
          }}
          className="grid gap-4"
        >
          <div className="grid gap-1.5">
            <label htmlFor="reject-reason-input" className="text-xs font-medium">
              {text.rejectReasonLabel}
            </label>
            <Input
              id="reject-reason-input"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectTarget(null)}>
              {copy.common.cancel}
            </Button>
            <Button type="submit" variant="destructive" disabled={busy !== null}>
              {text.reject}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
