import { expect, test } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

test.describe("Overview & Activity Observability E2E (mock mode)", () => {
  test("navigates from Overview trigger summary to Activity filters, error drawer, and Replay in Simulate", async ({
    page,
  }) => {
    const errors = watchPageErrors(page);

    await page.goto(`/bots/${DEMO_BOT_ID}?mock=1`);
    await expect(page.getByRole("heading", { name: "What your bot does" })).toBeVisible();
    await expect(page.locator("dt").filter({ hasText: "Commands" })).toBeVisible();
    await expect(page.getByText("2 errors in the last 6 runs")).toBeVisible();
    await expect(page.getByRole("link", { name: "/hello" })).toBeVisible();

    await page.getByRole("link", { name: "All activity" }).click();
    await expect(page.getByRole("heading", { name: "Activity", exact: true })).toBeVisible();
    await expect(
      page.getByRole("img", { name: "Runs per day over the last 14 days" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "7 days" }).click();
    await expect(
      page.getByRole("img", { name: "Runs per day over the last 7 days" }),
    ).toBeVisible();

    await expect(page.getByText("Error rate")).toBeVisible();
    await expect(page.getByText("Avg duration")).toBeVisible();

    await page.getByRole("button", { name: /^Failed/ }).click();
    await page.getByRole("button", { name: "Show run details" }).first().click();
    await page.getByRole("button", { name: "Replay" }).first().click();

    await expect(page).toHaveURL(/\/bots\/[^/]+\/blocks/);
    await expect(page.getByRole("tab", { name: "Simulate", selected: true })).toBeVisible();

    await page
      .getByRole("group", { name: "Interface language" })
      .getByRole("button", { name: "fr" })
      .click();
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.getByRole("heading", { name: "Éditeur de blocs" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Simuler", selected: true })).toBeVisible();

    await page.getByRole("link", { name: "Activité" }).click();
    await expect(page.getByRole("heading", { name: "Activité", exact: true })).toBeVisible();

    await page
      .getByRole("group", { name: "Langue de l'interface" })
      .getByRole("button", { name: "en" })
      .click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { name: "Activity", exact: true })).toBeVisible();

    errors.assertClean();
  });
});
