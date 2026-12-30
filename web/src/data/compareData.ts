import { filled, type SourceCopy } from "../i18n/catalog.ts";
import { formatEuros } from "../lib/plan.ts";
import { LOCALE_META, type Locale } from "../i18n/locales.ts";
import { PLAN_GRID, gridLimits } from "./planGrid.ts";

/**
 * The Disblock vs BotGhost comparison. BotGhost's facts come from its own
 * public pages, listed in `COMPARE_SOURCES`, as read on `COMPARE_CHECKED_ON`:
 * check them again before changing that date. Disblock's come from the plan
 * grid, so they follow its prices and limits.
 */
export const COMPARE_CHECKED_ON = "2026-12-15";

export const COMPARE_SOURCES = [
  { label: "BotGhost — Pricing: Free and Premium Plans", url: "https://botghost.com/pricing" },
] as const;

/** Every row, in page order. */
export type CompareRowId =
  | "freeBots"
  | "servers"
  | "capabilities"
  | "monthlyLimits"
  | "idle"
  | "branding"
  | "onePaidBot"
  | "everyBot"
  | "versions"
  | "currency";

/** The rows the landing shows: what the free plans give. */
export const LANDING_COMPARE_ROWS: readonly CompareRowId[] = [
  "idle",
  "freeBots",
  "servers",
  "onePaidBot",
];

export interface CompareRow {
  id: CompareRowId;
  topic: string;
  disblock: string;
  botghost: string;
}

export interface CompareCopy {
  seo: { title: string; description: string };
  breadcrumb: string;
  hero: { eyebrow: string; title: string; subtitle: string };
  checked: string;
  table: { caption: string; disblock: string; botghost: string };
  rows: CompareRow[];
  strengths: {
    heading: string;
    disblock: { title: string; items: string[] };
    botghost: { title: string; items: string[] };
  };
  sources: { heading: string; note: string };
  cta: { title: string; subtitle: string; button: string; pricing: string };
}

const free = gridLimits("free");
const starter = gridLimits("starter");
const freeBots = PLAN_GRID.free_bots_per_account;

/** When BotGhost's facts were checked, as a date of the reader's language. */
const checkedOn = (locale: Locale) => longDate(COMPARE_CHECKED_ON, locale);

/** Starter's prices, in euros as the reader's language writes them. */
const starterPrices = {
  month: (locale: Locale) => formatEuros(starter.price_month_cents, locale),
  year: (locale: Locale) => formatEuros(starter.price_year_cents, locale),
};

