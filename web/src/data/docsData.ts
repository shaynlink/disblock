import type { Locale, ShowcaseBlock } from "./landingData.ts";

/*
 * The help center and the documentation articles. Article text supports a small inline
 * syntax, rendered by `DocInline`: `code`, **bold**, [[kind:label]] for a block drawn in its
 * editor category colour, and [label](target) where the target is an article slug or a public
 * page ("help", "privacy"…), optionally with #anchor, an in-page #anchor, or an https URL.
 */

/** A block named in running text: `[[action:reply]]`, with one of the editor's categories. */
export const INLINE_BLOCK_PATTERN =
  /\[\[(trigger|option|action|role|logic|variable|flow):([^\]]+)\]\]/g;

export const DOC_SECTION_IDS = ["start", "build", "run", "account"] as const;
export type DocSectionId = (typeof DOC_SECTION_IDS)[number];

export const DOC_SLUGS = [
  "getting-started",
  "block-editor",
  "triggers",
  "logic-and-variables",
  "messages-and-placeholders",
  "testing-and-activity",
  "discord-setup",
  "plans-and-billing",
  "security-and-data",
  "troubleshooting",
] as const;
export type DocSlug = (typeof DOC_SLUGS)[number];

/** When each article last changed: update its date with its text (sitemap `lastmod`). */
export const DOC_UPDATED: Record<DocSlug, string> = {
  "getting-started": "2026-12-03",
  "block-editor": "2026-12-03",
  triggers: "2026-12-03",
  "logic-and-variables": "2026-12-03",
  "messages-and-placeholders": "2026-12-03",
  "testing-and-activity": "2026-12-03",
  "discord-setup": "2026-12-03",
  "plans-and-billing": "2026-12-03",
  "security-and-data": "2026-12-03",
  troubleshooting: "2026-12-03",
};

/** Which section each article belongs to, in reading order. */
export const DOC_SECTION_ARTICLES: Record<DocSectionId, readonly DocSlug[]> = {
  start: ["getting-started", "block-editor"],
  build: ["triggers", "logic-and-variables", "messages-and-placeholders"],
  run: ["testing-and-activity", "discord-setup"],
  account: ["plans-and-billing", "security-and-data", "troubleshooting"],
};

/** Block colour of each section, so the docs read like the editor's palette. */
export const DOC_SECTION_COLOURS: Record<DocSectionId, string> = {
  start: "var(--block-trigger)",
  build: "var(--block-logic)",
  run: "var(--block-action)",
  account: "var(--block-variable)",
};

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

export interface HelpCopy {
  seo: { title: string; description: string };
  nav: {
    helpCenter: string;
    docs: string;
    backToHome: string;
    signIn: string;
    openDashboard: string;
  };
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
  browse: { eyebrow: string; title: string; articlesCount: (count: number) => string };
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
  article: {
    breadcrumb: string;
    onThisPage: string;
    browseDocs: string;
    readingTime: (minutes: number) => string;
    previous: string;
    next: string;
    stillStuck: string;
    stillStuckText: string;
    stillStuckCta: string;
    calloutLabels: Record<"tip" | "note" | "warning", string>;
    docsNav: string;
    exampleLabel: string;
  };
}

