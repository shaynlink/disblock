import { useEffect, useState } from "react";
import { Check, CreditCard, ExternalLink, Loader2, Sparkles } from "lucide-react";
import { api, type BillingInterval, type BillingStatus } from "../../api.ts";
import { cn } from "../../lib/styles.ts";
import { Button, Notice, Panel, PanelBody, PanelHeader, Tag } from "../../components/ui.tsx";
import { useI18n } from "../../lib/useI18n.ts";
import { useBot } from "./context.ts";

export function BillingPage() {
  const { copy } = useI18n();
  const { bot } = useBot();
  const plans: { interval: BillingInterval; price: string; period: string; note?: string }[] = [
    { interval: "month", price: "€6", period: copy.billing.perMonth },
    {
      interval: "year",
      price: "€50",
      period: copy.billing.perYear,
      note: copy.billing.twoMonthsFree,
    },
  ];
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [busy, setBusy] = useState<"checkout" | "portal" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [billingInterval, setBillingInterval] = useState<BillingInterval>("year");

  useEffect(() => {
    let active = true;
    api
      .billingStatus(bot.id)
      .then((status) => active && setBilling(status))
      .catch((failure: unknown) => {
        if (active) {
          setError(failure instanceof Error ? failure.message : "Could not load billing");
        }
      });
    return () => {
      active = false;
    };
  }, [bot.id]);

  const redirect = async (kind: "checkout" | "portal") => {
    setBusy(kind);
    setError(null);
    try {
      const result =
        kind === "checkout"
          ? await api.checkout(bot.id, billingInterval)
          : await api.billingPortal();
      window.location.assign(result.url);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not open billing");
      setBusy(null);
    }
  };

  if (!billing && !error) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="size-8 animate-spin text-spark-ink" />
      </div>
    );
  }

  const pro = billing != null && billing.plan !== "free";
  const cancelled = billing?.cancel_at_period_end;
  return (
    <div className="grid max-w-[720px] gap-6">
      <Panel className={pro ? "border-spark-edge" : undefined}>
        <PanelHeader
          title={
            <span className="flex items-center gap-2">
              {pro ? (
                <Sparkles className="size-4 text-spark-ink" />
              ) : (
                <CreditCard className="size-4 text-ink-muted" />
              )}
              {copy.plans.names[billing?.plan ?? "free"]}
              <Tag tone={pro ? "accent" : "neutral"}>
                {pro ? copy.billing.active : copy.billing.currentPlan}
              </Tag>
            </span>
          }
          description={pro ? copy.billing.proDescription : copy.billing.freeDescription}
        />
        <PanelBody className="space-y-4">
          {cancelled && <Notice tone="warning">{copy.billing.cancelNotice}</Notice>}
          {billing?.status === "past_due" && <Notice tone="danger">{copy.billing.pastDue}</Notice>}
          {!pro && (
            <div
              role="radiogroup"
              aria-label={copy.billing.billingPeriod}
              className="grid gap-3 sm:grid-cols-2"
            >
              {plans.map((plan) => (
                <button
                  key={plan.interval}
                  type="button"
                  role="radio"
                  aria-checked={billingInterval === plan.interval}
                  onClick={() => setBillingInterval(plan.interval)}
                  className={cn(
                    "relative cursor-pointer rounded-lg border bg-surface-2 p-4 text-left transition-colors",
                    billingInterval === plan.interval
                      ? "border-spark-edge shadow-[inset_0_0_0_1px_var(--spark-edge)]"
                      : "border-line hover:border-line-strong",
                  )}
                >
                  {billingInterval === plan.interval && (
                    <Check
                      className="absolute top-3 right-3 size-4 text-spark-ink"
                      aria-hidden="true"
                    />
                  )}
                  <span className="flex items-baseline gap-1.5">
                    <span className="font-display text-[28px] leading-8 font-[650] tracking-[-0.02em]">
                      {plan.price}
                    </span>
                    <span className="text-sm text-ink-muted">{plan.period}</span>
                  </span>
                  <span className="mt-1 block text-xs text-ink-muted">
                    {plan.note ?? copy.billing.cancelAnytime}
                  </span>
                </button>
              ))}
            </div>
          )}
          {error && <Notice tone="danger">{error}</Notice>}
          <div className="flex flex-wrap gap-2">
            {!pro && (
              <Button onClick={() => void redirect("checkout")} disabled={busy !== null}>
                {busy === "checkout" ? <Loader2 className="animate-spin" /> : <Sparkles />}
                {copy.billing.upgradeBot}
              </Button>
            )}
            {billing?.status && (
              <Button
                variant="outline"
                onClick={() => void redirect("portal")}
                disabled={busy !== null}
              >
                {busy === "portal" ? <Loader2 className="animate-spin" /> : <ExternalLink />}
                {copy.billing.manageSub}
              </Button>
            )}
          </div>
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader
          title={copy.billing.limitsTitle}
          description={copy.billing.limitsDescription}
        />
        <PanelBody>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-muted marker:text-ink-faint">
            {copy.billing.limitsItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </PanelBody>
      </Panel>
    </div>
  );
}
