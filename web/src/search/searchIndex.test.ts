import { Database } from "@liliadb/wasm";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { BLOCK_DESCRIPTIONS_FR } from "../data/blockReference.fr.ts";
import { DOCS_EN } from "../data/docsArticles.en.ts";
import { DOCS_FR } from "../data/docsArticles.fr.ts";
import { type SearchDocument, type SearchKind, searchDocuments } from "./searchDocuments.ts";
import { ensureSearchIndex, searchIndex } from "./searchIndex.ts";
import { searchResults } from "./searchResults.ts";
import wordVectorsData from "./wordVectors.bin?inline";
import { type WordVectors, embedMeaning, parseWordVectors } from "./wordVectors.ts";

// The file as the build ships it, read through a data URL so the test needs no file system.
const vectors: WordVectors = parseWordVectors(await (await fetch(wordVectorsData)).arrayBuffer());
const english = searchDocuments("en", DOCS_EN, null);
const french = searchDocuments("fr", DOCS_FR, BLOCK_DESCRIPTIONS_FR);

let en: Database;
let fr: Database;

beforeAll(async () => {
  [en, fr] = await Promise.all([
    Database.open({ path: ":memory:", vfs: "memory" }),
    Database.open({ path: ":memory:", vfs: "memory" }),
  ]);
  await ensureSearchIndex(en, english, vectors);
  await ensureSearchIndex(fr, french, vectors);
});

afterAll(async () => {
  await Promise.all([en.close(), fr.close()]);
});

/** The first ids of one kind, as the search dialog lists each kind in its own group. */
async function topIds(db: Database, query: string, kind: SearchKind, count = 5) {
  return (await searchIndex(db, query, vectors, { kinds: [kind] }))
    .slice(0, count)
    .map((hit) => hit.id);
}

describe("word vectors", () => {
  it("reads the file's header and finds words with or without accents", () => {
    expect(vectors.version).toBe(1);
    expect(vectors.dims).toBe(128);
    expect(vectors.count).toBeGreaterThan(30_000);
    expect(vectors.values).toHaveLength(vectors.count * vectors.dims);
    expect(vectors.rows.get("rejoint")).toBeDefined();
    expect(vectors.rows.get("reutiliser")).toBe(vectors.rows.get("réutiliser"));
  });

  it("gives a text a unit vector, or none when it knows no word", () => {
    const vector = embedMeaning(vectors, "welcome new members")!;
    expect(Math.hypot(...vector)).toBeCloseTo(1, 4);
    expect(embedMeaning(vectors, "zzqxv 12345678901")).toBeNull();
  });
});

describe("editor search index", () => {
  it("indexes every kind, in each language", () => {
    const kinds = (documents: SearchDocument[]) => new Set(documents.map((doc) => doc.kind));
    expect(kinds(english)).toEqual(new Set(["block", "snippet", "template", "placeholder", "doc"]));
    expect(french.find((doc) => doc.id === "block:kick_member")?.text).toContain(
      BLOCK_DESCRIPTIONS_FR.kick_member,
    );
    expect(new Set(english.map((doc) => doc.id)).size).toBe(english.length);
  });

  it("finds names first and keeps typos findable", async () => {
    expect((await topIds(en, "reply", "block", 1))[0]).toBe("block:reply");
    expect(await topIds(en, "slahs command", "block")).toContain("block:slash_command");
    expect(await topIds(en, "reacton", "block")).toContain("block:reaction_add");
  });

  // The floor the word vectors must keep: each query finds its answer among the first five
  // of its kind, as the search dialog lists them.
  it.each([
    ["en", "when someone joins the server", "block:member_join"],
    ["en", "welcome new members", "template:welcome"],
    ["en", "kick someone out", "block:kick_member"],
    ["en", "send a private message", "block:direct_message_member"],
    ["en", "give a role", "block:add_role"],
    ["fr", "quand quelqu'un rejoint le serveur", "block:member_join"],
    ["fr", "expulser un membre", "block:kick_member"],
    ["fr", "supprimer un message", "block:delete_message_by_id"],
    ["fr", "donner un rôle", "block:add_role"],
    ["fr", "envoyer un message privé", "block:direct_message_member"],
  ] as const)("finds in %s: %s", async (locale, query, expected) => {
    const kind = expected.slice(0, expected.indexOf(":")) as SearchKind;
    expect(await topIds(locale === "en" ? en : fr, query, kind)).toContain(expected);
  });

  it("skips an unchanged index and replaces a changed one", async () => {
    const db = await Database.open({ path: ":memory:", vfs: "memory" });
    const meaningManifest = async () => db.json.get("search_indexes", "editor_search_meaning");
    await ensureSearchIndex(db, english, null);
    expect(await meaningManifest()).toBeUndefined();
    await ensureSearchIndex(db, english, vectors);
    const written = await meaningManifest();
    expect(written).toBeDefined();
    await ensureSearchIndex(db, english, vectors);
    expect((await meaningManifest())?.version).toBe(written?.version);
    expect(await topIds(db, "when someone joins the server", "block", 1)).toEqual([
      "block:member_join",
    ]);

    const withoutReply = english.filter((doc) => doc.id !== "block:reply");
    await ensureSearchIndex(db, withoutReply, vectors);
    expect(await topIds(db, "reply", "block", 20)).not.toContain("block:reply");
    await db.close();
  });

  it("removes the palette's previous index", async () => {
    const db = await Database.open({ path: ":memory:", vfs: "memory" });
    await db.batch([
      { model: "fts_index", collection: "block_catalog", docId: "reply", content: "reply" },
      {
        model: "json_put",
        space: "search_indexes",
        id: "block_catalog",
        value: { fingerprint: "1", ids: ["reply"] },
      },
    ]);
    await ensureSearchIndex(db, english, null);
    expect(await db.json.get("search_indexes", "block_catalog")).toBeUndefined();
    expect(await db.fts.search("block_catalog", '"reply"')).toEqual([]);
    await db.close();
  });
});

describe("search results", () => {
  it("groups hits by kind in a fixed order and links docs in the page's language", async () => {
    const hits = await searchIndex(fr, "cooldown", vectors);
    const results = searchResults({
      query: "cooldown",
      category: null,
      locale: "fr",
      hits,
      documents: new Map(french.map((doc) => [doc.id, doc])),
      withSnippets: true,
      withTemplates: true,
    });
    const kinds = results.map((result) => result.kind);
    expect(kinds[0]).toBe("block");
    expect(kinds).toEqual([...kinds].sort((a, b) => order(a) - order(b)));
    const doc = results.find((result) => result.kind === "doc");
    expect(doc?.kind === "doc" && doc.href.startsWith("/fr/docs/")).toBe(true);
  });

  it("lists only a category's blocks when one is chosen, and the palette without a query", () => {
    const results = searchResults({
      query: "",
      category: "Flow",
      locale: "en",
      hits: null,
      documents: null,
      withSnippets: true,
      withTemplates: true,
    });
    expect(results.length).toBeGreaterThan(0);
    expect(
      results.every((result) => result.kind === "block" && result.entry.category === "Flow"),
    ).toBe(true);
  });
});

function order(kind: string): number {
  return ["block", "snippet", "template", "placeholder", "doc"].indexOf(kind);
}
