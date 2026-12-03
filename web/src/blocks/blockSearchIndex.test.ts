import { Database } from "@liliadb/wasm";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import {
  EMBEDDING_DIM,
  embedText,
  ensureBlockSearchIndex,
  searchBlockIndex,
  toFtsQuery,
} from "./blockSearchIndex.ts";
import { getBlockCatalog } from "./catalog.ts";

let db: Database;
const catalog = getBlockCatalog();

beforeAll(async () => {
  db = await Database.open({ path: ":memory:", vfs: "memory" });
  await ensureBlockSearchIndex(db, catalog);
});

afterAll(async () => {
  await db.close();
});

const search = async (query: string, category: string | null = null) =>
  (await searchBlockIndex(db, catalog, query, category)).map((entry) => entry.type);

describe("block search index", () => {
  it("embeds text as a normalised vector that tolerates typos", () => {
    const reaction = embedText("reaction add");
    expect(reaction).toHaveLength(EMBEDDING_DIM);
    const norm = Math.hypot(...reaction);
    expect(norm).toBeCloseTo(1, 5);

    const cosine = (a: Float32Array, b: Float32Array) =>
      a.reduce((sum, value, i) => sum + value * b[i]!, 0);
    expect(cosine(embedText("reacton"), reaction)).toBeGreaterThan(
      cosine(embedText("ban"), reaction),
    );
  });

  it("escapes FTS syntax from user input", () => {
    expect(toFtsQuery('ban" OR NEAR(')).toBe('"ban"* OR "or"* OR "near"*');
    expect(toFtsQuery("  ")).toBe("");
  });

  it("lists the catalog in toolbox order for an empty query", async () => {
    expect(await search("")).toEqual(catalog.map((entry) => entry.type));
    const moderation = await search("", "API Moderation");
    expect(moderation.length).toBeGreaterThan(0);
    expect(
      moderation.every(
        (type) => catalog.find((entry) => entry.type === type)?.category === "API Moderation",
      ),
    ).toBe(true);
  });

  it("ranks names first and fuses full-text with vector similarity", async () => {
    expect((await search("reply"))[0]).toBe("reply");
    expect(await search("reply")).toContain("reply_rich");
    expect(await search("ban", "API Moderation")).toEqual(
      expect.arrayContaining(["ban_member", "unban_user"]),
    );
    expect((await search("scheduled event")).slice(0, 3)).toContain("guild_scheduled_event");
  });

  it("finds blocks despite a typo", async () => {
    expect((await search("reacton")).slice(0, 5)).toEqual(expect.arrayContaining(["reaction_add"]));
  });

  it("skips reindexing an unchanged catalog and replaces a changed one", async () => {
    await ensureBlockSearchIndex(db, catalog);
    expect((await search("reply"))[0]).toBe("reply");

    const reduced = catalog.filter((entry) => entry.type !== "reply");
    await ensureBlockSearchIndex(db, reduced);
    expect(await searchBlockIndex(db, reduced, "reply", null)).not.toContainEqual(
      expect.objectContaining({ type: "reply" }),
    );
    await ensureBlockSearchIndex(db, catalog);
    expect((await search("reply"))[0]).toBe("reply");
  });
});
