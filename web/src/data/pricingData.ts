import type { Plan, PlanLimits } from "../api.ts";
import type { FaqItem } from "./landingData.ts";
import { LOCALE_META, type Locale } from "../i18n/locales.ts";
import { formatCount, formatEuros } from "../lib/plan.ts";
import { PLAN_GRID } from "./planGrid.ts";
import { filled, message, type SourceCopy } from "../i18n/catalog.ts";

/** When the plans or this page last changed: the sitemap's `lastmod`. */
export const PRICING_UPDATED = "2026-12-27";

/** What a row of the plan comparison table shows of each plan. */
export type PricingValue =
  | "priceMonth"
  | "priceYear"
  | "interactions"
  | "gateway"
  | "runs"
  | "servers"
  | "variables"
  | "history"
  | "apiRequests"
  | "outgoingWebhooks"
  | "versions"
  | "presence"
  | "watermark"
  | "support";

/** One row of the plan comparison table. */
export interface PricingRow {
  label: string;
  value: PricingValue;
}

/** The words of the comparison table's cells. */
export interface PricingWords {
  included: string;
  /** `plan` is the plan's ID: Max's runs are under fair use. */
  runs: (runs: number, plan: string) => string;
  unlimitedServers: string;
  unlimitedVariables: string;
  days: (days: number) => string;
  allVersions: string;
  lastVersions: (count: number) => string;
  shown: string;
  removed: string;
  priority: string;
  community: string;
}

