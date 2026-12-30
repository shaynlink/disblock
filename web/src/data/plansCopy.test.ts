import { expect, it } from "vite-plus/test";
import { loadLocale, translated } from "../i18n/catalog.ts";
import { TRANSLATED_LOCALES } from "../i18n/locales.ts";
import { PLAN_GRID } from "./planGrid.ts";
import { PLANS_COPY } from "./plansCopy.ts";

// Alone, as on the pricing page: the other copy objects hold the same texts and would fill them.
it.each(TRANSLATED_LOCALES)("fills the values of the plan cards in %s", async (locale) => {
  await loadLocale(locale);
  const { plans } = translated(PLANS_COPY, "plans", locale);
  expect(JSON.stringify(plans)).not.toMatch(/\{\w+\}/);
  expect(plans[0]!.features[0]).toContain(String(PLAN_GRID.free_bots_per_account));
});
