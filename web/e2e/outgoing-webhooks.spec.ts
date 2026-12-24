import { expect, test } from "@playwright/test";
import { watchPageErrors } from "./helpers.ts";

const PAGE = "/bots/11111111-1111-1111-1111-111111111111/settings/webhooks";

test.describe("outgoing webhooks (mock mode)", () => {
  test("a webhook is created, tried, turned off and deleted", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.goto(`${PAGE}?mock=1`);
    await page.getByRole("button", { name: "New webhook" }).click();
    const dialog = page.getByRole("dialog");
    const create = dialog.getByRole("button", { name: "Create webhook" });
    await dialog.getByLabel("Address").fill("https://hooks.example.com/bot");
    await expect(create).toBeDisabled();
    await dialog.getByRole("checkbox", { name: /Token refused/ }).check();
    await create.click();
    await expect(dialog.getByLabel("Secret")).toHaveValue(/^whsec_/);
    await dialog.getByRole("button", { name: "Done" }).click();

    const hook = page.getByRole("listitem", { name: "https://hooks.example.com/bot" });
    await expect(hook.getByText("Token refused")).toBeVisible();
    await hook.getByRole("button", { name: "Send a test" }).click();
    await expect(hook.getByText("Answered 204")).toBeVisible();

    await hook.getByRole("button", { name: "Edit" }).click();
    await dialog.getByRole("checkbox", { name: /Bot suspended/ }).check();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(hook.getByText("Bot suspended")).toBeVisible();

    await hook.getByRole("switch").click();
    await expect(hook.getByRole("switch")).not.toBeChecked();
    await expect(hook.getByRole("button", { name: "Send a test" })).toBeDisabled();

    await hook.getByRole("button", { name: "Delete" }).click();
    await dialog.getByRole("button", { name: "Delete" }).click();
    await expect(hook).toHaveCount(0);
    errors.assertClean();
  });

  test("a failed delivery says why and is sent again", async ({ page }) => {
    await page.goto(`${PAGE}?mock=1`);
    const hook = page.getByRole("listitem", { name: "https://status.example.com/disblock" });
    await expect(hook.getByText(/Nothing got through since/)).toBeVisible();
    await hook.getByRole("button", { name: "Show deliveries" }).click();
    const delivery = hook.getByRole("listitem").filter({ hasText: "Answered 503" });
    await expect(delivery).toContainText("next attempt on");
    await delivery.getByRole("button", { name: /Send again/ }).click();
    await expect(hook.getByText("Answered 503")).toHaveCount(0);
  });

  test("a Free bot has one webhook, then is shown the plans", async ({ page }) => {
    await page.goto(`${PAGE}?mock=1&mockPlan=free`);
    await expect(page.getByText("1 of 1 used")).toBeVisible();
    await expect(page.getByRole("button", { name: "New webhook" })).toBeDisabled();
    await page.getByRole("link", { name: "See the plans" }).click();
    await expect(page).toHaveURL(/\/billing/);
  });
});
