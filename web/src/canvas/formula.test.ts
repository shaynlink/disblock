import { describe, expect, it } from "vite-plus/test";
import fixture from "../../../crates/program/fixtures/canvas_formulas.json";
import {
  describeProblem,
  type FormulaValue,
  formulaProblem,
  parseFormula,
  renameInTemplate,
  renderTemplate,
  valueText,
} from "./formula.ts";

const values = new Map<string, FormulaValue>(Object.entries(fixture.args));
const names = new Set(values.keys());

describe("canvas formulas", () => {
  it.each(fixture.results)("%s is %s, as for the bot", (source, expected) => {
    expect(valueText(parseFormula(source).evaluate(values))).toBe(expected);
  });

  it.each(fixture.errors)("refuses %s: %s, as the bot does", (source, expected) => {
    const problem = formulaProblem(source, names);
    expect(problem && describeProblem(problem)).toBe(expected);
  });

  it("refuses formulas that nest too deep or are too long", () => {
    expect(formulaProblem(`${"(".repeat(100)}1${")".repeat(100)}`, names)?.kind).toBe("tooDeep");
    expect(formulaProblem("-".repeat(200), names)?.kind).toBe("tooDeep");
    expect(formulaProblem("1".repeat(301), names)?.kind).toBe("tooLong");
  });

  it("fills templates and leaves other braces alone", () => {
    expect(renderTemplate("{upper(name)}: {round(100 * xp / goal)}% {", values)).toBe("ADA: 68% {");
  });

  it("renames an argument without touching functions, texts and other names", () => {
    expect(renameInTemplate("min {min(min, mini, 'min')} {", "min", "low")).toBe(
      "min {min(low, mini, 'min')} {",
    );
  });
});
