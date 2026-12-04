/** The plan cards of the landing and the pricing page. */
import type { Locale } from "./publicRoutes.ts";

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
  eyebrow: string;
  title: string;
  subtitle: string;
  /** Free, Pro, Ultra and Max, in that order (section 3 of docs/v1-blueprint.md). */
  plans: LandingPlan[];
  credits: { title: string; text: string };
  /** Link to the pricing page's full comparison. */
  compareAll: string;
}

export const PLANS_COPY: Record<Locale, PlansCopy> = {
  en: {
    eyebrow: "Pricing",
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
          "3 Free bots per account",
          "1,000 runs a month per bot",
          "Up to 50 servers per bot",
          "5 saved variables, 7 days of history",
          "Logic, cooldowns, embeds and HTTP calls",
          "“Made with Disblock” under the last embed of a message",
        ],
        cta: "Start free with Discord",
      },
      {
        name: "Pro",
        badge: "Recommended",
        price: "€6",
        period: "/ bot / month, or €60 / year",
        description: "Everything a community bot needs, events and schedules included.",
        features: [
          "Gateway events: joins, messages, reactions, bans",
          "Scheduled tasks and a custom status",
          "25,000 runs a month, up to 2,500 servers",
          "Unlimited saved variables, 30 days of history",
          "No “Made with Disblock” footer",
        ],
        cta: "Start free, upgrade any bot",
        featured: true,
      },
      {
        name: "Ultra",
        price: "€20",
        period: "/ bot / month, or €200 / year",
        description: "For busy servers and bots in many communities.",
        features: [
          "Everything in Pro",
          "100,000 runs a month",
          "Unlimited servers",
          "90 days of history, every version kept",
          "Priority support",
        ],
        cta: "Start free, upgrade any bot",
      },
      {
        name: "Max",
        price: "€50",
        period: "/ bot / month, or €500 / year",
        description: "For the largest public bots.",
        features: [
          "Everything in Ultra",
          "1,000,000 runs a month (fair use)",
          "180 days of history",
          "Priority support",
        ],
        cta: "Start free, upgrade any bot",
      },
    ],
    credits: {
      title: "Prepaid credits",
      text: "Top up €5, €10 or €20 for your account. When a bot passes its monthly runs, it buys 1,000 more for €0.50. Never billed after the fact: without credits, the bot waits for next month.",
    },
    compareAll: "Compare every limit",
  },
  fr: {
    eyebrow: "Tarifs",
    title: "Gratuit pour commencer. Un prix par bot ensuite.",
    subtitle:
      "Les bots Free répondent aux commandes, boutons et menus. Passez un bot à la fois à une offre payante pour les événements, les planifications et des limites plus hautes. Prix TTC.",
    plans: [
      {
        name: "Free",
        badge: "Sans carte bancaire",
        price: "0 €",
        period: "pour toujours",
        description: "Commandes, boutons, menus et modales, via les interactions HTTP.",
        features: [
          "3 bots Free par compte",
          "1 000 exécutions par mois et par bot",
          "Jusqu'à 50 serveurs par bot",
          "5 variables sauvegardées, 7 jours d'historique",
          "Logique, cooldowns, embeds et appels HTTP",
          "« Made with Disblock » sous le dernier embed d'un message",
        ],
        cta: "Démarrer gratuitement avec Discord",
      },
      {
        name: "Pro",
        badge: "Recommandé",
        price: "6 €",
        period: "/ bot / mois, ou 60 € / an",
        description:
          "Tout ce qu'il faut à un bot communautaire, événements et planifications compris.",
        features: [
          "Événements gateway : arrivées, messages, réactions, bannissements",
          "Tâches planifiées et statut personnalisé",
          "25 000 exécutions par mois, jusqu'à 2 500 serveurs",
          "Variables sauvegardées illimitées, 30 jours d'historique",
          "Sans pied « Made with Disblock »",
        ],
        cta: "Démarrer gratuitement",
        featured: true,
      },
      {
        name: "Ultra",
        price: "20 €",
        period: "/ bot / mois, ou 200 € / an",
        description:
          "Pour les serveurs très actifs et les bots présents dans de nombreuses communautés.",
        features: [
          "Tout Pro",
          "100 000 exécutions par mois",
          "Serveurs illimités",
          "90 jours d'historique, toutes les versions conservées",
          "Support prioritaire",
        ],
        cta: "Démarrer gratuitement",
      },
      {
        name: "Max",
        price: "50 €",
        period: "/ bot / mois, ou 500 € / an",
        description: "Pour les plus grands bots publics.",
        features: [
          "Tout Ultra",
          "1 000 000 d'exécutions par mois (usage raisonnable)",
          "180 jours d'historique",
          "Support prioritaire",
        ],
        cta: "Démarrer gratuitement",
      },
    ],
    credits: {
      title: "Crédits prépayés",
      text: "Rechargez 5 €, 10 € ou 20 € sur votre compte. Quand un bot dépasse ses exécutions mensuelles, il en achète 1 000 de plus pour 0,50 €. Jamais facturé après coup : sans crédits, le bot attend le mois suivant.",
    },
    compareAll: "Comparer toutes les limites",
  },
};
