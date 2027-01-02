import { filled, message, type SourceCopy } from "../i18n/catalog.ts";
import { TEMPLATE_IDS, type TemplateId } from "../blocks/templateCatalog.ts";
import type { PlaygroundFields, PlaygroundStep } from "../lib/playground.ts";
import { PLAN_GRID, gridLimits } from "./planGrid.ts";
import { PLANS_COPY, type PlansCopy } from "./plansCopy.ts";

/** A block drawn on the public pages: in the docs' examples and the landing's template cards. */
export interface ShowcaseBlock {
  kind:
    | "trigger"
    | "option"
    | "logic"
    | "variable"
    | "action"
    | "role"
    | "channel"
    | "component"
    | "flow";
  label: string;
  detail: string;
  indent?: number;
}

export interface FaqItem {
  question: string;
  answer: string;
}

/** Blocks in the editor: `landing.test.tsx` checks it against the block reference. */
export const BLOCK_COUNT = 366;

const TEMPLATE_COUNT = TEMPLATE_IDS.length;
const FREE_VERSIONS = gridLimits("free").versions ?? 0;
const FREE_BOTS = PLAN_GRID.free_bots_per_account;

/** A template on the landing: its page, and the blocks at the heart of it. */
export interface LandingTemplate {
  id: TemplateId;
  name: string;
  text: string;
  blocks: ShowcaseBlock[];
}

export interface LandingCopy {
  seo: {
    title: string;
    description: string;
    ogImageAlt: string;
  };
  /** What kind of software Disblock is, for search engines and assistants. */
  category: string;
  /** What it does, one fact each, for them too. */
  features: string[];
  /** What tells it apart from the older bot of the same name. */
  identity: string;
  hero: {
    title: string;
    subtitle: string;
    primaryCta: string;
    secondaryCta: string;
    note: string;
    cancelledNotice: string;
  };
  playground: {
    programLabel: string;
    /** The program's text when the page opens. */
    fields: PlaygroundFields;
    fieldLabels: Record<keyof PlaygroundFields, string>;
    blocks: Record<PlaygroundStep | "when" | "used" | "giveRole", string>;
    /** Each block's short name, on its button in the tray. */
    names: Record<PlaygroundStep, string>;
    trayTitle: string;
    trayEmpty: string;
    remove: (name: string) => string;
    previewTitle: string;
    botName: string;
    usedCommand: string;
    announceChannel: string;
    roleGiven: (member: string, role: string) => string;
    noReply: string;
    run: (command: string) => string;
    reset: string;
  };
  templates: {
    title: string;
    subtitle: string;
    items: LandingTemplate[];
    all: string;
  };
  steps: {
    title: string;
    subtitle: string;
    tokenLabel: string;
    tokenState: string;
    checked: string;
    save: string;
    saved: string;
    items: Array<{ title: string; text: string }>;
    guide: string;
    blocks: string;
  };
  proof: {
    title: string;
    subtitle: string;
    simulator: {
      title: string;
      text: string;
      scenario: string;
      steps: string[];
      passed: string;
    };
    history: {
      title: string;
      text: string;
      versions: Array<{ name: string; change: string }>;
      current: string;
      restore: string;
    };
    activity: {
      title: string;
      text: string;
      runs: Array<{ trigger: string; detail: string; ok: boolean }>;
      ok: string;
      failed: string;
    };
  };
  compare: {
    title: string;
    subtitle: string;
    tradeoff: string;
    link: string;
  };
  security: {
    title: string;
    items: Array<{ title: string; description: string }>;
  };
  pricing: PlansCopy;
  faq: {
    title: string;
    items: FaqItem[];
    help: string;
  };
  finalCta: {
    title: string;
    subtitle: string;
    cta: string;
  };
}

