/**
 * The block reference's page text, in English and French. The blocks' own descriptions are
 * in `blockReference.json` (English) and `blockReference.fr.ts` (French, a chunk of its own).
 */
import { catalogEntries, loadLocale, message, type SourceCopy } from "../i18n/catalog.ts";
import type { BlockCategorySlug } from "./blockCategories.ts";
import type { Locale } from "../i18n/locales.ts";

export interface BlockReferenceCopy {
  /** The reference's name, in navigation and breadcrumbs. */
  title: string;
  seo: {
    indexTitle: string;
    indexDescription: string;
    categoryTitle: (category: string) => string;
    categoryDescription: (category: string, count: number) => string;
  };
  hero: { eyebrow: string; title: string; subtitle: string };
  blocksCount: (count: number) => string;
  categories: Record<BlockCategorySlug, { name: string; intro: string }>;
  block: {
    free: string;
    freeHint: string;
    pro: string;
    proHint: string;
    discord: string;
    transport: Record<"gateway" | "interaction" | "rest" | "runtime", string>;
    intents: string;
    privileged: string;
    permissions: string;
    anchor: (label: string) => string;
  };
  previous: string;
  next: string;
  allCategories: string;
  searchHeading: string;
}

export const BLOCK_REFERENCE_COPY: SourceCopy<BlockReferenceCopy> = {
  en: {
    title: "Block reference",
    seo: {
      indexTitle: "Block reference — every Disblock block, by category",
      indexDescription:
        "Every block of the Disblock editor: triggers, options, logic, values, variables, messages, embeds, components, server actions, moderation and flow, with the plan and Discord intents each one needs.",
      categoryTitle: message.en("{category} blocks — Disblock block reference", "category"),
      categoryDescription: message.en(
        "The {count} {category} blocks of the Disblock editor: what each one does, the plan it needs, and its Discord intents and permissions.",
        "category",
        "count",
      ),
    },
    hero: {
      eyebrow: "Documentation",
      title: "Block reference",
      subtitle:
        "Every block of the editor, by palette category: what it does, whether Free bots can use it, and what Discord needs for it to work.",
    },
    blocksCount: message.en("{count, plural, one {# block} other {# blocks}}", "count"),
    categories: {
      interactions: {
        name: "Commands & clicks",
        intro:
          "What starts a run when a member acts: slash commands and their options, member and message menus, buttons, choice menus and forms. Free bots use them all.",
      },
      "gateway-events": {
        name: "Events",
        intro:
          "What starts a run when something happens on the server: a message, a reaction, a member joining, a date, a webhook. They need the bot connected to Discord, so Pro, Ultra or Max.",
      },
      "logic-and-state": {
        name: "Logic",
        intro: "Choose what to do: conditions, comparisons and checks on a value.",
      },
      flow: {
        name: "Control",
        intro: "Decide how a run goes on: waits, loops, limits and what to do on an error.",
      },
      functions: {
        name: "Subflows & tasks",
        intro: "Actions to reuse: subflows, your own custom events, and tasks to run later.",
      },
      variables: {
        name: "Variables",
        intro:
          "Remember values between runs: for a member, a channel, a server or the whole bot, with lists, objects and scores.",
      },
      context: {
        name: "Discord info",
        intro:
          "What the bot knows about the run: the options and forms members filled in, who they are, where it happens, and what it can look up on Discord.",
      },
      text: {
        name: "Text",
        intro: "Write, join, change and search texts, regular expressions included.",
      },
      numbers: {
        name: "Numbers",
        intro: "Whole and decimal numbers: calculate, round, pick at random, convert.",
      },
      lists: {
        name: "Lists",
        intro:
          "Several values in order: build a list, read it, change it, or turn a text into one.",
      },
      objects: {
        name: "Objects & JSON",
        intro: "Values with a name each, and JSON, the format web services answer with.",
      },
      dates: {
        name: "Dates & times",
        intro:
          "The current date, time zones, durations, and dates Discord shows in everyone's own time.",
      },
      messages: {
        name: "Messages",
        intro: "Reply, send, edit and delete messages, with polls, files and reactions.",
      },
      embeds: {
        name: "Embeds",
        intro: "Rich cards with a title, fields, images, an author and a footer.",
      },
      components: {
        name: "Buttons, menus & forms",
        intro: "Buttons and menus to attach to a message, and forms to open on a click.",
      },
      "channels-and-threads": {
        name: "Channels & threads",
        intro: "Create, change and delete channels and threads, and set channel permissions.",
      },
      "guild-and-members": {
        name: "Roles & server",
        intro: "Give and remove roles, and manage the server's emojis, stickers and settings.",
      },
      moderation: {
        name: "Moderation",
        intro:
          "Timeouts, kicks, bans, nicknames, voice moderation, AutoMod rules and message clean-up.",
      },
      "webhooks-and-events": {
        name: "Invites & scheduled events",
        intro: "Invites, the server's scheduled events, Stages and Discord webhooks.",
      },
      network: {
        name: "HTTP & webhooks",
        intro: "Call web services, and read or answer the webhooks they send you.",
      },
      organisation: {
        name: "Notes & debugging",
        intro:
          "Notes and sections to keep a program readable, and logs, counters and alerts to follow it.",
      },
    },
    block: {
      free: "Every plan",
      freeHint: "Free bots can use this block.",
      pro: "Pro",
      proHint: "This block needs Pro, Ultra or Max.",
      discord: "Discord",
      transport: {
        gateway: "Gateway event",
        interaction: "Interaction",
        rest: "API call",
        runtime: "Runs on Disblock",
      },
      intents: "Intents",
      privileged: "Privileged: turn it on in the Discord Developer Portal.",
      permissions: "Bot permissions for this kind of action",
      anchor: message.en("Link to {label}", "label"),
    },
    previous: "Previous category",
    next: "Next category",
    allCategories: "All categories",
    searchHeading: "Blocks",
  },
  fr: {
    title: "Référence des blocs",
    seo: {
      indexTitle: "Référence des blocs — tous les blocs Disblock, par catégorie",
      indexDescription:
        "Tous les blocs de l'éditeur Disblock : déclencheurs, options, logique, valeurs, variables, messages, embeds, composants, actions serveur, modération et flux, avec le plan et les intents Discord nécessaires à chacun.",
      categoryTitle: message.fr("Blocs {category} — référence des blocs Disblock", "category"),
      categoryDescription: message.fr(
        "Les {count} blocs {category} de l'éditeur Disblock : ce que fait chacun, le plan nécessaire, et ses intents et permissions Discord.",
        "category",
        "count",
      ),
    },
    hero: {
      eyebrow: "Documentation",
      title: "Référence des blocs",
      subtitle:
        "Tous les blocs de l'éditeur, par catégorie de la palette : ce qu'ils font, si les bots Free peuvent les utiliser, et ce dont Discord a besoin pour qu'ils fonctionnent.",
    },
    blocksCount: message.fr("{count, plural, =1 {# bloc} other {# blocs}}", "count"),
    categories: {
      interactions: {
        name: "Commandes et clics",
        intro:
          "Ce qui démarre une exécution quand un membre agit : commandes slash et leurs options, menus de membre et de message, boutons, menus de choix et formulaires. Les bots Free peuvent tous les utiliser.",
      },
      "gateway-events": {
        name: "Événements",
        intro:
          "Ce qui démarre une exécution quand il se passe quelque chose sur le serveur : un message, une réaction, l'arrivée d'un membre, une date, un webhook. Le bot doit être connecté à Discord : ils nécessitent Pro, Ultra ou Max.",
      },
      "logic-and-state": {
        name: "Logique",
        intro: "Choisir quoi faire : conditions, comparaisons et vérifications d'une valeur.",
      },
      flow: {
        name: "Contrôle",
        intro:
          "Décider de la suite d'une exécution : attentes, boucles, limites et réactions aux erreurs.",
      },
      functions: {
        name: "Sous-flux et tâches",
        intro:
          "Des actions à réutiliser : sous-flux, événements personnalisés et tâches à lancer plus tard.",
      },
      variables: {
        name: "Variables",
        intro:
          "Retenir des valeurs d'une exécution à l'autre : pour un membre, un salon, un serveur ou tout le bot, avec des listes, des objets et des scores.",
      },
      context: {
        name: "Infos Discord",
        intro:
          "Ce que le bot sait de l'exécution : les options et formulaires remplis, qui est le membre, où cela se passe, et ce qu'il peut chercher sur Discord.",
      },
      text: {
        name: "Texte",
        intro:
          "Écrire, regrouper, modifier et chercher des textes, expressions régulières comprises.",
      },
      numbers: {
        name: "Nombres",
        intro: "Nombres entiers et décimaux : calculer, arrondir, tirer au hasard, convertir.",
      },
      lists: {
        name: "Listes",
        intro:
          "Plusieurs valeurs dans l'ordre : créer une liste, la lire, la modifier, ou en tirer une d'un texte.",
      },
      objects: {
        name: "Objets et JSON",
        intro:
          "Des valeurs qui portent chacune un nom, et le JSON, le format de réponse des services web.",
      },
      dates: {
        name: "Dates et heures",
        intro:
          "La date actuelle, les fuseaux horaires, les durées, et les dates que Discord affiche à l'heure de chacun.",
      },
      messages: {
        name: "Messages",
        intro:
          "Répondre, envoyer, modifier et supprimer des messages, avec sondages, fichiers et réactions.",
      },
      embeds: {
        name: "Embeds",
        intro: "Des cartes riches avec titre, champs, images, auteur et pied de page.",
      },
      components: {
        name: "Boutons, menus et formulaires",
        intro:
          "Des boutons et des menus à joindre à un message, et des formulaires à ouvrir sur un clic.",
      },
      "channels-and-threads": {
        name: "Salons et fils",
        intro:
          "Créer, modifier et supprimer des salons et des fils, et régler les permissions d'un salon.",
      },
      "guild-and-members": {
        name: "Rôles et serveur",
        intro:
          "Donner et retirer des rôles, et gérer les emojis, les autocollants et les réglages du serveur.",
      },
      moderation: {
        name: "Modération",
        intro:
          "Exclusions temporaires, expulsions, bannissements, pseudos, modération vocale, règles AutoMod et nettoyage des messages.",
      },
      "webhooks-and-events": {
        name: "Invitations et événements programmés",
        intro: "Invitations, événements programmés du serveur, conférences et webhooks Discord.",
      },
      network: {
        name: "HTTP et webhooks",
        intro: "Appeler des services web, et lire les webhooks qu'ils vous envoient ou y répondre.",
      },
      organisation: {
        name: "Notes et débogage",
        intro:
          "Des notes et des sections pour garder un programme lisible, et un journal, des compteurs et des alertes pour le suivre.",
      },
    },
    block: {
      free: "Tous les plans",
      freeHint: "Les bots Free peuvent utiliser ce bloc.",
      pro: "Pro",
      proHint: "Ce bloc nécessite Pro, Ultra ou Max.",
      discord: "Discord",
      transport: {
        gateway: "Événement gateway",
        interaction: "Interaction",
        rest: "Appel d'API",
        runtime: "Exécuté par Disblock",
      },
      intents: "Intents",
      privileged: "Privilégié : activez-le dans le Discord Developer Portal.",
      permissions: "Permissions du bot pour ce type d'action",
      anchor: message.fr("Lien vers {label}", "label"),
    },
    previous: "Catégorie précédente",
    next: "Catégorie suivante",
    allCategories: "Toutes les catégories",
    searchHeading: "Blocs",
  },
};

const loadedBlockDescriptions = new Map<Locale, Promise<Record<string, string> | null>>();

/**
 * The blocks' descriptions in a language other than English, or null for English, which
 * `blockReference.json` holds. Loaded once per language and read with `use`, like the articles.
 * A translated language's file is keyed by block type, like the French one.
 */
export function loadBlockDescriptions(locale: Locale): Promise<Record<string, string> | null> {
  let descriptions = loadedBlockDescriptions.get(locale);
  if (!descriptions) {
    descriptions =
      locale === "en"
        ? Promise.resolve(null)
        : locale === "fr"
          ? import("./blockReference.fr.ts").then((mod) => mod.BLOCK_DESCRIPTIONS_FR)
          : loadLocale(locale).then(() => catalogEntries(locale, "blockDescriptions"));
    loadedBlockDescriptions.set(locale, descriptions);
  }
  return descriptions;
}

/** The file of a language's descriptions, as the bundle names a chunk's module. */
export function blockDescriptionSources(locale: Locale): string[] {
  return locale === "en"
    ? []
    : locale === "fr"
      ? ["src/data/blockReference.fr.ts"]
      : [`src/i18n/${locale}/blockDescriptions.json`];
}
