import type * as Blockly from "blockly";
import type { BlockCategorySlug } from "../data/blockCategories.ts";
import { insertBlockState } from "./catalog.ts";

export interface BlockSnippet {
  id: string;
  title: string;
  category: BlockCategorySlug;
  colour: string;
  description: string;
  searchText: string;
  state: Blockly.serialization.blocks.State;
}

/** Sets who can use the channel the snippet just created, then goes on with `rest`. */
function channelAccess(
  targetKind: "role" | "member",
  targetId: string,
  preset: "allow_view_send" | "deny_view",
  rest: Pick<Blockly.serialization.blocks.State, "next">,
): { block: Blockly.serialization.blocks.State } {
  return {
    block: {
      type: "set_channel_permission",
      fields: {
        CHANNEL_ID: "{created.channel.id}",
        TARGET_KIND: targetKind,
        TARGET_ID: targetId,
        PRESET: preset,
      },
      ...rest,
    },
  };
}

export const BLOCK_SNIPPETS: readonly BlockSnippet[] = [
  {
    id: "staff_guard",
    title: "Staff role guard",
    category: "moderation",
    colour: "#cc3333",
    description: "Deny non-staff users with an ephemeral notice and stop execution.",
    searchText: "staff role guard permission check if not has_role stop ephemeral",
    state: {
      type: "logic_if",
      inputs: {
        CONDITION: {
          block: {
            type: "logic_not",
            inputs: {
              VALUE: {
                block: {
                  type: "has_role",
                  fields: { ROLE_ID: "222222222222222222" },
                },
              },
            },
          },
        },
        THEN: {
          block: {
            type: "reply",
            fields: {
              CONTENT: "Only staff members can run this action.",
              EPHEMERAL: true,
            },
            next: {
              block: { type: "flow_stop" },
            },
          },
        },
      },
    },
  },
  {
    id: "confirm_buttons",
    title: "Confirm / Cancel buttons",
    category: "components",
    colour: "#c25412",
    description: "Send an ephemeral confirmation prompt with Confirm and Cancel action buttons.",
    searchText: "confirm cancel buttons prompt reply_rich interaction",
    state: {
      type: "reply_rich",
      fields: { CONTENT: "Are you sure you want to continue?", EPHEMERAL: true },
      inputs: {
        COMPONENTS: {
          block: {
            type: "component_button",
            fields: {
              LABEL: "Confirm",
              STYLE: "success",
              ID: "confirm_action",
              EMOJI: "✅",
              DISABLED: false,
            },
            next: {
              block: {
                type: "component_button",
                fields: {
                  LABEL: "Cancel",
                  STYLE: "secondary",
                  ID: "cancel_action",
                  EMOJI: "✖️",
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
    id: "welcome_embed",
    title: "Styled embed card",
    category: "embeds",
    colour: "#2b63d9",
    description: "Send a rich welcome/announcement embed with two fields and timestamp.",
    searchText: "welcome announcement embed card fields timestamp send_rich_message",
    state: {
      type: "send_rich_message",
      fields: { CONTENT: "", CHANNEL_ID: "{channel.id}", REPLY_TO: "" },
      inputs: {
        EMBEDS: {
          block: {
            type: "embed",
            fields: {
              TITLE: "Welcome to the server!",
              DESCRIPTION: "Glad to have you here, {user}. Check the rules and pick your roles.",
              COLOR: "#5865F2",
              TIMESTAMP: true,
            },
            inputs: {
              PARTS: {
                block: {
                  type: "embed_field",
                  fields: { NAME: "Member", VALUE: "{user.name}", INLINE: true },
                  next: {
                    block: {
                      type: "embed_field",
                      fields: { NAME: "Channel", VALUE: "{channel}", INLINE: true },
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
    id: "member_xp",
    title: "Add member XP (+10)",
    category: "variables",
    colour: "#8b45c7",
    description: "Increment member:xp by 10 and reply with the updated total.",
    searchText: "member xp counter variable change add points reply",
    state: {
      type: "variable_change",
      fields: { SCOPE: "member", NAME: "xp" },
      inputs: {
        BY: { block: { type: "value_number", fields: { NUM: 10 } } },
      },
      next: {
        block: {
          type: "reply",
          fields: {
            CONTENT: "{user} earned +10 XP! Current XP: **{member:xp}**",
            EPHEMERAL: false,
          },
        },
      },
    },
  },
  {
    id: "ticket_channel",
    title: "Private ticket channel + intro",
    category: "channels-and-threads",
    colour: "#0f7f78",
    description:
      "Create a channel hidden from everyone but the user, your staff and the bot, and post a welcome message. Choose a role your bot has, then your staff role.",
    searchText: "ticket channel create_channel set_channel_permission created.channel",
    state: {
      type: "create_channel",
      fields: {
        KIND: "text",
        NAME: "ticket-{user.name}",
        CATEGORY_ID: "",
        TOPIC: "Support request for {user.name}",
        SLOWMODE_SECONDS: 0,
      },
      // The bot comes first: hiding the channel from @everyone hides it from the bot too. Its
      // role and the staff's are left empty, so that the editor asks for them.
      next: channelAccess("role", "", "allow_view_send", {
        // The ID of the @everyone role is the server's.
        next: channelAccess("role", "{server.id}", "deny_view", {
          next: channelAccess("member", "{user.id}", "allow_view_send", {
            next: channelAccess("role", "", "allow_view_send", {
              next: {
                block: {
                  type: "send_message",
                  fields: {
                    CHANNEL_ID: "{created.channel.id}",
                    CONTENT: "Welcome {user}! Staff will help you here shortly.",
                  },
                },
              },
            }),
          }),
        }),
      }),
    },
  },
  {
    id: "mod_audit_log",
    title: "Audit log embed notice",
    category: "moderation",
    colour: "#cc3333",
    description: "Post a structured amber audit-log embed summarizing actor and channel.",
    searchText: "audit mod log embed actor timestamp notice",
    state: {
      type: "send_rich_message",
      fields: { CONTENT: "", CHANNEL_ID: "{channel.id}", REPLY_TO: "" },
      inputs: {
        EMBEDS: {
          block: {
            type: "embed",
            fields: {
              TITLE: "Audit Event",
              DESCRIPTION: "Triggered by {user} (`{user.id}`) in {channel}.",
              COLOR: "#F59E0B",
              TIMESTAMP: true,
            },
          },
        },
      },
    },
  },
  {
    id: "repeat_countdown",
    title: "Repeat loop with continue guard",
    category: "flow",
    colour: "#b45309",
    description:
      "Iterate 4 times with index step, skipping step 2 via continue and formatting output.",
    searchText: "repeat loop index continue flow_repeat value_concat",
    state: {
      type: "variable_set",
      fields: { SCOPE: "local", NAME: "trail" },
      inputs: {
        VALUE: { block: { type: "value_text", fields: { TEXT: "" } } },
      },
      next: {
        block: {
          type: "flow_repeat",
          fields: { INDEX_VAR: "step" },
          inputs: {
            COUNT: { block: { type: "value_number", fields: { NUM: 4 } } },
            DO: {
              block: {
                type: "logic_if_only",
                inputs: {
                  CONDITION: {
                    block: {
                      type: "logic_compare",
                      fields: { OP: "equal" },
                      inputs: {
                        LEFT: {
                          block: { type: "variable_get", fields: { SCOPE: "local", NAME: "step" } },
                        },
                        RIGHT: { block: { type: "value_number", fields: { NUM: 2 } } },
                      },
                    },
                  },
                  THEN: { block: { type: "flow_continue" } },
                },
                next: {
                  block: {
                    type: "variable_set",
                    fields: { SCOPE: "local", NAME: "trail" },
                    inputs: {
                      VALUE: {
                        block: {
                          type: "value_concat",
                          inputs: {
                            LEFT: {
                              block: {
                                type: "variable_get",
                                fields: { SCOPE: "local", NAME: "trail" },
                              },
                            },
                            RIGHT: {
                              block: {
                                type: "value_concat",
                                inputs: {
                                  LEFT: { block: { type: "value_text", fields: { TEXT: " #" } } },
                                  RIGHT: {
                                    block: {
                                      type: "variable_get",
                                      fields: { SCOPE: "local", NAME: "step" },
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
          next: {
            block: {
              type: "reply",
              fields: { CONTENT: "Steps:{var:trail}", EPHEMERAL: false },
            },
          },
        },
      },
    },
  },
  {
    id: "for_each_checklist",
    title: "For-each comma list formatter",
    category: "flow",
    colour: "#b45309",
    description: "Split a list (with fallback default) into Markdown checklist bullets.",
    searchText: "for_each loop list split separator coalesce concat markdown checklist",
    state: {
      type: "variable_set",
      fields: { SCOPE: "local", NAME: "bullets" },
      inputs: {
        VALUE: { block: { type: "value_text", fields: { TEXT: "" } } },
      },
      next: {
        block: {
          type: "flow_for_each",
          fields: { SEPARATOR: ",", ITEM_VAR: "item" },
          inputs: {
            LIST: {
              block: {
                type: "value_coalesce",
                inputs: {
                  VALUE: { block: { type: "value_text", fields: { TEXT: "{option.items}" } } },
                  FALLBACK: {
                    block: { type: "value_text", fields: { TEXT: "Design, Build, Ship" } },
                  },
                },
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
                            type: "variable_get",
                            fields: { SCOPE: "local", NAME: "bullets" },
                          },
                        },
                        RIGHT: {
                          block: {
                            type: "value_concat",
                            inputs: {
                              LEFT: { block: { type: "value_text", fields: { TEXT: "\n• " } } },
                              RIGHT: {
                                block: {
                                  type: "variable_get",
                                  fields: { SCOPE: "local", NAME: "item" },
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
              type: "reply",
              fields: { CONTENT: "**Checklist**{var:bullets}", EPHEMERAL: false },
            },
          },
        },
      },
    },
  },
  {
    id: "tiered_else_if",
    title: "3-tier else-if rank check",
    category: "logic-and-state",
    colour: "#1873b8",
    description: "Branch across Gold, Silver, and Bronze tiers using else-if and var_exists.",
    searchText: "else if tiered rank branch points logic_if_elseif ternary var_exists",
    state: {
      type: "logic_if_elseif",
      inputs: {
        COND1: {
          block: {
            type: "logic_compare",
            fields: { OP: "greater_or_equal" },
            inputs: {
              LEFT: {
                block: { type: "variable_get", fields: { SCOPE: "member", NAME: "points" } },
              },
              RIGHT: { block: { type: "value_number", fields: { NUM: 100 } } },
            },
          },
        },
        THEN1: {
          block: {
            type: "variable_set",
            fields: { SCOPE: "local", NAME: "rank" },
            inputs: { VALUE: { block: { type: "value_text", fields: { TEXT: "Gold" } } } },
          },
        },
        COND2: {
          block: {
            type: "logic_compare",
            fields: { OP: "greater_or_equal" },
            inputs: {
              LEFT: {
                block: { type: "variable_get", fields: { SCOPE: "member", NAME: "points" } },
              },
              RIGHT: { block: { type: "value_number", fields: { NUM: 25 } } },
            },
          },
        },
        THEN2: {
          block: {
            type: "variable_set",
            fields: { SCOPE: "local", NAME: "rank" },
            inputs: { VALUE: { block: { type: "value_text", fields: { TEXT: "Silver" } } } },
          },
        },
        ELSE: {
          block: {
            type: "variable_set",
            fields: { SCOPE: "local", NAME: "rank" },
            inputs: { VALUE: { block: { type: "value_text", fields: { TEXT: "Bronze" } } } },
          },
        },
      },
      next: {
        block: {
          type: "reply",
          fields: { CONTENT: "{user} rank: **{var:rank}**", EPHEMERAL: false },
        },
      },
    },
  },
  {
    id: "cooldown_daily",
    title: "Member cooldown guard + feedback",
    category: "flow",
    colour: "#b45309",
    description:
      "Prevent spam by enforcing a 60s member cooldown and replying with live remaining countdown.",
    searchText: "cooldown rate limit anti spam daily member timer remaining until stop",
    state: {
      type: "flow_cooldown",
      fields: { SCOPE: "member", NAME: "daily" },
      inputs: {
        SECONDS: { block: { type: "value_number", fields: { NUM: 60 } } },
        ON_COOLDOWN: {
          block: {
            type: "reply",
            fields: {
              CONTENT: "⏳ Slow down! Available {cooldown.until} (`{cooldown.remaining}s` left).",
              EPHEMERAL: true,
            },
            next: { block: { type: "flow_stop" } },
          },
        },
      },
      next: {
        block: {
          type: "reply",
          fields: { CONTENT: "✅ Ready! Executed successfully.", EPHEMERAL: false },
        },
      },
    },
  },
];

/** Inserts a multi-block snippet into the workspace and auto-connects when possible. */
export function insertSnippet(
  workspace: Blockly.Workspace,
  snippet: BlockSnippet,
  targetBlock?: Blockly.Block | null,
): Blockly.Block {
  return insertBlockState(workspace, snippet.state, targetBlock);
}
