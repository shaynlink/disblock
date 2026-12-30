import {
  ROLE_MENU_DEFAULT_LABELS,
  TEMPLATE_CATALOG,
  type TemplateId,
  type TemplateInfo,
} from "./templateCatalog.ts";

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

/** A template with the blocks it adds, built from the values of its setup fields. */
export interface BotTemplate extends TemplateInfo {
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
 * Role-gated `/warn`, `/warnings`, `/unwarn`, `/mute` and `/kick` with a mod log, and with `autoMod`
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

  const memberOption = slashOption({
    name: "member",
    description: "Target member",
    kind: "user",
    required: true,
  });
  const warningCount: TemplateBlockState = {
    type: "warning_count",
    fields: { MEMBER_ID: "{option.member}" },
  };

  const modOptions = chain([
    memberOption,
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
      fields: { NAME: "warn", DESCRIPTION: "Warn a member, and time them out at the third" },
      inputs: {
        OPTIONS: { block: modOptions },
        ACTIONS: {
          block: modGuard(
            chain([
              {
                type: "warn_member",
                fields: { MEMBER_ID: "{option.member}", REASON: "{option.reason}" },
              },
              {
                type: "variable_set",
                fields: { SCOPE: "local", NAME: "warnings" },
                inputs: { VALUE: { block: warningCount } },
              },
              {
                type: "logic_if",
                inputs: {
                  CONDITION: {
                    block: {
                      type: "logic_compare",
                      fields: { OP: "greater_or_equal" },
                      inputs: { LEFT: { block: warningCount }, RIGHT: { block: numberValue(3) } },
                    },
                  },
                  THEN: {
                    block: {
                      type: "timeout_member",
                      fields: {
                        MEMBER_ID: "{option.member}",
                        MINUTES: 60,
                        REASON: "{var:warnings} warnings",
                      },
                    },
                  },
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
                        { name: "Warnings", value: "{var:warnings}", inline: true },
                        { name: "Reason", value: "{option.reason}", inline: false },
                      ],
                    }),
                  },
                },
              },
              {
                type: "reply",
                fields: {
                  CONTENT: "⚠️ Warned {option.member}. Warnings so far: {var:warnings}.",
                  EPHEMERAL: true,
                },
              },
              {
                type: "direct_message_member",
                fields: {
                  MEMBER_ID: "{option.member}",
                  CONTENT: "You received a warning: {option.reason}",
                },
              },
            ]),
          ),
        },
      },
    },
    {
      type: "slash_command",
      x: 900,
      y: 40,
      fields: { NAME: "warnings", DESCRIPTION: "Show the warnings of a member" },
      inputs: {
        OPTIONS: { block: memberOption },
        ACTIONS: {
          block: modGuard({
            type: "show_pages",
            fields: { TITLE: "Warnings", PER_PAGE: 10, EPHEMERAL: true },
            inputs: {
              LIST: {
                block: {
                  type: "warning_list",
                  fields: { MEMBER_ID: "{option.member}", FORMAT: "lines" },
                },
              },
            },
          }),
        },
      },
    },
    {
      type: "slash_command",
      x: 900,
      y: 820,
      fields: { NAME: "unwarn", DESCRIPTION: "Erase a warning from its number" },
      inputs: {
        OPTIONS: {
          block: chain([
            memberOption,
            slashOption({
              name: "number",
              description: "Number shown by /warnings",
              kind: "integer",
              required: true,
            }),
          ]),
        },
        ACTIONS: {
          block: modGuard(
            chain([
              {
                type: "remove_warning",
                fields: { MEMBER_ID: "{option.member}" },
                inputs: {
                  NUMBER: { block: { type: "value_option", fields: { NAME: "number" } } },
                },
              },
              {
                type: "reply",
                fields: {
                  CONTENT: "Erased warning {option.number} of {option.member}.",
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
      y: 2080,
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
      x: 900,
      y: 2080,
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
      y: 3700,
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

const TEMPLATE_BUILDS: Record<TemplateId, BotTemplate["build"]> = {
  welcome(values) {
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
                            "Glad to have you here, {user}. You are new member #{server:member_joins}.",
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
  verification_gate(values): WorkspaceState {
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
  levels(values) {
    return levelsWorkspace(fieldValue(values, "channelId"));
  },
  command_levels() {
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
  reaction_roles(values) {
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
            fields: {
              NAME: "roles-panel",
              DESCRIPTION: "Post the reaction roles panel",
              PERMISSION: "MANAGE_ROLES",
            },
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
  role_menu(values) {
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
  moderation(values) {
    return moderationWorkspace(values, true);
  },
  moderation_commands(values) {
    return moderationWorkspace(values, false);
  },
  tickets(values) {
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
  dynamic_tickets: (values) => {
    const categoryId = fieldValue(values, "categoryId", "");
    const staffRoleId = fieldValue(values, "staffRoleId", "123456789012345679");
    const botRoleId = fieldValue(values, "botRoleId");

    const ticketAccess = (
      targetKind: "role" | "member",
      targetId: string,
      preset: "allow_view_send" | "deny_view",
    ): TemplateBlockState => ({
      type: "set_channel_permission",
      fields: {
        CHANNEL_ID: "{created.channel.id}",
        TARGET_KIND: targetKind,
        TARGET_ID: targetId,
        PRESET: preset,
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
            fields: { NAME: "ticket", DESCRIPTION: "Create a private support ticket channel" },
            inputs: {
              ACTIONS: {
                block: chain([
                  {
                    type: "create_channel",
                    fields: {
                      KIND: "text",
                      NAME: "ticket-{user.name}",
                      CATEGORY_ID: categoryId,
                      TOPIC: "Support ticket for {user}",
                      SLOWMODE_SECONDS: 5,
                    },
                  },
                  // The bot comes first: hiding the channel from @everyone hides it from the bot too.
                  ticketAccess("role", botRoleId, "allow_view_send"),
                  // The ID of the @everyone role is the server's.
                  ticketAccess("role", "{server.id}", "deny_view"),
                  ticketAccess("member", "{user.id}", "allow_view_send"),
                  ticketAccess("role", staffRoleId, "allow_view_send"),
                  {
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
                  },
                  {
                    type: "reply",
                    fields: {
                      CONTENT: "Created {created.channel} for you!",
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
  disblock_faq: (values) => {
    const docsUrl = fieldValue(values, "docsUrl", "https://disblock.org/docs/getting-started");
    const docsUrlFr = fieldValue(
      values,
      "docsUrlFr",
      "https://disblock.org/fr/docs/getting-started",
    );
    const statusUrl = fieldValue(values, "statusUrl", "https://disblock.betteruptime.com/");
    const reportChannelId = fieldValue(values, "reportChannelId");
    return {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            x: 40,
            y: 40,
            fields: {
              NAME: "help",
              DESCRIPTION: "Find Disblock help and the community support channels",
            },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply",
                  fields: {
                    CONTENT: `Need help with Disblock? Start with the docs: English ${docsUrl} · Français ${docsUrlFr}\nCheck service health: ${statusUrl}\nTo report a bug, use <#${reportChannelId}> or run /report.`,
                    EPHEMERAL: true,
                  },
                },
              },
            },
          },
          {
            type: "slash_command",
            x: 40,
            y: 250,
            fields: {
              NAME: "docs",
              DESCRIPTION: "Open the Disblock documentation in English or French",
            },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply",
                  fields: {
                    CONTENT: `Documentation: English ${docsUrl} · Français ${docsUrlFr}`,
                    EPHEMERAL: true,
                  },
                },
              },
            },
          },
          {
            type: "slash_command",
            x: 40,
            y: 460,
            fields: { NAME: "status", DESCRIPTION: "Check the current Disblock service status" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply",
                  fields: { CONTENT: `Disblock status: ${statusUrl}`, EPHEMERAL: true },
                },
              },
            },
          },
          {
            type: "slash_command",
            x: 40,
            y: 670,
            fields: {
              NAME: "report",
              DESCRIPTION: "Find the channel for bug reports and product feedback",
            },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply",
                  fields: {
                    CONTENT: `Please post the details in <#${reportChannelId}>. Include what you expected, what happened, and a screenshot or link when possible.`,
                    EPHEMERAL: true,
                  },
                },
              },
            },
          },
        ],
      },
    };
  },
  automod_shield: (values) => {
    const blockedWords = fieldValue(values, "blockedWords", "free nitro, scam link");
    const alertChannelId = fieldValue(values, "alertChannelId", "123456789012345678");

    const blocks: TemplateBlockState[] = [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "setup-automod",
          DESCRIPTION: "Create keyword AutoMod filter",
          PERMISSION: "MANAGE_GUILD",
        },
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
        fields: {
          NAME: "vckick",
          DESCRIPTION: "Disconnect a member from voice",
          PERMISSION: "MODERATE_MEMBERS",
        },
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
  event_invites: (values) => {
    const inviteChannelId = fieldValue(values, "inviteChannelId", "123456789012345678");
    const logChannelId = fieldValue(values, "logChannelId", "123456789012345679");

    const blocks: TemplateBlockState[] = [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "announce-event",
          DESCRIPTION: "Schedule a community event",
          PERMISSION: "MANAGE_GUILD",
        },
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
  webhook_audit_relay: (values) => {
    const logChannelId = fieldValue(values, "logChannelId", "123456789012345678");
    const webhookId = fieldValue(values, "webhookId", "123456789012345688");
    const blocks: TemplateBlockState[] = [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "setup-audit-webhook",
          DESCRIPTION: "Create an audit relay webhook",
          PERMISSION: "MANAGE_GUILD",
        },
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
  stage_host_manager: (values) => {
    const stageChannelId = fieldValue(values, "stageChannelId", "123456789012345678");
    const announceChannelId = fieldValue(values, "announceChannelId", "123456789012345679");
    const blocks: TemplateBlockState[] = [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "stage-start",
          DESCRIPTION: "Start a live Stage session",
          PERMISSION: "MANAGE_CHANNELS",
        },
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
        fields: {
          NAME: "stage-end",
          DESCRIPTION: "End the active Stage session",
          PERMISSION: "MANAGE_CHANNELS",
        },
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
  smart_drop_formatter: (values) => {
    const announceChannelId = fieldValue(values, "announceChannelId", "123456789012345678");
    const blocks: TemplateBlockState[] = [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "drop",
          DESCRIPTION: "Launch a timed giveaway drop",
          PERMISSION: "MANAGE_GUILD",
        },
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
                                description: `> Rarity: **{var:rarity}**\nCloses {var:ends_at} in <#${announceChannelId}>`,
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
  logic_flow_toolkit: () => {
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
  daily_bag_quest: () => {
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
  temporary_voice: (values) => ({
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: "voice_join",
          x: 40,
          y: 40,
          fields: { CHANNEL_ID: fieldValue(values, "lobbyChannelId") },
          inputs: {
            ACTIONS: {
              block: chain([
                {
                  type: "create_temporary_voice",
                  fields: {
                    NAME: "🔊 {user.name}",
                    CATEGORY_ID: fieldValue(values, "categoryId"),
                    USER_LIMIT: 0,
                  },
                },
                {
                  type: "send_message",
                  fields: {
                    CHANNEL_ID: "{created.channel.id}",
                    CONTENT:
                      "{user}, this voice channel is yours. It is deleted when the last person leaves.",
                    REPLY_TO: "",
                  },
                },
              ]),
            },
          },
        },
      ],
    },
  }),
};

export const BOT_TEMPLATES: BotTemplate[] = TEMPLATE_CATALOG.map((info) => ({
  ...info,
  build: TEMPLATE_BUILDS[info.id],
}));
