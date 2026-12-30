import { expect, test } from "@playwright/test";
import { watchPageErrors } from "./helpers.ts";

test.describe("Public site", () => {
  test("the landing's program can be edited, extended and run", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/");
    const chat = page.getByRole("log");
    await expect(chat).toContainText("You have 50 coins.");

    await page.getByRole("textbox", { name: "Command name" }).fill("Pay Day");
    await page.getByRole("textbox", { name: "Coins added" }).fill("100");
    await page.getByRole("button", { name: "Give a role at a score" }).click();
    await expect(page.getByRole("textbox", { name: "Coins needed for the role" })).toBeFocused();
    await page.getByRole("button", { name: "Run /pay-day" }).click();
    await expect(chat).toContainText("You have 150 coins.");
    await expect(chat).toContainText("Alex received the role Regular.");

    await page.getByRole("button", { name: "Remove the block “Reply”" }).click();
    await page.getByRole("button", { name: "Run /pay-day" }).click();
    await expect(chat).toContainText("nothing answered");

    await page.getByRole("button", { name: "Reset" }).click();
    await expect(page.getByRole("button", { name: "Run /daily" })).toBeVisible();
    errors.assertClean();
  });

  test("the marketing menu works on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("link", { name: "Pricing", exact: true }).first().click();
    await expect(page).toHaveURL(/\/pricing\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate("document.documentElement.scrollWidth")).toBe(375);
  });

  test("the pricing page lists every plan and the full limits table", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/pricing");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const plan of ["Free", "Nano", "Starter", "Pro", "Ultra", "Max"]) {
      await expect(page.getByRole("columnheader", { name: plan, exact: true })).toBeVisible();
    }
    await expect(page.getByRole("rowheader", { name: "Runs per month" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Pricing", exact: true }).first()).toHaveAttribute(
      "aria-current",
      "page",
    );

    errors.assertClean();
  });

  test("a template page shows its setup, plan and intents", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/templates/role-menu");
    await expect(
      page.getByRole("heading", { level: 1, name: "Discord role menu bot template" }),
    ).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Templates");
    await expect(page.getByRole("heading", { name: "What you set up" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Use this template" })).toBeVisible();

    await page.goto("/fr/templates/role-menu");
    await expect(
      page.getByRole("heading", { level: 1, name: "Modèle de bot de menu de rôles Discord" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Utiliser ce modèle" })).toBeVisible();

    errors.assertClean();
  });

  test("a missing address says so, and leads back to the site", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/fr/nope");
    await expect(
      page.getByRole("heading", { level: 1, name: "Cette page n'existe pas" }),
    ).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
    await page.getByRole("main").getByRole("link", { name: "Modèles" }).click();
    await expect(page).toHaveURL(/\/fr\/templates\/$/);
    await expect(page.locator('meta[name="robots"]')).not.toHaveAttribute("content", "noindex");

    errors.assertClean();
  });

  test("the Disblock FAQ template publishes its HTTP-only support commands", async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.addInitScript(
      `localStorage.setItem("disblock_signed_in", "1"); sessionStorage.setItem("disblock_dev_mock", "1");`,
    );

    await page.goto("/templates/disblock-faq");
    await expect(
      page.getByRole("heading", { level: 1, name: "Discord FAQ bot template" }),
    ).toBeVisible();
    await expect(page.getByText("No privileged intent and no permanent connection")).toBeVisible();
    await expect(page.getByText("English documentation URL")).toBeVisible();
    await expect(page.getByText("Bug reports channel ID")).toBeVisible();

    await page.getByRole("button", { name: "Use this template" }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole("link", { name: "Edit blocks" }).first().click();
    await expect(page).toHaveURL(/\/blocks\?templates=disblock_faq$/);
    await expect(
      page.getByRole("dialog").getByRole("heading", { name: "Disblock FAQ" }),
    ).toBeVisible();

    errors.assertClean();
  });

  test("the BotGhost comparison is dated and sourced", async ({ page }) => {
    const errors = watchPageErrors(page);

    await page.goto("/compare/botghost");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("table")).toContainText("BotGhost");
    await expect(page.getByText(/BotGhost facts last checked on/)).toBeVisible();
    await expect(page.getByRole("link", { name: /BotGhost — Pricing/ })).toHaveAttribute(
      "href",
      "https://botghost.com/pricing",
    );

    errors.assertClean();
  });

  test("Use this template, once signed in, opens the editor on that template", async ({ page }) => {
    const errors = watchPageErrors(page);
    // A string runs in the page: the e2e project is type-checked without the DOM library.
    await page.addInitScript(
      `localStorage.setItem("disblock_signed_in", "1"); sessionStorage.setItem("disblock_dev_mock", "1");`,
    );

    await page.goto("/templates/role-menu");
    // The header switches to the dashboard link once the session is confirmed.
    await expect(page.getByRole("link", { name: "Open dashboard" })).toBeVisible();
    await page.getByRole("button", { name: "Use this template" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("Add the Role Menu template")).toBeVisible();
    await page.getByRole("link", { name: "Edit blocks" }).first().click();

    await expect(page).toHaveURL(/\/blocks\?templates=role_menu$/);
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { level: 2, name: "Role Menu" })).toBeVisible();

    errors.assertClean();
  });
});
