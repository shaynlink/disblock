import type { BatchOperation, Database, JsonValue } from "@liliadb/wasm";
import { EMBEDDING_DIM, embedText, toFtsQuery } from "./textSearch.ts";
import type { SearchDocument, SearchKind } from "./searchDocuments.ts";
import { type WordVectors, embedMeaning } from "./wordVectors.ts";

/**
 * The editor's search in LiliaDB, over three channels fused by Reciprocal Rank Fusion:
 * BM25 full-text over each document's text, a vector of character trigrams over its name
 * (typos), and a vector of word meanings over its text (synonyms,  and English).
 * The first two live in one collection and run as one hybrid query; the meaning vectors
 * have a collection of their own, indexed once the word vectors are loaded.
 */

const LEXICAL = "editor_search";
const MEANING = "editor_search_meaning";
const MANIFEST_SPACE = "search_indexes";
/** The palette's index before this one, removed when found. */
const RETIRED_COLLECTIONS = ["block_catalog"];
/** Bumped whenever the indexed text or a vector changes shape. */
const INDEX_VERSION = 1;

/** A trigram match is kept when it is this close to the best one, and never below the floor. */
const RELATIVE_TYPO_SIMILARITY = 0.75;
const MIN_TYPO_SIMILARITY = 0.2;
/** A meaning match is kept when it is this close to the best one, and never below the floor. */
const RELATIVE_MEANING_SIMILARITY = 0.8;
const MIN_MEANING_SIMILARITY = 0.35;
/** Reciprocal Rank Fusion's constant: higher flattens the gap between ranks. */
const RRF_K = 60;
/** LiliaDB refuses a batch of more operations than this. */
const MAX_BATCH = 1000;

export interface SearchHit {
  id: string;
  kind: SearchKind;
  key: string;
  score: number;
}

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

function lexicalFingerprint(documents: readonly SearchDocument[]): string {
  const text = documents.map((doc) => `${doc.id}\u0000${doc.name}\u0000${doc.text}`).join("\u0001");
  return `${INDEX_VERSION}:${EMBEDDING_DIM}:${documents.length}:${fnv1a(text)}`;
}

function meaningFingerprint(documents: readonly SearchDocument[], vectors: WordVectors): string {
  const text = documents.map((doc) => `${doc.id}\u0000${doc.text}`).join("\u0001");
  return `${INDEX_VERSION}:${vectors.version}:${vectors.dims}:${vectors.count}:${fnv1a(text)}`;
}

interface Manifest {
  fingerprint: string;
  ids: string[];
}

function parseManifest(value: JsonValue | undefined): Manifest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const { fingerprint, ids } = value;
  if (typeof fingerprint !== "string" || !Array.isArray(ids)) {
    return null;
  }
  return {
    fingerprint,
    ids: ids.filter((id): id is string => typeof id === "string"),
  };
}

async function readManifest(db: Database, collection: string): Promise<Manifest | null> {
  return parseManifest((await db.json.get(MANIFEST_SPACE, collection))?.value);
}

function removeOperations(collection: string, manifest: Manifest | null): BatchOperation[] {
  return (manifest?.ids ?? []).flatMap((id): BatchOperation[] => [
    { model: "fts_delete", collection, docId: id },
    { model: "vector_delete", collection, id },
  ]);
}

/**
 * Rewrites one collection when its fingerprint changed. A first batch records a manifest
 * naming the old ids and the new ones, so if the rewrite stops halfway, the next one still
 * removes everything written; the final manifest comes last.
 */
async function rewriteCollection(
  db: Database,
  collection: string,
  fingerprint: string,
  additions: ReadonlyArray<{ id: string; operations: BatchOperation[] }>,
): Promise<void> {
  const previous = await readManifest(db, collection);
  if (previous?.fingerprint === fingerprint) {
    return;
  }
  const ids = additions.map((addition) => addition.id);
  const pending: BatchOperation = {
    model: "json_put",
    space: MANIFEST_SPACE,
    id: collection,
    value: {
      fingerprint: "",
      ids: [...new Set([...(previous?.ids ?? []), ...ids])],
    },
  };
  await runBatches(db, [
    pending,
    ...removeOperations(collection, previous),
    ...additions.flatMap((addition) => addition.operations),
    {
      model: "json_put",
      space: MANIFEST_SPACE,
      id: collection,
      value: { fingerprint, ids },
    },
  ]);
}

async function runBatches(db: Database, operations: readonly BatchOperation[]): Promise<void> {
  for (let start = 0; start < operations.length; start += MAX_BATCH) {
    await db.batch(operations.slice(start, start + MAX_BATCH));
  }
}

