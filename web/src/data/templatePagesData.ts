import { message, type SourceCopy } from "../i18n/catalog.ts";
import type { TemplateInfo } from "../blocks/templateCatalog.ts";

/**
 * The page chrome of `/templates` and `/templates/<slug>`. What each template does is in
 * `templateText.ts`.
 */
export const TEMPLATES_UPDATED = "2026-12-27";

export interface TemplatePagesCopy {
  seo: {
    indexTitle: string;
    indexDescription: string;
  };
  breadcrumb: string;
  hero: { eyebrow: string; title: string; subtitle: string };
  freeVsPro: { title: string; text: string; pricingLink: string };
  free: string;
  pro: string;
  freeHint: string;
  proHint: string;
  open: (name: string) => string;
  page: {
    eyebrow: (category: string) => string;
    /** The name the editor's dialog shows, where the page translates it. */
    editorName: (name: string) => string;
    whatItDoes: string;
    howItWorks: string;
    ideas: string;
    faq: string;
    setup: string;
    setupNone: string;
    plan: string;
    freePlan: string;
    paidPlan: string;
    freeVersion: (name: string) => string;
    proVersion: (name: string) => string;
    intents: string;
    intentsNone: string;
    intentLabels: Record<TemplateInfo["intents"][number], string>;
    intentsHint: string;
    related: string;
    use: string;
    useHint: string;
    allTemplates: string;
  };
  howTo: {
    name: (name: string) => string;
    steps: Array<{ name: string; text: string }>;
  };
}

export const TEMPLATE_PAGES_COPY: SourceCopy<TemplatePagesCopy> = {
  en: {
    seo: {
      indexTitle: "Discord bot templates you edit as blocks | Disblock",
      indexDescription:
        "Ready-made Discord bot templates to add in one click and edit as blocks: welcome messages, levels, role menus, moderation, tickets and more. Free and Starter+.",
    },
    breadcrumb: "Templates",
    hero: {
      eyebrow: "Templates",
      title: "Discord bot templates, ready in one click",
      subtitle:
        "Pick a template, fill in a channel or a role, and your bot is ready. Every template is made of blocks you can change afterwards.",
    },
    freeVsPro: {
      title: "Free and Starter+ templates",
      text: "Free templates answer commands, buttons and menus, so any bot can use them. Starter+ templates listen to server events such as members joining or messages, which need Starter, Pro, Ultra or Max. The popular Starter+ templates have a Free version.",
      pricingLink: "Compare plans",
    },
    free: "Free",
    pro: "Starter+",
    freeHint: "Works on every plan",
    proHint: "Needs Starter, Pro, Ultra or Max",
    open: message.en("Open the {name} template", "name"),
    page: {
      eyebrow: message.en("Template · {category}", "category"),
      editorName: message.en("In the editor: {name}", "name"),
      whatItDoes: "What it does",
      howItWorks: "How it works",
      ideas: "Make it yours",
      faq: "Questions about this template",
      setup: "What you set up",
      setupNone: "Nothing: it works as soon as you add it.",
      plan: "Plan",
      freePlan: "Free: it answers interactions only, so it works on every plan.",
      paidPlan: "Starter+: it listens to server events, which need Starter, Pro, Ultra or Max.",
      freeVersion: message.en("On a Free bot, use its Free version: {name}", "name"),
      proVersion: message.en("Free version of {name}", "name"),
      intents: "Discord intents",
      intentsNone: "None",
      intentLabels: { members: "Server Members", message_content: "Message Content" },
      intentsHint: "Enable them for your application in the Discord Developer Portal.",
      related: "More templates",
      use: "Use this template",
      useHint: "Sign in with Discord, pick a bot, and the template opens in the editor.",
      allTemplates: "All templates",
    },
    howTo: {
      name: message.en("Add the {name} template to a Discord bot", "name"),
      steps: [
        { name: "Sign in", text: "Sign in to Disblock with Discord." },
        { name: "Pick a bot", text: "Choose the bot that should get the template." },
        {
          name: "Fill in the setup",
          text: "Enter the channel and role IDs the template asks for.",
        },
        { name: "Save", text: "Save the program: the bot runs it right away." },
      ],
    },
  },
  fr: {
    seo: {
      indexTitle: "Modèles de bot Discord prêts à modifier | Disblock",
      indexDescription:
        "Des modèles de bot Discord à ajouter en un clic et à modifier en blocs : bienvenue, niveaux, menus de rôles, modération, tickets. Free et Starter+.",
    },
    breadcrumb: "Modèles",
    hero: {
      eyebrow: "Modèles",
      title: "Des modèles de bot Discord prêts en un clic",
      subtitle:
        "Choisissez un modèle, indiquez un salon ou un rôle, et votre bot est prêt. Chaque modèle est fait de blocs que vous pouvez modifier ensuite.",
    },
    freeVsPro: {
      title: "Modèles Free et Starter+",
      text: "Les modèles Free répondent aux commandes, boutons et menus : tous les bots peuvent les utiliser. Les modèles Starter+ écoutent les événements du serveur, comme l'arrivée d'un membre ou les messages, qui demandent Starter, Pro, Ultra ou Max. Les modèles Starter+ les plus utilisés ont une version Free.",
      pricingLink: "Comparer les offres",
    },
    free: "Free",
    pro: "Starter+",
    freeHint: "Fonctionne avec toutes les offres",
    proHint: "Nécessite Starter, Pro, Ultra ou Max",
    open: message.fr("Ouvrir le modèle {name}", "name"),
    page: {
      eyebrow: message.fr("Modèle · {category}", "category"),
      editorName: message.fr("Dans l'éditeur : {name}", "name"),
      whatItDoes: "Ce qu'il fait",
      howItWorks: "Comment il fonctionne",
      ideas: "Adaptez-le",
      faq: "Questions sur ce modèle",
      setup: "Ce que vous configurez",
      setupNone: "Rien : il fonctionne dès que vous l'ajoutez.",
      plan: "Offre",
      freePlan:
        "Free : il ne répond qu'aux interactions, il fonctionne donc avec toutes les offres.",
      paidPlan:
        "Starter+ : il écoute les événements du serveur, qui demandent Starter, Pro, Ultra ou Max.",
      freeVersion: message.fr("Sur un bot Free, utilisez sa version Free : {name}", "name"),
      proVersion: message.fr("Version Free de {name}", "name"),
      intents: "Intents Discord",
      intentsNone: "Aucun",
      intentLabels: { members: "Server Members", message_content: "Message Content" },
      intentsHint: "Activez-les pour votre application dans le portail développeur Discord.",
      related: "Autres modèles",
      use: "Utiliser ce modèle",
      useHint:
        "Connectez-vous avec Discord, choisissez un bot, et le modèle s'ouvre dans l'éditeur.",
      allTemplates: "Tous les modèles",
    },
    howTo: {
      name: message.fr("Ajouter le modèle {name} à un bot Discord", "name"),
      steps: [
        { name: "Se connecter", text: "Connectez-vous à Disblock avec Discord." },
        { name: "Choisir un bot", text: "Choisissez le bot qui reçoit le modèle." },
        {
          name: "Remplir la configuration",
          text: "Indiquez les identifiants de salon et de rôle demandés par le modèle.",
        },
        { name: "Enregistrer", text: "Enregistrez le programme : le bot l'exécute aussitôt." },
      ],
    },
  },
};
