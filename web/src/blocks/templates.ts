import * as Blockly from "blockly";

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
  | "automod_shield"
  | "event_invites"
  | "webhook_audit_relay"
  | "stage_host_manager"
  | "smart_drop_formatter"
  | "logic_flow_toolkit"
  | "daily_bag_quest";

export interface TemplateField {
  key: string;
  label: string;
  placeholder: string;
  hint: string;
  defaultValue?: string;
  kind?: "channel" | "role";
}

export interface TemplateBlockState {
  type: string;
  x?: number;
  y?: number;
  fields?: Record<string, unknown>;
  inputs?: Record<string, { block: TemplateBlockState }>;
  next?: { block: TemplateBlockState };
}

export interface WorkspaceState {
  blocks: {
    languageVersion: number;
    blocks: TemplateBlockState[];
  };
}

export interface BotTemplate {
  id: TemplateId;
  name: string;
  category: string;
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
  build: (values: Record<string, string>) => WorkspaceState;
}

function fieldValue(values: Record<string, string>, key: string, fallback = ""): string {
  const raw = values[key]?.trim();
  return raw ? raw : fallback;
}

function richEmbed(spec: {
  title: string;
  description: string;
  color: string;
  timestamp?: boolean;
  footer?: string;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
}): TemplateBlockState {
  let parts: TemplateBlockState | undefined;
  const partList: TemplateBlockState[] = [];

  for (const field of spec.fields ?? []) {
    partList.push({
      type: "embed_field",
      fields: { NAME: field.name, VALUE: field.value, INLINE: Boolean(field.inline) },
    });
  }
  if (spec.footer) {
    partList.push({
      type: "embed_footer",
      fields: { TEXT: spec.footer, ICON_URL: "" },
    });
  }
  for (let i = partList.length - 1; i >= 0; i -= 1) {
    parts = {
      ...partList[i],
      ...(parts ? { next: { block: parts } } : {}),
    };
  }

  return {
    type: "embed",
    fields: {
      TITLE: spec.title,
      DESCRIPTION: spec.description,
      COLOR: spec.color,
      TIMESTAMP: Boolean(spec.timestamp),
    },
    ...(parts ? { inputs: { PARTS: { block: parts } } } : {}),
  };
}

function chain(blocks: TemplateBlockState[]): TemplateBlockState {
  let current = blocks[blocks.length - 1];
  for (let i = blocks.length - 2; i >= 0; i -= 1) {
    current = {
      ...blocks[i],
      next: { block: current },
    };
  }
  return current;
}

function slashOption(spec: {
  name: string;
  description: string;
  kind:
    | "string"
    | "integer"
    | "number"
    | "boolean"
    | "user"
    | "channel"
    | "role"
    | "mentionable"
    | "attachment";
  required: boolean;
}): TemplateBlockState {
  return {
    type: "command_option",
    fields: {
      NAME: spec.name,
      DESCRIPTION: spec.description,
      KIND: spec.kind,
      REQUIRED: spec.required,
    },
  };
}

const memberXp: TemplateBlockState = {
  type: "variable_get",
  fields: { SCOPE: "member", NAME: "xp" },
};

function numberValue(num: number): TemplateBlockState {
  return { type: "value_number", fields: { NUM: num } };
}

function textValue(text: string): TemplateBlockState {
  return { type: "value_text", fields: { TEXT: text } };
}

/** Spend 100 XP on a level, then `announce`; below 100 XP, `otherwise`. */
function levelUp(announce: TemplateBlockState, otherwise?: TemplateBlockState): TemplateBlockState {
  return {
    type: "logic_if",
    inputs: {
      CONDITION: {
        block: {
          type: "logic_compare",
          fields: { OP: "greater_or_equal" },
          inputs: { LEFT: { block: memberXp }, RIGHT: { block: numberValue(100) } },
        },
      },
      THEN: {
        block: chain([
          {
            type: "variable_set",
            fields: { SCOPE: "member", NAME: "xp" },
            inputs: {
              VALUE: {
                block: {
                  type: "value_math",
                  fields: { OP: "subtract" },
                  inputs: { LEFT: { block: memberXp }, RIGHT: { block: numberValue(100) } },
                },
              },
            },
          },
          {
            type: "variable_change",
            fields: { SCOPE: "member", NAME: "level" },
            inputs: { BY: { block: numberValue(1) } },
          },
          announce,
        ]),
      },
      ...(otherwise ? { ELSE: { block: otherwise } } : {}),
    },
  };
}

function replyEmbed(embed: TemplateBlockState, ephemeral = false): TemplateBlockState {
  return {
    type: "reply_rich",
    fields: { CONTENT: "", EPHEMERAL: ephemeral },
    inputs: { EMBEDS: { block: embed } },
  };
}

/** `/claim-xp`: 15–30 XP, and a level every 100 XP, told in the reply. */
function claimXpActions(): TemplateBlockState {
  return chain([
    {
      type: "variable_set",
      fields: { SCOPE: "local", NAME: "gain" },
      inputs: {
        VALUE: {
          block: {
            type: "value_random",
            inputs: { MIN: { block: numberValue(15) }, MAX: { block: numberValue(30) } },
          },
        },
      },
    },
    {
      type: "variable_change",
      fields: { SCOPE: "member", NAME: "xp" },
      inputs: { BY: { block: { type: "variable_get", fields: { SCOPE: "local", NAME: "gain" } } } },
    },
    levelUp(
      replyEmbed(
        richEmbed({
          title: "Level up! 🎉",
          description:
            "{user} gained **+{var:gain} XP** and reached **Level {member:level}** ({member:xp}/100 XP).",
          color: "#57F287",
        }),
      ),
      replyEmbed(
        richEmbed({
          title: "+{var:gain} XP",
          description: "You are at **Level {member:level}** with **{member:xp}/100 XP**.",
          color: "#5865F2",
        }),
      ),
    ),
  ]);
}

function rankCommand(y: number, description: string): TemplateBlockState {
  return {
    type: "slash_command",
    x: 40,
    y,
    fields: { NAME: "rank", DESCRIPTION: "See your current level and XP" },
    inputs: {
      ACTIONS: {
        block: replyEmbed(
          richEmbed({
            title: "{user.name}'s rank",
            description,
            color: "#5865F2",
            fields: [
              { name: "Level", value: "{member:level}", inline: true },
              { name: "XP", value: "{member:xp} / 100", inline: true },
            ],
          }),
        ),
      },
    },
  };
}

/**
 * Levels & XP: reactions earn 5 XP, announced in `channelId`, and
 * `/claim-xp` rolls 15–30 XP; `/rank` shows the card.
 */
function levelsWorkspace(channelId: string): WorkspaceState {
  return {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: "reaction_add",
          x: 40,
          y: 40,
          fields: { EMOJI: "", MESSAGE_ID: "" },
          inputs: {
            ACTIONS: {
              block: chain([
                {
                  type: "variable_change",
                  fields: { SCOPE: "member", NAME: "xp" },
                  inputs: { BY: { block: numberValue(5) } },
                },
                levelUp({
                  type: "send_message",
                  fields: {
                    CONTENT: "🎉 GG {user}! You just reached **Level {member:level}**!",
                    CHANNEL_ID: channelId,
                  },
                }),
              ]),
            },
          },
        },
        {
          type: "slash_command",
          x: 40,
          y: 480,
          fields: { NAME: "claim-xp", DESCRIPTION: "Earn bonus XP points" },
          inputs: { ACTIONS: { block: claimXpActions() } },
        },
        rankCommand(1120, "Keep reacting and claiming XP to climb higher!"),
      ],
    },
  };
}

/**
 * Role-gated `/warn`, `/mute` and `/kick` with a mod log, and with `autoMod`
 * the keyword filter, which needs message events (a paid plan).
 */
