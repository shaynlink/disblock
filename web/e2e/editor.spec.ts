import { expect, test } from "@playwright/test";
import { DEMO_BOT_ID, applyTemplateByTitle, watchPageErrors } from "./helpers.ts";

test.describe("Block Editor & Settings E2E (mock mode)", () => {
  test("ignores the keydown events without a key that browser autofill sends", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1`);
    await expect(page.locator(".blocklySvg").first()).toBeVisible();

    await page.evaluate(`document.body.dispatchEvent(new Event("keydown", { bubbles: true }))`);
    await page.keyboard.press("ControlOrMeta+k");

    await expect(page.getByRole("dialog")).toBeVisible();
    errors.assertClean();
  });

  test("boots editor cleanly, opens the Logic, Text and Control flyouts, switches app theme & Block Search", async ({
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

    for (const category of ["Logic", "Text", "Control"]) {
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
    await expect(utcOffsetDialog.getByText(/write date.*UTC offset/i)).toBeVisible();
    await utcOffsetDialog.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: /Find block/ }).click();
    const timezoneDialog = page.getByRole("dialog");
    await timezoneDialog.getByRole("combobox").fill("Europe/Paris");
    await expect(timezoneDialog.getByText(/write date.*in time zone/i)).toBeVisible();
    await timezoneDialog.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: /Find block/ }).click();
    const timezoneBoundaryDialog = page.getByRole("dialog");
    await timezoneBoundaryDialog.getByRole("combobox").fill("local calendar day");
    await expect(timezoneBoundaryDialog.getByText(/start of the day.*in time zone/i)).toBeVisible();
    await timezoneBoundaryDialog.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: /Find block/ }).click();
    const timezonePartDialog = page.getByRole("dialog");
    await timezonePartDialog.getByRole("combobox").fill("calendar component");
    await expect(timezonePartDialog.getByText(/day of date.*in time zone/i)).toBeVisible();
    await timezonePartDialog.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: /Find block/ }).click();
    const datePartsDialog = page.getByRole("dialog");
    await datePartsDialog.getByRole("combobox").fill("UTC date components");
    await expect(datePartsDialog.getByText(/UTC date year/i)).toBeVisible();
    await datePartsDialog.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: /Find block/ }).click();
    const scheduledEventDialog = page.getByRole("dialog");
    await scheduledEventDialog.getByRole("combobox").fill("exact Unix start");
    await expect(scheduledEventDialog.getByText(/create event/i)).toBeVisible();
    await scheduledEventDialog.getByRole("button", { name: "Close" }).click();

    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
    await page.getByRole("group", { name: "Theme" }).getByRole("button", { name: "Day" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "day");
    await expect(page.locator(".blocklySvg").first()).toBeVisible();

    await page.getByRole("button", { name: "Docs", exact: true }).click();
    const docsDialog = page.getByRole("dialog", { name: "Block Reference & Support" });
    await expect(docsDialog).toBeVisible();
    await docsDialog.getByLabel("Search documentation").fill("permission");
    await expect(docsDialog.getByText(/the member can Manage Messages/i).first()).toBeVisible();
    await docsDialog.getByLabel("Search documentation").fill("HTTP");
    await expect(docsDialog.getByText(/external HTTPS API/i).first()).toBeVisible();
    await docsDialog.getByRole("tab", { name: "Placeholders" }).click();
    await expect(docsDialog.getByText("{http.json.PATH}").first()).toBeVisible();
    await docsDialog.getByRole("tab", { name: "Help & Support" }).click();
    await expect(docsDialog.getByRole("link", { name: /Troubleshooting/ })).toHaveAttribute(
      "href",
      "/docs/troubleshooting/",
    );
    await docsDialog.getByRole("button", { name: "Close" }).click();
    await expect(docsDialog).toBeHidden();

    errors.assertClean();
  });

  test("suggests variables while a text is typed, and Escape keeps the draft as it was", async ({
    page,
  }) => {
    const errors = watchPageErrors(page);
    const editorUrl = `/bots/${DEMO_BOT_ID}/blocks?mock=1`;
    const reply = page.locator(".blocklyBlockCanvas .blocklyText", { hasText: "Pong!" });

    await page.goto(editorUrl);
    await reply.click();
    const text = page.getByRole("textbox", { name: "Text", exact: true });
    await expect(text).toBeFocused();
    await text.press("End");
    await text.pressSequentially(" Hi {user.na");
    const suggestion = page.getByRole("option", { name: /\{user\.name\}/ });
    await expect(suggestion).toHaveAttribute("aria-selected", "true");
    await text.press("Enter");
    await expect(text).toHaveValue(/ Hi \{user\.name\}$/);

    await text.pressSequentially(" {usernam}");
    await expect(page.getByText(/Did you mean \{user\.name\}/)).toBeVisible();
    for (let i = 0; i < " {usernam}".length; i += 1) {
      await text.press("Backspace");
    }
    await page.getByRole("button", { name: "Done" }).click();
    await expect(text).toBeHidden();
    await expect(page.getByText("Draft saved, not live yet")).toBeVisible();

    const command = page.locator(".blocklyBlockCanvas .blocklyText", { hasText: /^ping$/ });
    await command.click();
    await page.locator(".blocklyHtmlInput").fill("other");
    await expect(page.getByText("Draft saved, not live yet")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(command).toBeVisible();
    await expect(page.getByText("Draft saved, not live yet")).toBeVisible();

    // Leaving asks nothing, and the draft is there on return.
    await page.reload();
    await expect(reply).toContainText("Hi {user.name}");
    await expect(command).toBeVisible();

    errors.assertClean();
  });

  test("translates a command from its block, and keeps it after a reload", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1`);

    const summary = page.locator(".blocklyBlockCanvas .translations-field");
    await expect(summary).toHaveText("add…");
    await summary.click();
    const dialog = page.getByRole("dialog", { name: "Command translations" });
    const addLanguage = dialog.getByRole("combobox", { name: "Add a language…" });
    await expect(addLanguage).toBeHidden();
    await dialog.getByRole("combobox", { name: "Main language" }).selectOption("American English");
    await expect(addLanguage.getByRole("option", { name: "American English" })).toHaveCount(0);
    await addLanguage.selectOption("French");
    await expect(dialog.getByRole("button", { name: "French 2 missing" })).toBeVisible();

    const name = dialog.getByRole("textbox", { name: "Command “ping” in French" });
    await name.fill("Dis Bonjour!");
    await expect(name).toHaveValue("dis-bonjour!");
    await expect(dialog.getByText("Only lowercase letters, digits, - _ and '.")).toBeVisible();
    await name.fill("bonjour");
    await name.press("Enter");
    await expect(dialog.getByRole("textbox", { name: /^Description/ })).toBeFocused();
    await expect(dialog.getByText("/bonjour")).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(summary).toHaveText("French · 1 missing");
    await expect(page.getByText("Draft saved, not live yet")).toBeVisible();

    await page.reload();
    await expect(summary).toHaveText("French · 1 missing");
    await page.getByRole("button", { name: "Translations", exact: true }).click();
    await expect(name).toHaveValue("bonjour");
    await expect(dialog.getByRole("combobox", { name: "Main language" })).toHaveValue("en-US");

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
      "/docs/blocks/gateway-events/#message_contains",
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
    await applyTemplateByTitle(page, "^Moderation Starter\\+ Safety");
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

    await page.getByRole("link", { name: "Secrets and incoming webhooks" }).click();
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

  test("answers a confirmation and turns the pages of a list in the simulator", async ({
    page,
  }) => {
    const errors = watchPageErrors(page);
    const reply = (content: string) => ({
      block: { type: "reply", fields: { CONTENT: content, EPHEMERAL: false } },
    });
    const workspace = {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            x: 40,
            y: 40,
            fields: { NAME: "clear", DESCRIPTION: "Clear the shop" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "show_pages",
                  fields: { PER_PAGE: 2, TITLE: "Shop", EPHEMERAL: false },
                  inputs: {
                    LIST: { block: { type: "value_text", fields: { TEXT: "sword, shield, bow" } } },
                  },
                  next: {
                    block: {
                      type: "ask_confirmation",
                      fields: { CONTENT: "Clear it all?", YES_LABEL: "Clear", NO_LABEL: "Keep" },
                      inputs: { THEN: reply("Shop cleared"), ELSE: reply("Nothing changed") },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    };
    await page.addInitScript(
      (draft) => {
        sessionStorage.setItem("disblock_dev_mock_draft", draft);
      },
      JSON.stringify({ workspace, base_version: 2, updated_at: new Date().toISOString() }),
    );
    await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1`);
    await expect(page.getByText("Valid", { exact: true })).toBeVisible();

    await page.getByRole("tab", { name: "Simulate" }).click();
    await page.getByRole("button", { name: "Run simulation" }).click();
    const sent = (text: RegExp) => page.locator("span").filter({ hasText: text });
    await expect(sent(/^sword\s+shield$/)).toBeVisible();
    await page.getByRole("button", { name: "▶" }).click();
    await expect(page.getByText("2 / 2")).toBeVisible();
    await expect(sent(/^bow$/)).toBeVisible();

    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await expect(sent(/^Shop cleared$/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Clear", exact: true })).toHaveCount(0);
    errors.assertClean();
  });

  test("replaces several texts in one block, whose rows + and − change", async ({ page }) => {
    const errors = watchPageErrors(page);
    const text = (value: string) => ({
      shadow: { type: "value_text", fields: { TEXT: value } },
    });
    const workspace = {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "slash_command",
            x: 40,
            y: 40,
            fields: { NAME: "clean", DESCRIPTION: "Cleans a text" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "variable_set",
                  fields: { SCOPE: "local", NAME: "clean" },
                  inputs: {
                    VALUE: {
                      block: {
                        id: "replace_all",
                        type: "value_text_replace_many",
                        extraState: { size: 2 },
                        inputs: {
                          TEXT: text("cat dog &quot;"),
                          FROM0: text("cat"),
                          TO0: text("dog"),
                          FROM1: text("dog"),
                          TO1: text("cat"),
                        },
                      },
                    },
                  },
                  next: {
                    block: {
                      type: "reply",
                      fields: { CONTENT: "{var:clean}", EPHEMERAL: false },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    };
    await page.addInitScript(
      (draft) => {
        sessionStorage.setItem("disblock_dev_mock_draft", draft);
      },
      JSON.stringify({ workspace, base_version: 2, updated_at: new Date().toISOString() }),
    );
    await page.goto(`/bots/${DEMO_BOT_ID}/blocks?mock=1`);
    await expect(page.getByText("Valid", { exact: true })).toBeVisible();

    const block = page.locator('.blocklyBlockCanvas [data-id="replace_all"]');
    const buttons = block.locator("image");
    await expect(block.getByText("→")).toHaveCount(2);
    await buttons.last().click();
    await expect(block.getByText("→")).toHaveCount(3);
    await buttons.first().click();
    await expect(block.getByText("→")).toHaveCount(2);

    await page.getByRole("tab", { name: "Simulate" }).click();
    await page.getByRole("button", { name: "Run simulation" }).click();
    await expect(
      page
        .locator("span")
        .filter({ hasText: /^dog cat &quot;$/ })
        .first(),
    ).toBeVisible();
    errors.assertClean();
  });
});
