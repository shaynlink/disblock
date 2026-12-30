import { expect, test } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

test.describe("Plans and credits (mock mode)", () => {
  test("a Pro bot shows its plan, the six tiers and the account's credits", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto(`/bots/${DEMO_BOT_ID}/billing?mock=1`);
    const plans = page.getByRole("region", { name: "Plans" });
    for (const plan of ["Free", "Nano", "Starter", "Pro", "Ultra", "Max"]) {
      await expect(plans.getByRole("heading", { name: plan, exact: true })).toBeVisible();
    }
    await expect(plans.getByRole("button", { name: "Current plan" })).toBeDisabled();
    await expect(plans.getByText("€80", { exact: true })).toBeVisible();
    await page
      .getByRole("group", { name: "Billing period" })
      .getByRole("button", {
        name: "Monthly",
      })
      .click();
    await expect(plans.getByText("€7.99", { exact: true })).toBeVisible();
    await expect(plans.getByText("150,000 runs a month")).toBeVisible();
    await expect(
      plans.getByRole("button", { name: "Change in billing portal" }).first(),
    ).toBeVisible();

    await page.getByRole("link", { name: "Credits and usage" }).click();
    await expect(page).toHaveURL(/\/account\/billing/);
    await expect(page.getByText("€4.50", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add €20" })).toBeVisible();
    await expect(page.getByText("1,000 runs for Disblock Demo Bot")).toBeVisible();

    errors.assertClean();
  });

  test("the owner sets, corrects and removes a bot's monthly credit cap", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto(`/bots/${DEMO_BOT_ID}/billing?mock=1`);
    const panel = page.getByRole("region", { name: "Monthly credit cap" });
    const amount = panel.getByLabel("Cap in euros");
    const save = panel.getByRole("button", { name: "Save cap" });
    await expect(panel.getByText("€0.50 in credits spent this month, no cap")).toBeVisible();
    await expect(save).toBeDisabled();

    await amount.fill("2.30");
    await expect(amount).toHaveAttribute("aria-invalid", "true");
    await expect(save).toBeDisabled();

    await amount.fill("2.50");
    await save.click();
    await expect(panel.getByText("€0.50 of €2.50 in credits spent this month")).toBeVisible();
    await expect(save).toBeDisabled();

    await panel.getByRole("button", { name: "Remove cap" }).click();
    await expect(panel.getByText("€0.50 in credits spent this month, no cap")).toBeVisible();
    await expect(amount).toHaveValue("");
    await expect(panel.getByRole("button", { name: "Remove cap" })).toBeHidden();

    errors.assertClean();
  });

  test("a Free bot sees its grace period, upgrade offers and the locked presence", async ({
    page,
  }) => {
    const errors = watchPageErrors(page);

    // The demo program answers a slash command only: no gateway grace to announce.
    await page.goto(`/bots/${DEMO_BOT_ID}?mock=1&mockPlan=free`);
    await expect(page.getByRole("link", { name: "Open the editor" })).toBeVisible();
    await expect(page.getByText(/keep running until/)).toBeHidden();

    await page.goto(`/bots/${DEMO_BOT_ID}/billing?mock=1&mockPlan=free`);
    const plans = page.getByRole("region", { name: "Plans" });
    await expect(plans.getByRole("button", { name: "Choose Ultra" })).toBeEnabled();
    await expect(plans.getByRole("button", { name: "Current plan" })).toBeDisabled();

    await page.goto(`/bots/${DEMO_BOT_ID}/settings?mock=1&mockPlan=free`);
    await expect(
      page.getByText("A custom status and activity need Starter, Pro, Ultra or Max."),
    ).toBeVisible();
    await expect(page.getByLabel("Status", { exact: true })).toBeDisabled();
    await expect(page.getByText("Made by Disblock · disblock.org")).toBeVisible();

    errors.assertClean();
  });

  test("a Nano bot has no watermark but no event template either", async ({ page }) => {
    const errors = watchPageErrors(page);
    const dialog = page.getByRole("dialog", { name: "Ready-made templates" });

    await page.goto(`/bots/${DEMO_BOT_ID}/billing?mock=1&mockPlan=nano`);
    const plans = page.getByRole("region", { name: "Plans" });
    await expect(plans.getByRole("button", { name: "Current plan" })).toBeDisabled();
    await expect(plans.getByRole("button", { name: "Change in billing portal" })).toHaveCount(5);

    await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1&mockPlan=nano`);
    await expect(page.locator(".blocklySvg").first()).toBeVisible();
    await page.getByRole("button", { name: "Templates" }).click();
    await dialog
      .getByRole("list", { name: "Available templates" })
      .getByRole("button", { name: /Reaction Roles/ })
      .click();
    await expect(dialog.getByText("This template needs Starter, Pro, Ultra or Max")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Use template" })).toBeDisabled();

    errors.assertClean();
  });

  test("a Free bot's embed preview ends with the watermark, a Pro bot's does not", async ({
    page,
  }) => {
    const errors = watchPageErrors(page);
    const studio = page.getByRole("dialog", { name: "Visual Embed & Rich Message Studio" });

    await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1&mockPlan=free`);
    await expect(page.locator(".blocklySvg").first()).toBeVisible();
    await page.getByRole("button", { name: "Embed Builder" }).click();
    await expect(studio.getByText("Made with Disblock")).toBeVisible();
    await expect(studio.locator('img[src="/disblock-icon.png"]')).toBeVisible();

    await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1`);
    await expect(page.locator(".blocklySvg").first()).toBeVisible();
    await page.getByRole("button", { name: "Embed Builder" }).click();
    await expect(studio.getByText("Server Announcement")).toBeVisible();
    await expect(studio.getByText("Made with Disblock")).toBeHidden();

    errors.assertClean();
  });

  test("a Free bot cannot apply a paid template and is offered its Free version", async ({
    page,
  }) => {
    const errors = watchPageErrors(page);
    const dialog = page.getByRole("dialog", { name: "Ready-made templates" });
    const list = dialog.getByRole("list", { name: "Available templates" });

    await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1&mockPlan=free&mockGrace=none`);
    await expect(page.locator(".blocklySvg").first()).toBeVisible();
    await page.getByRole("button", { name: "Templates" }).click();
    await expect(dialog.getByRole("heading", { name: "Verification Gate" })).toBeVisible();

    await list.getByRole("button", { name: /Reaction Roles/ }).click();
    await expect(dialog.getByText("This template needs Starter, Pro, Ultra or Max")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Use template" })).toBeDisabled();
    await expect(dialog.getByRole("button", { name: "Upgrade this bot" })).toBeVisible();

    await dialog.getByRole("button", { name: "Use the Free version: Role Menu" }).click();
    await expect(dialog.getByRole("heading", { name: "Role Menu" })).toBeVisible();
    for (const n of [1, 2, 3]) {
      await dialog.getByLabel(`Role ${n} ID`, { exact: true }).fill(`12345678901234567${n}`);
    }
    await dialog.getByRole("button", { name: "Use template" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Choose your roles").first()).toBeVisible();

    errors.assertClean();
  });

  test("a Free bot within its gateway grace can still apply a paid template", async ({ page }) => {
    const errors = watchPageErrors(page);
    const dialog = page.getByRole("dialog", { name: "Ready-made templates" });

    await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1&mockPlan=free`);
    await expect(page.locator(".blocklySvg").first()).toBeVisible();
    await page.getByRole("button", { name: "Templates" }).click();
    await expect(dialog.getByRole("heading", { name: "Welcome & Goodbye" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Use template" })).toBeEnabled();

    errors.assertClean();
  });
});
