/**
 * Turns the editor search's hits into what the search dialog lists, kind by kind in a fixed
 * order: blocks, snippets, templates, placeholders, then help articles. An empty query lists
 * the blocks in palette order; until the index is ready, the blocks' keyword search stands in.
 */
import { type BlockCatalogEntry, getBlockCatalog, searchBlockCatalog } from "../blocks/catalog.ts";
import { PLACEHOLDER_ENTRIES, type PlaceholderEntry } from "../blocks/placeholders.ts";
import { blockSnippets, type BlockSnippet } from "../blocks/snippets.ts";
import { templateCatalog, type TemplateInfo } from "../blocks/templateCatalog.ts";
import type { BlockCategorySlug } from "../data/blockCategories.ts";
import { docPageKind, publicRoutePath } from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";
import { type SearchDocument, type SearchKind, docTarget } from "./searchDocuments.ts";
import type { SearchHit } from "./searchIndex.ts";

export type SearchResult =
  | { kind: "block"; id: string; entry: BlockCatalogEntry }
  | { kind: "snippet"; id: string; snippet: BlockSnippet }
  | { kind: "template"; id: string; template: TemplateInfo }
  | { kind: "placeholder"; id: string; entry: PlaceholderEntry }
  | { kind: "doc"; id: string; doc: SearchDocument; href: string; excerpt: string };

export const SEARCH_KIND_ORDER: readonly SearchKind[] = [
  "block",
  "snippet",
  "template",
  "placeholder",
  "doc",
];

/** How many results of each kind a query lists. */
export const SEARCH_KIND_LIMITS: Readonly<Record<SearchKind, number>> = {
  block: 12,
  snippet: 4,
  template: 4,
  placeholder: 4,
  doc: 6,
};

/** The start of a doc's text after its title line, for the result's second line. */
function excerpt(doc: SearchDocument): string {
  const body = doc.text.split("\n").slice(1).join(" ").replace(/\s+/g, " ").trim();
  return body.length > 160 ? `${body.slice(0, 157)}…` : body;
}

export function searchResults({
  query,
  category,
  locale,
  hits,
  documents,
  withSnippets,
  withTemplates,
}: {
  query: string;
  /** A palette category: only its blocks are listed. */
  category: BlockCategorySlug | null;
  locale: Locale;
  /** The index's hits, or null while it is not ready. */
  hits: readonly SearchHit[] | null;
  documents: ReadonlyMap<string, SearchDocument> | null;
  withSnippets: boolean;
  withTemplates: boolean;
}): SearchResult[] {
  const blockResult = (entry: BlockCatalogEntry): SearchResult => ({
    kind: "block",
    id: `block:${entry.type}`,
    entry,
  });
  if (!query.trim() || hits === null) {
    return searchBlockCatalog(query, category).map(blockResult);
  }

  const blocks = new Map(getBlockCatalog().map((entry) => [entry.type, entry]));
  if (category !== null) {
    return hits.flatMap((hit) => {
      const entry = hit.kind === "block" ? blocks.get(hit.key) : undefined;
      return entry?.category === category ? [blockResult(entry)] : [];
    });
  }

  const snippets = new Map(blockSnippets(locale).map((snippet) => [snippet.id, snippet]));
  const templates = new Map(
    templateCatalog(locale).map((template) => [template.id as string, template]),
  );
  const placeholders = new Map(PLACEHOLDER_ENTRIES.map((entry) => [entry.token, entry]));

  const byKind = new Map<SearchKind, SearchResult[]>(SEARCH_KIND_ORDER.map((kind) => [kind, []]));
  for (const hit of hits) {
    const list = byKind.get(hit.kind);
    if (!list || list.length >= SEARCH_KIND_LIMITS[hit.kind]) {
      continue;
    }
    let result: SearchResult | null = null;
    switch (hit.kind) {
      case "block": {
        const entry = blocks.get(hit.key);
        result = entry ? blockResult(entry) : null;
        break;
      }
      case "snippet": {
        const snippet = withSnippets ? snippets.get(hit.key) : undefined;
        result = snippet ? { kind: "snippet", id: hit.id, snippet } : null;
        break;
      }
      case "template": {
        const template = withTemplates ? templates.get(hit.key) : undefined;
        result = template ? { kind: "template", id: hit.id, template } : null;
        break;
      }
      case "placeholder": {
        const entry = placeholders.get(hit.key);
        result = entry ? { kind: "placeholder", id: hit.id, entry } : null;
        break;
      }
      case "doc": {
        const doc = documents?.get(hit.id);
        if (doc) {
          const { slug, anchor } = docTarget(hit.key);
          const path = publicRoutePath(locale, docPageKind(slug));
          result = {
            kind: "doc",
            id: hit.id,
            doc,
            href: anchor ? `${path}#${anchor}` : path,
            excerpt: excerpt(doc),
          };
        }
        break;
      }
    }
    if (result) {
      list.push(result);
    }
  }
  return SEARCH_KIND_ORDER.flatMap((kind) => byKind.get(kind) ?? []);
}
