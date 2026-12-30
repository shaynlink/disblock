import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { registerBlocks, starterWorkspace } from "../blocks/blocks.ts";
import { getCapabilityForBlockType } from "../blocks/discordCapabilities.ts";
import { validateImportedWorkspaceJson } from "../blocks/workspaceJson.ts";
import { createDevMockHandler } from "../devMock.ts";
import { APP_COPY } from "../lib/i18nCopy.ts";
import { I18nContext } from "../lib/useI18n.ts";
import type {
  Bot,
  BotCapabilities,
  BotDetail,
  BotVersionSummary,
  Program,
  RestoredProgram,
  SavedProgram,
  Statement,
} from "../types.ts";
import { ActivityList } from "./ActivityList.tsx";
import { BlockDocsDialog } from "./BlockDocsDialog.tsx";
import { BlockSearchDialog } from "./BlockSearchDialog.tsx";
import { DiscordPreview } from "./DiscordPreview.tsx";
import { EditorRightPane } from "./EditorRightPane.tsx";
import { EmbedBuilderDialog } from "./EmbedBuilderDialog.tsx";
import { FlowSimulator } from "./FlowSimulator.tsx";
import { ImportExportDialog } from "./ImportExportDialog.tsx";
import { PlaceholdersPopover } from "./PlaceholdersPopover.tsx";
import { ShortcutsDialog } from "./ShortcutsDialog.tsx";
import { TemplateDialog } from "./TemplateDialog.tsx";
import { WorkspaceOutlineDialog } from "./WorkspaceOutlineDialog.tsx";

