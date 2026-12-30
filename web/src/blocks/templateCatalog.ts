/**
 * What each ready-made template is, without its blocks: the editor's dialog and the
 * public template pages share it, and the pages never load Blockly or the blocks
 * (`templates.ts` builds them).
 */

export type TemplateId =
  | "welcome"
  | "verification_gate"
  | "levels"
  | "command_levels"
  | "reaction_roles"
  | "role_menu"
  | "moderation"
  | "moderation_commands"
  | "tickets"
  | "dynamic_tickets"
  | "disblock_faq"
  | "automod_shield"
  | "event_invites"
  | "webhook_audit_relay"
  | "stage_host_manager"
  | "smart_drop_formatter"
  | "logic_flow_toolkit"
  | "daily_bag_quest"
  | "temporary_voice";

export type TemplateCategory =
  | "Community"
  | "Engagement"
  | "Roles"
  | "Safety"
  | "Support"
  | "Moderation";

export interface TemplateField {
  key: string;
  label: string;
  placeholder: string;
  hint: string;
  defaultValue?: string;
  kind?: "channel" | "role";
}

/** A template's description, plan and setup fields. */
export interface TemplateInfo {
  id: TemplateId;
  name: string;
  category: TemplateCategory;
  summary: string;
  highlights: string[];
  /**
   * The plans it can be saved on: "free" uses interactions only and at most 5
   * saved variables; "paid" needs Pro, Ultra or Max (gateway events).
   */
  plan: "free" | "paid";
  /** The Free template that does the same job over interactions. */
  freeVariant?: TemplateId;
  intents: Array<"members" | "message_content">;
  fields: TemplateField[];
}

const MODERATOR_FIELDS: TemplateField[] = [
  {
    key: "modRoleId",
    label: "Moderator role ID",
    placeholder: "Only members with this role can run mod commands",
    hint: "Checked with `has role` on every moderation command.",
    kind: "role",
  },
  {
    key: "logChannelId",
    label: "Mod log channel ID",
    placeholder: "Channel ID for moderation audit logs",
    hint: "Receives rich embed logs for every warning, mute, kick, and auto-delete.",
    kind: "channel",
  },
];

export const ROLE_MENU_DEFAULT_LABELS = ["Announcements", "Events", "Giveaways"];

