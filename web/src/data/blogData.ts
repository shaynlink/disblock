import { loadLocale, longRead, longReadFiles, message, type SourceCopy } from "../i18n/catalog.ts";
import type { BlogArticleSlug, BlogRelatedPage, BlogSlug, BlogTag } from "./blogMeta.ts";
import type { DocArticleSection } from "./docsData.ts";
import type { DocSlug } from "./docsMeta.ts";
import { LOCALE_META, type Locale } from "../i18n/locales.ts";
import { type ReleaseNotes, releasePosts } from "./releasePosts.ts";
import type { ToolSlug } from "./toolsMeta.ts";

/**
 * The blog's data types, chrome copy and per-language post loaders.
 * Post prose lives in `blogPosts.en.ts` and `blogPosts.fr.ts` so routes
 * never download another language's articles.
 */
export interface BlogPost {
  title: string;
  summary: string;
  seoTitle: string;
  seoDescription: string;
  sections: DocArticleSection[];
}

/** The articles, without the releases. */
export type BlogArticles = Record<BlogArticleSlug, BlogPost>;

export type BlogPosts = Record<BlogSlug, BlogPost>;

export interface BlogCopy {
  breadcrumb: string;
  author: string;
  index: {
    seo: { title: string; description: string };
    hero: { eyebrow: string; title: string; subtitle: string };
    allTags: string;
    filterLabel: string;
    postsCount: (count: number) => string;
    readPost: string;
    rssLabel: string;
  };
  tagPage: {
    eyebrow: string;
    title: (tagName: string) => string;
    subtitle: (tagName: string, count: number) => string;
    seoTitle: (tagName: string) => string;
    seoDescription: (tagName: string) => string;
    allPosts: string;
  };
  post: {
    byline: (author: string) => string;
    publishedOn: string;
    updatedOn: string;
    readingTime: (minutes: number) => string;
    tagsLabel: string;
    relatedHeading: string;
    relatedTemplates: string;
    relatedTools: string;
    relatedDocs: string;
    relatedPages: string;
    freeTag: string;
    proTag: string;
    pagerLabel: string;
    previous: string;
    next: string;
    allPosts: string;
  };
  cta: { title: string; subtitle: string; button: string; templates: string };
  tags: Record<BlogTag, string>;
  docTitles: Record<DocSlug, string>;
  toolTitles: Record<ToolSlug, string>;
  pageTitles: Record<BlogRelatedPage, string>;
  rss: { title: string; description: string };
  changelogRss: { title: string; description: string; label: string };
}

