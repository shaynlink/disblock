/**
 * The block reference's categories and their URLs. Small on purpose: routes, the editor's
 * inspector and the sitemap import it; the blocks themselves are in `blockReference.json`.
 */

/** Each editor palette category, by its name in the toolbox, and the slug of its page. */
export const BLOCK_CATEGORY_SLUGS = {
  Interactions: "interactions",
  "Gateway Events": "gateway-events",
  "Interactions · Options": "interaction-options",
  "Logic & State": "logic-and-state",
  Organisation: "organisation",
  Values: "values",
  Variables: "variables",
  "API Messages": "messages",
  Embeds: "embeds",
  "Interactions · Components": "components",
  "API Channels & Threads": "channels-and-threads",
  "API Webhooks & Events": "webhooks-and-events",
  "API Guild & Members": "guild-and-members",
  "API Moderation": "moderation",
  Flow: "flow",
} as const;

export type BlockCategoryName = keyof typeof BLOCK_CATEGORY_SLUGS;
export type BlockCategorySlug = (typeof BLOCK_CATEGORY_SLUGS)[BlockCategoryName];

/** The categories' slugs, in palette order. */
export const BLOCK_CATEGORY_SLUG_LIST = Object.values(BLOCK_CATEGORY_SLUGS) as BlockCategorySlug[];

/** When the block reference last changed: bump it with `blockReference.json` (sitemap `lastmod`). */
export const BLOCK_REFERENCE_UPDATED = "2026-12-04";

export function isBlockCategoryName(value: string): value is BlockCategoryName {
  return Object.hasOwn(BLOCK_CATEGORY_SLUGS, value);
}

export function isBlockCategorySlug(value: string): value is BlockCategorySlug {
  return (BLOCK_CATEGORY_SLUG_LIST as readonly string[]).includes(value);
}

/** The slug of a palette category, or null for a name the reference does not know. */
export function blockCategorySlug(name: string): BlockCategorySlug | null {
  return isBlockCategoryName(name) ? BLOCK_CATEGORY_SLUGS[name] : null;
}
