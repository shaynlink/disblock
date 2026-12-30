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
  "discord-components-builder",
  "discord-snowflake-decoder",
  "discord-color-picker",
  "discord-slash-command-builder",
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
  "discord-text-formatting": "2026-12-28",
  "discord-components-builder": "2026-12-08",
  "discord-snowflake-decoder": "2026-12-08",
  "discord-color-picker": "2026-12-08",
  "discord-slash-command-builder": "2026-12-08",
};

/** The other tools, documentation and templates each tool leads to. */
export const TOOL_RELATED: Record<
  ToolSlug,
  { tools: ToolSlug[]; docs: DocSlug[]; templates: TemplateId[] }
> = {
  "discord-embed-builder": {
    tools: ["discord-text-formatting", "discord-color-picker", "discord-components-builder"],
    docs: ["messages-and-placeholders"],
    templates: ["welcome", "smart_drop_formatter"],
  },
  "discord-permissions-calculator": {
    tools: ["discord-slash-command-builder", "discord-snowflake-decoder"],
    docs: ["discord-setup", "troubleshooting"],
    templates: ["moderation_commands", "role_menu"],
  },
  "discord-timestamp-generator": {
    tools: ["discord-text-formatting", "discord-snowflake-decoder", "discord-embed-builder"],
    docs: ["messages-and-placeholders"],
    templates: ["event_invites", "daily_bag_quest"],
  },
  "discord-text-formatting": {
    tools: ["discord-embed-builder", "discord-timestamp-generator", "discord-color-picker"],
    docs: ["messages-and-placeholders"],
    templates: ["smart_drop_formatter", "welcome"],
  },
  "discord-components-builder": {
    tools: ["discord-embed-builder", "discord-slash-command-builder", "discord-text-formatting"],
    docs: ["messages-and-placeholders", "triggers"],
    templates: ["role_menu", "tickets"],
  },
  "discord-snowflake-decoder": {
    tools: ["discord-timestamp-generator", "discord-permissions-calculator"],
    docs: ["troubleshooting", "testing-and-activity"],
    templates: ["webhook_audit_relay", "dynamic_tickets"],
  },
  "discord-color-picker": {
    tools: ["discord-embed-builder", "discord-text-formatting", "discord-components-builder"],
    docs: ["messages-and-placeholders"],
    templates: ["welcome", "smart_drop_formatter"],
  },
  "discord-slash-command-builder": {
    tools: [
      "discord-permissions-calculator",
      "discord-components-builder",
      "discord-text-formatting",
    ],
    docs: ["triggers", "discord-setup"],
    templates: ["moderation_commands", "command_levels"],
  },
};
