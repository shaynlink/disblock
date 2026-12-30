/**
 * The words every public page shows around its content: the header, the footer, the
 * accessibility labels and the help links. Pages keep their own copy in their own chunk.
 */
import { message, type SourceCopy } from "../i18n/catalog.ts";

export interface SiteCopy {
  landing: {
    a11y: {
      skipToContent: string;
      primaryNav: string;
      menuButton: string;
      languageLabel: string;
      footerNav: string;
    };
    nav: {
      blocks: string;
      pricing: string;
      templates: string;
      compare: string;
      tools: string;
      blog: string;
      breadcrumb: string;
      privacy: string;
      terms: string;
      legal: string;
      signIn: string;
      openDashboard: string;
    };
    footer: {
      tagline: string;
      copyright: string;
      /** The titles of the marketing footer's columns. */
      product: string;
      resources: string;
      legal: string;
      independence: string;
    };
  };
  help: {
    nav: {
      helpCenter: string;
      docs: string;
      backToHome: string;
      signIn: string;
      openDashboard: string;
      community: string;
      status: string;
    };
    /** The invitation to the official Discord server. */
    community: { title: string; text: string; join: string };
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
  };
}

export const SITE_COPY: SourceCopy<SiteCopy> = {
  en: {
    landing: {
      a11y: {
        skipToContent: "Skip to main content",
        primaryNav: "Primary",
        menuButton: "Menu",
        languageLabel: "Language",
        footerNav: "Footer",
      },
      nav: {
        blocks: "Blocks",
        pricing: "Pricing",
        templates: "Templates",
        compare: "Disblock vs BotGhost",
        tools: "Free tools",
        blog: "Blog",
        breadcrumb: "Breadcrumb",
        privacy: "Privacy",
        terms: "Terms",
        legal: "Legal notice",
        signIn: "Sign in with Discord",
        openDashboard: "Open dashboard",
      },
      footer: {
        tagline: "Visual Discord bot builder & 24/7 managed hosting.",
        copyright: "Disblock",
        product: "Product",
        resources: "Resources",
        legal: "Legal",
        independence: "Not affiliated with Discord Inc.",
      },
    },
    help: {
      nav: {
        helpCenter: "Help center",
        docs: "Documentation",
        backToHome: "Back to home",
        signIn: "Sign in with Discord",
        openDashboard: "Open dashboard",
        community: "Community Discord",
        status: "Status",
      },
      community: {
        title: "Join us on Discord",
        text: "Ask a question, show the bot you built and hear about what's new first.",
        join: "Join the server",
      },
      article: {
        breadcrumb: "Breadcrumb",
        onThisPage: "On this page",
        browseDocs: "Browse the documentation",
        readingTime: message.en("{minutes} min read", "minutes"),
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
  },
  fr: {
    landing: {
      a11y: {
        skipToContent: "Aller au contenu principal",
        primaryNav: "Navigation principale",
        menuButton: "Menu",
        languageLabel: "Langue",
        footerNav: "Pied de page",
      },
      nav: {
        blocks: "Blocs",
        pricing: "Tarifs",
        templates: "Modèles",
        compare: "Disblock vs BotGhost",
        tools: "Outils gratuits",
        blog: "Blog",
        breadcrumb: "Fil d'Ariane",
        privacy: "Confidentialité",
        terms: "Conditions",
        legal: "Mentions légales",
        signIn: "Connexion avec Discord",
        openDashboard: "Ouvrir le tableau de bord",
      },
      footer: {
        tagline: "Éditeur visuel de bots Discord et hébergement géré 24/7.",
        copyright: "Disblock",
        product: "Produit",
        resources: "Ressources",
        legal: "Légal",
        independence: "Sans affiliation avec Discord Inc.",
      },
    },
    help: {
      nav: {
        helpCenter: "Centre d'aide",
        docs: "Documentation",
        backToHome: "Retour à l'accueil",
        signIn: "Connexion avec Discord",
        openDashboard: "Ouvrir le tableau de bord",
        community: "Discord communautaire",
        status: "Statut",
      },
      community: {
        title: "Rejoignez-nous sur Discord",
        text: "Posez une question, montrez votre bot et découvrez les nouveautés en premier.",
        join: "Rejoindre le serveur",
      },
      article: {
        breadcrumb: "Fil d'Ariane",
        onThisPage: "Sur cette page",
        browseDocs: "Parcourir la documentation",
        readingTime: message.fr("{minutes} min de lecture", "minutes"),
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
  },
};
