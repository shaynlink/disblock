import { expect, test } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

test.describe("Docs and help", () => {
  test("a block category page documents each block at its own anchor", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/docs/blocks/interactions#slash_command");
    await expect(page.getByRole("heading", { level: 1, name: "Commands & clicks" })).toBeVisible();
    await expect(page.locator("#slash_command")).toBeInViewport();
    await expect(page.getByRole("heading", { level: 2, name: /when \/… is used/ })).toBeVisible();

    await page.goto("/fr/docs/blocks/moderation");
    await expect(page.getByRole("heading", { level: 1, name: "Modération" })).toBeVisible();
    await expect(page.getByText("Expulse un membre du serveur.", { exact: false })).toBeVisible();

    errors.assertClean();
  });

  test("the help center search finds blocks as well as articles", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/help");
    await page.getByRole("searchbox").fill("cooldown");
    const blocks = page.getByRole("list", { name: "Blocks" });
    await expect(blocks.getByRole("link").first()).toHaveAttribute(
      "href",
      "/docs/blocks/flow/#flow_cooldown",
    );
    await blocks.getByRole("link").first().click();
    await expect(page).toHaveURL(/\/docs\/blocks\/flow\/#flow_cooldown$/);
    await expect(page.getByRole("heading", { level: 1, name: "Control" })).toBeVisible();

    errors.assertClean();
  });

  test("Docs & Help in the app's sidebar opens the help center", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto(`/bots/${DEMO_BOT_ID}?mock=1`);
    await page.getByRole("link", { name: "Docs & Help" }).click();
    await expect(page).toHaveURL(/\/help\/$/);
    await expect(page.getByRole("searchbox")).toBeVisible();

    errors.assertClean();
  });
});
