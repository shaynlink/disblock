import { describe, expect, it } from "vite-plus/test";
import type { Statement } from "../types.ts";
import type { StatementNode } from "./generate.ts";
import { getPreviewMessages, previewText } from "./preview.ts";

describe("getPreviewMessages", () => {
  it("includes rich messages and both conditional branches in workspace order", () => {
    expect(
      getPreviewMessages({
        handlers: [
          {
            trigger: {
              type: "slash_command",
              name: "welcome",
              description: "Welcome",
              options: [],
            },
            actions: [
              {
                type: "if",
                condition: { type: "boolean", value: true },
                then: [
                  {
                    type: "reply",
                    content: "Hi {user}",
                    ephemeral: true,
                    embeds: [
                      {
                        title: "Welcome",
                        fields: [],
                        timestamp: false,
                      },
                    ],
                  },
                ],
                else: [{ type: "direct_message", member_id: "1", content: "Please try again" }],
              },
            ],
          },
        ],
      }),
    ).toEqual([
      {
        handlerIndex: 0,
        trigger: "/welcome",
        kind: "reply",
        content: "Hi {user}",
        embeds: [{ title: "Welcome", fields: [], timestamp: false }],
        components: undefined,
        ephemeral: true,
        condition: "when the condition is met",
      },
      {
        handlerIndex: 0,
        trigger: "/welcome",
        kind: "direct message",
        content: "Please try again",
        ephemeral: false,
        condition: "otherwise",
      },
    ]);
  });
});

describe("previewText", () => {
  it("renders placeholders with sample Discord data", () => {
    expect(
      previewText(
        "Hi {user.name}: {option.reason} #{member:points} {selected} [{modal.topic}] -> {target}",
      ),
    ).toBe("Hi SampleUser: example #42 First option [Submitted text] -> @TargetUser");
  });
});

