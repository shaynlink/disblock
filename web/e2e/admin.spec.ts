import { expect, test } from "@playwright/test";
import { watchPageErrors } from "./helpers.ts";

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

  test("an account on the waiting list sees its place and no admin entry", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/?mock=1&mockAccount=waitlisted");
    await expect(page.getByText("You're on the waiting list")).toBeVisible();
    await expect(page.getByText(/number 3 in line/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);

    errors.assertClean();
  });
});
