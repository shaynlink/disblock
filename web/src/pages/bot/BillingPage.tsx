import { useEffect, useState } from "react";
import { CreditCard, ExternalLink, Loader2, Sparkles } from "lucide-react";
import { api, type BillingInterval, type BillingStatus } from "../../api.ts";
import { cn } from "../../lib/styles.ts";
import { Button, Card, CardContent, CardHeader, Badge } from "../../components/ui.tsx";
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
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  const pro = billing?.plan === "pro";
  const cancelled = billing?.cancel_at_period_end;
  return (
    <div className="grid max-w-2xl gap-6">
      <Card className={pro ? "border-primary/50" : undefined}>
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              {pro ? (
                <Sparkles className="size-5 text-amber-500" />
              ) : (
                <CreditCard className="size-5" />
              )}
              {pro ? copy.billing.pro : copy.billing.free}
              <Badge className={pro ? "bg-primary" : "bg-secondary text-secondary-foreground"}>
                {pro ? copy.billing.active : copy.billing.currentPlan}
              </Badge>
            </span>
          }
          description={pro ? copy.billing.proDescription : copy.billing.freeDescription}
        />
        <CardContent className="space-y-4">
          {cancelled && (
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">
              {copy.billing.cancelNotice}
            </p>
          )}
          {billing?.status === "past_due" && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {copy.billing.pastDue}
            </p>
          )}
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
                    "cursor-pointer rounded-lg border p-4 text-left transition-colors",
                    billingInterval === plan.interval
                      ? "border-primary ring-2 ring-primary/20"
                      : "hover:bg-accent",
                  )}
                >
                  <span className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-bold">{plan.price}</span>
                    <span className="text-sm text-muted-foreground">{plan.period}</span>
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {plan.note ?? copy.billing.cancelAnytime}
                  </span>
                </button>
              ))}
            </div>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-3">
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
        </CardContent>
      </Card>

      <Card>
        <CardHeader title={copy.billing.limitsTitle} description={copy.billing.limitsDescription} />
        <CardContent>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            {copy.billing.limitsItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
