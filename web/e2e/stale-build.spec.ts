import { expect, test } from "@playwright/test";

const LEGAL_PAGE = /\/LegalPage\.tsx/;

test.describe("a page whose file a deploy removed", () => {
  test("reloads by itself at the address the visitor was going to", async ({ page }) => {
    await page.goto("/pricing/");
    // The tab runs the old build until it loads a document again, which has the file.
    let staleBuild = true;
    page.on("request", (request) => {
      if (request.isNavigationRequest()) {
        staleBuild = false;
      }
    });
    await page.route(LEGAL_PAGE, (route) =>
      staleBuild ? route.fulfill({ status: 404 }) : route.continue(),
    );
    const reloaded = page.waitForEvent("load");
    await page.locator('footer a[href^="/legal"]').first().click();
    await reloaded;

    await expect(page).toHaveURL(/\/legal\/?$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("This page could not load.")).toHaveCount(0);
  });

  test("says so, without looping, when the file is still missing", async ({ page }) => {
    let loads = 0;
    page.on("load", () => {
      loads += 1;
    });
    await page.route(LEGAL_PAGE, (route) => route.fulfill({ status: 404 }));
    await page.goto("/legal/");

    await expect(page.getByRole("heading", { name: "This page could not load." })).toBeVisible();
    await expect(page.getByText("Unexpected Application Error!")).toHaveCount(0);
    expect(loads).toBe(2);

    await page.unroute(LEGAL_PAGE);
    await page.getByRole("button", { name: "Refresh the page" }).click();
    await expect(page.getByText("This page could not load.")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("covers the page where applications ask for access", async ({ page }) => {
    await page.route(/\/AuthorizePage\.tsx/, (route) => route.fulfill({ status: 404 }));
    await page.goto("/oauth/authorize?client_id=demo");

    await expect(page.getByRole("heading", { name: "This page could not load." })).toBeVisible();
    await expect(page).toHaveURL(/\/oauth\/authorize\?client_id=demo$/);
  });
});
