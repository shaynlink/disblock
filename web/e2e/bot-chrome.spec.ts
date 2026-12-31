import { expect, test } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

test.describe("Around a bot (mock mode)", () => {
  test("the bot selector lists the bots without leaving the page", async ({ page }) => {
    const errors = watchPageErrors(page);
    const url = `/bots/${DEMO_BOT_ID}/environments?mock=1`;
    await page.goto(url);
    await page.getByRole("button", { name: /Switch bot/ }).click();
    await expect(page.getByText("Your bots")).toBeVisible();
    await expect(page).toHaveURL(url);
    await page.getByRole("button", { name: "Add a bot" }).last().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    errors.assertClean();
  });

  test("a token Discord refuses is reported from the overview", async ({ page }) => {
    await page.goto(`/bots/${DEMO_BOT_ID}?mock=1&mockToken=rejected`);
    await expect(page.getByText("Invalid token").filter({ visible: true })).toHaveCount(1);
    await expect(page.getByText("Online", { exact: true }).filter({ visible: true })).toHaveCount(
      0,
    );
    await page.getByRole("link", { name: "Replace the token" }).first().click();
    await expect(page).toHaveURL(/\/settings\/discord/);
  });

  test("the test bot is removed after a confirmation", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.goto(`/bots/${DEMO_BOT_ID}/environments?mock=1`);
    await page.getByLabel("Test application bot token").fill("test-token");
    await page.getByRole("button", { name: "Configure test" }).click();
    const remove = page.getByRole("button", { name: "Remove the test bot" });
    await remove.click();
    const dialog = page.getByRole("dialog", { name: "Remove the test bot" });
    await expect(dialog.getByText(/goes live in production at once/)).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();

    await remove.click();
    await dialog.getByRole("button", { name: "Remove the test bot" }).click();
    await expect(dialog).toBeHidden();
    await expect(remove).toHaveCount(0);
    await expect(page.getByLabel("Test application bot token")).toBeVisible();
    errors.assertClean();
  });
});
