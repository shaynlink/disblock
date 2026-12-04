import { expect, test } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

test.describe("Cost guards (mock mode)", () => {
  test("an admin changes the cost guards and lets waiting accounts in", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/?mock=1");
    await page.getByRole("link", { name: "Admin" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText("312 of 500 active Free bots")).toBeVisible();
    await expect(page.getByRole("row", { name: /Pro 48 45/ })).toBeVisible();

    const signups = page.getByRole("switch", { name: "Free sign-ups open" });
    await expect(signups).toHaveAttribute("aria-checked", "true");
    await signups.click();
    await page.getByLabel("Active Free bots").fill("200");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Cost guards saved.")).toBeVisible();
    await expect(signups).toHaveAttribute("aria-checked", "false");
    await expect(page.getByText("312 of 200 active Free bots")).toBeVisible();

    await expect(page.getByText(/12 accounts waiting/)).toBeVisible();
    await page.getByLabel("Accounts to let in").fill("5");
    await page.getByRole("button", { name: "Let in" }).click();
    await expect(page.getByText("5 accounts let in.")).toBeVisible();
    await expect(page.getByText(/7 accounts waiting/)).toBeVisible();

    errors.assertClean();
  });

  test("an admin suspends the busiest bot with a note, then resumes it", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/admin?mock=1");
    const busiest = page.getByRole("table", { name: "Busiest bots" });
    await expect(busiest.getByRole("row", { name: /Echo Loop/ })).toContainText("3,540");
    await page.getByLabel("Note for the owner").fill("Loop on message create");
    await busiest.getByRole("button", { name: "Suspend Echo Loop" }).click();
    await expect(page.getByText("Echo Loop is suspended.")).toBeVisible();
    const suspended = page.getByRole("table", { name: "Suspended bots" });
    await expect(suspended.getByRole("row", { name: /Echo Loop/ })).toContainText("By an admin");

    await suspended.getByRole("button", { name: "Resume Echo Loop" }).click();
    await expect(page.getByText("Echo Loop is resumed.")).toBeVisible();
    await expect(page.getByText("No bot is suspended.")).toBeVisible();

    errors.assertClean();
  });

  test("an owner resumes a bot suspended for its per-minute limit", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto(`/bots/${DEMO_BOT_ID}?mock=1&mockSuspended=rate_limit`);
    await expect(page.getByText("Disblock suspended this bot")).toBeVisible();
    await expect(page.getByRole("switch", { name: "Running" })).toBeDisabled();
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

  test("an account on the waiting list sees its place and no admin entry", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/?mock=1&mockAccount=waitlisted");
    await expect(page.getByText("You're on the waiting list")).toBeVisible();
    await expect(page.getByText(/number 3 in line/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);

    errors.assertClean();
  });
});
