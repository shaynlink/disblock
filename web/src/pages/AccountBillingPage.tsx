import { useEffect, useState } from "react";
import { Loader2, Plus, Wallet } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { type AccountBilling, api } from "../api.ts";
import { TopBar } from "../components/AppChrome.tsx";
import { Button, Notice, PageHeader, Panel, PanelBody, PanelHeader } from "../components/ui.tsx";
import { Tag } from "../components/Tag.tsx";
import { formatCount, formatEuros, formatLocale } from "../lib/plan.ts";
import { cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import type { Say } from "../lib/say.ts";
import { useSay } from "../lib/useSay.ts";
import { trackEvent } from "../lib/analytics.ts";

/** The account's credits wallet, its history, and every bot's runs this month. */
/** What the server noted of a credit, which it writes in English. */
function creditNote(note: string, say: Say): string {
  const campaign = /^Campaign signup bonus \((.+)\)$/.exec(note);
  if (campaign) {
    return say(
      "signup bonus of campaign {campaign}",
      "bonus d'inscription de la campagne {campaign}",
      {
        campaign: campaign[1]!,
      },
    );
  }
  const promo = /^Promo code (.+)$/.exec(note);
  if (promo) {
    return say("code {code}", "code {code}", { code: promo[1]! });
  }
  return note === "Referral bonus (first payment of referred user)"
    ? say("first payment of the referred user", "premier paiement du filleul")
    : note;
}

export function AccountBillingPage() {
  const { locale, copy } = useI18n();
  const say = useSay();
  const text = copy.accountBilling;
  const [searchParams] = useSearchParams();
  const returned = searchParams.get("credits");
  const [account, setAccount] = useState<AccountBilling | null>(null);
  const [buying, setBuying] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .accountBilling()
      .then((loaded) => active && setAccount(loaded))
      .catch((failure: unknown) => {
        if (active) {
          setError(
            failure instanceof Error
              ? failure.message
              : say("Could not load credits", "Impossible de charger les crédits"),
          );
        }
      });
    return () => {
      active = false;
    };
  }, [say]);

  const buy = async (cents: number) => {
    setBuying(cents);
    setError(null);
    trackEvent("credits_checkout_clicked", { amount_cents: cents });
    try {
      const { url } = await api.buyCredits(cents);
      window.location.assign(url);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : say("Could not open checkout", "Impossible d'ouvrir le paiement"),
      );
      setBuying(null);
    }
  };

  const euros = (cents: number) => formatEuros(cents, locale);
  const count = (value: number) => formatCount(value, locale);
  const dateFormat = new Intl.DateTimeFormat(formatLocale(locale), {
    dateStyle: "medium",
  });

  return (
    <div className="grid max-w-[880px] gap-6">
      <TopBar crumbs={[{ label: copy.nav.account, to: "/account" }, { label: text.title }]} />
      <PageHeader title={text.title} description={text.description} />
      {returned === "success" && <Notice tone="positive">{text.creditsSuccess}</Notice>}
      {returned === "cancelled" && <Notice>{text.creditsCancelled}</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}
      {!account ? (
        !error && (
          <div className="flex justify-center py-12">
            <Loader2 className="size-8 animate-spin text-spark-ink" />
          </div>
        )
      ) : (
        <>
          <Panel>
            <PanelHeader
              title={
                <span className="flex items-center gap-2">
                  <Wallet className="size-4 text-spark-ink" />
                  {text.balanceTitle}
                </span>
              }
              description={text.balanceDescription(
                count(account.block_executions),
                euros(account.block_cents),
              )}
            />
            <PanelBody className="flex flex-wrap items-center justify-between gap-4">
              <p className="font-display text-[32px] leading-9 font-[650] tracking-[-0.02em] tabular-nums">
                {euros(account.balance_cents)}
              </p>
              <div className="flex flex-wrap gap-2">
                {account.top_ups_cents.map((cents) => (
                  <Button
                    key={cents}
                    variant="outline"
                    size="sm"
                    onClick={() => void buy(cents)}
                    disabled={buying !== null}
                  >
                    {buying === cents ? <Loader2 className="animate-spin" /> : <Plus />}
                    {text.topUp(euros(cents))}
                  </Button>
                ))}
              </div>
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader title={text.botsTitle} description={text.botsDescription} />
            <PanelBody>
              {account.bots.length === 0 ? (
                <p className="text-sm text-ink-muted">{text.botsEmpty}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {account.bots.map((bot) => {
                    const limit = bot.monthly_executions + bot.extra_executions;
                    return (
                      <li
                        key={bot.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Link
                            to={`/bots/${bot.id}/billing`}
                            className="truncate font-medium hover:underline"
                          >
                            {bot.name}
                          </Link>
                          <Tag tone={bot.plan === "free" ? "neutral" : "accent"}>
                            {copy.plans.names[bot.plan]}
                          </Tag>
                        </span>
                        <span
                          className={cn(
                            "tabular-nums",
                            bot.executions_this_month >= limit ? "text-danger" : "text-ink-muted",
                          )}
                        >
                          {text.botRuns(count(bot.executions_this_month), count(limit))}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader title={text.ledgerTitle} />
            <PanelBody>
              {account.ledger.length === 0 ? (
                <p className="text-sm text-ink-muted">{text.ledgerEmpty}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {account.ledger.map((entry, index) => (
                    <li
                      key={`${entry.created_at}-${index}`}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
                    >
                      <span className="min-w-0">
                        <span className="font-medium">
                          {entry.reason === "top_up"
                            ? text.ledgerTopUp
                            : entry.reason === "referral_reward"
                              ? text.ledgerReferralReward
                              : entry.reason === "promo"
                                ? `${text.ledgerPromo}${entry.note ? ` (${creditNote(entry.note, say)})` : ""}`
                                : entry.reason === "admin_adjustment"
                                  ? `${text.ledgerAdminAdjustment}${entry.note ? ` (${creditNote(entry.note, say)})` : ""}`
                                  : text.ledgerExecutions(
                                      count(entry.executions ?? 0),
                                      entry.bot_name ?? text.deletedBot,
                                    )}
                        </span>
                        <span className="ml-2 text-xs text-ink-muted">
                          {dateFormat.format(new Date(entry.created_at))}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "font-medium tabular-nums",
                          entry.delta_cents > 0 ? "text-spark-ink" : "text-ink-muted",
                        )}
                      >
                        {entry.delta_cents > 0 ? "+" : "−"}
                        {euros(Math.abs(entry.delta_cents))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </PanelBody>
          </Panel>
        </>
      )}
    </div>
  );
}
