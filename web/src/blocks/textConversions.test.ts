import { describe, expect, it } from "vite-plus/test";
// The cases the bots are tested with too, in `crates/program/src/run/conversion_tests.rs`.
import cases from "../../../crates/program/fixtures/text_conversions.json";
import type { TextBase } from "../types.ts";
import { convertBase, decodeText, encodeText } from "./encoding.ts";
import { decodeHtml, escapeHtml, htmlToMarkdown, markdownToHtml, stripHtml } from "./html.ts";
import { HTML_ENTITIES } from "./htmlEntities.ts";
import { replaceMany } from "./textReplacements.ts";

describe("HTML", () => {
  it.each(cases.html)("is read as the bots read it: $name", ({ html, markdown, text }) => {
    expect(htmlToMarkdown(html)).toBe(markdown);
    expect(stripHtml(html)).toBe(text);
  });

  it.each(cases.markdown)("is written from Markdown: $name", ({ markdown, html }) => {
    expect(markdownToHtml(markdown)).toBe(html);
  });

  it("reads and writes entities", () => {
    for (const [html, text] of cases.decode_html) {
      expect(decodeHtml(html)).toBe(text);
    }
    for (const [text, html] of cases.escape_html) {
      expect(escapeHtml(text)).toBe(html);
      expect(decodeHtml(html)).toBe(text);
    }
    expect(Object.fromEntries(HTML_ENTITIES)).toEqual(cases.entities);
  });
});

describe("bases", () => {
  it.each(cases.encode)("writes and reads text in %s: %s", (base, text, encoded) => {
    expect(encodeText(base as TextBase, text)).toBe(encoded);
    expect(decodeText(base as TextBase, encoded)).toBe(text);
  });

  it.each(cases.decode)("reads %s written in other ways: %s", (base, encoded, text) => {
    expect(decodeText(base as TextBase, encoded)).toBe(text);
  });

  it.each(cases.invalid_encodings)("refuses what is not %s: %s", (base, encoded) => {
    expect(() => decodeText(base as TextBase, encoded)).toThrow("not valid in the chosen base");
  });

  it.each(cases.number_base)("writes %s, in base %s, in base %s", (value, from, to, expected) => {
    expect(convertBase(value, Number(from), Number(to))).toBe(expected);
  });

  it.each(cases.invalid_numbers)("refuses %s from base %s to base %s", (value, from, to) => {
    expect(() => convertBase(value, Number(from), Number(to))).toThrow();
  });
});

describe("replacing several texts", () => {
  it("makes every replacement in one pass", () => {
    for (const [text, replacements, expected] of cases.replace_many) {
      expect(replaceMany(text as string, replacements as [string, string][])).toBe(expected);
    }
  });
});
