import { describe, expect, it } from "vite-plus/test";
import { EMBEDDING_DIM, embedText, toFtsQuery } from "./textSearch.ts";

describe("text search helpers", () => {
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
    expect(toFtsQuery('ban" OR NEAR(')).toBe('"ban"* OR "or" OR "near"*');
    expect(toFtsQuery("  ")).toBe("");
  });
});
