import { expect, test } from "@playwright/test";
import { DEMO_BOT_ID, applyTemplateByTitle, watchPageErrors } from "./helpers.ts";

test.describe("Block Editor & Settings E2E (mock mode)", () => {
  test("boots editor cleanly, opens Logic/Values/Flow flyouts, switches app theme & Block Search", async ({
    page,
  }) => {
    const errors = watchPageErrors(page);

    await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1`);
    await expect(page.locator(".blocklySvg").first()).toBeVisible();
    await expect(page.getByText("Valid", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: /Find block/ }).click();
    const insertDialog = page.getByRole("dialog");
    await insertDialog.getByRole("combobox").fill("slash command");
    await insertDialog.getByRole("option").first().click();
    await page.getByRole("tab", { name: "Block" }).click();
    await expect(page.getByRole("heading", { name: "/hello" })).toBeVisible();
    await expect(page.getByLabel("Discord capability")).toContainText("INTERACTION_CREATE");
    await expect(page.getByRole("button", { name: "Test this trigger" })).toBeVisible();
    await page.getByRole("button", { name: "Test this trigger" }).click();
    await expect(page.getByRole("tab", { name: "Simulate" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByText("Run simulation")).toBeVisible();

    for (const category of ["Logic", "Values", "Flow"]) {
      await page.getByRole("treeitem", { name: category }).click();
      await expect(page.locator(".blocklyToolboxFlyout")).toBeVisible();
    }

    await page.getByRole("button", { name: /Find block/ }).click();
    const searchDialog = page.getByRole("dialog");
    await expect(searchDialog).toBeVisible();
    await searchDialog.getByRole("button", { name: /^Snippets/ }).click();
    await searchDialog.getByRole("combobox").fill("cooldown");
    await expect(searchDialog.getByText(/Member cooldown guard/i)).toBeVisible();
    await searchDialog.getByRole("button", { name: "Close" }).click();
    await expect(searchDialog).toBeHidden();

    await page.getByRole("button", { name: /Find block/ }).click();
    const utcOffsetDialog = page.getByRole("dialog");
    await utcOffsetDialog.getByRole("combobox").fill("UTC offset");
    await expect(utcOffsetDialog.getByText(/format timestamp.*UTC offset/i)).toBeVisible();
    await utcOffsetDialog.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: /Find block/ }).click();
    const timezoneDialog = page.getByRole("dialog");
    await timezoneDialog.getByRole("combobox").fill("Europe/Paris");
    await expect(timezoneDialog.getByText(/format timestamp.*timezone/i)).toBeVisible();
    await timezoneDialog.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: /Find block/ }).click();
    const timezoneBoundaryDialog = page.getByRole("dialog");
    await timezoneBoundaryDialog.getByRole("combobox").fill("local calendar day");
    await expect(timezoneBoundaryDialog.getByText(/start of day.*timezone/i)).toBeVisible();
    await timezoneBoundaryDialog.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: /Find block/ }).click();
    const timezonePartDialog = page.getByRole("dialog");
    await timezonePartDialog.getByRole("combobox").fill("calendar component");
    await expect(timezonePartDialog.getByText(/day of timestamp.*timezone/i)).toBeVisible();
    await timezonePartDialog.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: /Find block/ }).click();
    const datePartsDialog = page.getByRole("dialog");
    await datePartsDialog.getByRole("combobox").fill("UTC date components");
    await expect(datePartsDialog.getByText(/UTC timestamp from/i)).toBeVisible();
    await datePartsDialog.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: /Find block/ }).click();
    const scheduledEventDialog = page.getByRole("dialog");
    await scheduledEventDialog.getByRole("combobox").fill("exact Unix start");
    await expect(scheduledEventDialog.getByText(/create scheduled event/i)).toBeVisible();
    await scheduledEventDialog.getByRole("button", { name: "Close" }).click();

    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
    await page.getByRole("group", { name: "Theme" }).getByRole("button", { name: "Day" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "day");
    await expect(page.locator(".blocklySvg").first()).toBeVisible();

    await page.getByRole("button", { name: "Docs", exact: true }).click();
    const docsDialog = page.getByRole("dialog", { name: "Block Reference & Support" });
    await expect(docsDialog).toBeVisible();
    await docsDialog.getByLabel("Search documentation").fill("permission");
    await expect(docsDialog.getByText(/member has permission/i).first()).toBeVisible();
    await docsDialog.getByLabel("Search documentation").fill("HTTP");
    await expect(docsDialog.getByText(/external HTTPS API/i).first()).toBeVisible();
    await docsDialog.getByRole("tab", { name: "Placeholders" }).click();
    await expect(docsDialog.getByText("{http.json.PATH}").first()).toBeVisible();
    await docsDialog.getByRole("tab", { name: "Help & Support" }).click();
    await expect(docsDialog.getByRole("link", { name: /Troubleshooting/ })).toHaveAttribute(
      "href",
      "/docs/troubleshooting",
    );
    await docsDialog.getByRole("button", { name: "Close" }).click();
    await expect(docsDialog).toBeHidden();

    errors.assertClean();
  });

  test("shows the capability inspector on mobile", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1`);

    await page.getByRole("button", { name: /Find block/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox").fill("message contains");
    await dialog.getByRole("option").first().click();
    await page.getByRole("button", { name: "Preview & Test" }).click();
    await page.getByRole("tab", { name: "Block" }).click();

    const capability = page.getByLabel("Discord capability");
    await expect(capability).toBeVisible();
    await expect(capability).toContainText("MESSAGE_*");
    await expect(capability).toContainText("Privileged intent required");
    await expect(page.getByRole("link", { name: "Block docs" })).toHaveAttribute(
      "href",
      "/docs/blocks/gateway-events#message_contains",
    );
    errors.assertClean();
  });

  test("applies Daily Loot template and simulates persistent cooldown + bag list operations", async ({
    page,
  }) => {
    const errors = watchPageErrors(page);

    await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1&templates=1`);
    await applyTemplateByTitle(page, "Daily Loot, Cooldown & Bag Lists");
    await expect(page.getByText("Valid", { exact: true })).toBeVisible();

    await page.getByRole("tab", { name: "Simulate" }).click();
    await page.getByRole("button", { name: "Run simulation" }).click();
    await expect(page.getByText("Found Ruby! Bag (1 item(s)): Ruby")).toBeVisible();

    await page.getByRole("button", { name: "Run simulation" }).click();
    await expect(page.getByText(/Already claimed! Come back/).first()).toBeVisible();
    await expect(page.getByText("Only you")).toBeVisible();

    await page.locator("#sim-handler-select").selectOption("1");
    await page.getByPlaceholder("Sample item").fill("Ruby");
    await page.getByRole("button", { name: "Run simulation" }).click();
    await expect(page.getByText("Used Ruby (0 item(s) left).")).toBeVisible();

    errors.assertClean();
  });

  test("saves template in mock mode, compares History diff, checks dynamic permissions & Remove Dialog", async ({
    page,
  }) => {
    const errors = watchPageErrors(page);

    await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1&templates=1`);
    await applyTemplateByTitle(page, "^Moderation Pro Safety");
    await expect(page.getByText("Valid", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved and live")).toBeVisible();

    await page.getByRole("button", { name: "History" }).click();
    const historyDialog = page.getByRole("dialog", { name: "Version history" });
    await expect(historyDialog).toBeVisible();
    await expect(historyDialog.getByText("Compared to current editor")).toBeVisible();
    await historyDialog.getByRole("button", { name: /Version 2/ }).click();
    await expect(historyDialog.getByText(/Welcome to Discord\./)).toBeVisible();
    await historyDialog.getByRole("button", { name: "Close" }).click();

    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByRole("link", { name: "Discord connection" }).click();
    await expect(page.getByRole("heading", { name: "HTTP interactions" })).toBeVisible();
    await expect(page.getByText("Verified by Discord")).toBeVisible();
    await expect(
      page.getByText(`http://localhost:4173/interactions/${DEMO_BOT_ID}`, { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Copy URL" }).click();

    await expect(page.getByText("Enabled on Discord").first()).toBeVisible();
    await page.getByRole("button", { name: "Refresh status" }).click();
    await expect(page.getByText("Enabled on Discord")).toHaveCount(2);

    await page.getByRole("textbox", { name: "Bot token" }).fill("different-app-token");
    await page.getByRole("button", { name: "Replace token" }).click();
    await expect(page.getByText(/different Discord application/)).toBeVisible();

    await page.getByRole("textbox", { name: "Bot token" }).fill("Bot mock.valid.token");
    await page.getByRole("button", { name: "Replace token" }).click();
    await expect(page.getByText("Token replaced and verified with Discord.")).toBeVisible();

    await page.getByRole("link", { name: "Secrets and webhooks" }).click();
    await page.getByLabel("Secret name").fill("weather_api");
    await page.getByLabel("Secret value").fill("never-show-this");
    await page.getByRole("button", { name: "Save secret" }).click();
    const secret = page.locator("li").filter({ hasText: "{secret:weather_api}" });
    await expect(secret).toBeVisible();
    await expect(page.getByText("never-show-this", { exact: true })).toHaveCount(0);
    await secret.getByRole("button", { name: "Remove" }).click();
    await expect(secret).toBeHidden();

    await page.getByRole("link", { name: "General" }).click();
    await expect(page.getByText("Included permissions:")).toBeVisible();
    await expect(page.getByText("Kick Members")).toBeVisible();
    await expect(page.getByText("Manage Messages")).toBeVisible();
    await expect(page.getByText("Timeout Members")).toBeVisible();

    const inviteHref = await page
      .getByRole("link", { name: "Add to a server" })
      .first()
      .getAttribute("href");
    expect(inviteHref).toContain("permissions=1099780156482");

    await page.getByLabel("Status", { exact: true }).selectOption("dnd");
    await page.getByLabel("Activity type").selectOption("custom");
    await page.getByLabel("Activity text").fill("Helping community members");
    await page.getByRole("button", { name: "Save presence" }).click();
    await expect(page.getByText("Presence saved")).toBeVisible();
    await expect(page.getByText("Helping community members").first()).toBeVisible();

    await page.getByRole("button", { name: "Remove" }).click();
    const removeDialog = page.getByRole("dialog", { name: /Disblock Demo Bot/ });
    await expect(removeDialog).toBeVisible();
    await removeDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(removeDialog).toBeHidden();

    await page.getByRole("button", { name: "Remove" }).click();
    await page
      .getByRole("dialog", { name: /Disblock Demo Bot/ })
      .getByRole("button", { name: "Remove bot" })
      .click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "Your bots" })).toBeVisible();

    errors.assertClean();
  });
});
