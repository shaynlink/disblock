import { getJson, list, record, text } from "./http.ts";
import type { Alert, CheckResult, Occurrence, Severity } from "./types.ts";

const WINDOW_SECONDS = 24 * 60 * 60;
/** The path of the API route that turns Stripe's events into plans and credits. */
const BILLING_WEBHOOK_PATH = "/api/stripe/webhook";
/** What the server handles (`apply_event` in crates/server/src/billing.rs). */
const BILLING_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
];
const ANNOUNCED: Record<string, { severity: Severity; title: string; detail: string }> = {
  "charge.dispute.created": {
    severity: "critical",
    title: "Un client conteste un paiement",
    detail: "Réponds dans Stripe avant la date limite, sinon le litige est perdu.",
  },
  "radar.early_fraud_warning.created": {
    severity: "critical",
    title: "Un paiement est signalé comme frauduleux",
    detail: "Le rembourser maintenant peut éviter un litige.",
  },
  "payout.failed": {
    severity: "critical",
    title: "Un virement vers ta banque a échoué",
    detail: "Vérifie les coordonnées bancaires dans Stripe.",
  },
  "invoice.payment_failed": {
    severity: "warning",
    title: "Un renouvellement d'abonnement a échoué",
    detail: "Le paiement de la facture n'est pas passé.",
  },
  "invoice.finalization_failed": {
    severity: "warning",
    title: "Stripe n'a pas pu finaliser une facture",
    detail: "Le client ne sera pas débité tant que ce n'est pas corrigé.",
  },
  "checkout.session.async_payment_failed": {
    severity: "warning",
    title: "Un paiement différé a échoué",
    detail: "Le client a terminé sa commande, mais le paiement n'est pas arrivé.",
  },
};

export async function checkStripe(key: string, now: number): Promise<CheckResult> {
  const authorization = `Bearer ${key}`;
  const events = async (types: string[], extra: Record<string, string> = {}) => {
    const url = new URL("https://api.stripe.com/v1/events");
    url.searchParams.set("limit", "100");
    url.searchParams.set("created[gte]", String(Math.floor(now / 1000) - WINDOW_SECONDS));
    for (const type of types) {
      url.searchParams.append("types[]", type);
    }
    for (const [name, value] of Object.entries(extra)) {
      url.searchParams.set(name, value);
    }
    return list(record(await getJson(url, authorization)).data);
  };
  const [announced, undelivered, endpoints] = await Promise.all([
    events(Object.keys(ANNOUNCED)),
    events(BILLING_EVENTS, { delivery_success: "false" }),
    getJson("https://api.stripe.com/v1/webhook_endpoints?limit=100", authorization),
  ]);
  return stripeResult(announced, undelivered.length, list(record(endpoints).data));
}

export function stripeResult(
  announced: Record<string, unknown>[],
  undelivered: number,
  endpoints: Record<string, unknown>[],
): CheckResult {
  const alerts: Alert[] = [];
  const active = endpoints.some(
    (endpoint) =>
      text(endpoint.url).endsWith(BILLING_WEBHOOK_PATH) && endpoint.status === "enabled",
  );
  if (!active) {
    alerts.push({
      key: "stripe:endpoint",
      severity: "critical",
      title: "Le webhook Stripe de Disblock est désactivé",
      detail: "Les clients paient, mais leur bot ne change pas de plan.",
      link: "https://dashboard.stripe.com/webhooks",
    });
  }
  if (undelivered > 0) {
    alerts.push({
      key: "stripe:delivery",
      severity: "critical",
      title: "Des événements de facturation Stripe ne sont pas livrés",
      detail: `${undelivered} sur 24 h : des plans ou des crédits peuvent manquer. PostHog reçoit aussi ces événements : vérifie quel webhook échoue.`,
      link: "https://dashboard.stripe.com/webhooks",
      // Stripe tries again by itself: only a delivery that keeps failing matters.
      after: 3,
    });
  }
  const occurrences = announced.flatMap((event): Occurrence[] => {
    const known = ANNOUNCED[text(event.type)];
    if (known === undefined) {
      return [];
    }
    const amount = amountOf(record(record(event.data).object));
    return [
      {
        id: `stripe:${text(event.id)}`,
        severity: known.severity,
        title: amount === null ? known.title : `${known.title} (${amount})`,
        detail: known.detail,
        link: `https://dashboard.stripe.com/events/${text(event.id)}`,
      },
    ];
  });
  return {
    alerts,
    occurrences,
    summary: `webhook ${active ? "actif" : "désactivé"}, ${undelivered} événement non livré sur 24 h`,
  };
}

/** The amount only: nothing that identifies the customer goes to Slack. */
function amountOf(object: Record<string, unknown>): string | null {
  const cents = object.amount_due ?? object.amount_total ?? object.amount;
  const currency = text(object.currency);
  if (typeof cents !== "number" || currency === "") {
    return null;
  }
  const format = new Intl.NumberFormat("fr-FR", { style: "currency", currency });
  return format.format(cents / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
}
