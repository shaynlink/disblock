/**
 * The help center's search over the block reference: a chunk the help center loads once a
 * reader starts typing, so the page itself does not carry every block's description.
 */
import {
  BLOCK_REFERENCE,
  type BlockReferenceEntry,
  blockCategory,
  blockReferenceLabel,
} from "./blockReference.ts";
import type { Locale } from "../i18n/locales.ts";
import { normalizeSearchText, searchTerms } from "./searchText.ts";

export interface BlockSearchHit {
  block: BlockReferenceEntry;
  /** The description in the page's language. */
  description: string;
  /** The colour of the block's category in the editor. */
  colour: string;
  score: number;
}

/**
 * Every word of the query must appear in the block's name, type or description (English, and
 * the page's language when it is another). The name and type weigh more than the description.
 */
export function searchBlocks(
  query: string,
  locale: Locale,
  translated: Record<string, string> | null,
  limit = 6,
): BlockSearchHit[] {
  const terms = searchTerms(query);
  if (terms.length === 0) {
    return [];
  }

  const hits: BlockSearchHit[] = [];
  for (const block of BLOCK_REFERENCE) {
    const description = translated?.[block.type] ?? block.description;
    const label = `${block.label.en} ${blockReferenceLabel(block, locale)}`;
    const name = normalizeSearchText(`${label} ${block.type} ${block.type.replaceAll("_", " ")}`);
    const text = normalizeSearchText(`${block.description} ${description}`);
    if (!terms.every((term) => name.includes(term) || text.includes(term))) {
      continue;
    }
    const score = terms.reduce(
      (total, term) => total + (name.includes(term) ? 3 : 0) + (text.includes(term) ? 1 : 0),
      0,
    );
    hits.push({ block, description, colour: blockCategory(block.category).colour, score });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
