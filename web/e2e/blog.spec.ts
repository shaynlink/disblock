import { expect, test } from "@playwright/test";
import { watchPageErrors } from "./helpers.ts";

test.describe("Blog", () => {
  test("navigates from the blog index to a post and its related template", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/blog");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Blog", exact: true }).first()).toHaveAttribute(
      "aria-current",
      "page",
    );

    const postLink = page.getByRole("link", {
      name: "How to make a Discord welcome bot without code",
    });
    await expect(postLink).toBeVisible();
    await postLink.click();

    await expect(page).toHaveURL(/\/blog\/welcome-bot-without-code\/$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "How to make a Discord welcome bot without code",
      }),
    ).toBeVisible();
    await expect(page.locator("time").first()).toBeVisible();

    await page.getByRole("link", { name: "Verification Gate" }).first().click();
    await expect(page).toHaveURL(/\/templates\/verification-gate\/$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Discord verification bot template" }),
    ).toBeVisible();

    errors.assertClean();
  });

  test("switching language on a blog post keeps the same post", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/blog/welcome-bot-without-code");
    await page.getByLabel("Language").selectOption("fr");

    await expect(page).toHaveURL(/\/fr\/blog\/welcome-bot-without-code\/$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Créer un bot de bienvenue Discord sans code",
      }),
    ).toBeVisible();

    errors.assertClean();
  });

  test("filtering by topic tag opens the tag page", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/blog");
    await page
      .getByRole("region", { name: "Filter by topic" })
      .getByRole("link", { name: "Hosting" })
      .click();

    await expect(page).toHaveURL(/\/blog\/tag\/hosting\/$/);
    await expect(page.getByRole("heading", { level: 1, name: "Hosting articles" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Discord bot hosting options compared (2026)" }),
    ).toBeVisible();

    errors.assertClean();
  });
});
