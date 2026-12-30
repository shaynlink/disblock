import { expect, test } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

test.describe("The servers of a bot (mock mode)", () => {
  test("lists every server, finds one and shows its details", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.goto(`/bots/${DEMO_BOT_ID}?mock=1`);
    await page.getByRole("link", { name: "Servers", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Servers", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "3 servers" })).toBeVisible();

    await page.getByRole("button", { name: "Load more servers" }).click();
    await expect(page.getByRole("heading", { name: "4 servers" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Load more servers" })).toHaveCount(0);

    await page.getByRole("searchbox", { name: "Search by name or ID" }).fill("dev guild");
    await expect(page.getByRole("heading", { name: "1 server" })).toBeVisible();
    await page.getByRole("button", { name: /Disblock Dev Guild/ }).click();
    await expect(page.getByText("Alice")).toBeVisible();
    await expect(page.getByText("7 (level 2)")).toBeVisible();
    await expect(page.getByRole("heading", { name: "The bot's roles" })).toBeVisible();
    await expect(page.getByText("Moderator", { exact: true })).toBeVisible();
    await expect(page.getByText("member join", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open in Discord" })).toHaveAttribute(
      "href",
      "https://discord.com/channels/111222333444555666",
    );
    errors.assertClean();
  });

  test("tells which permissions the bot lacks in a server", async ({ page }) => {
    await page.goto(`/bots/${DEMO_BOT_ID}/servers?mock=1`);
    await page.getByRole("button", { name: /Pixel Arcade/ }).click();
    await expect(page.getByText(/may lack permissions it needs:.*Manage Roles/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Invite", exact: true })).toHaveAttribute(
      "href",
      /guild_id=613425648685547541/,
    );
  });
});
