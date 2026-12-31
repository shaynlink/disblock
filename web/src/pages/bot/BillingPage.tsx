import { useEffect, useState } from "react";
import { Check, CreditCard, ExternalLink, Loader2, Sparkles, Wallet } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import {
  api,
  type BillingInterval,
  type BillingStatus,
  type Plan,
  type PlanOffer,
} from "../../api.ts";
import {
  Button,
  Notice,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  Segmented,
} from "../../components/ui.tsx";
import { Tag } from "../../components/Tag.tsx";
import { formatCount, formatEuros, planFeatures } from "../../lib/plan.ts";
import { appButtonClass, cn } from "../../lib/styles.ts";
import { trackEvent } from "../../lib/analytics.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { useSay } from "../../lib/useSay.ts";
import { useBot } from "./context.ts";
import { CreditCapPanel } from "./CreditCapPanel.tsx";

type Busy = { kind: "checkout"; plan: Plan } | { kind: "portal" } | null;

export function BillingPage() {
  const { locale, copy } = useI18n();
  const say = useSay();
  const { bot } = useBot();
  const [searchParams] = useSearchParams();
  const returned = searchParams.get("billing");
  const [plans, setPlans] = useState<PlanOffer[] | null>(null);
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [interval, setBillingInterval] = useState<BillingInterval>("year");

  useEffect(() => {
    let active = true;
    Promise.all([api.plans(), api.billingStatus(bot.id)])
      .then(([catalog, status]) => {
        if (active) {
          setPlans(catalog);
          setBilling(status);
        }
      })
      .catch((failure: unknown) => {
        if (active) {
          setError(
            failure instanceof Error
              ? failure.message
              : say("Could not load billing", "Impossible de charger la facturation"),
          );
        }
      });
    return () => {
      active = false;
    };
  }, [bot.id, say]);

  const redirect = async (next: NonNullable<Busy>) => {
    setBusy(next);
    setError(null);
    if (next.kind === "checkout") {
      trackEvent("checkout_clicked", { bot_id: bot.id, plan: next.plan, interval });
    }
    try {
      const result =
        next.kind === "checkout"
          ? await api.checkout(bot.id, next.plan, interval)
          : await api.billingPortal();
      window.location.assign(result.url);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not open billing", "Impossible d'ouvrir la facturation"),
      );
      setBusy(null);
    }
  };

  if (!billing || !plans) {
    return error ? (
      <Notice tone="danger">{error}</Notice>
    ) : (
      <div className="flex justify-center py-12">
        <Loader2 className="size-8 animate-spin text-spark-ink" />
      </div>
    );
  }

  const paid = billing.plan !== "free";
  const count = (value: number) => formatCount(value, locale);
  const runLimit = billing.limits.monthly_executions + billing.extra_executions;
  const usedShare = Math.min(1, billing.executions_this_month / Math.max(1, runLimit));
  const servers = billing.approximate_guild_count;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={copy.botPages.billing.title}
        description={copy.botPages.billing.description}
      />
      {returned === "success" && <Notice tone="positive">{copy.billing.checkoutSuccess}</Notice>}
      {returned === "cancelled" && <Notice>{copy.billing.checkoutCancelled}</Notice>}

      <Panel className={paid ? "border-spark-edge" : undefined}>
        <PanelHeader
          title={
            <span className="flex items-center gap-2">
              {paid ? (
                <Sparkles className="size-4 text-spark-ink" />
              ) : (
                <CreditCard className="size-4 text-ink-muted" />
              )}
              {copy.plans.names[billing.plan]}
              <Tag tone={paid ? "accent" : "neutral"}>
                {paid ? copy.billing.active : copy.billing.currentPlan}
              </Tag>
            </span>
          }
          description={
            billing.plan_set_by_admin
              ? copy.billing.planSetByTeam
              : paid
                ? copy.billing.paidDescription
                : copy.billing.freeDescription
          }
          action={
            billing.status && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void redirect({ kind: "portal" })}
                disabled={busy !== null}
              >
                {busy?.kind === "portal" ? <Loader2 className="animate-spin" /> : <ExternalLink />}
                {copy.billing.manageSub}
              </Button>
            )
          }
        />
        <PanelBody className="space-y-4">
          {billing.cancel_at_period_end && !billing.plan_set_by_admin && (
            <Notice tone="warning">{copy.billing.cancelNotice}</Notice>
          )}
          {billing.status === "past_due" && <Notice tone="danger">{copy.billing.pastDue}</Notice>}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-ink-muted">{copy.billing.usageTitle}</p>
              <p className="mt-1 text-sm font-medium tabular-nums">
                {copy.billing.runsUsed(count(billing.executions_this_month), count(runLimit))}
              </p>
              <div
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={runLimit}
                aria-valuenow={billing.executions_this_month}
              >
                <div
                  className={cn("h-full rounded-full", usedShare >= 1 ? "bg-danger" : "bg-spark")}
                  style={{ width: `${usedShare * 100}%` }}
                />
              </div>
              {billing.extra_executions > 0 && (
                <p className="mt-1 text-xs text-ink-muted">
                  {copy.billing.extraRuns(count(billing.extra_executions))}
                </p>
              )}
            </div>
            <div>
              <p className="text-xs font-medium text-ink-muted">{copy.billing.serversTitle}</p>
              <p className="mt-1 text-sm font-medium tabular-nums">
                {servers == null
                  ? copy.billing.serversUnknown
                  : billing.limits.max_guilds == null
                    ? copy.billing.serversUnlimited(count(servers))
                    : copy.billing.servers(count(servers), count(billing.limits.max_guilds))}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-surface-2 px-3 py-2.5 text-xs text-ink-muted">
            <span>{copy.billing.creditsHint}</span>
            <Link to="/account/billing" className={appButtonClass("outline", "sm")}>
              <Wallet />
              {copy.billing.openCredits}
            </Link>
          </div>
        </PanelBody>
      </Panel>

      <CreditCapPanel key={bot.id} botId={bot.id} billing={billing} onChange={setBilling} />

      <Panel aria-label={copy.billing.plansTitle}>
        <PanelHeader
          title={copy.billing.plansTitle}
          description={copy.billing.plansDescription}
          action={
            <Segmented
              label={copy.billing.billingPeriod}
              value={interval}
              onChange={setBillingInterval}
              options={[
                { value: "month", label: copy.billing.monthly },
                { value: "year", label: copy.billing.yearly },
              ]}
            />
          }
        />
        <PanelBody>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {plans.map((offer) => {
              const current = offer.plan === billing.plan;
              const cents =
                interval === "year"
                  ? offer.limits.price_year_cents
                  : offer.limits.price_month_cents;
              return (
                <div
                  key={offer.plan}
                  className={cn(
                    "flex flex-col rounded-lg border bg-surface-2 p-4",
                    current
                      ? "border-spark-edge shadow-[inset_0_0_0_1px_var(--spark-edge)]"
                      : "border-line",
                  )}
                >
                  <h3 className="font-display text-base font-semibold">
                    {copy.plans.names[offer.plan]}
                  </h3>
                  <p className="mt-2 flex items-baseline gap-1.5">
                    <span className="font-display text-[28px] leading-8 font-[650] tracking-[-0.02em]">
                      {formatEuros(cents, locale)}
                    </span>
                    {offer.plan !== "free" && (
                      <span className="text-sm text-ink-muted">
                        {interval === "year" ? copy.billing.perYear : copy.billing.perMonth}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 h-4 text-xs text-ink-muted">
                    {offer.plan !== "free" && interval === "year" ? copy.billing.twoMonthsFree : ""}
                  </p>
                  <ul className="mt-3 flex-1 space-y-1.5 text-xs text-ink-muted">
                    {planFeatures(offer.limits, copy, locale).map((feature) => (
                      <li key={feature} className="flex gap-1.5">
                        <Check
                          className="mt-px size-3.5 shrink-0 text-spark-ink"
                          aria-hidden="true"
                        />
                        {feature}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4">
                    {current ? (
                      <Button variant="outline" size="sm" className="w-full" disabled>
                        {copy.billing.currentPlan}
                      </Button>
                    ) : billing.plan_set_by_admin ? null : paid ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={() => void redirect({ kind: "portal" })}
                        disabled={busy !== null}
                      >
                        {copy.billing.changeInPortal}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className="w-full"
                        onClick={() => void redirect({ kind: "checkout", plan: offer.plan })}
                        disabled={busy !== null}
                      >
                        {busy?.kind === "checkout" && busy.plan === offer.plan ? (
                          <Loader2 className="animate-spin" />
                        ) : (
                          <Sparkles />
                        )}
                        {copy.billing.choosePlan(copy.plans.names[offer.plan])}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {error && (
            <Notice tone="danger" className="mt-4">
              {error}
            </Notice>
          )}
        </PanelBody>
      </Panel>
    </div>
  );
}
