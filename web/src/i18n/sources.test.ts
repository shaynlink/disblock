import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { allSources, sayTextSources } from "./extract.ts";

const ROOT = join(import.meta.dirname, "..");
const SOURCES = allSources(ROOT);

describe("the texts to translate", () => {
  it("give each English text of the code one French text", () => {
    expect(sayTextSources(ROOT).conflicts).toEqual([]);
  });

  it.each(Object.keys(SOURCES))("%s are written in source/", async (domain) => {
    await expect(`${JSON.stringify(SOURCES[domain], null, 2)}\n`).toMatchFileSnapshot(
      `./source/${domain}.json`,
    );
  });
});