export const BLOG_COPY: SourceCopy<BlogCopy> = {
  en: {
    breadcrumb: "Blog",
    author: "Disblock",
    index: {
      seo: {
        title: "Disblock Blog — Discord bot guides, tutorials and hosting",
        description:
          "Practical guides to building Discord bots without code: welcome flows, role menus, levels, slash commands, moderation, tickets and managed hosting.",
      },
      hero: {
        eyebrow: "Blog",
        title: "Guides for building and hosting Discord bots",
        subtitle:
          "Step-by-step tutorials, architecture trade-offs and honest comparisons of Free vs Starter workflows—written by the Disblock team.",
      },
      allTags: "All topics",
      filterLabel: "Filter by topic",
      postsCount: message.en("{count, plural, one {# article} other {# articles}}", "count"),
      readPost: "Read article",
      rssLabel: "RSS feed",
    },
    tagPage: {
      eyebrow: "Blog · Topic",
      title: message.en("{tagName} articles", "tagName"),
      subtitle: message.en(
        "{count, plural, one {# article} other {# articles}} tagged {tagName}.",
        "tagName",
        "count",
      ),
      seoTitle: message.en("{tagName} — Disblock Blog", "tagName"),
      seoDescription: message.en(
        "Discord bot guides and tutorials tagged {tagName} from the Disblock team.",
        "tagName",
      ),
      allPosts: "Back to all articles",
    },
    post: {
      byline: message.en("By the {author} team", "author"),
      publishedOn: "Published",
      updatedOn: "Updated",
      readingTime: message.en("{minutes} min read", "minutes"),
      tagsLabel: "Topics",
      relatedHeading: "Use this in your bot",
      relatedTemplates: "Templates",
      relatedTools: "Free tools",
      relatedDocs: "Documentation",
      relatedPages: "More from Disblock",
      freeTag: "Free",
      proTag: "Starter+",
      pagerLabel: "Blog articles",
      previous: "Previous article",
      next: "Next article",
      allPosts: "All blog articles",
    },
    cta: {
      title: "Build your bot without managing servers",
      subtitle:
        "Start on the Free plan with 3 bots that never sleep on HTTP interactions, or upgrade a bot to Starter for €3.99/month when you need events and schedules.",
      button: "Start free with Discord",
      templates: "Browse templates",
    },
    tags: {
      onboarding: "Onboarding",
      "no-code": "No-code",
      roles: "Roles",
      interactions: "Interactions",
      engagement: "Engagement",
      "slash-commands": "Slash commands",
      hosting: "Hosting",
      comparison: "Comparisons",
      moderation: "Moderation",
      changelog: "Release notes",
      support: "Support",
    },
    docTitles: {
      "getting-started": "Create and host your first bot",
      "block-editor": "Tour of the block editor",
      triggers: "Triggers: commands, components and events",
      "logic-and-variables": "Logic and saved variables",
      "messages-and-placeholders": "Messages, embeds and placeholders",
      "testing-and-activity": "Test, simulate and read activity",
      "discord-setup": "Intents, permissions and HTTP interactions",
      "plans-and-billing": "Plans, limits and billing",
      "security-and-data": "Security and your data",
      troubleshooting: "Troubleshooting",
    },
    toolTitles: {
      "discord-embed-builder": "Embed builder",
      "discord-permissions-calculator": "Permissions calculator",
      "discord-timestamp-generator": "Timestamp generator",
      "discord-text-formatting": "Text formatting preview",
      "discord-components-builder": "Components builder",
      "discord-snowflake-decoder": "Snowflake decoder",
      "discord-color-picker": "Colour picker",
      "discord-slash-command-builder": "Slash command builder",
    },
    pageTitles: {
      pricing: "Plans and pricing",
      "compare/botghost": "Disblock vs BotGhost",
    },
    changelogRss: {
      title: "Disblock release notes",
      description:
        "Subscribe to the RSS feed to get the full release notes as soon as each new version goes live.",
      label: "Release notes RSS",
    },
    rss: {
      title: "Disblock Blog",
      description: "Practical guides to building and hosting Discord bots with visual blocks.",
    },
  },
  fr: {
    breadcrumb: "Blog",
    author: "Disblock",
    index: {
      seo: {
        title: "Blog Disblock — Guides pour créer des bots Discord",
        description:
          "Guides pratiques pour créer des bots Discord sans code : accueil, menus de rôles, niveaux, commandes slash, modération, tickets et hébergement géré.",
      },
      hero: {
        eyebrow: "Blog",
        title: "Guides pour créer et héberger des bots Discord",
        subtitle:
          "Tutoriels étape par étape, choix d'architecture et comparaison honnête entre Free et Starter, rédigés par l'équipe Disblock.",
      },
      allTags: "Tous les sujets",
      filterLabel: "Filtrer par sujet",
      postsCount: message.fr("{count, plural, =1 {# article} other {# articles}}", "count"),
      readPost: "Lire l'article",
      rssLabel: "Flux RSS",
    },
    tagPage: {
      eyebrow: "Blog · Sujet",
      title: message.fr("Articles « {tagName} »", "tagName"),
      subtitle: message.fr(
        "{count, plural, =1 {# article classé} other {# articles classés}} sous {tagName}.",
        "tagName",
        "count",
      ),
      seoTitle: message.fr("{tagName} — Blog Disblock", "tagName"),
      seoDescription: message.fr(
        "Guides et tutoriels Discord sur le sujet {tagName} par l'équipe Disblock.",
        "tagName",
      ),
      allPosts: "Voir tous les articles",
    },
    post: {
      byline: message.fr("Par l'équipe {author}", "author"),
      publishedOn: "Publié le",
      updatedOn: "Mis à jour le",
      readingTime: message.fr("{minutes} min de lecture", "minutes"),
      tagsLabel: "Sujets",
      relatedHeading: "Passer à la pratique",
      relatedTemplates: "Modèles",
      relatedTools: "Outils gratuits",
      relatedDocs: "Documentation",
      relatedPages: "Aller plus loin",
      freeTag: "Free",
      proTag: "Starter+",
      pagerLabel: "Articles du blog",
      previous: "Article précédent",
      next: "Article suivant",
      allPosts: "Tous les articles",
    },
    cta: {
      title: "Créez votre bot sans gérer de serveur",
      subtitle:
        "Démarrez en Free avec 3 bots qui ne s'endorment jamais grâce aux interactions HTTP, ou passez un bot en Starter à 3,99 €/mois pour les événements et planifications.",
      button: "Commencer gratuitement avec Discord",
      templates: "Parcourir les modèles",
    },
    tags: {
      onboarding: "Accueil",
      "no-code": "Sans code",
      roles: "Rôles",
      interactions: "Interactions",
      engagement: "Engagement",
      "slash-commands": "Commandes slash",
      hosting: "Hébergement",
      comparison: "Comparatifs",
      moderation: "Modération",
      changelog: "Notes de version",
      support: "Support",
    },
    docTitles: {
      "getting-started": "Créer et héberger votre premier bot",
      "block-editor": "Découvrir l'éditeur de blocs",
      triggers: "Déclencheurs : commandes, composants et événements",
      "logic-and-variables": "Logique et variables sauvegardées",
      "messages-and-placeholders": "Messages, embeds et placeholders",
      "testing-and-activity": "Tester, simuler et suivre l'activité",
      "discord-setup": "Intents, permissions et interactions HTTP",
      "plans-and-billing": "Offres, limites et facturation",
      "security-and-data": "Sécurité et données personnelles",
      troubleshooting: "Dépannage",
    },
    toolTitles: {
      "discord-embed-builder": "Créateur d'embeds",
      "discord-permissions-calculator": "Calculateur de permissions",
      "discord-timestamp-generator": "Générateur de timestamps",
      "discord-text-formatting": "Aperçu de mise en forme",
      "discord-components-builder": "Créateur de composants",
      "discord-snowflake-decoder": "Décodeur de Snowflake",
      "discord-color-picker": "Sélecteur de couleur",
      "discord-slash-command-builder": "Générateur de commandes slash",
    },
    pageTitles: {
      pricing: "Tarifs et offres",
      "compare/botghost": "Disblock vs BotGhost",
    },
    changelogRss: {
      title: "Notes de version de Disblock",
      description:
        "Abonnez-vous au flux RSS pour recevoir la liste complète des changements dès la mise en ligne de chaque version.",
      label: "Flux RSS des versions",
    },
    rss: {
      title: "Blog Disblock",
      description:
        "Guides pratiques pour créer et héberger des bots Discord avec des blocs visuels.",
    },
  },
};

