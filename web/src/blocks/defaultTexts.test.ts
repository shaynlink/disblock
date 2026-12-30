import { describe, expect, it } from "vite-plus/test";
import { blockArgs, blockStructures } from "./blocks.ts";
import { DEFAULT_TEXTS_FR } from "./defaultTexts.ts";

const starts = new Set(
  blockStructures.flatMap((structure) =>
    blockArgs(structure).flatMap((args) => args.flatMap((arg) => (arg.text ? [arg.text] : []))),
  ),
);

/** A text that reads as words, not as a name, a time zone, an ID or a template. */
const reads = (text: string) =>
  !/^\w+\/\w+$/.test(text) && /[A-Z][a-z]|[a-z],? [a-z]/.test(text.replace(/\{[^}]*\}/g, ""));

describe("the texts new blocks start with", () => {
  it("have a French version", () => {
    expect([...starts].filter((text) => reads(text) && !(text in DEFAULT_TEXTS_FR))).toEqual([]);
  });

  it("are the ones translated, with the same placeholders", () => {
    const placeholders = (text: string) => text.match(/\{[^}]*\}/g) ?? [];
    for (const [english, french] of Object.entries(DEFAULT_TEXTS_FR)) {
      expect(starts).toContain(english);
      expect(placeholders(french)).toEqual(placeholders(english));
    }
  });
});
