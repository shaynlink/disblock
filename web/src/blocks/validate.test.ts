import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks, starterWorkspace } from "./blocks.ts";
import { APP_COPY } from "../lib/i18nCopy.ts";
import { validateWorkspace } from "./validate.ts";

beforeAll(() => {
  registerBlocks();
});

function workspaceFrom(state: object): Blockly.Workspace {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(state, workspace);
  return workspace;
}

describe("validateWorkspace", () => {
  it("rejects invalid Discord command availability combinations", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            id: "availability",
            fields: {
              NAME: "open",
              DESCRIPTION: "Open",
              CONTEXTS: "guild_bot_dm_private_channel",
              INSTALLATION: "guild_install",
            },
            inputs: {
              ACTIONS: { block: { type: "reply", fields: { CONTENT: "ok" } } },
            },
          },
        ],
      },
    });
    expect(validateWorkspace(workspace).map((issue) => issue.message)).toContain(
      "PRIVATE_CHANNEL requires a user-installable Discord application.",
    );
  });

  it("checks command translations against Discord's locales and name rules", () => {
    const messages = (name: Record<string, string>, description: Record<string, string> = {}) =>
      validateWorkspace(
        workspaceFrom({
          blocks: {
            languageVersion: 0,
            blocks: [
              {
                type: "slash_command",
                id: "translated",
                fields: {
                  NAME: "open",
                  DESCRIPTION: "Open",
                },
                extraState: { translations: { name, description } },
                inputs: {
                  ACTIONS: { block: { type: "reply", fields: { CONTENT: "ok" } } },
                },
              },
            ],
          },
        }),
      ).map((issue) => issue.message);

    expect(messages({ fr: "ouvrir", hi: "खोलें" }, { fr: "Ouvrir" })).toEqual([]);
    expect(messages({ "fr-FR": "ouvrir" })).toEqual([
      expect.stringContaining("Discord does not translate commands into this language."),
    ]);
    expect(messages({ fr: "Ouvrir la porte" })).toEqual([
      "“open” in French: only lowercase letters, digits, - _ and '.",
    ]);
    expect(messages({}, { de: "x".repeat(101) })).toEqual([
      "“Open” in German: 100 characters at most (101 now).",
    ]);
  });

  it("reports subcommands that translate their command differently", () => {
    const subcommand = (name: string, translation: string) => ({
      type: "slash_subcommand",
      id: name,
      fields: { COMMAND: "admin", GROUP: "", SUBCOMMAND: name, DESCRIPTION: "Run" },
      extraState: { translations: { command: { fr: translation } } },
      inputs: { ACTIONS: { block: { type: "reply", fields: { CONTENT: "ok" } } } },
    });
    const issues = (second: string) =>
      validateWorkspace(
        workspaceFrom({
          blocks: {
            languageVersion: 0,
            blocks: [subcommand("warn", "gestion"), subcommand("kick", second)],
          },
        }),
      );
    expect(issues("gestion")).toEqual([]);
    expect(issues("admin")).toEqual([
      expect.objectContaining({
        severity: "error",
        blockId: "kick",
        message:
          "“admin” in French: two subcommands translate it differently: “gestion” and “admin”.",
      }),
    ]);
  });

  it("requires every subcommand of a command to share its availability", () => {
    const subcommand = (id: string, name: string, contexts: string) => ({
      type: "slash_subcommand",
      id,
      fields: {
        COMMAND: "admin",
        GROUP: "",
        SUBCOMMAND: name,
        DESCRIPTION: "Run",
        CONTEXTS: contexts,
        INSTALLATION: "guild_install",
      },
      inputs: { ACTIONS: { block: { type: "reply", fields: { CONTENT: "ok" } } } },
    });
    const issues = (second: string) =>
      validateWorkspace(
        workspaceFrom({
          blocks: {
            languageVersion: 0,
            blocks: [
              subcommand("warn", "warn", "guild_bot_dm"),
              subcommand("kick", "kick", second),
            ],
          },
        }),
      );

    expect(issues("guild_bot_dm")).toEqual([]);
    expect(issues("guild")).toEqual([
      expect.objectContaining({
        blockId: "kick",
        message: 'Every subcommand of "/admin" must be available in the same places.',
      }),
    ]);
  });

  it("reports zero issues on the starter workspace", () => {
    expect(validateWorkspace(workspaceFrom(starterWorkspace("en")))).toEqual([]);
  });

  it("flags Discord character and embed limits on the exact offending blocks", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            id: "trig_1",
            fields: { NAME: "announce", DESCRIPTION: "Send announcement" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply_rich",
                  id: "reply_1",
                  fields: { CONTENT: "x".repeat(2001), EPHEMERAL: false },
                  inputs: {
                    EMBEDS: {
                      block: {
                        type: "embed",
                        id: "embed_1",
                        fields: {
                          TITLE: "t".repeat(260),
                          DESCRIPTION: "Body",
                          COLOR: "not-a-color",
                          TIMESTAMP: false,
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

    const issues = validateWorkspace(workspace);
    expect(issues.some((i) => i.blockId === "reply_1" && i.category === "discord_limit")).toBe(
      true,
    );
    expect(issues.some((i) => i.blockId === "embed_1" && i.message.includes("256"))).toBe(true);
    expect(issues.some((i) => i.blockId === "embed_1" && i.message.includes("hex color"))).toBe(
      true,
    );
  });

  it("validates Discord snowflake IDs and allows placeholder templates", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "automod_execution",
            id: "trig_automod",
            fields: { RULE_ID: "bad-rule" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "send_message",
                  id: "send_bad",
                  fields: { CHANNEL_ID: "12345", CONTENT: "Alert" },
                  next: {
                    block: {
                      type: "send_message",
                      id: "send_ok_template",
                      fields: { CHANNEL_ID: "{channel}", CONTENT: "OK" },
                      next: {
                        block: {
                          type: "send_message",
                          id: "send_ok_snowflake",
                          fields: { CHANNEL_ID: "123456789012345678", CONTENT: "OK" },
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

    const issues = validateWorkspace(workspace);
    expect(issues.map((i) => i.blockId)).toEqual(["trig_automod", "send_bad"]);
    expect(issues.every((i) => i.category === "id")).toBe(true);
  });

  it("flags duplicate component IDs, empty buttons, and modal order violations", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            id: "trig_modal",
            fields: { NAME: "ticket", DESCRIPTION: "Open ticket" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply_rich",
                  id: "reply_btns",
                  fields: { CONTENT: "Pick one", EPHEMERAL: false },
                  inputs: {
                    COMPONENTS: {
                      block: {
                        type: "component_button",
                        id: "btn_1",
                        fields: {
                          ID: "go",
                          LABEL: "Go",
                          EMOJI: "",
                          STYLE: "primary",
                          DISABLED: false,
                        },
                        next: {
                          block: {
                            type: "component_button",
                            id: "btn_2",
                            fields: {
                              ID: "go",
                              LABEL: "",
                              EMOJI: "",
                              STYLE: "secondary",
                              DISABLED: false,
                            },
                          },
                        },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "show_modal",
                      id: "modal_late",
                      fields: { ID: "ticket_modal", TITLE: "T".repeat(50) },
                      inputs: {
                        INPUTS: {
                          block: {
                            type: "modal_text_input",
                            id: "modal_in",
                            fields: { ID: "topic", LABEL: "Topic", STYLE: "short", REQUIRED: true },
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

    const issues = validateWorkspace(workspace);
    expect(
      issues.some((i) => i.blockId === "btn_2" && i.message.includes("label or an emoji")),
    ).toBe(true);
    expect(issues.some((i) => i.blockId === "btn_2" && i.message.includes("duplicated"))).toBe(
      true,
    );
    expect(
      issues.some((i) => i.blockId === "modal_late" && i.message.includes("before replying")),
    ).toBe(true);
    expect(
      issues.some((i) => i.blockId === "modal_late" && i.message.includes("45-character")),
    ).toBe(true);
  });

  it("requires an interaction defer before any initial response", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply",
                  fields: { CONTENT: "First", EPHEMERAL: false },
                  next: { block: { type: "defer_interaction", id: "late_defer" } },
                },
              },
            },
          },
        ],
      },
    });

    const issues = validateWorkspace(workspace);
    expect(
      issues.some(
        (issue) => issue.blockId === "late_defer" && issue.message.includes("before replying"),
      ),
    ).toBe(true);
  });

  it("words the unattached block warning in the interface language", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [{ type: "reply", id: "loose", fields: { CONTENT: "hi" } }],
      },
    });
    const french = APP_COPY.fr.editor.issues;
    const issue = validateWorkspace(workspace, APP_COPY.fr.editor).find(
      (item) => item.blockId === "loose",
    );
    expect(issue).toMatchObject({
      severity: "warning",
      triggerLabel: french.unattachedTag,
      message: french.unattachedMessage,
    });
    expect(validateWorkspace(workspace).find((item) => item.blockId === "loose")).toMatchObject({
      triggerLabel: "Unattached block",
    });
  });

  it("flags trigger compatibility, option ordering, missing actions, and unattached blocks", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            id: "trig_cmd",
            fields: { NAME: "mod", DESCRIPTION: "Mod command" },
            inputs: {
              OPTIONS: {
                block: {
                  type: "command_option",
                  id: "opt_optional",
                  fields: {
                    NAME: "note",
                    KIND: "string",
                    REQUIRED: false,
                    DESCRIPTION: "Optional",
                  },
                  next: {
                    block: {
                      type: "command_option",
                      id: "opt_required",
                      fields: {
                        NAME: "user",
                        KIND: "user",
                        REQUIRED: true,
                        DESCRIPTION: "Required",
                      },
                    },
                  },
                },
              },
              ACTIONS: {
                block: {
                  type: "delete_triggering_message",
                  id: "bad_delete",
                  next: {
                    block: {
                      type: "logic_if",
                      id: "if_missing",
                      inputs: {
                        CONDITION: {
                          block: {
                            type: "logic_compare",
                            id: "cmp",
                            fields: { OP: "equal" },
                            inputs: {
                              LEFT: {
                                block: {
                                  type: "value_option",
                                  id: "bad_opt",
                                  fields: { NAME: "ghost" },
                                },
                              },
                              RIGHT: {
                                block: { type: "value_text", id: "txt", fields: { TEXT: "x" } },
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
            type: "member_join",
            id: "trig_empty",
          },
          {
            type: "reply",
            id: "loose_reply",
            fields: { CONTENT: "Orphan", EPHEMERAL: false },
          },
        ],
      },
    });

    const issues = validateWorkspace(workspace);
    expect(
      issues.some((i) => i.blockId === "opt_required" && i.message.includes("before optional")),
    ).toBe(true);
    expect(issues.some((i) => i.blockId === "bad_delete" && i.category === "compatibility")).toBe(
      true,
    );
    expect(issues.some((i) => i.blockId === "bad_opt" && i.message.includes("ghost"))).toBe(true);
    expect(issues.some((i) => i.blockId === "trig_empty" && i.category === "missing_value")).toBe(
      true,
    );
    expect(issues.some((i) => i.blockId === "loose_reply" && i.severity === "warning")).toBe(true);
  });

  it("validates reusable subflow definitions, cycles, missing targets, and caller compatibility", () => {
    const valid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "subflow_def",
            id: "sub_ok",
            fields: { NAME: "greet" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply",
                  id: "sub_reply",
                  fields: { CONTENT: "Hi!", EPHEMERAL: false },
                },
              },
            },
          },
          {
            type: "slash_command",
            id: "cmd_ok",
            fields: { NAME: "hello", DESCRIPTION: "Hello" },
            inputs: {
              ACTIONS: {
                block: { type: "subflow_call", id: "call_ok", fields: { NAME: "greet" } },
              },
            },
          },
        ],
      },
    });
    expect(validateWorkspace(valid)).toEqual([]);

    const invalid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "subflow_def",
            id: "sub_loop",
            fields: { NAME: "loop" },
            inputs: {
              ACTIONS: {
                block: { type: "subflow_call", id: "call_self", fields: { NAME: "loop" } },
              },
            },
          },
          {
            type: "subflow_def",
            id: "sub_reply_def",
            fields: { NAME: "reply_only" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "reply",
                  id: "r_inner",
                  fields: { CONTENT: "Hi", EPHEMERAL: false },
                },
              },
            },
          },
          {
            type: "schedule",
            id: "sched_bad",
            fields: { INTERVAL: 5, UNIT: "minutes" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "subflow_call",
                  id: "call_incompat",
                  fields: { NAME: "reply_only" },
                  next: {
                    block: {
                      type: "subflow_call",
                      id: "call_missing",
                      fields: { NAME: "does_not_exist" },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    });

    const issues = validateWorkspace(invalid);
    expect(issues.some((i) => i.blockId === "call_self" && i.message.includes("recursively"))).toBe(
      true,
    );
    expect(
      issues.some((i) => i.blockId === "call_incompat" && i.category === "compatibility"),
    ).toBe(true);
    expect(
      issues.some((i) => i.blockId === "call_missing" && i.message.includes("does_not_exist")),
    ).toBe(true);
  });

  it("validates channel triggers and channel/thread action constraints", () => {
    const valid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "channel_create",
            id: "ch_create_ok",
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_channel",
                  id: "create_ok",
                  fields: {
                    KIND: "text",
                    NAME: "ticket-{channel.name}",
                    CATEGORY_ID: "123456789012345678",
                    TOPIC: "Support",
                    SLOWMODE_SECONDS: 30,
                  },
                  next: {
                    block: {
                      type: "set_channel_permission",
                      id: "perm_ok",
                      fields: {
                        CHANNEL_ID: "{created.channel.id}",
                        TARGET_KIND: "role",
                        TARGET_ID: "123456789012345678",
                        PRESET: "deny_view",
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
    expect(validateWorkspace(valid)).toEqual([]);

    const invalid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "schedule",
            id: "sched_trig",
            fields: { INTERVAL: 5, UNIT: "minutes" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_channel",
                  id: "bad_sched_create",
                  fields: {
                    KIND: "text",
                    NAME: "",
                    CATEGORY_ID: "",
                    TOPIC: "x".repeat(1025),
                    SLOWMODE_SECONDS: 10,
                  },
                  next: {
                    block: {
                      type: "update_thread",
                      id: "bad_thread_upd",
                      fields: {
                        THREAD_ID: "123456789012345678",
                        NAME: "",
                        ARCHIVED: "keep",
                        LOCKED: "keep",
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

    const issues = validateWorkspace(invalid);
    expect(
      issues.some((i) => i.blockId === "bad_sched_create" && i.category === "compatibility"),
    ).toBe(true);
    expect(
      issues.some((i) => i.blockId === "bad_sched_create" && i.category === "discord_limit"),
    ).toBe(true);
    expect(
      issues.some((i) => i.blockId === "bad_sched_create" && i.category === "missing_value"),
    ).toBe(true);
    expect(
      issues.some((i) => i.blockId === "bad_thread_upd" && i.category === "missing_value"),
    ).toBe(true);
  });

  it("validates role creation, voice move destination, and AutoMod keyword rules", () => {
    const valid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "role_create",
            id: "r_ok",
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_role",
                  id: "cr_ok",
                  fields: {
                    NAME: "Verified",
                    COLOR: "#22c55e",
                    HOIST: false,
                    MENTIONABLE: false,
                    REASON: "",
                  },
                  next: {
                    block: {
                      type: "set_member_role",
                      id: "smr_ok",
                      fields: {
                        ACTION: "add",
                        ROLE_ID: "{created.role.id}",
                        MEMBER_ID: "123456789012345678",
                        REASON: "",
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
    expect(validateWorkspace(valid)).toEqual([]);

    const invalid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "role_delete",
            id: "r_bad_trig",
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_role",
                  id: "cr_bad_color",
                  fields: {
                    NAME: "Bad",
                    COLOR: "not-hex",
                    HOIST: false,
                    MENTIONABLE: false,
                    REASON: "",
                  },
                  next: {
                    block: {
                      type: "moderate_voice",
                      id: "voice_no_dest",
                      fields: {
                        ACTION: "move",
                        MEMBER_ID: "123456789012345678",
                        CHANNEL_ID: "",
                        REASON: "",
                      },
                      next: {
                        block: {
                          type: "create_automod_rule",
                          id: "automod_empty",
                          fields: {
                            NAME: "Guard",
                            KEYWORDS: " , ",
                            CUSTOM_MESSAGE: "",
                            ALERT_CHANNEL_ID: "",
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

    const issues = validateWorkspace(invalid);
    expect(issues.some((i) => i.blockId === "cr_bad_color" && i.category === "structure")).toBe(
      true,
    );
    expect(
      issues.some((i) => i.blockId === "voice_no_dest" && i.category === "missing_value"),
    ).toBe(true);
    expect(
      issues.some((i) => i.blockId === "automod_empty" && i.category === "discord_limit"),
    ).toBe(true);
  });

  it("validates edit_message, clear_reactions, delete_invite, and scheduled event constraints", () => {
    const valid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "invite_delete",
            id: "inv_ok",
            inputs: {
              ACTIONS: {
                block: {
                  type: "edit_message",
                  id: "edit_ok",
                  fields: {
                    MESSAGE_ID: "222222222222222222",
                    CHANNEL_ID: "123456789012345678",
                    CONTENT: "Hello",
                  },
                  next: {
                    block: {
                      type: "create_invite",
                      id: "ci_ok",
                      fields: {
                        CHANNEL_ID: "123456789012345678",
                        MAX_AGE_SECONDS: 3600,
                        MAX_USES: 5,
                        TEMPORARY: false,
                        REASON: "",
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
    expect(validateWorkspace(valid)).toEqual([]);

    const invalid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "schedule",
            id: "sched_ev",
            fields: { INTERVAL: 10, UNIT: "minutes" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_scheduled_event",
                  id: "ev_sched",
                  fields: {
                    NAME: "",
                    LOCATION: "Stage",
                    STARTS_IN_MINUTES: 60,
                    DURATION_MINUTES: 60,
                    DESCRIPTION: "",
                    REASON: "",
                  },
                  next: {
                    block: {
                      type: "delete_invite",
                      id: "bad_inv",
                      fields: { CODE: "bad code", REASON: "" },
                      next: {
                        block: {
                          type: "clear_reactions",
                          id: "bad_rx",
                          fields: {
                            MESSAGE_ID: "222222222222222222",
                            CHANNEL_ID: "123456789012345678",
                            EMOJI: "not_an_emoji",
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

    const issues = validateWorkspace(invalid);
    expect(issues.some((i) => i.blockId === "ev_sched" && i.category === "compatibility")).toBe(
      true,
    );
    expect(issues.some((i) => i.blockId === "ev_sched" && i.category === "missing_value")).toBe(
      true,
    );
    expect(issues.some((i) => i.blockId === "bad_inv" && i.category === "structure")).toBe(true);
    expect(issues.some((i) => i.blockId === "bad_rx" && i.category === "structure")).toBe(true);
  });

  it("validates webhook, stage, channel update, and typing blocks", () => {
    const valid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "audit_log_entry_create",
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_webhook",
                  fields: { NAME: "Hook", CHANNEL_ID: "123456789012345678", REASON: "" },
                  next: {
                    block: {
                      type: "update_webhook",
                      fields: {
                        WEBHOOK_ID: "{created.webhook.id}",
                        NAME: "Hook renamed",
                        CHANNEL_ID: "234567890123456789",
                        REASON: "rename",
                      },
                      next: {
                        block: {
                          type: "execute_webhook",
                          fields: {
                            WEBHOOK_ID: "{created.webhook.id}",
                            USERNAME: "Bot",
                            AVATAR_URL: "https://example.com/a.png",
                            CONTENT: "{audit.action}",
                          },
                          next: {
                            block: {
                              type: "update_channel",
                              fields: {
                                CHANNEL_ID: "123456789012345678",
                                NAME: "",
                                TOPIC: "Updated",
                                SLOWMODE_MODE: "keep",
                                SLOWMODE_SECONDS: 0,
                                REASON: "",
                              },
                              next: {
                                block: {
                                  type: "trigger_typing",
                                  fields: { CHANNEL_ID: "123456789012345678" },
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
    expect(validateWorkspace(valid)).toEqual([]);

    const invalid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "schedule",
            id: "sched_stage",
            fields: { INTERVAL: 10, UNIT: "minutes" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "create_stage_instance",
                  id: "bad_stage",
                  fields: { CHANNEL_ID: "123456789012345678", TOPIC: "", REASON: "" },
                  next: {
                    block: {
                      type: "execute_webhook",
                      id: "bad_wh",
                      fields: {
                        WEBHOOK_ID: "123456789012345678",
                        USERNAME: "",
                        AVATAR_URL: "ftp://bad.example/x.png",
                        CONTENT: "",
                      },
                      next: {
                        block: {
                          type: "update_channel",
                          id: "empty_ch_upd",
                          fields: {
                            CHANNEL_ID: "123456789012345678",
                            NAME: "",
                            TOPIC: "",
                            SLOWMODE_MODE: "keep",
                            SLOWMODE_SECONDS: 0,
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
        ],
      },
    });

    const issues = validateWorkspace(invalid);
    expect(issues.some((i) => i.blockId === "bad_stage" && i.category === "compatibility")).toBe(
      true,
    );
    expect(issues.some((i) => i.blockId === "bad_stage" && i.category === "missing_value")).toBe(
      true,
    );
    expect(issues.some((i) => i.blockId === "bad_wh" && i.category === "structure")).toBe(true);
    expect(issues.some((i) => i.blockId === "bad_wh" && i.category === "missing_value")).toBe(true);
    expect(issues.some((i) => i.blockId === "empty_ch_upd" && i.category === "missing_value")).toBe(
      true,
    );
  });

  it("validates random_choice and advanced expression blocks", () => {
    const invalid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "member_join",
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "pick" },
                  inputs: {
                    VALUE: {
                      block: {
                        type: "value_random_choice",
                        id: "empty_choice",
                        fields: { ITEMS: " , , " },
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
    const issues = validateWorkspace(invalid);
    expect(issues.some((i) => i.blockId === "empty_choice" && i.category === "missing_value")).toBe(
      true,
    );
  });

  it("validates loops, break/continue outside loops, and var_exists on schedule", () => {
    const invalid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "schedule",
            fields: { INTERVAL: 15, UNIT: "minutes" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "logic_if_only",
                  inputs: {
                    CONDITION: {
                      block: {
                        type: "logic_var_exists",
                        id: "sched_saved_exists",
                        fields: { SCOPE: "member", NAME: "streak" },
                      },
                    },
                    THEN: {
                      block: { type: "flow_break", id: "bad_break" },
                    },
                  },
                  next: {
                    block: {
                      type: "flow_repeat",
                      id: "valid_repeat",
                      fields: { INDEX_VAR: "i" },
                      inputs: {
                        COUNT: { block: { type: "value_number", fields: { NUM: 3 } } },
                        DO: {
                          block: { type: "flow_break", id: "ok_break" },
                        },
                      },
                      next: {
                        block: {
                          type: "flow_for_each",
                          id: "bad_foreach",
                          fields: { SEPARATOR: "", ITEM_VAR: "" },
                          inputs: {
                            LIST: { block: { type: "value_text", fields: { TEXT: "a,b" } } },
                          },
                          next: {
                            block: { type: "flow_continue", id: "bad_continue" },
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

    const issues = validateWorkspace(invalid);
    expect(
      issues.some((i) => i.blockId === "sched_saved_exists" && i.category === "compatibility"),
    ).toBe(true);
    expect(issues.some((i) => i.blockId === "bad_break")).toBe(true);
    expect(issues.some((i) => i.blockId === "bad_continue")).toBe(true);
    expect(issues.some((i) => i.blockId === "ok_break")).toBe(false);
    expect(issues.some((i) => i.blockId === "bad_foreach" && i.category === "missing_value")).toBe(
      true,
    );
  });

  it("validates cooldown bounds, schedule restrictions, list separators, and webhook thread_id", () => {
    const invalid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "schedule",
            fields: { INTERVAL: 5, UNIT: "minutes" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "flow_cooldown",
                  id: "bad_cd_sched",
                  fields: { SCOPE: "server", NAME: "sync" },
                  inputs: {
                    SECONDS: { block: { type: "value_number", fields: { NUM: 0 } } },
                  },
                  next: {
                    block: {
                      type: "execute_webhook",
                      id: "bad_wh_thread",
                      fields: {
                        WEBHOOK_ID: "123456789012345678",
                        THREAD_ID: "not-a-thread-id",
                        CONTENT: "hi",
                        USERNAME: "",
                        AVATAR_URL: "",
                      },
                      next: {
                        block: {
                          type: "variable_set",
                          fields: { SCOPE: "local", NAME: "cnt" },
                          inputs: {
                            VALUE: {
                              block: {
                                type: "value_list_length",
                                id: "bad_list_sep",
                                fields: { SEPARATOR: "" },
                                inputs: {
                                  LIST: { block: { type: "value_text", fields: { TEXT: "a,b" } } },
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

    const issues = validateWorkspace(invalid);
    expect(issues.some((i) => i.blockId === "bad_cd_sched" && i.category === "compatibility")).toBe(
      true,
    );
    expect(issues.some((i) => i.blockId === "bad_cd_sched" && i.category === "discord_limit")).toBe(
      true,
    );
    expect(issues.some((i) => i.blockId === "bad_wh_thread" && i.category === "id")).toBe(true);
    expect(issues.some((i) => i.blockId === "bad_list_sep" && i.category === "missing_value")).toBe(
      true,
    );
  });

  it("validates native iteration, safe wrapper actions, and durable debounce", () => {
    const invalid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "schedule",
            fields: { INTERVAL: 5, UNIT: "minutes" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "flow_for_each_value",
                  id: "bad_native_loop",
                  fields: { ITEM_VAR: "same", INDEX_VAR: "same" },
                  inputs: { LIST: { block: { type: "value_empty_list" } } },
                  next: {
                    block: {
                      type: "flow_parallel",
                      id: "bad_parallel",
                      inputs: {
                        ACTIONS: {
                          block: {
                            type: "reply",
                            fields: { CONTENT: "not independent", EPHEMERAL: false },
                          },
                        },
                      },
                      next: {
                        block: {
                          type: "flow_retry",
                          id: "bad_retry",
                          fields: { ATTEMPTS: 0, BACKOFF: 0 },
                          inputs: {
                            ACTIONS: {
                              block: {
                                type: "flow_http_request",
                                fields: { METHOD: "post", URL: "https://api.example.com/write" },
                              },
                            },
                          },
                          next: {
                            block: {
                              type: "flow_action_timeout",
                              id: "bad_timeout",
                              fields: { SECONDS: 31 },
                              inputs: {
                                ACTIONS: {
                                  block: { type: "flow_debug_log", fields: { MESSAGE: "unsafe" } },
                                },
                              },
                              next: {
                                block: {
                                  type: "flow_debounce",
                                  id: "bad_debounce",
                                  fields: {
                                    SCOPE: "server",
                                    NAME: "bad key",
                                    EVENT: "missing_event",
                                  },
                                  inputs: {
                                    SECONDS: {
                                      block: { type: "value_number", fields: { NUM: 0 } },
                                    },
                                    PAYLOAD: { block: { type: "value_empty_object" } },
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

    const issues = validateWorkspace(invalid);
    for (const blockId of [
      "bad_native_loop",
      "bad_parallel",
      "bad_retry",
      "bad_timeout",
      "bad_debounce",
    ]) {
      expect(
        issues.some((issue) => issue.blockId === blockId),
        blockId,
      ).toBe(true);
    }
    expect(
      issues.some(
        (issue) => issue.blockId === "bad_retry" && issue.message.includes("HTTP GET request"),
      ),
    ).toBe(true);
    expect(
      issues.some(
        (issue) => issue.blockId === "bad_debounce" && issue.message.includes("cannot be used"),
      ),
    ).toBe(true);
  });

  it("rejects has_permission outside interaction triggers", () => {
    const invalid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "message_contains",
            fields: { PATTERN: "mod", CASE_SENSITIVE: false },
            inputs: {
              ACTIONS: {
                block: {
                  type: "logic_if_only",
                  inputs: {
                    CONDITION: {
                      block: {
                        type: "has_permission",
                        id: "bad_perm_msg",
                        fields: { PERMISSION: "MANAGE_MESSAGES" },
                      },
                    },
                    THEN: { block: { type: "flow_stop" } },
                  },
                },
              },
            },
          },
        ],
      },
    });

    const issues = validateWorkspace(invalid);
    expect(issues.some((i) => i.blockId === "bad_perm_msg" && i.category === "compatibility")).toBe(
      true,
    );
  });

  it("validates HTTP request URLs and headers (SSRF & header guards)", () => {
    const invalid = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            fields: { NAME: "fetch", DESCRIPTION: "Fetch API" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "flow_http_request",
                  id: "bad_http_scheme",
                  fields: {
                    METHOD: "get",
                    URL: "http://api.example.com/data",
                    HEADERS: "",
                    BODY: "",
                  },
                  next: {
                    block: {
                      type: "flow_http_request",
                      id: "bad_http_localhost",
                      fields: {
                        METHOD: "get",
                        URL: "https://localhost:8080/internal",
                        HEADERS: "",
                        BODY: "",
                      },
                      next: {
                        block: {
                          type: "flow_http_request",
                          id: "bad_http_host_hdr",
                          fields: {
                            METHOD: "get",
                            URL: "https://api.example.com/ok",
                            HEADERS: "Host: evil.example",
                            BODY: "",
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

    const issues = validateWorkspace(invalid);
    expect(issues.some((i) => i.blockId === "bad_http_scheme")).toBe(true);
    expect(issues.some((i) => i.blockId === "bad_http_localhost")).toBe(true);
    expect(issues.some((i) => i.blockId === "bad_http_host_hdr")).toBe(true);
  });

  it("validates incoming webhook triggers, variable scopes, and HTTP responses", () => {
    const workspace = workspaceFrom({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "webhook_received",
            id: "wh_ok",
            fields: {
              NAME: "orders",
              SIGNATURE_ALGORITHM: "hmac_sha256_hex",
              SIGNATURE_HEADER: "",
              TIMESTAMP_HEADER: "",
            },
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  id: "wh_guild_var",
                  fields: { SCOPE: "guild", NAME: "count" },
                  inputs: { VALUE: { block: { type: "value_number", fields: { NUM: 1 } } } },
                  next: {
                    block: {
                      type: "flow_webhook_response",
                      id: "wh_bad_headers",
                      fields: { STATUS: 200, HEADERS: "Host: evil.example", BODY: "no" },
                    },
                  },
                },
              },
            },
          },
          {
            type: "slash_command",
            id: "slash_ok",
            fields: { NAME: "ping", DESCRIPTION: "Ping" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "flow_webhook_response",
                  id: "wh_resp_outside",
                  fields: { STATUS: 200, HEADERS: "", BODY: "ok" },
                },
              },
            },
          },
        ],
      },
    });

    const issues = validateWorkspace(workspace);
    expect(issues.some((i) => i.blockId === "wh_ok")).toBe(true);
    expect(issues.some((i) => i.blockId === "wh_guild_var")).toBe(true);
    expect(issues.some((i) => i.blockId === "wh_bad_headers")).toBe(true);
    expect(issues.some((i) => i.blockId === "wh_resp_outside")).toBe(true);
  });

  it("refuses webhook response headers the server reserves", () => {
    for (const header of ["Set-Cookie", "content-security-policy", "X-Content-Type-Options"]) {
      const workspace = workspaceFrom({
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "webhook_received",
              id: "wh_trigger",
              fields: {
                NAME: "orders",
                SIGNATURE_ALGORITHM: "none",
                SIGNATURE_HEADER: "",
                TIMESTAMP_HEADER: "",
              },
              inputs: {
                ACTIONS: {
                  block: {
                    type: "flow_webhook_response",
                    id: "wh_reserved",
                    fields: {
                      STATUS: 200,
                      HEADERS: `X-Source: disblock\n${header}: x`,
                      BODY: "ok",
                    },
                  },
                },
              },
            },
          ],
        },
      });
      const issues = validateWorkspace(workspace).filter((i) => i.blockId === "wh_reserved");
      expect(issues.map((i) => i.message)).toEqual([
        `Header "${header}" cannot be set on a webhook response.`,
      ]);
    }
  });

  describe("inside the blocks that hold blocks", () => {
    const text = (value: string) => ({ block: { type: "value_text", fields: { TEXT: value } } });
    const kick = (id: string) => ({
      block: { type: "kick_member", id, fields: { MEMBER_ID: "not an ID", REASON: "spam" } },
    });
    const reply = (id: string) => ({ block: { type: "reply", id, fields: { CONTENT: "ok" } } });
    const cases = { VALUE: text("a"), CASE1: text("a"), CASE2: text("b"), CASE3: text("c") };

    function issuesOf(block: object): string[] {
      const workspace = workspaceFrom({
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "slash_command",
              id: "trigger",
              fields: { NAME: "open", DESCRIPTION: "Open" },
              inputs: { ACTIONS: { block } },
            },
          ],
        },
      });
      return validateWorkspace(workspace)
        .filter((issue) => issue.severity === "error")
        .map((issue) => issue.blockId ?? "");
    }

    it("checks every branch, on the block at fault", () => {
      expect(
        issuesOf({ type: "flow_try_catch", inputs: { TRY: kick("try"), CATCH: kick("catch") } }),
      ).toEqual(["try", "catch"]);
      expect(
        issuesOf({
          type: "logic_switch_three",
          inputs: {
            ...cases,
            THEN1: reply("fine"),
            THEN2: kick("second"),
            THEN3: kick("third"),
            DEFAULT: kick("default"),
          },
        }),
      ).toEqual(["second", "third", "default"]);
      expect(issuesOf({ type: "flow_sample", inputs: { ACTIONS: kick("sampled") } })).toEqual([
        "sampled",
      ]);
      expect(
        issuesOf({ type: "flow_measure_duration", inputs: { ACTIONS: kick("measured") } }),
      ).toEqual(["measured"]);
    });

    it("checks the fields of the container", () => {
      expect(
        issuesOf({
          type: "flow_try_catch",
          id: "container",
          fields: { ERROR_VAR: "Not a name" },
          inputs: { TRY: reply("fine") },
        }),
      ).toEqual(["container"]);
      expect(
        issuesOf({
          type: "flow_measure_duration",
          id: "container",
          fields: { LABEL: " " },
          inputs: { ACTIONS: reply("fine") },
        }),
      ).toEqual(["container"]);
    });

    it("allows a modal in each case of a switch, but not after a case that replied", () => {
      const modal = (id: string) => ({
        block: {
          type: "show_modal",
          id,
          fields: { ID: "feedback", TITLE: "Feedback" },
          inputs: {
            INPUTS: {
              block: { type: "modal_text_input", fields: { ID: "topic", LABEL: "Topic" } },
            },
          },
        },
      });
      expect(
        issuesOf({
          type: "logic_switch_three",
          inputs: { ...cases, THEN1: reply("fine"), THEN2: modal("second") },
        }),
      ).toEqual([]);
      expect(
        issuesOf({
          type: "logic_switch_three",
          inputs: { ...cases, THEN1: reply("fine") },
          next: modal("after"),
        }),
      ).toEqual(["after"]);
    });
  });

  it("accepts one trigger for failed runs, which may reply", () => {
    const onError = (id: string) => ({
      type: "on_error",
      id,
      inputs: {
        ACTIONS: {
          block: {
            type: "reply",
            fields: { CONTENT: "{error.message}" },
          },
        },
      },
    });
    const errors = (...blocks: object[]) =>
      validateWorkspace(workspaceFrom({ blocks: { languageVersion: 0, blocks } })).filter(
        (issue) => issue.severity === "error",
      );

    expect(errors(onError("first"))).toEqual([]);
    expect(errors(onError("first"), onError("second"))).toMatchObject([
      { blockId: "second", message: expect.stringContaining("only one trigger for failed runs") },
    ]);
  });

  it("warns about a while loop when nothing in it changes its condition", () => {
    const loop = (body: object) =>
      validateWorkspace(
        workspaceFrom({
          blocks: {
            languageVersion: 0,
            blocks: [
              {
                type: "member_join",
                inputs: {
                  ACTIONS: {
                    block: {
                      type: "flow_while",
                      id: "loop",
                      fields: { MAX_TURNS: 5 },
                      inputs: {
                        CONDITION: {
                          block: {
                            type: "logic_compare",
                            fields: { OP: "less" },
                            inputs: {
                              LEFT: {
                                block: {
                                  type: "variable_get",
                                  fields: { SCOPE: "local", NAME: "n" },
                                },
                              },
                              RIGHT: { block: { type: "value_number", fields: { NUM: 3 } } },
                            },
                          },
                        },
                        DO: { block: body },
                      },
                    },
                  },
                },
              },
            ],
          },
        }),
      ).filter((issue) => issue.blockId === "loop");
    const change = (name: string) => ({
      type: "variable_change",
      fields: { SCOPE: "local", NAME: name },
      inputs: { BY: { block: { type: "value_number", fields: { NUM: 1 } } } },
    });

    expect(loop(change("n"))).toEqual([]);
    expect(loop({ type: "flow_break" })).toEqual([]);
    expect(loop(change("other"))).toMatchObject([
      { severity: "warning", message: expect.stringContaining("changes its condition") },
    ]);
  });

  it("checks the time, the time zone and the days of a calendar", () => {
    const errors = (fields: object) =>
      validateWorkspace(
        workspaceFrom({
          blocks: {
            languageVersion: 0,
            blocks: [
              {
                type: "calendar",
                fields,
                inputs: {
                  ACTIONS: {
                    block: {
                      type: "send_message",
                      fields: { CHANNEL_ID: "123456789012345678", CONTENT: "Hello" },
                    },
                  },
                },
              },
            ],
          },
        }),
      )
        .filter((issue) => issue.severity === "error")
        .map((issue) => issue.message);

    expect(errors({ HOUR: 9, MINUTE: 30, TIMEZONE: "Europe/Paris" })).toEqual([]);
    expect(errors({ TIMEZONE: "UTC", REPEAT: "monthly", DAY: 31 })).toEqual([]);
    expect(errors({ TIMEZONE: "Paris" })).toEqual([
      '"Paris" is not a time zone. Use a name such as Europe/Paris.',
    ]);
    expect(errors({ TIMEZONE: "+02:00" })).toHaveLength(1);
    expect(errors({ REPEAT: "weekly", MONDAY: false })).toEqual([
      "Tick at least one day of the week.",
    ]);
  });
});
