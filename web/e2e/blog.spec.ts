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
    await page.getByRole("combobox", { name: "Language" }).selectOption("fr");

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

test("the release bell opens the localized article and remembers reading it", async ({ page }) => {
  const errors = watchPageErrors(page);
  await page.goto("/fr/blog/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const bell = page.getByRole("link", { name: /^Nouvelle version · Disblock v/ });
  if (process.env.DISBLOCK_PREVIEW_RELEASES !== "1") {
    await expect(bell).toHaveCount(0);
    return;
  }
  await bell.click();
  await expect(page).toHaveURL(/\/fr\/blog\/release-\d+-\d+-\d+\/$/);
  await expect(page.getByRole("heading", { name: "Ce qui change" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Voir sur GitHub" })).toHaveAttribute(
    "href",
    /\/releases\/tag\/v\d+\.\d+\.\d+$/,
  );
  await page.reload();
  await expect(page.getByRole("link", { name: /^Nouveautés · Disblock v/ })).toBeVisible();
  await page.getByRole("article").getByRole("link", { name: "Notes de version" }).click();
  await expect(page).toHaveURL(/\/fr\/blog\/tag\/changelog\/$/);
  await expect(page.getByRole("heading", { name: /^Disblock v/ }).first()).toBeVisible();
  await page.goto("/?mock=1");
  await page.getByRole("link", { name: /^What's new · Disblock v/ }).click();
  await expect(page).toHaveURL(/\/blog\/release-\d+-\d+-\d+\/$/);
  await expect(page.getByRole("heading", { name: "What changed" })).toBeVisible();
  errors.assertClean();
});

test("the release subscription is separate from the blog feed", async ({ page }) => {
  await page.goto("/fr/blog/");
  const feed = page.getByRole("link", { name: "Flux RSS des versions" });
  await expect(feed).toHaveAttribute("href", "/fr/blog/changelog/rss.xml");
  await expect(page.getByRole("link", { name: "Flux RSS", exact: true })).toHaveAttribute(
    "href",
    "/fr/blog/rss.xml",
  );
  const response = await page.request.get("/fr/blog/changelog/rss.xml");
  expect(response.headers()["content-type"]).toContain("application/rss+xml");
  const xml = await response.text();
  expect(xml).not.toContain("welcome-bot-without-code");
  if (process.env.DISBLOCK_PREVIEW_RELEASES === "1") {
    expect(xml).toContain("<item>");
    await page.goto("/fr/blog/tag/changelog/");
    await expect(feed).toBeVisible();
    await page
      .getByRole("link", { name: /^Disblock v/ })
      .first()
      .click();
    await expect(feed).toBeVisible();
  } else {
    expect(xml).not.toContain("<item>");
  }
});

test("an open tab notices a new production release without a reload", async ({ page }) => {
  await page.clock.install();
  await page.goto("/fr/blog/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.route("**/blog/changelog/rss.xml", (route) => {
    expect(route.request().method()).toBe("HEAD");
    return route.fulfill({ status: 200, headers: { "x-disblock-version": "42.3.1" } });
  });
  const bell = page.getByRole("link", { name: "Nouvelle version · Disblock v42.3.1" });
  await expect(bell).toHaveCount(0);
  await page.clock.fastForward(16_000);
  await expect(bell).toHaveAttribute("href", "/fr/blog/release-42-3-1/");
  await expect(page).toHaveURL(/\/fr\/blog\/$/);
});
