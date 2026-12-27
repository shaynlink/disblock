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
      "/tools/discord-components-builder",
      "/tools/discord-snowflake-decoder",
      "/tools/discord-color-picker",
      "/tools/discord-slash-command-builder",
    ]) {
      await expect(page.locator(`main a[href="${path}/"]`).first()).toBeVisible();
    }

    await page.goto("/fr/tools");
    await expect(
      page.locator('main a[href="/fr/tools/discord-embed-builder/"]').first(),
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

  test("the components builder validates, round-trips JSON, and opens in Disblock", async ({
    page,
  }) => {
    const errors = watchPageErrors(page);

    await page.goto("/tools/discord-components-builder");
    const json = page.locator("section[aria-labelledby='components-json-heading'] pre");
    await expect(json).toContainText('"custom_id": "ticket_open"');

    const roundTrip = [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 3,
            custom_id: "approve_user",
            label: "Approve",
          },
          {
            type: 2,
            style: 5,
            url: "https://disblock.org",
            label: "Website",
          },
        ],
      },
      {
        type: 1,
        components: [
          {
            type: 8,
            custom_id: "pick_channel",
            channel_types: [0, 15],
          },
        ],
      },
    ];
    await page
      .getByLabel("Paste a components array, action row, or message JSON")
      .fill(JSON.stringify(roundTrip));
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByText("Imported into the builder.")).toBeVisible();
    await expect(json).toContainText('"custom_id": "approve_user"');
    await expect(json).toContainText('"custom_id": "pick_channel"');
    await expect(
      page.getByText("Valid: all Discord limits and unique custom IDs pass."),
    ).toBeVisible();

    await page.addInitScript(
      `localStorage.setItem("disblock_signed_in", "1"); sessionStorage.setItem("disblock_dev_mock", "1");`,
    );
    await page.goto("/tools/discord-components-builder");
    await page.getByRole("button", { name: "Open in Disblock" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("Add the components from the components builder")).toBeVisible();
    await page.getByRole("link", { name: "Edit blocks" }).first().click();
    await expect(page).toHaveURL(/\/blocks$/);
    await expect(page.locator(".blocklyText", { hasText: /ticket_open/ }).first()).toBeVisible();

    errors.assertClean();
  });

  test("the snowflake decoder decodes Discord's test vector and converts dates", async ({
    page,
  }) => {
    const errors = watchPageErrors(page);

    await page.goto("/tools/discord-snowflake-decoder");
    await expect(page.getByText("2016-04-30 11:18:25.796 UTC")).toBeVisible();
    await expect(page.getByText("<t:1462015105:F>")).toBeVisible();

    const decodeSection = page.locator("section[aria-labelledby='decode-heading']");
    await decodeSection
      .getByLabel("Snowflake ID, mention, or message link")
      .fill(
        "https://discord.com/channels/175928847299117063/175928847299117063/175928847299117063",
      );
    await expect(decodeSection.getByText("Server", { exact: true })).toBeVisible();
    await expect(decodeSection.getByText("Channel", { exact: true })).toBeVisible();
    await expect(decodeSection.getByText("Message", { exact: true })).toBeVisible();

    const reverseSection = page.locator("section[aria-labelledby='reverse-heading']");
    await reverseSection.getByLabel("Date", { exact: true }).fill("2016-04-30");
    await reverseSection.getByLabel("Time", { exact: true }).fill("12:00");
    await expect(reverseSection.locator("code")).toBeVisible();

    errors.assertClean();
  });

  test("the colour picker converts values and links to the embed builder", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/tools/discord-color-picker");
    const intInput = page.getByLabel("Discord integer (0–16777215)");
    await expect(intInput).toHaveValue("5793266");

    await page.getByRole("button", { name: /Teal \(#1ABC9C, 1752220\)/ }).click();
    await expect(intInput).toHaveValue("1752220");
    await expect(page.getByLabel("Hex (#RRGGBB)")).toHaveValue("#1ABC9C");

    await page.getByRole("link", { name: "Use in the embed builder" }).click();
    await expect(page).toHaveURL(/\/tools\/discord-embed-builder\/\?color=1abc9c$/);
    await expect(page.locator("section[aria-labelledby='embed-json-heading'] pre")).toContainText(
      '"color": 1752220',
    );

    errors.assertClean();
  });

  test("the slash command builder validates, round-trips JSON, and opens in Disblock", async ({
    page,
  }) => {
    const errors = watchPageErrors(page);

    await page.goto("/tools/discord-slash-command-builder");
    const json = page.locator("section[aria-labelledby='cmd-json-heading'] pre");
    await expect(json).toContainText('"name": "warn"');

    const roundTrip = [
      {
        type: 1,
        name: "ban",
        description: "Ban a member",
        default_member_permissions: "4",
        options: [
          {
            type: 6,
            name: "target",
            description: "Member to ban",
            required: true,
          },
          {
            type: 3,
            name: "reason",
            description: "Reason",
            min_length: 3,
            max_length: 120,
          },
        ],
      },
    ];
    await page
      .getByLabel("Paste a command JSON object or PUT array")
      .fill(JSON.stringify(roundTrip));
    await page.getByRole("button", { name: "Validate & load", exact: true }).click();
    await expect(page.getByText("Loaded JSON into the builder.")).toBeVisible();
    await expect(json).toContainText('"name": "ban"');
    await expect(page.getByText("Valid: passes every Discord CHAT_INPUT rule.")).toBeVisible();

    await page.addInitScript(
      `localStorage.setItem("disblock_signed_in", "1"); sessionStorage.setItem("disblock_dev_mock", "1");`,
    );
    await page.goto("/tools/discord-slash-command-builder");
    await page.getByRole("button", { name: "Open in Disblock" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("Add the slash command from the command builder")).toBeVisible();
    await page.getByRole("link", { name: "Edit blocks" }).first().click();
    await expect(page).toHaveURL(/\/blocks$/);
    await expect(page.locator(".blocklyText", { hasText: /warn/ }).first()).toBeVisible();

    errors.assertClean();
  });
});
