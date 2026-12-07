import type { ShowcaseBlock } from "./landingData.ts";
import { SITE_COPY, type SiteCopy } from "./siteCopy.ts";
import type { DocSectionId, DocSlug } from "./docsMeta.ts";
import type { Locale } from "./publicRoutes.ts";

/*
 * The help center and the documentation articles. Article text supports a small inline
 * syntax, rendered by `DocInline`: `code`, **bold**, [[kind:label]] for a block drawn in its
 * editor category colour, and [label](target) where the target is an article slug or a public
 * page ("help", "privacy"…), optionally with #anchor, an in-page #anchor, or an https URL.
 */

/** A block named in running text: `[[action:reply]]`, with one of the editor's categories. */
export const INLINE_BLOCK_PATTERN =
  /\[\[(trigger|option|action|role|logic|variable|flow):([^\]]+)\]\]/g;

export type DocBlock =
  | { type: "p"; text: string }
  | { type: "list"; items: string[]; ordered?: boolean }
  | { type: "steps"; items: Array<{ title: string; text: string }> }
  | { type: "callout"; tone: "tip" | "note" | "warning"; title: string; text: string }
  | { type: "table"; head: string[]; rows: string[][] }
  | { type: "blocks"; caption: string; blocks: ShowcaseBlock[] }
  | { type: "keys"; items: Array<{ keys: string[]; label: string }> }
  | { type: "qa"; items: Array<{ id: string; question: string; answer: string[] }> };

export interface DocArticleSection {
  /** Anchor of the section heading, stable across locales. */
  id: string;
  heading: string;
  blocks: DocBlock[];
}

export interface DocArticle {
  title: string;
  summary: string;
  seoTitle: string;
  seoDescription: string;
  sections: DocArticleSection[];
}

/** Every article of one language. */
export type DocArticles = Record<DocSlug, DocArticle>;

export interface HelpCopy {
  seo: { title: string; description: string };
  nav: SiteCopy["help"]["nav"];
  hero: {
    eyebrow: string;
    title: string;
    subtitle: string;
    searchLabel: string;
    searchPlaceholder: string;
    searchShortcut: string;
    resultsLabel: string;
    noResults: string;
    noResultsHint: string;
    popularLabel: string;
  };
  sections: Record<DocSectionId, { title: string; description: string }>;
  browse: {
    eyebrow: string;
    title: string;
    articlesCount: (count: number) => string;
    /** The card that leads to the free tools, next to the block reference's. */
    tools: { title: string; text: string };
  };
  quickStart: {
    eyebrow: string;
    title: string;
    subtitle: string;
    cta: string;
    steps: Array<{ title: string; text: string; slug: DocSlug }>;
  };
  commonIssues: { eyebrow: string; title: string; subtitle: string; viewAll: string };
  contact: {
    title: string;
    text: string;
    emailCta: string;
    noEmailText: string;
    legalCta: string;
    communityNote: string;
  };
  article: SiteCopy["help"]["article"];
}

