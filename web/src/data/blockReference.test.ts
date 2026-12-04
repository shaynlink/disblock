import { describe, expect, it } from "vite-plus/test";
import { getBlockCatalog } from "../blocks/catalog.ts";
import { BLOCK_CATEGORY_SLUG_LIST, blockCategorySlug } from "./blockCategories.ts";
import { BLOCK_CATEGORIES, BLOCK_REFERENCE, blocksOfCategory } from "./blockReference.ts";
import { BLOCK_DESCRIPTIONS_FR } from "./blockReference.fr.ts";

/** The reference as the editor's catalog describes it: what `blockReference.json` must hold. */
function referenceFromCatalog() {
  const catalog = getBlockCatalog();
  const categories: Array<{ slug: string; name: string; colour: string }> = [];
  for (const entry of catalog) {
    const slug = blockCategorySlug(entry.category);
    if (!slug) {
      throw new Error(`Palette category "${entry.category}" has no slug in blockCategories.ts`);
    }
    if (!categories.some((category) => category.slug === slug)) {
      categories.push({ slug, name: entry.category, colour: entry.colour });
    }
  }
  return {
    categories,
    blocks: catalog.map((entry) => ({
      type: entry.type,
      category: blockCategorySlug(entry.category),
      label: entry.label,
      description: entry.description,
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

  it("has a French description for every block and none for unknown ones", () => {
    expect(Object.keys(BLOCK_DESCRIPTIONS_FR).sort()).toEqual(
      BLOCK_REFERENCE.map((block) => block.type).sort(),
    );
    for (const [type, description] of Object.entries(BLOCK_DESCRIPTIONS_FR)) {
      expect(description.trim(), type).not.toBe("");
    }
  });
});
