import { describe, expect, it } from "vite-plus/test";
import type { Program } from "../types.ts";
import { simulateHandler } from "./simulate.ts";

describe("flow simulator", () => {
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
});