export const LANDING_COPY: SourceCopy<LandingCopy> = {
  en: {
    seo: {
      title: "Free Discord Bot Maker | No-Code & Scratch-Style | Disblock",
      description:
        "Disblock is a free Discord bot maker for no-code and low-code Discord bots. Build Scratch-style bot logic with visual blocks, then host it 24/7.",
      ogImageAlt: "Free no-code Discord bot maker with Scratch-style visual blocks",
    },
    category: "No-code Discord bot builder",
    features: [
      `Visual editor with ${BLOCK_COUNT} blocks, in the browser`,
      "Hosting included, 24/7, without a server to rent",
      "Slash commands, buttons, select menus and modals on every plan",
      "Gateway events and scheduled tasks on Starter, Pro, Ultra and Max",
      "Saved variables per member and per server",
      "Simulator to test a bot before it goes live",
      `${TEMPLATE_COUNT} ready-made bot templates`,
      "Version history on every plan",
    ],
    identity:
      "Disblock (disblock.org) is a web app for building and hosting your own Discord bots. It is not the former Disblock bot of disblock.xyz, a separate project that shut down on 31 July 2025.",
    hero: {
      title: "Make free Discord bots by snapping blocks together",
      subtitle:
        "Disblock is a no-code and low-code Discord bot maker. Stack a command, a condition and a reply like Scratch blocks, press Save, and your bot is live. We host it 24/7.",
      primaryCta: "Build my bot for free",
      secondaryCta: "Try it right here",
      note: "No card needed. Free bots stay online, even when nobody uses them.",
      cancelledNotice: "Discord sign-in was cancelled. You can try again whenever you are ready.",
    },
    playground: {
      programLabel: "Example program, editable",
      fields: {
        command: "daily",
        coins: "50",
        bonus: "20",
        threshold: "150",
        role: "Regular",
        announce: "{user} now has {member:coins} coins!",
        reply: "Here you go! You have {member:coins} coins.",
      },
      fieldLabels: {
        command: "Command name",
        coins: "Coins added",
        bonus: "Largest bonus",
        threshold: "Coins needed for the role",
        role: "Role name",
        announce: "Announcement in #general",
        reply: "Reply text",
      },
      blocks: {
        when: "when /",
        used: "is used",
        coins: "add to the member's coins",
        bonus: "add to the member's coins a random number from 1 to",
        role: "if member's coins ≥",
        giveRole: "give role",
        announce: "send in #general",
        reply: "reply",
      },
      names: {
        coins: "Add coins",
        bonus: "Random bonus",
        role: "Give a role at a score",
        announce: "Announce in #general",
        reply: "Reply",
      },
      trayTitle: "Snap on another block",
      trayEmpty: "Every block is in. Run it a few times and watch the coins add up.",
      remove: message.en("Remove the block “{name}”", "name"),
      previewTitle: "What members see in Discord",
      botName: "Your bot",
      usedCommand: "used",
      announceChannel: "in #general",
      roleGiven: message.en("{member} received the role {role}.", "member", "role"),
      noReply: "The command ran, but nothing answered. Snap on a reply block.",
      run: message.en("Run /{command}", "command"),
      reset: "Reset",
    },
    templates: {
      title: "Start from a bot that already works",
      subtitle:
        "Pick a template, fill in a channel or a role, then change any block you like. Free templates run on every plan.",
      items: [
        {
          id: "dynamic_tickets",
          name: "Support tickets",
          text: "Each request opens its own private channel, with a button to close it.",
          blocks: [
            { kind: "trigger", label: "when /", detail: "ticket" },
            { kind: "channel", label: "create channel", detail: "ticket-{user.name}", indent: 1 },
            { kind: "action", label: "reply", detail: "Your ticket is open", indent: 1 },
          ],
        },
        {
          id: "command_levels",
          name: "Levels and XP",
          text: "Members claim XP once an hour, level up and show off their rank card.",
          blocks: [
            { kind: "trigger", label: "when /", detail: "claim-xp" },
            { kind: "variable", label: "add to the member's xp", detail: "15 to 30", indent: 1 },
            { kind: "logic", label: "if member's xp ≥", detail: "100", indent: 1 },
            { kind: "action", label: "reply", detail: "Level up!", indent: 2 },
          ],
        },
        {
          id: "role_menu",
          name: "Role menu",
          text: "Members pick their roles from a menu. Picking one again removes it.",
          blocks: [
            { kind: "trigger", label: "when menu is chosen", detail: "roles" },
            { kind: "role", label: "give role", detail: "Events", indent: 1 },
            { kind: "action", label: "reply", detail: "Role added", indent: 1 },
          ],
        },
        {
          id: "moderation_commands",
          name: "Moderation",
          text: "/warn, /mute and /kick for your moderators, with a log and warnings that add up.",
          blocks: [
            { kind: "trigger", label: "when /", detail: "warn" },
            { kind: "option", label: "option", detail: "member", indent: 1 },
            { kind: "logic", label: "if member has role", detail: "Moderator", indent: 1 },
            { kind: "action", label: "send in #mod-log", detail: "Warned", indent: 2 },
          ],
        },
        {
          id: "verification_gate",
          name: "Rules to accept",
          text: "New members read your rules and click a button to get their role.",
          blocks: [
            { kind: "trigger", label: "when button is clicked", detail: "I accept" },
            { kind: "role", label: "give role", detail: "Member", indent: 1 },
            { kind: "action", label: "reply", detail: "Welcome in!", indent: 1 },
          ],
        },
        {
          id: "welcome",
          name: "Welcome and goodbye",
          text: "Greets each new member with a card and gives them a starter role.",
          blocks: [
            { kind: "trigger", label: "when a member joins", detail: "any" },
            { kind: "action", label: "send in #welcome", detail: "Hi {user}!", indent: 1 },
            { kind: "role", label: "give role", detail: "Newcomer", indent: 1 },
          ],
        },
      ],
      all: filled.en("See all {templateCount} templates", { templateCount: TEMPLATE_COUNT }),
    },
    steps: {
      title: "Online in three steps",
      subtitle: "Everything happens in your browser. Your computer can stay off.",
      tokenLabel: "Bot token",
      tokenState: "Encrypted",
      checked: "No problems found",
      save: "Save",
      saved: "Live on your server",
      items: [
        {
          title: "Connect a bot",
          text: "Create an application in Discord's Developer Portal and paste its bot token. The setup guide shows where to click.",
        },
        {
          title: "Snap your blocks",
          text: filled.en(
            "{blockCount} blocks cover commands, buttons, roles, moderation, saved variables and web requests. Anything incomplete is flagged before you save.",
            { blockCount: BLOCK_COUNT },
          ),
        },
        {
          title: "Press Save",
          text: "Your slash commands go to Discord and the new version replaces the old one in seconds, while the bot stays online.",
        },
      ],
      guide: "Read the setup guide",
      blocks: filled.en("Browse all {blockCount} blocks", { blockCount: BLOCK_COUNT }),
    },
    proof: {
      title: "Break it here, not on your server",
      subtitle: "Testing, undoing and finding out what went wrong are part of every plan.",
      simulator: {
        title: "Try a command before anyone sees it",
        text: "The simulator runs any trigger with the member and options you choose, and shows each step. Save the test and replay it after a change.",
        scenario: "/warn by a member without the role",
        steps: ["Read option: member", "Has role Moderator? No", "Reply: Moderators only"],
        passed: "Scenario passed",
      },
      history: {
        title: "Undo a bad save",
        text: filled.en(
          "Every save is a version you can compare and restore in one click. A Free bot keeps the last {freeVersions}.",
          { freeVersions: FREE_VERSIONS },
        ),
        versions: [
          { name: "Version 12", change: "Changed the reply of /daily" },
          { name: "Version 11", change: "Added /ticket" },
          { name: "Version 10", change: "Added the role menu" },
        ],
        current: "Live",
        restore: "Restore",
      },
      activity: {
        title: "See why a run failed",
        text: "The activity log keeps each run with its trigger, its duration and the error if there was one.",
        runs: [
          { trigger: "/ticket", detail: "64 ms", ok: true },
          { trigger: "/warn", detail: "Missing permission: Manage Roles", ok: false },
          { trigger: "/daily", detail: "13 ms", ok: true },
        ],
        ok: "Succeeded",
        failed: "Failed",
      },
    },
    compare: {
      title: "Free, and it stays on",
      subtitle:
        "Disblock and BotGhost side by side: what you get for free, then the price of one paid bot.",
      tradeoff:
        "BotGhost's free plan also has things ours does not: 3 event triggers and ready-made modules. On Disblock, events such as a member joining start with Starter.",
      link: "Read the full comparison and its sources",
    },
    security: {
      title: "Your token and your server stay yours",
      items: [
        {
          title: "The token is encrypted",
          description:
            "Sealed with AES-256-GCM and tied to its bot. It is never sent back to a browser, not even yours.",
        },
        {
          title: "No surprise @everyone",
          description:
            "Text typed by a member can't ping @everyone or a role through your bot's messages.",
        },
        {
          title: "Only the events you use",
          description:
            "Disblock reads your blocks and asks Discord for those events, nothing else.",
        },
      ],
    },
    pricing: PLANS_COPY.en,
    faq: {
      title: "Questions people ask first",
      items: [
        {
          question: "What is Disblock?",
          answer:
            "Disblock is a free, no-code Discord bot maker that runs in your browser. You snap blocks together to build slash commands, buttons, menus and automations, and Disblock hosts the bot 24/7. The bot is your own Discord application, with its own name and picture.",
        },
        {
          question: "Do I need to know how to code or rent a VPS?",
          answer:
            "No. You assemble your bot visually using Disblock's block editor in your browser, and Disblock runs and hosts the bot 24/7 for you.",
        },
        {
          question: "Is my Discord bot token safe with Disblock?",
          answer:
            "Yes. Your bot token is encrypted at rest using AES-256-GCM bound to your bot's ID, used solely to connect your bot to Discord, and never sent back to the frontend.",
        },
        {
          question: "How quickly do changes go live after editing blocks?",
          answer:
            "Within seconds. When you click Save, Disblock validates your blocks, updates your slash commands on Discord, and swaps the new program into the running bot without disconnecting it.",
        },
        {
          question: "What happens if my bot already had slash commands?",
          answer:
            "Once connected, Disblock manages the bot's slash commands based on the triggers defined in your block workspace, keeping Discord in sync whenever you save.",
        },
        {
          question: "Can my bot remember points, levels, or counters per member?",
          answer:
            "Yes. A variable is saved per member, user, channel, message or server, or for the whole bot, and keeps its value between runs. Read it in a message with {member:NAME} or {guild:NAME}.",
        },
        {
          question: "How much does Disblock cost?",
          answer:
            "Free costs nothing: 3 bots per account that answer slash commands, buttons, menus and modals, with 1,000 DCU a month each (a command or a click uses one). Gateway events, scheduled tasks and higher limits come with Starter (€3.99 a month), Pro (€7.99), Ultra (€15.99) or Max (€31.99), chosen per bot. Prepaid credits cover extra DCU.",
        },
        {
          question: "Is this the same Disblock as the old Discord bot?",
          answer:
            "No. Another project named Disblock, a single Discord bot at disblock.xyz, shut down on 31 July 2025. Disblock at disblock.org is a different service, online today, where you build and host bots of your own.",
        },
      ],
      help: "Search the help center",
    },
    finalCta: {
      title: "Snap your first block",
      subtitle: filled.en(
        "Up to {freeBots} Free bots per account, no card needed. Sign in with Discord and start with one command.",
        { freeBots: FREE_BOTS },
      ),
      cta: "Build my bot for free",
    },
  },
  fr: {
    seo: {
      title: "Disblock — Créer un bot Discord gratuit, sans code",
      description:
        "Disblock est un créateur de bots Discord gratuit, no-code et low-code. Assemblez des blocs visuels, comme dans Scratch, puis hébergez votre bot 24/7.",
      ogImageAlt: "Créateur gratuit de bots Discord no-code avec éditeur visuel en blocs",
    },
    category: "Créateur de bots Discord sans code",
    features: [
      `Éditeur visuel de ${BLOCK_COUNT} blocs, dans le navigateur`,
      "Hébergement inclus, 24/7, sans serveur à louer",
      "Commandes slash, boutons, menus et modales avec toutes les offres",
      "Événements gateway et tâches planifiées avec Starter, Pro, Ultra et Max",
      "Variables sauvegardées par membre et par serveur",
      "Simulateur pour tester un bot avant sa mise en ligne",
      `${TEMPLATE_COUNT} modèles de bots prêts à l'emploi`,
      "Historique des versions avec toutes les offres",
    ],
    identity:
      "Disblock (disblock.org) est une application web pour créer et héberger ses propres bots Discord. Ce n'est pas l'ancien bot Disblock de disblock.xyz, un projet distinct qui a fermé le 31 juillet 2025.",
    hero: {
      title: "Créez des bots Discord gratuits en emboîtant des blocs",
      subtitle:
        "Disblock est un créateur de bots Discord no-code et low-code. Empilez une commande, une condition et une réponse comme dans Scratch, enregistrez, et votre bot est en ligne. Nous l'hébergeons 24/7.",
      primaryCta: "Créer mon bot gratuitement",
      secondaryCta: "Essayer ici même",
      note: "Sans carte bancaire. Les bots Free restent en ligne, même quand personne ne les utilise.",
      cancelledNotice:
        "La connexion Discord a été annulée. Vous pouvez réessayer quand vous voulez.",
    },
    playground: {
      programLabel: "Programme d'exemple, modifiable",
      fields: {
        command: "daily",
        coins: "50",
        bonus: "20",
        threshold: "150",
        role: "Habitué",
        announce: "{user} a maintenant {member:coins} pièces !",
        reply: "Et voilà ! Vous avez {member:coins} pièces.",
      },
      fieldLabels: {
        command: "Nom de la commande",
        coins: "Pièces ajoutées",
        bonus: "Bonus maximal",
        threshold: "Pièces nécessaires pour le rôle",
        role: "Nom du rôle",
        announce: "Annonce dans #général",
        reply: "Texte de la réponse",
      },
      blocks: {
        when: "quand /",
        used: "est utilisée",
        coins: "ajouter aux pièces du membre",
        bonus: "ajouter aux pièces du membre un nombre au hasard de 1 à",
        role: "si pièces du membre ≥",
        giveRole: "donner le rôle",
        announce: "envoyer dans #général",
        reply: "répondre",
      },
      names: {
        coins: "Ajouter des pièces",
        bonus: "Bonus au hasard",
        role: "Donner un rôle au bon score",
        announce: "Annoncer dans #général",
        reply: "Répondre",
      },
      trayTitle: "Emboîtez un autre bloc",
      trayEmpty:
        "Tous les blocs sont en place. Lancez la commande plusieurs fois et regardez les pièces s'accumuler.",
      remove: message.fr("Retirer le bloc « {name} »", "name"),
      previewTitle: "Ce que voient les membres sur Discord",
      botName: "Votre bot",
      usedCommand: "a utilisé",
      announceChannel: "dans #général",
      roleGiven: message.fr("{member} a reçu le rôle {role}.", "member", "role"),
      noReply: "La commande s'est exécutée, mais rien n'a répondu. Emboîtez un bloc répondre.",
      run: message.fr("Lancer /{command}", "command"),
      reset: "Réinitialiser",
    },
    templates: {
      title: "Partez d'un bot qui marche déjà",
      subtitle:
        "Choisissez un modèle, indiquez un salon ou un rôle, puis changez les blocs que vous voulez. Les modèles Free fonctionnent avec toutes les offres.",
      items: [
        {
          id: "dynamic_tickets",
          name: "Tickets de support",
          text: "Chaque demande ouvre son propre salon privé, avec un bouton pour le fermer.",
          blocks: [
            { kind: "trigger", label: "quand /", detail: "ticket" },
            { kind: "channel", label: "créer un salon", detail: "ticket-{user.name}", indent: 1 },
            { kind: "action", label: "répondre", detail: "Ticket ouvert", indent: 1 },
          ],
        },
        {
          id: "command_levels",
          name: "Niveaux et XP",
          text: "Les membres réclament de l'XP chaque heure, montent de niveau et affichent leur rang.",
          blocks: [
            { kind: "trigger", label: "quand /", detail: "claim-xp" },
            { kind: "variable", label: "ajouter à l'xp du membre", detail: "15 à 30", indent: 1 },
            { kind: "logic", label: "si xp du membre ≥", detail: "100", indent: 1 },
            { kind: "action", label: "répondre", detail: "Niveau gagné !", indent: 2 },
          ],
        },
        {
          id: "role_menu",
          name: "Menu de rôles",
          text: "Les membres choisissent leurs rôles dans un menu. Choisir à nouveau retire le rôle.",
          blocks: [
            { kind: "trigger", label: "quand menu choisi", detail: "roles" },
            { kind: "role", label: "donner le rôle", detail: "Événements", indent: 1 },
            { kind: "action", label: "répondre", detail: "Rôle ajouté", indent: 1 },
          ],
        },
        {
          id: "moderation_commands",
          name: "Modération",
          text: "/warn, /mute et /kick pour vos modérateurs, avec un journal et des avertissements comptés.",
          blocks: [
            { kind: "trigger", label: "quand /", detail: "warn" },
            { kind: "option", label: "option", detail: "membre", indent: 1 },
            { kind: "logic", label: "si le membre a le rôle", detail: "Modo", indent: 1 },
            { kind: "action", label: "envoyer dans #logs", detail: "Averti", indent: 2 },
          ],
        },
        {
          id: "verification_gate",
          name: "Règlement à accepter",
          text: "Les nouveaux membres lisent vos règles et cliquent sur un bouton pour avoir leur rôle.",
          blocks: [
            { kind: "trigger", label: "quand bouton cliqué", detail: "J'accepte" },
            { kind: "role", label: "donner le rôle", detail: "Membre", indent: 1 },
            { kind: "action", label: "répondre", detail: "Bienvenue !", indent: 1 },
          ],
        },
        {
          id: "welcome",
          name: "Bienvenue et au revoir",
          text: "Accueille chaque nouveau membre avec une carte et lui donne un premier rôle.",
          blocks: [
            { kind: "trigger", label: "quand un membre arrive", detail: "tous" },
            { kind: "action", label: "envoyer dans #accueil", detail: "Salut {user} !", indent: 1 },
            { kind: "role", label: "donner le rôle", detail: "Nouveau", indent: 1 },
          ],
        },
      ],
      all: filled.fr("Voir les {templateCount} modèles", { templateCount: TEMPLATE_COUNT }),
    },
    steps: {
      title: "En ligne en trois étapes",
      subtitle: "Tout se passe dans votre navigateur. Votre ordinateur peut rester éteint.",
      tokenLabel: "Token du bot",
      tokenState: "Chiffré",
      checked: "Aucun problème trouvé",
      save: "Enregistrer",
      saved: "En ligne sur votre serveur",
      items: [
        {
          title: "Connectez un bot",
          text: "Créez une application dans le portail développeur de Discord et collez son token. Le guide montre où cliquer.",
        },
        {
          title: "Emboîtez vos blocs",
          text: filled.fr(
            "{blockCount} blocs couvrent commandes, boutons, rôles, modération, variables enregistrées et requêtes web. Ce qui est incomplet est signalé avant l'enregistrement.",
            { blockCount: BLOCK_COUNT },
          ),
        },
        {
          title: "Enregistrez",
          text: "Vos commandes slash partent chez Discord et la nouvelle version remplace l'ancienne en quelques secondes, sans couper le bot.",
        },
      ],
      guide: "Lire le guide d'installation",
      blocks: filled.fr("Parcourir les {blockCount} blocs", { blockCount: BLOCK_COUNT }),
    },
    proof: {
      title: "Cassez tout ici, pas sur votre serveur",
      subtitle:
        "Tester, revenir en arrière et comprendre une erreur font partie de toutes les offres.",
      simulator: {
        title: "Essayez une commande avant tout le monde",
        text: "Le simulateur lance n'importe quel déclencheur avec le membre et les options de votre choix, et montre chaque étape. Gardez le test et rejouez-le après une modification.",
        scenario: "/warn par un membre sans le rôle",
        steps: ["Option lue : membre", "A le rôle Modo ? Non", "Réponse : réservé aux modos"],
        passed: "Scénario réussi",
      },
      history: {
        title: "Annulez un mauvais enregistrement",
        text: filled.fr(
          "Chaque enregistrement est une version à comparer et à restaurer en un clic. Un bot Free garde les {freeVersions} dernières.",
          { freeVersions: FREE_VERSIONS },
        ),
        versions: [
          { name: "Version 12", change: "Réponse de /daily modifiée" },
          { name: "Version 11", change: "Ajout de /ticket" },
          { name: "Version 10", change: "Ajout du menu de rôles" },
        ],
        current: "En ligne",
        restore: "Restaurer",
      },
      activity: {
        title: "Comprenez pourquoi ça a échoué",
        text: "Le journal d'activité garde chaque exécution avec son déclencheur, sa durée et l'erreur s'il y en a une.",
        runs: [
          { trigger: "/ticket", detail: "64 ms", ok: true },
          { trigger: "/warn", detail: "Permission manquante : Gérer les rôles", ok: false },
          { trigger: "/daily", detail: "13 ms", ok: true },
        ],
        ok: "Réussie",
        failed: "Échouée",
      },
    },
    compare: {
      title: "Gratuit, et toujours allumé",
      subtitle:
        "Disblock et BotGhost côte à côte : ce que vous avez gratuitement, puis le prix d'un bot payant.",
      tradeoff:
        "L'offre gratuite de BotGhost contient aussi ce que la nôtre n'a pas : 3 déclencheurs d'événements et des modules prêts à l'emploi. Sur Disblock, les événements comme l'arrivée d'un membre commencent avec Starter.",
      link: "Lire le comparatif complet et ses sources",
    },
    security: {
      title: "Votre token et votre serveur restent à vous",
      items: [
        {
          title: "Le token est chiffré",
          description:
            "Scellé en AES-256-GCM et lié à son bot. Il n'est jamais renvoyé à un navigateur, pas même au vôtre.",
        },
        {
          title: "Pas de @everyone surprise",
          description:
            "Le texte saisi par un membre ne peut mentionner ni @everyone ni un rôle dans les messages de votre bot.",
        },
        {
          title: "Seulement les événements utiles",
          description:
            "Disblock lit vos blocs et ne demande à Discord que ces événements-là, rien d'autre.",
        },
      ],
    },
    pricing: PLANS_COPY.fr,
    faq: {
      title: "Les premières questions qu'on nous pose",
      items: [
        {
          question: "Qu'est-ce que Disblock ?",
          answer:
            "Disblock est un créateur de bots Discord gratuit et sans code, dans votre navigateur. Vous emboîtez des blocs pour créer des commandes slash, des boutons, des menus et des automatisations, et Disblock héberge le bot 24/7. Le bot est votre propre application Discord, avec son nom et son image.",
        },
        {
          question: "Faut-il savoir coder ou louer un VPS ?",
          answer:
            "Non. Vous assemblez le comportement de votre bot dans l'éditeur visuel depuis votre navigateur, et Disblock l'héberge en continu 24/7.",
        },
        {
          question: "Mon token de bot Discord est-il en sécurité ?",
          answer:
            "Oui. Votre token est chiffré au repos en AES-256-GCM avec liaison à l'ID du bot, utilisé uniquement pour connecter le bot à Discord et jamais renvoyé au navigateur.",
        },
        {
          question: "Combien de temps faut-il pour appliquer une modification ?",
          answer:
            "Quelques secondes. À la sauvegarde, Disblock valide vos blocs, met à jour les commandes slash sur Discord et remplace le programme en cours d'exécution sans déconnecter le bot.",
        },
        {
          question: "Que deviennent les commandes slash existantes de mon bot ?",
          answer:
            "Une fois connecté, Disblock gère les commandes slash de votre bot à partir des déclencheurs présents dans votre espace de blocs afin de garder Discord synchronisé.",
        },
        {
          question: "Mon bot peut-il mémoriser des points, niveaux ou compteurs ?",
          answer:
            "Oui. Une variable se sauvegarde par membre, utilisateur, salon, message ou serveur, ou pour tout le bot, et garde sa valeur entre les exécutions. Lisez-la dans un message avec {member:NOM} ou {guild:NOM}.",
        },
        {
          question: "Combien coûte Disblock ?",
          answer:
            "Free ne coûte rien : 3 bots par compte qui répondent aux commandes slash, boutons, menus et modales, avec 1 000 DCU par mois chacun (une commande ou un clic en utilise un). Les événements gateway, les tâches planifiées et des limites plus hautes viennent avec Starter (3,99 € par mois), Pro (7,99 €), Ultra (15,99 €) ou Max (31,99 €), choisis par bot. Des crédits prépayés couvrent les DCU supplémentaires.",
        },
        {
          question: "Est-ce le même Disblock que l'ancien bot Discord ?",
          answer:
            "Non. Un autre projet nommé Disblock, un bot Discord unique sur disblock.xyz, a fermé le 31 juillet 2025. Disblock sur disblock.org est un service différent, en ligne aujourd'hui, où vous créez et hébergez vos propres bots.",
        },
      ],
      help: "Chercher dans le centre d'aide",
    },
    finalCta: {
      title: "Emboîtez votre premier bloc",
      subtitle: filled.fr(
        "Jusqu'à {freeBots} bots Free par compte, sans carte bancaire. Connectez-vous avec Discord et commencez par une commande.",
        { freeBots: FREE_BOTS },
      ),
      cta: "Créer mon bot gratuitement",
    },
  },
};
