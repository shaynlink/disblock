import type { BatchOperation, Database, JsonValue } from "@liliadb/wasm";
import type { BlockCatalogEntry } from "./catalog.ts";

/**
 * Block palette search on LiliaDB: BM25 full-text over each block's name,
 * category and description, fused (Reciprocal Rank Fusion) with a vector
 * search over character trigrams of its name, which keeps typos findable.
 */

const COLLECTION = "block_catalog";
const MANIFEST_SPACE = "search_indexes";
/** LiliaDB rejects a batch with more than 1,000 operations. */
const MAX_BATCH_OPERATIONS = 500;
/** Bumped whenever the indexed text or the embedding changes shape. */
const INDEX_VERSION = 1;
export const EMBEDDING_DIM = 256;
/** A vector-only match is listed when it is this close to the best one... */
const RELATIVE_VECTOR_SIMILARITY = 0.75;
/** ...and never below this cosine similarity. */
const MIN_VECTOR_SIMILARITY = 0.2;

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function words(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/**
 * Embeds text as signed, hashed character trigrams of each word, L2-normalised.
 * A typo only changes a few trigrams, so misspelt names stay close in cosine.
 */
export function embedText(text: string): Float32Array {
  const vector = new Float32Array(EMBEDDING_DIM);
  for (const word of words(text)) {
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

function nameText(entry: BlockCatalogEntry): string {
  return `${entry.label} ${entry.type.replace(/_/g, " ")}`;
}

function documentText(entry: BlockCatalogEntry): string {
  return [entry.label, entry.type.replace(/_/g, " "), entry.category, entry.description].join("\n");
}

function catalogFingerprint(entries: readonly BlockCatalogEntry[]): string {
  const text = entries.map((entry) => `${entry.type}\u0000${documentText(entry)}`).join("\u0001");
  return `${INDEX_VERSION}:${EMBEDDING_DIM}:${entries.length}:${fnv1a(text).toString(16)}`;
}

interface IndexManifest {
  fingerprint: string;
  ids: string[];
}

function parseManifest(value: JsonValue | undefined): IndexManifest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const { fingerprint, ids } = value;
  if (typeof fingerprint !== "string" || !Array.isArray(ids)) {
    return null;
  }
  return { fingerprint, ids: ids.filter((id): id is string => typeof id === "string") };
}

/**
 * Indexes the block catalog unless the stored index already matches it.
 * Old documents are replaced in bounded batches, then the manifest is updated.
 */
export async function ensureBlockSearchIndex(
  db: Database,
  entries: readonly BlockCatalogEntry[],
): Promise<void> {
  const fingerprint = catalogFingerprint(entries);
  const manifest = parseManifest((await db.json.get(MANIFEST_SPACE, COLLECTION))?.value);
  if (manifest?.fingerprint === fingerprint) {
    return;
  }

  const operations: BatchOperation[] = [];
  for (const id of manifest?.ids ?? []) {
    operations.push({ model: "fts_delete", collection: COLLECTION, docId: id });
    operations.push({ model: "vector_delete", collection: COLLECTION, id });
  }
  for (const entry of entries) {
    operations.push({
      model: "fts_index",
      collection: COLLECTION,
      docId: entry.type,
      content: documentText(entry),
    });
    operations.push({
      model: "vector_set",
      collection: COLLECTION,
      id: entry.type,
      dim: EMBEDDING_DIM,
      elementType: "float32",
      vector: embedText(nameText(entry)),
    });
  }
  for (let offset = 0; offset < operations.length; offset += MAX_BATCH_OPERATIONS) {
    await db.batch(operations.slice(offset, offset + MAX_BATCH_OPERATIONS));
  }
  await db.batch([
    {
      model: "json_put",
      space: MANIFEST_SPACE,
      id: COLLECTION,
      value: { fingerprint, ids: entries.map((entry) => entry.type) },
    },
  ]);
}

/** Turns free text into an FTS5 query of quoted prefix terms, safe from FTS syntax. */
export function toFtsQuery(query: string): string {
  return words(query)
    .map((word) => `"${word}"*`)
    .join(" OR ");
}

/** Searches the indexed catalog; an empty query lists the catalog in toolbox order. */
export async function searchBlockIndex(
  db: Database,
  entries: readonly BlockCatalogEntry[],
  query: string,
  category: string | null,
): Promise<BlockCatalogEntry[]> {
  const inCategory = (entry: BlockCatalogEntry) => !category || entry.category === category;
  const ftsQuery = toFtsQuery(query);
  if (!ftsQuery) {
    return entries.filter(inCategory);
  }

  const hits = await db.hybrid.search(COLLECTION, {
    query: ftsQuery,
    vector: embedText(query),
    dim: EMBEDDING_DIM,
    elementType: "float32",
    metric: "cosine",
    limit: entries.length,
  });

  let bestSimilarity = 0;
  for (const hit of hits) {
    if (hit.vectorDistance !== undefined) {
      bestSimilarity = Math.max(bestSimilarity, 1 - hit.vectorDistance);
    }
  }
  const vectorCutoff = Math.max(MIN_VECTOR_SIMILARITY, bestSimilarity * RELATIVE_VECTOR_SIMILARITY);

  const byType = new Map(entries.map((entry) => [entry.type, entry]));
  const results: BlockCatalogEntry[] = [];
  for (const hit of hits) {
    const lexical = hit.ftsRank !== undefined;
    const similar = hit.vectorDistance !== undefined && 1 - hit.vectorDistance >= vectorCutoff;
    const entry = byType.get(hit.id);
    if ((lexical || similar) && entry && inCategory(entry)) {
      results.push(entry);
    }
  }
  return results;
}