describe("subflow preview expansion", () => {
  it("renders messages produced by called subflows and guards against cycles", () => {
    const messages = getPreviewMessages({
      subflows: [
        {
          name: "welcome_card",
          actions: [
            { type: "call_subflow", name: "welcome_card" },
            { type: "reply", content: "Welcome from subflow!", ephemeral: true },
          ],
        },
      ],
      handlers: [
        {
          trigger: { type: "slash_command", name: "hi", description: "Hi", options: [] },
          actions: [{ type: "call_subflow", name: "welcome_card" }],
        },
      ],
    });

    expect(messages).toEqual([
      {
        handlerIndex: 0,
        trigger: "/hi",
        kind: "reply",
        content: "Welcome from subflow!",
        embeds: undefined,
        components: undefined,
        ephemeral: true,
        condition: undefined,
      },
    ]);
  });

  it("renders channel triggers and created/channel placeholders cleanly", () => {
    const messages = getPreviewMessages({
      handlers: [
        {
          trigger: { type: "channel_create" },
          actions: [
            {
              type: "send_message",
              channel_id: "123456789012345678",
              content: "Created {created.channel} from #{channel.name}",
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
      ],
    });

    expect(messages[0]?.trigger).toBe("a channel being created");
    expect(messages[1]?.trigger).toBe("a channel being deleted");
    expect(previewText(messages[0]?.content ?? "")).toBe("Created #ticket-sample from #general");
  });

  it("renders role triggers and created/role placeholders", () => {
    const messages = getPreviewMessages({
      handlers: [
        {
          trigger: { type: "role_create" },
          actions: [
            {
              type: "send_message",
              channel_id: "123456789012345678",
              content: "Created {created.role} matching {role.name}",
            },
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
      ],
    });

    expect(messages[0]?.trigger).toBe("a role being created");
    expect(messages[1]?.trigger).toBe("a role being deleted");
    expect(previewText(messages[0]?.content ?? "")).toBe("Created @New Role matching Moderators");
  });

  it("renders edit_message, invite_delete, poll_vote_remove, and invite/event placeholders", () => {
    const messages = getPreviewMessages({
      handlers: [
        {
          trigger: { type: "invite_delete" },
          actions: [
            {
              type: "edit_message",
              channel_id: "123456789012345678",
              message_id: "222222222222222222",
              content: "Invite {created.invite.url} for event {created.event.id}",
            },
          ],
        },
        {
          trigger: { type: "poll_vote_remove" },
          actions: [
            {
              type: "send_message",
              channel_id: "123456789012345678",
              content: "Vote removed",
            },
          ],
        },
      ],
    });

    expect(messages[0]?.trigger).toBe("an invite being deleted");
    expect(messages[0]?.kind).toBe("updated message");
    expect(messages[1]?.trigger).toBe("someone removing a poll vote");
    expect(previewText(messages[0]?.content ?? "")).toBe(
      "Invite https://discord.gg/xyz789 for event 123456789012345683",
    );
  });

  it("adds the watermark of a Free bot to the last real embed without a footer", () => {
    const watermark = { iconUrl: "https://disblock.org/disblock-icon.png" };
    const embed = (title: string) => ({ title, fields: [], timestamp: false });
    const messages = getPreviewMessages(
      {
        handlers: [
          {
            trigger: { type: "slash_command", name: "post", description: "Post", options: [] },
            actions: [
              { type: "reply", content: "Plain text", ephemeral: false },
              {
                type: "send_message",
                channel_id: "1",
                content: "",
                embeds: [embed("One"), { ...embed("Two"), footer: { text: "Rules" } }],
              },
              {
                type: "send_message",
                channel_id: "1",
                content: "",
                embeds: [embed("One"), embed("Two")],
              },
              { type: "create_forum_post", channel_id: "2", title: "Thread", content: "Hi" },
              {
                type: "create_forum_post",
                channel_id: "2",
                title: "Thread",
                content: "",
                embeds: [embed("Body")],
              },
            ],
          },
        ],
      },
      null,
      watermark,
    );
    expect(messages[0]?.embeds).toBeUndefined();
    expect(messages[1]?.embeds?.map((item) => item.footer)).toEqual([undefined, { text: "Rules" }]);
    expect(messages[2]?.embeds?.map((item) => item.footer)).toEqual([
      undefined,
      { text: "Made with Disblock", icon_url: watermark.iconUrl },
    ]);
    expect(messages[3]?.embeds?.map((item) => item.footer)).toEqual([undefined]);
    expect(messages[4]?.embeds?.map((item) => item.footer)).toEqual([
      undefined,
      { text: "Made with Disblock", icon_url: watermark.iconUrl },
    ]);
  });
});

describe("messages inside the blocks that hold blocks", () => {
  const send = (content: string): Statement => ({ type: "send_message", channel_id: "1", content });
  const one = { type: "number", value: 1 } as const;
  const list = { type: "text", value: "a,b" } as const;

  /** Each message's text, condition and block. */
  function shown(statement: Statement, node?: Omit<StatementNode, "blockId">) {
    return getPreviewMessages(
      { handlers: [{ trigger: { type: "member_join" }, actions: [statement] }] },
      {
        handlers: [
          {
            triggerBlockId: "trigger",
            optionBlockIds: [],
            actions: [{ blockId: "container", ...node }],
          },
        ],
      },
    ).map(({ content, condition, blockId }) => [content, condition, blockId]);
  }

  it.each<[Statement, string | undefined]>([
    [{ type: "repeat", count: one, do: [send("a")] }, "in each repeat iteration"],
    [
      { type: "for_each", list, separator: ",", item_var: "item", do: [send("a")] },
      "for each list item",
    ],
    [{ type: "for_each_value", list, item_var: "item", do: [send("a")] }, "for each list item"],
    [
      { type: "cooldown", scope: "user", key: "k", seconds: one, on_cooldown: [send("a")] },
      "while on cooldown",
    ],
    [{ type: "transaction", actions: [send("a")] }, undefined],
    [{ type: "measure_duration", label: "l", actions: [send("a")] }, undefined],
    [{ type: "sample", rate_percent: 50, actions: [send("a")] }, undefined],
    [{ type: "parallel", actions: [send("a")] }, undefined],
    [{ type: "retry", attempts: 2, backoff_seconds: 1, actions: [send("a")] }, undefined],
    [{ type: "action_timeout", seconds: 5, actions: [send("a")] }, undefined],
  ])("shows the messages of $type", (statement, condition) => {
    expect(shown(statement, { then: [{ blockId: "block-a" }] })).toEqual([
      ["a", condition, "block-a"],
    ]);
  });

  it("shows both branches of a try/catch", () => {
    expect(
      shown(
        { type: "try_catch", try: [send("a")], catch: [send("b")], error_var: "error" },
        { then: [{ blockId: "block-a" }], else: [{ blockId: "block-b" }] },
      ),
    ).toEqual([
      ["a", undefined, "block-a"],
      ["b", "if an error occurs", "block-b"],
    ]);
  });

  it("links the messages of each case of a switch to their own block", () => {
    expect(
      shown(
        {
          type: "switch",
          value: one,
          cases: [
            { value: one, then: [{ type: "stop" }, send("a")] },
            { value: one, then: [send("b")] },
          ],
          default: [send("c")],
        },
        {
          cases: [[{ blockId: "block-stop" }, { blockId: "block-a" }], [{ blockId: "block-b" }]],
          else: [{ blockId: "block-c" }],
        },
      ),
    ).toEqual([
      ["a", "when the condition is met", "block-a"],
      ["b", "when the condition is met", "block-b"],
      ["c", "otherwise", "block-c"],
    ]);
  });

  it("keeps the condition of the block around one that always runs its actions", () => {
    expect(
      shown({
        type: "if",
        condition: one,
        then: [{ type: "transaction", actions: [send("a")] }],
        else: [],
      }),
    ).toEqual([["a", "when the condition is met", undefined]]);
  });
});
