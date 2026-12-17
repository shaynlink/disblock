import { type Page, expect, test } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

const PROGRAM = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: "slash_command",
        id: "command",
        x: 30,
        y: 40,
        fields: { NAME: "verify", DESCRIPTION: "Send a message" },
        inputs: {
          OPTIONS: {
            block: {
              type: "command_option",
              id: "option",
              fields: { NAME: "file", DESCRIPTION: "A file", KIND: "attachment" },
            },
          },
          ACTIONS: {
            block: {
              type: "send_rich_message",
              id: "message",
              inputs: {
                EMBEDS: { block: { type: "embed", id: "embed", fields: { TITLE: "Hello" } } },
              },
              next: { block: { type: "react", id: "react", fields: { EMOJI: "👍" } } },
            },
          },
        },
      },
    ],
  },
};

/** The Blockly module the page runs, whose address the dev server chooses. */
const BLOCKLY = `import(performance.getEntriesByType("resource")
  .map(({ name }) => name)
  .find((name) => name.includes("deps/blockly.js")))
  .then((module) => module.default ?? module)`;

async function openEditor(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1`);
  await expect(page.locator(".blocklySvg").first()).toBeVisible();
  await page.evaluate(`${BLOCKLY}.then((blockly) =>
    blockly.serialization.workspaces.load(${JSON.stringify(PROGRAM)}, blockly.getMainWorkspace()))`);
}

/** What the page's Blockly answers about a block, named `block` in the expression. */
async function read<T>(page: Page, id: string, expression: string): Promise<T> {
  return page.evaluate<T>(`${BLOCKLY}.then((blockly) => {
    const workspace = blockly.getMainWorkspace();
    const block = workspace.getBlockById("${id}");
    return ${expression};
  })`);
}

const valueOf = (page: Page, id: string, field: string) =>
  read<string>(page, id, `block.getFieldValue("${field}")`);

async function openField(page: Page, id: string, field: string): Promise<void> {
  // A block whose fields just changed is drawn again a moment later.
  await read<void>(page, id, "blockly.renderManagement.finishQueuedRenders()");
  const { x, y } = await read<{ x: number; y: number }>(
    page,
    id,
    `(() => {
      const box = block.getField("${field}").getSvgRoot().getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    })()`,
  );
  await page.mouse.click(x, y);
}

const FIELDS = [
  { block: "embed", field: "COLOR", kind: "a colour" },
  { block: "embed", field: "DESCRIPTION", kind: "a long text" },
  { block: "embed", field: "TITLE", kind: "a short text" },
  { block: "react", field: "EMOJI", kind: "an emoji" },
  { block: "option", field: "FILE_TYPES", kind: "a list of choices" },
] as const;

for (const { block, field, kind } of FIELDS) {
  test(`a block dragged while ${kind} is open is dropped on release`, async ({ page }) => {
    const errors = watchPageErrors(page);
    await openEditor(page);
    await openField(page, block, field);
    await expect(page.locator(".field-help")).toBeVisible();

    const grip = await read<{ x: number; y: number }>(
      page,
      block,
      `(() => {
        const box = block.getSvgRoot().querySelector(".blocklyPath").getBoundingClientRect();
        return { x: box.x + 4, y: box.y + 14 };
      })()`,
    );
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x + 40, grip.y + 10, { steps: 4 });
    await expect.poll(() => read<boolean>(page, block, "workspace.isDragging()")).toBe(true);
    await page.mouse.move(grip.x + 620, grip.y + 120, { steps: 10 });
    await page.mouse.up();
    await expect.poll(() => read<boolean>(page, block, "workspace.isDragging()")).toBe(false);
    await expect(page.locator(".field-help")).toBeHidden();

    const position = "({ ...block.getRelativeToSurfaceXY() })";
    const dropped = await read<object>(page, block, position);
    await page.mouse.move(grip.x + 300, grip.y + 300, { steps: 6 });
    expect(await read<object>(page, block, position)).toEqual(dropped);
    errors.assertClean();
  });
}

test("an open field leaves the mouse free, and gives way to the next one", async ({ page }) => {
  const errors = watchPageErrors(page);
  await openEditor(page);
  for (const { block, field } of [...FIELDS, ...FIELDS.toReversed().slice(1)]) {
    await openField(page, block, field);
    await expect(page.locator(".field-help")).toHaveCount(1);
    await page.mouse.move(900, 900, { steps: 5 });
    expect(await read<boolean>(page, block, "workspace.isDragging()")).toBe(false);
  }
  errors.assertClean();
});

test("a colour is picked, typed or taken off", async ({ page }) => {
  await openEditor(page);
  await openField(page, "embed", "COLOR");
  await page.getByRole("button", { name: "#57F287" }).click();
  expect(await valueOf(page, "embed", "COLOR")).toBe("#57F287");

  await openField(page, "embed", "COLOR");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("eb459e");
  await page.keyboard.press("Enter");
  expect(await valueOf(page, "embed", "COLOR")).toBe("#eb459e");

  await openField(page, "embed", "COLOR");
  await page.getByRole("button", { name: "No colour" }).click();
  expect(await valueOf(page, "embed", "COLOR")).toBe("");
});

test("an option only shows what its type can be limited with", async ({ page }) => {
  await openEditor(page);
  const limits = () =>
    read<string[]>(
      page,
      "option",
      `["AUTOCOMPLETE", "MIN_VALUE", "MIN_LENGTH", "CHANNEL_TYPES", "FILE_TYPES"]
        .filter((name) => block.getField(name).isVisible())`,
    );
  const setKind = (kind: string) =>
    read<void>(page, "option", `block.setFieldValue("${kind}", "KIND")`);

  expect(await limits()).toEqual(["FILE_TYPES"]);
  await setKind("string");
  expect(await limits()).toEqual(["AUTOCOMPLETE", "MIN_LENGTH"]);
  await setKind("integer");
  expect(await limits()).toEqual(["AUTOCOMPLETE", "MIN_VALUE"]);
  await setKind("boolean");
  expect(await limits()).toEqual([]);

  await read<void>(page, "option", "block.setCollapsed(true)");
  await setKind("string");
  expect(await limits()).toEqual([]);
  await read<void>(page, "option", "block.setCollapsed(false)");
  await expect.poll(limits).toEqual(["AUTOCOMPLETE", "MIN_LENGTH"]);

  await setKind("channel");
  expect(await limits()).toEqual(["CHANNEL_TYPES"]);
  await openField(page, "option", "CHANNEL_TYPES");
  await page.getByRole("checkbox", { name: "Forum" }).check();
  await page.getByRole("checkbox", { name: "Voice" }).check();
  await page.getByRole("button", { name: "Done" }).click();
  expect(await valueOf(page, "option", "CHANNEL_TYPES")).toBe("forum, voice");
});

test("file types are ticked, or typed as an extension", async ({ page }) => {
  await openEditor(page);
  await openField(page, "option", "FILE_TYPES");
  await page.getByRole("checkbox", { name: "PDF" }).check();
  const other = page.getByRole("textbox", { name: /Another type/ });
  await other.fill("application/x-unknown");
  await other.press("Enter");
  await expect(page.getByText("Type an extension, such as .psd.")).toBeVisible();
  await other.fill("PSD");
  await other.press("Enter");
  await page.getByRole("button", { name: "Done" }).click();
  expect(await valueOf(page, "option", "FILE_TYPES")).toBe(".pdf, .psd");
});

test("an emoji is found by its name, or read from a variable", async ({ page }) => {
  await openEditor(page);
  await openField(page, "react", "EMOJI");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("tad");
  await page.getByRole("button", { name: "tada" }).click();
  expect(await valueOf(page, "react", "EMOJI")).toBe("🎉");

  await openField(page, "react", "EMOJI");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("{option.file}");
  await page.keyboard.press("Enter");
  expect(await valueOf(page, "react", "EMOJI")).toBe("{option.file}");
});

test("typing in a long text hides the one drawn on its block", async ({ page }) => {
  await openEditor(page);
  await read<void>(
    page,
    "embed",
    `block.setFieldValue("A title that is much longer than what a block shows of it", "TITLE")`,
  );
  await openField(page, "embed", "TITLE");
  await expect(page.locator(".blocklyHtmlInput")).toBeVisible();
  expect(
    await read<string>(
      page,
      "embed",
      `getComputedStyle(block.getField("TITLE").getSvgRoot().querySelector("text")).visibility`,
    ),
  ).toBe("hidden");
});
