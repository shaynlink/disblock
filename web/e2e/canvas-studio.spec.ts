import { type Page, expect, test } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

async function openStudio(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  // The pictures of the examples come from Discord.
  await page.route("https://cdn.discordapp.com/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>',
    }),
  );
  await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1`);
  await expect(page.locator(".blocklySvg").first()).toBeVisible();
  await page.getByRole("button", { name: "Image editor" }).click();
  await expect(page.getByRole("heading", { name: "New image" })).toBeVisible();
}

const layers = (page: Page) => page.locator("aside li[draggable]");

async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const box = await page.getByRole("img", { name: "Image", exact: true }).boundingBox();
  if (!box) {
    throw new Error("the canvas is not shown");
  }
  await page.mouse.move(box.x + from[0] * box.width, box.y + from[1] * box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + to[0] * box.width, box.y + to[1] * box.height, { steps: 5 });
  await page.mouse.up();
}

test("an image is drawn freely, and takes arguments", async ({ page }) => {
  const errors = watchPageErrors(page);
  await openStudio(page);
  await page.getByLabel("Width").fill("800");
  await page.getByLabel("Height").fill("400");
  await page.getByRole("button", { name: "Custom size (800 × 400)" }).click();

  await page.getByRole("button", { name: "Add an argument" }).click();
  await page.getByLabel("Name", { exact: true }).fill("score");
  await page.getByLabel("Name", { exact: true }).press("Enter");
  await page.getByLabel("Test value: score").fill("25");

  await page.getByRole("button", { name: "Rectangle (R)" }).click();
  await drag(page, [0.1, 0.2], [0.6, 0.4]);
  await expect(layers(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Width: Calculate with a formula" }).click();
  await page.getByLabel("Width: formula").fill("score * 4");
  await expect(page.getByText("= 100")).toBeVisible();
  await page.getByLabel("Width: formula").fill("points * 4");
  const problems = page.getByRole("dialog", { name: "Image editor" }).getByRole("status");
  await expect(problems).toContainText("“points” is not an argument");
  await page.getByLabel("Width: formula").fill("score * 4");
  await expect(problems).toBeHidden();

  await page.getByRole("button", { name: "Text (T)" }).click();
  await drag(page, [0.1, 0.5], [0.9, 0.7]);
  await expect(page.locator("#canvas-element-text")).toBeFocused();
  await page.keyboard.type("Score: {score}");
  await expect(page.locator("svg text", { hasText: "Score: 25" })).toBeVisible();

  // Renaming an argument keeps what reads it.
  await page.getByLabel("Name", { exact: true }).fill("points");
  await page.getByLabel("Name", { exact: true }).press("Enter");
  await expect(page.locator("#canvas-element-text")).toHaveValue("Score: {points}");

  // Escape never leaves the editor.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await drag(page, [0.12, 0.3], [0.32, 0.3]);
  await page.keyboard.press("Delete");
  await expect(layers(page)).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(layers(page)).toHaveCount(2);

  await page.getByRole("button", { name: "Add to my blocks" }).click();
  await expect(page.locator(".blocklyWorkspace").getByText("points").first()).toBeVisible();
  errors.assertClean();
});

test("the block sends the image, which its preview shows", async ({ page }) => {
  const errors = watchPageErrors(page);
  await openStudio(page);
  await page.getByRole("button", { name: "Rank with a progress bar" }).click();
  await page.getByRole("button", { name: "Add to my blocks" }).click();
  const image = page.locator('aside svg[role="img"], article svg[role="img"]').first();
  await expect(image).toContainText("Level 1");

  // Changes reach the blocks and the preview without being confirmed.
  await page.getByRole("button", { name: "Image editor" }).click();
  await layers(page).filter({ hasText: "Level {level}" }).getByRole("button").first().click();
  await page.locator("#canvas-element-text").fill("Lvl {level}");
  await page.getByRole("button", { name: "Back to the blocks" }).click();
  await expect(image).toContainText("Lvl 1");
  errors.assertClean();
});
