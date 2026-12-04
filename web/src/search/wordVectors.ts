/**
 * Static word vectors for the editor's search by meaning: one vector per word, distilled
 * once from a multilingual sentence model (`scripts/embeddings/distill.py`), so a query in
 * French or English lands near what it means without a model running in the browser. A
 * text's vector is the mean of its known words' vectors; their lengths carry the weight of
 * each word, so frequent words count less.
 *
 * File layout, little-endian: "DBWV", version (u16), dimensions (u16), word count (u32),
 * byte length of the words (u32); the words in UTF-8, one per line, padded to 4 bytes; one
 * float32 scale per word; then the int8 vectors, row after row.
 */
import { normalizeSearchText, vectorWords } from "../data/searchText.ts";
import wordVectorsUrl from "./wordVectors.bin?url";

export const WORD_VECTORS_MAGIC = "DBWV";
export const WORD_VECTORS_VERSION = 1;
const HEADER_BYTES = 16;

export interface WordVectors {
  /** File version and dimensions, part of the search index's fingerprint. */
  version: number;
  dims: number;
  count: number;
  /** The row of a word, by its exact lower-case form or without accents. */
  rows: ReadonlyMap<string, number>;
  scales: Float32Array;
  values: Int8Array;
}

export function parseWordVectors(buffer: ArrayBuffer): WordVectors {
  const view = new DataView(buffer);
  const magic = new TextDecoder().decode(new Uint8Array(buffer, 0, 4));
  if (magic !== WORD_VECTORS_MAGIC) {
    throw new Error("Not a word vectors file");
  }
  const version = view.getUint16(4, true);
  if (version !== WORD_VECTORS_VERSION) {
    throw new Error(`Unsupported word vectors version ${version}`);
  }
  const dims = view.getUint16(6, true);
  const count = view.getUint32(8, true);
  const wordBytes = view.getUint32(12, true);
  const words = new TextDecoder()
    .decode(new Uint8Array(buffer, HEADER_BYTES, wordBytes))
    .split("\n")
    .slice(0, count);
  if (words.length !== count) {
    throw new Error("Word vectors file is truncated");
  }
  const scalesOffset = HEADER_BYTES + Math.ceil(wordBytes / 4) * 4;
  const scales = new Float32Array(buffer, scalesOffset, count);
  const values = new Int8Array(buffer, scalesOffset + count * 4, count * dims);

  const rows = new Map<string, number>();
  words.forEach((word, row) => rows.set(word, row));
  // Accent-free spellings ("modere" for "modéré") reach the accented word unless taken.
  words.forEach((word, row) => {
    const plain = normalizeSearchText(word);
    if (!rows.has(plain)) {
      rows.set(plain, row);
    }
  });
  return { version, dims, count, rows, scales, values };
}

/**
 * The meaning of a text: the mean of its known words' vectors, L2-normalised, or null when
 * the vectors know none of its words.
 */
export function embedMeaning(vectors: WordVectors, text: string): Float32Array | null {
  const sum = new Float32Array(vectors.dims);
  let known = 0;
  for (const word of vectorWords(text)) {
    const row = vectors.rows.get(word) ?? vectors.rows.get(normalizeSearchText(word));
    if (row === undefined) {
      continue;
    }
    const scale = vectors.scales[row]!;
    const offset = row * vectors.dims;
    for (let i = 0; i < vectors.dims; i += 1) {
      sum[i]! += vectors.values[offset + i]! * scale;
    }
    known += 1;
  }
  if (known === 0) {
    return null;
  }
  let norm = 0;
  for (const value of sum) {
    norm += value * value;
  }
  if (norm === 0) {
    return null;
  }
  const scale = 1 / Math.sqrt(norm);
  for (let i = 0; i < sum.length; i += 1) {
    sum[i]! *= scale;
  }
  return sum;
}

let loading: Promise<WordVectors> | null = null;

/** Fetches and parses the vectors once; the file is a hashed asset, cached by the browser. */
export function loadWordVectors(): Promise<WordVectors> {
  loading ??= fetch(wordVectorsUrl)
    .then((response) => {
      if (!response.ok) {
        throw new Error(`Word vectors: HTTP ${response.status}`);
      }
      return response.arrayBuffer();
    })
    .then(parseWordVectors)
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}
