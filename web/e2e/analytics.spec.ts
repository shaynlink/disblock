import { expect, test } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

test.describe("Bot analytics (mock mode)", () => {
  test("reads the figures, the log, a trace and the health of a bot", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.goto(`/bots/${DEMO_BOT_ID}?mock=1`);
    await page.getByRole("link", { name: "Analytics" }).click();
    await expect(page.getByRole("heading", { name: "Analytics", exact: true })).toBeVisible();

    // The arrow keys read the chart, and a table holds the same figures.
    const chart = page.getByRole("application", { name: "Runs over time" });
    await chart.focus();
    await page.keyboard.press("Home");
    await expect(chart.getByText("Success")).toBeVisible();
    await page.getByRole("button", { name: "24 hours" }).click();
    await expect(page).toHaveURL(/range=24h/);
    await page.getByRole("button", { name: "Show as a table" }).first().click();
    await expect(page.getByRole("table", { name: "Runs over time" }).getByRole("row")).toHaveCount(
      25,
    );

    const sections = page.getByRole("navigation", { name: "Analytics sections" });
    await sections.getByRole("link", { name: "Logs" }).click();
    await expect(page.getByText("stock=42").first()).toBeVisible();
    await page.getByRole("button", { name: "Failed", exact: true }).click();
    await expect(page.getByText("action timed out after 3 seconds").first()).toBeVisible();
    await expect(page.getByText("stock=42")).toHaveCount(0);

    await sections.getByRole("link", { name: "Traces" }).click();
    await page.getByRole("searchbox", { name: "Search executions" }).fill("/ticket");
    const runs = page.getByRole("listitem").getByRole("button", { expanded: false });
    await expect(runs.filter({ hasText: "/hello" })).toHaveCount(0);
    await runs.first().click();
    await expect(page.getByText("open ticket")).toBeVisible();
    await page.getByRole("button", { name: "Show more" }).click();
    await expect(runs.nth(50)).toBeVisible();

    await sections.getByRole("link", { name: "Monitoring" }).click();
    await expect(page.getByText("Last failure")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Deployment history" })).toBeVisible();
    errors.assertClean();
  });
});
