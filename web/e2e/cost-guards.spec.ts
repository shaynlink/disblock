import { expect, test } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

test.describe("Cost guards (mock mode)", () => {
  test("an owner resumes a bot suspended for its per-minute limit", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto(`/bots/${DEMO_BOT_ID}?mock=1&mockSuspended=rate_limit`);
    await expect(page.getByText("Disblock suspended this bot")).toBeVisible();
    await expect(page.getByRole("button", { name: /^(Start|Stop) the bot$/ })).toBeDisabled();
    await page.getByRole("button", { name: "Resume the bot" }).click();
    await expect(page.getByText("Disblock suspended this bot")).toHaveCount(0);

    errors.assertClean();
  });

  test("an admin suspension shows its note and no resume button", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto(`/bots/${DEMO_BOT_ID}?mock=1&mockSuspended=admin`);
    await expect(page.getByText("Note from Disblock: Spam reported")).toBeVisible();
    await expect(page.getByRole("button", { name: "Resume the bot" })).toHaveCount(0);
    await page.goto("/?mock=1&mockSuspended=admin");
    await expect(page.getByText("Suspended", { exact: true })).toBeVisible();

    errors.assertClean();
  });

  test("an account on the waiting list sees its place and no admin route", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/?mock=1&mockAccount=waitlisted");
    await expect(page.getByText("You're on the waiting list")).toBeVisible();
    await expect(page.getByText(/number 3 in line/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);

    errors.assertClean();
  });
});
