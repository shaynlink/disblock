import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { createDevMockHandler } from "../devMock.ts";
import type { Bot, BotDetail, BotVersionSummary, Program, RestoredProgram } from "../types.ts";
import { BlockSearchDialog } from "./BlockSearchDialog.tsx";
import { DiscordPreview } from "./DiscordPreview.tsx";
import { ShortcutsDialog } from "./ShortcutsDialog.tsx";

const MOCK_BOT: Bot = {
  id: "11111111-1111-1111-1111-111111111111",
  application_id: "987654321098765432",
  name: "Mock Preview Bot",
  avatar: null,
  enabled: true,
  status: "online",
  status_detail: null,
  created_at: "2026-11-30T00:00:00Z",
};

describe("DiscordPreview and Editor dialog rendering with mocks", () => {
  it("renders rich responses, Lot 1-3 placeholders, components, and error states", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "channel_create" },
          actions: [
            {
              type: "send_message",
              channel_id: "123456789012345678",
              content:
                "Created {created.channel} in #{channel.name} with {created.role}, invite {created.invite.url}, event {created.event.id}",
              embeds: [
                {
                  title: "Ticket Opened",
                  description: "Assigned to {user}",
                  color: "#5865f2",
                  fields: [{ name: "Role", value: "{role.name}", inline: true }],
                  timestamp: true,
                },
              ],
              components: [
                {
                  type: "buttons",
                  buttons: [
                    {
                      type: "action",
                      id: "close_ticket",
                      label: "Close",
                      style: "danger",
                      disabled: false,
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          trigger: { type: "invite_delete" },
          actions: [
            {
              type: "edit_message",
              channel_id: "123456789012345678",
              message_id: "222222222222222222",
              content: "Invite rotated",
            },
          ],
        },
      ],
    };

    const html = renderToStaticMarkup(
      <DiscordPreview bot={MOCK_BOT} program={program} error={null} />,
    );
    expect(html).toContain("Mock Preview Bot");
    expect(html).toContain("#ticket-sample in #general with @New Role");
    expect(html).toContain("https://discord.gg/xyz789");
    expect(html).toContain("123456789012345683");
    expect(html).toContain("Ticket Opened");
    expect(html).toContain("Moderators");
    expect(html).toContain("Close");
    expect(html).toContain("Invite rotated");

    const errorHtml = renderToStaticMarkup(
      <DiscordPreview bot={MOCK_BOT} program={null} error="Missing message text" />,
    );
    expect(errorHtml).toContain("Finish the incomplete connected block");
    expect(errorHtml).toContain("Missing message text");
  });

  it("renders BlockSearchDialog and ShortcutsDialog without DOM crashes", () => {
    const searchHtml = renderToStaticMarkup(
      <BlockSearchDialog
        open
        initialMode="add"
        workspaceBlocks={[]}
        onClose={() => {}}
        onInsertBlock={() => {}}
        onFocusBlock={() => {}}
      />,
    );
    expect(searchHtml).toContain("Block palette");
    expect(searchHtml).toContain("Events &amp; Invites");

    const shortcutsHtml = renderToStaticMarkup(<ShortcutsDialog open onClose={() => {}} />);
    expect(shortcutsHtml).toContain("Navigation &amp; palette");
    expect(shortcutsHtml).toContain("Duplicate selected block");
  });

  it("supports stateful save, version listing, and restore via createDevMockHandler", async () => {
    const mockApi = createDevMockHandler();
    const bots = await mockApi.request<Bot[]>("GET", "/bots");
    expect(bots).toHaveLength(1);
    const botId = bots[0]!.id;

    const initialDetail = await mockApi.request<BotDetail>("GET", `/bots/${botId}`);
    expect(initialDetail.name).toBe("Disblock Demo Bot");

    const updatedProgram: Program = {
      handlers: [
        {
          trigger: { type: "role_create" },
          actions: [
            {
              type: "send_message",
              channel_id: "222333444555666777",
              content: "Role {role.name} created!",
            },
          ],
        },
      ],
    };
    await mockApi.request<void>("PUT", `/bots/${botId}/program`, {
      workspace: { blocks: { languageVersion: 0, blocks: [] } },
      program: updatedProgram,
    });

    const versions = await mockApi.request<BotVersionSummary[]>("GET", `/bots/${botId}/versions`);
    expect(versions).toHaveLength(3);
    expect(versions[0]?.summary).toBe("Saved 1 handler(s)");

    const restored = await mockApi.request<RestoredProgram>(
      "POST",
      `/bots/${botId}/versions/1/restore`,
    );
    expect(restored.version.summary).toBe("Restored v1");
    expect(restored.program.handlers[0]?.trigger.type).toBe("slash_command");
  });
});