export const HELP_COPY: Record<Locale, HelpCopy> = {
  en: {
    seo: {
      title: "Help center & documentation — Disblock",
      description:
        "Guides for building, hosting and debugging Discord bots with Disblock: first bot, block editor, triggers, variables, placeholders, intents, billing and troubleshooting.",
    },
    nav: SITE_COPY.en.help.nav,
    hero: {
      eyebrow: "Help center",
      title: "How can we help?",
      subtitle:
        "Guides for every step, from pasting your first bot token to debugging a trigger that never fires.",
      searchLabel: "Search the documentation",
      searchPlaceholder: "Search: intents, cooldown, {member:points}, billing…",
      searchShortcut: "/",
      resultsLabel: "Search results",
      noResults: "Nothing matches that search.",
      noResultsHint: "Try a block name, a placeholder or an error message.",
      popularLabel: "Popular:",
    },
    sections: {
      start: {
        title: "Get started",
        description: "Connect a Discord bot, find your way around the editor and go live.",
      },
      build: {
        title: "Build with blocks",
        description: "Triggers, logic, saved variables, messages, embeds and placeholders.",
      },
      run: {
        title: "Run and debug",
        description: "Simulate flows, read the activity log and set up Discord correctly.",
      },
      account: {
        title: "Account and billing",
        description: "Plans and limits, security, your data, and fixes for common problems.",
      },
    },
    browse: {
      eyebrow: "Documentation",
      title: "Browse by topic",
      articlesCount: (count) => (count === 1 ? "1 article" : `${count} articles`),
      tools: {
        title: "Free Discord tools",
        text: "Build an embed, work out permissions, generate timestamps and preview formatting, without an account.",
      },
    },
    quickStart: {
      eyebrow: "Quick start",
      title: "Your first bot in four steps",
      subtitle: "About ten minutes, no code and nothing to install.",
      cta: "Read the full guide",
      steps: [
        {
          title: "Create a Discord application",
          text: "In the Discord Developer Portal, then copy its bot token.",
          slug: "getting-started",
        },
        {
          title: "Connect it to Disblock",
          text: "Paste the token in Bots → New bot. It is encrypted right away.",
          slug: "getting-started",
        },
        {
          title: "Snap your blocks",
          text: "Start from a template or a slash command trigger.",
          slug: "block-editor",
        },
        {
          title: "Save and invite",
          text: "Saving deploys in seconds. Invite the bot from Settings.",
          slug: "discord-setup",
        },
      ],
    },
    commonIssues: {
      eyebrow: "Troubleshooting",
      title: "Common problems",
      subtitle: "The fixes we are asked about most.",
      viewAll: "All troubleshooting",
    },
    contact: {
      title: "Still stuck?",
      text: "Write to us with your bot's application ID and what you expected to happen. A human reads every message.",
      emailCta: "Email support",
      noEmailText:
        "Our contact details are listed in the legal notice. Include your bot's application ID and what you expected to happen.",
      legalCta: "Contact details",
      communityNote: "A community Discord server and a status page are coming with the launch.",
    },
    article: SITE_COPY.en.help.article,
  },
  fr: {
    seo: {
      title: "Centre d'aide et documentation — Disblock",
      description:
        "Guides pour créer, héberger et déboguer vos bots Discord avec Disblock : premier bot, éditeur de blocs, déclencheurs, variables, placeholders, intents, facturation et dépannage.",
    },
    nav: SITE_COPY.fr.help.nav,
    hero: {
      eyebrow: "Centre d'aide",
      title: "Comment pouvons-nous vous aider ?",
      subtitle:
        "Des guides pour chaque étape, du premier token de bot collé jusqu'au déclencheur qui ne se lance jamais.",
      searchLabel: "Rechercher dans la documentation",
      searchPlaceholder: "Rechercher : intents, cooldown, {member:points}, facturation…",
      searchShortcut: "/",
      resultsLabel: "Résultats de recherche",
      noResults: "Aucun résultat pour cette recherche.",
      noResultsHint: "Essayez un nom de bloc, un placeholder ou un message d'erreur.",
      popularLabel: "Populaire :",
    },
    sections: {
      start: {
        title: "Bien démarrer",
        description: "Connectez un bot Discord, prenez l'éditeur en main et mettez-le en ligne.",
      },
      build: {
        title: "Créer avec les blocs",
        description: "Déclencheurs, logique, variables, messages, embeds et placeholders.",
      },
      run: {
        title: "Exécuter et déboguer",
        description: "Simulez vos flux, lisez l'activité et configurez Discord correctement.",
      },
      account: {
        title: "Compte et facturation",
        description:
          "Offres et limites, sécurité, vos données et solutions aux problèmes courants.",
      },
    },
    browse: {
      eyebrow: "Documentation",
      title: "Parcourir par thème",
      articlesCount: (count) => (count === 1 ? "1 article" : `${count} articles`),
      tools: {
        title: "Outils Discord gratuits",
        text: "Créez un embed, calculez des permissions, générez des timestamps et prévisualisez la mise en forme, sans compte.",
      },
    },
    quickStart: {
      eyebrow: "Démarrage rapide",
      title: "Votre premier bot en quatre étapes",
      subtitle: "Une dizaine de minutes, sans code et sans rien installer.",
      cta: "Lire le guide complet",
      steps: [
        {
          title: "Créez une application Discord",
          text: "Dans le Discord Developer Portal, puis copiez le token du bot.",
          slug: "getting-started",
        },
        {
          title: "Connectez-la à Disblock",
          text: "Collez le token dans Bots → Nouveau bot. Il est chiffré aussitôt.",
          slug: "getting-started",
        },
        {
          title: "Assemblez vos blocs",
          text: "Partez d'un modèle ou d'un déclencheur de commande slash.",
          slug: "block-editor",
        },
        {
          title: "Enregistrez et invitez",
          text: "L'enregistrement déploie en quelques secondes. Invitez le bot depuis Paramètres.",
          slug: "discord-setup",
        },
      ],
    },
    commonIssues: {
      eyebrow: "Dépannage",
      title: "Problèmes fréquents",
      subtitle: "Les solutions qu'on nous demande le plus souvent.",
      viewAll: "Tout le dépannage",
    },
    contact: {
      title: "Toujours bloqué ?",
      text: "Écrivez-nous avec l'ID d'application de votre bot et ce que vous attendiez. Chaque message est lu par une personne.",
      emailCta: "Écrire au support",
      noEmailText:
        "Nos coordonnées figurent dans les mentions légales. Indiquez l'ID d'application de votre bot et ce que vous attendiez.",
      legalCta: "Coordonnées",
      communityNote:
        "Un serveur Discord communautaire et une page de statut arrivent avec le lancement.",
    },
    article: SITE_COPY.fr.help.article,
  },
};

