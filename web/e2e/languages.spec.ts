import { type Locator, expect, test } from "@playwright/test";
import { watchPageErrors } from "./helpers.ts";

const HANGUL = /[가-힣]/;
const CYRILLIC = /[а-яі]/;

/** What the fields of the demo's blocks hold. */
async function fieldTexts(fields: Locator): Promise<string> {
  const values = await fields.all().then((all) => Promise.all(all.map((one) => one.inputValue())));
  return values.join(" ");
}

test.describe("Languages of the public site", () => {
  test("a language picked in the header or the footer translates the page", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/ko/");
    const title = page.getByRole("heading", { level: 1 });
    const picker = page.getByRole("banner").getByRole("combobox");
    const blocks = page.locator(".play-input");
    await expect(title).toHaveText(HANGUL);
    expect(await fieldTexts(blocks)).toMatch(HANGUL);

    await picker.selectOption("uk");
    await expect(title).toHaveText(CYRILLIC);
    await expect(page).toHaveURL(/\/uk\/$/);
    await expect(picker).toHaveValue("uk");
    await expect(page.getByRole("contentinfo")).toContainText(CYRILLIC);
    // The demo's blocks start again in the page's words.
    const words = await fieldTexts(blocks);
    expect(words).toMatch(CYRILLIC);
    expect(words).not.toMatch(HANGUL);

    await page.getByRole("contentinfo").getByRole("link", { name: "Français" }).click();
    await expect(title).toHaveText(/bots Discord/);
    await expect(picker).toHaveValue("fr");

    await page.goBack();
    await expect(title).toHaveText(CYRILLIC);
    await expect(picker).toHaveValue("uk");
    errors.assertClean();
  });

  test("the page never shows in English while a language loads", async ({ page }) => {
    await page.goto("/ko/");
    const title = page.getByRole("heading", { level: 1 });
    const picker = page.getByRole("banner").getByRole("combobox");
    await expect(title).toHaveText(HANGUL);

    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/i18n\/uk\/landing\.json/, async (route) => {
      await held;
      await route.continue();
    });
    const asked = page.waitForRequest(/\/i18n\/uk\/landing\.json/);
    await picker.selectOption("uk");
    await asked;
    await expect(picker).toHaveValue("uk");
    await expect(title).toHaveText(HANGUL);

    release();
    await expect(title).toHaveText(CYRILLIC);
  });

  test("a tool's sample follows the language until the visitor changes it", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/tools/discord-text-formatting/");
    const text = page.getByRole("main").getByRole("textbox").first();
    const picker = page.getByRole("banner").getByRole("combobox");
    const english = await text.inputValue();

    await picker.selectOption("uk");
    await expect(text).toHaveValue(CYRILLIC);
    expect(await text.inputValue()).not.toBe(english);

    await text.fill("**mine**");
    await picker.selectOption("fr");
    await expect(page).toHaveURL(/\/fr\/tools\/discord-text-formatting\/$/);
    await expect(page.getByRole("contentinfo")).toContainText("Tarifs");
    await expect(text).toHaveValue("**mine**");
    errors.assertClean();
  });
});