function moderationWorkspace(values: Record<string, string>, autoMod: boolean): WorkspaceState {
  const modRoleId = fieldValue(values, "modRoleId");
  const logChannelId = fieldValue(values, "logChannelId");

  const denyReply: TemplateBlockState = {
    type: "reply",
    fields: {
      CONTENT: "You need the moderator role to run this command.",
      EPHEMERAL: true,
    },
  };

  const modGuard = (thenBlock: TemplateBlockState): TemplateBlockState => ({
    type: "logic_if",
    inputs: {
      CONDITION: { block: { type: "has_role", fields: { ROLE_ID: modRoleId } } },
      THEN: { block: thenBlock },
      ELSE: { block: denyReply },
    },
  });

  const modOptions = chain([
    slashOption({
      name: "member",
      description: "Target member",
      kind: "user",
      required: true,
    }),
    slashOption({
      name: "reason",
      description: "Reason for action",
      kind: "string",
      required: true,
    }),
  ]);

  const blocks: TemplateBlockState[] = [
    {
      type: "slash_command",
      x: 40,
      y: 40,
      fields: { NAME: "warn", DESCRIPTION: "Warn a member via DM and log it" },
      inputs: {
        OPTIONS: { block: modOptions },
        ACTIONS: {
          block: modGuard(
            chain([
              {
                type: "direct_message_member",
                fields: {
                  MEMBER_ID: "{option.member}",
                  CONTENT: "You received a warning: {option.reason}",
                },
              },
              {
                type: "send_rich_message",
                fields: { CONTENT: "", CHANNEL_ID: logChannelId },
                inputs: {
                  EMBEDS: {
                    block: richEmbed({
                      title: "Member warned",
                      description: "A moderator issued a warning.",
                      color: "#FEE75C",
                      timestamp: true,
                      fields: [
                        { name: "Member", value: "{option.member}", inline: true },
                        { name: "Moderator", value: "{user}", inline: true },
                        { name: "Reason", value: "{option.reason}", inline: false },
                      ],
                    }),
                  },
                },
              },
              {
                type: "reply",
                fields: { CONTENT: "⚠️ Warned {option.member}.", EPHEMERAL: true },
              },
            ]),
          ),
        },
      },
    },
    {
      type: "slash_command",
      x: 40,
      y: 660,
      fields: { NAME: "mute", DESCRIPTION: "Timeout a member for 10 minutes" },
      inputs: {
        OPTIONS: {
          block: chain([
            slashOption({
              name: "member",
              description: "Target member",
              kind: "user",
              required: true,
            }),
            slashOption({
              name: "reason",
              description: "Reason for mute",
              kind: "string",
              required: true,
            }),
          ]),
        },
        ACTIONS: {
          block: modGuard(
            chain([
              {
                type: "timeout_member",
                fields: {
                  MEMBER_ID: "{option.member}",
                  MINUTES: 10,
                  REASON: "{option.reason}",
                },
              },
              {
                type: "send_rich_message",
                fields: { CONTENT: "", CHANNEL_ID: logChannelId },
                inputs: {
                  EMBEDS: {
                    block: richEmbed({
                      title: "Member timed out (10 min)",
                      description: "Communication disabled temporarily.",
                      color: "#F97316",
                      timestamp: true,
                      fields: [
                        { name: "Member", value: "{option.member}", inline: true },
                        { name: "Moderator", value: "{user}", inline: true },
                        { name: "Reason", value: "{option.reason}", inline: false },
                      ],
                    }),
                  },
                },
              },
              {
                type: "reply",
                fields: {
                  CONTENT: "🔇 Timed out {option.member} for 10 minutes.",
                  EPHEMERAL: true,
                },
              },
            ]),
          ),
        },
      },
    },
    {
      type: "slash_command",
      x: 40,
      y: 1280,
      fields: { NAME: "kick", DESCRIPTION: "Kick a member from the server" },
      inputs: {
        OPTIONS: {
          block: chain([
            slashOption({
              name: "member",
              description: "Target member",
              kind: "user",
              required: true,
            }),
            slashOption({
              name: "reason",
              description: "Reason for kick",
              kind: "string",
              required: true,
            }),
          ]),
        },
        ACTIONS: {
          block: modGuard(
            chain([
              {
                type: "kick_member",
                fields: {
                  MEMBER_ID: "{option.member}",
                  REASON: "{option.reason}",
                },
              },
              {
                type: "send_rich_message",
                fields: { CONTENT: "", CHANNEL_ID: logChannelId },
                inputs: {
                  EMBEDS: {
                    block: richEmbed({
                      title: "Member kicked",
                      description: "Removed from the server.",
                      color: "#ED4245",
                      timestamp: true,
                      fields: [
                        { name: "Member", value: "{option.member}", inline: true },
                        { name: "Moderator", value: "{user}", inline: true },
                        { name: "Reason", value: "{option.reason}", inline: false },
                      ],
                    }),
                  },
                },
              },
              {
                type: "reply",
                fields: { CONTENT: "👢 Kicked {option.member}.", EPHEMERAL: true },
              },
            ]),
          ),
        },
      },
    },
  ];
  if (autoMod) {
    const blockedWord = fieldValue(values, "blockedWord", "spamlink");
    blocks.push({
      type: "message_contains",
      x: 40,
      y: 1900,
      fields: { PATTERN: blockedWord, CASE_SENSITIVE: false },
      inputs: {
        ACTIONS: {
          block: {
            type: "logic_if",
            inputs: {
              CONDITION: {
                block: {
                  type: "logic_not",
                  inputs: {
                    VALUE: {
                      block: { type: "has_role", fields: { ROLE_ID: modRoleId } },
                    },
                  },
                },
              },
              THEN: {
                block: chain([
                  { type: "delete_triggering_message" },
                  {
                    type: "direct_message_member",
                    fields: {
                      MEMBER_ID: "{user.id}",
                      CONTENT: "Your message in {channel} was removed by auto-moderation.",
                    },
                  },
                  {
                    type: "send_rich_message",
                    fields: { CONTENT: "", CHANNEL_ID: logChannelId },
                    inputs: {
                      EMBEDS: {
                        block: richEmbed({
                          title: "Auto-mod deleted message",
                          description: "Filtered phrase detected in {channel}.",
                          color: "#ED4245",
                          timestamp: true,
                          fields: [{ name: "Author", value: "{user}", inline: true }],
                        }),
                      },
                    },
                  },
                ]),
              },
            },
          },
        },
      },
    });
  }

  return {
    blocks: {
      languageVersion: 0,
      blocks,
    },
  };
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

const ROLE_MENU_DEFAULT_LABELS = ["Announcements", "Events", "Giveaways"];

export const BOT_TEMPLATES: BotTemplate[] = [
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
    build(values) {
      const channelId = fieldValue(values, "channelId");
      const roleId = fieldValue(values, "roleId");
      return {
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "member_join",
              x: 40,
              y: 40,
              inputs: {
                ACTIONS: {
                  block: chain([
                    { type: "add_role", fields: { ROLE_ID: roleId } },
                    {
                      type: "variable_change",
                      fields: { SCOPE: "server", NAME: "member_joins" },
                      inputs: { BY: { block: { type: "value_number", fields: { NUM: 1 } } } },
                    },
                    {
                      type: "send_rich_message",
                      fields: { CONTENT: "Welcome {user}!", CHANNEL_ID: channelId },
                      inputs: {
                        EMBEDS: {
                          block: richEmbed({
                            title: "Welcome {user.name}!",
                            description:
                              "Glad to have you here, {user}. You are join #{server:member_joins}.",
                            color: "#57F287",
                            footer: "User ID: {user.id}",
                            timestamp: true,
                          }),
                        },
                      },
                    },
                  ]),
                },
              },
            },
            {
              type: "member_leave",
              x: 40,
              y: 420,
              inputs: {
                ACTIONS: {
                  block: {
                    type: "send_rich_message",
                    fields: { CONTENT: "", CHANNEL_ID: channelId },
                    inputs: {
                      EMBEDS: {
                        block: richEmbed({
                          title: "{user.name} left the server",
                          description: "See you next time!",
                          color: "#99AAB5",
                          footer: "User ID: {user.id}",
                          timestamp: true,
                        }),
                      },
                    },
                  },
                },
              },
            },
          ],
        },
      };
    },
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
    build(values): WorkspaceState {
      const roleId = fieldValue(values, "roleId");
      const rules = fieldValue(values, "rules", "Be kind. No spam. Keep it on topic.");
      return {
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "slash_command",
              x: 40,
              y: 40,
              fields: {
                NAME: "verify-panel",
                DESCRIPTION: "Post the rules and the verification button",
                PERMISSION: "MANAGE_GUILD",
              },
              inputs: {
                ACTIONS: {
                  block: {
                    type: "reply_rich",
                    fields: { CONTENT: "", EPHEMERAL: false },
                    inputs: {
                      EMBEDS: {
                        block: richEmbed({
                          title: "Welcome! Please read the rules",
                          description: `${rules}\n\nClick **I accept** to join the conversation.`,
                          color: "#57F287",
                        }),
                      },
                      COMPONENTS: {
                        block: {
                          type: "component_button",
                          fields: {
                            LABEL: "I accept",
                            STYLE: "success",
                            ID: "verify_accept",
                            EMOJI: "✅",
                            DISABLED: false,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            {
              type: "button_click",
              x: 40,
              y: 460,
              fields: { ID: "verify_accept" },
              inputs: {
                ACTIONS: {
                  block: {
                    type: "logic_if",
                    inputs: {
                      CONDITION: { block: { type: "has_role", fields: { ROLE_ID: roleId } } },
                      THEN: {
                        block: {
                          type: "reply",
                          fields: { CONTENT: "You are already verified.", EPHEMERAL: true },
                        },
                      },
                      ELSE: {
                        block: chain([
                          { type: "add_role", fields: { ROLE_ID: roleId } },
                          {
                            type: "variable_change",
                            fields: { SCOPE: "server", NAME: "verified_members" },
                            inputs: { BY: { block: numberValue(1) } },
                          },
                          {
                            type: "reply",
                            fields: {
                              CONTENT:
                                "🎉 Welcome, {user}! You are verified member #{server:verified_members}.",
                              EPHEMERAL: true,
                            },
                          },
                        ]),
                      },
                    },
                  },
                },
              },
            },
          ],
        },
      };
    },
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
    build(values) {
      return levelsWorkspace(fieldValue(values, "channelId"));
    },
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
    build() {
      return {
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "slash_command",
              x: 40,
              y: 40,
              fields: { NAME: "claim-xp", DESCRIPTION: "Earn XP once an hour" },
              inputs: {
                ACTIONS: {
                  block: {
                    type: "flow_cooldown",
                    fields: { SCOPE: "member", NAME: "claim_xp" },
                    inputs: {
                      SECONDS: { block: numberValue(3600) },
                      ON_COOLDOWN: {
                        block: {
                          type: "reply",
                          fields: {
                            CONTENT: "⏳ You can claim XP again {cooldown.until}.",
                            EPHEMERAL: true,
                          },
                          next: { block: { type: "flow_stop" } },
                        },
                      },
                    },
                    next: { block: claimXpActions() },
                  },
                },
              },
            },
            rankCommand(720, "Claim XP with `/claim-xp` every hour to climb higher!"),
          ],
        },
      };
    },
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
    build(values) {
      const roleId = fieldValue(values, "roleId");
      const emoji = fieldValue(values, "emoji", "🔔");
      const messageId = fieldValue(values, "messageId");

      return {
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "slash_command",
              x: 40,
              y: 40,
              fields: { NAME: "roles-panel", DESCRIPTION: "Post the reaction roles panel" },
              inputs: {
                ACTIONS: {
                  block: chain([
                    {
                      type: "reply_rich",
                      fields: { CONTENT: "", EPHEMERAL: false },
                      inputs: {
                        EMBEDS: {
                          block: richEmbed({
                            title: "Choose your roles",
                            description: `React with ${emoji} below to receive the role, and remove your reaction to opt out.`,
                            color: "#5865F2",
                          }),
                        },
                      },
                    },
                  ]),
                },
              },
            },
            {
              type: "reaction_add",
              x: 40,
              y: 340,
              fields: { EMOJI: emoji, MESSAGE_ID: messageId },
              inputs: {
                ACTIONS: {
                  block: { type: "add_role", fields: { ROLE_ID: roleId } },
                },
              },
            },
            {
              type: "reaction_remove",
              x: 40,
              y: 540,
              fields: { EMOJI: emoji, MESSAGE_ID: messageId },
              inputs: {
                ACTIONS: {
                  block: { type: "remove_role", fields: { ROLE_ID: roleId } },
                },
              },
            },
          ],
        },
      };
    },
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
    build(values) {
      const roles = ROLE_MENU_DEFAULT_LABELS.map((fallback, index) => ({
        id: fieldValue(values, `role${index + 1}`),
        label: fieldValue(values, `role${index + 1}Label`, fallback),
      }));
      // `has role` needs the role's ID itself, so each role gets its own branch.
      const toggles = roles.map((role): TemplateBlockState => ({
        type: "logic_if",
        inputs: {
          CONDITION: {
            block: {
              type: "logic_compare",
              fields: { OP: "equal" },
              inputs: {
                LEFT: { block: { type: "value_selected" } },
                RIGHT: { block: textValue(role.id) },
              },
            },
          },
          THEN: {
            block: {
              type: "logic_if",
              inputs: {
                CONDITION: { block: { type: "has_role", fields: { ROLE_ID: role.id } } },
                THEN: {
                  block: chain([
                    { type: "remove_role", fields: { ROLE_ID: role.id } },
                    {
                      type: "reply",
                      fields: { CONTENT: `Removed **${role.label}**.`, EPHEMERAL: true },
                    },
                  ]),
                },
                ELSE: {
                  block: chain([
                    { type: "add_role", fields: { ROLE_ID: role.id } },
                    {
                      type: "reply",
                      fields: { CONTENT: `✅ You now have **${role.label}**.`, EPHEMERAL: true },
                    },
                  ]),
                },
              },
            },
          },
        },
      }));

      return {
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "slash_command",
              x: 40,
              y: 40,
              fields: {
                NAME: "roles-panel",
                DESCRIPTION: "Post the role menu",
                PERMISSION: "MANAGE_ROLES",
              },
              inputs: {
                ACTIONS: {
                  block: {
                    type: "reply_rich",
                    fields: { CONTENT: "", EPHEMERAL: false },
                    inputs: {
                      EMBEDS: {
                        block: richEmbed({
                          title: "Choose your roles",
                          description: "Pick a role below to get it. Pick it again to remove it.",
                          color: "#5865F2",
                        }),
                      },
                      COMPONENTS: {
                        block: {
                          type: "component_select_menu",
                          fields: {
                            ID: "role_menu",
                            PLACEHOLDER: "Pick a role…",
                            MIN: 1,
                            MAX: 1,
                            DISABLED: false,
                          },
                          inputs: {
                            OPTIONS: {
                              block: chain(
                                roles.map((role) => ({
                                  type: "select_option",
                                  fields: {
                                    LABEL: role.label,
                                    VALUE: role.id,
                                    DESCRIPTION: "",
                                    EMOJI: "",
                                    DEFAULT: false,
                                  },
                                })),
                              ),
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            {
              type: "select_menu_trigger",
              x: 40,
              y: 520,
              fields: { ID: "role_menu" },
              inputs: { ACTIONS: { block: chain(toggles) } },
            },
          ],
        },
      };
    },
  },
  {
    id: "moderation",
    name: "Moderation",
    category: "Safety",
    plan: "paid",
    freeVariant: "moderation_commands",
    summary:
      "Role-gated `/warn`, `/mute`, `/kick` slash commands with audit logs plus a keyword auto-moderator.",
    highlights: [
      "`/warn`, `/mute` (10m) & `/kick`",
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
    build(values) {
      return moderationWorkspace(values, true);
    },
  },
  {
    id: "moderation_commands",
    name: "Moderation Commands",
    category: "Safety",
    plan: "free",
    summary: "Role-gated `/warn`, `/mute` and `/kick` slash commands with a rich mod log.",
    highlights: [
      "`/warn`, `/mute` (10m) & `/kick`",
      "Rich mod-log channel embed",
      "Moderator role check",
    ],
    intents: [],
    fields: MODERATOR_FIELDS,
    build(values) {
      return moderationWorkspace(values, false);
    },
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
    build(values) {
      const staffChannelId = fieldValue(values, "staffChannelId");
      const staffRoleId = fieldValue(values, "staffRoleId");

      const closeButton: TemplateBlockState = {
        type: "component_button",
        fields: {
          LABEL: "Close",
          STYLE: "danger",
          ID: "ticket_close",
          EMOJI: "🔒",
          DISABLED: false,
        },
      };

      const claimButton: TemplateBlockState = {
        type: "component_button",
        fields: {
          LABEL: "Claim",
          STYLE: "success",
          ID: "ticket_claim",
          EMOJI: "🙋",
          DISABLED: false,
        },
        next: { block: closeButton },
      };

      const staffOnly = (thenBlock: TemplateBlockState, denied: string): TemplateBlockState => ({
        type: "logic_if",
        inputs: {
          CONDITION: { block: { type: "has_role", fields: { ROLE_ID: staffRoleId } } },
          THEN: { block: thenBlock },
          ELSE: {
            block: { type: "reply", fields: { CONTENT: denied, EPHEMERAL: true } },
          },
        },
      });

      return {
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "slash_command",
              x: 40,
              y: 40,
              fields: { NAME: "ticket-panel", DESCRIPTION: "Post the support ticket menu" },
              inputs: {
                ACTIONS: {
                  block: staffOnly(
                    {
                      type: "reply_rich",
                      fields: { CONTENT: "", EPHEMERAL: false },
                      inputs: {
                        EMBEDS: {
                          block: richEmbed({
                            title: "Need help? Open a support ticket",
                            description:
                              "Pick the topic that best matches your issue below. A staff member will follow up with you.",
                            color: "#5865F2",
                          }),
                        },
                        COMPONENTS: {
                          block: {
                            type: "component_select_menu",
                            fields: {
                              ID: "ticket_topic",
                              PLACEHOLDER: "Select a ticket topic…",
                              MIN: 1,
                              MAX: 1,
                              DISABLED: false,
                            },
                            inputs: {
                              OPTIONS: {
                                block: chain([
                                  {
                                    type: "select_option",
                                    fields: {
                                      LABEL: "General help",
                                      VALUE: "general",
                                      DESCRIPTION: "Questions about the server",
                                      EMOJI: "💬",
                                      DEFAULT: false,
                                    },
                                  },
                                  {
                                    type: "select_option",
                                    fields: {
                                      LABEL: "Account & roles",
                                      VALUE: "account",
                                      DESCRIPTION: "Permissions or verification issues",
                                      EMOJI: "🛡️",
                                      DEFAULT: false,
                                    },
                                  },
                                  {
                                    type: "select_option",
                                    fields: {
                                      LABEL: "Report an issue",
                                      VALUE: "report",
                                      DESCRIPTION: "Report a bug or member problem",
                                      EMOJI: "🚨",
                                      DEFAULT: false,
                                    },
                                  },
                                ]),
                              },
                            },
                          },
                        },
                      },
                    },
                    "Only staff members can post the ticket panel.",
                  ),
                },
              },
            },
            {
              type: "select_menu_trigger",
              x: 40,
              y: 620,
              fields: { ID: "ticket_topic" },
              inputs: {
                ACTIONS: {
                  block: chain([
                    {
                      type: "variable_change",
                      fields: { SCOPE: "server", NAME: "ticket_count" },
                      inputs: { BY: { block: { type: "value_number", fields: { NUM: 1 } } } },
                    },
                    {
                      type: "send_rich_message",
                      fields: { CONTENT: "", CHANNEL_ID: staffChannelId },
                      inputs: {
                        EMBEDS: {
                          block: richEmbed({
                            title: "Ticket #{server:ticket_count} — {selected}",
                            description: "Submitted by {user} (`{user.name}`).",
                            color: "#5865F2",
                            footer: "User ID: {user.id}",
                            timestamp: true,
                          }),
                        },
                        COMPONENTS: { block: claimButton },
                      },
                    },
                    {
                      type: "reply",
                      fields: {
                        CONTENT:
                          "🎫 Ticket #{server:ticket_count} ({selected}) opened! Our staff team has been notified.",
                        EPHEMERAL: true,
                      },
                    },
                  ]),
                },
              },
            },
            {
              type: "button_click",
              x: 40,
              y: 1120,
              fields: { ID: "ticket_claim" },
              inputs: {
                ACTIONS: {
                  block: staffOnly(
                    {
                      type: "update_message",
                      fields: { CONTENT: "" },
                      inputs: {
                        EMBEDS: {
                          block: richEmbed({
                            title: "Ticket claimed",
                            description: "Being handled by {user}.",
                            color: "#FEE75C",
                            timestamp: true,
                          }),
                        },
                        COMPONENTS: { block: closeButton },
                      },
                    },
                    "Only staff members can claim tickets.",
                  ),
                },
              },
            },
            {
              type: "button_click",
              x: 40,
              y: 1520,
              fields: { ID: "ticket_close" },
              inputs: {
                ACTIONS: {
                  block: staffOnly(
                    {
                      type: "update_message",
                      fields: { CONTENT: "" },
                      inputs: {
                        EMBEDS: {
                          block: richEmbed({
                            title: "Ticket closed",
                            description: "Marked resolved and closed by {user}.",
                            color: "#57F287",
                            timestamp: true,
                          }),
                        },
                      },
                    },
                    "Only staff members can close tickets.",
                  ),
                },
              },
            },
          ],
        },
      };
    },
  },
  {
    id: "dynamic_tickets",
    name: "Dynamic Tickets (Auto-Channel)",
    category: "Support",
    plan: "free",
    summary:
      "Spawns a private ticket channel per request with role permissions and one-click close.",
    highlights: [
      "/ticket command",
      "create_channel + permissions",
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
    ],
    build: (values) => {
      const categoryId = fieldValue(values, "categoryId", "");
      const staffRoleId = fieldValue(values, "staffRoleId", "123456789012345679");

      return {
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "slash_command",
              x: 40,
              y: 40,
              fields: { NAME: "ticket", DESCRIPTION: "Create a private support ticket channel" },
              inputs: {
                ACTIONS: {
                  block: {
                    type: "create_channel",
                    fields: {
                      KIND: "text",
                      NAME: "ticket-{user.name}",
                      CATEGORY_ID: categoryId,
                      TOPIC: "Support ticket for {user}",
                      SLOWMODE_SECONDS: 5,
                    },
                    next: {
                      block: {
                        type: "set_channel_permission",
                        fields: {
                          CHANNEL_ID: "{created.channel.id}",
                          TARGET_KIND: "member",
                          TARGET_ID: "{user.id}",
                          PRESET: "allow_view_send",
                        },
                        next: {
                          block: {
                            type: "set_channel_permission",
                            fields: {
                              CHANNEL_ID: "{created.channel.id}",
                              TARGET_KIND: "role",
                              TARGET_ID: staffRoleId,
                              PRESET: "allow_view_send",
                            },
                            next: {
                              block: {
                                type: "send_rich_message",
                                fields: {
                                  CHANNEL_ID: "{created.channel.id}",
                                  CONTENT: "{user}",
                                  REPLY_TO: "",
                                },
                                inputs: {
                                  EMBEDS: {
                                    block: richEmbed({
                                      title: "Support ticket opened",
                                      description:
                                        "Describe your issue here and a staff member will reply soon.",
                                      color: "#5865F2",
                                      timestamp: true,
                                    }),
                                  },
                                  COMPONENTS: {
                                    block: {
                                      type: "component_button",
                                      fields: {
                                        ID: "dyn_ticket_close",
                                        LABEL: "Close & delete channel",
                                        EMOJI: "🔒",
                                        STYLE: "danger",
                                        DISABLED: false,
                                      },
                                    },
                                  },
                                },
                                next: {
                                  block: {
                                    type: "reply",
                                    fields: {
                                      CONTENT: "Created {created.channel} for you!",
                                      EPHEMERAL: true,
                                    },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            {
              type: "button_click",
              x: 40,
              y: 520,
              fields: { ID: "dyn_ticket_close" },
              inputs: {
                ACTIONS: {
                  block: {
                    type: "delete_channel",
                    fields: {
                      CHANNEL_ID: "{channel.id}",
                      REASON: "Ticket closed by {user.name}",
                    },
                  },
                },
              },
            },
          ],
        },
      };
    },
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
    build: (values) => {
      const blockedWords = fieldValue(values, "blockedWords", "free nitro, scam link");
      const alertChannelId = fieldValue(values, "alertChannelId", "123456789012345678");

      const blocks: TemplateBlockState[] = [
        {
          type: "slash_command",
          x: 40,
          y: 40,
          fields: { NAME: "setup-automod", DESCRIPTION: "Create keyword AutoMod filter" },
          inputs: {
            ACTIONS: {
              block: {
                type: "create_automod_rule",
                fields: {
                  NAME: "Scam Filter",
                  KEYWORDS: blockedWords,
                  CUSTOM_MESSAGE: "This phrase is blocked by server AutoMod.",
                  ALERT_CHANNEL_ID: alertChannelId,
                },
                next: {
                  block: {
                    type: "reply",
                    fields: {
                      CONTENT: "AutoMod keyword rule installed!",
                      EPHEMERAL: true,
                    },
                  },
                },
              },
            },
          },
        },
        {
          type: "automod_execution",
          x: 40,
          y: 280,
          fields: { RULE_ID: "" },
          inputs: {
            ACTIONS: {
              block: {
                type: "send_message",
                fields: {
                  CHANNEL_ID: alertChannelId,
                  CONTENT: "AutoMod rule {automod.rule_id} flagged {user}: {automod.keyword}",
                },
              },
            },
          },
        },
        {
          type: "slash_command",
          x: 40,
          y: 460,
          fields: { NAME: "vckick", DESCRIPTION: "Disconnect a member from voice" },
          inputs: {
            OPTIONS: {
              block: {
                type: "command_option",
                fields: {
                  NAME: "member",
                  KIND: "user",
                  DESCRIPTION: "Member to disconnect",
                  REQUIRED: true,
                },
              },
            },
            ACTIONS: {
              block: {
                type: "moderate_voice",
                fields: {
                  ACTION: "disconnect",
                  MEMBER_ID: "{option.member}",
                  CHANNEL_ID: "",
                  REASON: "Disconnected by {user.name}",
                },
                next: {
                  block: {
                    type: "reply",
                    fields: {
                      CONTENT: "Disconnected {option.member} from voice.",
                      EPHEMERAL: true,
                    },
                  },
                },
              },
            },
          },
        },
      ];

      return {
        blocks: {
          languageVersion: 0,
          blocks,
        },
      };
    },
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
    build: (values) => {
      const inviteChannelId = fieldValue(values, "inviteChannelId", "123456789012345678");
      const logChannelId = fieldValue(values, "logChannelId", "123456789012345679");

      const blocks: TemplateBlockState[] = [
        {
          type: "slash_command",
          x: 40,
          y: 40,
          fields: { NAME: "announce-event", DESCRIPTION: "Schedule a community event" },
          inputs: {
            OPTIONS: {
              block: {
                type: "command_option",
                fields: {
                  NAME: "title",
                  KIND: "string",
                  DESCRIPTION: "Event title",
                  REQUIRED: true,
                },
              },
            },
            ACTIONS: {
              block: {
                type: "create_scheduled_event",
                fields: {
                  NAME: "{option.title}",
                  LOCATION: "Discord Stage",
                  STARTS_IN_MINUTES: 60,
                  DURATION_MINUTES: 90,
                  DESCRIPTION: "Hosted by {user}",
                  REASON: "",
                },
                next: {
                  block: {
                    type: "create_invite",
                    fields: {
                      CHANNEL_ID: inviteChannelId,
                      MAX_AGE_SECONDS: 86400,
                      MAX_USES: 0,
                      TEMPORARY: false,
                      REASON: "",
                    },
                    next: {
                      block: {
                        type: "send_message",
                        fields: {
                          CHANNEL_ID: logChannelId,
                          CONTENT:
                            "New event **{option.title}** (ID `{created.event.id}`) — Join: {created.invite.url}",
                        },
                        next: {
                          block: {
                            type: "reply",
                            fields: {
                              CONTENT: "Event scheduled and invite posted!",
                              EPHEMERAL: true,
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        {
          type: "invite_delete",
          x: 40,
          y: 500,
          inputs: {
            ACTIONS: {
              block: {
                type: "send_message",
                fields: {
                  CHANNEL_ID: logChannelId,
                  CONTENT: "Invite `{invite.code}` in {channel} was deleted.",
                },
              },
            },
          },
        },
      ];

      return {
        blocks: {
          languageVersion: 0,
          blocks,
        },
      };
    },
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
    build: (values) => {
      const logChannelId = fieldValue(values, "logChannelId", "123456789012345678");
      const webhookId = fieldValue(values, "webhookId", "123456789012345688");
      const blocks: TemplateBlockState[] = [
        {
          type: "slash_command",
          x: 40,
          y: 40,
          fields: { NAME: "setup-audit-webhook", DESCRIPTION: "Create an audit relay webhook" },
          inputs: {
            ACTIONS: {
              block: {
                type: "create_webhook",
                fields: {
                  NAME: "Disblock Audit",
                  CHANNEL_ID: logChannelId,
                  REASON: "Audit relay setup",
                },
                next: {
                  block: {
                    type: "execute_webhook",
                    fields: {
                      WEBHOOK_ID: "{created.webhook.id}",
                      USERNAME: "Audit Relay",
                      AVATAR_URL: "",
                      CONTENT: "Webhook ready! ID: `{created.webhook.id}`",
                    },
                    next: {
                      block: {
                        type: "reply",
                        fields: {
                          CONTENT: "Created audit webhook `{created.webhook.id}`.",
                          EPHEMERAL: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        {
          type: "audit_log_entry_create",
          x: 40,
          y: 450,
          inputs: {
            ACTIONS: {
              block: {
                type: "execute_webhook",
                fields: {
                  WEBHOOK_ID: webhookId,
                  USERNAME: "Audit Log",
                  AVATAR_URL: "",
                  CONTENT: "",
                },
                inputs: {
                  EMBEDS: {
                    block: richEmbed({
                      title: "Audit Entry: {audit.action}",
                      description: "Target `{audit.target_id}` by {user}\nReason: {audit.reason}",
                      color: "#ef4444",
                    }),
                  },
                },
              },
            },
          },
        },
        {
          type: "webhooks_update",
          x: 40,
          y: 800,
          inputs: {
            ACTIONS: {
              block: {
                type: "send_message",
                fields: {
                  CHANNEL_ID: logChannelId,
                  CONTENT: "Webhooks were modified in {channel} (`{channel.id}`).",
                },
              },
            },
          },
        },
      ];

      return {
        blocks: {
          languageVersion: 0,
          blocks,
        },
      };
    },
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
    build: (values) => {
      const stageChannelId = fieldValue(values, "stageChannelId", "123456789012345678");
      const announceChannelId = fieldValue(values, "announceChannelId", "123456789012345679");
      const blocks: TemplateBlockState[] = [
        {
          type: "slash_command",
          x: 40,
          y: 40,
          fields: { NAME: "stage-start", DESCRIPTION: "Start a live Stage session" },
          inputs: {
            OPTIONS: {
              block: {
                type: "command_option",
                fields: {
                  NAME: "topic",
                  DESCRIPTION: "Topic for the Stage session",
                  KIND: "string",
                  REQUIRED: true,
                },
              },
            },
            ACTIONS: {
              block: {
                type: "trigger_typing",
                fields: { CHANNEL_ID: announceChannelId },
                next: {
                  block: {
                    type: "create_stage_instance",
                    fields: {
                      CHANNEL_ID: stageChannelId,
                      TOPIC: "{option.topic}",
                      REASON: "Stage started via /stage-start",
                    },
                    next: {
                      block: {
                        type: "update_channel",
                        fields: {
                          CHANNEL_ID: announceChannelId,
                          NAME: "",
                          TOPIC: "Live Stage: {option.topic}",
                          SLOWMODE_MODE: "set",
                          SLOWMODE_SECONDS: 5,
                          REASON: "Stage companion slowmode",
                        },
                        next: {
                          block: {
                            type: "reply",
                            fields: {
                              CONTENT: "Stage started: **{option.topic}**",
                              EPHEMERAL: true,
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        {
          type: "slash_command",
          x: 40,
          y: 510,
          fields: { NAME: "stage-end", DESCRIPTION: "End the active Stage session" },
          inputs: {
            ACTIONS: {
              block: {
                type: "delete_stage_instance",
                fields: {
                  CHANNEL_ID: stageChannelId,
                  REASON: "Stage ended via /stage-end",
                },
                next: {
                  block: {
                    type: "update_channel",
                    fields: {
                      CHANNEL_ID: announceChannelId,
                      NAME: "",
                      TOPIC: "General Stage Chat",
                      SLOWMODE_MODE: "set",
                      SLOWMODE_SECONDS: 0,
                      REASON: "Stage companion reset",
                    },
                    next: {
                      block: {
                        type: "reply",
                        fields: {
                          CONTENT: "Stage ended and slowmode reset.",
                          EPHEMERAL: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        {
          type: "stage_instance_event",
          x: 40,
          y: 860,
          fields: { KIND: "create" },
          inputs: {
            ACTIONS: {
              block: {
                type: "send_rich_message",
                fields: { CHANNEL_ID: announceChannelId, CONTENT: "", REPLY_TO: "" },
                inputs: {
                  EMBEDS: {
                    block: richEmbed({
                      title: "Live Stage Started",
                      description: "**{stage.topic}** is now live in {channel}!",
                      color: "#22c55e",
                    }),
                  },
                },
              },
            },
          },
        },
      ];

      return {
        blocks: {
          languageVersion: 0,
          blocks,
        },
      };
    },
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
    build: (values) => {
      const announceChannelId = fieldValue(values, "announceChannelId", "123456789012345678");
      const blocks: TemplateBlockState[] = [
        {
          type: "slash_command",
          x: 40,
          y: 40,
          fields: { NAME: "drop", DESCRIPTION: "Launch a timed giveaway drop" },
          inputs: {
            OPTIONS: {
              block: {
                type: "command_option",
                fields: {
                  NAME: "prize",
                  DESCRIPTION: "Prize name",
                  KIND: "string",
                  REQUIRED: true,
                },
              },
            },
            ACTIONS: {
              block: {
                type: "variable_set",
                fields: { SCOPE: "local", NAME: "clean_prize" },
                inputs: {
                  VALUE: {
                    block: {
                      type: "value_text_op",
                      fields: { OP: "uppercase" },
                      inputs: {
                        VALUE: {
                          block: {
                            type: "value_text_op",
                            fields: { OP: "trim" },
                            inputs: {
                              VALUE: { block: { type: "value_option", fields: { NAME: "prize" } } },
                            },
                          },
                        },
                      },
                    },
                  },
                },
                next: {
                  block: {
                    type: "variable_set",
                    fields: { SCOPE: "local", NAME: "rarity" },
                    inputs: {
                      VALUE: {
                        block: {
                          type: "value_random_choice",
                          fields: { ITEMS: "Legendary, Epic, Rare, Common" },
                        },
                      },
                    },
                    next: {
                      block: {
                        type: "variable_set",
                        fields: { SCOPE: "local", NAME: "ends_at" },
                        inputs: {
                          VALUE: {
                            block: {
                              type: "value_discord_timestamp",
                              fields: { STYLE: "relative" },
                              inputs: {
                                OFFSET: { block: { type: "value_number", fields: { NUM: 300 } } },
                              },
                            },
                          },
                        },
                        next: {
                          block: {
                            type: "send_rich_message",
                            fields: {
                              CHANNEL_ID: announceChannelId,
                              CONTENT:
                                "🎲 **{var:clean_prize}** drop! Tier: `{var:rarity}` — ends {var:ends_at} ||Bonus roll by {user}||",
                              REPLY_TO: "",
                            },
                            inputs: {
                              EMBEDS: {
                                block: richEmbed({
                                  title: "Drop Live: {var:clean_prize}",
                                  description:
                                    "> Rarity: **{var:rarity}**\nCloses {var:ends_at} in <#123456789012345678>",
                                  color: "#a855f7",
                                }),
                              },
                            },
                            next: {
                              block: {
                                type: "reply",
                                fields: {
                                  CONTENT: "Drop posted! Tier: `{var:rarity}` — ends {var:ends_at}",
                                  EPHEMERAL: true,
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        {
          type: "slash_command",
          x: 40,
          y: 620,
          fields: {
            NAME: "shout",
            DESCRIPTION: "Format text with replace, length, and prefix check",
          },
          inputs: {
            OPTIONS: {
              block: {
                type: "command_option",
                fields: {
                  NAME: "text",
                  DESCRIPTION: "Text to format",
                  KIND: "string",
                  REQUIRED: true,
                },
              },
            },
            ACTIONS: {
              block: {
                type: "variable_set",
                fields: { SCOPE: "local", NAME: "shouted" },
                inputs: {
                  VALUE: {
                    block: {
                      type: "value_text_replace",
                      inputs: {
                        TEXT: { block: { type: "value_option", fields: { NAME: "text" } } },
                        FROM: { block: { type: "value_text", fields: { TEXT: " " } } },
                        TO: { block: { type: "value_text", fields: { TEXT: " 👏 " } } },
                      },
                    },
                  },
                },
                next: {
                  block: {
                    type: "variable_set",
                    fields: { SCOPE: "local", NAME: "char_count" },
                    inputs: {
                      VALUE: {
                        block: {
                          type: "value_text_op",
                          fields: { OP: "length" },
                          inputs: {
                            VALUE: { block: { type: "value_option", fields: { NAME: "text" } } },
                          },
                        },
                      },
                    },
                    next: {
                      block: {
                        type: "logic_if",
                        inputs: {
                          CONDITION: {
                            block: {
                              type: "logic_compare",
                              fields: { OP: "starts_with" },
                              inputs: {
                                LEFT: {
                                  block: { type: "value_option", fields: { NAME: "text" } },
                                },
                                RIGHT: {
                                  block: { type: "value_text", fields: { TEXT: "urgent" } },
                                },
                              },
                            },
                          },
                          THEN: {
                            block: {
                              type: "reply",
                              fields: {
                                CONTENT: "🚨 **{var:shouted}** (`{var:char_count}` chars)",
                                EPHEMERAL: false,
                              },
                            },
                          },
                          ELSE: {
                            block: {
                              type: "reply",
                              fields: {
                                CONTENT: "📢 {var:shouted} (`{var:char_count}` chars)",
                                EPHEMERAL: false,
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      ];

      return {
        blocks: {
          languageVersion: 0,
          blocks,
        },
      };
    },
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
    build: () => {
      const blocks: TemplateBlockState[] = [
        {
          type: "slash_command",
          x: 40,
          y: 40,
          fields: { NAME: "checklist", DESCRIPTION: "Build a formatted checklist and slot list" },
          inputs: {
            OPTIONS: {
              block: {
                type: "command_option",
                fields: {
                  NAME: "items",
                  DESCRIPTION: "Comma-separated items (optional)",
                  KIND: "string",
                  REQUIRED: false,
                },
              },
            },
            ACTIONS: {
              block: {
                type: "variable_set",
                fields: { SCOPE: "local", NAME: "bullets" },
                inputs: { VALUE: { block: { type: "value_text", fields: { TEXT: "" } } } },
                next: {
                  block: {
                    type: "variable_set",
                    fields: { SCOPE: "local", NAME: "source_list" },
                    inputs: {
                      VALUE: {
                        block: {
                          type: "value_coalesce",
                          inputs: {
                            VALUE: { block: { type: "value_option", fields: { NAME: "items" } } },
                            FALLBACK: {
                              block: {
                                type: "value_text",
                                fields: { TEXT: "Design, Build, Ship" },
                              },
                            },
                          },
                        },
                      },
                    },
                    next: {
                      block: {
                        type: "flow_for_each",
                        fields: { SEPARATOR: ",", ITEM_VAR: "entry" },
                        inputs: {
                          LIST: {
                            block: {
                              type: "variable_get",
                              fields: { SCOPE: "local", NAME: "source_list" },
                            },
                          },
                          DO: {
                            block: {
                              type: "variable_set",
                              fields: { SCOPE: "local", NAME: "bullets" },
                              inputs: {
                                VALUE: {
                                  block: {
                                    type: "value_concat",
                                    inputs: {
                                      LEFT: {
                                        block: {
                                          type: "logic_ternary",
                                          inputs: {
                                            CONDITION: {
                                              block: {
                                                type: "logic_is_empty",
                                                inputs: {
                                                  VALUE: {
                                                    block: {
                                                      type: "variable_get",
                                                      fields: { SCOPE: "local", NAME: "bullets" },
                                                    },
                                                  },
                                                },
                                              },
                                            },
                                            WHEN_TRUE: {
                                              block: { type: "value_text", fields: { TEXT: "" } },
                                            },
                                            WHEN_FALSE: {
                                              block: {
                                                type: "value_concat",
                                                inputs: {
                                                  LEFT: {
                                                    block: {
                                                      type: "variable_get",
                                                      fields: { SCOPE: "local", NAME: "bullets" },
                                                    },
                                                  },
                                                  RIGHT: {
                                                    block: {
                                                      type: "value_text",
                                                      fields: { TEXT: "\n" },
                                                    },
                                                  },
                                                },
                                              },
                                            },
                                          },
                                        },
                                      },
                                      RIGHT: {
                                        block: {
                                          type: "value_concat",
                                          inputs: {
                                            LEFT: {
                                              block: { type: "value_text", fields: { TEXT: "• " } },
                                            },
                                            RIGHT: {
                                              block: {
                                                type: "variable_get",
                                                fields: { SCOPE: "local", NAME: "entry" },
                                              },
                                            },
                                          },
                                        },
                                      },
                                    },
                                  },
                                },
                              },
                            },
                          },
                        },
                        next: {
                          block: {
                            type: "variable_set",
                            fields: { SCOPE: "local", NAME: "slots" },
                            inputs: {
                              VALUE: { block: { type: "value_text", fields: { TEXT: "" } } },
                            },
                            next: {
                              block: {
                                type: "flow_repeat",
                                fields: { INDEX_VAR: "slot" },
                                inputs: {
                                  COUNT: { block: { type: "value_number", fields: { NUM: 5 } } },
                                  DO: {
                                    block: {
                                      type: "logic_if_elseif",
                                      inputs: {
                                        COND1: {
                                          block: {
                                            type: "logic_compare",
                                            fields: { OP: "equal" },
                                            inputs: {
                                              LEFT: {
                                                block: {
                                                  type: "variable_get",
                                                  fields: { SCOPE: "local", NAME: "slot" },
                                                },
                                              },
                                              RIGHT: {
                                                block: { type: "value_number", fields: { NUM: 2 } },
                                              },
                                            },
                                          },
                                        },
                                        THEN1: { block: { type: "flow_continue" } },
                                        COND2: {
                                          block: {
                                            type: "logic_compare",
                                            fields: { OP: "greater" },
                                            inputs: {
                                              LEFT: {
                                                block: {
                                                  type: "variable_get",
                                                  fields: { SCOPE: "local", NAME: "slot" },
                                                },
                                              },
                                              RIGHT: {
                                                block: { type: "value_number", fields: { NUM: 3 } },
                                              },
                                            },
                                          },
                                        },
                                        THEN2: { block: { type: "flow_break" } },
                                      },
                                      next: {
                                        block: {
                                          type: "variable_set",
                                          fields: { SCOPE: "local", NAME: "slots" },
                                          inputs: {
                                            VALUE: {
                                              block: {
                                                type: "value_concat",
                                                inputs: {
                                                  LEFT: {
                                                    block: {
                                                      type: "logic_ternary",
                                                      inputs: {
                                                        CONDITION: {
                                                          block: {
                                                            type: "logic_is_empty",
                                                            inputs: {
                                                              VALUE: {
                                                                block: {
                                                                  type: "variable_get",
                                                                  fields: {
                                                                    SCOPE: "local",
                                                                    NAME: "slots",
                                                                  },
                                                                },
                                                              },
                                                            },
                                                          },
                                                        },
                                                        WHEN_TRUE: {
                                                          block: {
                                                            type: "value_text",
                                                            fields: { TEXT: "" },
                                                          },
                                                        },
                                                        WHEN_FALSE: {
                                                          block: {
                                                            type: "value_concat",
                                                            inputs: {
                                                              LEFT: {
                                                                block: {
                                                                  type: "variable_get",
                                                                  fields: {
                                                                    SCOPE: "local",
                                                                    NAME: "slots",
                                                                  },
                                                                },
                                                              },
                                                              RIGHT: {
                                                                block: {
                                                                  type: "value_text",
                                                                  fields: { TEXT: ", " },
                                                                },
                                                              },
                                                            },
                                                          },
                                                        },
                                                      },
                                                    },
                                                  },
                                                  RIGHT: {
                                                    block: {
                                                      type: "variable_get",
                                                      fields: { SCOPE: "local", NAME: "slot" },
                                                    },
                                                  },
                                                },
                                              },
                                            },
                                          },
                                        },
                                      },
                                    },
                                  },
                                },
                                next: {
                                  block: {
                                    type: "reply",
                                    fields: {
                                      CONTENT:
                                        "**Checklist**\n{var:bullets}\n\nActive slots: `{var:slots}`",
                                      EPHEMERAL: false,
                                    },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        {
          type: "slash_command",
          x: 40,
          y: 780,
          fields: { NAME: "rank", DESCRIPTION: "Award bonus points and show your tiered rank" },
          inputs: {
            OPTIONS: {
              block: {
                type: "command_option",
                fields: {
                  NAME: "bonus",
                  DESCRIPTION: "Points to add (default 10)",
                  KIND: "number",
                  REQUIRED: false,
                },
              },
            },
            ACTIONS: {
              block: {
                type: "logic_if_only",
                inputs: {
                  CONDITION: {
                    block: {
                      type: "logic_not",
                      inputs: {
                        VALUE: {
                          block: {
                            type: "logic_var_exists",
                            fields: { SCOPE: "member", NAME: "points" },
                          },
                        },
                      },
                    },
                  },
                  THEN: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "member", NAME: "points" },
                      inputs: {
                        VALUE: { block: { type: "value_number", fields: { NUM: 0 } } },
                      },
                    },
                  },
                },
                next: {
                  block: {
                    type: "variable_change",
                    fields: { SCOPE: "member", NAME: "points" },
                    inputs: {
                      BY: {
                        block: {
                          type: "value_coalesce",
                          inputs: {
                            VALUE: { block: { type: "value_option", fields: { NAME: "bonus" } } },
                            FALLBACK: { block: { type: "value_number", fields: { NUM: 10 } } },
                          },
                        },
                      },
                    },
                    next: {
                      block: {
                        type: "logic_if_elseif",
                        inputs: {
                          COND1: {
                            block: {
                              type: "logic_compare",
                              fields: { OP: "greater_or_equal" },
                              inputs: {
                                LEFT: {
                                  block: {
                                    type: "variable_get",
                                    fields: { SCOPE: "member", NAME: "points" },
                                  },
                                },
                                RIGHT: { block: { type: "value_number", fields: { NUM: 100 } } },
                              },
                            },
                          },
                          THEN1: {
                            block: {
                              type: "variable_set",
                              fields: { SCOPE: "local", NAME: "rank" },
                              inputs: {
                                VALUE: { block: { type: "value_text", fields: { TEXT: "Gold" } } },
                              },
                            },
                          },
                          COND2: {
                            block: {
                              type: "logic_compare",
                              fields: { OP: "greater_or_equal" },
                              inputs: {
                                LEFT: {
                                  block: {
                                    type: "variable_get",
                                    fields: { SCOPE: "member", NAME: "points" },
                                  },
                                },
                                RIGHT: { block: { type: "value_number", fields: { NUM: 25 } } },
                              },
                            },
                          },
                          THEN2: {
                            block: {
                              type: "variable_set",
                              fields: { SCOPE: "local", NAME: "rank" },
                              inputs: {
                                VALUE: {
                                  block: { type: "value_text", fields: { TEXT: "Silver" } },
                                },
                              },
                            },
                          },
                          ELSE: {
                            block: {
                              type: "variable_set",
                              fields: { SCOPE: "local", NAME: "rank" },
                              inputs: {
                                VALUE: {
                                  block: { type: "value_text", fields: { TEXT: "Bronze" } },
                                },
                              },
                            },
                          },
                        },
                        next: {
                          block: {
                            type: "reply",
                            fields: {
                              CONTENT: "{user} is now **{var:rank}** (`{member:points}` pts)",
                              EPHEMERAL: false,
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      ];

      return {
        blocks: {
          languageVersion: 0,
          blocks,
        },
      };
    },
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
    build: () => {
      const blocks: TemplateBlockState[] = [
        {
          type: "slash_command",
          x: 40,
          y: 40,
          fields: { NAME: "daily", DESCRIPTION: "Claim a daily random item into your bag" },
          inputs: {
            ACTIONS: {
              block: {
                type: "flow_cooldown",
                fields: { SCOPE: "member", NAME: "daily" },
                inputs: {
                  SECONDS: { block: { type: "value_number", fields: { NUM: 60 } } },
                  ON_COOLDOWN: {
                    block: {
                      type: "reply",
                      fields: {
                        CONTENT:
                          "⏳ Already claimed! Come back {cooldown.until} (`{cooldown.remaining}s` left).",
                        EPHEMERAL: true,
                      },
                      next: { block: { type: "flow_stop" } },
                    },
                  },
                },
                next: {
                  block: {
                    type: "variable_set",
                    fields: { SCOPE: "local", NAME: "loot" },
                    inputs: {
                      VALUE: {
                        block: {
                          type: "value_random_choice",
                          fields: { ITEMS: "Ruby, Compass, Shield, Lantern" },
                        },
                      },
                    },
                    next: {
                      block: {
                        type: "variable_set",
                        fields: { SCOPE: "member", NAME: "inventory" },
                        inputs: {
                          VALUE: {
                            block: {
                              type: "value_list_append",
                              fields: { SEPARATOR: ",", UNIQUE: true },
                              inputs: {
                                LIST: {
                                  block: {
                                    type: "variable_get",
                                    fields: { SCOPE: "member", NAME: "inventory" },
                                  },
                                },
                                ITEM: {
                                  block: {
                                    type: "variable_get",
                                    fields: { SCOPE: "local", NAME: "loot" },
                                  },
                                },
                              },
                            },
                          },
                        },
                        next: {
                          block: {
                            type: "variable_set",
                            fields: { SCOPE: "local", NAME: "bag_count" },
                            inputs: {
                              VALUE: {
                                block: {
                                  type: "value_list_length",
                                  fields: { SEPARATOR: "," },
                                  inputs: {
                                    LIST: {
                                      block: {
                                        type: "variable_get",
                                        fields: { SCOPE: "member", NAME: "inventory" },
                                      },
                                    },
                                  },
                                },
                              },
                            },
                            next: {
                              block: {
                                type: "reply",
                                fields: {
                                  CONTENT:
                                    "🎒 Found **{var:loot}**! Bag (`{var:bag_count}` item(s)): `{member:inventory}`",
                                  EPHEMERAL: false,
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        {
          type: "slash_command",
          x: 40,
          y: 440,
          fields: { NAME: "use", DESCRIPTION: "Use an item from your inventory bag" },
          inputs: {
            OPTIONS: {
              block: {
                type: "command_option",
                fields: {
                  NAME: "item",
                  DESCRIPTION: "Item name to use",
                  KIND: "string",
                  REQUIRED: true,
                },
              },
            },
            ACTIONS: {
              block: {
                type: "logic_if",
                inputs: {
                  CONDITION: {
                    block: {
                      type: "logic_list_contains",
                      fields: { SEPARATOR: ",", CASE_SENSITIVE: false },
                      inputs: {
                        LIST: {
                          block: {
                            type: "variable_get",
                            fields: { SCOPE: "member", NAME: "inventory" },
                          },
                        },
                        ITEM: { block: { type: "value_option", fields: { NAME: "item" } } },
                      },
                    },
                  },
                  THEN: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "member", NAME: "inventory" },
                      inputs: {
                        VALUE: {
                          block: {
                            type: "value_list_remove",
                            fields: { SEPARATOR: ",", CASE_SENSITIVE: false },
                            inputs: {
                              LIST: {
                                block: {
                                  type: "variable_get",
                                  fields: { SCOPE: "member", NAME: "inventory" },
                                },
                              },
                              ITEM: { block: { type: "value_option", fields: { NAME: "item" } } },
                            },
                          },
                        },
                      },
                      next: {
                        block: {
                          type: "variable_set",
                          fields: { SCOPE: "local", NAME: "remaining_count" },
                          inputs: {
                            VALUE: {
                              block: {
                                type: "value_list_length",
                                fields: { SEPARATOR: "," },
                                inputs: {
                                  LIST: {
                                    block: {
                                      type: "variable_get",
                                      fields: { SCOPE: "member", NAME: "inventory" },
                                    },
                                  },
                                },
                              },
                            },
                          },
                          next: {
                            block: {
                              type: "reply",
                              fields: {
                                CONTENT:
                                  "✨ Used **{option.item}** (`{var:remaining_count}` item(s) left).",
                                EPHEMERAL: false,
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                  ELSE: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "local", NAME: "first_item" },
                      inputs: {
                        VALUE: {
                          block: {
                            type: "value_list_get",
                            fields: { SEPARATOR: "," },
                            inputs: {
                              LIST: {
                                block: {
                                  type: "variable_get",
                                  fields: { SCOPE: "member", NAME: "inventory" },
                                },
                              },
                              INDEX: { block: { type: "value_number", fields: { NUM: 1 } } },
                            },
                          },
                        },
                      },
                      next: {
                        block: {
                          type: "reply",
                          fields: {
                            CONTENT: "❌ Item not in bag. Next slot: `{var:first_item}`",
                            EPHEMERAL: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      ];

      return {
        blocks: {
          languageVersion: 0,
          blocks,
        },
      };
    },
  },
];

export { hasCustomWorkspaceBlocks } from "./catalog.ts";

function nextAppendY(workspace: Blockly.Workspace): number {
  const topBlocks = workspace.getTopBlocks(false);
  if (topBlocks.length === 0) {
    return 40;
  }
  let maxBottom = 0;
  for (const block of topBlocks) {
    if ("getBoundingRectangle" in block && typeof block.getBoundingRectangle === "function") {
      const bounds = block.getBoundingRectangle() as { bottom: number };
      maxBottom = Math.max(maxBottom, bounds.bottom);
    } else {
      const pos = block.getRelativeToSurfaceXY();
      maxBottom = Math.max(maxBottom, pos.y + 240);
    }
  }
  return Math.round(maxBottom + 60);
}

/** Insert a ready-made template into the workspace by adding to it or replacing it. */
export function insertTemplate(
  workspace: Blockly.Workspace,
  template: BotTemplate,
  values: Record<string, string>,
  mode: "append" | "replace",
): Blockly.Block | null {
  const state = template.build(values);
  if (mode === "replace") {
    Blockly.serialization.workspaces.load(state, workspace);
    return workspace.getTopBlocks(true)[0] ?? null;
  }

  const baseY = nextAppendY(workspace);
  const templateBlocks = state.blocks.blocks;
  const minY = Math.min(...templateBlocks.map((block) => block.y ?? 40));

  let firstInserted: Blockly.Block | null = null;
  Blockly.Events.setGroup(true);
  try {
    for (const block of templateBlocks) {
      const positioned: Blockly.serialization.blocks.State = {
        ...block,
        x: block.x ?? 40,
        y: (block.y ?? 40) - minY + baseY,
      };
      const created = Blockly.serialization.blocks.append(positioned, workspace, {
        recordUndo: true,
      });
      if (!firstInserted) {
        firstInserted = created;
      }
    }
  } finally {
    Blockly.Events.setGroup(false);
  }
  return firstInserted;
}
