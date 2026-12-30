import { describe, expect, it } from "vite-plus/test";
import type { Program, Statement, Trigger } from "../types.ts";
import { type SimValue, simulateHandler } from "./simulate.ts";

describe("flow simulator", () => {
  it("simulates the current-member timeout condition", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "if",
              condition: { type: "member_is_timed_out" },
              then: [{ type: "reply", content: "timed out", ephemeral: false }],
              else: [{ type: "reply", content: "active", ephemeral: false }],
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      memberTimeoutUntil: Math.floor(Date.now() / 1000) + 60,
      channelId: "111",
      channelName: "support",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("timed out");
  });

  it("simulates a positive current-user account age", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "if",
              condition: {
                type: "compare",
                op: "greater",
                left: { type: "user_account_age" },
                right: { type: "number", value: 0 },
              },
              then: [{ type: "reply", content: "aged", ephemeral: false }],
              else: [{ type: "reply", content: "new", ephemeral: false }],
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      channelId: "111",
      channelName: "support",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("aged");
  });

  it("simulates the current-member join age", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "if",
              condition: {
                type: "compare",
                op: "greater",
                left: { type: "member_join_age" },
                right: { type: "number", value: 0 },
              },
              then: [{ type: "reply", content: "aged", ephemeral: false }],
              else: [{ type: "reply", content: "new", ephemeral: false }],
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      memberJoinedAt: Math.floor(Date.now() / 1000) - 60,
      channelId: "111",
      channelName: "support",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("aged");
  });

  it("simulates current channel metadata and NSFW state", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "if",
              condition: {
                type: "compare",
                op: "equal",
                left: { type: "text", value: "{channel.nsfw}" },
                right: { type: "text", value: "true" },
              },
              then: [
                { type: "reply", content: "{channel.type}: {channel.topic}", ephemeral: false },
              ],
              else: [{ type: "reply", content: "safe", ephemeral: false }],
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      channelId: "111",
      channelName: "adult-chat",
      channelType: "GuildText",
      channelTopic: "18+ only",
      channelParentId: "222",
      channelIsNsfw: true,
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("GuildText: 18+ only");
  });

  it("simulates source message author fields", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "reply",
              content: "{message.author}|{message.author.tag}|{message.author.avatar}",
              ephemeral: false,
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      channelId: "111",
      channelName: "support",
      messageAuthorId: "987654321098765432",
      messageAuthorName: "Ada",
      messageAuthorTag: "Ada#0042",
      messageAuthorAvatar: "https://cdn.discordapp.com/avatars/987654321098765432/hash.png",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe(
      "@Ada|Ada#0042|https://cdn.discordapp.com/avatars/987654321098765432/hash.png",
    );
  });

  it("simulates triggering message attachment URLs", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "message_contains", pattern: "upload", case_sensitive: false },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "url",
              value: {
                type: "list_first",
                list: { type: "message_attachment_urls" },
              },
            },
            { type: "reply", content: "{var:url}", ephemeral: false },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      channelId: "111",
      channelName: "support",
      roleIds: [],
      messageAttachmentUrls: ["https://cdn.discordapp.com/attachments/example.png"],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("https://cdn.discordapp.com/attachments/example.png");
  });

  it("simulates structured embeds from the triggering message", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "message_contains", pattern: "embed", case_sensitive: false },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "title",
              value: {
                type: "object_get",
                object: { type: "list_first", list: { type: "message_embeds" } },
                key: { type: "text", value: "title" },
              },
            },
            { type: "reply", content: "{var:title}", ephemeral: false },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      channelId: "111",
      channelName: "support",
      roleIds: [],
      messageEmbeds: [{ title: "Welcome", description: "Read the rules" }],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("Welcome");
  });

  it("simulates a temporary message deletion delay", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "send_temporary_message",
              channel_id: "111",
              content: "Welcome {user}!",
              delete_after_seconds: 15,
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      channelId: "111",
      channelName: "support",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.kind).toBe("temporary message");
    expect(result.messages[0]?.content).toBe("Welcome @alice!");
    expect(result.trace[0]?.detail).toContain("deletes after 15s");
  });

  it("simulates removing a user's reaction", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "reaction_add" },
          actions: [
            {
              type: "remove_user_reaction",
              channel_id: "{channel.id}",
              message_id: "{message.id}",
              user_id: "{user.id}",
              emoji: "👍",
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      channelId: "111",
      channelName: "support",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.actions[0]?.summary).toBe("Removed 👍 reaction from 420000000000000042");
  });

  it("simulates original interaction response actions", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "slash_command", name: "status", description: "Status", options: [] },
          actions: [
            { type: "edit_original_interaction_response", content: "Ready {user.name}" },
            { type: "delete_original_interaction_response" },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      channelId: "111",
      channelName: "support",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.actions.map((action) => action.summary)).toEqual([
      "Edited original interaction response: Ready alice",
      "Deleted original interaction response",
    ]);
  });

  it("renders structured reaction emoji context", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "reaction_add" },
          actions: [
            {
              type: "reply",
              content: "{reaction.emoji}|{reaction.emoji.name}|{reaction.emoji.id}",
              ephemeral: false,
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      channelId: "111",
      channelName: "support",
      roleIds: [],
      reactionEmoji: "<a:wave:123456789012345678>",
      reactionEmojiName: "wave",
      reactionEmojiId: "123456789012345678",
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("<a:wave:123456789012345678>|wave|123456789012345678");
  });

  it("renders the current user avatar URL", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [{ type: "reply", content: "{user.tag}|{user.avatar}", ephemeral: false }],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      userTag: "alice#0420",
      userAvatar: "https://cdn.discordapp.com/avatars/420000000000000042/hash.png?size=1024",
      channelId: "111",
      channelName: "support",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe(
      "alice#0420|https://cdn.discordapp.com/avatars/420000000000000042/hash.png?size=1024",
    );
  });

  it("parses and serializes quoted CSV fields", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "member",
              name: "parsed",
              value: {
                type: "csv_parse",
                value: { type: "text", value: 'alpha,"bravo,charlie","delta""echo"' },
              },
            },
            {
              type: "set_variable",
              scope: "member",
              name: "serialized",
              value: {
                type: "csv_stringify",
                list: {
                  type: "csv_parse",
                  value: { type: "text", value: 'alpha,"bravo,charlie","delta""echo"' },
                },
              },
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      channelId: "111",
      channelName: "support",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.variableWrites).toEqual([
      { scope: "member", name: "parsed", value: '["alpha","bravo,charlie","delta\\"echo"]' },
      { scope: "member", name: "serialized", value: 'alpha,"bravo,charlie","delta""echo"' },
    ]);
  });

  it("evaluates conditions, variables, subflows, and created-entity chaining", () => {
    const program: Program = {
      subflows: [
        {
          name: "log_ticket",
          actions: [
            {
              type: "send_message",
              channel_id: "123456789012345678",
              content: "Opened {created.channel} ({created.channel.id}) by {user.name}",
            },
          ],
        },
      ],
      handlers: [
        {
          trigger: {
            type: "slash_command",
            name: "ticket",
            description: "Open ticket",
            options: [{ name: "topic", description: "Topic", kind: "string", required: true }],
          },
          actions: [
            {
              type: "if",
              condition: { type: "has_role", role_id: "999" },
              then: [
                { type: "reply", content: "Staff priority active", ephemeral: true },
                { type: "stop" },
              ],
              else: [
                {
                  type: "change_variable",
                  scope: "member",
                  name: "tickets",
                  by: { type: "number", value: 1 },
                },
                {
                  type: "create_channel",
                  name: "ticket-{user.name}",
                  kind: "text",
                  topic: "Topic: {option.topic}",
                },
                {
                  type: "set_channel_permission",
                  channel_id: "{created.channel.id}",
                  target_kind: "member",
                  target_id: "{user.id}",
                  preset: "allow_view_send",
                },
                { type: "call_subflow", name: "log_ticket" },
                {
                  type: "reply",
                  content: "Ticket #{member:tickets}: {created.channel} ({option.topic})",
                  ephemeral: true,
                },
              ],
            },
          ],
        },
      ],
    };

    const memberRun = simulateHandler(program, 0, {
      userName: "alice",
      userId: "420000000000000042",
      channelId: "111",
      channelName: "support",
      roleIds: [],
      options: { topic: "Billing help" },
      variables: { "member:tickets": 2 },
    });

    expect(memberRun.error).toBeNull();
    expect(memberRun.variableWrites).toEqual([{ scope: "member", name: "tickets", value: 3 }]);
    expect(memberRun.actions).toEqual([
      {
        type: "create_channel",
        summary: "Created text channel #ticket-alice (123456789012345680).",
      },
      {
        type: "set_channel_permission",
        summary: "Set allow_view_send on channel 123456789012345680 for member 420000000000000042.",
      },
    ]);
    expect(memberRun.messages.map((m) => m.content)).toEqual([
      "Opened #ticket-alice (123456789012345680) by alice",
      "Ticket #3: #ticket-alice (Billing help)",
    ]);
    expect(memberRun.trace.map((step) => step.outcome)).toEqual([
      "branch_else",
      "ran",
      "ran",
      "ran",
      "subflow",
      "ran",
      "ran",
    ]);

    const staffRun = simulateHandler(program, 0, {
      userName: "mod",
      userId: "420000000000000099",
      channelId: "111",
      channelName: "support",
      roleIds: ["999"],
      options: { topic: "Test" },
      variables: {},
    });
    expect(staffRun.messages.map((m) => m.content)).toEqual(["Staff priority active"]);
    expect(staffRun.variableWrites).toEqual([]);
  });

  it("simulates webhook creation/execution, stage actions, channel updates, and typing", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "audit_log_entry_create" },
          actions: [
            { type: "create_webhook", channel_id: "{channel.id}", name: "AuditRelay" },
            {
              type: "update_webhook",
              webhook_id: "{created.webhook.id}",
              name: "Audit Relay",
              channel_id: "222",
            },
            {
              type: "execute_webhook",
              webhook_id: "{created.webhook.id}",
              username: "AuditBot",
              content: "{audit.action} on {audit.target_id} -> {created.webhook.id}",
              embeds: [],
            },
            { type: "trigger_typing", channel_id: "{channel.id}" },
            {
              type: "update_channel",
              channel_id: "{channel.id}",
              topic: "Monitored",
              slowmode_seconds: 5,
            },
            { type: "create_stage_instance", channel_id: "{channel.id}", topic: "{stage.topic}" },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "mod",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "audit",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.trigger).toBe("an audit log entry being created");
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0]?.kind).toBe("webhook (AuditBot)");
    expect(result.messages[0]?.content).toBe(
      "MemberBanAdd on 987654321012345678 -> 123456789012345684",
    );
    expect(result.actions).toEqual([
      {
        type: "create_webhook",
        summary: 'Created webhook "AuditRelay" (123456789012345684).',
      },
      {
        type: "update_webhook",
        summary: 'Updated webhook 123456789012345684 to "Audit Relay" and moved it to channel 222.',
      },
      {
        type: "trigger_typing",
        summary: "Triggered typing indicator in channel 111.",
      },
      {
        type: "update_channel",
        summary: 'Updated channel 111 (topic="Monitored", slowmode=5s).',
      },
      {
        type: "create_stage_instance",
        summary: 'Started Stage in channel 111: "Community Town Hall".',
      },
    ]);
  });

  it("simulates text ops, text replace, random choice, timestamp, and starts/ends_with", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "message_contains", pattern: "!fmt", case_sensitive: false },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "clean",
              value: {
                type: "text_op",
                op: "uppercase",
                value: {
                  type: "text_replace",
                  text: { type: "text", value: "hello {user.name}" },
                  from: { type: "text", value: "hello" },
                  to: { type: "text", value: "hey" },
                },
              },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "pick",
              value: { type: "random_choice", items: "Win, Lose" },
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
                left: { type: "variable", scope: "local", name: "clean" },
                right: { type: "text", value: "hey" },
              },
              then: [
                {
                  type: "reply",
                  content: "{var:clean} | {var:pick} | {var:ts}",
                  ephemeral: false,
                },
              ],
              else: [],
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0]?.content).toMatch(/^HEY ADA \| Win \| <t:\d+:R>$/);
  });

  it("simulates a SHA-256 text hash", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "digest",
              value: { type: "text_op", op: "sha256", value: { type: "text", value: "hello" } },
            },
            {
              type: "reply",
              content: "{var:digest}",
              ephemeral: false,
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe(
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    );
    expect(result.trace[1]?.outcome).toBe("ran");
  });

  it("simulates escaping Discord mentions without deleting them", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "safe",
              value: {
                type: "text_op",
                op: "escape_mentions",
                value: { type: "text", value: "@everyone <@123456789012345678>" },
              },
            },
            { type: "reply", content: "{var:safe}", ephemeral: false },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("@\u200beveryone <@\u200b123456789012345678>");
  });

  it("simulates a version four UUID", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "id",
              value: { type: "generate_uuid" },
            },
            { type: "reply", content: "{var:id}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("simulates an explicit boolean parser", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "enabled",
              value: { type: "parse_boolean", value: { type: "text", value: " YES " } },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "disabled",
              value: { type: "parse_boolean", value: { type: "text", value: "maybe" } },
            },
            { type: "reply", content: "{var:enabled}/{var:disabled}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("true/false");
  });

  it("simulates native value lengths", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "items",
              value: {
                type: "value_length",
                value: { type: "json_parse", value: { type: "text", value: "[1,2,3]" } },
              },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "fields",
              value: {
                type: "value_length",
                value: { type: "json_parse", value: { type: "text", value: '{"a":1,"b":2}' } },
              },
            },
            { type: "reply", content: "{var:items}/{var:fields}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("3/2");
  });

  it("simulates grouped fixed-decimal number formatting", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "price",
              value: {
                type: "format_number",
                value: { type: "decimal", value: "12345.6" },
                decimals: { type: "number", value: 2 },
              },
            },
            { type: "reply", content: "{var:price}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("12,345.60");
  });

  it("simulates UTC day boundaries", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "start",
              value: {
                type: "date_boundary",
                timestamp: { type: "number", value: 1704151800 },
                end: false,
              },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "end",
              value: {
                type: "date_boundary",
                timestamp: { type: "number", value: 1704151800 },
                end: true,
              },
            },
            { type: "reply", content: "{var:start}/{var:end}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("1704067200/1704153599");
  });

  it("simulates IANA day boundaries across daylight-saving time", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "start",
              value: {
                type: "date_boundary_timezone",
                timestamp: { type: "number", value: 1711845000 },
                timezone: { type: "text", value: "Europe/Paris" },
                end: false,
              },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "end",
              value: {
                type: "date_boundary_timezone",
                timestamp: { type: "number", value: 1711845000 },
                timezone: { type: "text", value: "Europe/Paris" },
                end: true,
              },
            },
            { type: "reply", content: "{var:start}/{var:end}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("1711839600/1711922399");
  });

  it("simulates UTC timestamps created from calendar parts", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "timestamp",
              value: {
                type: "date_from_parts",
                year: { type: "number", value: 2024 },
                month: { type: "number", value: 2 },
                day: { type: "number", value: 29 },
                hour: { type: "number", value: 12 },
                minute: { type: "number", value: 34 },
                second: { type: "number", value: 56 },
              },
            },
            { type: "reply", content: "{var:timestamp}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("1709210096");
  });

  it("simulates formatting at a fixed UTC offset", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "local_time",
              value: {
                type: "date_format_offset",
                timestamp: { type: "number", value: 1704067200 },
                offset_minutes: { type: "number", value: -300 },
                format: "date_time",
              },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "utc_time",
              value: {
                type: "date_format_offset",
                timestamp: { type: "number", value: 1704067200 },
                offset_minutes: { type: "number", value: 0 },
                format: "date_time",
              },
            },
            { type: "reply", content: "{var:local_time}/{var:utc_time}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe(
      "2023-12-31 19:00:00 UTC-05:00/2024-01-01 00:00:00 UTC",
    );
  });

  it("simulates IANA timezone formatting across daylight-saving time", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "winter",
              value: {
                type: "date_format_timezone",
                timestamp: { type: "number", value: 1704067200 },
                timezone: { type: "text", value: "Europe/Paris" },
                format: "date_time",
              },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "summer",
              value: {
                type: "date_format_timezone",
                timestamp: { type: "number", value: 1719792000 },
                timezone: { type: "text", value: "Europe/Paris" },
                format: "date_time",
              },
            },
            { type: "reply", content: "{var:winter}/{var:summer}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe(
      "2024-01-01 01:00:00 UTC+01:00/2024-07-01 02:00:00 UTC+02:00",
    );
  });

  it("simulates IANA calendar parts in local time", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "hour",
              value: {
                type: "date_part_timezone",
                timestamp: { type: "number", value: 1711845000 },
                timezone: { type: "text", value: "Europe/Paris" },
                part: "hour",
              },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "weekday",
              value: {
                type: "date_part_timezone",
                timestamp: { type: "number", value: 1711845000 },
                timezone: { type: "text", value: "Europe/Paris" },
                part: "weekday",
              },
            },
            { type: "reply", content: "{var:hour}/{var:weekday}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("1/7");
  });

  it("simulates regular-expression matches", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "matches",
              value: {
                type: "regex_matches",
                text: { type: "text", value: "hello 42" },
                pattern: { type: "text", value: "^hello \\d+$" },
              },
            },
            { type: "reply", content: "{var:matches}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("true");
  });

  it("simulates finding the first regular-expression match", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "ticket",
              value: {
                type: "regex_find_first",
                text: { type: "text", value: "Ticket #42, then #99" },
                pattern: { type: "text", value: "#\\d+" },
              },
            },
            { type: "reply", content: "{var:ticket}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("#42");
  });

  it("simulates validating regular-expression patterns", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "valid",
              value: { type: "regex_is_valid", pattern: { type: "text", value: "\\d+" } },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "invalid",
              value: { type: "regex_is_valid", pattern: { type: "text", value: "(" } },
            },
            { type: "reply", content: "{var:valid}/{var:invalid}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("true/false");
  });

  it("simulates finding all regular-expression matches", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "tickets",
              value: {
                type: "regex_find_all",
                text: { type: "text", value: "Ticket 42, then 99" },
                pattern: { type: "text", value: "\\d+" },
              },
            },
            { type: "reply", content: "{var:tickets}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe('["42","99"]');
  });

  it("simulates replacing all regular-expression matches", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "masked",
              value: {
                type: "regex_replace",
                text: { type: "text", value: "Ticket 42, then 99" },
                pattern: { type: "text", value: "\\d+" },
                replacement: { type: "text", value: "#" },
              },
            },
            { type: "reply", content: "{var:masked}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("Ticket #, then #");
  });

  it("simulates extracting a named regular-expression group", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "ticket",
              value: {
                type: "regex_named_group",
                text: { type: "text", value: "Ticket 42" },
                pattern: { type: "text", value: "Ticket (?P<id>\\d+)" },
                group: { type: "text", value: "id" },
              },
            },
            { type: "reply", content: "{var:ticket}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("42");
  });

  it("simulates checking any and all member roles", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "any",
              value: {
                type: "has_any_role",
                roles: {
                  type: "split_text",
                  text: { type: "text", value: "111,333" },
                  separator: ",",
                },
              },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "all",
              value: {
                type: "has_all_roles",
                roles: {
                  type: "split_text",
                  text: { type: "text", value: "111,222" },
                  separator: ",",
                },
              },
            },
            { type: "reply", content: "{var:any}/{var:all}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: ["111", "222"],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("true/true");
  });

  it("simulates null and defined-value checks", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "missing",
              value: { type: "null" },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "defined",
              value: { type: "is_defined", value: { type: "null" } },
            },
            { type: "reply", content: "{var:missing}/{var:defined}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("/false");
  });

  it("simulates empty native collections", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "list",
              value: { type: "empty_list" },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "object",
              value: { type: "empty_object" },
            },
            { type: "reply", content: "{var:list}/{var:object}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("[]/{}");
  });

  it("simulates appending to a native list", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "items",
              value: {
                type: "list_append_native",
                list: { type: "empty_list" },
                item: { type: "text", value: "first" },
              },
            },
            { type: "reply", content: "{var:items}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe('["first"]');
  });

  it("simulates removing all matching native list values", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "items",
              value: {
                type: "list_remove_value",
                list: {
                  type: "json_parse",
                  value: { type: "text", value: '["first","second","first"]' },
                },
                item: { type: "text", value: "first" },
              },
            },
            { type: "reply", content: "{var:items}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe('["second"]');
  });

  it("simulates formatting a Discord mention from an ID", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "staff",
              value: {
                type: "mention",
                kind: "role",
                id: { type: "text", value: "333333333333333333" },
              },
            },
            { type: "reply", content: "{var:staff}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("<@&333333333333333333>");
  });

  it("simulates creating a Discord message link", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "link",
              value: {
                type: "message_link",
                guild_id: { type: "text", value: "111111111111111111" },
                channel_id: { type: "text", value: "222222222222222222" },
                message_id: { type: "text", value: "333333333333333333" },
              },
            },
            { type: "reply", content: "{var:link}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe(
      "https://discord.com/channels/111111111111111111/222222222222222222/333333333333333333",
    );
  });

  it("simulates validating a raw Discord ID", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "valid",
              value: {
                type: "is_discord_id",
                value: { type: "text", value: "123456789012345678" },
              },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "invalid",
              value: {
                type: "is_discord_id",
                value: { type: "text", value: "<@123456789012345678>" },
              },
            },
            { type: "reply", content: "{var:valid}/{var:invalid}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("true/false");
  });

  it("simulates validating email address shapes", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "valid",
              value: { type: "is_email", value: { type: "text", value: "ada@example.com" } },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "invalid",
              value: { type: "is_email", value: { type: "text", value: "ada@example" } },
            },
            { type: "reply", content: "{var:valid}/{var:invalid}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });
    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("true/false");
  });

  it("simulates validating HTTP URL shapes", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "valid",
              value: { type: "is_url", value: { type: "text", value: "https://example.com" } },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "invalid",
              value: { type: "is_url", value: { type: "text", value: "https://user@example.com" } },
            },
            { type: "reply", content: "{var:valid}/{var:invalid}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });
    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("true/false");
  });

  it("simulates concatenating native lists", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "items",
              value: {
                type: "list_concat",
                left: {
                  type: "json_parse",
                  value: { type: "text", value: '["first",1]' },
                },
                right: {
                  type: "json_parse",
                  value: { type: "text", value: '[true,"last"]' },
                },
              },
            },
            { type: "reply", content: "{var:items}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe('["first",1,true,"last"]');
  });

  it("simulates counting matching native list values", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "count",
              value: {
                type: "list_count_value",
                list: {
                  type: "json_parse",
                  value: { type: "text", value: '["red","blue","red"]' },
                },
                item: { type: "text", value: "red" },
              },
            },
            { type: "reply", content: "{var:count}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("2");
  });

  it("simulates weighted random choice from native lists", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "pick",
              value: {
                type: "random_choice_weighted",
                items: {
                  type: "json_parse",
                  value: { type: "text", value: '["rare","common"]' },
                },
                weights: {
                  type: "json_parse",
                  value: { type: "text", value: "[0,5]" },
                },
              },
            },
            { type: "reply", content: "{var:pick}", ephemeral: false },
          ],
        },
      ],
    };
    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("common");
  });

  it("simulates repeat, for_each, break/continue, ternary, coalesce, concat, is_empty, and var_exists", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "message_contains", pattern: "!suite", case_sensitive: false },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "prefix",
              value: {
                type: "coalesce",
                value: { type: "text", value: "   " },
                fallback: {
                  type: "ternary",
                  condition: {
                    type: "var_exists",
                    scope: "member",
                    name: "badge",
                  },
                  when_true: { type: "text", value: "VIP" },
                  when_false: { type: "text", value: "User" },
                },
              },
            },
            {
              type: "repeat",
              count: { type: "number", value: 4 },
              index_var: "idx",
              do: [
                {
                  type: "if",
                  condition: {
                    type: "compare",
                    op: "equal",
                    left: { type: "variable", scope: "local", name: "idx" },
                    right: { type: "number", value: 2 },
                  },
                  then: [{ type: "continue" }],
                  else: [],
                },
                {
                  type: "if",
                  condition: {
                    type: "compare",
                    op: "equal",
                    left: { type: "variable", scope: "local", name: "idx" },
                    right: { type: "number", value: 4 },
                  },
                  then: [{ type: "break" }],
                  else: [],
                },
                {
                  type: "set_variable",
                  scope: "local",
                  name: "acc",
                  value: {
                    type: "text_concat",
                    left: {
                      type: "coalesce",
                      value: { type: "variable", scope: "local", name: "acc" },
                      fallback: { type: "text", value: "" },
                    },
                    right: { type: "variable", scope: "local", name: "idx" },
                  },
                },
              ],
            },
            {
              type: "for_each",
              list: { type: "text", value: "alpha, , beta" },
              separator: ",",
              item_var: "tag",
              do: [
                {
                  type: "set_variable",
                  scope: "local",
                  name: "joined",
                  value: {
                    type: "text_concat",
                    left: {
                      type: "ternary",
                      condition: {
                        type: "is_empty",
                        value: { type: "variable", scope: "local", name: "joined" },
                      },
                      when_true: { type: "text", value: "" },
                      when_false: {
                        type: "text_concat",
                        left: { type: "variable", scope: "local", name: "joined" },
                        right: { type: "text", value: "/" },
                      },
                    },
                    right: { type: "variable", scope: "local", name: "tag" },
                  },
                },
              ],
            },
            {
              type: "reply",
              content: "{var:prefix}:{var:acc}:{var:joined}",
              ephemeral: false,
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: { "member:badge": "gold" },
    });

    expect(result.error).toBeNull();
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0]?.content).toBe("VIP:13:alpha/beta");
  });

  it("simulates cooldown persistence across consecutive runs and list operations", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "slash_command", name: "daily", description: "Daily", options: [] },
          actions: [
            {
              type: "cooldown",
              scope: "member",
              key: "daily",
              seconds: { type: "number", value: 120 },
              on_cooldown: [
                {
                  type: "reply",
                  content: "Wait {cooldown.remaining}s ({cooldown.until})",
                  ephemeral: true,
                },
                { type: "stop" },
              ],
            },
            {
              type: "set_variable",
              scope: "member",
              name: "bag",
              value: {
                type: "list_append",
                list: { type: "variable", scope: "member", name: "bag" },
                separator: ",",
                item: { type: "text", value: "gem" },
                unique: true,
              },
            },
            {
              type: "set_variable",
              scope: "member",
              name: "bag",
              value: {
                type: "list_append",
                list: { type: "variable", scope: "member", name: "bag" },
                separator: ",",
                item: { type: "text", value: "coin" },
                unique: true,
              },
            },
            {
              type: "set_variable",
              scope: "member",
              name: "bag",
              value: {
                type: "list_remove",
                list: { type: "variable", scope: "member", name: "bag" },
                separator: ",",
                item: { type: "text", value: "GEM" },
                case_sensitive: false,
              },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "len",
              value: {
                type: "list_length",
                list: { type: "variable", scope: "member", name: "bag" },
                separator: ",",
              },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "first",
              value: {
                type: "list_get",
                list: { type: "variable", scope: "member", name: "bag" },
                separator: ",",
                index: { type: "number", value: 1 },
              },
            },
            {
              type: "set_variable",
              scope: "local",
              name: "has",
              value: {
                type: "list_contains",
                list: { type: "variable", scope: "member", name: "bag" },
                separator: ",",
                item: { type: "text", value: "coin" },
                case_sensitive: true,
              },
            },
            {
              type: "reply",
              content: "{var:first}#{var:len}#{var:has}",
              ephemeral: false,
            },
          ],
        },
      ],
    };

    const first = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });
    expect(first.error).toBeNull();
    expect(first.messages[0]?.content).toBe("coin#1#true");

    const nextVars: Record<string, SimValue> = {};
    for (const w of first.variableWrites) {
      nextVars[`${w.scope}:${w.name}`] = w.value;
    }

    const second = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: nextVars,
    });
    expect(second.error).toBeNull();
    expect(second.messages).toHaveLength(1);
    expect(second.messages[0]?.ephemeral).toBe(true);
    expect(second.messages[0]?.content).toMatch(/^Wait \d+s \(<t:\d+:R>\)$/);
  });

  it("evaluates has_permission including Administrator override", () => {
    const program: Program = {
      handlers: [
        {
          trigger: {
            type: "slash_command",
            name: "purge",
            description: "Purge",
            options: [],
            default_permission: "manage_messages",
          },
          actions: [
            {
              type: "if",
              condition: { type: "has_permission", permission: "manage_messages" },
              then: [{ type: "reply", content: "Allowed", ephemeral: false }],
              else: [{ type: "reply", content: "Denied", ephemeral: true }],
            },
          ],
        },
      ],
    };

    const denied = simulateHandler(program, 0, {
      userName: "bob",
      userId: "420000000000000002",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });
    expect(denied.messages[0]?.content).toBe("Denied");

    const allowedAdmin = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      memberPermissions: ["administrator"],
      options: {},
      variables: {},
    });
    expect(allowedAdmin.messages[0]?.content).toBe("Allowed");
  });

  it("simulates external HTTP requests and expands {http.*} JSON placeholders", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "slash_command", name: "weather", description: "Weather", options: [] },
          actions: [
            {
              type: "http_request",
              method: "get",
              url: "https://api.example.com/weather",
              query: "user={user.name}\nunits=metric",
            },
            {
              type: "reply",
              content:
                "status={http.status} ok={http.ok} city={http.json.location.name} score={http.json.items.0.score} etag={http.header.ETag} cookie={http.header.Set-Cookie}",
              ephemeral: false,
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
      httpResponse: {
        status: 201,
        body: '{"location":{"name":"Paris"},"items":[{"score":99}]}',
        headers: { ETag: "weather-v1", "Set-Cookie": "secret-session" },
      },
    });

    expect(result.error).toBeNull();
    expect(result.actions).toContainEqual({
      type: "http_request",
      summary: "GET https://api.example.com/weather?user=ada&units=metric → 201",
    });
    expect(result.messages[0]?.content).toBe(
      "status=201 ok=true city=Paris score=99 etag=weather-v1 cookie=",
    );
  });

  it("simulates a structured HTTP JSON body", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "http_request",
              method: "post",
              url: "https://api.example.com/events",
              json_body: {
                type: "object_create",
                key: { type: "text", value: "event" },
                value: { type: "text", value: "member_join" },
              },
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.actions).toContainEqual({
      type: "http_request",
      summary: "POST https://api.example.com/events → 200",
    });
  });

  it("simulates debug logs without exposing server-scoped values", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "slash_command", name: "debug", description: "Debug", options: [] },
          actions: [
            { type: "debug_log", message: "member={member:xp} token={server:token}" },
            { type: "trace_branch", label: "reward-{server:token}" },
            {
              type: "measure_duration",
              label: "notification",
              actions: [
                {
                  type: "increment_metric",
                  name: "notifications",
                  by: { type: "number", value: 1 },
                },
              ],
            },
            {
              type: "sample",
              rate_percent: 100,
              actions: [{ type: "notify_owner", message: "failed: {server:token}" }],
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: { "member:xp": 7, "server:token": "never-log-this" },
    });

    expect(result.actions).toContainEqual({
      type: "debug_log",
      summary: "Debug: member=7 token=[server value redacted]",
    });
    expect(result.actions).toContainEqual({
      type: "trace_branch",
      summary: "Trace branch: reward-[server value redacted]",
    });
    expect(result.actions).toContainEqual({
      type: "increment_metric",
      summary: "Metric notifications +1",
    });
    expect(result.actions).toContainEqual({
      type: "measure_duration",
      summary: "Measured duration: notification (simulated)",
    });
    expect(result.actions).toContainEqual({
      type: "notify_owner",
      summary: "Owner alert: failed: [server value redacted]",
    });
  });

  it("simulates incoming webhooks with payload, headers, query, and HTTP response", () => {
    const program: Program = {
      handlers: [
        {
          trigger: {
            type: "webhook_received",
            name: "orders",
            signature_algorithm: "hmac_sha256_hex",
            signature_header: "x-hub-signature-256",
          },
          actions: [
            {
              type: "set_variable",
              scope: "bot",
              name: "last_order",
              value: { type: "webhook_payload", path: { type: "text", value: "order.id" } },
            },
            {
              type: "send_message",
              channel_id: "123456789012345678",
              content:
                "[{webhook.method}] {webhook.name}: {webhook.json.order.items.0.sku} ({webhook.header.x-source}) ?src={webhook.query.source}",
            },
            {
              type: "webhook_response",
              status: 201,
              headers: "X-Handled: {webhook.header.x-source}",
              json_body: {
                type: "object_create",
                key: { type: "text", value: "header_seen" },
                value: { type: "webhook_header", name: { type: "text", value: "X-Source" } },
              },
            },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
      webhook: {
        name: "orders",
        method: "POST",
        body: '{"order":{"id":"ord_42","items":[{"sku":"PRO-1M"}]}}',
        headers: { "x-source": "stripe", Authorization: "Bearer secret" },
        query: { source: "checkout" },
      },
    });

    expect(result.error).toBeNull();
    expect(result.variableWrites).toContainEqual({
      scope: "bot",
      name: "last_order",
      value: "ord_42",
    });
    expect(result.messages[0]?.content).toBe("[POST] orders: PRO-1M (stripe) ?src=checkout");
    expect(result.webhookResponse).toEqual({
      status: 201,
      headers: [
        ["X-Handled", "stripe"],
        ["Content-Type", "application/json"],
      ],
      body: '{"header_seen":"stripe"}',
    });
  });

  it("keeps a Free bot's own footer, and adds the watermark once its placeholders are empty", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "slash_command", name: "hi", description: "Hi", options: [] },
          actions: [
            {
              type: "reply",
              content: "",
              ephemeral: false,
              embeds: [
                { title: "Hi", footer: { text: "For {user.name}" }, fields: [], timestamp: false },
              ],
            },
          ],
        },
      ],
    };
    const input = {
      userName: "ada",
      userId: "1",
      channelId: "2",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    };
    expect(simulateHandler(program, 0, input).messages[0]?.embeds?.[0]?.footer).toEqual({
      text: "For ada",
    });
    expect(
      simulateHandler(program, 0, { ...input, watermark: { iconUrl: null } }).messages[0]
        ?.embeds?.[0]?.footer,
    ).toEqual({ text: "For ada" });

    const reply = program.handlers[0]!.actions[0] as Extract<Statement, { type: "reply" }>;
    reply.embeds![0]!.footer = { text: "{option.note}" };
    expect(
      simulateHandler(program, 0, { ...input, options: { note: "" }, watermark: { iconUrl: null } })
        .messages[0]?.embeds?.[0]?.footer,
    ).toEqual({ text: "Made with Disblock" });
  });

  it("simulates native iteration, isolated parallel leaves, wrappers, and delayed debounce", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "member_join" },
          actions: [
            {
              type: "set_variable",
              scope: "local",
              name: "seen",
              value: { type: "text", value: "" },
            },
            {
              type: "for_each_value",
              list: { type: "json_parse", value: { type: "text", value: '[1,"two"]' } },
              item_var: "item",
              index_var: "index",
              do: [
                {
                  type: "set_variable",
                  scope: "local",
                  name: "seen",
                  value: {
                    type: "text_concat",
                    left: { type: "variable", scope: "local", name: "seen" },
                    right: {
                      type: "text_concat",
                      left: {
                        type: "text_concat",
                        left: { type: "variable", scope: "local", name: "index" },
                        right: { type: "text", value: ":" },
                      },
                      right: {
                        type: "text_concat",
                        left: { type: "variable", scope: "local", name: "item" },
                        right: { type: "text", value: ";" },
                      },
                    },
                  },
                },
              ],
            },
            {
              type: "parallel",
              actions: [
                { type: "debug_log", message: "first" },
                { type: "debug_log", message: "second" },
              ],
            },
            {
              type: "retry",
              attempts: 2,
              backoff_seconds: 1,
              actions: [{ type: "trigger_typing", channel_id: "123456789012345678" }],
            },
            {
              type: "action_timeout",
              seconds: 10,
              actions: [{ type: "trigger_typing", channel_id: "123456789012345678" }],
            },
            {
              type: "debounce",
              scope: "member",
              key: "typing",
              seconds: { type: "number", value: 5 },
              event_name: "after_typing",
              payload: { type: "empty_object" },
            },
            { type: "reply", content: "{var:seen}", ephemeral: false },
          ],
        },
      ],
    };

    const result = simulateHandler(program, 0, {
      userName: "ada",
      userId: "420000000000000001",
      channelId: "111",
      channelName: "general",
      roleIds: [],
      options: {},
      variables: {},
    });

    expect(result.error).toBeNull();
    expect(result.messages[0]?.content).toBe("0:1;1:two;");
    expect(result.actions).toContainEqual({
      type: "debounce",
      summary: 'Debounced custom event "after_typing" in 5s (member:typing).',
    });
    expect(
      result.trace.some((step) => step.stepType === "parallel" && step.outcome === "ran"),
    ).toBe(true);
  });

  it("links the steps of a later switch case to their own blocks", () => {
    const log = (message: string) => ({ type: "debug_log", message }) as const;
    const text = (value: string) => ({ type: "text", value }) as const;
    const blocksRun = (value: string) =>
      simulateHandler(
        {
          handlers: [
            {
              trigger: { type: "member_join" },
              actions: [
                {
                  type: "switch",
                  value: text(value),
                  cases: [
                    { value: text("one"), then: [log("a"), log("b")] },
                    { value: text("two"), then: [log("c")] },
                  ],
                  default: [log("d")],
                },
              ],
            },
          ],
        },
        0,
        {
          userName: "alice",
          userId: "42",
          channelId: "111",
          channelName: "support",
          roleIds: [],
          options: {},
          variables: {},
        },
        {
          handlers: [
            {
              triggerBlockId: "trigger",
              optionBlockIds: [],
              actions: [
                {
                  blockId: "switch",
                  cases: [[{ blockId: "a" }, { blockId: "b" }], [{ blockId: "c" }]],
                  else: [{ blockId: "d" }],
                },
              ],
            },
          ],
        },
      )
        .trace.filter((step) => step.stepType === "debug_log")
        .map((step) => step.blockId);

    expect(blocksRun("one")).toEqual(["a", "b"]);
    expect(blocksRun("two")).toEqual(["c"]);
    expect(blocksRun("other")).toEqual(["d"]);
  });

  it("runs the trigger for failed runs after a handler that fails", () => {
    const failing = (trigger: Trigger): Program => ({
      handlers: [
        {
          trigger,
          actions: [
            {
              type: "set_variable",
              scope: "member",
              name: "tries",
              value: { type: "number", value: 2 },
            },
            { type: "throw", message: { type: "text", value: "no luck" } },
          ],
        },
        {
          trigger: { type: "on_error" },
          actions: [
            { type: "reply", content: "{error.trigger}: {error.message}", ephemeral: true },
            { type: "debug_log", message: "{member:tries}" },
            { type: "throw", message: { type: "text", value: "again" } },
          ],
        },
      ],
    });
    const run = (trigger: Trigger) =>
      simulateHandler(failing(trigger), 0, {
        userName: "ada",
        userId: "420000000000000042",
        channelId: "111",
        channelName: "general",
        roleIds: [],
        options: {},
        variables: {},
      });

    const command = run({ type: "slash_command", name: "try", description: "Try", options: [] });
    expect(command.error).toContain("no luck");
    expect(command.messages.map((message) => message.content)).toEqual([`/try: ${command.error}`]);
    expect(command.actions.at(-1)?.summary).toBe("Debug: 2");
    // Its own failure does not run it again.
    expect(command.trace.filter((step) => step.outcome === "error")).toHaveLength(2);

    // Nobody waits for the answer of a scheduled task.
    const scheduled = run({ type: "schedule", interval: 1, unit: "hours" });
    expect(scheduled.messages).toEqual([]);
    expect(scheduled.actions.at(-1)?.summary).toBe("Debug: 2");
  });

  const input = {
    userName: "ada",
    userId: "420000000000000042",
    channelId: "111",
    channelName: "general",
    roleIds: [],
    options: {},
    variables: {},
  };
  const count = (goal: number, turns: number): Statement => ({
    type: "while",
    condition: {
      type: "compare",
      op: "less",
      left: { type: "variable", scope: "local", name: "n" },
      right: { type: "number", value: goal },
    },
    max_turns: turns,
    do: [{ type: "change_variable", scope: "local", name: "n", by: { type: "number", value: 1 } }],
  });
  const looping = (...actions: Statement[]) =>
    simulateHandler({ handlers: [{ trigger: { type: "member_join" }, actions }] }, 0, input);

  it("runs a while loop until its condition is false, and fails after its last turn", () => {
    const done = looping(count(3, 5), { type: "debug_log", message: "{var:n}" });
    expect(done.error).toBeFalsy();
    expect(done.actions.at(-1)?.summary).toContain("3");
    expect(looping(count(6, 5)).error).toBe("The while loop was not over after 5 turns.");
  });

  it("ends nested loops that do too much, as the bot does", () => {
    let nested: Statement = {
      type: "change_variable",
      scope: "local",
      name: "n",
      by: { type: "number", value: 1 },
    };
    for (let depth = 0; depth < 5; depth += 1) {
      nested = { type: "repeat", count: { type: "number", value: 25 }, do: [nested] };
    }
    expect(looping(nested).error).toContain("does too much");
    expect(
      looping({ type: "try_catch", try: [nested], catch: [], error_var: "error" }).error,
    ).toContain("does too much");
  });
});
