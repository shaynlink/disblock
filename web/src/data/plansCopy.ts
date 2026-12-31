/** The plan cards of the landing and the pricing page. */
import { filled, type SourceCopy } from "../i18n/catalog.ts";
import { PLAN_GRID } from "./planGrid.ts";

export interface LandingPlan {
  name: string;
  badge?: string;
  price: string;
  period: string;
  description: string;
  features: string[];
  cta: string;
  /** The card the section highlights. */
  featured?: boolean;
}

export interface PlansCopy {
  title: string;
  subtitle: string;
  /** Free, Nano, Starter, Pro, Ultra and Max, in that order (section 3 of docs/v1-blueprint.md). */
  plans: LandingPlan[];
  credits: { title: string; text: string };
  /** Link to the pricing page's full comparison. */
  compareAll: string;
}

const FREE_BOTS = PLAN_GRID.free_bots_per_account;

export const PLANS_COPY: SourceCopy<PlansCopy> = {
  en: {
    title: "Free to start. Priced per bot as you grow.",
    subtitle:
      "Free bots answer commands, buttons and menus. Upgrade one bot at a time for events, schedules and higher limits. Prices include tax.",
    plans: [
      {
        name: "Free",
        badge: "No card needed",
        price: "€0",
        period: "forever",
        description: "Commands, buttons, menus and modals, answered over HTTP interactions.",
        features: [
          filled.en("{freeBots} Free bots per account", { freeBots: FREE_BOTS }),
          "1,000 DCU a month per bot",
          "Up to 50 servers per bot",
          "5 saved variables, 7 days of history",
          "Logic, cooldowns, embeds and HTTP calls",
          "“Made with Disblock” under the last embed or the layout of a message",
        ],
        cta: "Start free with Discord",
      },
      {
        name: "Nano",
        price: "€1.99",
        period: "/ bot / month, or €20 / year",
        description: "More room for a bot that answers commands, buttons and menus.",
        features: [
          "5,000 DCU a month",
          "Up to 100 servers per bot",
          "25 saved variables, 7 days of history",
          "No “Made with Disblock” footer",
        ],
        cta: "Start free, upgrade any bot",
      },
      {
        name: "Starter",
        price: "€3.99",
        period: "/ bot / month, or €40 / year",
        description: "Events and scheduled tasks for your first community bot.",
        features: [
          "Gateway events: joins, messages, reactions, bans",
          "Scheduled tasks and a custom status",
          "10,000 DCU a month, up to 250 servers",
          "100 saved variables, 14 days of history",
          "No “Made with Disblock” footer",
        ],
        cta: "Start free, upgrade any bot",
      },
      {
        name: "Pro",
        badge: "Recommended",
        price: "€7.99",
        period: "/ bot / month, or €80 / year",
        description: "Everything a community bot needs, events and schedules included.",
        features: [
          "Everything in Starter",
          "25,000 DCU a month, up to 1,000 servers",
          "Unlimited saved variables, 30 days of history",
        ],
        cta: "Start free, upgrade any bot",
        featured: true,
      },
      {
        name: "Ultra",
        price: "€15.99",
        period: "/ bot / month, or €160 / year",
        description: "For busy servers and bots in many communities.",
        features: [
          "Everything in Pro",
          "60,000 DCU a month, up to 5,000 servers",
          "90 days of history, every version kept",
          "Priority support",
        ],
        cta: "Start free, upgrade any bot",
      },
      {
        name: "Max",
        price: "€31.99",
        period: "/ bot / month, or €320 / year",
        description: "For the largest public bots.",
        features: [
          "Everything in Ultra",
          "150,000 DCU a month, up to 25,000 servers",
          "180 days of history",
          "Priority support",
        ],
        cta: "Start free, upgrade any bot",
      },
    ],
    credits: {
      title: "Prepaid credits",
      text: "Top up €5, €10 or €20 for your account. A run costs 1 DCU, plus 1 or 2 for each large image it draws. When a bot passes its monthly DCU, it buys 1,000 more for €0.50. Never billed after the fact: without credits, the bot waits for next month.",
    },
    compareAll: "Compare every limit",
  },
  fr: {
    title: "Gratuit pour commencer. Un prix par bot ensuite.",
    subtitle:
      "Les bots Free répondent aux commandes, boutons et menus. Passez un bot à la fois à une offre payante pour les événements, les planifications et des limites plus hautes. Prix TTC.",
    plans: [
      {
        name: "Free",
        badge: "Sans carte bancaire",
        price: "0 €",
        period: "pour toujours",
        description: "Commandes, boutons, menus et modales, via les interactions HTTP.",
        features: [
          filled.fr("{freeBots} bots Free par compte", { freeBots: FREE_BOTS }),
          "1 000 DCU par mois et par bot",
          "Jusqu'à 50 serveurs par bot",
          "5 variables sauvegardées, 7 jours d'historique",
          "Logique, cooldowns, embeds et appels HTTP",
          "« Made with Disblock » sous le dernier embed ou la mise en page d'un message",
        ],
        cta: "Démarrer gratuitement avec Discord",
      },
      {
        name: "Nano",
        price: "1,99 €",
        period: "/ bot / mois, ou 20 € / an",
        description: "Plus de marge pour un bot qui répond aux commandes, boutons et menus.",
        features: [
          "5 000 DCU par mois",
          "Jusqu'à 100 serveurs par bot",
          "25 variables sauvegardées, 7 jours d'historique",
          "Sans pied « Made with Disblock »",
        ],
        cta: "Démarrer gratuitement",
      },
      {
        name: "Starter",
        price: "3,99 €",
        period: "/ bot / mois, ou 40 € / an",
        description: "Événements et tâches planifiées pour votre premier bot communautaire.",
        features: [
          "Événements gateway : arrivées, messages, réactions, bannissements",
          "Tâches planifiées et statut personnalisé",
          "10 000 DCU par mois, jusqu'à 250 serveurs",
          "100 variables sauvegardées, 14 jours d'historique",
          "Sans pied « Made with Disblock »",
        ],
        cta: "Démarrer gratuitement",
      },
      {
        name: "Pro",
        badge: "Recommandé",
        price: "7,99 €",
        period: "/ bot / mois, ou 80 € / an",
        description:
          "Tout ce qu'il faut à un bot communautaire, événements et planifications compris.",
        features: [
          "Tout Starter",
          "25 000 DCU par mois, jusqu'à 1 000 serveurs",
          "Variables sauvegardées illimitées, 30 jours d'historique",
        ],
        cta: "Démarrer gratuitement",
        featured: true,
      },
      {
        name: "Ultra",
        price: "15,99 €",
        period: "/ bot / mois, ou 160 € / an",
        description:
          "Pour les serveurs très actifs et les bots présents dans de nombreuses communautés.",
        features: [
          "Tout Pro",
          "60 000 DCU par mois, jusqu'à 5 000 serveurs",
          "90 jours d'historique, toutes les versions conservées",
          "Support prioritaire",
        ],
        cta: "Démarrer gratuitement",
      },
      {
        name: "Max",
        price: "31,99 €",
        period: "/ bot / mois, ou 320 € / an",
        description: "Pour les plus grands bots publics.",
        features: [
          "Tout Ultra",
          "150 000 DCU par mois, jusqu'à 25 000 serveurs",
          "180 jours d'historique",
          "Support prioritaire",
        ],
        cta: "Démarrer gratuitement",
      },
    ],
    credits: {
      title: "Crédits prépayés",
      text: "Rechargez 5 €, 10 € ou 20 € sur votre compte. Une exécution coûte 1 DCU, plus 1 ou 2 par grande image dessinée. Quand un bot dépasse ses DCU du mois, il en achète 1 000 de plus pour 0,50 €. Jamais facturé après coup : sans crédits, le bot attend le mois suivant.",
    },
    compareAll: "Comparer toutes les limites",
  },
};