/**
 * Brings the index up to date with the documents, and with the word vectors once they are
 * loaded: each channel is rewritten only when what it indexes changed.
 */
export async function ensureSearchIndex(
  db: Database,
  documents: readonly SearchDocument[],
  vectors: WordVectors | null,
): Promise<void> {
  for (const retired of RETIRED_COLLECTIONS) {
    const manifest = await readManifest(db, retired);
    if (manifest) {
      await runBatches(db, [
        ...removeOperations(retired, manifest),
        { model: "json_delete", space: MANIFEST_SPACE, id: retired },
      ]);
    }
  }

  await rewriteCollection(
    db,
    LEXICAL,
    lexicalFingerprint(documents),
    documents.map((doc) => ({
      id: doc.id,
      operations: [
        {
          model: "fts_index",
          collection: LEXICAL,
          docId: doc.id,
          content: doc.text,
        },
        {
          model: "vector_set",
          collection: LEXICAL,
          id: doc.id,
          dim: EMBEDDING_DIM,
          elementType: "float32",
          vector: embedText(doc.name),
        },
      ],
    })),
  );

  if (vectors) {
    await rewriteCollection(
      db,
      MEANING,
      meaningFingerprint(documents, vectors),
      documents.flatMap((doc) => {
        const vector = embedMeaning(vectors, `${doc.title}\n${doc.text}`);
        return vector
          ? [
              {
                id: doc.id,
                operations: [
                  {
                    model: "vector_set",
                    collection: MEANING,
                    id: doc.id,
                    dim: vectors.dims,
                    elementType: "float32",
                    vector,
                  } satisfies BatchOperation,
                ],
              },
            ]
          : [];
      }),
    );
  }
}

/** Ids in rank order, kept when they pass a channel's similarity floor. */
function similarIds(
  hits: ReadonlyArray<{ id: string; distance: number | undefined }>,
  relative: number,
  floor: number,
): Set<string> {
  let best = 0;
  for (const hit of hits) {
    if (hit.distance !== undefined) {
      best = Math.max(best, 1 - hit.distance);
    }
  }
  const cutoff = Math.max(floor, best * relative);
  return new Set(
    hits
      .filter((hit) => hit.distance !== undefined && 1 - hit.distance >= cutoff)
      .map((hit) => hit.id),
  );
}

function parseId(id: string): { kind: SearchKind; key: string } {
  const colon = id.indexOf(":");
  return { kind: id.slice(0, colon) as SearchKind, key: id.slice(colon + 1) };
}

/**
 * Searches every channel and fuses them: a document found by words or by a close name ranks
 * by the hybrid query, one found by meaning by its similarity, and one found by both adds
 * up. `limit` bounds each channel's candidates; `kinds` keeps only those kinds.
 */
export async function searchIndex(
  db: Database,
  query: string,
  vectors: WordVectors | null,
  { limit = 200, kinds }: { limit?: number; kinds?: readonly SearchKind[] } = {},
): Promise<SearchHit[]> {
  const ftsQuery = toFtsQuery(query);
  if (!ftsQuery) {
    return [];
  }

  const scores = new Map<string, number>();
  const add = (ids: readonly string[]) => {
    ids.forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + 1 / (RRF_K + rank + 1)));
  };

  const lexical = await db.hybrid.search(LEXICAL, {
    query: ftsQuery,
    vector: embedText(query),
    dim: EMBEDDING_DIM,
    elementType: "float32",
    metric: "cosine",
    limit,
  });
  const closeNames = similarIds(
    lexical.map((hit) => ({ id: hit.id, distance: hit.vectorDistance })),
    RELATIVE_TYPO_SIMILARITY,
    MIN_TYPO_SIMILARITY,
  );
  add(
    lexical
      .filter((hit) => hit.ftsRank !== undefined || closeNames.has(hit.id))
      .map((hit) => hit.id),
  );

  const meaningVector = vectors ? embedMeaning(vectors, query) : null;
  if (vectors && meaningVector && (await readManifest(db, MEANING))) {
    const meaning = await db.vector.search(MEANING, meaningVector, {
      dim: vectors.dims,
      elementType: "float32",
      metric: "cosine",
      limit,
    });
    const close = similarIds(meaning, RELATIVE_MEANING_SIMILARITY, MIN_MEANING_SIMILARITY);
    add(meaning.filter((hit) => close.has(hit.id)).map((hit) => hit.id));
  }

  const wanted = kinds ? new Set(kinds) : null;
  return [...scores]
    .map(([id, score]) => ({ id, score, ...parseId(id) }))
    .filter((hit) => !wanted || wanted.has(hit.kind))
    .sort((a, b) => b.score - a.score);
}
