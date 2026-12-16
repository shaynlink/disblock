import { describe, expect, it } from "vite-plus/test";
import { blockArgs, blockStructures } from "../blocks.ts";
import { PALETTE } from "../palette.ts";
import { VALUE_SIGNATURES } from "../valueTypes.ts";
import { BLOCK_TEXT_EN } from "./en.ts";
import { BLOCK_TEXT_FR } from "./fr.ts";
import { OPTION_OVERRIDES_FR, OPTION_TEXT_FR } from "./options.fr.ts";

const byText = (a = "", b = "") => (a < b ? -1 : a > b ? 1 : 0);
const types = blockStructures.map((structure) => structure.type).sort(byText);

describe("block wording", () => {
  it.each([
    ["English", BLOCK_TEXT_EN],
    ["French", BLOCK_TEXT_FR],
  ])("names every block in %s, with each of its fields once", (_language, text) => {
    expect(Object.keys(text).sort(byText)).toEqual(types);
    for (const structure of blockStructures) {
      const lines = text[structure.type].map((line) =>
        [...line.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort(byText),
      );
      const fields = blockArgs(structure).map((args) => args.map((arg) => arg.name).sort(byText));
      expect(lines, structure.type).toEqual(fields);
    }
  });

  it("translates every menu choice, and no other", () => {
    const labels = new Set<string>();
    for (const structure of blockStructures) {
      for (const arg of blockArgs(structure).flat()) {
        for (const [label] of arg.options ?? []) {
          labels.add(label);
        }
      }
    }
    expect(Object.keys(OPTION_TEXT_FR).sort(byText)).toEqual([...labels].sort(byText));
    for (const overrides of Object.values(OPTION_OVERRIDES_FR)) {
      for (const label of Object.keys(overrides)) {
        expect(labels.has(label), label).toBe(true);
      }
    }
  });
});

describe("palette", () => {
  it("holds every block once", () => {
    const placed = PALETTE.flat().flatMap(({ groups }) => groups.flatMap(({ blocks }) => blocks));
    expect([...placed].sort(byText)).toEqual(types);
  });

  it("keeps white labels readable on every category", () => {
    for (const { slug, colour } of PALETTE.flat()) {
      expect(1.05 / (luminance(colour) + 0.05), slug).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("value types", () => {
  it("types every slot a block has, and no other", () => {
    for (const structure of blockStructures) {
      const slots = blockArgs(structure)
        .flat()
        .filter((arg) => arg.type === "input_value")
        .map((arg) => arg.name)
        .sort(byText);
      const typed = Object.keys(VALUE_SIGNATURES[structure.type]?.slots ?? {}).sort(byText);
      expect(typed, structure.type).toEqual(slots);
    }
    expect(Object.keys(VALUE_SIGNATURES).filter((type) => !types.includes(type))).toEqual([]);
  });

  it("reports a value from every block that is neither an action nor a trigger", () => {
    const starts = new Set(
      PALETTE.flat()
        .filter(({ slug }) => slug === "interactions" || slug === "gateway-events")
        .flatMap(({ groups }) => groups.flatMap(({ blocks }) => blocks)),
    );
    for (const { type, previousStatement } of blockStructures) {
      const reports =
        previousStatement === undefined && !starts.has(type) && type !== "subflow_def";
      expect(VALUE_SIGNATURES[type]?.output !== undefined, type).toBe(reports);
    }
  });
});

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