export function formatBlogDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(LOCALE_META[locale].intl, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

const loadArticles: (locale: Locale) => Promise<BlogArticles> = longRead(
  {
    en: () => import("./blogPosts.en.ts").then((mod) => mod.BLOG_POSTS_EN),
    fr: () => import("./blogPosts.fr.ts").then((mod) => mod.BLOG_POSTS_FR),
  },
  "blog",
);

function loadReleaseNotes(locale: Locale): Promise<ReleaseNotes[]> {
  return locale === "fr"
    ? import("./releaseNotes.fr.ts").then((mod) => mod.RELEASE_NOTES_FR)
    : import("./releaseNotes.en.ts").then((mod) => mod.RELEASE_NOTES_EN);
}

async function loadPosts(locale: Locale): Promise<BlogPosts> {
  const [articles, notes] = await Promise.all([
    loadArticles(locale),
    loadReleaseNotes(locale),
    loadLocale(locale),
  ]);
  return { ...releasePosts(locale, notes), ...articles };
}

const LOADED = new Map<Locale, Promise<BlogPosts>>();

/** Loads one language's blog posts once, read with `use` in React pages. */
export function loadBlogPosts(locale: Locale): Promise<BlogPosts> {
  let loading = LOADED.get(locale);
  if (!loading) {
    loading = loadPosts(locale);
    LOADED.set(locale, loading);
  }
  return loading;
}

/** The files of a language's blog posts, as the bundle names a chunk's module. */
export function blogPostSources(locale: Locale): string[] {
  return [
    ...longReadFiles(
      { en: "src/data/blogPosts.en.ts", fr: "src/data/blogPosts.fr.ts" },
      "blog",
      locale,
    ),
    locale === "fr" ? "src/data/releaseNotes.fr.ts" : "src/data/releaseNotes.en.ts",
  ];
}