/** A plan's cell in a row of the comparison table. */
export function pricingValue(
  value: PricingValue,
  limits: PlanLimits,
  plan: Plan,
  words: PricingWords,
  locale: Locale,
): string {
  switch (value) {
    case "priceMonth":
      return formatEuros(limits.price_month_cents, locale);
    case "priceYear":
      return limits.price_year_cents ? formatEuros(limits.price_year_cents, locale) : "—";
    case "interactions":
      return words.included;
    case "gateway":
      return limits.gateway ? words.included : "—";
    case "runs":
      return words.runs(limits.monthly_executions, plan);
    case "servers":
      return limits.max_guilds === null
        ? words.unlimitedServers
        : formatCount(limits.max_guilds, locale);
    case "variables":
      return limits.saved_variables === null
        ? words.unlimitedVariables
        : formatCount(limits.saved_variables, locale);
    case "apiRequests":
      return formatCount(limits.api_requests_per_minute, locale);
    case "outgoingWebhooks":
      return formatCount(limits.outgoing_webhooks, locale);
    case "history":
      return words.days(limits.history_days);
    case "versions":
      return limits.versions === null ? words.allVersions : words.lastVersions(limits.versions);
    case "presence":
      return limits.presence ? words.included : "—";
    case "watermark":
      return limits.watermark ? words.shown : words.removed;
    case "support":
      return limits.priority_support ? words.priority : words.community;
  }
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
    words: PricingWords;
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

const pro = PLAN_GRID.plans.find(({ plan }) => plan === "pro")!.limits;

/** The values the credits' texts are filled with, in euros as the reader's language writes them. */
const creditValues = {
  amounts: (locale: Locale) =>
    new Intl.ListFormat(LOCALE_META[locale].intl, { type: "disjunction" }).format(
      credits.top_ups_cents.map((cents) => formatEuros(cents, locale)),
    ),
  block: credits.block_executions,
  price: (locale: Locale) => formatEuros(credits.block_cents, locale),
  needed: pro.monthly_executions + 2 * credits.block_executions,
  included: pro.monthly_executions,
  cost: (locale: Locale) => formatEuros(credits.block_cents * 2, locale),
};

export const PRICING_COPY: SourceCopy<PricingCopy> = {
  en: {
    seo: {
      title: "Disblock pricing — Free Discord bots, Pro from €6",
      description:
        "Compare Disblock's Free, Pro, Ultra and Max plans: price per bot, runs per month, servers, saved variables, event triggers, history and prepaid credits.",
    },
    breadcrumb: "Pricing",
    hero: {
      eyebrow: "Pricing",
      title: "Free to start. Priced per bot as you grow.",
      subtitle: filled.en(
        "Free bots answer slash commands, buttons, menus and modals, and never sleep. Upgrade one bot at a time for events, schedules and higher limits. Each account hosts up to {freeBots} Free bots. Prices include tax.",
        { freeBots: PLAN_GRID.free_bots_per_account },
      ),
    },
    plansHeading: "Plans",
    table: {
      heading: "Compare every limit",
      caption: "What each plan includes, per bot.",
      featureHeader: "Per bot",
      rows: [
        { label: "Price per month", value: "priceMonth" },
        { label: "Price per year", value: "priceYear" },
        { label: "Commands, buttons, menus and modals", value: "interactions" },
        { label: "Event triggers and scheduled tasks", value: "gateway" },
        { label: "Runs per month", value: "runs" },
        { label: "Servers", value: "servers" },
        { label: "Saved variables", value: "variables" },
        { label: "Execution history", value: "history" },
        { label: "API requests per minute", value: "apiRequests" },
        { label: "Outgoing webhooks", value: "outgoingWebhooks" },
        { label: "Program versions kept", value: "versions" },
        { label: "Custom status", value: "presence" },
        { label: "“Made with Disblock” footer", value: "watermark" },
        { label: "Support", value: "support" },
      ],
      words: {
        included: "Included",
        runs: message.en(
          "{runs, number}{plan, select, max { (fair use)} other {}}",
          "runs",
          "plan",
        ),
        unlimitedServers: "Unlimited",
        unlimitedVariables: "Unlimited",
        days: message.en("{days} days", "days"),
        allVersions: "All",
        lastVersions: message.en("Last {count}", "count"),
        shown: "Shown",
        removed: "Removed",
        priority: "Priority",
        community: "Community",
      },
      footnote:
        "A run is one trigger firing, whatever it does. Yearly prices are two months free. The amount and renewal terms are confirmed by Stripe before you pay.",
    },
    credits: {
      heading: "Prepaid credits",
      text: filled.en(
        "Top up {amounts} for your account. When a bot passes its monthly runs, it buys {block, number} more for {price}, as many times as needed. Nothing is billed after the fact: without credits, the bot waits for next month. You can cap what each bot spends in a month.",
        creditValues,
      ),
      exampleTitle: "Example",
      example: filled.en(
        "A Pro bot that needs {needed, number} runs in a month uses its {included, number} runs, then buys 2 blocks of {block, number}: {cost} from your credits.",
        creditValues,
      ),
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
      title: "Tarifs Disblock — Bots Discord gratuits, Pro dès 6 €",
      description:
        "Comparez les offres Free, Pro, Ultra et Max de Disblock : prix par bot, exécutions par mois, serveurs, variables, événements et crédits prépayés.",
    },
    breadcrumb: "Tarifs",
    hero: {
      eyebrow: "Tarifs",
      title: "Gratuit pour commencer. Un prix par bot quand vous grandissez.",
      subtitle: filled.fr(
        "Les bots Free répondent aux commandes slash, boutons, menus et modales, et ne s'endorment jamais. Passez un bot à la fois à une offre payante pour les événements, les tâches planifiées et des limites plus hautes. Chaque compte héberge jusqu'à {freeBots} bots Free. Prix TTC.",
        { freeBots: PLAN_GRID.free_bots_per_account },
      ),
    },
    plansHeading: "Offres",
    table: {
      heading: "Toutes les limites",
      caption: "Ce que chaque offre inclut, par bot.",
      featureHeader: "Par bot",
      rows: [
        { label: "Prix par mois", value: "priceMonth" },
        { label: "Prix par an", value: "priceYear" },
        { label: "Commandes, boutons, menus et modales", value: "interactions" },
        { label: "Déclencheurs d'événements et tâches planifiées", value: "gateway" },
        { label: "Exécutions par mois", value: "runs" },
        { label: "Serveurs", value: "servers" },
        { label: "Variables enregistrées", value: "variables" },
        { label: "Historique des exécutions", value: "history" },
        { label: "Requêtes API par minute", value: "apiRequests" },
        { label: "Webhooks sortants", value: "outgoingWebhooks" },
        { label: "Versions du programme conservées", value: "versions" },
        { label: "Statut personnalisé", value: "presence" },
        { label: "Pied « Made with Disblock »", value: "watermark" },
        { label: "Support", value: "support" },
      ],
      words: {
        included: "Inclus",
        runs: message.fr(
          "{runs, number}{plan, select, max { (usage raisonnable)} other {}}",
          "runs",
          "plan",
        ),
        unlimitedServers: "Illimités",
        unlimitedVariables: "Illimitées",
        days: message.fr("{days} jours", "days"),
        allVersions: "Toutes",
        lastVersions: message.fr("Les {count} dernières", "count"),
        shown: "Affiché",
        removed: "Retiré",
        priority: "Prioritaire",
        community: "Communauté",
      },
      footnote:
        "Une exécution correspond à un déclencheur qui se lance, quoi qu'il fasse. Les prix annuels offrent deux mois. Le montant et les conditions de renouvellement sont confirmés par Stripe avant le paiement.",
    },
    credits: {
      heading: "Crédits prépayés",
      text: filled.fr(
        "Rechargez {amounts} sur votre compte. Quand un bot dépasse ses exécutions mensuelles, il en achète {block, number} de plus pour {price}, autant de fois que nécessaire. Rien n'est facturé après coup : sans crédits, le bot attend le mois suivant. Vous pouvez plafonner ce que chaque bot dépense par mois.",
        creditValues,
      ),
      exampleTitle: "Exemple",
      example: filled.fr(
        "Un bot Pro qui a besoin de {needed, number} exécutions dans le mois utilise ses {included, number} exécutions, puis achète 2 tranches de {block, number} : {cost} pris sur vos crédits.",
        creditValues,
      ),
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