/** Search terms shown under the help center's search field, each opening an article. */
export const HELP_POPULAR: Record<
  Locale,
  Array<{ label: string; slug: DocSlug; anchor?: string }>
> = {
  en: [
    { label: "Privileged intents", slug: "discord-setup", anchor: "privileged-intents" },
    { label: "Placeholders", slug: "messages-and-placeholders", anchor: "placeholders" },
    { label: "Saved variables", slug: "logic-and-variables", anchor: "variables" },
    { label: "Plans", slug: "plans-and-billing", anchor: "plans" },
  ],
  fr: [
    { label: "Intents privilégiés", slug: "discord-setup", anchor: "privileged-intents" },
    { label: "Placeholders", slug: "messages-and-placeholders", anchor: "placeholders" },
    { label: "Variables sauvegardées", slug: "logic-and-variables", anchor: "variables" },
    { label: "Offres", slug: "plans-and-billing", anchor: "plans" },
  ],
};

/** Troubleshooting entries featured on the help center, by their anchor in that article. */
export const HELP_COMMON_ISSUES: readonly string[] = [
  "command-missing",
  "events-never-fire",
  "missing-permissions",
  "interaction-failed",
];

/** Plain text of an inline string: markup removed, link labels kept. */
export function stripInline(text: string): string {
  return text
    .replace(INLINE_BLOCK_PATTERN, "$2")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replaceAll("**", "")
    .replaceAll("`", "");
}

function blockText(block: DocBlock): string[] {
  switch (block.type) {
    case "p":
      return [block.text];
    case "list":
      return block.items;
    case "steps":
      return block.items.flatMap((item) => [item.title, item.text]);
    case "callout":
      return [block.title, block.text];
    case "table":
      return [...block.head, ...block.rows.flat()];
    case "blocks":
      return [block.caption, ...block.blocks.flatMap((item) => [item.label, item.detail])];
    case "keys":
      return block.items.map((item) => item.label);
    case "qa":
      return block.items.flatMap((item) => [item.question, ...item.answer]);
  }
}

/** Every piece of text an article section shows, plain. */
export function sectionText(section: DocArticleSection): string {
  return [section.heading, ...section.blocks.flatMap(blockText)].map(stripInline).join(" ");
}

/** Reading time at about 200 words a minute, never under one minute. */
export function readingMinutes(article: DocArticle): number {
  const words = [article.title, article.summary, ...article.sections.map(sectionText)]
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}
