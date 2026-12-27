import { describe, expect, it } from "vite-plus/test";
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
