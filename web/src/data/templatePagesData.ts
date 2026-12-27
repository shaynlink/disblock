import type { TemplateCategory, TemplateInfo } from "../blocks/templateCatalog.ts";
import type { Locale } from "./publicRoutes.ts";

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
  /** The catalog's categories, by their English name. */
  categories: Record<TemplateCategory, string>;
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

export const TEMPLATE_PAGES_COPY: Record<Locale, TemplatePagesCopy> = {
  en: {
    seo: {
      indexTitle: "Discord bot templates you edit as blocks | Disblock",
      indexDescription:
        "Ready-made Discord bot templates you can add in one click and edit as blocks: welcome messages, levels, role menus, moderation, tickets and more. Free and Pro.",
    },
    breadcrumb: "Templates",
    categories: {
      Community: "Community",
      Engagement: "Engagement",
      Roles: "Roles",
      Safety: "Safety",
      Support: "Support",
      Moderation: "Moderation",
    },
    hero: {
      eyebrow: "Templates",
      title: "Discord bot templates, ready in one click",
      subtitle:
        "Pick a template, fill in a channel or a role, and your bot is ready. Every template is made of blocks you can change afterwards.",
    },
    freeVsPro: {
      title: "Free and Pro templates",
      text: "Free templates answer commands, buttons and menus, so any bot can use them. Pro templates listen to server events such as members joining or messages, which need Pro, Ultra or Max. The popular Pro templates have a Free version.",
      pricingLink: "Compare plans",
    },
    free: "Free",
    pro: "Pro",
    freeHint: "Works on every plan",
    proHint: "Needs Pro, Ultra or Max",
    open: (name) => `Open the ${name} template`,
    page: {
      eyebrow: (category) => `Template · ${category}`,
      editorName: (name) => `In the editor: ${name}`,
      whatItDoes: "What it does",
      howItWorks: "How it works",
      ideas: "Make it yours",
      faq: "Questions about this template",
      setup: "What you set up",
      setupNone: "Nothing: it works as soon as you add it.",
      plan: "Plan",
      freePlan: "Free: it answers interactions only, so it works on every plan.",
      paidPlan: "Pro: it listens to server events, which need Pro, Ultra or Max.",
      freeVersion: (name) => `On a Free bot, use its Free version: ${name}`,
      proVersion: (name) => `Free version of ${name}`,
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
      name: (name) => `Add the ${name} template to a Discord bot`,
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
        "Des modèles de bot Discord à ajouter en un clic et à modifier en blocs : bienvenue, niveaux, menus de rôles, modération, tickets. Free et Pro.",
    },
    breadcrumb: "Modèles",
    categories: {
      Community: "Communauté",
      Engagement: "Animation",
      Roles: "Rôles",
      Safety: "Sécurité",
      Support: "Support",
      Moderation: "Modération",
    },
    hero: {
      eyebrow: "Modèles",
      title: "Des modèles de bot Discord prêts en un clic",
      subtitle:
        "Choisissez un modèle, indiquez un salon ou un rôle, et votre bot est prêt. Chaque modèle est fait de blocs que vous pouvez modifier ensuite.",
    },
    freeVsPro: {
      title: "Modèles Free et Pro",
      text: "Les modèles Free répondent aux commandes, boutons et menus : tous les bots peuvent les utiliser. Les modèles Pro écoutent les événements du serveur, comme l'arrivée d'un membre ou les messages, qui demandent Pro, Ultra ou Max. Les modèles Pro les plus utilisés ont une version Free.",
      pricingLink: "Comparer les offres",
    },
    free: "Free",
    pro: "Pro",
    freeHint: "Fonctionne avec toutes les offres",
    proHint: "Nécessite Pro, Ultra ou Max",
    open: (name) => `Ouvrir le modèle ${name}`,
    page: {
      eyebrow: (category) => `Modèle · ${category}`,
      editorName: (name) => `Dans l'éditeur : ${name}`,
      whatItDoes: "Ce qu'il fait",
      howItWorks: "Comment il fonctionne",
      ideas: "Adaptez-le",
      faq: "Questions sur ce modèle",
      setup: "Ce que vous configurez",
      setupNone: "Rien : il fonctionne dès que vous l'ajoutez.",
      plan: "Offre",
      freePlan:
        "Free : il ne répond qu'aux interactions, il fonctionne donc avec toutes les offres.",
      paidPlan: "Pro : il écoute les événements du serveur, qui demandent Pro, Ultra ou Max.",
      freeVersion: (name) => `Sur un bot Free, utilisez sa version Free : ${name}`,
      proVersion: (name) => `Version Free de ${name}`,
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
      name: (name) => `Ajouter le modèle ${name} à un bot Discord`,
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
