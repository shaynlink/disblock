import { expect, test } from "@playwright/test";
import { DEMO_BOT_ID, watchPageErrors } from "./helpers.ts";

const EDITOR = `/bots/${DEMO_BOT_ID}/blocks?mock=1`;

test.describe("Editor search, graph checks and rename (mock mode)", () => {
  test("Cmd+K finds blocks by meaning and opens templates", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.goto(EDITOR);
    await expect(page.locator(".blocklySvg").first()).toBeVisible();

    await page.getByRole("button", { name: /Find block/ }).click();
    const dialog = page.getByRole("dialog", { name: "Search" });
    await expect(dialog.getByText("Searches by meaning too")).toBeVisible();
    await dialog.getByRole("combobox").fill("when someone joins the server");
    await expect(
      dialog
        .getByRole("group", { name: "Blocks" })
        .getByRole("option", { name: /^when a member joins/ }),
    ).toBeVisible();

    await dialog.getByRole("combobox").fill("welcome new members");
    const template = dialog
      .getByRole("group", { name: "Templates" })
      .getByRole("option", { name: /Welcome & Goodbye/ });
    await template.click();
    await expect(page.getByRole("list", { name: "Available templates" })).toBeVisible();
    errors.assertClean();
  });

  test("searches in French", async ({ page }) => {
    await page.addInitScript("window.localStorage.setItem('disblock_ui_locale', 'fr')");
    const errors = watchPageErrors(page);
    await page.goto(EDITOR);
    await expect(page.locator(".blocklySvg").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Chercher un bloc/ })).toBeVisible();

    await page.keyboard.press("ControlOrMeta+k");
    const dialog = page.getByRole("dialog", { name: "Recherche" });
    await expect(dialog.getByText("Cherche aussi par le sens")).toBeVisible();
    await dialog.getByRole("combobox").fill("quand quelqu'un rejoint le serveur");
    await expect(
      dialog
        .getByRole("group", { name: "Blocs" })
        .getByRole("option", { name: /quand un membre arrive/ }),
    ).toBeVisible();
    await dialog.getByRole("combobox").fill("cooldown");
    await expect(
      dialog.getByRole("group", { name: "Documentation" }).getByRole("option").first(),
    ).toBeVisible();
    errors.assertClean();
  });

  test("warns about a variable never read, and renames it everywhere", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.goto(EDITOR);
    await expect(page.locator(".blocklySvg").first()).toBeVisible();

    await page.getByRole("button", { name: /Find block/ }).click();
    const dialog = page.getByRole("dialog", { name: "Search" });
    await dialog.getByRole("combobox").fill("set variable");
    await dialog
      .getByRole("group", { name: "Blocks" })
      .getByRole("option", { name: /^set/ })
      .first()
      .click();

    await page.getByRole("button", { name: /warning/ }).click();
    await expect(
      page
        .getByRole("list", { name: "Editor validation issues" })
        .getByText(/written but never read/),
    ).toBeVisible();

    await page.getByRole("button", { name: "Outline" }).click();
    const outline = page.getByRole("dialog", { name: "Workspace outline" });
    await outline.getByRole("tab", { name: /Variables/ }).click();
    await outline.getByRole("button", { name: /^Rename member:points$/ }).click();
    const field = outline.getByLabel("New name for member:points");
    await field.fill("Coins Total");
    await expect(field).toHaveValue("coins_total");
    await outline.getByRole("button", { name: "Rename", exact: true }).click();
    await expect(outline.getByRole("status")).toContainText("“points” to “coins_total”");
    await expect(outline.getByText("member:coins_total")).toBeVisible();
    errors.assertClean();
  });
});

test("the editor offers RSS subscriptions, WebSub and XML conversions", async ({ page }) => {
  const errors = watchPageErrors(page);
  await page.goto(EDITOR);
  await expect(page.locator(".blocklySvg").first()).toBeVisible();
  await page.getByRole("button", { name: /Find block/ }).click();
  const dialog = page.getByRole("dialog", { name: "Search" });
  const search = dialog.getByRole("combobox");
  const blocks = dialog.getByRole("group", { name: "Blocks" });
  await search.fill("RSS");
  await expect(
    blocks.getByRole("option", { name: /when a new item appears in RSS/ }),
  ).toBeVisible();
  await expect(blocks.getByRole("option", { name: /set RSS subscription/ })).toBeVisible();
  await search.fill("WebSub");
  await expect(blocks.getByRole("option", { name: /publish feed/ })).toBeVisible();
  await search.fill("XML");
  await expect(blocks.getByRole("option", { name: /convert XML/ })).toBeVisible();
  await expect(blocks.getByRole("option", { name: /convert object/ })).toBeVisible();
  errors.assertClean();
});
