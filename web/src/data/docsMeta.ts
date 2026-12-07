/**
 * The documentation's articles and sections, without their text: routes, the sitemap and
 * navigation import this, and only the help center and the articles load `docsData.ts`.
 */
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
  "messages-and-placeholders": "2026-12-07",
  "testing-and-activity": "2026-12-03",
  "discord-setup": "2026-12-07",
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