/** "4 December 2026" or "4 décembre 2026". */
function longDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(LOCALE_META[locale].intl, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

export const COMPARE_COPY: SourceCopy<CompareCopy> = {
  en: {
    seo: {
      title: "Disblock vs BotGhost — Discord bot builders compared",
      description:
        "Disblock and BotGhost side by side: free plan limits, whether free bots switch off, price per bot, plans for every bot and version history, with sources.",
    },
    breadcrumb: "Disblock vs BotGhost",
    hero: {
      eyebrow: "Compare",
      title: "Disblock vs BotGhost",
      subtitle:
        "Both let you build a Discord bot from blocks and host it for you. Here is how their plans differ, fact by fact, with BotGhost's figures taken from its own pricing page.",
    },
    checked: filled.en(
      "BotGhost facts last checked on {date}. Prices change: the linked sources have the current ones.",
      { date: checkedOn },
    ),
    table: {
      caption: "Disblock and BotGhost plans compared",
      disblock: "Disblock",
      botghost: "BotGhost",
    },
    rows: [
      {
        id: "freeBots",
        topic: "Bots on the free plan",
        disblock: filled.en("{freeBots} Free bots per account", { freeBots }),
        botghost: "One bot; a free account has one bot online at a time",
      },
      {
        id: "servers",
        topic: "Servers per free bot",
        disblock: filled.en("{servers, number}", { servers: free.max_guilds ?? 0 }),
        botghost: "5",
      },
      {
        id: "capabilities",
        topic: "What a free bot runs",
        disblock:
          "Slash commands, buttons, menus and modals, with no Disblock limit on how many; event triggers need Starter, Pro, Ultra or Max",
        botghost: "3 custom commands and 3 custom events live at once, plus 31 ready-made modules",
      },
      {
        id: "monthlyLimits",
        topic: "Monthly limits on the free plan",
        disblock: filled.en("{runs, number} runs per bot", { runs: free.monthly_executions }),
        botghost: "500 buttons and menu options, 500 data saves",
      },
      {
        id: "idle",
        topic: "A free bot nobody uses",
        disblock: "Stays online: it answers over HTTP interactions and holds no connection",
        botghost: "Switched off after 7 days with no activity",
      },
      {
        id: "branding",
        topic: "Branding on the free plan",
        disblock:
          "“Made with Disblock” under the last embed of a message, and “Made by Disblock” in the bot's bio",
        botghost: "“Made with BotGhost.com” as the bot's status",
      },
      {
        id: "onePaidBot",
        topic: "Paid plan for one bot",
        disblock: filled.en("Starter: {month} a month, or {year} a year", starterPrices),
        botghost: "Premium: $12.50 a month, or $75 a year",
      },
      {
        id: "everyBot",
        topic: "Plan for every bot you own",
        disblock: "None: each bot has its own plan",
        botghost: "Premium, every bot: $25 a month, or $150 a year",
      },
      {
        id: "versions",
        topic: "Version history",
        disblock: filled.en(
          "On every plan: the last {versions} versions on Free, up to all of them on Ultra and Max",
          { versions: free.versions ?? 0 },
        ),
        botghost: "30 days, with the Priority Hosting add-on ($15 a month)",
      },
      {
        id: "currency",
        topic: "Currency",
        disblock: "Euros, tax included",
        botghost: "US dollars",
      },
    ],
    strengths: {
      heading: "Which one fits",
      disblock: {
        title: "Disblock is a better fit if you want",
        items: [
          "Free bots that never switch off, in more servers",
          "No limit on how many commands and buttons a Free bot has",
          "A lower monthly price for one paid bot",
          "Version history and a simulator to test flows before they go live",
        ],
      },
      botghost: {
        title: "BotGhost is a better fit if you want",
        items: [
          "Event triggers on the free plan (3 at once)",
          "One plan covering every bot you own",
          "31 ready-made modules such as tickets or economy, free on every bot, and music on Premium",
        ],
      },
    },
    sources: {
      heading: "Sources",
      note: "BotGhost is a trademark of its owner. Disblock is not affiliated with BotGhost.",
    },
    cta: {
      title: "Try Disblock for free",
      subtitle: "No card needed. Your first bot can answer commands in a few minutes.",
      button: "Start free with Discord",
      pricing: "See Disblock pricing",
    },
  },
  fr: {
    seo: {
      title: "Disblock vs BotGhost — Comparatif des offres et limites",
      description:
        "Disblock et BotGhost côte à côte : limites de l'offre gratuite, mise en veille, prix par bot et historique des versions, avec les sources.",
    },
    breadcrumb: "Disblock vs BotGhost",
    hero: {
      eyebrow: "Comparatif",
      title: "Disblock vs BotGhost",
      subtitle:
        "Les deux permettent de créer un bot Discord avec des blocs et l'hébergent pour vous. Voici en quoi leurs offres diffèrent, point par point, avec les chiffres de BotGhost tirés de sa propre page de tarifs.",
    },
    checked: filled.fr(
      "Informations sur BotGhost vérifiées le {date}. Les prix évoluent : les sources en lien donnent les prix actuels.",
      { date: checkedOn },
    ),
    table: {
      caption: "Les offres de Disblock et BotGhost comparées",
      disblock: "Disblock",
      botghost: "BotGhost",
    },
    rows: [
      {
        id: "freeBots",
        topic: "Bots avec l'offre gratuite",
        disblock: filled.fr("{freeBots} bots Free par compte", { freeBots }),
        botghost: "Un bot ; un compte gratuit a un seul bot en ligne à la fois",
      },
      {
        id: "servers",
        topic: "Serveurs par bot gratuit",
        disblock: filled.fr("{servers, number}", { servers: free.max_guilds ?? 0 }),
        botghost: "5",
      },
      {
        id: "capabilities",
        topic: "Ce qu'un bot gratuit exécute",
        disblock:
          "Commandes slash, boutons, menus et modales, sans limite de nombre côté Disblock ; les déclencheurs d'événements demandent Starter, Pro, Ultra ou Max",
        botghost:
          "3 commandes et 3 événements personnalisés actifs à la fois, plus 31 modules prêts à l'emploi",
      },
      {
        id: "monthlyLimits",
        topic: "Limites mensuelles de l'offre gratuite",
        disblock: filled.fr("{runs, number} exécutions par bot", { runs: free.monthly_executions }),
        botghost: "500 boutons et options de menu, 500 enregistrements de données",
      },
      {
        id: "idle",
        topic: "Un bot gratuit que personne n'utilise",
        disblock:
          "Reste en ligne : il répond via les interactions HTTP et ne garde aucune connexion ouverte",
        botghost: "Éteint après 7 jours sans activité",
      },
      {
        id: "branding",
        topic: "Mention de la marque en gratuit",
        disblock:
          "« Made with Disblock » sous le dernier embed d'un message, et « Made by Disblock » dans la bio du bot",
        botghost: "« Made with BotGhost.com » comme statut du bot",
      },
      {
        id: "onePaidBot",
        topic: "Offre payante pour un bot",
        disblock: filled.fr("Starter : {month} par mois, ou {year} par an", starterPrices),
        botghost: "Premium : 12,50 $ par mois, ou 75 $ par an",
      },
      {
        id: "everyBot",
        topic: "Offre pour tous vos bots",
        disblock: "Aucune : chaque bot a sa propre offre",
        botghost: "Premium, tous les bots : 25 $ par mois, ou 150 $ par an",
      },
      {
        id: "versions",
        topic: "Historique des versions",
        disblock: filled.fr(
          "Sur toutes les offres : les {versions} dernières versions en Free, jusqu'à toutes en Ultra et Max",
          { versions: free.versions ?? 0 },
        ),
        botghost: "30 jours, avec l'option Priority Hosting (15 $ par mois)",
      },
      {
        id: "currency",
        topic: "Devise",
        disblock: "Euros, TTC",
        botghost: "Dollars américains",
      },
    ],
    strengths: {
      heading: "Lequel choisir",
      disblock: {
        title: "Disblock vous conviendra mieux si vous voulez",
        items: [
          "Des bots gratuits qui ne s'éteignent jamais, sur plus de serveurs",
          "Aucune limite de nombre de commandes et de boutons pour un bot Free",
          "Un prix mensuel plus bas pour un bot payant",
          "Un historique des versions et un simulateur pour tester avant la mise en ligne",
        ],
      },
      botghost: {
        title: "BotGhost vous conviendra mieux si vous voulez",
        items: [
          "Des déclencheurs d'événements avec l'offre gratuite (3 à la fois)",
          "Une seule offre pour tous vos bots",
          "31 modules prêts à l'emploi comme les tickets ou l'économie, gratuits sur chaque bot, et la musique en Premium",
        ],
      },
    },
    sources: {
      heading: "Sources",
      note: "BotGhost est une marque de son propriétaire. Disblock n'est pas affilié à BotGhost.",
    },
    cta: {
      title: "Essayez Disblock gratuitement",
      subtitle:
        "Sans carte bancaire. Votre premier bot peut répondre aux commandes en quelques minutes.",
      button: "Commencer gratuitement avec Discord",
      pricing: "Voir les tarifs de Disblock",
    },
  },
};
