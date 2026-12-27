import type { Plan, PlanLimits } from "../api.ts";
import type { FaqItem } from "./landingData.ts";
import type { Locale } from "./publicRoutes.ts";
import { formatCount, formatEuros } from "../lib/plan.ts";
import { PLAN_GRID } from "./planGrid.ts";

/** When the plans or this page last changed: the sitemap's `lastmod`. */
export const PRICING_UPDATED = "2026-12-27";

/** One row of the plan comparison table: a label and how to show each plan's value. */
export interface PricingRow {
  label: string;
  value: (limits: PlanLimits, plan: Plan) => string;
}

export interface PricingCopy {
  seo: { title: string; description: string };
  breadcrumb: string;
  hero: { eyebrow: string; title: string; subtitle: string };
  plansHeading: string;
  table: {
    heading: string;
    caption: string;
    featureHeader: string;
    rows: PricingRow[];
    footnote: string;
  };
  credits: {
    heading: string;
    text: string;
    exampleTitle: string;
    example: string;
  };
  faq: { heading: string; items: FaqItem[] };
  cta: { title: string; subtitle: string; button: string; docs: string };
}

const credits = PLAN_GRID.credits;

function topUps(locale: Locale, or: string): string {
  const amounts = credits.top_ups_cents.map((cents) => formatEuros(cents, locale));
  return `${amounts.slice(0, -1).join(", ")} ${or} ${amounts.at(-1)}`;
}

