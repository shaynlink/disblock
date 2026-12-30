import { describe, expect, it } from "vite-plus/test";
import type { Program, Statement } from "../types.ts";
import {
  categorizeTrigger,
  diffPrograms,
  formatTriggerLabel,
  programRequiredIntents,
  programRequiredPermissions,
} from "./programDiff.ts";

describe("programDiff and trigger helpers", () => {
  it("categorizes and formats modern Lot 1-4 triggers accurately", () => {
    expect(categorizeTrigger({ type: "user_command", name: "Inspect" })).toBe("commands");
    expect(categorizeTrigger({ type: "modal_submit", id: "feedback" })).toBe("interactions");
    expect(categorizeTrigger({ type: "poll_vote_add" })).toBe("messages");
    expect(categorizeTrigger({ type: "voice_state_update" })).toBe("members");
    expect(categorizeTrigger({ type: "audit_log_entry_create" })).toBe("server");
    expect(categorizeTrigger({ type: "schedule", interval: 15, unit: "minutes" })).toBe(
      "schedules",
    );

    expect(
      formatTriggerLabel(
        {
          type: "slash_subcommand",
          command: "admin",
          group: "roles",
          subcommand: "grant",
          description: "Grant role",
          options: [],
        },
        "en",
      ),
    ).toBe("/admin roles grant");
    expect(formatTriggerLabel({ type: "user_command", name: "User Info" }, "en")).toBe(
      "user: User Info",
    );
    expect(formatTriggerLabel({ type: "modal_submit", id: "bug_report" }, "en")).toBe(
      "modal: bug_report",
    );
    expect(formatTriggerLabel({ type: "guild_scheduled_event", kind: "create" }, "en")).toBe(
      "event: create",
    );
  });

  it("computes added, modified, removed, and unchanged handlers and subflows", () => {
    const baseline: Program = {
      handlers: [
        {
          trigger: { type: "slash_command", name: "ping", description: "Ping", options: [] },
          actions: [{ type: "reply", content: "Pong", ephemeral: false }],
        },
        {
          trigger: { type: "slash_command", name: "old", description: "Old", options: [] },
          actions: [{ type: "reply", content: "Old", ephemeral: false }],
        },
        {
          trigger: { type: "member_join" },
          actions: [{ type: "reply", content: "Welcome!", ephemeral: false }],
        },
      ],
      subflows: [
        { name: "audit", actions: [{ type: "stop" }] },
        { name: "legacy_sf", actions: [{ type: "stop" }] },
      ],
    };

    const current: Program = {
      handlers: [
        {
          trigger: { type: "slash_command", name: "ping", description: "Ping", options: [] },
          actions: [{ type: "reply", content: "Pong!", ephemeral: true }],
        },
        {
          trigger: { type: "member_join" },
          actions: [{ type: "reply", content: "Welcome!", ephemeral: false }],
        },
        {
          trigger: { type: "modal_submit", id: "survey" },
          actions: [{ type: "reply", content: "Thanks", ephemeral: true }],
        },
      ],
      subflows: [
        { name: "audit", actions: [{ type: "stop" }] },
        { name: "notify", actions: [{ type: "stop" }] },
      ],
    };

    const diff = diffPrograms(baseline, current, "en");
    expect(diff).toEqual({
      addedHandlers: ["modal: survey"],
      modifiedHandlers: ["/ping"],
      removedHandlers: ["/old"],
      addedSubflows: ["notify"],
      modifiedSubflows: [],
      removedSubflows: ["legacy_sf"],
      addedCanvases: [],
      modifiedCanvases: [],
      removedCanvases: [],
      unchangedCount: 2,
      hasChanges: true,
    });

    expect(diffPrograms(current, current, "en").hasChanges).toBe(false);
  });

  it("detects privileged gateway intents required by a program", () => {
    expect(
      programRequiredIntents({
        handlers: [
          {
            trigger: { type: "slash_command", name: "ping", description: "Ping", options: [] },
            actions: [],
          },
        ],
      }),
    ).toEqual({ members: false, message_content: false });

    expect(
      programRequiredIntents({
        handlers: [
          { trigger: { type: "member_update" }, actions: [] },
          { trigger: { type: "message_edit" }, actions: [] },
        ],
      }),
    ).toEqual({ members: true, message_content: true });
  });

  it("computes dynamic Discord permission bitmasks and permissions for actions inside loops/subflows", () => {
    expect(
      programRequiredPermissions({
        handlers: [
          {
            trigger: { type: "slash_command", name: "hi", description: "Hi", options: [] },
            actions: [{ type: "reply", content: "Hi", ephemeral: false }],
          },
        ],
      }),
    ).toEqual({ bitmask: 268504128n, extra: [] });

    const rich = programRequiredPermissions({
      handlers: [
        { trigger: { type: "audit_log_entry_create" }, actions: [] },
        {
          trigger: { type: "slash_command", name: "mod", description: "Mod", options: [] },
          actions: [
            {
              type: "repeat",
              count: { type: "number", value: 2 },
              do: [{ type: "ban", member_id: "1", reason: "spam" }],
            },
          ],
        },
      ],
      subflows: [
        {
          name: "relay",
          actions: [
            {
              type: "execute_webhook",
              webhook_id: "1",
              content: "ok",
              embeds: [],
            },
          ],
        },
      ],
    });
    expect(rich.extra).toEqual(["BAN_MEMBERS", "VIEW_AUDIT_LOG", "MANAGE_WEBHOOKS"]);
    expect(rich.bitmask & (1n << 2n)).toBe(1n << 2n);
    expect(rich.bitmask & (1n << 29n)).toBe(1n << 29n);
    expect(rich.bitmask & (1n << 7n)).toBe(1n << 7n);
  });

  const kick: Statement = { type: "kick", member_id: "1", reason: "spam" };
  const ban: Statement = { type: "ban", member_id: "1", reason: "spam" };
  const manageRoles: Statement = { type: "delete_role", role_id: "1" };
  const one = { type: "number", value: 1 } as const;
  const list = { type: "text", value: "a,b" } as const;

  it.each<[Statement, string[]]>([
    [{ type: "if", condition: one, then: [kick], else: [ban] }, ["KICK_MEMBERS", "BAN_MEMBERS"]],
    [
      { type: "try_catch", try: [kick], catch: [ban], error_var: "error" },
      ["KICK_MEMBERS", "BAN_MEMBERS"],
    ],
    [
      {
        type: "switch",
        value: one,
        cases: [
          { value: one, then: [kick] },
          { value: one, then: [ban] },
        ],
        default: [manageRoles],
      },
      ["KICK_MEMBERS", "BAN_MEMBERS", "MANAGE_ROLES"],
    ],
    [{ type: "repeat", count: one, do: [kick] }, ["KICK_MEMBERS"]],
    [{ type: "for_each", list, separator: ",", item_var: "item", do: [kick] }, ["KICK_MEMBERS"]],
    [{ type: "for_each_value", list, item_var: "item", do: [kick] }, ["KICK_MEMBERS"]],
    [
      { type: "cooldown", scope: "user", key: "k", seconds: one, on_cooldown: [kick] },
      ["KICK_MEMBERS"],
    ],
    [{ type: "transaction", actions: [kick] }, ["KICK_MEMBERS"]],
    [{ type: "measure_duration", label: "l", actions: [kick] }, ["KICK_MEMBERS"]],
    [{ type: "sample", rate_percent: 50, actions: [kick] }, ["KICK_MEMBERS"]],
    [{ type: "parallel", actions: [kick] }, ["KICK_MEMBERS"]],
    [{ type: "retry", attempts: 2, backoff_seconds: 1, actions: [kick] }, ["KICK_MEMBERS"]],
    [{ type: "action_timeout", seconds: 5, actions: [kick] }, ["KICK_MEMBERS"]],
    [{ type: "parallel", actions: [{ type: "transaction", actions: [kick] }] }, ["KICK_MEMBERS"]],
  ])("requires the permissions of the actions inside $type", (container, extra) => {
    const program: Program = {
      handlers: [{ trigger: { type: "member_join" }, actions: [container] }],
    };
    expect(programRequiredPermissions(program).extra).toEqual(extra);
  });
});
