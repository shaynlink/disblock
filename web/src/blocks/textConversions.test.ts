import { describe, expect, it } from "vite-plus/test";
// The cases the bots are tested with too, in `crates/program/src/run/conversion_tests.rs`.
import cases from "../../../crates/program/fixtures/text_conversions.json";
import type {
  HashAlgorithm,
  HmacAlgorithm,
  SignatureEncoding,
  TextBase,
  UrlPart,
} from "../types.ts";
import { between, urlParameter, urlPart } from "./addresses.ts";
import { hashText, signText } from "./hashing.ts";
import { camelCase, kebabCase, removeAccents, slug, snakeCase } from "./naming.ts";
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

describe("hashes and signatures", () => {
  it("are those of the bots", () => {
    for (const [algorithm, text, expected] of cases.hash) {
      expect(hashText(algorithm as HashAlgorithm, text)).toBe(expected);
    }
    for (const [algorithm, encoding, text, key, expected] of cases.sign) {
      expect(signText(algorithm as HmacAlgorithm, encoding as SignatureEncoding, text, key)).toBe(
        expected,
      );
    }
  });

  it.each(["", "{secret:api_key}", "a{secret:api_key}"])("refuse the key %j", (key) => {
    expect(() => signText("sha256", "hex", "a", key)).toThrow("key");
  });
});

describe("names", () => {
  it.each(cases.slug)("has the slug of %j", (text, expected) => {
    expect(slug(text)).toBe(expected);
  });

  it.each(cases.remove_accents)("removes the accents of %j", (text, expected) => {
    expect(removeAccents(text)).toBe(expected);
  });

  it.each(cases.case)("writes %j in every case", (text, camel, snake, kebab) => {
    expect([camelCase(text), snakeCase(text), kebabCase(text)]).toEqual([camel, snake, kebab]);
  });
});

describe("parts", () => {
  it.each(cases.between)("finds in %j what is between %j and %j", (text, start, end, expected) => {
    expect(between(text, start, end)).toBe(expected);
  });

  it.each(cases.url_part)("reads the %s of %j", (part, address, expected) => {
    expect(urlPart(part as UrlPart, address)).toBe(expected);
  });

  it.each(cases.url_parameter)("reads in %j the parameter %j", (address, name, expected) => {
    expect(urlParameter(address, name)).toBe(expected);
  });
});