const MOCK_BOT: Bot = {
  id: "11111111-1111-1111-1111-111111111111",
  application_id: "987654321098765432",
  name: "Mock Preview Bot",
  avatar: null,
  enabled: true,
  status: "online",
  status_detail: null,
  status_detail_fr: null,
  token_rejected: false,
  presence: { status: "online", activity_type: "watching", activity_text: "for /hello" },
  created_at: "2026-11-30T00:00:00Z",
  interactions_verified_at: null,
  suspension: null,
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

  it("tags templates Free or Starter+ and opens a Free bot on a template it can save", () => {
    const dialog = (paidTemplatesAllowed: boolean) => (
      <TemplateDialog
        open
        onClose={() => {}}
        onApply={() => {}}
        hasCustomBlocks={false}
        intents={null}
        resources={null}
        paidTemplatesAllowed={paidTemplatesAllowed}
      />
    );

    const paidHtml = renderToStaticMarkup(dialog(true));
    expect(paidHtml).toContain("Ready-made templates");
    expect(paidHtml).toMatch(/<h2[^>]*>Welcome &amp; Goodbye<\/h2>/);
    expect(paidHtml).toContain(">Free<");
    expect(paidHtml).toContain(">Starter+<");
    expect(paidHtml).not.toContain("This template needs Starter, Pro, Ultra or Max");

    const freeHtml = renderToStaticMarkup(dialog(false));
    expect(freeHtml).toMatch(/<h2[^>]*>Verification Gate<\/h2>/);
    const useTemplate = /<button([^>]*)>(?:(?!<\/button>)[\s\S])*Use template/.exec(freeHtml);
    expect(useTemplate).not.toBeNull();
    expect(useTemplate?.[1]).not.toContain(' disabled=""');

    const frHtml = renderToStaticMarkup(
      <I18nContext.Provider value={{ locale: "fr", setLocale: () => {}, copy: APP_COPY.fr }}>
        {dialog(false)}
      </I18nContext.Provider>,
    );
    expect(frHtml).toContain("Modèles prêts à l&#x27;emploi");
    expect(frHtml).toContain("Utiliser le modèle");
  });

  it("previews the watermark of a Free bot with a way to remove it", () => {
    const program: Program = {
      handlers: [
        {
          trigger: { type: "slash_command", name: "rules", description: "Rules", options: [] },
          actions: [
            {
              type: "reply",
              content: "",
              ephemeral: false,
              embeds: [{ title: "Rules", fields: [], timestamp: false }],
            },
          ],
        },
      ],
    };
    const watermark = { iconUrl: "/disblock-icon.png" };

    const freeHtml = renderToStaticMarkup(
      <DiscordPreview
        bot={MOCK_BOT}
        program={program}
        error={null}
        watermark={watermark}
        onUpgrade={() => {}}
        embedded
      />,
    );
    expect(freeHtml.match(/Made with Disblock/g)).toHaveLength(2);
    expect(freeHtml).toContain('src="/disblock-icon.png"');
    expect(freeHtml).toContain(
      "Free bots add “Made with Disblock” at the end of their embeds and layouts.",
    );
    expect(freeHtml).toContain("Remove it");

    const frHtml = renderToStaticMarkup(
      <I18nContext.Provider value={{ locale: "fr", setLocale: () => {}, copy: APP_COPY.fr }}>
        <DiscordPreview bot={MOCK_BOT} program={program} error={null} watermark={watermark} />
      </I18nContext.Provider>,
    );
    expect(frHtml).toContain("Les bots Free ajoutent « Made with Disblock »");
    expect(frHtml).not.toContain("Le retirer");

    const paidHtml = renderToStaticMarkup(
      <DiscordPreview bot={MOCK_BOT} program={program} error={null} embedded />,
    );
    expect(paidHtml).toContain("Rules");
    expect(paidHtml).not.toContain("Made with Disblock");

    const ownFooter = structuredClone(program);
    const reply = ownFooter.handlers[0]!.actions[0] as Extract<Statement, { type: "reply" }>;
    reply.embeds![0]!.footer = { text: "Be kind" };
    const ownFooterHtml = renderToStaticMarkup(
      <DiscordPreview
        bot={MOCK_BOT}
        program={ownFooter}
        error={null}
        watermark={watermark}
        onUpgrade={() => {}}
        embedded
      />,
    );
    expect(ownFooterHtml).toContain("Be kind");
    expect(ownFooterHtml).not.toContain("Made with Disblock");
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
    expect(searchHtml).toContain("Search blocks, snippets, templates, placeholders and docs");
    expect(searchHtml).toContain("Invites &amp; scheduled events");

    expect(searchHtml).not.toContain("Needs Starter, Pro, Ultra or Max");

    const freeSearchHtml = renderToStaticMarkup(
      <BlockSearchDialog
        open
        initialMode="add"
        workspaceBlocks={[]}
        markPaidBlocks
        onClose={() => {}}
        onInsertBlock={() => {}}
        onFocusBlock={() => {}}
      />,
    );
    expect(freeSearchHtml).toContain("Needs Starter, Pro, Ultra or Max");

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
    expect(initialDetail.program_version).toBe(2);

    const capabilities = await mockApi.request<BotCapabilities>(
      "GET",
      `/bots/${botId}/capabilities`,
    );
    expect(capabilities.program_version).toBe(2);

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
      version: 2,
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
    expect(restored.environment).toBe("production");
    expect(restored.program.handlers[0]?.trigger.type).toBe("slash_command");
  });

  it("renders EditorRightPane tabs, FlowSimulator, PlaceholdersPopover, and validates Import/Export JSON", () => {
    const sampleProgram: Program = {
      handlers: [
        {
          trigger: {
            type: "slash_command",
            name: "ping",
            description: "Check latency",
            options: [{ name: "note", description: "Note", kind: "string", required: false }],
          },
          actions: [{ type: "reply", content: "Pong {user} {option.note}", ephemeral: true }],
        },
      ],
    };

    const rightPanePreviewHtml = renderToStaticMarkup(
      <EditorRightPane bot={MOCK_BOT} program={sampleProgram} error={null} activeTab="preview" />,
    );
    expect(rightPanePreviewHtml).toContain("Preview");
    expect(rightPanePreviewHtml).toContain("Simulate");
    expect(rightPanePreviewHtml).toContain("JSON");
    expect(rightPanePreviewHtml).toContain("Pong @SampleUser");

    const rightPaneJsonHtml = renderToStaticMarkup(
      <EditorRightPane bot={MOCK_BOT} program={sampleProgram} error={null} activeTab="json" />,
    );
    expect(rightPaneJsonHtml).toContain("1 handler");
    expect(rightPaneJsonHtml).toContain("&quot;name&quot;: &quot;ping&quot;");

    const blockInspectorHtml = renderToStaticMarkup(
      <EditorRightPane
        bot={MOCK_BOT}
        program={sampleProgram}
        error={null}
        activeTab="block"
        selectedBlock={{
          blockId: "trigger-1",
          type: "slash_command",
          category: "interactions",
          colour: "#5b80a5",
          label: "/ping",
          isTrigger: true,
          disabled: false,
          description: "Runs when a member uses this slash command.",
          canRun: true,
          capability: getCapabilityForBlockType("slash_command"),
        }}
        onDuplicateBlock={() => {}}
        onToggleBlockEnabled={() => {}}
        onTestBlock={() => {}}
      />,
    );
    expect(blockInspectorHtml).toContain("/ping");
    expect(blockInspectorHtml).toContain("Test this trigger");
    expect(blockInspectorHtml).toContain("Duplicate");
    expect(blockInspectorHtml).toContain("Every plan");
    expect(blockInspectorHtml).not.toContain("Upgrade this bot");

    const lockedInspectorHtml = renderToStaticMarkup(
      <EditorRightPane
        bot={MOCK_BOT}
        program={sampleProgram}
        error={null}
        activeTab="block"
        plan="free"
        onUpgrade={() => {}}
        selectedBlock={{
          blockId: "trigger-2",
          type: "member_join",
          category: "gateway-events",
          colour: "#5b80a5",
          label: "Member joins",
          isTrigger: true,
          disabled: false,
          description: "Runs when a member joins the server.",
          canRun: true,
          capability: getCapabilityForBlockType("member_join"),
        }}
      />,
    );
    expect(lockedInspectorHtml).toContain("Starter, Pro, Ultra or Max");
    expect(lockedInspectorHtml).toContain("Upgrade this bot");

    const simHtml = renderToStaticMarkup(
      <FlowSimulator bot={MOCK_BOT} program={sampleProgram} error={null} />,
    );
    expect(simHtml).toContain("/ping");
    expect(simHtml).toContain("note (string)");
    expect(simHtml).toContain("Run simulation");

    const placeholdersHtml = renderToStaticMarkup(<PlaceholdersPopover open />);
    expect(placeholdersHtml).toContain("Everything a text can show between braces");
    expect(placeholdersHtml).toContain("{created.channel.id}");
    expect(placeholdersHtml).toContain("{server:NAME}");

    const importExportHtml = renderToStaticMarkup(
      <ImportExportDialog
        open
        botName={MOCK_BOT.name}
        onClose={() => {}}
        getWorkspaceState={() => starterWorkspace}
        onImportWorkspace={() => {}}
      />,
    );
    expect(importExportHtml).toContain("Download .disblock.json");
    expect(importExportHtml).toContain("Replace workspace");

    registerBlocks();
    const validImport = validateImportedWorkspaceJson(
      JSON.stringify({
        format: "disblock-workspace",
        version: 1,
        workspace: starterWorkspace("en"),
      }),
    );
    expect("workspace" in validImport).toBe(true);
    if ("workspace" in validImport) {
      expect(validImport.handlerCount).toBe(1);
      expect(validImport.error).toBeNull();
    }

    const invalidImport = validateImportedWorkspaceJson("{bad json");
    expect("error" in invalidImport).toBe(true);
  });

  it("renders WorkspaceOutlineDialog, snippet search mode, and auto-run interactive FlowSimulator", () => {
    const snippetsSearchHtml = renderToStaticMarkup(
      <BlockSearchDialog
        open
        initialMode="snippets"
        workspaceBlocks={[]}
        onClose={() => {}}
        onInsertBlock={() => {}}
        onInsertSnippet={() => {}}
        onFocusBlock={() => {}}
      />,
    );
    expect(snippetsSearchHtml).toContain("Snippets");
    expect(snippetsSearchHtml).toContain("Staff role guard");
    expect(snippetsSearchHtml).toContain("Private ticket channel + intro");

    const outlineHtml = renderToStaticMarkup(
      <WorkspaceOutlineDialog
        open
        outline={{
          handlers: [
            {
              blockId: "b1",
              type: "slash_command",
              label: "/ticket",
              actionCount: 2,
              handlerIndex: 0,
              collapsed: false,
              disabled: false,
            },
          ],
          subflows: [
            {
              blockId: "s1",
              name: "log_action",
              unnamed: false,
              actionCount: 1,
              callerCount: 1,
              collapsed: false,
              disabled: false,
            },
          ],
          variables: [
            {
              scope: "member",
              name: "xp",
              reads: 1,
              writes: 1,
              checks: 0,
              loopWrites: 0,
              blockIds: ["b1"],
            },
          ],
          orphans: [
            {
              kind: "missing_button_handler",
              targetId: "close_ticket",
              sourceBlockId: "btn1",
              sourceType: "component_button",
            },
          ],
          links: [
            { from: "handler:b1", to: "subflow:log_action", kind: "calls" },
            { from: "subflow:log_action", to: "var:member:xp", kind: "writes" },
          ],
        }}
        usage={
          new Map([
            ["subflow:log_action", ["b1"]],
            ["var:member:xp", []],
          ])
        }
        onClose={() => {}}
        onFocusBlock={() => {}}
        onCreateMissingTarget={() => {}}
        onRenameVariable={() => ({ ok: true, blocks: 1, placeholders: 0 })}
      />,
    );
    expect(outlineHtml).toContain("Workspace outline");
    expect(outlineHtml).toContain("/ticket");
    expect(outlineHtml).toContain("log_action");
    expect(outlineHtml).toContain("Unlinked targets (1)");
    expect(outlineHtml).toContain("Used by /ticket");

    const renameHtml = renderToStaticMarkup(
      <WorkspaceOutlineDialog
        open
        outline={{
          handlers: [],
          subflows: [],
          variables: [
            {
              scope: "member",
              name: "xp",
              reads: 1,
              writes: 1,
              checks: 0,
              loopWrites: 0,
              blockIds: ["b1"],
            },
          ],
          orphans: [],
          links: [],
        }}
        onClose={() => {}}
        onFocusBlock={() => {}}
        onCreateMissingTarget={() => {}}
        onRenameVariable={() => ({ ok: true, blocks: 1, placeholders: 0 })}
        initialRename={{ scope: "member", name: "xp" }}
      />,
    );
    expect(renameHtml).toContain('aria-selected="true"');
    expect(renameHtml).toContain("New name for member:xp");

    const interactiveProgram: Program = {
      handlers: [
        {
          trigger: { type: "slash_command", name: "panel", description: "Open", options: [] },
          actions: [
            {
              type: "reply",
              content: "Choose action:",
              ephemeral: true,
              components: [
                {
                  type: "buttons",
                  buttons: [
                    {
                      type: "action",
                      id: "open_btn",
                      label: "Open Ticket",
                      style: "primary",
                      disabled: false,
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const autoSimHtml = renderToStaticMarkup(
      <FlowSimulator
        bot={MOCK_BOT}
        program={interactiveProgram}
        error={null}
        initialHandlerIndex={0}
        autoRunOnMount
      />,
    );
    expect(autoSimHtml).toContain("Choose action:");
    expect(autoSimHtml).toContain("Simulate click on button &quot;open_btn&quot;");
    expect(autoSimHtml).toContain('aria-label="Trace (1)"');
    expect(autoSimHtml).toContain('aria-label="Tests (0)"');

    const embedBuilderHtml = renderToStaticMarkup(
      <EmbedBuilderDialog open bot={MOCK_BOT} onClose={() => {}} onInsertStack={() => {}} />,
    );
    expect(embedBuilderHtml).toContain("Visual Embed &amp; Rich Message Studio");
    expect(embedBuilderHtml).toContain("Insert block stack");

    const activityHtml = renderToStaticMarkup(
      <ActivityList
        entries={[
          {
            id: 42,
            trigger: "/panel",
            success: false,
            error: "Missing Permissions (HTTP 403)",
            error_fr: null,
            duration_ms: 91,
            created_at: "2026-11-30T15:00:00Z",
          },
        ]}
        program={interactiveProgram}
        onReplay={() => {}}
      />,
    );
    expect(activityHtml).toContain("Run #42");
    expect(activityHtml).toContain("Missing Permissions (HTTP 403)");
    expect(activityHtml).toContain("Replay");

    const markdownWebhookProgram: Program = {
      handlers: [
        {
          trigger: { type: "audit_log_entry_create" },
          actions: [
            {
              type: "execute_webhook",
              webhook_id: "123456789012345678",
              username: "Audit Relay",
              content:
                "**{audit.action}** ||secret|| `code` <t:1700000120:R> <@123456789012345678>",
              embeds: [],
            },
          ],
        },
      ],
    };
    const mdHtml = renderToStaticMarkup(
      <DiscordPreview bot={MOCK_BOT} program={markdownWebhookProgram} error={null} />,
    );
    expect(mdHtml).toContain("Audit Relay");
    expect(mdHtml).toContain("Webhook");
    expect(mdHtml).toContain("<strong");
    expect(mdHtml).toContain("MemberBanAdd");
    expect(mdHtml).toContain("<time");
    expect(mdHtml).toContain("@user-5678");
  });

  it("handles void mutation endpoints cleanly in devMock", async () => {
    const mock = createDevMockHandler();
    const initial = await mock.request<BotDetail>("GET", `/bots/${MOCK_BOT.id}`);
    expect(initial.program.handlers).toHaveLength(1);

    await expect(
      mock.request<void>("PATCH", `/bots/${MOCK_BOT.id}`, { enabled: false }),
    ).resolves.toBeUndefined();
    await expect(
      mock.request<SavedProgram>("PUT", `/bots/${MOCK_BOT.id}/program`, {
        version: 2,
        workspace: {},
        program: { handlers: [] },
      }),
    ).resolves.toEqual({ environment: "production", version: 3 });

    const versions = await mock.request<BotVersionSummary[]>(
      "GET",
      `/bots/${MOCK_BOT.id}/versions`,
    );
    expect(versions[0]?.version).toBe(3);
    await expect(mock.request<void>("DELETE", `/bots/${MOCK_BOT.id}`)).resolves.toBeUndefined();
  });

  it("renders BlockDocsDialog with block reference, placeholders, and support guide", () => {
    const html = renderToStaticMarkup(
      <BlockDocsDialog open={true} onClose={() => {}} onInsertBlock={() => {}} />,
    );
    expect(html).toContain("Block Reference &amp; Support");
    expect(html).toContain("the member can Manage Messages");
    expect(html).toContain("All categories");
  });

  it("renders authenticated editor components in French via I18nContext", () => {
    const frHtml = renderToStaticMarkup(
      <I18nContext.Provider value={{ locale: "fr", setLocale: () => {}, copy: APP_COPY.fr }}>
        <EditorRightPane bot={MOCK_BOT} program={{ handlers: [] }} error={null} />
      </I18nContext.Provider>,
    );
    expect(frHtml).toContain("Aperçu");
    expect(frHtml).toContain("Simuler");
    expect(Object.keys(APP_COPY.fr)).toEqual(Object.keys(APP_COPY.en));
  });
});
