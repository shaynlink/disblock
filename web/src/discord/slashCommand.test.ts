import { describe, expect, it } from "vite-plus/test";
import { DISCORD_LIMITS } from "./discordLimits.ts";
import {
  COMMAND_PERMISSION_VALUES,
  SlashCommandJsonError,
  type SlashCommandDraft,
  commandCharCount,
  droppedCommandEditorFields,
  parseSlashCommandJson,
  slashCommandCurl,
  slashCommandPutBodyJson,
  slashCommandToJson,
  toPendingCommandSpec,
  validateSlashCommand,
} from "./slashCommand.ts";

describe("Discord slash command builder", () => {
  it("builds, exports and round-trips a command with options and permissions", () => {
    const cmd: SlashCommandDraft = {
      name: "warn",
      description: "Warn a server member",
      default_member_permissions: COMMAND_PERMISSION_VALUES.kick_members,
      contexts: [0],
      options: [
        {
          name: "member",
          description: "Who to warn",
          kind: "user",
          required: true,
        },
        {
          name: "reason",
          description: "Why they were warned",
          kind: "string",
          required: false,
          min_length: "3",
          max_length: "200",
          choices: [{ name: "Spam", value: "spam" }],
        },
        {
          name: "points",
          description: "Warning points",
          kind: "integer",
          required: false,
          min_value: "1",
          max_value: "10",
        },
        {
          name: "log_channel",
          description: "Where to log",
          kind: "channel",
          required: false,
          channel_types: [0, 5],
        },
      ],
    };

    expect(validateSlashCommand(cmd)).toEqual([]);
    const putBody = slashCommandPutBodyJson(cmd);
    expect(putBody).toHaveLength(1);
    expect(putBody[0]).toMatchObject({
      type: 1,
      name: "warn",
      default_member_permissions: "2",
      contexts: [0],
    });
    expect(slashCommandCurl(cmd, "123456")).toContain(
      'PUT "https://discord.com/api/v10/applications/123456/commands"',
    );

    const parsed = parseSlashCommandJson(JSON.stringify(putBody));
    expect(parsed.errors).toEqual([]);
    expect(parsed.command).toEqual(cmd);

    expect(droppedCommandEditorFields(cmd)).toEqual(["contexts"]);
    const pending = toPendingCommandSpec(cmd);
    expect(pending.kind).toBe("slash_command");
    if (pending.kind === "slash_command") {
      expect(pending.default_permission).toBe("kick_members");
      expect(pending.options[3]?.channel_types).toEqual(["text", "announcement"]);
    }
  });

  it("reports JSON paths for name, ordering, nesting, choices, autocomplete and limits", () => {
    const invalid: SlashCommandDraft = {
      name: "Bad Name",
      description: "   ",
      options: [
        { name: "opt_a", description: "A", kind: "string", required: false },
        {
          name: "opt_a",
          description: "B",
          kind: "string",
          required: true,
          autocomplete: true,
          choices: [{ name: "C", value: "v".repeat(DISCORD_LIMITS.MAX_CHOICE_VALUE_LEN + 1) }],
          min_length: "10",
          max_length: "2",
        },
      ],
    };

    const errors = validateSlashCommand(invalid);
    expect(errors).toEqual(
      expect.arrayContaining([
        { path: "name", code: "invalid_name" },
        { path: "description", code: "invalid_description" },
        { path: "options[1].name", code: "duplicate_option", value: "opt_a" },
        { path: "options[1].required", code: "required_after_optional", value: "opt_a" },
        { path: "options[1].autocomplete", code: "choices_autocomplete_conflict" },
        {
          path: "options[1].choices[0].value",
          code: "invalid_choice_value",
          value: DISCORD_LIMITS.MAX_CHOICE_VALUE_LEN,
        },
        { path: "options[1].min_length", code: "min_exceeds_max" },
      ]),
    );
  });

  it("enforces subcommand group nesting and mixing rules", () => {
    const nestedGroup = parseSlashCommandJson(
      JSON.stringify({
        name: "admin",
        description: "Admin tools",
        options: [
          {
            type: 2,
            name: "group",
            description: "Group",
            options: [
              {
                type: 2,
                name: "inner",
                description: "Too deep",
                options: [],
              },
            ],
          },
        ],
      }),
    );
    expect(nestedGroup.errors).toContainEqual({
      path: "options[0].options[0].type",
      code: "nested_group",
    });

    const mixed = validateSlashCommand({
      name: "mix",
      description: "Mixed",
      options: [
        { name: "sub", description: "Sub", kind: "subcommand", required: false, options: [] },
        { name: "arg", description: "Arg", kind: "string", required: false },
      ],
    });
    expect(mixed).toContainEqual({ path: "options[1].type", code: "mixed_subcommands" });
  });

  it("enforces the 4,000-character command budget at both edges", () => {
    const choiceName = "a".repeat(DISCORD_LIMITS.MAX_CHOICE_NAME_LEN);
    const choiceValue = "b".repeat(DISCORD_LIMITS.MAX_CHOICE_VALUE_LEN);
    const exactCmd: SlashCommandDraft = {
      name: "cmd",
      description: "d".repeat(94),
      options: [
        {
          name: "opt",
          description: "x".repeat(100),
          kind: "string",
          required: false,
          choices: Array.from({ length: 19 }, () => ({ name: choiceName, value: choiceValue })),
        },
      ],
    };
    expect(commandCharCount(exactCmd)).toBe(DISCORD_LIMITS.MAX_COMMAND_TOTAL_LEN);
    expect(validateSlashCommand(exactCmd)).toEqual([]);

    const overCmd: SlashCommandDraft = {
      ...exactCmd,
      description: "d".repeat(95),
    };
    expect(commandCharCount(overCmd)).toBe(DISCORD_LIMITS.MAX_COMMAND_TOTAL_LEN + 1);
    expect(validateSlashCommand(overCmd)).toContainEqual({
      path: "$",
      code: "command_too_long",
      value: DISCORD_LIMITS.MAX_COMMAND_TOTAL_LEN,
    });
  });

  it("rejects non-command JSON cleanly and handles subcommand conversion to Disblock", () => {
    expect(() => parseSlashCommandJson("{nope")).toThrow(SlashCommandJsonError);
    expect(() => parseSlashCommandJson("[]")).toThrow(
      expect.objectContaining({ reason: "not_a_command" }),
    );

    const subCmd: SlashCommandDraft = {
      name: "ticket",
      description: "Manage tickets",
      default_member_permissions: "8",
      nsfw: true,
      options: [
        {
          name: "staff",
          description: "Staff actions",
          kind: "subcommand_group",
          required: false,
          options: [
            {
              name: "close",
              description: "Close a ticket",
              kind: "subcommand",
              required: false,
              options: [{ name: "reason", description: "Reason", kind: "string", required: false }],
            },
          ],
        },
      ],
    };
    expect(droppedCommandEditorFields(subCmd)).toEqual([
      "nsfw",
      "root_description",
      "default_member_permissions",
    ]);
    const pending = toPendingCommandSpec(subCmd);
    expect(pending).toEqual({
      kind: "slash_subcommand",
      triggers: [
        {
          command: "ticket",
          group: "staff",
          subcommand: "close",
          description: "Close a ticket",
          options: [{ name: "reason", description: "Reason", kind: "string", required: false }],
        },
      ],
    });
    expect(slashCommandToJson(subCmd).options?.[0]?.type).toBe(2);
  });
});