export const HELP_COPY: Record<Locale, HelpCopy> = {
  en: {
    seo: {
      title: "Help center & documentation — Disblock",
      description:
        "Guides for building, hosting and debugging Discord bots with Disblock: first bot, block editor, triggers, variables, placeholders, intents, billing and troubleshooting.",
    },
    nav: {
      helpCenter: "Help center",
      docs: "Documentation",
      backToHome: "Back to home",
      signIn: "Sign in with Discord",
      openDashboard: "Open dashboard",
    },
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
    article: {
      breadcrumb: "Breadcrumb",
      onThisPage: "On this page",
      browseDocs: "Browse the documentation",
      readingTime: (minutes) => `${minutes} min read`,
      previous: "Previous",
      next: "Next",
      stillStuck: "Didn't find your answer?",
      stillStuckText: "Search every guide from the help center, or contact us.",
      stillStuckCta: "Go to the help center",
      calloutLabels: { tip: "Tip", note: "Good to know", warning: "Careful" },
      docsNav: "Documentation",
      exampleLabel: "Example",
    },
  },
  fr: {
    seo: {
      title: "Centre d'aide et documentation — Disblock",
      description:
        "Guides pour créer, héberger et déboguer vos bots Discord avec Disblock : premier bot, éditeur de blocs, déclencheurs, variables, placeholders, intents, facturation et dépannage.",
    },
    nav: {
      helpCenter: "Centre d'aide",
      docs: "Documentation",
      backToHome: "Retour à l'accueil",
      signIn: "Connexion avec Discord",
      openDashboard: "Ouvrir le tableau de bord",
    },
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
    article: {
      breadcrumb: "Fil d'Ariane",
      onThisPage: "Sur cette page",
      browseDocs: "Parcourir la documentation",
      readingTime: (minutes) => `${minutes} min de lecture`,
      previous: "Précédent",
      next: "Suivant",
      stillStuck: "Vous n'avez pas trouvé votre réponse ?",
      stillStuckText: "Cherchez dans tous les guides depuis le centre d'aide, ou contactez-nous.",
      stillStuckCta: "Aller au centre d'aide",
      calloutLabels: { tip: "Astuce", note: "Bon à savoir", warning: "Attention" },
      docsNav: "Documentation",
      exampleLabel: "Exemple",
    },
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

export const DOCS_COPY: Record<Locale, Record<DocSlug, DocArticle>> = {
  en: {
    "getting-started": {
      title: "Create and host your first bot",
      summary:
        "Create a Discord application, connect it to Disblock, build a first command and invite the bot to your server.",
      seoTitle: "Create your first Discord bot with Disblock — Docs",
      seoDescription:
        "Step by step: create a Discord application, connect its token to Disblock, build a slash command with blocks and invite the bot to your server.",
      sections: [
        {
          id: "before-you-start",
          heading: "Before you start",
          blocks: [
            {
              type: "p",
              text: "You need a Discord account and a server where you have the **Manage Server** permission, so you can invite the bot. Nothing else: Disblock runs in your browser and hosts the bot for you, around the clock.",
            },
            {
              type: "p",
              text: "A Discord bot is an **application** you own in the Discord Developer Portal. Disblock never creates it for you: you keep full ownership, and can take it elsewhere at any time.",
            },
          ],
        },
        {
          id: "connect",
          heading: "Create the application and connect it",
          blocks: [
            {
              type: "steps",
              items: [
                {
                  title: "Sign in to Disblock with Discord",
                  text: "Disblock only asks Discord for your identity. It never reads your messages or servers.",
                },
                {
                  title: "Create an application",
                  text: "Open the [Discord Developer Portal](https://discord.com/developers/applications), click **New Application** and give it the name your members will see.",
                },
                {
                  title: "Copy the bot token",
                  text: "In the application's **Bot** page, click **Reset Token**, confirm, and copy the token Discord shows once.",
                },
                {
                  title: "Paste it in Disblock",
                  text: "In **Bots**, click **New bot**, paste the token and click **Connect**. Disblock checks it with Discord, encrypts it and opens the bot's settings.",
                },
              ],
            },
            {
              type: "callout",
              tone: "warning",
              title: "Treat the token like a password",
              text: "Anyone holding it controls your bot. Never paste it in a channel or a screenshot. If it leaks, reset it in the Developer Portal and paste the new one in **Settings → Bot token**: your blocks and variables are kept.",
            },
          ],
        },
        {
          id: "first-command",
          heading: "Build a first command",
          blocks: [
            {
              type: "p",
              text: "Open the bot's **Blocks** page. Drag a [[trigger:when /… is used]] trigger from **Interactions** onto the canvas, name the command, then snap a [[action:reply]] block into its `do` slot.",
            },
            {
              type: "blocks",
              caption: "A /hello command that greets whoever runs it.",
              blocks: [
                { kind: "trigger", label: "when /hello is used", detail: "Say hello" },
                { kind: "action", label: "reply", detail: "Hey {user}, welcome!", indent: 1 },
              ],
            },
            {
              type: "p",
              text: "Prefer a head start? **Templates** loads a complete bot (welcome messages, levels, reaction roles, moderation, tickets…) that you can adapt. See [the block editor](block-editor#templates).",
            },
          ],
        },
        {
          id: "save",
          heading: "Save: your bot is live",
          blocks: [
            {
              type: "p",
              text: "Click **Save** or press `⌘/Ctrl + S`. In a few seconds Disblock:",
            },
            {
              type: "list",
              ordered: true,
              items: [
                "validates every block and points to the faulty one if something is missing;",
                "registers your slash commands with Discord;",
                "swaps the new program into the running bot, without disconnecting it.",
              ],
            },
            {
              type: "callout",
              tone: "note",
              title: "Disblock owns the bot's slash commands",
              text: "From now on, the commands registered for this application are the ones in your blocks. Commands you created elsewhere for the same application are replaced on save.",
            },
          ],
        },
        {
          id: "invite",
          heading: "Invite the bot to your server",
          blocks: [
            {
              type: "p",
              text: "In **Settings → Servers**, click **Add to a server**. The invite link already asks for the permissions your blocks need, and nothing more. Pick your server in Discord and authorize.",
            },
            {
              type: "p",
              text: "Type `/hello` in any channel: your bot answers. If a trigger listens to member or message events, enable its [privileged intents](discord-setup#privileged-intents) first.",
            },
          ],
        },
      ],
    },
    "block-editor": {
      title: "Tour of the block editor",
      summary:
        "Where everything is in the editor: the palette, the canvas, the side panel, templates, history and shortcuts.",
      seoTitle: "The Disblock block editor — Docs",
      seoDescription:
        "Learn the Disblock block editor: palette and search, stacking blocks, validation, templates, version history, local drafts, import and export, and keyboard shortcuts.",
      sections: [
        {
          id: "layout",
          heading: "The layout",
          blocks: [
            {
              type: "table",
              head: ["Area", "What it is for"],
              rows: [
                [
                  "Palette (left)",
                  "Every block, grouped by category: interactions, gateway events, logic, values, variables, messages, embeds, components, moderation, flow…",
                ],
                [
                  "Canvas (centre)",
                  "Your bot. Each stack starts with a trigger and runs from top to bottom.",
                ],
                [
                  "Side panel (right)",
                  "**Valid** lists problems, **Preview** renders replies like Discord, **Simulate** runs a trigger, **JSON** shows the program, **Block** details the selection.",
                ],
                [
                  "Toolbar (top)",
                  "History, Templates, Find block, Jump, Outline, Embed Builder, Import / Export, Docs and Save.",
                ],
              ],
            },
          ],
        },
        {
          id: "stacking",
          heading: "How blocks fit together",
          blocks: [
            {
              type: "list",
              items: [
                "**Triggers** have a rounded cap: they start a stack and nothing snaps above them.",
                "**Actions** snap one below the other and run in that order.",
                "**C-shaped blocks** ([[logic:if]], loops, [[flow:cooldown]], a command's `do` slot) hold other blocks inside their mouth.",
                "**Values** are round slots plugged into other blocks: text, numbers, comparisons, variables.",
              ],
            },
            {
              type: "p",
              text: "A block's shape tells you where it fits: if it does not snap, it does not belong there. Right-click a block to duplicate, disable, delete or get help on it.",
            },
          ],
        },
        {
          id: "find",
          heading: "Find a block fast",
          blocks: [
            {
              type: "p",
              text: 'Press `⌘/Ctrl + K` (or `/`) and type what you want to do: "ban", "embed", "cooldown". The search tolerates typos and inserts the block where you are working. `⌘/Ctrl + J` jumps to a block already on the canvas, and **Outline** (`⌘/Ctrl + Shift + O`) lists every trigger, subflow and variable, with the ones nothing uses.',
            },
          ],
        },
        {
          id: "templates",
          heading: "Templates",
          blocks: [
            {
              type: "p",
              text: "**Templates** loads a complete, working bot you can adapt: Welcome & Goodbye, Levels & XP, Reaction Roles, Moderation, Support Tickets, Dynamic Tickets, AutoMod & Voice Shield, Events & Invite Hub, and more. Change the texts, channels and roles, then save.",
            },
            {
              type: "p",
              text: "Each template is tagged **Free** or **Pro**. Free templates answer commands, buttons and menus only, so any bot can save them. Pro templates use gateway events, which need [Pro, Ultra or Max](plans-and-billing#plans); on a Free bot their buttons are disabled and the dialog offers the Free version instead:",
            },
            {
              type: "table",
              head: ["Pro template", "Free version"],
              rows: [
                [
                  "Welcome & Goodbye",
                  "Verification Gate: rules with an “I accept” button that gives the member role",
                ],
                ["Levels & XP", "Levels with commands: `/claim-xp` once an hour and `/rank`"],
                ["Reaction Roles", "Role Menu: a select menu that gives or removes a role"],
                [
                  "Moderation",
                  "Moderation Commands: `/warn`, `/mute` and `/kick`, without the keyword filter",
                ],
              ],
            },
          ],
        },
        {
          id: "validation",
          heading: "Validation before saving",
          blocks: [
            {
              type: "p",
              text: "The editor checks your program continuously against Discord's limits. Problems appear on the faulty block and in the **Valid** tab: an empty required field, a command name Discord refuses, a message that is too long, or a trigger that needs a [privileged intent](discord-setup#privileged-intents). A program with errors cannot be saved.",
            },
          ],
        },
        {
          id: "history",
          heading: "Drafts, history and import",
          blocks: [
            {
              type: "list",
              items: [
                "**Drafts**: unsaved changes are kept in this browser, per bot, so closing the tab loses nothing. They stay on your device and are cleared after 30 days.",
                "**History**: every save is a version. Compare any version with the current one and restore it in one click.",
                "**Import / Export**: download the workspace as JSON, or load one, to back it up or copy a bot.",
              ],
            },
            {
              type: "callout",
              tone: "note",
              title: "One editor tab at a time",
              text: "Drafts and preferences belong to one tab. A second editor tab still works, but without them, and it does not save its drafts.",
            },
          ],
        },
        {
          id: "shortcuts",
          heading: "Keyboard shortcuts",
          blocks: [
            {
              type: "keys",
              items: [
                { keys: ["⌘/Ctrl", "K"], label: "Find and insert a block (also /)" },
                { keys: ["⌘/Ctrl", "J"], label: "Jump to a block on the canvas" },
                { keys: ["⌘/Ctrl", "Shift", "O"], label: "Open the workspace outline" },
                { keys: ["⌘/Ctrl", "D"], label: "Duplicate the selected block" },
                { keys: ["⌘/Ctrl", "E"], label: "Enable or disable the selected block" },
                { keys: ["⌘/Ctrl", "Z"], label: "Undo" },
                { keys: ["⌘/Ctrl", "Shift", "Z"], label: "Redo" },
                { keys: ["⌘/Ctrl", "S"], label: "Save and deploy" },
                { keys: ["?"], label: "Show every shortcut" },
              ],
            },
          ],
        },
      ],
    },
    triggers: {
      title: "Triggers: commands, components and events",
      summary:
        "Every stack starts with a trigger. Learn which ones exist, what each one receives and what it needs from Discord.",
      seoTitle: "Discord bot triggers: slash commands, buttons and events — Disblock Docs",
      seoDescription:
        "Slash commands with options, context menus, buttons, select menus, modals, member and message events, schedules and subflows in Disblock.",
      sections: [
        {
          id: "overview",
          heading: "Overview",
          blocks: [
            {
              type: "table",
              head: ["Family", "Examples", "Needs"],
              rows: [
                [
                  "Interactions",
                  "[[trigger:when /… is used]], user and message menus, [[trigger:when button ID … is clicked]], select menus, modals",
                  "Nothing: members start them",
                ],
                [
                  "Gateway events",
                  "member joins or leaves, message contains, reactions, bans, channels, roles, voice, polls, AutoMod",
                  "A paid plan; some need a [privileged intent](discord-setup#privileged-intents)",
                ],
                ["Schedules", "[[trigger:every … minutes / hours / days]]", "A paid plan"],
                [
                  "Subflows",
                  "[[flow:subflow …]], started by [[flow:run subflow …]]",
                  "A trigger that runs it",
                ],
              ],
            },
          ],
        },
        {
          id: "slash-commands",
          heading: "Slash commands",
          blocks: [
            {
              type: "p",
              text: "[[trigger:when /… is used]] registers a native Discord command. Give it a name (lowercase, no spaces), a description shown in Discord's command picker, and choose **who can run** it. Use [[trigger:when /… group … subcommand … is used]] to build commands such as `/ticket open`.",
            },
            {
              type: "p",
              text: "Add **options** in the `options` slot: text, number, member, channel, role, true/false… each with its own name. Read the value anywhere with `{option.NAME}`.",
            },
            {
              type: "blocks",
              caption: "A /warn command with a required member option.",
              blocks: [
                { kind: "trigger", label: "when /warn is used", detail: "Warn a member" },
                { kind: "option", label: "option member", detail: "member · required", indent: 1 },
                {
                  kind: "action",
                  label: "reply",
                  detail: "{option.member} has been warned.",
                  indent: 1,
                },
              ],
            },
          ],
        },
        {
          id: "components",
          heading: "Buttons, select menus and modals",
          blocks: [
            {
              type: "p",
              text: "Messages can carry buttons and select menus, and a command can open a modal. Each component has an **ID** you choose. A matching trigger runs when someone uses it: [[trigger:when button ID … is clicked]], [[trigger:when select menu ID … is chosen]], [[trigger:when modal ID … is submitted]].",
            },
            {
              type: "callout",
              tone: "tip",
              title: "IDs must match exactly",
              text: "The ID on the button and the ID on its trigger must be identical. If a click does nothing, compare both first. Read the choice with `{selected}` and modal fields with `{modal.ID}`.",
            },
            {
              type: "p",
              text: "**Context menus** appear when members right-click a user or a message, under **Apps**: [[trigger:when user menu … is used]] and [[trigger:when message menu … is used]].",
            },
          ],
        },
        {
          id: "gateway-events",
          heading: "Gateway events",
          blocks: [
            {
              type: "p",
              text: "Event triggers run on their own when something happens in a server: a member joins or leaves, a message contains a word, a reaction is added, a member is banned, a channel or role is created, a voice state changes, a poll gets a vote, AutoMod acts…",
            },
            {
              type: "p",
              text: "Disblock asks Discord only for the events your blocks use. Two families are **privileged** and must also be enabled in the Developer Portal: member events ([[trigger:when a member joins]], [[trigger:when a member leaves]], [[trigger:when a member's roles or profile update]]) and message content ([[trigger:when a message contains]], [[trigger:when a message is edited]]). See [intents](discord-setup#privileged-intents).",
            },
            {
              type: "p",
              text: "Event triggers need a connection to Discord that stays open, so they are part of the [paid plans](plans-and-billing#plans): Pro, Ultra and Max. A Free bot answers commands, buttons, menus and modals, and can't save an event trigger.",
            },
          ],
        },
        {
          id: "schedules",
          heading: "Schedules",
          blocks: [
            {
              type: "p",
              text: "[[trigger:every … minutes / hours / days]] runs a stack on a timer: a daily message, a weekly reset of points, a reminder. Scheduled triggers are part of the [paid plans](plans-and-billing#plans): a Free bot cannot save a program that contains one.",
            },
          ],
        },
        {
          id: "subflows",
          heading: "Subflows",
          blocks: [
            {
              type: "p",
              text: "A [[flow:subflow …]] is a named stack you write once and start from several triggers with [[flow:run subflow …]], for example the same logging steps after every moderation command. The **Outline** shows which triggers use each subflow.",
            },
          ],
        },
      ],
    },
    "logic-and-variables": {
      title: "Logic and saved variables",
      summary:
        "Make decisions with conditions, remember values per member or per server, rate-limit with cooldowns and call web APIs.",
      seoTitle: "Logic, variables and cooldowns for Discord bots — Disblock Docs",
      seoDescription:
        "Use if/else, comparisons, role checks and loops; store points per member or per server; add cooldowns and HTTPS requests to your Disblock bot.",
      sections: [
        {
          id: "conditions",
          heading: "Conditions",
          blocks: [
            {
              type: "p",
              text: "[[logic:if / else]] runs blocks only when a condition is true. Build conditions from comparisons (`=`, `≠`, `<`, `≥`…), text checks, [[logic:and / or / not]], [[logic:member has role]] and [[logic:member has permission]]. **Logic & State** and **Values** also hold random numbers, math, lists and loops; **Flow** holds [[flow:wait]] and [[flow:stop]].",
            },
            {
              type: "blocks",
              caption: "Only members with a Staff role can close a ticket.",
              blocks: [
                { kind: "trigger", label: "when /close is used", detail: "Close this ticket" },
                { kind: "logic", label: "if", detail: "member has role Staff", indent: 1 },
                { kind: "action", label: "reply", detail: "Ticket closed.", indent: 2 },
              ],
            },
          ],
        },
        {
          id: "variables",
          heading: "Variables and their scopes",
          blocks: [
            {
              type: "p",
              text: "A variable has a name and a scope, picked in the block's first dropdown. The scope decides who shares the value and how long it lives:",
            },
            {
              type: "table",
              head: ["Scope", "Lives", "Read it in a message"],
              rows: [
                ["this run's", "Until the run ends", "`{var:NAME}`"],
                ["member's", "Forever, one value per member and per server", "`{member:NAME}`"],
                ["server's", "Forever, one value per server", "`{server:NAME}`"],
              ],
            },
            {
              type: "p",
              text: "Member and server variables are **saved variables**: they survive restarts, deploys and new versions of your program. Use them for points, levels, counters or a ticket number.",
            },
            {
              type: "callout",
              tone: "note",
              title: "Free plan limit",
              text: "A Free bot keeps up to 5 saved variables (member and server ones, counted by name). Run variables do not count. Pro, Ultra and Max remove the limit. See [plans](plans-and-billing#plans).",
            },
          ],
        },
        {
          id: "cooldowns",
          heading: "Cooldowns",
          blocks: [
            {
              type: "p",
              text: "[[flow:cooldown … for … s]] rate-limits a flow. Pick a scope (per run, per member or per server) and a name, then put in its `if active do` slot what happens while the cooldown runs, typically an ephemeral reply. Inside, `{cooldown.remaining}` gives the seconds left and `{cooldown.until}` a live Discord countdown.",
            },
            {
              type: "blocks",
              caption: "A daily reward, at most once every 24 hours per member.",
              blocks: [
                { kind: "trigger", label: "when /daily is used", detail: "Claim your reward" },
                { kind: "flow", label: "cooldown member's daily", detail: "86400 s", indent: 1 },
                {
                  kind: "action",
                  label: "reply",
                  detail: "Come back {cooldown.until}",
                  indent: 2,
                },
                { kind: "variable", label: "change member's coins by", detail: "50", indent: 1 },
              ],
            },
          ],
        },
        {
          id: "http",
          heading: "Calling a web API",
          blocks: [
            {
              type: "p",
              text: "The [[flow:HTTP]] block in **Flow** sends a request to an external HTTPS address and makes its answer available to the next blocks: `{http.status}`, `{http.ok}`, `{http.body}` and `{http.json.PATH}` to read one field of a JSON answer.",
            },
          ],
        },
      ],
    },
    "messages-and-placeholders": {
      title: "Messages, embeds and placeholders",
      summary:
        "Reply, send, react and DM; design embeds; and fill your texts with live values using placeholders.",
      seoTitle: "Discord messages, embeds and placeholders — Disblock Docs",
      seoDescription:
        "Send replies and messages, build embeds with buttons, and use placeholders like {user}, {option.NAME} or {member:points} in your Disblock bot.",
      sections: [
        {
          id: "sending",
          heading: "Replying and sending",
          blocks: [
            {
              type: "list",
              items: [
                "[[action:reply]] answers the interaction that started the flow. Tick **ephemeral** so only the member sees the answer.",
                "[[action:send]] posts a message in a channel you choose, for example a welcome channel.",
                "[[action:react with]] adds an emoji to the triggering message; other blocks DM a member, edit or delete messages, pin them or start threads.",
              ],
            },
          ],
        },
        {
          id: "embeds",
          heading: "Embeds and components",
          blocks: [
            {
              type: "p",
              text: "Embeds are the rich cards with a colour bar, title, fields and images. Open **Embed Builder** in the editor's toolbar to design one visually, check it in **Preview**, then insert it. Attach buttons and select menus with the **Interactions · Components** blocks, and handle them with their [triggers](triggers#components).",
            },
          ],
        },
        {
          id: "placeholders",
          heading: "Placeholders",
          blocks: [
            {
              type: "p",
              text: "Any text field accepts placeholders between braces. They are replaced when the block runs. The editor's placeholder button lists every one available; the most used are:",
            },
            {
              type: "table",
              head: ["Placeholder", "Becomes"],
              rows: [
                ["`{user}`", "A mention of the member who started the flow"],
                ["`{user.name}`, `{user.id}`", "Their name, their ID"],
                ["`{target}`", "The user targeted by a menu or a member event"],
                ["`{channel}`, `{channel.name}`", "The current channel, as a link or a name"],
                ["`{message.content}`", "The text of the triggering message"],
                ["`{option.NAME}`", "The value of a command option"],
                ["`{selected}`, `{modal.ID}`", "A select menu choice, a modal field"],
                ["`{var:NAME}`, `{member:NAME}`, `{server:NAME}`", "A variable's value"],
                [
                  "`{created.channel}`, `{created.role}`",
                  "A channel or role created earlier in the flow",
                ],
                ["`{now.unix}`", "The time, for Discord timestamps like `<t:{now.unix}:R>`"],
              ],
            },
          ],
        },
        {
          id: "mentions",
          heading: "Safe mentions",
          blocks: [
            {
              type: "callout",
              tone: "note",
              title: "No surprise pings",
              text: "Values that come from members (options, message content, modal fields) can mention users but never `@everyone`, `@here` or a role. Someone typing `@everyone` into your command cannot make your bot ping the whole server.",
            },
          ],
        },
      ],
    },
    "testing-and-activity": {
      title: "Test, simulate and read activity",
      summary:
        "Try flows before your members do, save test scenarios, then follow every run and error from the Activity page.",
      seoTitle: "Test and debug your Discord bot — Disblock Docs",
      seoDescription:
        "Simulate triggers without Discord, save test scenarios, preview replies and read the execution log and usage stats of your Disblock bot.",
      sections: [
        {
          id: "simulate",
          heading: "Simulate without Discord",
          blocks: [
            {
              type: "p",
              text: "In the editor's side panel, **Simulate** runs a trigger of the current workspace, even unsaved, with sample values: who ran it, the options, the message. It shows each step taken, the variables written and the replies, rendered like Discord. Nothing is sent to Discord and saved variables are not touched.",
            },
          ],
        },
        {
          id: "scenarios",
          heading: "Test scenarios",
          blocks: [
            {
              type: "p",
              text: "Save a simulation as a **scenario** with the text the reply must contain. Replay all of them after a change to catch regressions in a click. Scenarios are kept in this browser.",
            },
          ],
        },
        {
          id: "activity",
          heading: "The Activity page",
          blocks: [
            {
              type: "p",
              text: "Every real run is logged: the trigger, when it ran, how long it took and, if it failed, the error. Filter by status or trigger, or search an error message. Above the log, usage analytics show total runs, success rate, average and p95 latency, daily runs and your busiest triggers.",
            },
            {
              type: "p",
              text: "The bot's **Overview** shows its connection status and its last five runs at a glance.",
            },
          ],
        },
        {
          id: "reading-errors",
          heading: "Reading an error",
          blocks: [
            {
              type: "list",
              items: [
                "**Missing Permissions** or **403**: the bot lacks a permission in that channel, or its role is below the role it manages. See [permissions](discord-setup#permissions).",
                "**Unknown Channel / Role / Message**: an ID in a block points to something deleted, or in another server.",
                "**monthly execution limit reached**: the bot used its runs for the month. See [plans](plans-and-billing#limits).",
              ],
            },
          ],
        },
      ],
    },
    "discord-setup": {
      title: "Intents, permissions and HTTP interactions",
      summary:
        "Invite the bot with the right permissions, enable privileged intents, and set up presence, tokens and HTTP interactions.",
      seoTitle: "Discord intents, permissions and interactions endpoint — Disblock Docs",
      seoDescription:
        "Enable Server Members and Message Content intents, fix role hierarchy, set an Interactions Endpoint URL, presence and token for your Disblock bot.",
      sections: [
        {
          id: "invite",
          heading: "Inviting the bot",
          blocks: [
            {
              type: "p",
              text: "**Settings → Servers → Add to a server** opens Discord's invite screen with the permissions your blocks need, listed under **Included permissions**. After adding blocks that need more (moderation, channel management…), invite the bot again with the new link: Discord updates its permissions.",
            },
          ],
        },
        {
          id: "privileged-intents",
          heading: "Privileged intents",
          blocks: [
            {
              type: "p",
              text: "Discord hides some events unless the application turns them on. **Settings → Privileged intents** shows, for each one, whether your triggers need it and whether it is enabled on Discord:",
            },
            {
              type: "table",
              head: ["Intent", "Needed by"],
              rows: [
                [
                  "Server Members Intent",
                  "member joins, member leaves, member roles or profile update",
                ],
                ["Message Content Intent", "message contains, message is edited"],
              ],
            },
            {
              type: "steps",
              items: [
                {
                  title: "Open the bot's page",
                  text: "Click **Open the bot's intents**, or go to your application's **Bot** page in the Developer Portal.",
                },
                {
                  title: "Enable the intents",
                  text: "Under **Privileged Gateway Intents**, turn on the ones marked **Required by triggers**, then **Save Changes**.",
                },
                {
                  title: "Refresh the status",
                  text: "Back in Disblock, click **Refresh status**. The bot reconnects with the new intents.",
                },
              ],
            },
            {
              type: "callout",
              tone: "note",
              title: "Bots in 100 servers or more",
              text: "Past 100 servers, Discord requires verification before granting privileged intents. Smaller bots just switch them on.",
            },
          ],
        },
        {
          id: "permissions",
          heading: "Permissions and role order",
          blocks: [
            {
              type: "p",
              text: "A bot can only give, remove or moderate roles that sit **below its own role**. In **Server Settings → Roles**, drag the bot's role above the roles it manages. Channel permission overrides also apply: if the bot cannot see or write in a channel, it cannot post there.",
            },
          ],
        },
        {
          id: "http-interactions",
          heading: "HTTP interactions",
          blocks: [
            {
              type: "p",
              text: "Discord can deliver commands, buttons, menus and modals to a web address instead of the bot's live connection. Disblock gives each bot its own address and verifies every request's signature.",
            },
            {
              type: "steps",
              items: [
                {
                  title: "Copy the endpoint",
                  text: "In **Settings → HTTP interactions**, click **Copy URL**.",
                },
                {
                  title: "Paste it in Discord",
                  text: "In the application's **General Information** page, paste it into **Interactions Endpoint URL** and save.",
                },
                {
                  title: "Let Discord check it",
                  text: "Discord verifies the address immediately. Once it is accepted, interactions arrive through it.",
                },
              ],
            },
          ],
        },
        {
          id: "presence",
          heading: "Presence, hosting and token",
          blocks: [
            {
              type: "list",
              items: [
                '**Bot presence**: choose Online, Idle, Do Not Disturb or Invisible, and an activity such as "Watching server tickets". It applies live and survives restarts.',
                "**Hosting**: start or stop the bot from its header. A stopped bot disconnects and does not answer.",
                "**Bot token**: after resetting it in the Developer Portal, paste the new one here. Blocks and variables are kept.",
              ],
            },
          ],
        },
      ],
    },
    "plans-and-billing": {
      title: "Plans, limits and billing",
      summary:
        "What Free, Pro, Ultra and Max include, what counts as a run, how credits work, and how to manage a subscription.",
      seoTitle: "Disblock plans, limits and billing — Docs",
      seoDescription:
        "Compare Disblock's Free, Pro, Ultra and Max plans: runs per month, servers, saved variables, gateway events and scheduled tasks; prepaid credits; upgrade, change plan or cancel.",
      sections: [
        {
          id: "plans",
          heading: "Free, Pro, Ultra and Max",
          blocks: [
            {
              type: "p",
              text: "Plans apply **per bot**: you can keep one bot on Free and upgrade another. Each account hosts up to 3 Free bots; paid bots don't count.",
            },
            {
              type: "table",
              head: ["", "Free", "Pro", "Ultra", "Max"],
              rows: [
                ["Price per month", "€0", "€6", "€20", "€50"],
                ["Price per year", "€0", "€60", "€200", "€500"],
                ["Triggers", "Interactions", "All", "All", "All"],
                ["Runs per month", "1,000", "25,000", "100,000", "1,000,000 (fair use)"],
                ["Servers", "50", "2,500", "Unlimited", "Unlimited"],
                ["Saved variables", "5", "Unlimited", "Unlimited", "Unlimited"],
                ["Execution history", "7 days", "30 days", "90 days", "180 days"],
                ["Program versions", "Last 10", "Last 50", "All", "All"],
                ["Custom status", "—", "Included", "Included", "Included"],
                ["“Made with Disblock” footer", "Yes", "—", "—", "—"],
                ["Priority support", "—", "—", "Included", "Included"],
              ],
            },
            {
              type: "p",
              text: "**Interactions** are slash commands, context menus, buttons, select menus and modals. **All** adds gateway events (members joining, messages, reactions, bans…) and scheduled tasks. Prices include tax; the yearly price is two months free. The amount and renewal terms are confirmed by Stripe before you pay.",
            },
          ],
        },
        {
          id: "limits",
          heading: "How limits work",
          blocks: [
            {
              type: "list",
              items: [
                "Each time a trigger runs counts as **one run**, whatever it does.",
                "When a bot reaches its monthly runs, it spends your account's [credits](plans-and-billing#credits). Without credits, new runs are refused until the next month, and the Activity log shows **monthly execution limit reached**.",
                "Saving a program that needs a paid plan (an event trigger, a schedule, or more than 5 saved variables) on a Free bot is refused: the editor selects the block and offers **Upgrade this bot**.",
                "A bot in more servers than its plan allows answers commands with a notice and ignores events until it is upgraded or leaves servers. The count is refreshed every hour.",
                "Bots created before plans existed keep their event triggers on Free for 30 days; the bot's overview shows the date.",
                "A Free bot adds **Made with Disblock** to the footer of the last embed of each message, after the footer's own text; plain text messages are unchanged. The editor's preview and simulator show it, and upgrading the bot removes it.",
              ],
            },
            {
              type: "callout",
              tone: "note",
              title: "Checked by the server",
              text: "Limits are enforced by Disblock's servers, not the browser: what the dashboard shows always matches what the bot can do.",
            },
          ],
        },
        {
          id: "credits",
          heading: "Credits",
          blocks: [
            {
              type: "p",
              text: "Credits are prepaid and shared by all the bots of your account. Add €5, €10 or €20 from **Account → Credits and usage**. When a bot passes its monthly runs, it buys 1,000 more runs for €0.50, as many times as needed. Nothing is billed after the fact: with no credits left, the bot stops at its limit.",
            },
            {
              type: "p",
              text: "The same page shows your balance, every top-up and purchase, and each bot's runs this month.",
            },
          ],
        },
        {
          id: "upgrade",
          heading: "Upgrade a bot",
          blocks: [
            {
              type: "steps",
              items: [
                { title: "Open the bot's Billing page", text: "From the bot's menu." },
                {
                  title: "Pick a period",
                  text: "Monthly, or yearly to get two months free.",
                },
                {
                  title: "Choose Pro, Ultra or Max",
                  text: "Pay on Stripe's secure page. The plan applies as soon as Stripe confirms the payment.",
                },
              ],
            },
          ],
        },
        {
          id: "manage",
          heading: "Change plan, invoices and cancellation",
          blocks: [
            {
              type: "p",
              text: "**Manage subscription** opens Stripe's customer portal: move a bot to another plan, download invoices, change your card, switch period or cancel. A cancelled subscription stays active until the end of the paid period, and you can resume it until then. If a payment fails, the bot runs on Free until it is settled.",
            },
          ],
        },
      ],
    },
    "security-and-data": {
      title: "Security and your data",
      summary:
        "How Disblock protects your bot token and your servers, what stays in your browser, and how to export or delete your data.",
      seoTitle: "Security, privacy and data export — Disblock Docs",
      seoDescription:
        "How Disblock encrypts bot tokens, limits Discord intents and mentions, keeps editor data in your browser, and lets you export or delete your account.",
      sections: [
        {
          id: "token",
          heading: "Your bot token",
          blocks: [
            {
              type: "p",
              text: "Tokens are encrypted with AES-256-GCM, bound to their bot, before they are stored. They are only used to connect your bot to Discord and are never sent back to the browser, not even to you.",
            },
          ],
        },
        {
          id: "least-privilege",
          heading: "Least privilege",
          blocks: [
            {
              type: "list",
              items: [
                "The bot connects with only the Discord events its blocks use.",
                "The invite link asks only for the permissions its blocks use.",
                "Values typed by members can never ping `@everyone`, `@here` or roles.",
              ],
            },
          ],
        },
        {
          id: "browser-data",
          heading: "What stays in your browser",
          blocks: [
            {
              type: "p",
              text: "The editor keeps drafts, canvas preferences, the block search index and test scenarios in your browser's storage. None of it is sent to Disblock. Clearing your browser data removes it; saved programs and their history stay on the server.",
            },
          ],
        },
        {
          id: "export-delete",
          heading: "Export or delete your data",
          blocks: [
            {
              type: "list",
              items: [
                "**Account → Export your data** downloads a JSON copy of your account, bots, programs, run history and saved variables. Tokens are never included.",
                "**Settings → Remove the bot** stops hosting one bot and deletes its slash commands from Discord. The application stays yours in the Developer Portal.",
                "**Account → Delete account** permanently removes your account, bots, programs, logs and variables, and cancels any subscription first. This cannot be undone.",
              ],
            },
            {
              type: "p",
              text: "The [privacy policy](privacy) details what is collected, where it is hosted and your rights.",
            },
          ],
        },
      ],
    },
    troubleshooting: {
      title: "Troubleshooting",
      summary: "Fixes for the problems we see most, from missing commands to permission errors.",
      seoTitle: "Troubleshooting your Discord bot — Disblock Docs",
      seoDescription:
        "Fix slash commands that don't appear, events that never fire, Missing Permissions errors, failed interactions, token problems and plan limits in Disblock.",
      sections: [
        {
          id: "commands",
          heading: "Commands and interactions",
          blocks: [
            {
              type: "qa",
              items: [
                {
                  id: "command-missing",
                  question: "My slash command doesn't show up in Discord",
                  answer: [
                    "Check that you saved: commands are registered with Discord on save. Then reload Discord (`Ctrl/⌘ + R`), it caches the command list.",
                    "If the command is greyed out or missing for some members, check its **who can run** setting. If the bot was invited without the commands scope, invite it again from **Settings → Servers**.",
                  ],
                },
                {
                  id: "interaction-failed",
                  question: 'Discord says "This interaction failed"',
                  answer: [
                    "Discord shows this when no answer arrives within 3 seconds. Check that the bot is running in its **Overview**, then look for the run in **Activity**: an error there tells you which block failed.",
                    "For a button, select menu or modal, make sure its ID matches the ID of a trigger exactly. If you set an [Interactions Endpoint URL](discord-setup#http-interactions), make sure it is the one shown in Settings.",
                  ],
                },
                {
                  id: "button-nothing",
                  question: "Clicking a button does nothing",
                  answer: [
                    "Every button needs a [[trigger:when button ID … is clicked]] trigger with exactly the same ID. Link buttons open a URL and never start a trigger.",
                  ],
                },
              ],
            },
          ],
        },
        {
          id: "events",
          heading: "Events and permissions",
          blocks: [
            {
              type: "qa",
              items: [
                {
                  id: "events-never-fire",
                  question: "Member join or message triggers never fire",
                  answer: [
                    "They need privileged intents. In **Settings → Privileged intents**, any line marked **Required by triggers** but not enabled must be switched on in the Developer Portal. See [the steps](discord-setup#privileged-intents).",
                  ],
                },
                {
                  id: "missing-permissions",
                  question: "Missing Permissions (403) when posting or moderating",
                  answer: [
                    "Move the bot's role above every role it gives, removes or moderates, in **Server Settings → Roles**. Then check the channel's permission overrides.",
                    "If you added blocks that need new permissions, invite the bot again from **Settings → Servers**: the new link includes them.",
                  ],
                },
              ],
            },
          ],
        },
        {
          id: "bot-account",
          heading: "Bot, token and plan",
          blocks: [
            {
              type: "qa",
              items: [
                {
                  id: "bot-offline",
                  question: "The bot is offline or the token is rejected",
                  answer: [
                    "If the token was reset in the Developer Portal, or Discord reset it after a leak, paste the new one in **Settings → Bot token**. Blocks and variables are kept.",
                    "If the bot shows **Stopped**, start it again from its header.",
                  ],
                },
                {
                  id: "save-refused",
                  question: "Saving is refused because of the Free plan",
                  answer: [
                    "Programs with an event trigger, a scheduled trigger, or more than 5 saved variables need a [paid plan](plans-and-billing#upgrade). The editor selects the block that needs it: remove it or merge variables, or upgrade the bot.",
                  ],
                },
                {
                  id: "limit-reached",
                  question: 'Activity shows "monthly execution limit reached"',
                  answer: [
                    "The bot used its runs for the month (1,000 on Free) and your account has no [credits](plans-and-billing#credits) left. It answers again next month, right away once you add credits, or once it is on a higher plan.",
                  ],
                },
                {
                  id: "lost-changes",
                  question: "My unsaved changes are gone",
                  answer: [
                    "Drafts live in the browser and the tab where you edited. Open the editor in that browser, and close other editor tabs: only one tab keeps drafts.",
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },
  fr: {
    "getting-started": {
      title: "Créer et héberger votre premier bot",
      summary:
        "Créez une application Discord, connectez-la à Disblock, construisez une première commande et invitez le bot sur votre serveur.",
      seoTitle: "Créer votre premier bot Discord avec Disblock — Documentation",
      seoDescription:
        "Pas à pas : créer une application Discord, connecter son token à Disblock, construire une commande slash en blocs et inviter le bot sur votre serveur.",
      sections: [
        {
          id: "before-you-start",
          heading: "Avant de commencer",
          blocks: [
            {
              type: "p",
              text: "Il vous faut un compte Discord et un serveur où vous avez la permission **Gérer le serveur**, pour y inviter le bot. Rien d'autre : Disblock fonctionne dans votre navigateur et héberge le bot pour vous, jour et nuit.",
            },
            {
              type: "p",
              text: "Un bot Discord est une **application** qui vous appartient dans le Discord Developer Portal. Disblock ne la crée jamais à votre place : vous en restez propriétaire et pouvez l'emmener ailleurs à tout moment.",
            },
          ],
        },
        {
          id: "connect",
          heading: "Créer l'application et la connecter",
          blocks: [
            {
              type: "steps",
              items: [
                {
                  title: "Connectez-vous à Disblock avec Discord",
                  text: "Disblock demande seulement votre identité à Discord. Il ne lit jamais vos messages ni vos serveurs.",
                },
                {
                  title: "Créez une application",
                  text: "Ouvrez le [Discord Developer Portal](https://discord.com/developers/applications), cliquez sur **New Application** et donnez-lui le nom que verront vos membres.",
                },
                {
                  title: "Copiez le token du bot",
                  text: "Dans la page **Bot** de l'application, cliquez sur **Reset Token**, confirmez et copiez le token que Discord n'affiche qu'une fois.",
                },
                {
                  title: "Collez-le dans Disblock",
                  text: "Dans **Bots**, cliquez sur **Nouveau bot**, collez le token puis **Connecter**. Disblock le vérifie auprès de Discord, le chiffre et ouvre les paramètres du bot.",
                },
              ],
            },
            {
              type: "callout",
              tone: "warning",
              title: "Traitez le token comme un mot de passe",
              text: "Quiconque le détient contrôle votre bot. Ne le collez jamais dans un salon ni sur une capture d'écran. S'il fuite, réinitialisez-le dans le Developer Portal et collez le nouveau dans **Paramètres → Token du bot** : vos blocs et variables sont conservés.",
            },
          ],
        },
        {
          id: "first-command",
          heading: "Construire une première commande",
          blocks: [
            {
              type: "p",
              text: "Ouvrez la page **Blocs** du bot. Glissez un déclencheur [[trigger:when /… is used]] depuis **Interactions** sur le canevas, nommez la commande, puis emboîtez un bloc [[action:reply]] dans son emplacement `do`.",
            },
            {
              type: "blocks",
              caption: "Une commande /hello qui salue la personne qui la lance.",
              blocks: [
                { kind: "trigger", label: "when /hello is used", detail: "Dire bonjour" },
                { kind: "action", label: "reply", detail: "Salut {user}, bienvenue !", indent: 1 },
              ],
            },
            {
              type: "p",
              text: "Envie d'aller plus vite ? **Modèles** charge un bot complet (messages de bienvenue, niveaux, rôles par réaction, modération, tickets…) que vous adaptez. Voir [l'éditeur de blocs](block-editor#templates).",
            },
          ],
        },
        {
          id: "save",
          heading: "Enregistrer : votre bot est en ligne",
          blocks: [
            {
              type: "p",
              text: "Cliquez sur **Enregistrer** ou appuyez sur `⌘/Ctrl + S`. En quelques secondes, Disblock :",
            },
            {
              type: "list",
              ordered: true,
              items: [
                "valide chaque bloc et vous montre celui qui pose problème s'il manque quelque chose ;",
                "enregistre vos commandes slash auprès de Discord ;",
                "remplace le programme dans le bot en cours d'exécution, sans le déconnecter.",
              ],
            },
            {
              type: "callout",
              tone: "note",
              title: "Disblock gère les commandes slash du bot",
              text: "Désormais, les commandes enregistrées pour cette application sont celles de vos blocs. Les commandes créées ailleurs pour la même application sont remplacées à l'enregistrement.",
            },
          ],
        },
        {
          id: "invite",
          heading: "Inviter le bot sur votre serveur",
          blocks: [
            {
              type: "p",
              text: "Dans **Paramètres → Serveurs**, cliquez sur **Ajouter à un serveur**. Le lien d'invitation demande déjà les permissions dont vos blocs ont besoin, et rien de plus. Choisissez votre serveur dans Discord et autorisez.",
            },
            {
              type: "p",
              text: "Tapez `/hello` dans n'importe quel salon : votre bot répond. Si un déclencheur écoute des événements de membres ou de messages, activez d'abord ses [intents privilégiés](discord-setup#privileged-intents).",
            },
          ],
        },
      ],
    },
    "block-editor": {
      title: "Découvrir l'éditeur de blocs",
      summary:
        "Où trouver chaque chose dans l'éditeur : la palette, le canevas, le panneau latéral, les modèles, l'historique et les raccourcis.",
      seoTitle: "L'éditeur de blocs Disblock — Documentation",
      seoDescription:
        "Prenez en main l'éditeur de blocs Disblock : palette et recherche, assemblage, validation, modèles, historique des versions, brouillons locaux, import, export et raccourcis.",
      sections: [
        {
          id: "layout",
          heading: "L'organisation",
          blocks: [
            {
              type: "table",
              head: ["Zone", "À quoi elle sert"],
              rows: [
                [
                  "Palette (gauche)",
                  "Tous les blocs, par catégorie : interactions, événements gateway, logique, valeurs, variables, messages, embeds, composants, modération, flux…",
                ],
                [
                  "Canevas (centre)",
                  "Votre bot. Chaque pile commence par un déclencheur et s'exécute de haut en bas.",
                ],
                [
                  "Panneau latéral (droite)",
                  "**Valide** liste les problèmes, **Aperçu** affiche les réponses comme Discord, **Simuler** lance un déclencheur, **JSON** montre le programme, **Bloc** détaille la sélection.",
                ],
                [
                  "Barre d'outils (haut)",
                  "Historique, Modèles, Trouver un bloc, Aller à, Plan, Embed Builder, Import / Export, Docs et Enregistrer.",
                ],
              ],
            },
          ],
        },
        {
          id: "stacking",
          heading: "Comment les blocs s'emboîtent",
          blocks: [
            {
              type: "list",
              items: [
                "Les **déclencheurs** ont un chapeau arrondi : ils commencent une pile et rien ne s'accroche au-dessus.",
                "Les **actions** s'emboîtent les unes sous les autres et s'exécutent dans cet ordre.",
                "Les **blocs en C** ([[logic:if]], boucles, [[flow:cooldown]], l'emplacement `do` d'une commande) contiennent d'autres blocs dans leur ouverture.",
                "Les **valeurs** sont des emplacements arrondis branchés dans d'autres blocs : texte, nombres, comparaisons, variables.",
              ],
            },
            {
              type: "p",
              text: "La forme d'un bloc indique où il se place : s'il ne s'emboîte pas, il n'a pas sa place là. Clic droit sur un bloc pour le dupliquer, le désactiver, le supprimer ou obtenir de l'aide.",
            },
          ],
        },
        {
          id: "find",
          heading: "Trouver un bloc rapidement",
          blocks: [
            {
              type: "p",
              text: "Appuyez sur `⌘/Ctrl + K` (ou `/`) et tapez ce que vous voulez faire : « ban », « embed », « cooldown ». La recherche tolère les fautes de frappe et insère le bloc là où vous travaillez. `⌘/Ctrl + J` saute vers un bloc déjà présent, et **Plan** (`⌘/Ctrl + Shift + O`) liste chaque déclencheur, sous-flux et variable, y compris ceux que rien n'utilise.",
            },
          ],
        },
        {
          id: "templates",
          heading: "Modèles",
          blocks: [
            {
              type: "p",
              text: "**Modèles** charge un bot complet et fonctionnel à adapter : Welcome & Goodbye, Levels & XP, Reaction Roles, Moderation, Support Tickets, Dynamic Tickets, AutoMod & Voice Shield, Events & Invite Hub, et d'autres. Modifiez textes, salons et rôles, puis enregistrez.",
            },
            {
              type: "p",
              text: "Chaque modèle porte l'étiquette **Free** ou **Pro**. Les modèles Free ne répondent qu'aux commandes, boutons et menus : tout bot peut les enregistrer. Les modèles Pro utilisent des événements gateway, qui nécessitent [Pro, Ultra ou Max](plans-and-billing#plans) ; sur un bot Free, leurs boutons sont désactivés et la fenêtre propose la version Free :",
            },
            {
              type: "table",
              head: ["Modèle Pro", "Version Free"],
              rows: [
                [
                  "Welcome & Goodbye",
                  "Verification Gate : les règles avec un bouton « J'accepte » qui donne le rôle membre",
                ],
                ["Levels & XP", "Levels with commands : `/claim-xp` une fois par heure et `/rank`"],
                ["Reaction Roles", "Role Menu : un menu de sélection qui donne ou retire un rôle"],
                [
                  "Moderation",
                  "Moderation Commands : `/warn`, `/mute` et `/kick`, sans le filtre de mots",
                ],
              ],
            },
          ],
        },
        {
          id: "validation",
          heading: "La validation avant l'enregistrement",
          blocks: [
            {
              type: "p",
              text: "L'éditeur vérifie en continu votre programme par rapport aux limites de Discord. Les problèmes s'affichent sur le bloc fautif et dans l'onglet **Valide** : un champ requis vide, un nom de commande refusé par Discord, un message trop long, ou un déclencheur qui exige un [intent privilégié](discord-setup#privileged-intents). Un programme avec des erreurs ne peut pas être enregistré.",
            },
          ],
        },
        {
          id: "history",
          heading: "Brouillons, historique et import",
          blocks: [
            {
              type: "list",
              items: [
                "**Brouillons** : les modifications non enregistrées sont gardées dans ce navigateur, par bot, donc fermer l'onglet ne fait rien perdre. Elles restent sur votre appareil et sont effacées après 30 jours.",
                "**Historique** : chaque enregistrement est une version. Comparez n'importe laquelle avec l'actuelle et restaurez-la en un clic.",
                "**Import / Export** : téléchargez l'espace de travail en JSON, ou chargez-en un, pour le sauvegarder ou copier un bot.",
              ],
            },
            {
              type: "callout",
              tone: "note",
              title: "Un seul onglet d'éditeur à la fois",
              text: "Les brouillons et préférences appartiennent à un onglet. Un second onglet d'éditeur fonctionne, mais sans eux, et n'enregistre pas ses brouillons.",
            },
          ],
        },
        {
          id: "shortcuts",
          heading: "Raccourcis clavier",
          blocks: [
            {
              type: "keys",
              items: [
                { keys: ["⌘/Ctrl", "K"], label: "Trouver et insérer un bloc (aussi /)" },
                { keys: ["⌘/Ctrl", "J"], label: "Aller à un bloc du canevas" },
                { keys: ["⌘/Ctrl", "Shift", "O"], label: "Ouvrir le plan de l'espace de travail" },
                { keys: ["⌘/Ctrl", "D"], label: "Dupliquer le bloc sélectionné" },
                { keys: ["⌘/Ctrl", "E"], label: "Activer ou désactiver le bloc sélectionné" },
                { keys: ["⌘/Ctrl", "Z"], label: "Annuler" },
                { keys: ["⌘/Ctrl", "Shift", "Z"], label: "Rétablir" },
                { keys: ["⌘/Ctrl", "S"], label: "Enregistrer et déployer" },
                { keys: ["?"], label: "Afficher tous les raccourcis" },
              ],
            },
          ],
        },
      ],
    },
    triggers: {
      title: "Déclencheurs : commandes, composants et événements",
      summary:
        "Chaque pile commence par un déclencheur. Découvrez lesquels existent, ce que chacun reçoit et ce qu'il demande à Discord.",
      seoTitle:
        "Déclencheurs de bot Discord : commandes slash, boutons, événements — Documentation Disblock",
      seoDescription:
        "Commandes slash avec options, menus contextuels, boutons, menus de sélection, modales, événements de membres et de messages, planifications et sous-flux dans Disblock.",
      sections: [
        {
          id: "overview",
          heading: "Vue d'ensemble",
          blocks: [
            {
              type: "table",
              head: ["Famille", "Exemples", "Prérequis"],
              rows: [
                [
                  "Interactions",
                  "[[trigger:when /… is used]], menus utilisateur et message, [[trigger:when button ID … is clicked]], menus de sélection, modales",
                  "Aucun : les membres les lancent",
                ],
                [
                  "Événements gateway",
                  "arrivée ou départ d'un membre, message contenant, réactions, bannissements, salons, rôles, vocal, sondages, AutoMod",
                  "Certains exigent un [intent privilégié](discord-setup#privileged-intents)",
                ],
                [
                  "Planifications",
                  "[[trigger:every … minutes / hours / days]]",
                  "Une offre payante",
                ],
                [
                  "Sous-flux",
                  "[[flow:subflow …]], lancé par [[flow:run subflow …]]",
                  "Un déclencheur qui l'appelle",
                ],
              ],
            },
          ],
        },
        {
          id: "slash-commands",
          heading: "Commandes slash",
          blocks: [
            {
              type: "p",
              text: "[[trigger:when /… is used]] enregistre une commande Discord native. Donnez-lui un nom (minuscules, sans espaces), une description affichée dans le sélecteur de commandes de Discord, et choisissez **qui peut l'utiliser**. Avec [[trigger:when /… group … subcommand … is used]], créez des commandes comme `/ticket open`.",
            },
            {
              type: "p",
              text: "Ajoutez des **options** dans l'emplacement `options` : texte, nombre, membre, salon, rôle, vrai/faux… chacune avec son nom. Lisez la valeur n'importe où avec `{option.NOM}`.",
            },
            {
              type: "blocks",
              caption: "Une commande /warn avec une option membre obligatoire.",
              blocks: [
                { kind: "trigger", label: "when /warn is used", detail: "Avertir un membre" },
                { kind: "option", label: "option member", detail: "membre · requis", indent: 1 },
                {
                  kind: "action",
                  label: "reply",
                  detail: "{option.member} a été averti.",
                  indent: 1,
                },
              ],
            },
          ],
        },
        {
          id: "components",
          heading: "Boutons, menus de sélection et modales",
          blocks: [
            {
              type: "p",
              text: "Les messages peuvent porter des boutons et des menus de sélection, et une commande peut ouvrir une modale. Chaque composant a un **ID** que vous choisissez. Le déclencheur correspondant s'exécute quand quelqu'un l'utilise : [[trigger:when button ID … is clicked]], [[trigger:when select menu ID … is chosen]], [[trigger:when modal ID … is submitted]].",
            },
            {
              type: "callout",
              tone: "tip",
              title: "Les ID doivent correspondre exactement",
              text: "L'ID du bouton et celui de son déclencheur doivent être identiques. Si un clic ne fait rien, comparez-les d'abord. Lisez le choix avec `{selected}` et les champs de modale avec `{modal.ID}`.",
            },
            {
              type: "p",
              text: "Les **menus contextuels** apparaissent quand un membre fait un clic droit sur un utilisateur ou un message, sous **Applications** : [[trigger:when user menu … is used]] et [[trigger:when message menu … is used]].",
            },
          ],
        },
        {
          id: "gateway-events",
          heading: "Événements gateway",
          blocks: [
            {
              type: "p",
              text: "Les déclencheurs d'événements s'exécutent seuls quand il se passe quelque chose sur un serveur : un membre arrive ou part, un message contient un mot, une réaction est ajoutée, un membre est banni, un salon ou un rôle est créé, un état vocal change, un sondage reçoit un vote, AutoMod agit…",
            },
            {
              type: "p",
              text: "Disblock ne demande à Discord que les événements utilisés par vos blocs. Deux familles sont **privilégiées** et doivent aussi être activées dans le Developer Portal : les événements de membres ([[trigger:when a member joins]], [[trigger:when a member leaves]], [[trigger:when a member's roles or profile update]]) et le contenu des messages ([[trigger:when a message contains]], [[trigger:when a message is edited]]). Voir [les intents](discord-setup#privileged-intents).",
            },
            {
              type: "p",
              text: "Les déclencheurs d'événements demandent une connexion à Discord qui reste ouverte : ils font partie des [offres payantes](plans-and-billing#plans), Pro, Ultra et Max. Un bot Free répond aux commandes, boutons, menus et modales, et ne peut pas enregistrer de déclencheur d'événement.",
            },
          ],
        },
        {
          id: "schedules",
          heading: "Planifications",
          blocks: [
            {
              type: "p",
              text: "[[trigger:every … minutes / hours / days]] exécute une pile à intervalle régulier : un message quotidien, une remise à zéro hebdomadaire des points, un rappel. Les déclencheurs planifiés font partie des [offres payantes](plans-and-billing#plans) : un bot Free ne peut pas enregistrer un programme qui en contient.",
            },
          ],
        },
        {
          id: "subflows",
          heading: "Sous-flux",
          blocks: [
            {
              type: "p",
              text: "Un [[flow:subflow …]] est une pile nommée, écrite une fois et lancée depuis plusieurs déclencheurs avec [[flow:run subflow …]], par exemple les mêmes étapes de journalisation après chaque commande de modération. Le **Plan** montre quels déclencheurs utilisent chaque sous-flux.",
            },
          ],
        },
      ],
    },
    "logic-and-variables": {
      title: "Logique et variables sauvegardées",
      summary:
        "Prenez des décisions avec des conditions, mémorisez des valeurs par membre ou par serveur, limitez avec des cooldowns et appelez des API web.",
      seoTitle: "Logique, variables et cooldowns pour bots Discord — Documentation Disblock",
      seoDescription:
        "Utilisez if/else, comparaisons, vérifications de rôle et boucles ; stockez des points par membre ou par serveur ; ajoutez cooldowns et requêtes HTTPS à votre bot Disblock.",
      sections: [
        {
          id: "conditions",
          heading: "Conditions",
          blocks: [
            {
              type: "p",
              text: "[[logic:if / else]] n'exécute des blocs que si une condition est vraie. Construisez les conditions avec des comparaisons (`=`, `≠`, `<`, `≥`…), des tests sur le texte, [[logic:and / or / not]], [[logic:member has role]] et [[logic:member has permission]]. **Logic & State** et **Values** contiennent aussi nombres aléatoires, calculs, listes et boucles ; **Flow** contient [[flow:wait]] et [[flow:stop]].",
            },
            {
              type: "blocks",
              caption: "Seuls les membres avec le rôle Staff peuvent fermer un ticket.",
              blocks: [
                { kind: "trigger", label: "when /close is used", detail: "Fermer ce ticket" },
                { kind: "logic", label: "if", detail: "member has role Staff", indent: 1 },
                { kind: "action", label: "reply", detail: "Ticket fermé.", indent: 2 },
              ],
            },
          ],
        },
        {
          id: "variables",
          heading: "Les variables et leur portée",
          blocks: [
            {
              type: "p",
              text: "Une variable a un nom et une portée, choisie dans le premier menu du bloc. La portée décide qui partage la valeur et combien de temps elle vit :",
            },
            {
              type: "table",
              head: ["Portée", "Durée de vie", "Dans un message"],
              rows: [
                ["this run's", "Jusqu'à la fin de l'exécution", "`{var:NOM}`"],
                ["member's", "Permanente, une valeur par membre et par serveur", "`{member:NOM}`"],
                ["server's", "Permanente, une valeur par serveur", "`{server:NOM}`"],
              ],
            },
            {
              type: "p",
              text: "Les variables de membre et de serveur sont des **variables sauvegardées** : elles survivent aux redémarrages, aux déploiements et aux nouvelles versions de votre programme. Utilisez-les pour des points, des niveaux, des compteurs ou un numéro de ticket.",
            },
            {
              type: "callout",
              tone: "note",
              title: "Limite de l'offre Free",
              text: "Un bot Free garde jusqu'à 5 variables sauvegardées (de membre et de serveur, comptées par nom). Les variables d'exécution ne comptent pas. Pro, Ultra et Max suppriment la limite. Voir [les offres](plans-and-billing#plans).",
            },
          ],
        },
        {
          id: "cooldowns",
          heading: "Cooldowns",
          blocks: [
            {
              type: "p",
              text: "[[flow:cooldown … for … s]] limite la fréquence d'un flux. Choisissez une portée (par exécution, par membre ou par serveur) et un nom, puis placez dans son emplacement `if active do` ce qui se passe pendant le cooldown, souvent une réponse éphémère. À l'intérieur, `{cooldown.remaining}` donne les secondes restantes et `{cooldown.until}` un compte à rebours Discord.",
            },
            {
              type: "blocks",
              caption: "Une récompense quotidienne, au plus une fois par 24 heures et par membre.",
              blocks: [
                {
                  kind: "trigger",
                  label: "when /daily is used",
                  detail: "Récupérer sa récompense",
                },
                { kind: "flow", label: "cooldown member's daily", detail: "86400 s", indent: 1 },
                {
                  kind: "action",
                  label: "reply",
                  detail: "Reviens {cooldown.until}",
                  indent: 2,
                },
                { kind: "variable", label: "change member's coins by", detail: "50", indent: 1 },
              ],
            },
          ],
        },
        {
          id: "http",
          heading: "Appeler une API web",
          blocks: [
            {
              type: "p",
              text: "Le bloc [[flow:HTTP]] de **Flow** envoie une requête à une adresse HTTPS externe et rend sa réponse disponible aux blocs suivants : `{http.status}`, `{http.ok}`, `{http.body}` et `{http.json.CHEMIN}` pour lire un champ d'une réponse JSON.",
            },
          ],
        },
      ],
    },
    "messages-and-placeholders": {
      title: "Messages, embeds et placeholders",
      summary:
        "Répondez, envoyez, réagissez et écrivez en MP ; concevez des embeds ; et remplissez vos textes de valeurs dynamiques grâce aux placeholders.",
      seoTitle: "Messages, embeds et placeholders Discord — Documentation Disblock",
      seoDescription:
        "Envoyez réponses et messages, créez des embeds avec boutons et utilisez des placeholders comme {user}, {option.NOM} ou {member:points} dans votre bot Disblock.",
      sections: [
        {
          id: "sending",
          heading: "Répondre et envoyer",
          blocks: [
            {
              type: "list",
              items: [
                "[[action:reply]] répond à l'interaction qui a lancé le flux. Cochez **ephemeral** pour que seul le membre voie la réponse.",
                "[[action:send]] publie un message dans le salon de votre choix, par exemple un salon de bienvenue.",
                "[[action:react with]] ajoute un emoji au message déclencheur ; d'autres blocs envoient un MP, modifient ou suppriment des messages, les épinglent ou ouvrent des fils.",
              ],
            },
          ],
        },
        {
          id: "embeds",
          heading: "Embeds et composants",
          blocks: [
            {
              type: "p",
              text: "Les embeds sont les cartes enrichies avec barre de couleur, titre, champs et images. Ouvrez **Embed Builder** dans la barre d'outils de l'éditeur pour en concevoir un visuellement, vérifiez-le dans **Aperçu**, puis insérez-le. Ajoutez boutons et menus de sélection avec les blocs **Interactions · Components**, et gérez-les avec leurs [déclencheurs](triggers#components).",
            },
          ],
        },
        {
          id: "placeholders",
          heading: "Placeholders",
          blocks: [
            {
              type: "p",
              text: "Tous les champs de texte acceptent des placeholders entre accolades. Ils sont remplacés à l'exécution du bloc. Le bouton placeholders de l'éditeur les liste tous ; les plus utilisés sont :",
            },
            {
              type: "table",
              head: ["Placeholder", "Devient"],
              rows: [
                ["`{user}`", "Une mention du membre qui a lancé le flux"],
                ["`{user.name}`, `{user.id}`", "Son nom, son ID"],
                ["`{target}`", "L'utilisateur ciblé par un menu ou un événement de membre"],
                ["`{channel}`, `{channel.name}`", "Le salon courant, en lien ou en nom"],
                ["`{message.content}`", "Le texte du message déclencheur"],
                ["`{option.NOM}`", "La valeur d'une option de commande"],
                ["`{selected}`, `{modal.ID}`", "Le choix d'un menu, un champ de modale"],
                ["`{var:NOM}`, `{member:NOM}`, `{server:NOM}`", "La valeur d'une variable"],
                [
                  "`{created.channel}`, `{created.role}`",
                  "Un salon ou un rôle créé plus tôt dans le flux",
                ],
                ["`{now.unix}`", "L'heure, pour les horodatages Discord comme `<t:{now.unix}:R>`"],
              ],
            },
          ],
        },
        {
          id: "mentions",
          heading: "Des mentions sûres",
          blocks: [
            {
              type: "callout",
              tone: "note",
              title: "Pas de ping surprise",
              text: "Les valeurs venant des membres (options, contenu de message, champs de modale) peuvent mentionner des utilisateurs, mais jamais `@everyone`, `@here` ni un rôle. Quelqu'un qui tape `@everyone` dans votre commande ne peut pas faire pinger tout le serveur à votre bot.",
            },
          ],
        },
      ],
    },
    "testing-and-activity": {
      title: "Tester, simuler et suivre l'activité",
      summary:
        "Essayez vos flux avant vos membres, enregistrez des scénarios de test, puis suivez chaque exécution et erreur depuis la page Activité.",
      seoTitle: "Tester et déboguer votre bot Discord — Documentation Disblock",
      seoDescription:
        "Simulez des déclencheurs sans Discord, enregistrez des scénarios de test, prévisualisez les réponses et lisez le journal et les statistiques de votre bot Disblock.",
      sections: [
        {
          id: "simulate",
          heading: "Simuler sans Discord",
          blocks: [
            {
              type: "p",
              text: "Dans le panneau latéral de l'éditeur, **Simuler** exécute un déclencheur de l'espace de travail, même non enregistré, avec des valeurs d'exemple : qui l'a lancé, les options, le message. Vous voyez chaque étape, les variables écrites et les réponses, affichées comme dans Discord. Rien n'est envoyé à Discord et les variables sauvegardées ne sont pas modifiées.",
            },
          ],
        },
        {
          id: "scenarios",
          heading: "Scénarios de test",
          blocks: [
            {
              type: "p",
              text: "Enregistrez une simulation comme **scénario** avec le texte que la réponse doit contenir. Rejouez-les tous après une modification pour repérer une régression en un clic. Les scénarios sont gardés dans ce navigateur.",
            },
          ],
        },
        {
          id: "activity",
          heading: "La page Activité",
          blocks: [
            {
              type: "p",
              text: "Chaque exécution réelle est journalisée : le déclencheur, l'heure, la durée et, en cas d'échec, l'erreur. Filtrez par statut ou par déclencheur, ou cherchez un message d'erreur. Au-dessus du journal, les statistiques montrent le total d'exécutions, le taux de réussite, la latence moyenne et p95, les exécutions par jour et vos déclencheurs les plus actifs.",
            },
            {
              type: "p",
              text: "La **Vue d'ensemble** du bot montre son état de connexion et ses cinq dernières exécutions d'un coup d'œil.",
            },
          ],
        },
        {
          id: "reading-errors",
          heading: "Lire une erreur",
          blocks: [
            {
              type: "list",
              items: [
                "**Missing Permissions** ou **403** : il manque une permission au bot dans ce salon, ou son rôle est sous celui qu'il gère. Voir [les permissions](discord-setup#permissions).",
                "**Unknown Channel / Role / Message** : un ID dans un bloc désigne quelque chose de supprimé, ou d'un autre serveur.",
                "**monthly execution limit reached** : le bot a utilisé ses exécutions du mois. Voir [les offres](plans-and-billing#limits).",
              ],
            },
          ],
        },
      ],
    },
    "discord-setup": {
      title: "Intents, permissions et interactions HTTP",
      summary:
        "Invitez le bot avec les bonnes permissions, activez les intents privilégiés, et réglez présence, token et interactions HTTP.",
      seoTitle: "Intents Discord, permissions et endpoint d'interactions — Documentation Disblock",
      seoDescription:
        "Activez les intents Server Members et Message Content, corrigez la hiérarchie des rôles, configurez l'Interactions Endpoint URL, la présence et le token de votre bot Disblock.",
      sections: [
        {
          id: "invite",
          heading: "Inviter le bot",
          blocks: [
            {
              type: "p",
              text: "**Paramètres → Serveurs → Ajouter à un serveur** ouvre l'écran d'invitation de Discord avec les permissions requises par vos blocs, listées sous **Permissions incluses**. Après avoir ajouté des blocs qui en demandent davantage (modération, gestion des salons…), réinvitez le bot avec le nouveau lien : Discord met ses permissions à jour.",
            },
          ],
        },
        {
          id: "privileged-intents",
          heading: "Intents privilégiés",
          blocks: [
            {
              type: "p",
              text: "Discord masque certains événements tant que l'application ne les active pas. **Paramètres → Intents privilégiés** indique, pour chacun, si vos déclencheurs en ont besoin et s'il est activé sur Discord :",
            },
            {
              type: "table",
              head: ["Intent", "Requis par"],
              rows: [
                [
                  "Server Members Intent",
                  "arrivée d'un membre, départ d'un membre, mise à jour des rôles ou du profil",
                ],
                ["Message Content Intent", "message contenant, message modifié"],
              ],
            },
            {
              type: "steps",
              items: [
                {
                  title: "Ouvrez la page du bot",
                  text: "Cliquez sur **Ouvrir les intents du bot**, ou allez dans la page **Bot** de votre application dans le Developer Portal.",
                },
                {
                  title: "Activez les intents",
                  text: "Sous **Privileged Gateway Intents**, activez ceux marqués **Requis par les déclencheurs**, puis **Save Changes**.",
                },
                {
                  title: "Actualisez le statut",
                  text: "De retour dans Disblock, cliquez sur **Actualiser le statut**. Le bot se reconnecte avec les nouveaux intents.",
                },
              ],
            },
            {
              type: "callout",
              tone: "note",
              title: "Bots présents sur 100 serveurs ou plus",
              text: "Au-delà de 100 serveurs, Discord exige une vérification avant d'accorder les intents privilégiés. Les bots plus petits les activent simplement.",
            },
          ],
        },
        {
          id: "permissions",
          heading: "Permissions et ordre des rôles",
          blocks: [
            {
              type: "p",
              text: "Un bot ne peut donner, retirer ou modérer que les rôles placés **sous son propre rôle**. Dans **Paramètres du serveur → Rôles**, glissez le rôle du bot au-dessus des rôles qu'il gère. Les permissions spécifiques aux salons s'appliquent aussi : si le bot ne peut pas voir un salon ou y écrire, il ne peut pas y publier.",
            },
          ],
        },
        {
          id: "http-interactions",
          heading: "Interactions HTTP",
          blocks: [
            {
              type: "p",
              text: "Discord peut livrer commandes, boutons, menus et modales à une adresse web plutôt qu'à la connexion en direct du bot. Disblock donne à chaque bot sa propre adresse et vérifie la signature de chaque requête.",
            },
            {
              type: "steps",
              items: [
                {
                  title: "Copiez l'endpoint",
                  text: "Dans **Paramètres → Interactions HTTP**, cliquez sur **Copier l'URL**.",
                },
                {
                  title: "Collez-le dans Discord",
                  text: "Dans la page **General Information** de l'application, collez-le dans **Interactions Endpoint URL** et enregistrez.",
                },
                {
                  title: "Laissez Discord le vérifier",
                  text: "Discord vérifie l'adresse immédiatement. Une fois acceptée, les interactions passent par elle.",
                },
              ],
            },
          ],
        },
        {
          id: "presence",
          heading: "Présence, hébergement et token",
          blocks: [
            {
              type: "list",
              items: [
                "**Présence du bot** : choisissez En ligne, Inactif, Ne pas déranger ou Invisible, et une activité comme « Regarde les tickets du serveur ». Elle s'applique en direct et survit aux redémarrages.",
                "**Hébergement** : démarrez ou arrêtez le bot depuis son en-tête. Un bot arrêté se déconnecte et ne répond plus.",
                "**Token du bot** : après l'avoir réinitialisé dans le Developer Portal, collez le nouveau ici. Blocs et variables sont conservés.",
              ],
            },
          ],
        },
      ],
    },
    "plans-and-billing": {
      title: "Offres, limites et facturation",
      summary:
        "Ce que comprennent Free, Pro, Ultra et Max, ce qui compte comme une exécution, comment fonctionnent les crédits, et comment gérer un abonnement.",
      seoTitle: "Offres, limites et facturation de Disblock — Documentation",
      seoDescription:
        "Offres Free, Pro, Ultra et Max de Disblock : exécutions, serveurs, variables, événements gateway et tâches planifiées ; crédits prépayés ; changer d'offre ou résilier.",
      sections: [
        {
          id: "plans",
          heading: "Free, Pro, Ultra et Max",
          blocks: [
            {
              type: "p",
              text: "Les offres s'appliquent **par bot** : vous pouvez garder un bot en Free et en passer un autre à une offre payante. Chaque compte héberge jusqu'à 3 bots Free ; les bots payants ne comptent pas.",
            },
            {
              type: "table",
              head: ["", "Free", "Pro", "Ultra", "Max"],
              rows: [
                ["Prix par mois", "0 €", "6 €", "20 €", "50 €"],
                ["Prix par an", "0 €", "60 €", "200 €", "500 €"],
                ["Déclencheurs", "Interactions", "Tous", "Tous", "Tous"],
                [
                  "Exécutions par mois",
                  "1 000",
                  "25 000",
                  "100 000",
                  "1 000 000 (usage raisonnable)",
                ],
                ["Serveurs", "50", "2 500", "Illimités", "Illimités"],
                ["Variables sauvegardées", "5", "Illimitées", "Illimitées", "Illimitées"],
                ["Historique d'exécution", "7 jours", "30 jours", "90 jours", "180 jours"],
                ["Versions du programme", "10 dernières", "50 dernières", "Toutes", "Toutes"],
                ["Statut personnalisé", "—", "Inclus", "Inclus", "Inclus"],
                ["Pied « Made with Disblock »", "Oui", "—", "—", "—"],
                ["Support prioritaire", "—", "—", "Inclus", "Inclus"],
              ],
            },
            {
              type: "p",
              text: "Les **interactions** sont les commandes slash, les menus contextuels, les boutons, les menus de sélection et les modales. **Tous** ajoute les événements gateway (arrivées de membres, messages, réactions, bannissements…) et les tâches planifiées. Prix TTC ; le prix annuel offre deux mois. Le montant et les conditions de renouvellement sont confirmés par Stripe avant le paiement.",
            },
          ],
        },
        {
          id: "limits",
          heading: "Comment fonctionnent les limites",
          blocks: [
            {
              type: "list",
              items: [
                "Chaque exécution d'un déclencheur compte pour **une exécution**, quoi qu'il fasse.",
                "Quand un bot atteint ses exécutions mensuelles, il utilise les [crédits](plans-and-billing#credits) de votre compte. Sans crédits, les nouvelles exécutions sont refusées jusqu'au mois suivant, et le journal d'activité affiche **monthly execution limit reached**.",
                "Enregistrer un programme qui exige une offre payante (un déclencheur d'événement, une planification, ou plus de 5 variables sauvegardées) sur un bot Free est refusé : l'éditeur sélectionne le bloc et propose de **passer ce bot à une offre payante**.",
                "Un bot présent sur plus de serveurs que son offre n'en autorise répond aux commandes par un avertissement et ignore les événements tant qu'il n'est pas passé à une offre supérieure ou n'a pas quitté de serveurs. Le nombre est mis à jour toutes les heures.",
                "Les bots créés avant les offres gardent leurs déclencheurs d'événements en Free pendant 30 jours ; la vue d'ensemble du bot affiche la date.",
                "Un bot Free ajoute **Made with Disblock** au pied du dernier embed de chaque message, après le texte du pied ; les messages en texte simple ne changent pas. L'aperçu et le simulateur de l'éditeur l'affichent, et passer le bot à une offre payante le retire.",
              ],
            },
            {
              type: "callout",
              tone: "note",
              title: "Vérifié par le serveur",
              text: "Les limites sont appliquées par les serveurs de Disblock, pas par le navigateur : ce que montre le tableau de bord correspond toujours à ce que le bot peut faire.",
            },
          ],
        },
        {
          id: "credits",
          heading: "Crédits",
          blocks: [
            {
              type: "p",
              text: "Les crédits sont prépayés et partagés par tous les bots de votre compte. Ajoutez 5 €, 10 € ou 20 € depuis **Compte → Crédits et consommation**. Quand un bot dépasse ses exécutions mensuelles, il achète 1 000 exécutions de plus pour 0,50 €, autant de fois que nécessaire. Rien n'est facturé après coup : sans crédits, le bot s'arrête à sa limite.",
            },
            {
              type: "p",
              text: "La même page affiche votre solde, chaque recharge et chaque achat, et les exécutions de chaque bot ce mois-ci.",
            },
          ],
        },
        {
          id: "upgrade",
          heading: "Passer un bot à une offre payante",
          blocks: [
            {
              type: "steps",
              items: [
                { title: "Ouvrez la page Facturation du bot", text: "Depuis le menu du bot." },
                {
                  title: "Choisissez une période",
                  text: "Mensuelle, ou annuelle pour deux mois offerts.",
                },
                {
                  title: "Choisissez Pro, Ultra ou Max",
                  text: "Payez sur la page sécurisée de Stripe. L'offre s'applique dès que Stripe confirme le paiement.",
                },
              ],
            },
          ],
        },
        {
          id: "manage",
          heading: "Changer d'offre, factures et résiliation",
          blocks: [
            {
              type: "p",
              text: "**Gérer l'abonnement** ouvre le portail client de Stripe : changez l'offre d'un bot, téléchargez vos factures, changez de carte, de période ou résiliez. Un abonnement résilié reste actif jusqu'à la fin de la période payée, et vous pouvez le reprendre d'ici là. Si un paiement échoue, le bot fonctionne en Free jusqu'à régularisation.",
            },
          ],
        },
      ],
    },
    "security-and-data": {
      title: "Sécurité et données personnelles",
      summary:
        "Comment Disblock protège le token de votre bot et vos serveurs, ce qui reste dans votre navigateur, et comment exporter ou supprimer vos données.",
      seoTitle: "Sécurité, confidentialité et export des données — Documentation Disblock",
      seoDescription:
        "Comment Disblock chiffre les tokens de bot, limite les intents et les mentions, garde les données de l'éditeur dans votre navigateur, et vous permet d'exporter ou supprimer votre compte.",
      sections: [
        {
          id: "token",
          heading: "Le token de votre bot",
          blocks: [
            {
              type: "p",
              text: "Les tokens sont chiffrés en AES-256-GCM, liés à leur bot, avant d'être stockés. Ils servent uniquement à connecter votre bot à Discord et ne sont jamais renvoyés au navigateur, pas même à vous.",
            },
          ],
        },
        {
          id: "least-privilege",
          heading: "Le moindre privilège",
          blocks: [
            {
              type: "list",
              items: [
                "Le bot se connecte avec uniquement les événements Discord utilisés par ses blocs.",
                "Le lien d'invitation demande uniquement les permissions utilisées par ses blocs.",
                "Les valeurs saisies par les membres ne peuvent jamais pinger `@everyone`, `@here` ni des rôles.",
              ],
            },
          ],
        },
        {
          id: "browser-data",
          heading: "Ce qui reste dans votre navigateur",
          blocks: [
            {
              type: "p",
              text: "L'éditeur garde brouillons, préférences du canevas, index de recherche des blocs et scénarios de test dans le stockage de votre navigateur. Rien de tout cela n'est envoyé à Disblock. Effacer les données du navigateur les supprime ; les programmes enregistrés et leur historique restent sur le serveur.",
            },
          ],
        },
        {
          id: "export-delete",
          heading: "Exporter ou supprimer vos données",
          blocks: [
            {
              type: "list",
              items: [
                "**Compte → Exporter vos données** télécharge une copie JSON de votre compte, bots, programmes, historique d'exécutions et variables sauvegardées. Les tokens ne sont jamais inclus.",
                "**Paramètres → Retirer le bot** arrête l'hébergement d'un bot et supprime ses commandes slash de Discord. L'application reste à vous dans le Developer Portal.",
                "**Compte → Supprimer le compte** efface définitivement votre compte, vos bots, programmes, journaux et variables, et résilie d'abord tout abonnement. C'est irréversible.",
              ],
            },
            {
              type: "p",
              text: "La [politique de confidentialité](privacy) détaille les données collectées, leur hébergement et vos droits.",
            },
          ],
        },
      ],
    },
    troubleshooting: {
      title: "Dépannage",
      summary:
        "Les solutions aux problèmes les plus fréquents, des commandes absentes aux erreurs de permissions.",
      seoTitle: "Dépanner votre bot Discord — Documentation Disblock",
      seoDescription:
        "Corrigez les commandes slash invisibles, les événements qui ne se déclenchent pas, les erreurs Missing Permissions, les interactions échouées, les problèmes de token et les limites d'offre.",
      sections: [
        {
          id: "commands",
          heading: "Commandes et interactions",
          blocks: [
            {
              type: "qa",
              items: [
                {
                  id: "command-missing",
                  question: "Ma commande slash n'apparaît pas dans Discord",
                  answer: [
                    "Vérifiez que vous avez enregistré : les commandes sont envoyées à Discord à l'enregistrement. Rechargez ensuite Discord (`Ctrl/⌘ + R`), qui garde la liste des commandes en cache.",
                    "Si la commande est grisée ou absente pour certains membres, vérifiez son réglage **qui peut l'utiliser**. Si le bot a été invité sans la portée des commandes, réinvitez-le depuis **Paramètres → Serveurs**.",
                  ],
                },
                {
                  id: "interaction-failed",
                  question: "Discord affiche « Échec de l'interaction »",
                  answer: [
                    "Discord affiche ce message quand aucune réponse n'arrive en 3 secondes. Vérifiez que le bot tourne dans sa **Vue d'ensemble**, puis cherchez l'exécution dans **Activité** : une erreur y indique le bloc en cause.",
                    "Pour un bouton, un menu ou une modale, vérifiez que son ID correspond exactement à celui d'un déclencheur. Si vous avez défini une [Interactions Endpoint URL](discord-setup#http-interactions), vérifiez que c'est bien celle affichée dans Paramètres.",
                  ],
                },
                {
                  id: "button-nothing",
                  question: "Cliquer sur un bouton ne fait rien",
                  answer: [
                    "Chaque bouton a besoin d'un déclencheur [[trigger:when button ID … is clicked]] avec exactement le même ID. Les boutons lien ouvrent une URL et ne lancent jamais de déclencheur.",
                  ],
                },
              ],
            },
          ],
        },
        {
          id: "events",
          heading: "Événements et permissions",
          blocks: [
            {
              type: "qa",
              items: [
                {
                  id: "events-never-fire",
                  question:
                    "Les déclencheurs d'arrivée de membre ou de message ne se lancent jamais",
                  answer: [
                    "Ils exigent des intents privilégiés. Dans **Paramètres → Intents privilégiés**, toute ligne marquée **Requis par les déclencheurs** mais non activée doit être activée dans le Developer Portal. Voir [les étapes](discord-setup#privileged-intents).",
                  ],
                },
                {
                  id: "missing-permissions",
                  question: "Missing Permissions (403) en publiant ou en modérant",
                  answer: [
                    "Placez le rôle du bot au-dessus de chaque rôle qu'il donne, retire ou modère, dans **Paramètres du serveur → Rôles**. Vérifiez ensuite les permissions spécifiques du salon.",
                    "Si vous avez ajouté des blocs qui demandent de nouvelles permissions, réinvitez le bot depuis **Paramètres → Serveurs** : le nouveau lien les inclut.",
                  ],
                },
              ],
            },
          ],
        },
        {
          id: "bot-account",
          heading: "Bot, token et offre",
          blocks: [
            {
              type: "qa",
              items: [
                {
                  id: "bot-offline",
                  question: "Le bot est hors ligne ou le token est refusé",
                  answer: [
                    "Si le token a été réinitialisé dans le Developer Portal, ou par Discord après une fuite, collez le nouveau dans **Paramètres → Token du bot**. Blocs et variables sont conservés.",
                    "Si le bot affiche **Arrêté**, redémarrez-le depuis son en-tête.",
                  ],
                },
                {
                  id: "save-refused",
                  question: "L'enregistrement est refusé à cause de l'offre Free",
                  answer: [
                    "Les programmes avec un déclencheur d'événement, un déclencheur planifié, ou plus de 5 variables sauvegardées exigent une [offre payante](plans-and-billing#upgrade). L'éditeur sélectionne le bloc concerné : retirez-le ou regroupez des variables, ou passez le bot à une offre payante.",
                  ],
                },
                {
                  id: "limit-reached",
                  question: "Activité affiche « monthly execution limit reached »",
                  answer: [
                    "Le bot a utilisé ses exécutions du mois (1 000 en Free) et votre compte n'a plus de [crédits](plans-and-billing#credits). Il répond de nouveau le mois suivant, tout de suite si vous ajoutez des crédits, ou une fois passé à une offre supérieure.",
                  ],
                },
                {
                  id: "lost-changes",
                  question: "Mes modifications non enregistrées ont disparu",
                  answer: [
                    "Les brouillons vivent dans le navigateur et l'onglet où vous avez travaillé. Ouvrez l'éditeur dans ce navigateur et fermez les autres onglets d'éditeur : un seul onglet garde les brouillons.",
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },
};

export function isDocSlug(value: string): value is DocSlug {
  return (DOC_SLUGS as readonly string[]).includes(value);
}

export function docSectionOf(slug: DocSlug): DocSectionId {
  for (const section of DOC_SECTION_IDS) {
    if (DOC_SECTION_ARTICLES[section].includes(slug)) {
      return section;
    }
  }
  throw new Error(`Article "${slug}" belongs to no documentation section`);
}

/** Articles in reading order, across sections, for previous / next links. */
export const DOC_READING_ORDER: readonly DocSlug[] = DOC_SECTION_IDS.flatMap(
  (section) => DOC_SECTION_ARTICLES[section],
);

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

export interface DocSearchHit {
  slug: DocSlug;
  anchor: string | null;
  title: string;
  context: string;
  score: number;
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Searches every article of a locale: each word of the query must appear in the article.
 * Titles weigh more than headings, which weigh more than body text. One hit per article,
 * pointing at the section that matched best.
 */
export function searchDocs(locale: Locale, query: string, limit = 8): DocSearchHit[] {
  const terms = normalize(query)
    .split(/\s+/)
    .map((term) => term.trim())
    .filter((term) => term.length > 0);
  if (terms.length === 0) {
    return [];
  }

  const hits: DocSearchHit[] = [];
  for (const slug of DOC_READING_ORDER) {
    const article = DOCS_COPY[locale][slug];
    const head = normalize(`${article.title} ${article.summary}`);
    const sections = article.sections.map((section) => ({
      section,
      heading: normalize(section.heading),
      body: normalize(sectionText(section)),
    }));
    const everything = `${head} ${sections.map((item) => item.body).join(" ")}`;
    if (!terms.every((term) => everything.includes(term))) {
      continue;
    }

    let best: { section: DocArticleSection; score: number } | null = null;
    for (const item of sections) {
      const score = terms.reduce(
        (total, term) =>
          total + (item.heading.includes(term) ? 3 : 0) + (item.body.includes(term) ? 1 : 0),
        0,
      );
      if (score > 0 && (!best || score > best.score)) {
        best = { section: item.section, score };
      }
    }
    const titleScore = terms.reduce((total, term) => total + (head.includes(term) ? 4 : 0), 0);
    const matchedSection = best !== null && best.score >= titleScore ? best.section : null;
    hits.push({
      slug,
      anchor: matchedSection?.id ?? null,
      title: article.title,
      context: matchedSection?.heading ?? article.summary,
      score: titleScore + (best?.score ?? 0),
    });
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** A troubleshooting entry by its anchor, for the help center's common problems. */
export function troubleshootingEntry(
  locale: Locale,
  id: string,
): { id: string; question: string; answer: string[] } | null {
  for (const section of DOCS_COPY[locale].troubleshooting.sections) {
    for (const block of section.blocks) {
      if (block.type === "qa") {
        const entry = block.items.find((item) => item.id === id);
        if (entry) {
          return entry;
        }
      }
    }
  }
  return null;
}
