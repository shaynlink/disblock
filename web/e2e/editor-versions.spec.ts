import { expect, test, type Page } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

/** The mock bot is on version 2; version 3 is saved through the API, as a program without blocks. */
const editorUrl = (apiVersion: "saved" | "meanwhile") =>
  `/bots/${DEMO_BOT_ID}/blocks?mock=1&mockApiVersion=${apiVersion}`;

const onBlocks = (page: Page, text: string | RegExp) =>
  page.locator(".blocklyBlockCanvas .blocklyText", { hasText: text });

async function rename(page: Page, from: RegExp, to: string): Promise<void> {
  await onBlocks(page, from).first().click();
  await page.locator(".blocklyHtmlInput").fill(to);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Draft saved, not live yet")).toBeVisible();
}

test.describe("Versions saved through the API (mock mode)", () => {
  test("opens the version as blocks, and saving puts it live", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.goto(editorUrl("saved"));

    const notice = page.getByText("Version 3 was saved through the API");
    await expect(notice).toBeVisible();
    await expect(page.getByText(/It is not live yet: save to put it live/)).toBeVisible();
    await expect(onBlocks(page, /^bye$/)).toBeVisible();
    await expect(onBlocks(page, "See you soon {user}!")).toBeVisible();
    // Making the blocks is not an edit to undo.
    await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();

    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved and live")).toBeVisible();
    await expect(notice).toBeHidden();
    errors.assertClean();
  });

  test("warns before replacing a version saved in the meantime", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.goto(editorUrl("meanwhile"));
    await expect(onBlocks(page, /^ping$/)).toBeVisible();
    await rename(page, /^ping$/, "mine");

    await page.getByRole("button", { name: "Save" }).click();
    const conflict = page.getByText("Version 3 was saved while you were editing");
    await expect(conflict).toBeVisible();
    await page.getByRole("button", { name: "Replace it with mine" }).click();
    await expect(page.getByText("Saved and live")).toBeVisible();
    await expect(conflict).toBeHidden();
    await expect(onBlocks(page, /^mine$/)).toBeVisible();
    errors.assertClean();
  });

  test("opens the other version and keeps the blocks in a draft", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.goto(editorUrl("meanwhile"));
    await rename(page, /^ping$/, "mine");
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByRole("button", { name: "Open version 3" }).click();

    await expect(page.getByText("Version 3 was saved through the API")).toBeVisible();
    await expect(onBlocks(page, /^bye$/)).toBeVisible();
    await expect(onBlocks(page, /^mine$/)).toHaveCount(0);
    await page.getByRole("button", { name: "Open that draft" }).click();
    await expect(onBlocks(page, /^mine$/)).toBeVisible();
    errors.assertClean();
  });

  test("restores a version without blocks from the history", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.goto(editorUrl("meanwhile"));
    await expect(onBlocks(page, /^ping$/)).toBeVisible();
    await page.getByRole("button", { name: "History" }).click();
    const history = page.getByRole("dialog", { name: "Version history" });
    await history.getByRole("button", { name: /Version 3/ }).click();
    await expect(history.getByText("Saved through the API")).toBeVisible();
    await history.getByRole("button", { name: /Load as draft/ }).click();
    await expect(history).toBeHidden();
    await expect(onBlocks(page, /^bye$/)).toBeVisible();

    await page.getByRole("button", { name: "History" }).click();
    await history.getByRole("button", { name: /Version 3/ }).click();
    await history.getByRole("button", { name: "Restore & deploy" }).click();
    // The version just loaded as a draft is not saved.
    await history.getByRole("button", { name: "Confirm restore & deploy" }).click();
    await expect(page.getByText("Saved and live")).toBeVisible();
    await expect(onBlocks(page, /^bye$/)).toBeVisible();
    errors.assertClean();
  });
});
