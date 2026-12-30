import { releases, type ReleaseSlug } from "./releasePosts.ts";
import type { TemplateId } from "../blocks/templateCatalog.ts";
import type { DocSlug } from "./docsMeta.ts";
import type { ToolSlug } from "./toolsMeta.ts";

/**
 * The blog's posts, tags, dates and cross-links, without the prose: routes, the
 * sitemap, RSS and navigation import this, and only blog pages load the post text.
 */
export const BLOG_SLUGS = [
  ...releases.map((entry) => entry.slug),
  "welcome-bot-without-code",
  "reaction-roles-vs-select-menu-roles",
  "discord-levels-system",
  "discord-slash-commands-explained",
  "discord-bot-hosting-options",
  "botghost-alternatives",
  "discord-moderation-bot-setup",
  "discord-ticket-bot-setup",
  "make-a-discord-bot-without-coding",
  "scratch-blocks-discord-bot",
] as const;
export type BlogSlug = (typeof BLOG_SLUGS)[number];

/** The posts written as articles, unlike the releases. */
export type BlogArticleSlug = Exclude<BlogSlug, ReleaseSlug>;

export function isBlogSlug(value: string): value is BlogSlug {
  return (BLOG_SLUGS as readonly string[]).includes(value);
}

export const BLOG_TAGS = [
  ...(releases.length ? (["changelog"] as const) : []),
  "onboarding",
  "no-code",
  "roles",
  "interactions",
  "engagement",
  "slash-commands",
  "hosting",
  "comparison",
  "moderation",
  "support",
] as const;
export type BlogTag = (typeof BLOG_TAGS)[number];

export function isBlogTag(value: string): value is BlogTag {
  return (BLOG_TAGS as readonly string[]).includes(value);
}

export interface BlogPostMeta {
  published: string;
  publishedAt?: string;
  updated: string;
  tags: readonly BlogTag[];
}

export const BLOG_META: Record<BlogSlug, BlogPostMeta> = {
  ...(Object.fromEntries(
    releases.map(({ slug, publishedAt }) => {
      const published = publishedAt.slice(0, 10);
      return [slug, { published, publishedAt, updated: published, tags: ["changelog"] }];
    }),
  ) as Record<ReleaseSlug, BlogPostMeta>),
  "welcome-bot-without-code": {
    published: "2026-11-30",
    updated: "2026-12-28",
    tags: ["onboarding", "no-code"],
  },
  "reaction-roles-vs-select-menu-roles": {
    published: "2026-12-01",
    updated: "2026-12-07",
    tags: ["roles", "interactions"],
  },
  "discord-levels-system": {
    published: "2026-12-02",
    updated: "2026-12-07",
    tags: ["engagement", "no-code"],
  },
  "discord-slash-commands-explained": {
    published: "2026-12-03",
    updated: "2026-12-28",
    tags: ["slash-commands", "interactions"],
  },
  "discord-bot-hosting-options": {
    published: "2026-12-04",
    updated: "2026-12-15",
    tags: ["hosting"],
  },
  "botghost-alternatives": {
    published: "2026-12-05",
    updated: "2026-12-15",
    tags: ["hosting", "comparison"],
  },
  "discord-moderation-bot-setup": {
    published: "2026-12-06",
    updated: "2026-12-07",
    tags: ["moderation"],
  },
  "discord-ticket-bot-setup": {
    published: "2026-12-07",
    updated: "2026-12-28",
    tags: ["support", "onboarding"],
  },
  "make-a-discord-bot-without-coding": {
    published: "2026-12-27",
    updated: "2026-12-28",
    tags: ["no-code", "slash-commands"],
  },
  "scratch-blocks-discord-bot": {
    published: "2026-12-27",
    updated: "2026-12-27",
    tags: ["no-code", "comparison"],
  },
};

/** Posts ordered newest first by publication date. */
export const BLOG_SLUGS_BY_DATE: readonly BlogSlug[] = [...BLOG_SLUGS].sort((a, b) =>
  BLOG_META[b].published.localeCompare(BLOG_META[a].published),
);

/** Tag pages stay `noindex, follow` and out of the sitemap until they hold this many posts. */
export const BLOG_INDEXABLE_TAG_MIN = 3;

export function blogPostsForTag(tag: BlogTag): BlogSlug[] {
  return BLOG_SLUGS_BY_DATE.filter((slug) => BLOG_META[slug].tags.includes(tag));
}

export function isBlogTagIndexable(tag: BlogTag): boolean {
  return blogPostsForTag(tag).length >= BLOG_INDEXABLE_TAG_MIN;
}

export type BlogRelatedPage = "pricing" | "compare/botghost";

export interface BlogRelated {
  templates: readonly TemplateId[];
  tools: readonly ToolSlug[];
  docs: readonly DocSlug[];
  pages?: readonly BlogRelatedPage[];
}

/** Templates, tools, docs and comparison/pricing pages each post leads to. */
export const BLOG_RELATED: Record<BlogSlug, BlogRelated> = {
  ...(Object.fromEntries(
    releases.map(({ slug }) => [slug, { templates: [], tools: [], docs: [] }]),
  ) as Record<ReleaseSlug, BlogRelated>),
  "welcome-bot-without-code": {
    templates: ["welcome", "verification_gate"],
    tools: ["discord-embed-builder", "discord-timestamp-generator", "discord-text-formatting"],
    docs: ["triggers", "messages-and-placeholders"],
  },
  "reaction-roles-vs-select-menu-roles": {
    templates: ["reaction_roles", "role_menu"],
    tools: [],
    docs: ["triggers"],
  },
  "discord-levels-system": {
    templates: ["levels", "command_levels"],
    tools: ["discord-embed-builder"],
    docs: ["logic-and-variables"],
  },
  "discord-slash-commands-explained": {
    templates: ["moderation_commands"],
    tools: ["discord-permissions-calculator", "discord-slash-command-builder"],
    docs: ["triggers", "discord-setup"],
  },
  "discord-bot-hosting-options": {
    templates: [],
    tools: [],
    docs: ["plans-and-billing"],
    pages: ["pricing", "compare/botghost"],
  },
  "botghost-alternatives": {
    templates: ["role_menu", "command_levels"],
    tools: [],
    docs: ["plans-and-billing"],
    pages: ["pricing", "compare/botghost"],
  },
  "discord-moderation-bot-setup": {
    templates: ["moderation", "moderation_commands", "automod_shield"],
    tools: ["discord-permissions-calculator"],
    docs: ["discord-setup"],
  },
  "discord-ticket-bot-setup": {
    templates: ["tickets", "dynamic_tickets"],
    tools: ["discord-components-builder"],
    docs: ["triggers"],
  },
  "make-a-discord-bot-without-coding": {
    templates: ["role_menu", "tickets", "command_levels"],
    tools: ["discord-text-formatting"],
    docs: ["getting-started", "plans-and-billing", "troubleshooting"],
    pages: ["pricing"],
  },
  "scratch-blocks-discord-bot": {
    templates: ["logic_flow_toolkit", "daily_bag_quest"],
    tools: [],
    docs: ["block-editor", "logic-and-variables"],
  },
};

export function blogLatestModified(): string {
  return BLOG_SLUGS.map((slug) => BLOG_META[slug].updated).reduce((latest, date) =>
    date > latest ? date : latest,
  );
}
