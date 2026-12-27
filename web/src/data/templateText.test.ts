import { describe, expect, it } from "vite-plus/test";
import { TEMPLATE_CATALOG } from "../blocks/templateCatalog.ts";
import { SUPPORTED_LOCALES } from "./publicRoutes.ts";
import { TEMPLATE_TEXT } from "./templateTextAll.ts";

describe("template texts", () => {
  it.each(SUPPORTED_LOCALES)("describe every template and setup field in %s", (locale) => {
    for (const template of TEMPLATE_CATALOG) {
      const text = TEMPLATE_TEXT[locale][template.id];
      expect(Object.keys(text.fields).sort(), template.id).toEqual(
        template.fields.map((field) => field.key).sort(),
      );
      expect(text.highlights.length, template.id).toBeGreaterThanOrEqual(3);
      expect(text.how.length, template.id).toBeGreaterThanOrEqual(3);
      expect(text.ideas.length, template.id).toBeGreaterThanOrEqual(2);
      expect(text.faq.length, template.id).toBeGreaterThanOrEqual(2);
    }
  });
});
