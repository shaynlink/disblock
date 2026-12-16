/**
 * The block reference's categories and their URLs. Small on purpose: routes, the editor's
 * inspector and the sitemap import it; the blocks themselves are in `blockReference.json`.
 * The categories' names, in each language, are in `blockReferenceCopy.ts`.
 */

/** Each editor palette category, in palette order: its identity, and the slug of its page. */
export const BLOCK_CATEGORY_SLUG_LIST = [
  "interactions",
  "gateway-events",
  "logic-and-state",
  "flow",
  "functions",
  "variables",
  "context",
  "text",
  "numbers",
  "lists",
  "objects",
  "dates",
  "messages",
  "embeds",
  "components",
  "channels-and-threads",
  "guild-and-members",
  "moderation",
  "webhooks-and-events",
  "network",
  "organisation",
] as const;

export type BlockCategorySlug = (typeof BLOCK_CATEGORY_SLUG_LIST)[number];

/** When the block reference last changed: bump it with `blockReference.json` (sitemap `lastmod`). */
export const BLOCK_REFERENCE_UPDATED = "2026-12-16";

export function isBlockCategorySlug(value: string): value is BlockCategorySlug {
  return (BLOCK_CATEGORY_SLUG_LIST as readonly string[]).includes(value);
}
