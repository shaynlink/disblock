import { PLANS_COPY, type PlansCopy } from "./plansCopy.ts";
import type { Locale } from "./publicRoutes.ts";
import { SITE_COPY, type SiteCopy } from "./siteCopy.ts";

export interface ShowcaseBlock {
  kind: "trigger" | "option" | "logic" | "variable" | "action" | "role" | "flow";
  label: string;
  detail: string;
  indent?: number;
}

export interface ShowcaseExample {
  id: string;
  tabLabel: string;
  summary: string;
  blocks: ShowcaseBlock[];
  discordUser: string;
  discordCommandOrEvent: string;
  discordBotName: string;
  discordReply: string;
  discordNote: string;
}

export interface CapabilityItem {
  category: string;
  color: string;
  title: string;
  description: string;
  tags: string[];
}

/** One plan card of the landing page's pricing section. */
export interface FaqItem {
  question: string;
  answer: string;
}

export interface LandingCopy {
  seo: {
    title: string;
    description: string;
    ogImageAlt: string;
  };
  a11y: SiteCopy["landing"]["a11y"];
  nav: SiteCopy["landing"]["nav"];
  hero: {
    badge: string;
    title: string;
    subtitle: string;
    primaryCta: string;
    dashboardCta: string;
    secondaryCta: string;
    cancelledNotice: string;
    trustPoints: string[];
  };
  showcase: {
    eyebrow: string;
    editorTitle: string;
    previewTitle: string;
    tabListLabel: string;
    examples: ShowcaseExample[];
  };
  howItWorks: {
    eyebrow: string;
    title: string;
    subtitle: string;
    steps: Array<{
      number: string;
      title: string;
      description: string;
    }>;
  };
  capabilities: {
    eyebrow: string;
    title: string;
    subtitle: string;
    items: CapabilityItem[];
  };
  security: {
    eyebrow: string;
    title: string;
    subtitle: string;
    items: Array<{
      title: string;
      description: string;
    }>;
  };
  pricing: PlansCopy;
  faq: {
    eyebrow: string;
    title: string;
    items: FaqItem[];
  };
  finalCta: {
    title: string;
    subtitle: string;
    cta: string;
  };
  footer: SiteCopy["landing"]["footer"];
}

