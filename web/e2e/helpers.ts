import { expect, type Page } from "@playwright/test";

export const DEMO_BOT_ID = "11111111-1111-1111-1111-111111111111";

export interface ErrorGuard {
  assertClean: () => void;
}

/** Attach listeners for console errors, uncaught page errors, and failed API responses (>= 400). */
export function watchPageErrors(page: Page): ErrorGuard {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const httpErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });

  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  page.on("response", (response) => {
    if (response.status() >= 400) {
      httpErrors.push(`${response.status()} ${response.url()}`);
    }
  });

  return {
    assertClean: () => {
      expect(consoleErrors, "Unexpected browser console errors").toEqual([]);
      expect(pageErrors, "Unexpected uncaught page errors").toEqual([]);
      expect(httpErrors, "Unexpected HTTP >= 400 responses").toEqual([]);
    },
  };
}

/** Select and apply a template inside an already-open TemplateDialog, filling any Quick Setup pickers. */
export async function applyTemplateByTitle(page: Page, title: string): Promise<void> {
  const list = page.getByRole("list", { name: "Available templates" });
  await list.getByRole("button", { name: new RegExp(title) }).click();
  const pickers = page.locator('select[aria-label^="Pick "]');
  const count = await pickers.count();
  for (let i = 0; i < count; i += 1) {
    await pickers.nth(i).selectOption({ index: 1 });
  }
  await page.getByRole("button", { name: "Use template" }).click();
}
