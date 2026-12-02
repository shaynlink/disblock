import type { Database } from "@liliadb/wasm";
import { useEffect, useMemo, useState } from "react";
import { localStore } from "../lib/localStore.ts";
import { ensureBlockSearchIndex, searchBlockIndex } from "./blockSearchIndex.ts";
import { type BlockCatalogEntry, getBlockCatalog, searchBlockCatalog } from "./catalog.ts";

/**
 * Searches the block catalog with LiliaDB hybrid search (full-text + vector).
 * Until the local index is ready, or if LiliaDB cannot load, results come from
 * the in-memory keyword filter so the palette is usable immediately.
 */
export function useBlockSearch(query: string, category: string | null): BlockCatalogEntry[] {
  const catalog = getBlockCatalog();
  const [index, setIndex] = useState<Database | null>(null);
  const [indexed, setIndexed] = useState<BlockCatalogEntry[] | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { db } = await localStore();
        await ensureBlockSearchIndex(db, catalog);
        if (active) {
          setIndex(db);
        }
      } catch (error) {
        console.warn("LiliaDB: block search index unavailable, using keyword search.", error);
      }
    })();
    return () => {
      active = false;
    };
  }, [catalog]);

  useEffect(() => {
    if (!index) {
      return;
    }
    let active = true;
    searchBlockIndex(index, catalog, query, category)
      .then((results) => {
        if (active) {
          setIndexed(results);
        }
      })
      .catch((error: unknown) => console.warn("LiliaDB: block search failed.", error));
    return () => {
      active = false;
    };
  }, [index, catalog, query, category]);

  const keywordResults = useMemo(() => searchBlockCatalog(query, category), [query, category]);
  // While a new query runs, the previous hybrid results stay on screen instead of flickering.
  return index && indexed ? indexed : keywordResults;
}
