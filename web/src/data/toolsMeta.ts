import type { TemplateId } from "../blocks/templateCatalog.ts";
import type { DocSlug } from "./docsMeta.ts";

/**
 * The free Discord tools under `/tools/`, without their text: routes, the sitemap and the
 * footer import this, and only the tool pages load their copy.
 */
export const TOOL_SLUGS = [
  "discord-embed-builder",
  "discord-permissions-calculator",
  "discord-timestamp-generator",
  "discord-text-formatting",
] as const;
export type ToolSlug = (typeof TOOL_SLUGS)[number];

export function isToolSlug(value: string): value is ToolSlug {
  return (TOOL_SLUGS as readonly string[]).includes(value);
}

/** When each tool's page last changed: update its date with its text (sitemap `lastmod`). */
export const TOOL_UPDATED: Record<ToolSlug, string> = {
  "discord-embed-builder": "2026-12-07",
  "discord-permissions-calculator": "2026-12-07",
  "discord-timestamp-generator": "2026-12-07",
  "discord-text-formatting": "2026-12-07",
};

/** The documentation and templates each tool leads to. */
export const TOOL_RELATED: Record<ToolSlug, { docs: DocSlug[]; templates: TemplateId[] }> = {
  "discord-embed-builder": {
    docs: ["messages-and-placeholders"],
    templates: ["welcome", "smart_drop_formatter"],
  },
  "discord-permissions-calculator": {
    docs: ["discord-setup", "troubleshooting"],
    templates: ["moderation_commands", "role_menu"],
  },
  "discord-timestamp-generator": {
    docs: ["messages-and-placeholders"],
    templates: ["event_invites", "daily_bag_quest"],
  },
  "discord-text-formatting": {
    docs: ["messages-and-placeholders"],
    templates: ["smart_drop_formatter", "welcome"],
  },
};
