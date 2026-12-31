import { type Locator, type Page, expect, test } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

interface Upload {
  type: string | undefined;
  body: Buffer;
}

/** What the page uploads to the storage, which the dev server stands for. */
async function watchUploads(page: Page): Promise<Upload[]> {
  const uploads: Upload[] = [];
  await page.route("**/mock-storage/**", async (route) => {
    const request = route.request();
    uploads.push({
      type: request.headers()["content-type"],
      body: request.postDataBuffer() ?? Buffer.alloc(0),
    });
    await route.continue();
  });
  return uploads;
}

/** The width of the picture an image shows: 0 while there is none. */
const shownWidth = (image: Locator) =>
  image.evaluate<number, { naturalWidth: number }>(({ naturalWidth }) => naturalWidth);

/** A picture as a camera makes it: larger than what is kept. */
async function picture(page: Page, colour: string): Promise<Buffer> {
  const address = await page.evaluate<string>(`(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 3000;
    canvas.height = 1500;
    const context = canvas.getContext("2d");
    context.fillStyle = "${colour}";
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg");
  })()`);
  return Buffer.from(address.split(",")[1], "base64");
}

const jpeg = (name: string, buffer: Buffer) => ({ name, mimeType: "image/jpeg", buffer });

test("a bot's images are imported, found, renamed and deleted", async ({ page }) => {
  const errors = watchPageErrors(page);
  const uploads = await watchUploads(page);
  // The Cloud is one of the bot's pages, not of the account's.
  await page.goto("/?mock=1");
  await expect(page.getByRole("link", { name: "Account", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Cloud", exact: true })).toHaveCount(0);
  await page.goto(`/bots/${DEMO_BOT_ID}?mock=1`);
  await page.getByRole("link", { name: "Cloud", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/bots/${DEMO_BOT_ID}/cloud`));
  await expect(page.getByText("No image yet")).toBeVisible();

  const files = page.getByTestId("cloud-files");
  const beach = await picture(page, "#22aadd");
  await files.setInputFiles([
    jpeg("Beach.jpg", beach),
    jpeg("Forest.jpg", await picture(page, "#117733")),
    { name: "drawing.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") },
    { name: "notes.png", mimeType: "image/png", buffer: Buffer.from("not an image") },
  ]);
  const cards = page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.locator("img") });
  await expect(cards).toHaveCount(2);
  await expect.poll(() => shownWidth(cards.first().locator("img"))).toBe(2_048);
  const refused = page.getByRole("alert");
  await expect(refused).toContainText("drawing.svg: this file is not an image");
  await expect(refused).toContainText("notes.png: this file is not an image");

  // Reduced by the browser, and sent as WebP straight to the storage.
  expect(uploads).toHaveLength(2);
  for (const { type, body } of uploads) {
    expect(type).toBe("image/webp");
    expect(body.subarray(8, 12).toString()).toBe("WEBP");
  }
  const size = await page.evaluate<number[]>(
    `fetch("data:image/webp;base64,${uploads[0].body.toString("base64")}")
      .then((response) => response.blob())
      .then((blob) => createImageBitmap(blob))
      .then(({ width, height }) => [width, height])`,
  );
  expect(size).toEqual([2_048, 1_024]);

  // The same file is not sent again.
  await files.setInputFiles(jpeg("Copy.jpg", beach));
  await expect(refused).toBeHidden();
  await expect(cards).toHaveCount(2);
  expect(uploads).toHaveLength(2);

  await page.getByRole("button", { name: "Rename Beach" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Summer");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog", { name: "Rename the image" })).toBeHidden();
  await page.getByRole("searchbox", { name: "Search for an image" }).fill("summ");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Summer");

  await page.getByRole("button", { name: "Delete Summer" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this image?" });
  await expect(dialog).toContainText("The bot does not show it.");
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("No image is named “summ”.")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search for an image" }).clear();
  await expect(cards).toHaveCount(1);
  errors.assertClean();
});

/** The Blockly module the page runs, whose address the dev server chooses. */
const BLOCKLY = `import(performance.getEntriesByType("resource")
  .map(({ name }) => name)
  .find((name) => name.includes("deps/blockly.js")))
  .then((module) => module.default ?? module)`;

const PROGRAM = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: "slash_command",
        id: "command",
        x: 30,
        y: 40,
        fields: { NAME: "photo", DESCRIPTION: "Show a photo" },
        inputs: {
          ACTIONS: {
            block: {
              type: "reply_rich",
              id: "reply",
              inputs: {
                EMBEDS: {
                  block: {
                    type: "embed",
                    id: "embed",
                    inputs: { PARTS: { block: { type: "embed_image", id: "image" } } },
                  },
                },
              },
            },
          },
        },
      },
    ],
  },
};

test("an image of the Cloud is shown by an embed and a drawn image", async ({ page }) => {
  const errors = watchPageErrors(page);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1`);
  await expect(page.locator(".blocklySvg").first()).toBeVisible();
  await page.evaluate(`${BLOCKLY}.then((blockly) =>
    blockly.serialization.workspaces.load(${JSON.stringify(PROGRAM)}, blockly.getMainWorkspace()))`);

  const field = await page.evaluate<{ x: number; y: number }>(`${BLOCKLY}.then((blockly) => {
    blockly.renderManagement.finishQueuedRenders();
    const block = blockly.getMainWorkspace().getBlockById("image");
    const box = block.getField("URL").getSvgRoot().getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  })`);
  await page.mouse.click(field.x, field.y);
  await page.locator(".field-help").getByRole("button", { name: "Choose from my Cloud" }).click();
  const picker = page.getByRole("dialog", { name: "Choose an image" });
  await expect(picker).toContainText("No image yet");
  // The image that is imported is the one wanted.
  await picker
    .getByTestId("cloud-files")
    .setInputFiles(jpeg("Beach.jpg", await picture(page, "#22aadd")));
  await expect(picker).toBeHidden();

  const address = await page.evaluate<string>(`${BLOCKLY}.then((blockly) =>
    blockly.getMainWorkspace().getBlockById("image").getFieldValue("URL"))`);
  expect(address).toMatch(/^media:[0-9a-f-]{36}$/);
  const source = `/api/bots/${DEMO_BOT_ID}/media/${address.slice("media:".length)}/file`;
  await expect(page.locator(".blocklyWorkspace").getByText("Beach").first()).toBeVisible();
  const shown = page.locator(`aside img[src="${source}"], article img[src="${source}"]`);
  await expect(shown).toHaveCount(1);
  await expect.poll(() => shownWidth(shown)).toBe(2_048);

  await page.getByRole("button", { name: "Embed Builder" }).click();
  const builder = page.getByRole("dialog", { name: "Visual Embed & Rich Message Studio" });
  await builder.getByRole("button", { name: "Choose from my Cloud" }).first().click();
  await picker.getByRole("button", { name: "Use Beach" }).click();
  const thumbnail = builder.getByRole("group", { name: "Thumbnail URL" });
  await expect(thumbnail).toContainText("Beach");
  await expect(builder.locator(`img[src="${source}"]`)).toHaveCount(1);
  await thumbnail.getByRole("button", { name: "Remove the image" }).click();
  await expect(builder.getByLabel("Thumbnail URL")).toHaveValue("");
  await builder.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Image editor" }).click();
  await page.getByRole("button", { name: "Custom size" }).click();
  await page.getByRole("button", { name: "Picture (I)" }).click();
  const stage = await page.getByRole("img", { name: "Image", exact: true }).boundingBox();
  if (!stage) {
    throw new Error("the canvas is not shown");
  }
  await page.mouse.move(stage.x + 60, stage.y + 60);
  await page.mouse.down();
  await page.mouse.move(stage.x + 260, stage.y + 200, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Choose from my Cloud", exact: true }).click();
  // Typing a search is not a shortcut of the image editor.
  await picker.getByRole("searchbox").fill("beach");
  await picker.getByRole("searchbox").press("Backspace");
  await picker.getByRole("button", { name: "Use Beach" }).click();
  await expect(picker).toBeHidden();
  await expect(page.locator(`svg image[href="${source}"]`).first()).toBeAttached();
  await expect(page.getByRole("group", { name: "Address of the picture" })).toContainText("Beach");
  errors.assertClean();
});
