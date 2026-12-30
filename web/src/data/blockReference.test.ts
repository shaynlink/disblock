import { describe, expect, it } from "vite-plus/test";
import "../i18n/allCatalogs.ts";
import { SUPPORTED_LOCALES } from "../i18n/locales.ts";
import { blockLabel, blockNameChoices, getBlockCatalog } from "../blocks/catalog.ts";
import { PALETTE } from "../blocks/palette.ts";
import { BLOCK_CATEGORY_SLUG_LIST } from "./blockCategories.ts";
import {
  BLOCK_CATEGORIES,
  BLOCK_REFERENCE,
  blockReferenceLabel,
  blocksOfCategory,
} from "./blockReference.ts";
import { BLOCK_DESCRIPTIONS_FR } from "./blockReference.fr.ts";

/** The reference as the editor's palette describes it: what `blockReference.json` must hold. */
function referenceFromCatalog() {
  const french = new Map(getBlockCatalog("fr").map((entry) => [entry.type, entry.label]));
  return {
    categories: PALETTE.flat().map(({ slug, colour }) => ({ slug, colour })),
    blocks: getBlockCatalog("en").map((entry) => ({
      type: entry.type,
      category: entry.category,
      label: { en: entry.label, fr: french.get(entry.type) },
      choices: blockNameChoices(entry.type),
      description: entry.description,
      trigger: entry.isTrigger,
    })),
  };
}

describe("block reference", () => {
  // `vp test -u` regenerates the file after a block changes; CI fails while it is stale.
  it("matches the editor's block catalog", async () => {
    await expect(`${JSON.stringify(referenceFromCatalog(), null, 2)}\n`).toMatchFileSnapshot(
      "./blockReference.json",
    );
  });

  it("describes every block", () => {
    for (const block of BLOCK_REFERENCE) {
      expect(block.description, block.type).not.toBe("");
    }
    expect(new Set(BLOCK_REFERENCE.map((block) => block.type)).size).toBe(BLOCK_REFERENCE.length);
  });

  it("has a page for every category, in palette order, none empty", () => {
    expect(BLOCK_CATEGORIES.map((category) => category.slug)).toEqual(BLOCK_CATEGORY_SLUG_LIST);
    for (const slug of BLOCK_CATEGORY_SLUG_LIST) {
      expect(blocksOfCategory(slug).length, slug).toBeGreaterThan(0);
    }
  });

  it.each(SUPPORTED_LOCALES)("names every block as the editor does in %s", (locale) => {
    expect(BLOCK_REFERENCE.map((block) => blockReferenceLabel(block, locale))).toEqual(
      BLOCK_REFERENCE.map((block) => blockLabel(block.type, locale)),
    );
  });

  it("describes every block in French too", () => {
    expect(Object.keys(BLOCK_DESCRIPTIONS_FR).sort()).toEqual(
      BLOCK_REFERENCE.map((block) => block.type).sort(),
    );
  });
});