export const TEMPLATE_CATALOG: TemplateInfo[] = [
  {
    id: "welcome",
    name: "Welcome & Goodbye",
    category: "Community",
    plan: "paid",
    freeVariant: "verification_gate",
    summary:
      "Greet new members with an embed card, count arrivals, grant a starter role, and announce departures.",
    highlights: [
      "Join & leave embeds",
      "Auto starter role",
      "Member counter ({server:member_joins})",
    ],
    intents: ["members"],
    fields: [
      {
        key: "channelId",
        label: "Welcome channel ID",
        placeholder: "Right-click a channel in Discord → Copy Channel ID",
        hint: "Used for welcome and goodbye messages.",
        kind: "channel",
      },
      {
        key: "roleId",
        label: "Starter role ID",
        placeholder: "Server Settings → Roles → Copy Role ID",
        hint: "Automatically assigned when someone joins.",
        kind: "role",
      },
    ],
  },
  {
    id: "verification_gate",
    name: "Verification Gate",
    category: "Community",
    plan: "free",
    summary:
      "Post your rules with `/verify-panel`: members click “I accept” to get the member role, and each one is counted.",
    highlights: [
      "Rules embed with an “I accept” button",
      "Member role on acceptance",
      "Verified counter ({server:verified_members})",
    ],
    intents: [],
    fields: [
      {
        key: "roleId",
        label: "Member role ID",
        placeholder: "Server Settings → Roles → Copy Role ID",
        hint: "Given when a member accepts the rules. The bot's role must sit above it.",
        kind: "role",
      },
      {
        key: "rules",
        label: "Rules",
        placeholder: "Be kind. No spam. Keep it on topic.",
        defaultValue: "Be kind. No spam. Keep it on topic.",
        hint: "Shown in the panel above the button.",
      },
    ],
  },
  {
    id: "levels",
    name: "Levels & XP",
    category: "Engagement",
    plan: "paid",
    freeVariant: "command_levels",
    summary:
      "Reward community reactions and `/claim-xp` rolls with persistent XP, automatic level-ups, and a `/rank` card.",
    highlights: [
      "Reaction & `/claim-xp` XP",
      "Automatic level-ups at 100 XP",
      "`/rank` embed card",
    ],
    intents: [],
    fields: [
      {
        key: "channelId",
        label: "Level-up announcements channel ID",
        placeholder: "Channel ID for level-up shoutouts",
        hint: "Receives a message whenever a member levels up.",
        kind: "channel",
      },
    ],
  },
  {
    id: "command_levels",
    name: "Levels with commands",
    category: "Engagement",
    plan: "free",
    summary:
      "Members claim 15–30 XP once an hour with `/claim-xp`, level up every 100 XP, and check their `/rank` card.",
    highlights: ["`/claim-xp` once an hour", "Level-ups at 100 XP", "`/rank` embed card"],
    intents: [],
    fields: [],
  },
  {
    id: "reaction_roles",
    name: "Reaction Roles",
    category: "Roles",
    plan: "paid",
    freeVariant: "role_menu",
    summary:
      "Post a self-assignable role embed via `/roles-panel` and toggle a role when members add or remove the reaction.",
    highlights: [
      "`/roles-panel` embed post",
      "Grant role on reaction added",
      "Remove role on reaction removed",
    ],
    intents: [],
    fields: [
      {
        key: "roleId",
        label: "Role ID to toggle",
        placeholder: "Role ID given/removed when reacting",
        hint: "Make sure the bot's role sits above this role in Server Settings.",
        kind: "role",
      },
      {
        key: "emoji",
        label: "Reaction emoji",
        placeholder: "🔔",
        defaultValue: "🔔",
        hint: "Unicode emoji (like 🔔) or custom emoji written name:id.",
      },
      {
        key: "messageId",
        label: "Panel message ID (optional)",
        placeholder: "Leave blank to match any message",
        hint: "Paste the message ID after running `/roles-panel` to lock triggers to that message.",
      },
    ],
  },
  {
    id: "role_menu",
    name: "Role Menu",
    category: "Roles",
    plan: "free",
    summary:
      "Post a `/roles-panel` with a select menu of three roles: picking a role gives it, picking it again removes it.",
    highlights: [
      "`/roles-panel` embed with a role menu",
      "Pick to add, pick again to remove",
      "Private confirmation for each change",
    ],
    intents: [],
    fields: [1, 2, 3].flatMap((n) => [
      {
        key: `role${n}`,
        label: `Role ${n} ID`,
        placeholder: "Server Settings → Roles → Copy Role ID",
        hint: "Make sure the bot's role sits above this role in Server Settings.",
        kind: "role" as const,
      },
      {
        key: `role${n}Label`,
        label: `Role ${n} name in the menu`,
        placeholder: ROLE_MENU_DEFAULT_LABELS[n - 1]!,
        defaultValue: ROLE_MENU_DEFAULT_LABELS[n - 1]!,
        hint: "What members see in the menu.",
      },
    ]),
  },
  {
    id: "moderation",
    name: "Moderation",
    category: "Safety",
    plan: "paid",
    freeVariant: "moderation_commands",
    summary:
      "Role-gated `/warn`, `/mute`, `/kick` slash commands with saved warnings, audit logs and a keyword auto-moderator.",
    highlights: [
      "`/warn`, `/mute` (10m) & `/kick`",
      "Timeout at 3 warnings, `/warnings` & `/unwarn`",
      "Rich mod-log channel embed",
      "Auto-delete & DM on filtered words",
    ],
    intents: ["message_content"],
    fields: [
      ...MODERATOR_FIELDS,
      {
        key: "blockedWord",
        label: "Auto-mod blocked word",
        placeholder: "spamlink",
        defaultValue: "spamlink",
        hint: "Messages containing this word are deleted automatically.",
      },
    ],
  },
  {
    id: "moderation_commands",
    name: "Moderation Commands",
    category: "Safety",
    plan: "free",
    summary:
      "Role-gated `/warn`, `/mute` and `/kick` slash commands with saved warnings and a rich mod log.",
    highlights: [
      "`/warn`, `/mute` (10m) & `/kick`",
      "Timeout at 3 warnings, `/warnings` & `/unwarn`",
      "Rich mod-log channel embed",
      "Moderator role check",
    ],
    intents: [],
    fields: MODERATOR_FIELDS,
  },
  {
    id: "tickets",
    name: "Support Tickets",
    category: "Support",
    plan: "free",
    summary:
      "Post an interactive `/ticket-panel` dropdown, log numbered tickets to a staff queue, and manage Claim / Close buttons.",
    highlights: [
      "Category select menu panel",
      "Numbered staff queue (`{server:ticket_count}`)",
      "Live Claim & Close button updates",
    ],
    intents: [],
    fields: [
      {
        key: "staffChannelId",
        label: "Staff queue channel ID",
        placeholder: "Private staff channel ID where new tickets appear",
        hint: "Receives ticket cards with Claim and Close buttons.",
        kind: "channel",
      },
      {
        key: "staffRoleId",
        label: "Staff role ID",
        placeholder: "Role ID allowed to claim/close tickets",
        hint: "Checked when clicking Claim or Close, and when posting `/ticket-panel`.",
        kind: "role",
      },
    ],
  },
  {
    id: "dynamic_tickets",
    name: "Dynamic Tickets (Auto-Channel)",
    category: "Support",
    plan: "free",
    summary:
      "Spawns a private ticket channel per request, hidden from everyone but the member and your staff, with one-click close.",
    highlights: [
      "/ticket command",
      "create_channel + permissions that hide it from @everyone",
      "{created.channel.id} chaining",
    ],
    intents: [],
    fields: [
      {
        key: "categoryId",
        label: "Tickets category ID (optional)",
        placeholder: "Leave blank or paste a category ID",
        hint: "New ticket channels will be placed inside this category when set.",
        kind: "channel",
      },
      {
        key: "staffRoleId",
        label: "Staff role ID",
        placeholder: "Pick staff role",
        hint: "Allowed to view and reply in created ticket channels.",
        kind: "role",
      },
      {
        key: "botRoleId",
        label: "Bot role ID",
        placeholder: "Pick the role named after your bot",
        hint: "A role your bot has. Ticket channels are hidden from everyone else, so the bot needs it to post in them and close them.",
        kind: "role",
      },
    ],
  },
  {
    id: "disblock_faq",
    name: "Disblock FAQ",
    category: "Support",
    plan: "free",
    summary:
      "An HTTP-only community helper with `/help`, `/docs`, `/status` and `/report` commands that point members to the right Disblock support resource.",
    highlights: [
      "Four private slash-command answers",
      "English and French documentation links",
      "No gateway session or privileged intents",
    ],
    intents: [],
    fields: [
      {
        key: "docsUrl",
        label: "English documentation URL",
        placeholder: "https://disblock.org/docs/getting-started",
        defaultValue: "https://disblock.org/docs/getting-started",
        hint: "The public English getting-started guide used by `/docs` and `/help`.",
      },
      {
        key: "docsUrlFr",
        label: "French documentation URL",
        placeholder: "https://disblock.org/fr/docs/getting-started",
        defaultValue: "https://disblock.org/fr/docs/getting-started",
        hint: "The public French getting-started guide used by `/docs` and `/help`.",
      },
      {
        key: "statusUrl",
        label: "Status page URL",
        placeholder: "https://disblock.betteruptime.com/",
        defaultValue: "https://disblock.betteruptime.com/",
        hint: "The public hosted status page used by `/status`.",
      },
      {
        key: "reportChannelId",
        label: "Bug reports channel ID",
        placeholder: "Right-click #bug-reports in Discord → Copy Channel ID",
        hint: "`/report` sends members to this channel. It must be visible to community members.",
        kind: "channel",
      },
    ],
  },
  {
    id: "automod_shield",
    name: "AutoMod & Voice Shield",
    category: "Safety",
    plan: "paid",
    summary:
      "Deploys a keyword AutoMod rule, logs rule triggers, and disconnects disruptive voice users.",
    highlights: ["create_automod_rule", "AutoMod execution trigger", "/vckick voice disconnect"],
    intents: [],
    fields: [
      {
        key: "blockedWords",
        label: "Blocked keywords (comma-separated)",
        placeholder: "free nitro, scam link",
        hint: "Used to create the Discord AutoMod keyword rule.",
        defaultValue: "free nitro, scam link",
      },
      {
        key: "alertChannelId",
        label: "Alert channel ID",
        placeholder: "Pick alert channel",
        hint: "Receives AutoMod alerts and rule execution logs.",
        kind: "channel",
      },
    ],
  },
  {
    id: "event_invites",
    name: "Events & Invite Hub",
    category: "Community",
    plan: "paid",
    summary:
      "Schedules an external server event, generates an invite link, and logs deleted invites.",
    highlights: [
      "create_scheduled_event",
      "create_invite + {created.invite.url}",
      "invite_delete log",
    ],
    intents: [],
    fields: [
      {
        key: "inviteChannelId",
        label: "Invite target channel ID",
        placeholder: "Pick welcome or general channel",
        hint: "Channel linked to generated invites.",
        kind: "channel",
      },
      {
        key: "logChannelId",
        label: "Announcement / log channel ID",
        placeholder: "Pick log channel",
        hint: "Receives event announcements and invite deletion notices.",
        kind: "channel",
      },
    ],
  },
  {
    id: "webhook_audit_relay",
    name: "Webhook Audit Relay",
    category: "Moderation",
    plan: "paid",
    summary:
      "Provision a custom-persona webhook and stream server audit log entries & webhook alerts in real time.",
    highlights: [
      "/setup-audit-webhook creates a webhook & tests {created.webhook.id}",
      "Audit log trigger posts custom embeds via Execute Webhook",
      "Alerts moderators whenever channel webhooks are modified",
    ],
    intents: [],
    fields: [
      {
        key: "logChannelId",
        label: "Audit log channel",
        placeholder: "Log channel ID (or pick from server)",
        hint: "Channel where the relay webhook will be created and alerts sent.",
        kind: "channel",
      },
      {
        key: "webhookId",
        label: "Relay webhook ID",
        placeholder: "Webhook snowflake ID (run /setup-audit-webhook first)",
        hint: "Webhook ID used to post audit log entries.",
      },
    ],
  },
  {
    id: "stage_host_manager",
    name: "Stage Host & Slowmode Sync",
    category: "Community",
    plan: "paid",
    summary:
      "Start or end Stage sessions via slash commands while automatically syncing slowmode and live announcements.",
    highlights: [
      "/stage-start opens the Stage and sets companion chat slowmode",
      "/stage-end closes the Stage and clears chat slowmode",
      "Broadcasts an embed when any Stage instance starts",
    ],
    intents: [],
    fields: [
      {
        key: "stageChannelId",
        label: "Stage channel",
        placeholder: "Stage channel ID (or pick from server)",
        hint: "Stage channel where live instances are started and stopped.",
        kind: "channel",
      },
      {
        key: "announceChannelId",
        label: "Companion text channel",
        placeholder: "Announcement/chat channel ID",
        hint: "Text channel whose slowmode/topic syncs and receives Stage announcements.",
        kind: "channel",
      },
    ],
  },
  {
    id: "smart_drop_formatter",
    name: "Smart Drop & Text Toolkit",
    category: "Community",
    plan: "free",
    summary:
      "Run timed giveaway drops with random rarity tiers, live Discord countdowns, and smart text formatting.",
    highlights: [
      "/drop cleans prize text, picks a random rarity tier & posts a <t:UNIX:R> countdown",
      "/shout replaces spaces, counts characters, and detects urgent prefixes",
      "Showcases bold/code/spoiler Markdown & dynamic timestamps in Preview",
    ],
    intents: [],
    fields: [
      {
        key: "announceChannelId",
        label: "Drop channel",
        placeholder: "Channel ID (or pick from server)",
        hint: "Channel where formatted giveaway drops will be posted.",
        kind: "channel",
      },
    ],
  },
  {
    id: "logic_flow_toolkit",
    name: "Loops, Lists & Tiered Logic",
    category: "Engagement",
    plan: "free",
    summary:
      "Format comma-separated checklists with for-each loops, skip/stop iterations via continue/break, and score member ranks with else-if.",
    highlights: [
      "/checklist uses for_each, coalesce, is_empty, ternary, repeat, continue, and break",
      "/rank initializes missing member points via var_exists and branches with else-if",
      "Ready to run directly in Simulate with customizable items and bonus options",
    ],
    intents: [],
    fields: [],
  },
  {
    id: "daily_bag_quest",
    name: "Daily Loot, Cooldown & Bag Lists",
    category: "Engagement",
    plan: "free",
    summary:
      "Grant daily random rewards gated by a persistent member cooldown and manage each member's inventory list.",
    highlights: [
      "/daily enforces a persistent 60s member cooldown and appends unique loot via list_append",
      "/use checks list_contains, removes items with list_remove, or peeks via list_get",
      "Ready to test two consecutive runs in Simulate to watch cooldown feedback live",
    ],
    intents: [],
    fields: [],
  },
  {
    id: "temporary_voice",
    name: "Temporary Voice Channels",
    category: "Community",
    plan: "paid",
    summary:
      "Members join one voice channel to get their own, deleted as soon as the last person leaves.",
    highlights: [
      "A voice channel named after the member who asks for it",
      "Deleted once empty, even if the bot was offline in between",
      "A welcome message in the channel's own chat",
    ],
    intents: [],
    fields: [
      {
        key: "lobbyChannelId",
        label: "Voice channel to join",
        placeholder: "Voice channel ID (or pick from server)",
        hint: "Members who join it get a voice channel of their own.",
        kind: "channel",
      },
      {
        key: "categoryId",
        label: "Category of the new channels (optional)",
        placeholder: "Leave blank or paste a category ID",
        hint: "Voice channels are created in this category when set.",
        kind: "channel",
      },
    ],
  },
];
export function isTemplateId(value: string): value is TemplateId {
  return TEMPLATE_CATALOG.some((template) => template.id === value);
}

/** A template's address on the public site: `role_menu` → `role-menu`. */
export function templateSlug(id: TemplateId): string {
  return id.replaceAll("_", "-");
}

/** The template at `/templates/<slug>`, or null. */
export function templateBySlug(slug: string): TemplateInfo | null {
  return TEMPLATE_CATALOG.find((template) => templateSlug(template.id) === slug) ?? null;
}

/** The template with `id`. */
export function templateInfo(id: TemplateId): TemplateInfo {
  const template = TEMPLATE_CATALOG.find((item) => item.id === id);
  if (!template) {
    throw new Error(`Unknown template "${id}"`);
  }
  return template;
}

/** The Pro template a Free one stands in for, or null. */
export function paidOriginal(id: TemplateId): TemplateInfo | null {
  return TEMPLATE_CATALOG.find((template) => template.freeVariant === id) ?? null;
}
