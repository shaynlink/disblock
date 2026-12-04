/**
 * The block reference's page text, in English and French. The blocks' own descriptions are
 * in `blockReference.json` (English) and `blockReference.fr.ts` (French, a chunk of its own).
 */
import type { BlockCategorySlug } from "./blockCategories.ts";
import type { Locale } from "./publicRoutes.ts";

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

export const BLOCK_REFERENCE_COPY: Record<Locale, BlockReferenceCopy> = {
  en: {
    title: "Block reference",
    seo: {
      indexTitle: "Block reference — every Disblock block, by category",
      indexDescription:
        "Every block of the Disblock editor: triggers, options, logic, values, variables, messages, embeds, components, server actions, moderation and flow, with the plan and Discord intents each one needs.",
      categoryTitle: (category) => `${category} blocks — Disblock block reference`,
      categoryDescription: (category, count) =>
        `The ${count} ${category.toLowerCase()} blocks of the Disblock editor: what each one does, the plan it needs, and its Discord intents and permissions.`,
    },
    hero: {
      eyebrow: "Documentation",
      title: "Block reference",
      subtitle:
        "Every block of the editor, by palette category: what it does, whether Free bots can use it, and what Discord needs for it to work.",
    },
    blocksCount: (count) => (count === 1 ? "1 block" : `${count} blocks`),
    categories: {
      interactions: {
        name: "Interactions",
        intro:
          "Triggers Discord sends to your bot over HTTP: slash commands, context menus, buttons, select menus and modals. Free bots use them all.",
      },
      "gateway-events": {
        name: "Gateway events",
        intro:
          "Triggers that need the bot connected to Discord's gateway, like a member joining or a message being posted, plus scheduled tasks. They need Pro, Ultra or Max.",
      },
      "interaction-options": {
        name: "Command options",
        intro:
          "The options members fill in when they run a slash command, and their fixed choices.",
      },
      "logic-and-state": {
        name: "Logic",
        intro:
          "Conditions and branches: compare values, check roles and permissions, combine tests.",
      },
      organisation: {
        name: "Organisation",
        intro:
          "Comments, regions and other editor-only blocks that keep a program understandable without changing its behaviour.",
      },
      values: {
        name: "Values",
        intro:
          "Text, numbers and what members sent: options, menu choices, modal fields, random numbers and list helpers.",
      },
      variables: {
        name: "Variables",
        intro:
          "Read and change variables. Member and server variables are saved between runs; this run's variables are not.",
      },
      messages: {
        name: "Messages",
        intro: "Reply, send, edit and delete messages, with polls, files, reactions and webhooks.",
      },
      embeds: {
        name: "Embeds",
        intro: "Rich cards with a title, fields, images, an author and a footer.",
      },
      components: {
        name: "Components",
        intro: "Buttons, select menus and modals to attach to a message or open on a click.",
      },
      "channels-and-threads": {
        name: "Channels and threads",
        intro: "Create, update and delete channels and threads, and set channel permissions.",
      },
      "webhooks-and-events": {
        name: "Invites, events and webhooks",
        intro: "Invites, scheduled events, webhooks and Stage instances.",
      },
      "guild-and-members": {
        name: "Roles",
        intro: "Give and remove roles, and create or delete them.",
      },
      moderation: {
        name: "Moderation",
        intro:
          "Timeouts, kicks, bans, nicknames, voice moderation, AutoMod rules and message clean-up.",
      },
      flow: {
        name: "Flow",
        intro:
          "Loops, cooldowns, waits, HTTP requests and subflows: how a run moves from one block to the next.",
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
      anchor: (label) => `Link to ${label}`,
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
      categoryTitle: (category) => `Blocs ${category} — référence des blocs Disblock`,
      categoryDescription: (category, count) =>
        `Les ${count} blocs ${category} de l'éditeur Disblock : ce que fait chacun, le plan nécessaire, et ses intents et permissions Discord.`,
    },
    hero: {
      eyebrow: "Documentation",
      title: "Référence des blocs",
      subtitle:
        "Tous les blocs de l'éditeur, par catégorie de la palette : ce qu'ils font, si les bots Free peuvent les utiliser, et ce dont Discord a besoin pour qu'ils fonctionnent.",
    },
    blocksCount: (count) => (count === 1 ? "1 bloc" : `${count} blocs`),
    categories: {
      interactions: {
        name: "Interactions",
        intro:
          "Les déclencheurs que Discord envoie à votre bot en HTTP : commandes slash, menus contextuels, boutons, menus déroulants et formulaires. Les bots Free peuvent tous les utiliser.",
      },
      "gateway-events": {
        name: "Événements gateway",
        intro:
          "Les déclencheurs qui demandent une connexion du bot à la gateway Discord, comme l'arrivée d'un membre ou un nouveau message, ainsi que les tâches programmées. Ils nécessitent Pro, Ultra ou Max.",
      },
      "interaction-options": {
        name: "Options de commande",
        intro:
          "Les options que les membres remplissent en lançant une commande slash, et leurs choix fixes.",
      },
      "logic-and-state": {
        name: "Logique",
        intro:
          "Conditions et branches : comparer des valeurs, vérifier rôles et permissions, combiner des tests.",
      },
      organisation: {
        name: "Organisation",
        intro:
          "Commentaires, régions et autres blocs d'éditeur qui rendent un programme lisible sans modifier son comportement.",
      },
      values: {
        name: "Valeurs",
        intro:
          "Texte, nombres et ce que les membres ont envoyé : options, choix de menu, champs de formulaire, nombres aléatoires et listes.",
      },
      variables: {
        name: "Variables",
        intro:
          "Lire et modifier des variables. Celles de membre et de serveur sont gardées d'une exécution à l'autre ; celles de l'exécution, non.",
      },
      messages: {
        name: "Messages",
        intro:
          "Répondre, envoyer, modifier et supprimer des messages, avec sondages, fichiers, réactions et webhooks.",
      },
      embeds: {
        name: "Embeds",
        intro: "Des cartes riches avec titre, champs, images, auteur et pied de page.",
      },
      components: {
        name: "Composants",
        intro:
          "Boutons, menus déroulants et formulaires à joindre à un message ou à ouvrir sur un clic.",
      },
      "channels-and-threads": {
        name: "Salons et fils",
        intro:
          "Créer, modifier et supprimer des salons et des fils, et régler les permissions d'un salon.",
      },
      "webhooks-and-events": {
        name: "Invitations, événements et webhooks",
        intro: "Invitations, événements programmés, webhooks et conférences Stage.",
      },
      "guild-and-members": {
        name: "Rôles",
        intro: "Donner et retirer des rôles, et en créer ou en supprimer.",
      },
      moderation: {
        name: "Modération",
        intro:
          "Exclusions temporaires, expulsions, bannissements, pseudos, modération vocale, règles AutoMod et nettoyage des messages.",
      },
      flow: {
        name: "Flux",
        intro:
          "Boucles, délais d'attente, pauses, requêtes HTTP et sous-flux : comment une exécution passe d'un bloc au suivant.",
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
      anchor: (label) => `Lien vers ${label}`,
    },
    previous: "Catégorie précédente",
    next: "Catégorie suivante",
    allCategories: "Toutes les catégories",
    searchHeading: "Blocs",
  },
};

const BLOCK_DESCRIPTION_LOADERS: Record<Locale, () => Promise<Record<string, string> | null>> = {
  en: () => Promise.resolve(null),
  fr: () => import("./blockReference.fr.ts").then((mod) => mod.BLOCK_DESCRIPTIONS_FR),
};

const loadedBlockDescriptions = new Map<Locale, Promise<Record<string, string> | null>>();

/**
 * The blocks' descriptions in a language other than English, or null for English, which
 * `blockReference.json` holds. Loaded once per language and read with `use`, like the articles.
 */
export function loadBlockDescriptions(locale: Locale): Promise<Record<string, string> | null> {
  let descriptions = loadedBlockDescriptions.get(locale);
  if (!descriptions) {
    descriptions = BLOCK_DESCRIPTION_LOADERS[locale]();
    loadedBlockDescriptions.set(locale, descriptions);
  }
  return descriptions;
}

/** The source file of each language's descriptions, as the bundle names a chunk's module. */
export const BLOCK_DESCRIPTION_SOURCES: Record<Locale, string | null> = {
  en: null,
  fr: "src/data/blockReference.fr.ts",
};