export const LANDING_COPY: Record<Locale, LandingCopy> = {
  en: {
    seo: {
      title: "Disblock — Build Discord Bots with Visual Blocks (24/7 Hosted)",
      description:
        "Create custom Discord bots without writing code or managing servers. Snap triggers, conditions, roles, and persistent variables in visual blocks — Disblock hosts your bot 24/7.",
      ogImageAlt: "Disblock visual Discord bot builder and 24/7 hosting",
    },
    a11y: SITE_COPY.en.landing.a11y,
    nav: SITE_COPY.en.landing.nav,
    hero: {
      badge: "Free plan, no card needed • 24/7 managed hosting",
      title: "Build Discord bots with blocks. We host them 24/7.",
      subtitle:
        "No code, no VPS, no setup headaches. Connect your Discord bot, snap slash commands, conditions, roles, and persistent member variables together — and go live in seconds.",
      primaryCta: "Start building with Discord",
      dashboardCta: "Go to your bots",
      secondaryCta: "See how it works",
      cancelledNotice: "Discord sign-in was cancelled. You can try again whenever you are ready.",
      trustPoints: [
        "AES-256-GCM encrypted bot tokens",
        "Instant hot-swap updates without reconnecting",
        "Minimal Discord gateway intents requested",
      ],
    },
    showcase: {
      eyebrow: "Visual editor preview",
      editorTitle: "Block workspace",
      previewTitle: "Live Discord result",
      tabListLabel: "Example bot workflows",
      examples: [
        {
          id: "welcome",
          tabLabel: "Welcome & Role",
          summary:
            "Greet new members in a welcome channel and assign a starter role automatically.",
          blocks: [
            { kind: "trigger", label: "when a member joins", detail: "Server Members intent" },
            {
              kind: "action",
              label: "send",
              detail: '"Welcome {user} to the server!" in #welcome',
              indent: 1,
            },
            { kind: "role", label: "give role ID", detail: "Member", indent: 1 },
          ],
          discordUser: "@alex",
          discordCommandOrEvent: "just joined the server",
          discordBotName: "CommunityBot",
          discordReply: "Welcome @alex to the server! Role @Member added.",
          discordNote: "Runs automatically on every member join",
        },
        {
          id: "points",
          tabLabel: "Points & Levels",
          summary:
            "Reward active members with persistent per-member points and automatic milestones.",
          blocks: [
            { kind: "trigger", label: "when a message contains", detail: '"gg" (ignore case)' },
            {
              kind: "variable",
              label: "change member's points by",
              detail: "random 5 to 10",
              indent: 1,
            },
            {
              kind: "logic",
              label: "if",
              detail: "member's points ≥ 100",
              indent: 1,
            },
            {
              kind: "action",
              label: "reply",
              detail: '"Level up {user}! Total: {member:points} pts"',
              indent: 2,
            },
          ],
          discordUser: "@sam",
          discordCommandOrEvent: "gg team, great match!",
          discordBotName: "CommunityBot",
          discordReply: "Level up @sam! Total: 105 pts",
          discordNote: "Saved in Postgres per member across restarts",
        },
        {
          id: "slash",
          tabLabel: "Slash Commands",
          summary:
            "Register native Discord /commands with typed options and private ephemeral replies.",
          blocks: [
            { kind: "trigger", label: "when /hello is used", detail: '"Greet a member"' },
            {
              kind: "option",
              label: "option member",
              detail: "type: member · required",
              indent: 1,
            },
            {
              kind: "action",
              label: "reply",
              detail: '"Hey {option.member}, welcome from {user.name}!" (ephemeral)',
              indent: 1,
            },
          ],
          discordUser: "@maya",
          discordCommandOrEvent: "/hello member:@alex",
          discordBotName: "CommunityBot",
          discordReply: "Hey @alex, welcome from maya!",
          discordNote: "Slash commands sync to Discord on Save",
        },
      ],
    },
    howItWorks: {
      eyebrow: "How it works",
      title: "From zero to a live Discord bot in 3 steps",
      subtitle:
        "Everything runs in your browser and on Disblock's always-on Rust runtime. No terminal, no Node.js process to babysit.",
      steps: [
        {
          number: "01",
          title: "Connect your Discord bot",
          description:
            "Sign in with Discord, create an application in the Discord Developer Portal, and paste its bot token. Your token is encrypted with AES-256-GCM before storage.",
        },
        {
          number: "02",
          title: "Snap blocks together",
          description:
            "Combine triggers, command options, if/else conditions, role checks, math, delays, and saved per-member or per-server variables.",
        },
        {
          number: "03",
          title: "Click Save — it's live",
          description:
            "Saving pushes your slash commands straight to Discord and hot-swaps your program into the running bot in seconds without disconnecting it.",
        },
      ],
    },
    capabilities: {
      eyebrow: "What you can build",
      title: "Real logic, persistent memory, zero boilerplate",
      subtitle:
        "Unlike rigid preset bots, Disblock lets you shape exact rules for your server using visual blocks backed by a deterministic interpreter.",
      items: [
        {
          category: "Triggers",
          color: "var(--block-trigger)",
          title: "Slash commands & events",
          description:
            "React when members run /commands with typed options, join the server, or send messages matching text patterns.",
          tags: ["/slash_command", "member_join", "message_contains"],
        },
        {
          category: "Logic & Roles",
          color: "var(--block-logic)",
          title: "Conditions & permission checks",
          description:
            "Branch flows with if/else, number and text comparisons, boolean operators (and/or/not), and role membership checks.",
          tags: ["if / else", "has role", "compare", "and / or / not"],
        },
        {
          category: "Variables",
          color: "var(--block-variable)",
          title: "Persistent server & member state",
          description:
            "Store points, counters, or custom values scoped to a single run, a specific member, or the entire server.",
          tags: ["local", "member:points", "server:counter"],
        },
        {
          category: "Actions & Flow",
          color: "var(--block-action)",
          title: "Messages, reactions, roles & timing",
          description:
            "Send channel messages or ephemeral replies, add emoji reactions, grant or remove roles, roll random numbers, or wait between steps.",
          tags: ["reply", "send_message", "react", "add/remove role", "wait"],
        },
      ],
    },
    security: {
      eyebrow: "Built for safety & uptime",
      title: "Designed to keep your bot token and server safe",
      subtitle:
        "Running custom bots shouldn't mean risking leaked tokens or accidental @everyone pings.",
      items: [
        {
          title: "AES-256-GCM encrypted tokens",
          description:
            "Every bot token is sealed with authenticated encryption bound to its unique bot ID and never exposed back to the browser.",
        },
        {
          title: "Least-privilege Discord intents",
          description:
            "Disblock inspects your blocks and requests only the Discord gateway intents your bot actually uses, skipping unused events.",
        },
        {
          title: "Mention & validation guardrails",
          description:
            "User-supplied placeholders can never trigger @everyone or role pings, and incomplete blocks are flagged before saving.",
        },
        {
          title: "Live execution logs",
          description:
            "Inspect trigger runs, durations, and any runtime error directly from your bot's Activity dashboard.",
        },
      ],
    },
    pricing: PLANS_COPY.en,
    faq: {
      eyebrow: "FAQ",
      title: "Frequently asked questions",
      items: [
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
            "Yes. Variables support three scopes: this run only (local), per member, and per server. Member and server variables persist across runs and can be used inside messages with {member:NAME} or {server:NAME}.",
        },
        {
          question: "How much does Disblock cost?",
          answer:
            "Free costs nothing: 3 bots per account that answer slash commands, buttons, menus and modals, with 1,000 runs a month each. Gateway events, scheduled tasks and higher limits come with Pro (€6 a month), Ultra (€20) or Max (€50), chosen per bot. Prepaid credits cover extra runs.",
        },
      ],
    },
    finalCta: {
      title: "Ready to launch your Discord bot?",
      subtitle:
        "Sign in with Discord, connect your bot token, and ship your first command in minutes.",
      cta: "Sign in with Discord",
    },
    footer: SITE_COPY.en.landing.footer,
  },
  fr: {
    seo: {
      title: "Disblock — Créez des bots Discord en blocs visuels (Hébergés 24/7)",
      description:
        "Créez des bots Discord sur mesure sans coder ni gérer de serveur. Assemblez déclencheurs, conditions, rôles et variables persistantes en blocs visuels — Disblock héberge votre bot 24/7.",
      ogImageAlt: "Disblock — éditeur visuel de bots Discord et hébergement 24/7",
    },
    a11y: SITE_COPY.fr.landing.a11y,
    nav: SITE_COPY.fr.landing.nav,
    hero: {
      badge: "Offre Free sans carte bancaire • Hébergement géré 24/7",
      title: "Créez vos bots Discord en blocs. On les héberge 24/7.",
      subtitle:
        "Sans code, sans VPS et sans configuration serveur. Connectez votre bot Discord, assemblez commandes slash, conditions, rôles et variables persistantes — et publiez en quelques secondes.",
      primaryCta: "Commencer avec Discord",
      dashboardCta: "Accéder à mes bots",
      secondaryCta: "Voir comment ça marche",
      cancelledNotice:
        "La connexion Discord a été annulée. Vous pouvez réessayer quand vous voulez.",
      trustPoints: [
        "Tokens chiffrés en AES-256-GCM",
        "Mises à jour instantanées sans reconnexion",
        "Intents Discord minimaux demandés",
      ],
    },
    showcase: {
      eyebrow: "Aperçu de l'éditeur visuel",
      editorTitle: "Espace de blocs",
      previewTitle: "Rendu en direct sur Discord",
      tabListLabel: "Exemples de bots réalisables",
      examples: [
        {
          id: "welcome",
          tabLabel: "Bienvenue & Rôle",
          summary:
            "Accueillez les nouveaux membres dans un salon et attribuez un rôle automatiquement.",
          blocks: [
            { kind: "trigger", label: "quand un membre rejoint", detail: "Intent Server Members" },
            {
              kind: "action",
              label: "envoyer",
              detail: '"Bienvenue {user} sur le serveur !" dans #bienvenue',
              indent: 1,
            },
            { kind: "role", label: "donner le rôle ID", detail: "Membre", indent: 1 },
          ],
          discordUser: "@alex",
          discordCommandOrEvent: "vient de rejoindre le serveur",
          discordBotName: "CommunityBot",
          discordReply: "Bienvenue @alex sur le serveur ! Rôle @Membre ajouté.",
          discordNote: "S'exécute automatiquement à chaque arrivée",
        },
        {
          id: "points",
          tabLabel: "Points & Niveaux",
          summary:
            "Récompensez les membres actifs avec des points persistants et des paliers automatiques.",
          blocks: [
            { kind: "trigger", label: "quand un message contient", detail: '"gg" (sans casse)' },
            {
              kind: "variable",
              label: "modifier member's points de",
              detail: "aléatoire de 5 à 10",
              indent: 1,
            },
            {
              kind: "logic",
              label: "si",
              detail: "member's points ≥ 100",
              indent: 1,
            },
            {
              kind: "action",
              label: "répondre",
              detail: '"Bravo {user} ! Total : {member:points} pts"',
              indent: 2,
            },
          ],
          discordUser: "@sam",
          discordCommandOrEvent: "gg la team, belle partie !",
          discordBotName: "CommunityBot",
          discordReply: "Bravo @sam ! Total : 105 pts",
          discordNote: "Sauvegardé en base Postgres par membre",
        },
        {
          id: "slash",
          tabLabel: "Commandes Slash",
          summary:
            "Enregistrez des commandes /slash natives avec options typées et réponses privées.",
          blocks: [
            { kind: "trigger", label: "quand /hello est utilisé", detail: '"Saluer un membre"' },
            {
              kind: "option",
              label: "option member",
              detail: "type : membre · requis",
              indent: 1,
            },
            {
              kind: "action",
              label: "répondre",
              detail: '"Salut {option.member}, de la part de {user.name} !" (éphémère)',
              indent: 1,
            },
          ],
          discordUser: "@maya",
          discordCommandOrEvent: "/hello member:@alex",
          discordBotName: "CommunityBot",
          discordReply: "Salut @alex, de la part de maya !",
          discordNote: "Commandes slash synchronisées à chaque sauvegarde",
        },
      ],
    },
    howItWorks: {
      eyebrow: "Comment ça marche",
      title: "De zéro à un bot Discord en ligne en 3 étapes",
      subtitle:
        "Tout se configure dans votre navigateur et tourne sur le runtime Rust de Disblock. Aucun terminal ni serveur à administrer.",
      steps: [
        {
          number: "01",
          title: "Connectez votre bot Discord",
          description:
            "Connectez-vous avec Discord, créez une application sur le Discord Developer Portal et collez son token. Il est immédiatement chiffré en AES-256-GCM.",
        },
        {
          number: "02",
          title: "Assemblez vos blocs",
          description:
            "Combinez déclencheurs, options de commandes, conditions si/sinon, vérifications de rôles, calculs, pauses et variables par membre ou par serveur.",
        },
        {
          number: "03",
          title: "Sauvegardez — c'est en ligne",
          description:
            "La sauvegarde envoie vos commandes slash à Discord et met à jour votre bot à chaud en quelques secondes, sans déconnexion.",
        },
      ],
    },
    capabilities: {
      eyebrow: "Capacités",
      title: "Une vraie logique métier, avec mémoire persistante",
      subtitle:
        "Contrairement aux bots figés à options prédéfinies, Disblock vous laisse composer les règles exactes de votre communauté en blocs visuels.",
      items: [
        {
          category: "Déclencheurs",
          color: "var(--block-trigger)",
          title: "Commandes slash & événements",
          description:
            "Déclenchez des actions sur les /commandes avec options typées, l'arrivée d'un membre ou un mot-clé dans un message.",
          tags: ["/slash_command", "member_join", "message_contains"],
        },
        {
          category: "Logique & Rôles",
          color: "var(--block-logic)",
          title: "Conditions & contrôles d'accès",
          description:
            "Branchez vos flux avec si/sinon, comparaisons numériques ou textuelles, opérateurs (et/ou/non) et vérification de rôle.",
          tags: ["si / sinon", "possède le rôle", "comparer", "et / ou / non"],
        },
        {
          category: "Variables",
          color: "var(--block-variable)",
          title: "Données persistantes par membre ou serveur",
          description:
            "Mémorisez des points, compteurs ou états sur l'exécution courante, par membre ou pour tout le serveur.",
          tags: ["local", "member:points", "server:counter"],
        },
        {
          category: "Actions & Flux",
          color: "var(--block-action)",
          title: "Messages, réactions, rôles & délais",
          description:
            "Répondez en public ou en message éphémère, envoyez dans un salon, ajoutez des réactions, gérez les rôles et temporisez l'exécution.",
          tags: ["répondre", "envoyer", "réagir", "rôles", "attendre"],
        },
      ],
    },
    security: {
      eyebrow: "Sécurité & Fiabilité",
      title: "Conçu pour protéger votre token et votre serveur",
      subtitle:
        "Créer un bot personnalisé ne doit jamais exposer votre token ni risquer des mentions @everyone involontaires.",
      items: [
        {
          title: "Tokens chiffrés en AES-256-GCM",
          description:
            "Chaque token de bot est scellé avec un chiffrement authentifié lié à son identifiant unique et n'est jamais renvoyé au navigateur.",
        },
        {
          title: "Intents Discord au strict nécessaire",
          description:
            "Disblock analyse vos blocs pour ne demander que les intents Gateway indispensables et ignorer les événements inutilisés.",
        },
        {
          title: "Garde-fous & validation intégrée",
          description:
            "Les variables et textes saisis ne peuvent pas déclencher @everyone ou mentionner des rôles, et les blocs incomplets sont signalés avant sauvegarde.",
        },
        {
          title: "Historique d'exécution en direct",
          description:
            "Consultez chaque déclenchement, son temps d'exécution et les erreurs éventuelles depuis l'onglet Activité de votre bot.",
        },
      ],
    },
    pricing: PLANS_COPY.fr,
    faq: {
      eyebrow: "FAQ",
      title: "Questions fréquentes",
      items: [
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
            "Oui. Les variables proposent trois portées : exécution courante (local), par membre et par serveur. Les valeurs par membre et par serveur sont conservées entre les exécutions et utilisables via {member:NOM} ou {server:NOM}.",
        },
        {
          question: "Combien coûte Disblock ?",
          answer:
            "Free ne coûte rien : 3 bots par compte qui répondent aux commandes slash, boutons, menus et modales, avec 1 000 exécutions par mois chacun. Les événements gateway, les tâches planifiées et des limites plus hautes viennent avec Pro (6 € par mois), Ultra (20 €) ou Max (50 €), choisis par bot. Des crédits prépayés couvrent les exécutions supplémentaires.",
        },
      ],
    },
    finalCta: {
      title: "Prêt à lancer votre bot Discord ?",
      subtitle:
        "Connectez-vous avec Discord, liez votre token et publiez votre première commande en quelques minutes.",
      cta: "Connexion avec Discord",
    },
    footer: SITE_COPY.fr.landing.footer,
  },
};
