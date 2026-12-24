import { expect, test } from "@playwright/test";
import { watchPageErrors } from "./helpers.ts";

test.describe("API access (mock mode)", () => {
  test("an application gets what the account leaves ticked", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/oauth/authorize?mock=1&client_id=demo");
    await expect(
      page.getByRole("heading", { name: "Allow Demo assistant to use your Disblock account?" }),
    ).toBeVisible();
    await expect(page.getByText("Disblock did not check it")).toBeVisible();
    await expect(page.getByText("a program on this computer")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /Read your bots/ })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: /Deploy to production/ })).not.toBeChecked();

    const allow = page.getByRole("button", { name: "Allow" });
    await page.getByRole("radio", { name: /Only some bots/ }).check();
    await expect(allow).toBeDisabled();
    await page.getByRole("checkbox", { name: "Disblock Demo Bot" }).check();
    await allow.click();
    await expect(page.getByRole("heading", { name: "Access allowed" })).toBeVisible();

    errors.assertClean();
  });

  test("names the site that vouches for an application", async ({ page }) => {
    await page.goto("/oauth/authorize?mock=1&verified=1");
    await expect(page.getByText("Published by assistant.example.com")).toBeVisible();
    await expect(page.getByText("Disblock did not check it")).toHaveCount(0);
  });

  test("a personal token is shown once, then revoked", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/account?mock=1");
    await page.getByRole("link", { name: "Manage access" }).click();
    await expect(page).toHaveURL(/\/account\/api/);
    await expect(page.getByLabel("MCP server address")).toHaveValue(/^http.*\/mcp$/);
    await expect(page.getByLabel("Command for Codex")).toHaveValue(/codex mcp login disblock$/);

    await page.getByRole("button", { name: "New token" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "Name" }).fill("Nightly checks");
    await dialog.getByRole("button", { name: "Create token" }).click();
    await expect(dialog.getByLabel("Token", { exact: true })).toHaveValue(/^disblock_pat_/);
    await dialog.getByRole("button", { name: "Done" }).click();

    const row = page.getByRole("listitem").filter({ hasText: "Nightly checks" });
    await row.getByRole("button", { name: /Revoke/ }).click();
    await dialog.getByRole("button", { name: "Revoke" }).click();
    await expect(row).toHaveCount(0);

    await page.getByRole("button", { name: "Disconnect: Demo assistant" }).click();
    await dialog.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByText("No application is connected.")).toBeVisible();

    errors.assertClean();
  });
});