export const PRICING_COPY: Record<Locale, PricingCopy> = {
  en: {
    seo: {
      title: "Disblock pricing — Free Discord bot hosting, Pro from €6 per bot",
      description:
        "Compare Disblock's Free, Pro, Ultra and Max plans: price per bot, runs per month, servers, saved variables, event triggers, history and prepaid credits.",
    },
    breadcrumb: "Pricing",
    hero: {
      eyebrow: "Pricing",
      title: "Free to start. Priced per bot as you grow.",
      subtitle: `Free bots answer slash commands, buttons, menus and modals, and never sleep. Upgrade one bot at a time for events, schedules and higher limits. Each account hosts up to ${PLAN_GRID.free_bots_per_account} Free bots. Prices include tax.`,
    },
    plansHeading: "Plans",
    table: {
      heading: "Compare every limit",
      caption: "What each plan includes, per bot.",
      featureHeader: "Per bot",
      rows: [
        {
          label: "Price per month",
          value: (limits) => formatEuros(limits.price_month_cents, "en"),
        },
        {
          label: "Price per year",
          value: (limits) =>
            limits.price_year_cents ? formatEuros(limits.price_year_cents, "en") : "—",
        },
        {
          label: "Commands, buttons, menus and modals",
          value: () => "Included",
        },
        {
          label: "Event triggers and scheduled tasks",
          value: (limits) => (limits.gateway ? "Included" : "—"),
        },
        {
          label: "Runs per month",
          value: (limits, plan) =>
            `${formatCount(limits.monthly_executions, "en")}${plan === "max" ? " (fair use)" : ""}`,
        },
        {
          label: "Servers",
          value: (limits) =>
            limits.max_guilds === null ? "Unlimited" : formatCount(limits.max_guilds, "en"),
        },
        {
          label: "Saved variables",
          value: (limits) =>
            limits.saved_variables === null
              ? "Unlimited"
              : formatCount(limits.saved_variables, "en"),
        },
        { label: "Execution history", value: (limits) => `${limits.history_days} days` },
        {
          label: "API requests per minute",
          value: (limits) => formatCount(limits.api_requests_per_minute, "en"),
        },
        {
          label: "Outgoing webhooks",
          value: (limits) => formatCount(limits.outgoing_webhooks, "en"),
        },
        {
          label: "Program versions kept",
          value: (limits) => (limits.versions === null ? "All" : `Last ${limits.versions}`),
        },
        { label: "Custom status", value: (limits) => (limits.presence ? "Included" : "—") },
        {
          label: "“Made with Disblock” footer",
          value: (limits) => (limits.watermark ? "Shown" : "Removed"),
        },
        {
          label: "Support",
          value: (limits) => (limits.priority_support ? "Priority" : "Community"),
        },
      ],
      footnote:
        "A run is one trigger firing, whatever it does. Yearly prices are two months free. The amount and renewal terms are confirmed by Stripe before you pay.",
    },
    credits: {
      heading: "Prepaid credits",
      text: `Top up ${topUps("en", "or")} for your account. When a bot passes its monthly runs, it buys ${formatCount(credits.block_executions, "en")} more for ${formatEuros(credits.block_cents, "en")}, as many times as needed. Nothing is billed after the fact: without credits, the bot waits for next month. You can cap what each bot spends in a month.`,
      exampleTitle: "Example",
      example: `A Pro bot that needs 27,000 runs in a month uses its 25,000 runs, then buys 2 blocks of ${formatCount(credits.block_executions, "en")}: ${formatEuros(credits.block_cents * 2, "en")} from your credits.`,
    },
    faq: {
      heading: "Pricing questions",
      items: [
        {
          question: "What happens when a bot reaches its monthly runs?",
          answer:
            "It spends your account's prepaid credits, 1,000 runs at a time. With no credits left, or once the bot spent the monthly cap you set for it, new runs are refused until the 1st of next month and the Activity log says why. You are never billed after the fact.",
        },
        {
          question: "Is the price per bot or per account?",
          answer:
            "Per bot. You can keep some bots on Free and upgrade only the ones that need events, schedules or higher limits. Credits are shared by every bot of your account.",
        },
        {
          question: "What happens if I downgrade or cancel?",
          answer:
            "A cancelled subscription stays active until the end of the paid period, and you can resume it until then. Back on Free, the bot keeps answering interactions; a program with event triggers, schedules or more than 5 saved variables can no longer be saved until you upgrade again.",
        },
        {
          question: "Can I get a refund?",
          answer:
            "Your statutory consumer rights, including the right of withdrawal where it applies, are not limited. Contact us from the legal notice for any question about an order.",
        },
        {
          question: "Do Free bots go offline when nobody uses them?",
          answer:
            "No. A Free bot answers over Discord's HTTP interactions: it holds no connection, so there is nothing to switch off while it is idle.",
        },
        {
          question: "My bot used events before plans existed. What changes?",
          answer:
            "Bots created before plans keep their event triggers on Free for 30 days. The bot's overview shows the date.",
        },
      ],
    },
    cta: {
      title: "Start with a Free bot",
      subtitle: "No card needed. Upgrade any bot when it needs more.",
      button: "Start free with Discord",
      docs: "Read the plans documentation",
    },
  },
  fr: {
    seo: {
      title: "Tarifs Disblock — Hébergement de bot Discord gratuit, Pro dès 6 € par bot",
      description:
        "Comparez les offres Free, Pro, Ultra et Max de Disblock : prix par bot, exécutions par mois, serveurs, variables enregistrées, déclencheurs d'événements, historique et crédits prépayés.",
    },
    breadcrumb: "Tarifs",
    hero: {
      eyebrow: "Tarifs",
      title: "Gratuit pour commencer. Un prix par bot quand vous grandissez.",
      subtitle: `Les bots Free répondent aux commandes slash, boutons, menus et modales, et ne s'endorment jamais. Passez un bot à la fois à une offre payante pour les événements, les tâches planifiées et des limites plus hautes. Chaque compte héberge jusqu'à ${PLAN_GRID.free_bots_per_account} bots Free. Prix TTC.`,
    },
    plansHeading: "Offres",
    table: {
      heading: "Toutes les limites",
      caption: "Ce que chaque offre inclut, par bot.",
      featureHeader: "Par bot",
      rows: [
        { label: "Prix par mois", value: (limits) => formatEuros(limits.price_month_cents, "fr") },
        {
          label: "Prix par an",
          value: (limits) =>
            limits.price_year_cents ? formatEuros(limits.price_year_cents, "fr") : "—",
        },
        {
          label: "Commandes, boutons, menus et modales",
          value: () => "Inclus",
        },
        {
          label: "Déclencheurs d'événements et tâches planifiées",
          value: (limits) => (limits.gateway ? "Inclus" : "—"),
        },
        {
          label: "Exécutions par mois",
          value: (limits, plan) =>
            `${formatCount(limits.monthly_executions, "fr")}${plan === "max" ? " (usage raisonnable)" : ""}`,
        },
        {
          label: "Serveurs",
          value: (limits) =>
            limits.max_guilds === null ? "Illimités" : formatCount(limits.max_guilds, "fr"),
        },
        {
          label: "Variables enregistrées",
          value: (limits) =>
            limits.saved_variables === null
              ? "Illimitées"
              : formatCount(limits.saved_variables, "fr"),
        },
        { label: "Historique des exécutions", value: (limits) => `${limits.history_days} jours` },
        {
          label: "Requêtes API par minute",
          value: (limits) => formatCount(limits.api_requests_per_minute, "fr"),
        },
        {
          label: "Webhooks sortants",
          value: (limits) => formatCount(limits.outgoing_webhooks, "fr"),
        },
        {
          label: "Versions du programme conservées",
          value: (limits) =>
            limits.versions === null ? "Toutes" : `Les ${limits.versions} dernières`,
        },
        { label: "Statut personnalisé", value: (limits) => (limits.presence ? "Inclus" : "—") },
        {
          label: "Pied « Made with Disblock »",
          value: (limits) => (limits.watermark ? "Affiché" : "Retiré"),
        },
        {
          label: "Support",
          value: (limits) => (limits.priority_support ? "Prioritaire" : "Communauté"),
        },
      ],
      footnote:
        "Une exécution correspond à un déclencheur qui se lance, quoi qu'il fasse. Les prix annuels offrent deux mois. Le montant et les conditions de renouvellement sont confirmés par Stripe avant le paiement.",
    },
    credits: {
      heading: "Crédits prépayés",
      text: `Rechargez ${topUps("fr", "ou")} sur votre compte. Quand un bot dépasse ses exécutions mensuelles, il en achète ${formatCount(credits.block_executions, "fr")} de plus pour ${formatEuros(credits.block_cents, "fr")}, autant de fois que nécessaire. Rien n'est facturé après coup : sans crédits, le bot attend le mois suivant. Vous pouvez plafonner ce que chaque bot dépense par mois.`,
      exampleTitle: "Exemple",
      example: `Un bot Pro qui a besoin de 27 000 exécutions dans le mois utilise ses 25 000 exécutions, puis achète 2 tranches de ${formatCount(credits.block_executions, "fr")} : ${formatEuros(credits.block_cents * 2, "fr")} pris sur vos crédits.`,
    },
    faq: {
      heading: "Questions sur les tarifs",
      items: [
        {
          question: "Que se passe-t-il quand un bot atteint ses exécutions mensuelles ?",
          answer:
            "Il utilise les crédits prépayés de votre compte, par tranches de 1 000 exécutions. Sans crédits, ou une fois dépensé le plafond mensuel que vous avez fixé pour ce bot, les nouvelles exécutions sont refusées jusqu'au 1er du mois suivant et le journal d'activité indique pourquoi. Rien n'est jamais facturé après coup.",
        },
        {
          question: "Le prix est-il par bot ou par compte ?",
          answer:
            "Par bot. Vous pouvez garder certains bots en Free et ne passer à une offre payante que ceux qui ont besoin d'événements, de tâches planifiées ou de limites plus hautes. Les crédits sont partagés par tous les bots du compte.",
        },
        {
          question: "Que se passe-t-il si je change d'offre ou résilie ?",
          answer:
            "Un abonnement résilié reste actif jusqu'à la fin de la période payée, et vous pouvez le reprendre d'ici là. De retour en Free, le bot continue de répondre aux interactions ; un programme avec des déclencheurs d'événements, des tâches planifiées ou plus de 5 variables enregistrées ne peut plus être enregistré tant que le bot n'est pas repassé à une offre payante.",
        },
        {
          question: "Puis-je être remboursé ?",
          answer:
            "Vos droits de consommateur, y compris le droit de rétractation lorsqu'il s'applique, ne sont pas limités. Contactez l'éditeur indiqué dans les mentions légales pour toute question sur une commande.",
        },
        {
          question: "Les bots Free se mettent-ils hors ligne quand personne ne les utilise ?",
          answer:
            "Non. Un bot Free répond via les interactions HTTP de Discord : il ne garde aucune connexion ouverte, il n'y a donc rien à éteindre quand il est inactif.",
        },
        {
          question: "Mon bot utilisait des événements avant les offres. Qu'est-ce qui change ?",
          answer:
            "Les bots créés avant les offres gardent leurs déclencheurs d'événements en Free pendant 30 jours. La vue d'ensemble du bot indique la date.",
        },
      ],
    },
    cta: {
      title: "Commencez avec un bot Free",
      subtitle: "Sans carte bancaire. Passez un bot à une offre payante quand il en a besoin.",
      button: "Commencer gratuitement avec Discord",
      docs: "Lire la documentation des offres",
    },
  },
};
