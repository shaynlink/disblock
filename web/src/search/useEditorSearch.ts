import type { Database } from "@liliadb/wasm";
import { useEffect, useState } from "react";
import { loadBlockDescriptions } from "../data/blockReferenceCopy.ts";
import { loadDocArticles } from "../data/docsArticles.ts";
import type { Locale } from "../data/publicRoutes.ts";
import { localStore } from "../lib/localStore.ts";
import { type SearchDocument, searchDocuments } from "./searchDocuments.ts";
import { type SearchHit, ensureSearchIndex, searchIndex } from "./searchIndex.ts";
import { type WordVectors, loadWordVectors } from "./wordVectors.ts";

interface ReadyIndex {
  db: Database;
  locale: Locale;
  documents: ReadonlyMap<string, SearchDocument>;
  translatedBlocks: Readonly<Record<string, string>> | null;
  vectors: WordVectors | null;
}

export interface EditorSearch {
  /** Hits for the query, best first; null until the index is ready or for an empty query. */
  hits: SearchHit[] | null;
  /** Every indexed document by id, to show a hit; null until the index is ready. */
  documents: ReadonlyMap<string, SearchDocument> | null;
  /** Block descriptions in the interface's language, when it is not English. */
  translatedBlocks: Readonly<Record<string, string>> | null;
  /** Whether the search by meaning is on: the word vectors are loaded and indexed. */
  meaning: boolean;
}

/**
 * The editor's search over blocks, snippets, templates, placeholders and help articles, in
 * the interface's language. The words and names are indexed first; the word vectors load
 * after, and their index joins the search when ready. If LiliaDB cannot load, `hits` stays
 * null and the caller keeps its own keyword search.
 */
export function useEditorSearch(query: string, locale: Locale): EditorSearch {
  const [index, setIndex] = useState<ReadyIndex | null>(null);
  const [results, setResults] = useState<{ query: string; hits: SearchHit[] } | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [{ db }, docs, translated] = await Promise.all([
          localStore(),
          loadDocArticles(locale),
          loadBlockDescriptions(locale),
        ]);
        const list = searchDocuments(locale, docs, translated);
        const documents = new Map(list.map((doc) => [doc.id, doc]));
        await ensureSearchIndex(db, list, null);
        if (!active) {
          return;
        }
        setIndex({ db, locale, documents, translatedBlocks: translated, vectors: null });
        try {
          const vectors = await loadWordVectors();
          await ensureSearchIndex(db, list, vectors);
          if (active) {
            setIndex({ db, locale, documents, translatedBlocks: translated, vectors });
          }
        } catch (error) {
          console.warn("Word vectors unavailable: the editor searches by words only.", error);
        }
      } catch (error) {
        console.warn("LiliaDB: editor search index unavailable, using keyword search.", error);
      }
    })();
    return () => {
      active = false;
    };
  }, [locale]);

  useEffect(() => {
    if (!index || !query.trim()) {
      return;
    }
    let active = true;
    searchIndex(index.db, query, index.vectors)
      .then((hits) => {
        if (active) {
          setResults({ query, hits });
        }
      })
      .catch((error: unknown) => console.warn("LiliaDB: editor search failed.", error));
    return () => {
      active = false;
    };
  }, [index, query]);

  const ready = index !== null && index.locale === locale;
  return {
    // While a new query runs, the previous results stay on screen instead of flickering.
    hits: ready && query.trim() && results ? results.hits : null,
    documents: ready ? index.documents : null,
    translatedBlocks: ready ? index.translatedBlocks : null,
    meaning: ready && index.vectors !== null,
  };
}
