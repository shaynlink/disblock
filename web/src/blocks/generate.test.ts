import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { StepRef } from "../types.ts";
import { registerBlocks, sanitizeName, sanitizeVariable, starterWorkspace } from "./blocks.ts";
import {
  GenerateError,
  findMissingIntents,
  generateProgram,
  generateProgramWithMap,
  resolveErrorBlockId,
} from "./generate.ts";

beforeAll(() => {
  registerBlocks();
});

function workspaceFrom(state: object): Blockly.Workspace {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(state, workspace);
  return workspace;
}

describe("generateProgram", () => {
  it("turns the starter workspace into a /ping command", () => {
    expect(generateProgram(workspaceFrom(starterWorkspace("en")))).toEqual({
      handlers: [
        {
          trigger: {
            type: "slash_command",
            name: "ping",
            description: "Check that the bot is alive",
            options: [],
          },
          actions: [{ type: "reply", content: "Pong! 🏓", ephemeral: false }],
        },
      ],
    });
  });

  it("writes where a subcommand's command is available", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_subcommand",
            fields: {
              COMMAND: "admin",
              GROUP: "",
              SUBCOMMAND: "warn",
              DESCRIPTION: "Warn",
              CONTEXTS: "guild_bot_dm",
              INSTALLATION: "guild_install_user_install",
              NSFW: true,
            },
            inputs: { ACTIONS: { block: { type: "reply", fields: { CONTENT: "ok" } } } },
          },
        ],
      },
    });
    expect(generateProgram(workspace).handlers[0]?.trigger).toEqual({
      type: "slash_subcommand",
      command: "admin",
      subcommand: "warn",
      description: "Warn",
      options: [],
      contexts: ["guild", "bot_dm"],
      integration_types: ["guild_install", "user_install"],
      nsfw: true,
    });
  });

  it("keeps editor comments and regions in the saved workspace but out of the runtime program", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            fields: { NAME: "organize", DESCRIPTION: "Organized" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "editor_comment",
                  fields: { TEXT: "Runs before the response" },
                  next: {
                    block: {
                      type: "editor_region",
                      fields: { NAME: "Response" },
                      inputs: {
                        ACTIONS: {
                          block: {
                            type: "reply",
                            fields: { CONTENT: "Ready", EPHEMERAL: false },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      { type: "reply", content: "Ready", ephemeral: false },
    ]);
  });

  it("reads options, stacked actions and every trigger, top to bottom", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "message_contains",
            x: 0,
            y: 300,
            fields: { PATTERN: "gg", CASE_SENSITIVE: true },
            inputs: { ACTIONS: { block: { type: "react", fields: { EMOJI: "🎉" } } } },
          },
          {
            type: "slash_command",
            x: 0,
            y: 0,
            fields: { NAME: "greet", DESCRIPTION: "Greet someone" },
            inputs: {
              OPTIONS: {
                block: {
                  type: "command_option",
                  fields: { NAME: "who", KIND: "user", REQUIRED: true, DESCRIPTION: "Who" },
                },
              },
              ACTIONS: {
                block: {
                  type: "reply",
                  fields: { CONTENT: "Hi {option.who}", EPHEMERAL: true },
                  next: {
                    block: { type: "add_role", fields: { ROLE_ID: " 123456789012345678 " } },
                  },
                },
              },
            },
          },
          { type: "member_join", x: 0, y: 600 },
          { type: "reply", x: 400, y: 0, fields: { CONTENT: "orphan" } },
        ],
      },
    });

    expect(generateProgram(workspace).handlers).toEqual([
      {
        trigger: {
          type: "slash_command",
          name: "greet",
          description: "Greet someone",
          options: [{ name: "who", description: "Who", kind: "user", required: true }],
        },
        actions: [
          { type: "reply", content: "Hi {option.who}", ephemeral: true },
          { type: "add_role", role_id: "123456789012345678" },
        ],
      },
      {
        trigger: { type: "message_contains", pattern: "gg", case_sensitive: true },
        actions: [{ type: "react", emoji: "🎉" }],
      },
      { trigger: { type: "member_join" }, actions: [] },
    ]);
  });

  it("reads every Discord slash-command option kind", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            fields: { NAME: "configure", DESCRIPTION: "Configure the bot" },
            inputs: {
              OPTIONS: {
                block: {
                  type: "command_option",
                  fields: {
                    NAME: "decimal",
                    KIND: "number",
                    REQUIRED: true,
                    DESCRIPTION: "A decimal",
                    MIN_VALUE: "-1.5",
                    MAX_VALUE: "3.5",
                  },
                  next: {
                    block: {
                      type: "command_option",
                      fields: {
                        NAME: "channel",
                        KIND: "channel",
                        REQUIRED: false,
                        DESCRIPTION: "A channel",
                        CHANNEL_TYPES: "text, forum",
                      },
                      next: {
                        block: {
                          type: "command_option",
                          fields: {
                            NAME: "role",
                            KIND: "role",
                            REQUIRED: false,
                            DESCRIPTION: "A role",
                          },
                          next: {
                            block: {
                              type: "command_option",
                              fields: {
                                NAME: "mention",
                                KIND: "mentionable",
                                REQUIRED: false,
                                DESCRIPTION: "A member or role",
                              },
                              next: {
                                block: {
                                  type: "command_option",
                                  fields: {
                                    NAME: "file",
                                    KIND: "attachment",
                                    REQUIRED: false,
                                    DESCRIPTION: "A file",
                                    FILE_TYPES: "image, .pdf",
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
        ],
      },
    });

    const trigger = generateProgram(workspace).handlers[0]?.trigger;
    if (!trigger || trigger.type !== "slash_command") {
      throw new Error("expected a slash command");
    }
    expect(trigger.options.map((option) => option.kind)).toEqual([
      "number",
      "channel",
      "role",
      "mentionable",
      "attachment",
    ]);
    expect(trigger.options[0]).toMatchObject({ min_value: "-1.5", max_value: "3.5" });
    expect(trigger.options[1]).toMatchObject({ channel_types: ["text", "forum"] });
    expect(trigger.options[4]).toMatchObject({ file_types: ["image", ".pdf"] });
  });

  it("reads every Discord scheduled-event trigger", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "guild_scheduled_event",
            fields: { KIND: "user_add" },
            inputs: { ACTIONS: { block: { type: "flow_stop" } } },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.trigger).toEqual({
      type: "guild_scheduled_event",
      kind: "user_add",
    });
  });

  it("generates moderation actions with a member template", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "message_contains",
            fields: { PATTERN: "spam", CASE_SENSITIVE: false },
            inputs: {
              ACTIONS: {
                block: {
                  type: "timeout_member",
                  fields: { MEMBER_ID: "{user.id}", MINUTES: 5, REASON: "Spam" },
                  next: {
                    block: {
                      type: "delete_triggering_message",
                      next: {
                        block: {
                          type: "direct_message_member",
                          fields: {
                            MEMBER_ID: "{user.id}",
                            CONTENT: "Please do not spam.",
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      { type: "timeout", member_id: "{user.id}", seconds: 300, reason: "Spam" },
      { type: "delete_message" },
      {
        type: "direct_message",
        member_id: "{user.id}",
        content: "Please do not spam.",
      },
    ]);
  });

  it("generates custom event triggers, payloads, and emit actions", () => {
    const program = generateProgram(
      workspaceFrom({
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "custom_event",
              x: 0,
              y: 0,
              fields: { NAME: "member_verified" },
              inputs: {
                ACTIONS: {
                  block: {
                    type: "variable_set",
                    fields: { SCOPE: "local", NAME: "rank" },
                    inputs: {
                      VALUE: {
                        block: {
                          type: "value_custom_event_payload",
                          inputs: {
                            PATH: {
                              block: { type: "value_text", fields: { TEXT: "profile.rank" } },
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
              x: 0,
              y: 180,
              fields: { NAME: "verify", DESCRIPTION: "Verify a member" },
              inputs: {
                ACTIONS: {
                  block: {
                    type: "emit_custom_event",
                    fields: { NAME: "member_verified" },
                    inputs: { PAYLOAD: { block: { type: "value_empty_object" } } },
                  },
                },
              },
            },
          ],
        },
      }),
    );

    expect(program.handlers).toEqual([
      {
        trigger: { type: "custom_event", name: "member_verified" },
        actions: [
          {
            type: "set_variable",
            scope: "local",
            name: "rank",
            value: { type: "custom_event_payload", path: { type: "text", value: "profile.rank" } },
          },
        ],
      },
      {
        trigger: {
          type: "slash_command",
          name: "verify",
          description: "Verify a member",
          options: [],
        },
        actions: [
          { type: "emit_custom_event", name: "member_verified", payload: { type: "empty_object" } },
        ],
      },
    ]);
  });

  it("generates a one-shot Unix timestamp trigger", () => {
    const program = generateProgram(
      workspaceFrom({
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "at_time",
              fields: { TIMESTAMP: 1_800_000_000 },
              inputs: { ACTIONS: { block: { type: "flow_stop" } } },
            },
          ],
        },
      }),
    );
    expect(program.handlers).toEqual([
      {
        trigger: { type: "at_time", timestamp: 1_800_000_000 },
        actions: [{ type: "stop" }],
      },
    ]);
  });

  it("generates atomic storage, mutex, and sorted score blocks", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            fields: { NAME: "rank", DESCRIPTION: "Rank" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "storage_transaction",
                  inputs: {
                    ACTIONS: {
                      block: {
                        type: "score_change",
                        fields: { SCOPE: "guild", NAME: "xp" },
                        inputs: {
                          PARTICIPANT: { block: { type: "value_text", fields: { TEXT: "alice" } } },
                          BY: { block: { type: "value_number", fields: { NUM: 5 } } },
                        },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "mutex_acquire",
                      fields: { SCOPE: "guild", NAME: "counting", RESULT_VAR: "token" },
                      inputs: { TTL: { block: { type: "value_number", fields: { NUM: 30 } } } },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "transaction",
        actions: [
          {
            type: "change_score",
            scope: "guild",
            name: "xp",
            participant: { type: "text", value: "alice" },
            by: { type: "number", value: 5 },
          },
        ],
      },
      {
        type: "acquire_mutex",
        scope: "guild",
        name: "counting",
        ttl_seconds: { type: "number", value: 30 },
        result_var: "token",
      },
    ]);
  });
});

describe("sanitizeName", () => {
  it("keeps names Discord accepts", () => {
    expect(sanitizeName("Say Hello!")).toBe("say-hello");
    expect(sanitizeName("x".repeat(40))).toHaveLength(32);
  });
});

describe("logic and variables", () => {
  it("builds conditions, saved variables and flow steps", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "message_contains",
            fields: { PATTERN: "gg", CASE_SENSITIVE: false },
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_change",
                  fields: { SCOPE: "member", NAME: "XP Points" },
                  inputs: {
                    BY: {
                      block: {
                        type: "value_random",
                        inputs: {
                          MIN: { block: { type: "value_number", fields: { NUM: 5 } } },
                          // Blockly rounds number fields to whole numbers.
                          MAX: { block: { type: "value_number", fields: { NUM: 10.7 } } },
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
                            fields: { OP: "greater_or_equal" },
                            inputs: {
                              LEFT: {
                                block: {
                                  type: "variable_get",
                                  fields: { SCOPE: "member", NAME: "xp_points" },
                                },
                              },
                              RIGHT: { block: { type: "value_number", fields: { NUM: 100 } } },
                            },
                          },
                        },
                        THEN: {
                          block: {
                            type: "reply",
                            fields: { CONTENT: "Level up! {member:xp_points}" },
                            next: { block: { type: "flow_stop" } },
                          },
                        },
                        ELSE: { block: { type: "flow_wait", fields: { SECONDS: 3 } } },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "change_variable",
        scope: "member",
        name: "xp_points",
        by: {
          type: "random",
          min: { type: "number", value: 5 },
          max: { type: "decimal", value: "10.7" },
        },
      },
      {
        type: "if",
        condition: {
          type: "compare",
          op: "greater_or_equal",
          left: { type: "variable", scope: "member", name: "xp_points" },
          right: { type: "number", value: 100 },
        },
        then: [
          { type: "reply", content: "Level up! {member:xp_points}", ephemeral: false },
          { type: "stop" },
        ],
        else: [{ type: "wait", seconds: 3 }],
      },
    ]);
  });

  it("points at a block with an empty slot", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: { ACTIONS: { block: { type: "logic_if", id: "incomplete" } } },
          },
        ],
      },
    });

    expect(() => generateProgram(workspace)).toThrow(GenerateError);
    try {
      generateProgram(workspace);
    } catch (error) {
      expect(error instanceof GenerateError && error.blockId).toBe("incomplete");
    }
  });
});

describe("sanitizeVariable", () => {
  it("keeps names the server accepts", () => {
    expect(sanitizeVariable("XP Points-2")).toBe("xp_points_2");
  });

  it("keeps the base letter of accented letters and splits words at apostrophes", () => {
    expect(sanitizeVariable("Pièces d'or")).toBe("pieces_d_or");
    expect(sanitizeVariable("Œuvre ÉTÉ’s")).toBe("oeuvre_ete_s");
  });
});

describe("rich messages and on-click triggers", () => {
  it("generates embeds, grouped button rows, select menus and component triggers", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            x: 0,
            y: 0,
            fields: { NAME: "panel", DESCRIPTION: "Open panel" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply_rich",
                  fields: { CONTENT: "", EPHEMERAL: false },
                  inputs: {
                    EMBEDS: {
                      block: {
                        type: "embed",
                        fields: {
                          TITLE: "Roles",
                          DESCRIPTION: "Pick yours",
                          COLOR: " #5865F2 ",
                          TIMESTAMP: true,
                        },
                        inputs: {
                          PARTS: {
                            block: {
                              type: "embed_field",
                              fields: { NAME: "Count", VALUE: "{server:count}", INLINE: true },
                              next: {
                                block: {
                                  type: "embed_footer",
                                  fields: { TEXT: "Disblock", ICON_URL: "" },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                    COMPONENTS: {
                      block: {
                        type: "component_button",
                        fields: {
                          LABEL: "Accept",
                          STYLE: "success",
                          ID: " accept ",
                          EMOJI: "✅",
                          DISABLED: false,
                        },
                        next: {
                          block: {
                            type: "component_link_button",
                            fields: {
                              LABEL: "Docs",
                              URL: "https://example.com",
                              EMOJI: "",
                              DISABLED: false,
                            },
                            next: {
                              block: {
                                type: "component_new_row",
                                next: {
                                  block: {
                                    type: "component_button",
                                    fields: {
                                      LABEL: "Reset",
                                      STYLE: "danger",
                                      ID: "reset",
                                      EMOJI: "",
                                      DISABLED: true,
                                    },
                                    next: {
                                      block: {
                                        type: "component_select_menu",
                                        fields: {
                                          ID: "color",
                                          PLACEHOLDER: "Pick one",
                                          MIN: 1,
                                          MAX: 1,
                                          DISABLED: false,
                                        },
                                        inputs: {
                                          OPTIONS: {
                                            block: {
                                              type: "select_option",
                                              fields: {
                                                LABEL: "Red",
                                                VALUE: "red",
                                                DESCRIPTION: "Crimson",
                                                EMOJI: "🔴",
                                                DEFAULT: true,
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
                },
              },
            },
          },
          {
            type: "button_click",
            x: 0,
            y: 300,
            fields: { ID: " accept " },
            inputs: {
              ACTIONS: {
                block: {
                  type: "update_message",
                  fields: { CONTENT: "Done by {user}" },
                },
              },
            },
          },
          {
            type: "select_menu_trigger",
            x: 0,
            y: 500,
            fields: { ID: "color" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "member", NAME: "color" },
                  inputs: { VALUE: { block: { type: "value_selected" } } },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers).toEqual([
      {
        trigger: { type: "slash_command", name: "panel", description: "Open panel", options: [] },
        actions: [
          {
            type: "reply",
            content: "",
            ephemeral: false,
            embeds: [
              {
                title: "Roles",
                description: "Pick yours",
                color: "#5865F2",
                footer: { text: "Disblock" },
                fields: [{ name: "Count", value: "{server:count}", inline: true }],
                timestamp: true,
              },
            ],
            components: [
              {
                type: "buttons",
                buttons: [
                  {
                    type: "action",
                    id: "accept",
                    label: "Accept",
                    emoji: "✅",
                    style: "success",
                    disabled: false,
                  },
                  {
                    type: "link",
                    url: "https://example.com",
                    label: "Docs",
                    disabled: false,
                  },
                ],
              },
              {
                type: "buttons",
                buttons: [
                  {
                    type: "action",
                    id: "reset",
                    label: "Reset",
                    style: "danger",
                    disabled: true,
                  },
                ],
              },
              {
                type: "select_menu",
                id: "color",
                placeholder: "Pick one",
                min_values: 1,
                max_values: 1,
                disabled: false,
                options: [
                  {
                    label: "Red",
                    value: "red",
                    description: "Crimson",
                    emoji: "🔴",
                    default: true,
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        trigger: { type: "button_click", id: "accept" },
        actions: [{ type: "update_message", content: "Done by {user}" }],
      },
      {
        trigger: { type: "select_menu", id: "color" },
        actions: [
          {
            type: "set_variable",
            scope: "member",
            name: "color",
            value: { type: "selected" },
          },
        ],
      },
    ]);
  });

  it("points at duplicate embed parts", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "button_click",
            fields: { ID: "go" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply_rich",
                  inputs: {
                    EMBEDS: {
                      block: {
                        type: "embed",
                        inputs: {
                          PARTS: {
                            block: {
                              type: "embed_footer",
                              fields: { TEXT: "One" },
                              next: {
                                block: {
                                  type: "embed_footer",
                                  id: "dup_footer",
                                  fields: { TEXT: "Two" },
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
        ],
      },
    });

    expect(() => generateProgram(workspace)).toThrow(GenerateError);
    try {
      generateProgram(workspace);
    } catch (error) {
      expect(error instanceof GenerateError && error.blockId).toBe("dup_footer");
    }
  });
});

describe("editor validation mapping and intents", () => {
  it("resolves nested server error locations back to the exact block ID", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            id: "trig_cmd",
            x: 0,
            y: 0,
            fields: { NAME: "test", DESCRIPTION: "Test" },
            inputs: {
              OPTIONS: {
                block: {
                  type: "command_option",
                  id: "opt_0",
                  fields: { NAME: "a", KIND: "string", REQUIRED: false, DESCRIPTION: "A" },
                  next: {
                    block: {
                      type: "command_option",
                      id: "opt_1",
                      fields: { NAME: "b", KIND: "string", REQUIRED: true, DESCRIPTION: "B" },
                    },
                  },
                },
              },
              ACTIONS: {
                block: {
                  type: "logic_if",
                  id: "if_outer",
                  inputs: {
                    CONDITION: {
                      block: {
                        type: "logic_operation",
                        id: "and_node",
                        fields: { OP: "and" },
                        inputs: {
                          LEFT: { block: { type: "logic_boolean", fields: { VALUE: "true" } } },
                          RIGHT: {
                            block: {
                              type: "has_role",
                              id: "bad_role",
                              fields: { ROLE_ID: "bad" },
                            },
                          },
                        },
                      },
                    },
                    THEN: {
                      block: {
                        type: "reply_rich",
                        id: "rich_reply",
                        inputs: {
                          EMBEDS: {
                            block: {
                              type: "embed",
                              id: "embed_0",
                              inputs: {
                                PARTS: {
                                  block: {
                                    type: "embed_field",
                                    id: "field_0",
                                    fields: { NAME: "A", VALUE: "B" },
                                    next: {
                                      block: {
                                        type: "embed_field",
                                        id: "field_1",
                                        fields: { NAME: "", VALUE: "X" },
                                      },
                                    },
                                  },
                                },
                              },
                            },
                          },
                          COMPONENTS: {
                            block: {
                              type: "component_button",
                              id: "btn_0",
                              fields: { ID: "ok", LABEL: "OK", STYLE: "primary" },
                              next: {
                                block: {
                                  type: "component_select_menu",
                                  id: "menu_1",
                                  fields: { ID: "pick", PLACEHOLDER: "Pick" },
                                  inputs: {
                                    OPTIONS: {
                                      block: {
                                        type: "select_option",
                                        id: "sel_opt_0",
                                        fields: { LABEL: "A", VALUE: "same" },
                                        next: {
                                          block: {
                                            type: "select_option",
                                            id: "sel_opt_1",
                                            fields: { LABEL: "B", VALUE: "same" },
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
            },
          },
        ],
      },
    });

    const { map } = generateProgramWithMap(workspace);
    expect(resolveErrorBlockId(map, { handler: 0 })).toBe("trig_cmd");
    expect(resolveErrorBlockId(map, { handler: 0, option: 1 })).toBe("opt_1");
    expect(
      resolveErrorBlockId(map, {
        handler: 0,
        steps: [{ index: 0 }],
        expr: [0, 1],
      }),
    ).toBe("bad_role");
    expect(
      resolveErrorBlockId(map, {
        handler: 0,
        steps: [{ index: 0, branch: "then" }, { index: 0 }],
        embed: { index: 0, part: { type: "field", index: 1 } },
      }),
    ).toBe("field_1");
    expect(
      resolveErrorBlockId(map, {
        handler: 0,
        steps: [{ index: 0, branch: "then" }, { index: 0 }],
        component: { row: 1, option: 1 },
      }),
    ).toBe("sel_opt_1");
  });

  it("resolves a server error to the block of the switch case at fault", () => {
    const text = (id: string) => ({ block: { type: "value_text", id, fields: { TEXT: id } } });
    const reply = (id: string) => ({ block: { type: "reply", id, fields: { CONTENT: id } } });
    const { map } = generateProgramWithMap(
      workspaceFrom({
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "member_join",
              id: "trigger",
              inputs: {
                ACTIONS: {
                  block: {
                    type: "logic_switch_three",
                    id: "switch",
                    inputs: {
                      VALUE: text("value"),
                      CASE1: text("case_1"),
                      THEN1: reply("then_1"),
                      CASE2: text("case_2"),
                      THEN2: reply("then_2"),
                      CASE3: text("case_3"),
                      THEN3: reply("then_3"),
                      DEFAULT: reply("default"),
                    },
                  },
                },
              },
            },
          ],
        },
      }),
    );
    const resolve = (steps: StepRef[], expr?: number[]) =>
      resolveErrorBlockId(map, { handler: 0, steps, expr });

    expect(resolve([{ index: 0, branch: "then", case: 0 }, { index: 0 }])).toBe("then_1");
    expect(resolve([{ index: 0, branch: "then", case: 1 }, { index: 0 }])).toBe("then_2");
    expect(resolve([{ index: 0, branch: "then", case: 2 }, { index: 0 }])).toBe("then_3");
    expect(resolve([{ index: 0, branch: "else" }, { index: 0 }])).toBe("default");
    expect(resolve([{ index: 0 }], [0])).toBe("value");
    expect(resolve([{ index: 0, case: 1 }], [0])).toBe("case_2");
  });

  it("detects missing privileged intents on enabled trigger blocks", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          { type: "member_join", id: "join_blk", x: 0, y: 0 },
          { type: "member_leave", id: "leave_blk", x: 0, y: 100 },
          {
            type: "message_contains",
            id: "msg_blk",
            x: 0,
            y: 200,
            fields: { PATTERN: "hi", CASE_SENSITIVE: false },
          },
          {
            type: "message_contains",
            id: "disabled_msg",
            x: 0,
            y: 400,
            enabled: false,
            fields: { PATTERN: "off", CASE_SENSITIVE: false },
          },
        ],
      },
    });

    expect(findMissingIntents(workspace, { members: false, message_content: true })).toEqual([
      {
        intent: "members",
        label: "Server Members Intent",
        blockId: "join_blk",
        message:
          "Server Members Intent is disabled in the Discord developer portal. Enable it under Bot before saving.",
      },
      {
        intent: "members",
        label: "Server Members Intent",
        blockId: "leave_blk",
        message:
          "Server Members Intent is disabled in the Discord developer portal. Enable it under Bot before saving.",
      },
    ]);
    expect(findMissingIntents(workspace, { members: true, message_content: true })).toEqual([]);
  });

  it("reads member_leave, reaction triggers, and schedules", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_leave",
            id: "trig_leave",
            x: 0,
            y: 0,
            inputs: {
              ACTIONS: {
                block: {
                  type: "send_message",
                  fields: { CONTENT: "Bye {user}", CHANNEL_ID: "123456789012345678" },
                },
              },
            },
          },
          {
            type: "reaction_add",
            id: "trig_react_add",
            x: 0,
            y: 120,
            fields: { EMOJI: "👍", MESSAGE_ID: "123456789012345679" },
            inputs: {
              ACTIONS: {
                block: { type: "add_role", fields: { ROLE_ID: "123456789012345680" } },
              },
            },
          },
          {
            type: "reaction_remove",
            id: "trig_react_rem",
            x: 0,
            y: 260,
            fields: { EMOJI: "", MESSAGE_ID: "" },
            inputs: {
              ACTIONS: {
                block: { type: "remove_role", fields: { ROLE_ID: "123456789012345680" } },
              },
            },
          },
          {
            type: "schedule",
            id: "trig_sched",
            x: 0,
            y: 400,
            fields: { INTERVAL: 6, UNIT: "hours" },
            inputs: {
              ACTIONS: {
                block: { type: "flow_stop" },
              },
            },
          },
        ],
      },
    });

    const { program, map } = generateProgramWithMap(workspace);
    expect(program).toEqual({
      handlers: [
        {
          trigger: { type: "member_leave" },
          actions: [
            {
              type: "send_message",
              channel_id: "123456789012345678",
              content: "Bye {user}",
            },
          ],
        },
        {
          trigger: {
            type: "reaction_add",
            emoji: "👍",
            message_id: "123456789012345679",
          },
          actions: [{ type: "add_role", role_id: "123456789012345680" }],
        },
        {
          trigger: { type: "reaction_remove" },
          actions: [{ type: "remove_role", role_id: "123456789012345680" }],
        },
        {
          trigger: { type: "schedule", interval: 6, unit: "hours" },
          actions: [{ type: "stop" }],
        },
      ],
    });
    expect(resolveErrorBlockId(map, { handler: 1 })).toBe("trig_react_add");
    expect(resolveErrorBlockId(map, { handler: 3 })).toBe("trig_sched");
  });

  it("generates subcommands, context commands, modals, entity selects, polls, files, threads, and advanced events", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_subcommand",
            x: 0,
            y: 0,
            fields: {
              COMMAND: "admin",
              GROUP: "user",
              SUBCOMMAND: "warn",
              DESCRIPTION: "Warn a user",
            },
            inputs: {
              OPTIONS: {
                block: {
                  type: "command_option",
                  fields: {
                    NAME: "level",
                    KIND: "string",
                    REQUIRED: true,
                    DESCRIPTION: "Severity",
                    AUTOCOMPLETE: "",
                  },
                  inputs: {
                    CHOICES: {
                      block: {
                        type: "command_option_choice",
                        fields: { NAME: "Low", VALUE: "low" },
                      },
                    },
                  },
                },
              },
              ACTIONS: {
                block: {
                  type: "show_modal",
                  fields: { ID: "warn_form", TITLE: "Warn details" },
                  inputs: {
                    INPUTS: {
                      block: {
                        type: "modal_text_input",
                        fields: {
                          ID: "reason",
                          LABEL: "Reason",
                          STYLE: "paragraph",
                          PLACEHOLDER: "Why?",
                          VALUE: "",
                          REQUIRED: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          {
            type: "modal_submit",
            x: 0,
            y: 250,
            fields: { ID: "warn_form" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "r" },
                  inputs: {
                    VALUE: { block: { type: "value_modal_field", fields: { ID: "reason" } } },
                  },
                  next: {
                    block: {
                      type: "reply_rich",
                      fields: { CONTENT: "Logged", EPHEMERAL: true },
                      inputs: {
                        COMPONENTS: {
                          block: {
                            type: "component_entity_select_menu",
                            fields: {
                              KIND: "channel",
                              ID: "target_ch",
                              PLACEHOLDER: "Pick channel",
                              CHANNEL_FILTER: "text",
                              MIN: 1,
                              MAX: 1,
                              DISABLED: false,
                            },
                          },
                        },
                        POLL: {
                          block: {
                            type: "message_poll",
                            fields: { QUESTION: "Escalate?", DURATION: 24, MULTISELECT: false },
                            inputs: {
                              ANSWERS: {
                                block: {
                                  type: "poll_answer",
                                  fields: { TEXT: "Yes", EMOJI: "👍" },
                                },
                              },
                            },
                          },
                        },
                        ATTACHMENTS: {
                          block: {
                            type: "message_attachment",
                            fields: { FILENAME: "warn.txt", CONTENT: "{modal.reason}" },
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
            type: "user_command",
            x: 0,
            y: 500,
            fields: { NAME: "Inspect" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "t" },
                  inputs: {
                    VALUE: { block: { type: "value_target", fields: { FIELD: "id" } } },
                  },
                },
              },
            },
          },
          {
            type: "message_command",
            x: 0,
            y: 650,
            fields: { NAME: "Thread It" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_thread_from_message",
                  fields: { NAME: "Topic", ARCHIVE: "1440" },
                  next: {
                    block: {
                      type: "pin_message",
                      fields: { MESSAGE_ID: "{target.id}", CHANNEL_ID: "{channel.id}" },
                    },
                  },
                },
              },
            },
          },
          {
            type: "automod_execution",
            x: 0,
            y: 800,
            fields: { RULE_ID: "" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "bulk_delete_messages",
                  fields: { COUNT: 5, CHANNEL_ID: "{channel.id}" },
                },
              },
            },
          },
          {
            type: "member_update",
            id: "upd_blk",
            x: 0,
            y: 950,
          },
          {
            type: "message_edit",
            id: "edit_blk",
            x: 0,
            y: 1050,
          },
        ],
      },
    });

    const program = generateProgram(workspace);
    expect(program.handlers[0]).toEqual({
      trigger: {
        type: "slash_subcommand",
        command: "admin",
        group: "user",
        subcommand: "warn",
        description: "Warn a user",
        options: [
          {
            name: "level",
            description: "Severity",
            kind: "string",
            required: true,
            choices: [{ name: "Low", value: "low" }],
          },
        ],
      },
      actions: [
        {
          type: "show_modal",
          id: "warn_form",
          title: "Warn details",
          inputs: [
            {
              id: "reason",
              label: "Reason",
              style: "paragraph",
              placeholder: "Why?",
              required: true,
            },
          ],
        },
      ],
    });
    expect(program.handlers[1].trigger).toEqual({ type: "modal_submit", id: "warn_form" });
    expect(program.handlers[1].actions[1]).toEqual({
      type: "reply",
      content: "Logged",
      ephemeral: true,
      components: [
        {
          type: "entity_select_menu",
          id: "target_ch",
          kind: "channel",
          placeholder: "Pick channel",
          min_values: 1,
          max_values: 1,
          disabled: false,
          channel_types: ["text"],
        },
      ],
      poll: {
        question: "Escalate?",
        answers: [{ text: "Yes", emoji: "👍" }],
        duration_hours: 24,
        allow_multiselect: false,
      },
      attachments: [{ filename: "warn.txt", content: "{modal.reason}" }],
    });
    expect(program.handlers[2].trigger).toEqual({ type: "user_command", name: "Inspect" });
    expect(program.handlers[3].actions).toEqual([
      { type: "create_thread_from_message", name: "Topic", auto_archive_minutes: 1440 },
      { type: "pin_message", channel_id: "{channel.id}", message_id: "{target.id}" },
    ]);
    expect(program.handlers[4]).toEqual({
      trigger: { type: "automod_execution" },
      actions: [{ type: "bulk_delete_messages", channel_id: "{channel.id}", count: 5 }],
    });

    expect(findMissingIntents(workspace, { members: false, message_content: false })).toEqual([
      {
        intent: "members",
        label: "Server Members Intent",
        blockId: "upd_blk",
        message:
          "Server Members Intent is disabled in the Discord developer portal. Enable it under Bot before saving.",
      },
      {
        intent: "message_content",
        label: "Message Content Intent",
        blockId: "edit_blk",
        message:
          "Message Content Intent is disabled in the Discord developer portal. Enable it under Bot before saving.",
      },
    ]);
  });

  it("generates subflow definitions and resolves errors inside them", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "subflow_def",
            id: "sub_def",
            fields: { NAME: "audit_log" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "send_message",
                  id: "sub_send",
                  fields: { CHANNEL_ID: "123456789012345678", CONTENT: "Logged" },
                },
              },
            },
          },
          {
            type: "slash_command",
            id: "cmd_warn",
            fields: { NAME: "warn", DESCRIPTION: "Warn" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "subflow_call",
                  id: "sub_call",
                  fields: { NAME: "audit_log" },
                },
              },
            },
          },
        ],
      },
    });

    const { program, map } = generateProgramWithMap(workspace);
    expect(program.subflows).toEqual([
      {
        name: "audit_log",
        actions: [
          {
            type: "send_message",
            channel_id: "123456789012345678",
            content: "Logged",
          },
        ],
      },
    ]);
    expect(program.handlers[0]?.actions).toEqual([{ type: "call_subflow", name: "audit_log" }]);
    expect(resolveErrorBlockId(map, { handler: 0, subflow: 0, steps: [{ index: 0 }] })).toBe(
      "sub_send",
    );
  });

  it("generates channel triggers and advanced channel/permission/thread actions", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "channel_create",
            id: "ch_create",
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_channel",
                  id: "act_create",
                  fields: {
                    KIND: "text",
                    NAME: "ticket-{user.name}",
                    CATEGORY_ID: "222222222222222222",
                    TOPIC: "Ticket for {user}",
                    SLOWMODE_SECONDS: 15,
                  },
                  next: {
                    block: {
                      type: "set_channel_permission",
                      id: "act_perm",
                      fields: {
                        CHANNEL_ID: "{created.channel.id}",
                        TARGET_KIND: "role",
                        TARGET_ID: "123456789012345678",
                        PRESET: "deny_view",
                      },
                      next: {
                        block: {
                          type: "update_thread",
                          id: "act_thread",
                          fields: {
                            THREAD_ID: "333333333333333333",
                            NAME: "closed",
                            ARCHIVED: "true",
                            LOCKED: "keep",
                          },
                          next: {
                            block: {
                              type: "delete_channel",
                              id: "act_del",
                              fields: {
                                CHANNEL_ID: "{created.channel.id}",
                                REASON: "cleanup",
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
            type: "channel_delete",
            id: "ch_delete",
            inputs: {
              ACTIONS: {
                block: {
                  type: "send_message",
                  id: "act_log",
                  fields: {
                    CHANNEL_ID: "123456789012345678",
                    CONTENT: "Deleted #{channel.name}",
                  },
                },
              },
            },
          },
        ],
      },
    });

    const { program } = generateProgramWithMap(workspace);
    expect(program.handlers).toEqual([
      {
        trigger: { type: "channel_create" },
        actions: [
          {
            type: "create_channel",
            name: "ticket-{user.name}",
            kind: "text",
            category_id: "222222222222222222",
            topic: "Ticket for {user}",
            slowmode_seconds: 15,
          },
          {
            type: "set_channel_permission",
            channel_id: "{created.channel.id}",
            target_kind: "role",
            target_id: "123456789012345678",
            preset: "deny_view",
          },
          {
            type: "update_thread",
            thread_id: "333333333333333333",
            name: "closed",
            archived: true,
          },
          {
            type: "delete_channel",
            channel_id: "{created.channel.id}",
            reason: "cleanup",
          },
        ],
      },
      {
        trigger: { type: "channel_delete" },
        actions: [
          {
            type: "send_message",
            channel_id: "123456789012345678",
            content: "Deleted #{channel.name}",
          },
        ],
      },
    ]);
  });

  it("generates role triggers and moderation/role/automod actions", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "role_create",
            id: "r_create",
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_role",
                  id: "act_cr",
                  fields: {
                    NAME: "VIP",
                    COLOR: "#22c55e",
                    HOIST: true,
                    MENTIONABLE: false,
                    REASON: "vip",
                  },
                  next: {
                    block: {
                      type: "set_member_role",
                      id: "act_smr",
                      fields: {
                        ACTION: "add",
                        ROLE_ID: "{created.role.id}",
                        MEMBER_ID: "123456789012345678",
                        REASON: "",
                      },
                      next: {
                        block: {
                          type: "set_nickname",
                          id: "act_nick",
                          fields: {
                            MEMBER_ID: "123456789012345678",
                            NICKNAME: "VIP User",
                            REASON: "",
                          },
                          next: {
                            block: {
                              type: "moderate_voice",
                              id: "act_voice",
                              fields: {
                                ACTION: "move",
                                MEMBER_ID: "123456789012345678",
                                CHANNEL_ID: "222222222222222222",
                                REASON: "",
                              },
                              next: {
                                block: {
                                  type: "remove_timeout",
                                  id: "act_untimeout",
                                  fields: { MEMBER_ID: "123456789012345678", REASON: "" },
                                  next: {
                                    block: {
                                      type: "unban_user",
                                      id: "act_unban",
                                      fields: { USER_ID: "123456789012345678", REASON: "appeal" },
                                      next: {
                                        block: {
                                          type: "create_automod_rule",
                                          id: "act_automod",
                                          fields: {
                                            NAME: "Scam Guard",
                                            KEYWORDS: "free nitro, scam",
                                            CUSTOM_MESSAGE: "Blocked",
                                            ALERT_CHANNEL_ID: "333333333333333333",
                                          },
                                          next: {
                                            block: {
                                              type: "delete_role",
                                              id: "act_dr",
                                              fields: {
                                                ROLE_ID: "{created.role.id}",
                                                REASON: "",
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
                },
              },
            },
          },
          {
            type: "role_delete",
            id: "r_delete",
            inputs: {
              ACTIONS: {
                block: {
                  type: "send_message",
                  id: "act_log",
                  fields: { CHANNEL_ID: "123456789012345678", CONTENT: "Deleted {role.id}" },
                },
              },
            },
          },
        ],
      },
    });

    const { program } = generateProgramWithMap(workspace);
    expect(program.handlers).toEqual([
      {
        trigger: { type: "role_create" },
        actions: [
          {
            type: "create_role",
            name: "VIP",
            color: "#22c55e",
            hoist: true,
            mentionable: false,
            reason: "vip",
          },
          {
            type: "set_member_role",
            action: "add",
            member_id: "123456789012345678",
            role_id: "{created.role.id}",
          },
          {
            type: "set_nickname",
            member_id: "123456789012345678",
            nickname: "VIP User",
          },
          {
            type: "moderate_voice",
            action: "move",
            member_id: "123456789012345678",
            channel_id: "222222222222222222",
          },
          { type: "remove_timeout", member_id: "123456789012345678" },
          { type: "unban", user_id: "123456789012345678", reason: "appeal" },
          {
            type: "create_automod_rule",
            name: "Scam Guard",
            keywords: "free nitro, scam",
            custom_message: "Blocked",
            alert_channel_id: "333333333333333333",
          },
          { type: "delete_role", role_id: "{created.role.id}" },
        ],
      },
      {
        trigger: { type: "role_delete" },
        actions: [
          {
            type: "send_message",
            channel_id: "123456789012345678",
            content: "Deleted {role.id}",
          },
        ],
      },
    ]);
  });

  it("generates invite_delete, poll_vote_remove, messages, invites, and scheduled events", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "invite_delete",
            id: "inv_del",
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_invite",
                  id: "cr_inv",
                  fields: {
                    CHANNEL_ID: "123456789012345678",
                    MAX_AGE_SECONDS: 3600,
                    MAX_USES: 5,
                    TEMPORARY: true,
                    REASON: "",
                  },
                  next: {
                    block: {
                      type: "delete_invite",
                      id: "del_inv",
                      fields: { CODE: "{created.invite.code}", REASON: "rotated" },
                    },
                  },
                },
              },
            },
          },
          {
            type: "poll_vote_remove",
            id: "poll_rm",
            inputs: {
              ACTIONS: {
                block: {
                  type: "edit_message",
                  id: "ed_msg",
                  fields: {
                    MESSAGE_ID: "222222222222222222",
                    CHANNEL_ID: "123456789012345678",
                    CONTENT: "Updated content",
                  },
                  next: {
                    block: {
                      type: "clear_reactions",
                      id: "clr_rx",
                      fields: {
                        MESSAGE_ID: "222222222222222222",
                        CHANNEL_ID: "123456789012345678",
                        EMOJI: "👍",
                      },
                      next: {
                        block: {
                          type: "end_poll",
                          id: "e_poll",
                          fields: {
                            MESSAGE_ID: "222222222222222222",
                            CHANNEL_ID: "123456789012345678",
                          },
                          next: {
                            block: {
                              type: "delete_message_by_id",
                              id: "del_msg",
                              fields: {
                                MESSAGE_ID: "222222222222222222",
                                CHANNEL_ID: "123456789012345678",
                                REASON: "",
                              },
                              next: {
                                block: {
                                  type: "create_scheduled_event",
                                  id: "cr_ev",
                                  fields: {
                                    NAME: "AMA",
                                    LOCATION: "Stage",
                                    STARTS_IN_MINUTES: 60,
                                    STARTS_AT: "1710000180",
                                    DURATION_MINUTES: 90,
                                    DESCRIPTION: "Weekly AMA",
                                    REASON: "",
                                  },
                                  next: {
                                    block: {
                                      type: "delete_scheduled_event",
                                      id: "del_ev",
                                      fields: { EVENT_ID: "{created.event.id}", REASON: "" },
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
        ],
      },
    });

    const { program } = generateProgramWithMap(workspace);
    expect(program.handlers).toEqual([
      {
        trigger: { type: "invite_delete" },
        actions: [
          {
            type: "create_invite",
            channel_id: "123456789012345678",
            max_age_seconds: 3600,
            max_uses: 5,
            temporary: true,
          },
          {
            type: "delete_invite",
            code: "{created.invite.code}",
            reason: "rotated",
          },
        ],
      },
      {
        trigger: { type: "poll_vote_remove" },
        actions: [
          {
            type: "edit_message",
            channel_id: "123456789012345678",
            message_id: "222222222222222222",
            content: "Updated content",
          },
          {
            type: "clear_reactions",
            channel_id: "123456789012345678",
            message_id: "222222222222222222",
            emoji: "👍",
          },
          {
            type: "end_poll",
            channel_id: "123456789012345678",
            message_id: "222222222222222222",
          },
          {
            type: "delete_message_by_id",
            channel_id: "123456789012345678",
            message_id: "222222222222222222",
          },
          {
            type: "create_scheduled_event",
            name: "AMA",
            description: "Weekly AMA",
            starts_in_minutes: 60,
            starts_at: "1710000180",
            duration_minutes: 90,
            location: "Stage",
          },
          {
            type: "delete_scheduled_event",
            event_id: "{created.event.id}",
          },
        ],
      },
    ]);
  });

  it("generates audit, stage, webhook, expression triggers and actions", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "audit_log_entry_create",
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_webhook",
                  fields: { NAME: "AuditRelay", CHANNEL_ID: "123456789012345678", REASON: "audit" },
                  next: {
                    block: {
                      type: "update_webhook",
                      fields: {
                        WEBHOOK_ID: "{created.webhook.id}",
                        NAME: "Audit Relay",
                        CHANNEL_ID: "234567890123456789",
                        REASON: "rename",
                      },
                      next: {
                        block: {
                          type: "execute_webhook",
                          fields: {
                            WEBHOOK_ID: "{created.webhook.id}",
                            USERNAME: "Watcher",
                            AVATAR_URL: "https://example.com/a.png",
                            CONTENT: "{audit.action}: {audit.reason}",
                          },
                          inputs: {
                            EMBEDS: {
                              block: {
                                type: "embed",
                                fields: { TITLE: "Entry", DESCRIPTION: "{audit.target_id}" },
                              },
                            },
                          },
                          next: {
                            block: {
                              type: "delete_webhook",
                              fields: { WEBHOOK_ID: "{created.webhook.id}", REASON: "cleanup" },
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
            type: "stage_instance_event",
            fields: { KIND: "update" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_stage_instance",
                  fields: { CHANNEL_ID: "{channel.id}", TOPIC: "Town Hall", REASON: "" },
                  next: {
                    block: {
                      type: "update_stage_instance",
                      fields: {
                        CHANNEL_ID: "{channel.id}",
                        TOPIC: "Live: {stage.topic}",
                        REASON: "",
                      },
                      next: {
                        block: {
                          type: "delete_stage_instance",
                          fields: { CHANNEL_ID: "{channel.id}", REASON: "done" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          {
            type: "webhooks_update",
            inputs: {
              ACTIONS: {
                block: {
                  type: "trigger_typing",
                  fields: { CHANNEL_ID: "{channel.id}" },
                  next: {
                    block: {
                      type: "update_channel",
                      fields: {
                        CHANNEL_ID: "{channel.id}",
                        NAME: "hooks",
                        TOPIC: "Alerts",
                        SLOWMODE_MODE: "set",
                        SLOWMODE_SECONDS: 10,
                        REASON: "sync",
                      },
                    },
                  },
                },
              },
            },
          },
          {
            type: "guild_expressions_update",
            fields: { KIND: "emojis" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "send_message",
                  fields: {
                    CHANNEL_ID: "123456789012345678",
                    CONTENT: "Count: {expression.count}",
                  },
                },
              },
            },
          },
        ],
      },
    });

    const program = generateProgram(workspace);
    expect(program.handlers).toEqual([
      {
        trigger: { type: "audit_log_entry_create" },
        actions: [
          {
            type: "create_webhook",
            channel_id: "123456789012345678",
            name: "AuditRelay",
            reason: "audit",
          },
          {
            type: "update_webhook",
            webhook_id: "{created.webhook.id}",
            name: "Audit Relay",
            channel_id: "234567890123456789",
            reason: "rename",
          },
          {
            type: "execute_webhook",
            webhook_id: "{created.webhook.id}",
            username: "Watcher",
            avatar_url: "https://example.com/a.png",
            content: "{audit.action}: {audit.reason}",
            embeds: [
              {
                title: "Entry",
                description: "{audit.target_id}",
                color: "#5865F2",
                fields: [],
                timestamp: false,
              },
            ],
          },
          {
            type: "delete_webhook",
            webhook_id: "{created.webhook.id}",
            reason: "cleanup",
          },
        ],
      },
      {
        trigger: { type: "stage_instance_event", kind: "update" },
        actions: [
          {
            type: "create_stage_instance",
            channel_id: "{channel.id}",
            topic: "Town Hall",
          },
          {
            type: "update_stage_instance",
            channel_id: "{channel.id}",
            topic: "Live: {stage.topic}",
          },
          {
            type: "delete_stage_instance",
            channel_id: "{channel.id}",
            reason: "done",
          },
        ],
      },
      {
        trigger: { type: "webhooks_update" },
        actions: [
          { type: "trigger_typing", channel_id: "{channel.id}" },
          {
            type: "update_channel",
            channel_id: "{channel.id}",
            name: "hooks",
            topic: "Alerts",
            slowmode_seconds: 10,
            reason: "sync",
          },
        ],
      },
      {
        trigger: { type: "guild_expressions_update", kind: "emojis" },
        actions: [
          {
            type: "send_message",
            channel_id: "123456789012345678",
            content: "Count: {expression.count}",
          },
        ],
      },
    ]);
  });

  it("generates text ops, text replace, random choice, discord timestamp, and starts/ends_with", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "message_contains",
            fields: { PATTERN: "!expr", CASE_SENSITIVE: false },
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "upper" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_text_op",
                        fields: { OP: "uppercase" },
                        inputs: {
                          VALUE: { block: { type: "value_text", fields: { TEXT: "hello" } } },
                        },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "local", NAME: "swapped" },
                      inputs: {
                        VALUE: {
                          block: {
                            type: "value_text_replace",
                            inputs: {
                              TEXT: { block: { type: "value_text", fields: { TEXT: "a-b" } } },
                              FROM: { block: { type: "value_text", fields: { TEXT: "-" } } },
                              TO: { block: { type: "value_text", fields: { TEXT: "_" } } },
                            },
                          },
                        },
                      },
                      next: {
                        block: {
                          type: "variable_set",
                          fields: { SCOPE: "local", NAME: "pick" },
                          inputs: {
                            VALUE: {
                              block: {
                                type: "value_random_choice",
                                fields: { ITEMS: "Heads, Tails" },
                              },
                            },
                          },
                          next: {
                            block: {
                              type: "variable_set",
                              fields: { SCOPE: "local", NAME: "ts" },
                              inputs: {
                                VALUE: {
                                  block: {
                                    type: "value_discord_timestamp",
                                    fields: { STYLE: "relative" },
                                    inputs: {
                                      OFFSET: {
                                        block: { type: "value_number", fields: { NUM: 60 } },
                                      },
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
                                            block: {
                                              type: "value_text",
                                              fields: { TEXT: "{var:upper}" },
                                            },
                                          },
                                          RIGHT: {
                                            block: {
                                              type: "value_text",
                                              fields: { TEXT: "hel" },
                                            },
                                          },
                                        },
                                      },
                                    },
                                    THEN: {
                                      block: {
                                        type: "reply",
                                        fields: {
                                          CONTENT: "{var:pick} {var:ts}",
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
          },
        ],
      },
    });

    const program = generateProgram(workspace);
    expect(program.handlers).toEqual([
      {
        trigger: { type: "message_contains", pattern: "!expr", case_sensitive: false },
        actions: [
          {
            type: "set_variable",
            scope: "local",
            name: "upper",
            value: { type: "text_op", op: "uppercase", value: { type: "text", value: "hello" } },
          },
          {
            type: "set_variable",
            scope: "local",
            name: "swapped",
            value: {
              type: "text_replace",
              text: { type: "text", value: "a-b" },
              from: { type: "text", value: "-" },
              to: { type: "text", value: "_" },
            },
          },
          {
            type: "set_variable",
            scope: "local",
            name: "pick",
            value: { type: "random_choice", items: "Heads, Tails" },
          },
          {
            type: "set_variable",
            scope: "local",
            name: "ts",
            value: {
              type: "discord_timestamp",
              offset_seconds: { type: "number", value: 60 },
              style: "relative",
            },
          },
          {
            type: "if",
            condition: {
              type: "compare",
              op: "starts_with",
              left: { type: "text", value: "{var:upper}" },
              right: { type: "text", value: "hel" },
            },
            then: [{ type: "reply", content: "{var:pick} {var:ts}", ephemeral: false }],
            else: [],
          },
        ],
      },
    ]);
  });

  it("generates loops, break/continue, else-if sugar, and logic/value expressions", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "message_contains",
            id: "trig",
            fields: { PATTERN: "!loop", CASE_SENSITIVE: false },
            inputs: {
              ACTIONS: {
                block: {
                  type: "logic_if_only",
                  id: "if_only_1",
                  inputs: {
                    CONDITION: {
                      block: {
                        type: "logic_is_empty",
                        id: "is_empty_1",
                        inputs: {
                          VALUE: { block: { type: "value_text", fields: { TEXT: "   " } } },
                        },
                      },
                    },
                    THEN: {
                      block: {
                        type: "flow_repeat",
                        id: "repeat_1",
                        fields: { INDEX_VAR: "idx" },
                        inputs: {
                          COUNT: { block: { type: "value_number", fields: { NUM: 3 } } },
                          DO: {
                            block: {
                              type: "logic_if_elseif",
                              id: "elseif_1",
                              inputs: {
                                COND1: {
                                  block: {
                                    type: "logic_var_exists",
                                    id: "exists_1",
                                    fields: { SCOPE: "local", NAME: "idx" },
                                  },
                                },
                                THEN1: {
                                  block: { type: "flow_continue", id: "cont_1" },
                                },
                                COND2: {
                                  block: { type: "logic_boolean", fields: { VALUE: "true" } },
                                },
                                THEN2: {
                                  block: { type: "flow_break", id: "brk_1" },
                                },
                              },
                            },
                          },
                        },
                        next: {
                          block: {
                            type: "flow_for_each",
                            id: "each_1",
                            fields: { SEPARATOR: ",", ITEM_VAR: "item" },
                            inputs: {
                              LIST: {
                                block: {
                                  type: "value_coalesce",
                                  inputs: {
                                    VALUE: { block: { type: "value_text", fields: { TEXT: "" } } },
                                    FALLBACK: {
                                      block: {
                                        type: "value_concat",
                                        inputs: {
                                          LEFT: {
                                            block: { type: "value_text", fields: { TEXT: "a," } },
                                          },
                                          RIGHT: {
                                            block: {
                                              type: "logic_ternary",
                                              inputs: {
                                                CONDITION: {
                                                  block: {
                                                    type: "logic_boolean",
                                                    fields: { VALUE: "true" },
                                                  },
                                                },
                                                WHEN_TRUE: {
                                                  block: {
                                                    type: "value_text",
                                                    fields: { TEXT: "b" },
                                                  },
                                                },
                                                WHEN_FALSE: {
                                                  block: {
                                                    type: "value_text",
                                                    fields: { TEXT: "c" },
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
                              DO: {
                                block: {
                                  type: "reply",
                                  fields: { CONTENT: "{var:item}", EPHEMERAL: false },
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
        ],
      },
    });

    const program = generateProgram(workspace);
    expect(program.handlers).toEqual([
      {
        trigger: { type: "message_contains", pattern: "!loop", case_sensitive: false },
        actions: [
          {
            type: "if",
            condition: { type: "is_empty", value: { type: "text", value: "   " } },
            then: [
              {
                type: "repeat",
                count: { type: "number", value: 3 },
                index_var: "idx",
                do: [
                  {
                    type: "if",
                    condition: { type: "var_exists", scope: "local", name: "idx" },
                    then: [{ type: "continue" }],
                    else: [
                      {
                        type: "if",
                        condition: { type: "boolean", value: true },
                        then: [{ type: "break" }],
                        else: [],
                      },
                    ],
                  },
                ],
              },
              {
                type: "for_each",
                list: {
                  type: "coalesce",
                  value: { type: "text", value: "" },
                  fallback: {
                    type: "text_concat",
                    left: { type: "text", value: "a," },
                    right: {
                      type: "ternary",
                      condition: { type: "boolean", value: true },
                      when_true: { type: "text", value: "b" },
                      when_false: { type: "text", value: "c" },
                    },
                  },
                },
                separator: ",",
                item_var: "item",
                do: [{ type: "reply", content: "{var:item}", ephemeral: false }],
              },
            ],
            else: [],
          },
        ],
      },
    ]);
  });

  it("generates cooldown, list expressions, and webhook thread_id", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            fields: { NAME: "bag", DESCRIPTION: "Bag" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "flow_cooldown",
                  fields: { SCOPE: "member", NAME: "bag" },
                  inputs: {
                    SECONDS: { block: { type: "value_number", fields: { NUM: 120 } } },
                    ON_COOLDOWN: {
                      block: {
                        type: "reply",
                        fields: { CONTENT: "Wait {cooldown.remaining}s", EPHEMERAL: true },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "local", NAME: "bag" },
                      inputs: {
                        VALUE: {
                          block: {
                            type: "value_list_remove",
                            fields: { SEPARATOR: ",", CASE_SENSITIVE: false },
                            inputs: {
                              LIST: {
                                block: {
                                  type: "value_list_append",
                                  fields: { SEPARATOR: ",", UNIQUE: true },
                                  inputs: {
                                    LIST: {
                                      block: { type: "value_text", fields: { TEXT: "a" } },
                                    },
                                    ITEM: {
                                      block: { type: "value_text", fields: { TEXT: "b" } },
                                    },
                                  },
                                },
                              },
                              ITEM: { block: { type: "value_text", fields: { TEXT: "A" } } },
                            },
                          },
                        },
                      },
                      next: {
                        block: {
                          type: "logic_if_only",
                          inputs: {
                            CONDITION: {
                              block: {
                                type: "logic_list_contains",
                                fields: { SEPARATOR: ",", CASE_SENSITIVE: true },
                                inputs: {
                                  LIST: {
                                    block: {
                                      type: "variable_get",
                                      fields: { SCOPE: "local", NAME: "bag" },
                                    },
                                  },
                                  ITEM: { block: { type: "value_text", fields: { TEXT: "b" } } },
                                },
                              },
                            },
                            THEN: {
                              block: {
                                type: "execute_webhook",
                                fields: {
                                  WEBHOOK_ID: "123456789012345678",
                                  THREAD_ID: "{created.channel.id}",
                                  CONTENT: "Len={var:len}",
                                  USERNAME: "BagBot",
                                  AVATAR_URL: "",
                                },
                              },
                            },
                          },
                          next: {
                            block: {
                              type: "variable_set",
                              fields: { SCOPE: "local", NAME: "len" },
                              inputs: {
                                VALUE: {
                                  block: {
                                    type: "value_list_length",
                                    fields: { SEPARATOR: "," },
                                    inputs: {
                                      LIST: {
                                        block: {
                                          type: "variable_get",
                                          fields: { SCOPE: "local", NAME: "bag" },
                                        },
                                      },
                                    },
                                  },
                                },
                              },
                              next: {
                                block: {
                                  type: "variable_set",
                                  fields: { SCOPE: "local", NAME: "first" },
                                  inputs: {
                                    VALUE: {
                                      block: {
                                        type: "value_list_get",
                                        fields: { SEPARATOR: "," },
                                        inputs: {
                                          LIST: {
                                            block: {
                                              type: "variable_get",
                                              fields: { SCOPE: "local", NAME: "bag" },
                                            },
                                          },
                                          INDEX: {
                                            block: { type: "value_number", fields: { NUM: 1 } },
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
            },
          },
        ],
      },
    });

    const program = generateProgram(workspace);
    expect(program.handlers).toEqual([
      {
        trigger: { type: "slash_command", name: "bag", description: "Bag", options: [] },
        actions: [
          {
            type: "cooldown",
            scope: "member",
            key: "bag",
            seconds: { type: "number", value: 120 },
            on_cooldown: [
              { type: "reply", content: "Wait {cooldown.remaining}s", ephemeral: true },
            ],
          },
          {
            type: "set_variable",
            scope: "local",
            name: "bag",
            value: {
              type: "list_remove",
              list: {
                type: "list_append",
                list: { type: "text", value: "a" },
                separator: ",",
                item: { type: "text", value: "b" },
                unique: true,
              },
              separator: ",",
              item: { type: "text", value: "A" },
              case_sensitive: false,
            },
          },
          {
            type: "if",
            condition: {
              type: "list_contains",
              list: { type: "variable", scope: "local", name: "bag" },
              separator: ",",
              item: { type: "text", value: "b" },
              case_sensitive: true,
            },
            then: [
              {
                type: "execute_webhook",
                webhook_id: "123456789012345678",
                thread_id: "{created.channel.id}",
                username: "BagBot",
                content: "Len={var:len}",
                embeds: [],
              },
            ],
            else: [],
          },
          {
            type: "set_variable",
            scope: "local",
            name: "len",
            value: {
              type: "list_length",
              list: { type: "variable", scope: "local", name: "bag" },
              separator: ",",
            },
          },
          {
            type: "set_variable",
            scope: "local",
            name: "first",
            value: {
              type: "list_get",
              list: { type: "variable", scope: "local", name: "bag" },
              separator: ",",
              index: { type: "number", value: 1 },
            },
          },
        ],
      },
    ]);
  });

  it("generates command default_permission and has_permission expressions", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            fields: {
              NAME: "purge",
              DESCRIPTION: "Clean chat",
              PERMISSION: "MANAGE_MESSAGES",
            },
            inputs: {
              ACTIONS: {
                block: {
                  type: "logic_if_only",
                  inputs: {
                    CONDITION: {
                      block: {
                        type: "has_permission",
                        fields: { PERMISSION: "MANAGE_MESSAGES" },
                      },
                    },
                    THEN: {
                      block: {
                        type: "reply",
                        fields: { CONTENT: "Allowed", EPHEMERAL: true },
                      },
                    },
                  },
                },
              },
            },
          },
          {
            type: "user_command",
            fields: { NAME: "Mod Check", PERMISSION: "MODERATE_MEMBERS" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply",
                  fields: { CONTENT: "Checked {target}", EPHEMERAL: true },
                },
              },
            },
          },
        ],
      },
    });

    const program = generateProgram(workspace);
    expect(program.handlers).toEqual([
      {
        trigger: {
          type: "slash_command",
          name: "purge",
          description: "Clean chat",
          options: [],
          default_permission: "manage_messages",
        },
        actions: [
          {
            type: "if",
            condition: { type: "has_permission", permission: "manage_messages" },
            then: [{ type: "reply", content: "Allowed", ephemeral: true }],
            else: [],
          },
        ],
      },
      {
        trigger: {
          type: "user_command",
          name: "Mod Check",
          default_permission: "moderate_members",
        },
        actions: [{ type: "reply", content: "Checked {target}", ephemeral: true }],
      },
    ]);
  });

  it("generates external HTTP request blocks with headers and body", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            fields: { NAME: "weather", DESCRIPTION: "Get weather" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "flow_http_request",
                  fields: {
                    METHOD: "post",
                    URL: "https://api.example.com/v1/weather",
                    QUERY: "city=Paris\nunits=metric",
                    HEADERS:
                      "Authorization: Bearer {server.api_key}\nContent-Type: application/json",
                    BODY: '{"city":"Paris"}',
                  },
                  next: {
                    block: {
                      type: "reply",
                      fields: {
                        CONTENT: "Status {http.status} ({http.ok}): {http.json.current.temp_c}",
                        EPHEMERAL: false,
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    const program = generateProgram(workspace);
    expect(program.handlers).toEqual([
      {
        trigger: {
          type: "slash_command",
          name: "weather",
          description: "Get weather",
          options: [],
        },
        actions: [
          {
            type: "http_request",
            method: "post",
            url: "https://api.example.com/v1/weather",
            query: "city=Paris\nunits=metric",
            headers: "Authorization: Bearer {server.api_key}\nContent-Type: application/json",
            timeout_seconds: 5,
            body: '{"city":"Paris"}',
          },
          {
            type: "reply",
            content: "Status {http.status} ({http.ok}): {http.json.current.temp_c}",
            ephemeral: false,
          },
        ],
      },
    ]);
  });

  it("generates HTTP JSON requests from native values", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "flow_http_json_request",
                  fields: {
                    METHOD: "post",
                    URL: "https://api.example.com/events",
                    QUERY: "source=discord",
                    HEADERS: "X-Trace: {user.id}",
                  },
                  inputs: {
                    JSON: {
                      block: {
                        type: "value_object_create",
                        inputs: {
                          KEY: { block: { type: "value_text", fields: { TEXT: "event" } } },
                          VALUE: { block: { type: "value_text", fields: { TEXT: "member_join" } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    expect(generateProgram(workspace).handlers[0]?.actions).toEqual([
      {
        type: "http_request",
        method: "post",
        url: "https://api.example.com/events",
        query: "source=discord",
        headers: "X-Trace: {user.id}",
        timeout_seconds: 5,
        json_body: {
          type: "object_create",
          key: { type: "text", value: "event" },
          value: { type: "text", value: "member_join" },
        },
      },
    ]);
  });

  it("generates incoming webhook triggers, payload/header expressions, and HTTP responses", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "webhook_received",
            fields: {
              NAME: "github_push",
              SIGNATURE_ALGORITHM: "hmac_sha256_hex",
              SIGNATURE_HEADER: "x-hub-signature-256",
              TIMESTAMP_HEADER: "",
            },
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "bot", NAME: "last_repo" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_webhook_payload",
                        inputs: {
                          PATH: { block: { type: "value_text", fields: { TEXT: "repo.name" } } },
                        },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "variable_set",
                      fields: { SCOPE: "local", NAME: "event_name" },
                      inputs: {
                        VALUE: {
                          block: {
                            type: "value_webhook_header",
                            inputs: {
                              NAME: {
                                block: { type: "value_text", fields: { TEXT: "x-github-event" } },
                              },
                            },
                          },
                        },
                      },
                      next: {
                        block: {
                          type: "flow_webhook_json_response",
                          fields: { STATUS: 202, HEADERS: "X-Handled: yes" },
                          inputs: {
                            JSON: {
                              block: {
                                type: "value_object_create",
                                inputs: {
                                  KEY: { block: { type: "value_text", fields: { TEXT: "ok" } } },
                                  VALUE: {
                                    block: { type: "logic_boolean", fields: { VALUE: "true" } },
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
        ],
      },
    });

    expect(generateProgram(workspace)).toEqual({
      handlers: [
        {
          trigger: {
            type: "webhook_received",
            name: "github_push",
            signature_algorithm: "hmac_sha256_hex",
            signature_header: "x-hub-signature-256",
          },
          actions: [
            {
              type: "set_variable",
              scope: "bot",
              name: "last_repo",
              value: { type: "webhook_payload", path: { type: "text", value: "repo.name" } },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "event_name",
              value: { type: "webhook_header", name: { type: "text", value: "x-github-event" } },
            },
            {
              type: "webhook_response",
              status: 202,
              headers: "X-Handled: yes",
              json_body: {
                type: "object_create",
                key: { type: "text", value: "ok" },
                value: { type: "boolean", value: true },
              },
            },
          ],
        },
      ],
    });
  });
});
