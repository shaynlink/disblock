/**
 * The text side of the editor's search (`search/searchIndex.ts`): character-trigram vectors
 * that keep misspelt names findable, and FTS5 queries built safely from what was typed.
 */

import { vectorWords } from "../data/searchText.ts";

export const EMBEDDING_DIM = 256;

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Embeds text as signed, hashed character trigrams of each word, L2-normalised.
 * A typo only changes a few trigrams, so misspelt names stay close in cosine.
 */
export function embedText(text: string): Float32Array {
  const vector = new Float32Array(EMBEDDING_DIM);
  for (const word of vectorWords(text)) {
    const padded = ` ${word} `;
    for (let i = 0; i + 3 <= padded.length; i += 1) {
      const hash = fnv1a(padded.slice(i, i + 3));
      vector[hash % EMBEDDING_DIM]! += hash & 0x8000_0000 ? -1 : 1;
    }
  }
  let norm = 0;
  for (const value of vector) {
    norm += value * value;
  }
  if (norm > 0) {
    const scale = 1 / Math.sqrt(norm);
    for (let i = 0; i < vector.length; i += 1) {
      vector[i]! *= scale;
    }
  }
  return vector;
}

/**
 * Turns free text into an FTS5 query of quoted terms, safe from FTS syntax. Words of three
 * letters or more match as prefixes, so a word being typed already finds; shorter ones
 * ("a", "de", "un") match only themselves instead of every word they start.
 */
export function toFtsQuery(query: string): string {
  return vectorWords(query)
    .map((word) => (word.length >= 3 ? `"${word}"*` : `"${word}"`))
    .join(" OR ");
}
