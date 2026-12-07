import { expect, test } from "@playwright/test";
import { watchPageErrors } from "./helpers.ts";

test.describe("Free tools", () => {
  test("the index lists every tool and links to each one", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/tools");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const path of [
      "/tools/discord-embed-builder",
      "/tools/discord-permissions-calculator",
      "/tools/discord-timestamp-generator",
      "/tools/discord-text-formatting",
    ]) {
      await expect(page.locator(`main a[href="${path}"]`).first()).toBeVisible();
    }

    await page.goto("/fr/tools");
    await expect(
      page.locator('main a[href="/fr/tools/discord-embed-builder"]').first(),
    ).toBeVisible();

    errors.assertClean();
  });

  test("the embed builder exports Discord's JSON without signing in", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/tools/discord-embed-builder");
    await page.getByLabel("Title", { exact: true }).fill("Server rules");
    await page.getByLabel("Description", { exact: true }).fill("Be kind.");

    const json = page.locator("section[aria-labelledby='embed-json-heading'] pre");
    await expect(json).toContainText('"title": "Server rules"');
    await expect(json).toContainText('"description": "Be kind."');
    await expect(
      page.locator("section[aria-labelledby='embed-preview-heading']").getByText("Server rules"),
    ).toBeVisible();

    await page.getByLabel("Paste a message or an embed as JSON").fill('{"title": "Imported"}');
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Imported");

    errors.assertClean();
  });

  test("the permissions calculator keeps the integer and the boxes in step", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/tools/discord-permissions-calculator");
    const bitfield = page.getByLabel("Permissions integer");

    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await expect(bitfield).toHaveValue("0");
    await page.getByRole("checkbox", { name: "Send Messages", exact: true }).check();
    await expect(bitfield).toHaveValue("2048");

    await bitfield.fill("8");
    await expect(page.getByRole("checkbox", { name: "Administrator", exact: true })).toBeChecked();
    await expect(
      page.getByRole("checkbox", { name: "Send Messages", exact: true }),
    ).not.toBeChecked();

    await page.getByLabel("Application ID").fill("123456789012345678");
    await expect(page.getByRole("link", { name: "Open on Discord" })).toHaveAttribute(
      "href",
      "https://discord.com/oauth2/authorize?client_id=123456789012345678&scope=bot+applications.commands&permissions=8",
    );

    errors.assertClean();
  });

  test("the timestamp generator gives the code of each style", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const errors = watchPageErrors(page);

    await page.goto("/tools/discord-timestamp-generator");
    await page.getByLabel("Unix time (seconds)").fill("1767225600");
    const table = page.getByRole("table", {
      name: "Discord timestamp codes for the chosen moment",
    });
    await expect(table).toContainText("<t:1767225600:R>");
    await expect(table).toContainText("<t:1767225600:F>");

    await page.getByRole("button", { name: "Copy the Relative code" }).click();
    // A string runs in the page: the e2e project is type-checked without the DOM library.
    expect(await page.evaluate("navigator.clipboard.readText()")).toBe("<t:1767225600:R>");

    errors.assertClean();
  });

  test("the formatting preview renders Discord Markdown", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/tools/discord-text-formatting");
    await page.getByLabel("Message", { exact: true }).fill("**loud** and -# not");
    const preview = page.locator("section[aria-labelledby='formatting-preview-heading']");
    await expect(preview.locator("strong", { hasText: "loud" })).toBeVisible();

    errors.assertClean();
  });

  test("Open in Disblock, once signed in, adds the embed to the bot's editor", async ({ page }) => {
    const errors = watchPageErrors(page);
    // A string runs in the page: the e2e project is type-checked without the DOM library.
    await page.addInitScript(
      `localStorage.setItem("disblock_signed_in", "1"); sessionStorage.setItem("disblock_dev_mock", "1");`,
    );

    await page.goto("/tools/discord-embed-builder");
    await expect(page.getByRole("link", { name: "Open dashboard" })).toBeVisible();
    await page.getByLabel("Title", { exact: true }).fill("Server rules");
    await page.getByRole("button", { name: "Open in Disblock" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("Add the message from the embed builder")).toBeVisible();
    await page.getByRole("link", { name: "Edit blocks" }).first().click();

    await expect(page).toHaveURL(/\/blocks$/);
    await expect(page.locator(".blocklyText", { hasText: /Server.rules/ }).first()).toBeVisible();

    errors.assertClean();
  });
});
