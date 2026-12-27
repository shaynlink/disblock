import { expect, test, type Page } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

const EDITOR = `/bots/${DEMO_BOT_ID}/blocks?mock=1`;

interface RegisteredTool {
  name: string;
  execute: (input: object) => Promise<unknown>;
}

type Assistant = typeof globalThis & {
  assistantTools: Map<string, RegisteredTool>;
  document: object;
};

/** Gives the browser an assistant: it keeps the page's tools, as Chrome does. */
async function offerAssistant(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const browser = globalThis as Assistant;
    const tools = new Map<string, RegisteredTool>();
    browser.assistantTools = tools;
    Object.defineProperty(browser.document, "modelContext", {
      value: {
        registerTool: async (tool: RegisteredTool, { signal }: { signal: AbortSignal }) => {
          if (tools.has(tool.name)) {
            throw new DOMException(`${tool.name} is registered already`, "InvalidStateError");
          }
          tools.set(tool.name, tool);
          signal.addEventListener("abort", () => tools.delete(tool.name));
        },
      },
    });
  });
}

/** Opens the editor in a browser with an assistant. */
async function openWithAssistant(page: Page): Promise<void> {
  await offerAssistant(page);
  await page.goto(EDITOR);
  await expect(onBlocks(page, /^ping$/)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => toolNames(page)).toContain("change_program");
}

const toolNames = (page: Page) =>
  page.evaluate(() => [...(globalThis as Assistant).assistantTools.keys()]);

const call = (page: Page, name: string, input: object = {}) =>
  page.evaluate(
    async ([tool, given]) => (globalThis as Assistant).assistantTools.get(tool)?.execute(given),
    [name, input] as const,
  );

const onBlocks = (page: Page, text: string | RegExp) =>
  page.locator(".blocklyBlockCanvas .blocklyText", { hasText: text });

const BYE = {
  trigger: { type: "slash_command", name: "bye", description: "Says bye", options: [] },
  actions: [{ type: "reply", content: "See you {user}!", ephemeral: false }],
};

test.describe("the browser's assistant in the editor (mock mode)", () => {
  test("changes the blocks, which the user undoes or saves", async ({ page }) => {
    const errors = watchPageErrors(page);
    await openWithAssistant(page);
    expect(await call(page, "read_bot_editor")).toMatchObject({ unsaved_changes: false });

    const change = { changes: [{ action: "add_handler", handler: BYE }] };
    expect(await call(page, "change_program", change)).toMatchObject({ saved: false });
    const notice = page.getByText("Your browser's assistant changed the blocks");
    await expect(notice).toBeVisible();
    await expect(onBlocks(page, /^bye$/)).toBeVisible();
    await expect(page.getByText("Draft saved, not live yet")).toBeVisible();

    await page.getByRole("button", { name: "Undo", exact: true }).last().click();
    await expect(onBlocks(page, /^bye$/)).toHaveCount(0);
    await expect(notice).toBeHidden();
    await expect(onBlocks(page, /^ping$/)).toBeVisible();

    await call(page, "change_program", change);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved and live")).toBeVisible();
    errors.assertClean();
  });

  test("is refused a program Discord would refuse", async ({ page }) => {
    await openWithAssistant(page);
    const empty = { changes: [{ action: "add_handler", handler: { ...BYE, actions: [] } }] };
    expect(await call(page, "change_program", empty)).toEqual({
      error: expect.stringContaining("Nothing changed"),
    });
    await expect(onBlocks(page, /^bye$/)).toHaveCount(0);
  });

  test("loses the tools once the editor is closed", async ({ page }) => {
    await openWithAssistant(page);
    await page.getByRole("link", { name: "Settings" }).first().click();
    await expect(page).toHaveURL(/\/settings/);
    await expect.poll(() => toolNames(page)).toEqual([]);
  });
});

test.describe("the browser's assistant on the public site", () => {
  test("gets tools to search the site and read its pages", async ({ page }) => {
    const errors = watchPageErrors(page);
    await offerAssistant(page);
    // The Worker answers these, not the preview server.
    await page.route("**/.well-known/search?*", (route) =>
      route.fulfill({
        contentType: "text/markdown; charset=utf-8",
        body: `# Search results\n\n${new URL(route.request().url()).search}`,
      }),
    );
    await page.goto("/fr/pricing/");
    await expect.poll(() => toolNames(page)).toEqual(["search_disblock", "read_disblock_page"]);
    expect(await call(page, "search_disblock", { query: "tickets" })).toEqual({
      markdown: "# Search results\n\n?q=tickets&lang=fr",
    });
    errors.assertClean();
  });
});
