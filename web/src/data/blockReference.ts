/**
 * Every block of the editor, for the public block reference. `blockReference.json` is
 * generated from the editor's catalog (`blockReference.test.ts` keeps it in step), so the docs
 * never describe a block the editor does not have, and this module does not load Blockly.
 */
import reference from "./blockReference.json";
import { type BlockCategorySlug, isBlockCategorySlug } from "./blockCategories.ts";
import { BLOCK_REFERENCE_COPY } from "./blockReferenceCopy.ts";
import type { Locale } from "../i18n/locales.ts";
import { type Pair, catalogText, translated } from "../i18n/catalog.ts";
import { lineText, translatedOption } from "../blocks/labelText.ts";

export interface BlockReferenceCategory {
  slug: BlockCategorySlug;
  /** The editor's colour for the category's blocks. */
  colour: string;
}

export interface BlockReferenceEntry {
  type: string;
  category: BlockCategorySlug;
  /** The block's text as the editor draws it, fields shown as "…": see `blockReferenceLabel`. */
  label: Pair;
  /** What the text shows for its menus, in English, and for its switches, nothing. */
  choices: Readonly<Record<string, string>>;
  /** The block starts a run. */
  trigger: boolean;
  /** What the block does, in English: its tooltip in the editor. */
  description: string;
}

function categorySlug(value: string | null): BlockCategorySlug {
  if (value === null || !isBlockCategorySlug(value)) {
    throw new Error(`blockReference.json names an unknown category "${String(value)}"`);
  }
  return value;
}

export const BLOCK_CATEGORIES: readonly BlockReferenceCategory[] = reference.categories.map(
  (category) => ({ ...category, slug: categorySlug(category.slug) }),
);

export const BLOCK_REFERENCE: readonly BlockReferenceEntry[] = reference.blocks.map((block) => ({
  ...block,
  choices: block.choices as Readonly<Record<string, string>>,
  category: categorySlug(block.category),
}));

/** A block's text as the editor draws it in a language, fields shown as "…". */
export function blockReferenceLabel(block: BlockReferenceEntry, locale: Locale): string {
  if (locale === "en" || locale === "fr") {
    return block.label[locale];
  }
  const line = catalogText(locale, "blocks", `${block.type}.0`);
  if (line === undefined) {
    // A block that is only a menu, such as true or false, has no line to translate.
    const menu = Object.entries(block.choices).find(([, choice]) => choice === block.label.en);
    return menu ? translatedOption(locale, block.type, ...menu) : block.label.en;
  }
  return lineText(line, (field) => {
    const choice = block.choices[field];
    return choice ? translatedOption(locale, block.type, field, choice) : (choice ?? "…");
  });
}

export function blockCategory(slug: BlockCategorySlug): BlockReferenceCategory {
  const category = BLOCK_CATEGORIES.find((item) => item.slug === slug);
  if (!category) {
    throw new Error(`No block category "${slug}"`);
  }
  return category;
}

/** The blocks of one category, in palette order. */
export function blocksOfCategory(slug: BlockCategorySlug): BlockReferenceEntry[] {
  return BLOCK_REFERENCE.filter((block) => block.category === slug);
}

/** A block reference page's title and description: the index's, or a category's. */
export function blockReferenceSeo(
  locale: Locale,
  category: BlockCategorySlug | null,
): { title: string; description: string } {
  const copy = translated(BLOCK_REFERENCE_COPY, "blockReference", locale);
  if (category === null) {
    return { title: copy.seo.indexTitle, description: copy.seo.indexDescription };
  }
  const name = copy.categories[category].name;
  return {
    title: copy.seo.categoryTitle(name),
    description: copy.seo.categoryDescription(name, blocksOfCategory(category).length),
  };
}
