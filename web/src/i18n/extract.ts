/**
 * The texts to translate, read from the code: what `src/i18n/source/<domain>.json` holds and each
 * language's `src/i18n/<code>/<domain>.json` translates, key for key. The tests write the sources
 * (`vp test -u`) and check every language against them.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { parseSync } from "vite-plus";
import { type SourceCopy, child, filledSource, messageSource, wordTables } from "./catalog.ts";
import type { SourceLocale } from "./locales.ts";
import { APP_COPY } from "../lib/i18nCopy.ts";
import { CLOUD_COPY } from "../components/cloud/copy.ts";
import { CANVAS_COPY } from "../canvas/copy.ts";
import { DISCORD_MESSAGE_COPY } from "../discord/discordMessageCopy.ts";
import { PLANS_COPY } from "../data/plansCopy.ts";
import { BLOG_COPY } from "../data/blogData.ts";
import { LANDING_COPY } from "../data/landingData.ts";
import { SITE_COPY } from "../data/siteCopy.ts";
import { HELP_COPY, HELP_POPULAR } from "../data/docsData.ts";
import { COMPARE_COPY } from "../data/compareData.ts";
import { TEMPLATE_PAGES_COPY } from "../data/templatePagesData.ts";
import { BLOCK_REFERENCE_COPY } from "../data/blockReferenceCopy.ts";
import { LEGAL_COPY } from "../data/legalCopy.ts";
import { PRICING_COPY } from "../data/pricingData.ts";
import { BLOCK_TEXT } from "../blocks/language/index.ts";
import { OPTION_OVERRIDES_FR, OPTION_TEXT_FR } from "../blocks/language/options.fr.ts";
import { blockStructures } from "../blocks/blocks.ts";
import { BLOCK_DESCRIPTIONS_FR } from "../data/blockReference.fr.ts";
import { DOCS_EN } from "../data/docsArticles.en.ts";
import { DOCS_FR } from "../data/docsArticles.fr.ts";
import { BLOG_POSTS_EN } from "../data/blogPosts.en.ts";
import { BLOG_POSTS_FR } from "../data/blogPosts.fr.ts";
import { NOT_FOUND_COPY } from "../data/notFoundCopy.ts";
import { TEMPLATE_TEXT_EN } from "../data/templateText.en.ts";
import { TEMPLATE_TEXT_FR } from "../data/templateText.fr.ts";
import { TOOLS_EN } from "../data/toolsCopy.en.ts";
import { TOOLS_FR } from "../data/toolsCopy.fr.ts";
// The word tables are made as their modules load.
import "../blocks/wording.ts";
import "../blocks/stepNames.ts";
import "../blocks/defaultTexts.ts";
import "../blocks/preview.ts";

/** A text to translate: its English, the French written next to it, and a note on its use. */
export interface SourceText {
  readonly en: string;
  readonly fr?: string;
  readonly note?: string;
}

export type Sources = Record<string, SourceText>;

/**
 * The copy objects, by the domain `translated` reads them from. A test checks that every
 * `translated(…, "domain", …)` of the code names one of these.
 */
export const COPY_DOMAINS: Readonly<Record<string, SourceCopy<unknown>>> = {
  app: APP_COPY,
  cloud: CLOUD_COPY,
  canvas: CANVAS_COPY,
  discordMessage: DISCORD_MESSAGE_COPY,
  plans: PLANS_COPY,
  blogPage: BLOG_COPY,
  landing: LANDING_COPY,
  site: SITE_COPY,
  help: HELP_COPY,
  helpPopular: HELP_POPULAR,
  compare: COMPARE_COPY,
  templatePages: TEMPLATE_PAGES_COPY,
  blockReference: BLOCK_REFERENCE_COPY,
  legal: LEGAL_COPY,
  pricing: PRICING_COPY,
  blocks: BLOCK_TEXT,
  docs: { en: DOCS_EN, fr: DOCS_FR },
  blog: { en: BLOG_POSTS_EN, fr: BLOG_POSTS_FR },
  tools: { en: TOOLS_EN, fr: TOOLS_FR },
  templates: { en: TEMPLATE_TEXT_EN, fr: TEMPLATE_TEXT_FR },
  notFound: NOT_FOUND_COPY,
};

/** Keys whose one-word values the code reads rather than people: identifiers, anchors, kinds. */
const TECHNICAL_KEYS =
  /^(id|ids|slug|slugs|anchor|kind|type|tone|variant|accent|href|url|to|src|lang|value|key|date|updated|published|icon|plan|tags|related)$/;

/**
 * A text no language changes: a link, a path, a number or a placeholder alone. A price is not
 * one, `€6` or `6 €`, nor is what follows it, `/ month`, nor a Markdown heading, `# Rules`.
 */
function isTechnical(text: string): boolean {
  const trimmed = text.trim();
  return (
    trimmed === "" ||
    /^(https?:|mailto:|\/(?!\s)|#\S*$|\.\/)/.test(trimmed) ||
    /^src\/[\w./-]+\.tsx?$/.test(trimmed) ||
    /^[\d\s.,:;%+\-–—/×()$]*$/.test(trimmed) ||
    /^\{[\w.]+\}$/.test(trimmed)
  );
}

/** An identifier the code reads, such as `priceMonth` or `getting-started`, at a technical key. */
function isIdentifier(text: string, key: string): boolean {
  return TECHNICAL_KEYS.test(key) && /^[a-z0-9][\w.-]*$/.test(text.trim());
}

/** The text a French copy has at a path, if it has the same shape there. */
function at(value: unknown, key: string): unknown {
  return value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
}

/**
 * The texts of a copy object, by path: `a.b.0.c` for a text, `a.count(count)` for a function of
 * its values. A text filled with values is keyed by its message.
 */
export function copySources(english: unknown, frenchCopy: unknown): Sources {
  const sources: Sources = {};
  const visit = (en: unknown, fr: unknown, path: string, key: string) => {
    if (typeof en === "string") {
      if (isTechnical(en) || isIdentifier(en, key)) {
        return;
      }
      const filledEn = filledSource(en, "en");
      const filledFr = typeof fr === "string" ? filledSource(fr, "fr") : undefined;
      const frText = filledFr?.text ?? (typeof fr === "string" ? fr : undefined);
      sources[path] = {
        en: filledEn?.text ?? en,
        ...(frText === undefined ? {} : { fr: frText }),
        ...(filledEn ? { note: `Filled with ${Object.keys(filledEn.values).join(", ")}.` } : {}),
      };
      return;
    }
    if (typeof en === "function") {
      const source = messageSource(en);
      if (source) {
        const french = messageSource(fr === undefined ? frOf(path) : fr);
        sources[`${path}(${source.params.join(",")})`] = {
          en: source.text,
          ...(french ? { fr: french.text } : {}),
        };
      }
      return;
    }
    if (Array.isArray(en)) {
      en.forEach((item, index) =>
        visit(item, at(fr, String(index)), child(path, String(index)), key),
      );
      return;
    }
    if (en && typeof en === "object" && Object.getPrototypeOf(en) === Object.prototype) {
      for (const [name, item] of Object.entries(en)) {
        visit(item, at(fr, name), child(path, name), name);
      }
    }
  };
  const frOf = (path: string): unknown =>
    path.split(".").reduce<unknown>((value, key) => at(value, key), frenchCopy);
  visit(english, frenchCopy, "", "");
  return sources;
}

/** The functions whose first two string arguments, or the ones listed, are English and French. */
const PAIR_CALLS: Readonly<Record<string, readonly [number, number]>> = {
  say: [0, 1],
  choice: [1, 2],
  flag: [3, 4],
};

interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

function isNode(value: unknown): value is Node {
  return typeof value === "object" && value !== null && "type" in value;
}

function calleeName(node: Node): string {
  if (node.type === "Identifier") return String(node.name);
  // `sayIn(locale)("Save", "Enregistrer")`
  if (node.type === "CallExpression" && calleeName(node.callee as Node) === "sayIn") return "say";
  return "";
}

/** A string literal or a template without values, or undefined. */
function literal(node: unknown): string | undefined {
  if (!isNode(node)) return undefined;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral" && (node.expressions as unknown[]).length === 0) {
    return (node.quasis as { value: { cooked: string } }[])[0]!.value.cooked;
  }
  return undefined;
}

function codeFiles(root: string): string[] {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$|\.d\.ts$/.test(path));
}

/**
 * The texts of `say` and of the `{ en, fr }` pairs, keyed by their English: what
 * `sayText` and `pairText` read in `texts.json`. An English text has one translation in each
 * language: one written with two French texts is a conflict, to tell apart in English.
 */
export function sayTextSources(root: string): { sources: Sources; conflicts: string[] } {
  const sources: Sources = {};
  const conflicts: string[] = [];
  const add = (en: string | undefined, fr: string | undefined, file: string) => {
    if (en === undefined || fr === undefined || isTechnical(en)) return;
    const known = sources[en];
    if (known && known.fr !== fr) {
      conflicts.push(`${file}: "${en}" is "${known.fr}" and "${fr}"`);
      return;
    }
    sources[en] = { en, fr };
  };
  for (const path of codeFiles(root)) {
    const file = relative(root, path);
    const code = readFileSync(path, "utf8");
    if (!/\bsay|\ben:|choice\(|flag\(/.test(code)) continue;
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) return value.forEach(walk);
      if (!isNode(value)) return;
      if (value.type === "CallExpression") {
        const positions = PAIR_CALLS[calleeName(value.callee as Node)];
        if (positions) {
          const args = value.arguments as unknown[];
          add(literal(args[positions[0]]), literal(args[positions[1]]), file);
        }
      }
      if (value.type === "ObjectExpression") {
        const properties = value.properties as Node[];
        const keys = properties.map((property) => {
          const key = property.key as Node | undefined;
          return key ? String(key.name ?? key.value) : "";
        });
        if (keys.length === 2 && keys.includes("en") && keys.includes("fr")) {
          const text = (locale: SourceLocale) =>
            literal(properties[keys.indexOf(locale)]!.value as Node);
          add(text("en"), text("fr"), file);
        }
      }
      for (const key of Object.keys(value)) {
        if (key !== "type" && key !== "start" && key !== "end") walk(value[key]);
      }
    };
    walk(parseSync(path, code).program.body);
  }
  return { sources, conflicts };
}

/** The words the code inserts in sentences, keyed `table.key`. */
export function wordSources(): Sources {
  const sources: Sources = {};
  for (const [name, table] of wordTables()) {
    for (const [key, en] of Object.entries(table.english)) {
      sources[`${name}.${key}`] = { en, fr: table.french[key], note: table.note };
    }
  }
  return sources;
}

/** The labels of the blocks' dropdowns: `label`, or `type.FIELD: label` where a block differs. */
export function blockOptionSources(): Sources {
  const sources: Sources = {};
  for (const [label, fr] of Object.entries(OPTION_TEXT_FR)) {
    sources[label] = { en: label, fr };
  }
  for (const [field, labels] of Object.entries(OPTION_OVERRIDES_FR)) {
    for (const [label, fr] of Object.entries(labels)) {
      sources[`${field}: ${label}`] = { en: label, fr, note: `The choice of ${field}.` };
    }
  }
  return sources;
}

/** What each block does, keyed by its type. */
export function blockDescriptionSources(): Sources {
  return Object.fromEntries(
    blockStructures.map(({ type, tooltip }) => [
      type,
      { en: tooltip, ...(BLOCK_DESCRIPTIONS_FR[type] ? { fr: BLOCK_DESCRIPTIONS_FR[type] } : {}) },
    ]),
  );
}

/** A Rust string literal's text, its escapes and line continuations resolved. */
function rustString(literal: string): string {
  return literal
    .slice(1, -1)
    .replace(/\\\n\s*/g, "")
    .replace(/\\(["\\nt])/g, (_match, char: string) =>
      char === "n" ? "\n" : char === "t" ? "\t" : char,
    );
}

/**
 * A Rust format string as a message: `{}` and `{:?}` become `{0}`, `{1}`… in order, `{name:?}`
 * becomes `{name}`, and `{{` `}}` are literal braces.
 */
export function rustMessage(format: string): string {
  let position = 0;
  return format.replace(
    /\{\{|\}\}|\{([\w.]*)(?::[^{}]*)?\}/g,
    (match, name: string | undefined) => {
      if (match === "{{") return "{";
      if (match === "}}") return "}";
      return `{${name || String(position++)}}`;
    },
  );
}

/** The arguments of a call starting after `open`, split at its top-level commas. */
function rustArguments(code: string, open: number): string[] {
  const args: string[] = [];
  let depth = 0;
  let start = open;
  for (let at = open; at < code.length; at += 1) {
    const char = code[at]!;
    if (char === '"') {
      at += 1;
      while (at < code.length && code[at] !== '"') at += code[at] === "\\" ? 2 : 1;
    } else if (char === "(" || char === "[" || char === "{") {
      depth += 1;
    } else if (char === ")" || char === "]" || char === "}") {
      if (depth === 0) {
        args.push(code.slice(start, at).trim());
        return args;
      }
      depth -= 1;
    } else if (char === "," && depth === 0) {
      args.push(code.slice(start, at).trim());
      start = at + 1;
    }
  }
  return args;
}

/** The text an argument of `Bilingual::new` is written as: a literal or a `format!`. */
function rustText(argument: string | undefined): string | undefined {
  const literal = /^(?:format!\(\s*)?("(?:[^"\\]|\\.)*")/.exec(argument ?? "")?.[1];
  return literal === undefined ? undefined : rustMessage(rustString(literal));
}

function rustFiles(root: string): string[] {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".rs"))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => !/\/tests?\.rs$|\/tests\//.test(path));
}

/**
 * What the server writes for the dashboard, in English: its errors' messages, the texts of
 * `Bilingual::new` and the words its French inserts. The dashboard recognises a message by its
 * English and fills the translation with what the message held.
 */
export function serverSources(crates: string): Sources {
  const sources: Sources = {};
  const add = (en: string | undefined, fr?: string) => {
    if (en === undefined || isTechnical(en) || /^\{\w+\}$/.test(en)) return;
    sources[en] = {
      en,
      ...(fr === undefined ? {} : { fr }),
      ...(sources[en]?.fr && fr === undefined ? { fr: sources[en].fr } : {}),
    };
  };
  for (const path of rustFiles(crates)) {
    const code = readFileSync(path, "utf8").replace(/#\[cfg\(test\)\]\s*mod tests \{[\s\S]*$/, "");
    for (const [, literal] of code.matchAll(/#\[error\(\s*("(?:[^"\\]|\\.)*")/g)) {
      add(rustMessage(rustString(literal!)));
    }
    for (const match of code.matchAll(/Bilingual::new\(/g)) {
      const [en, fr] = rustArguments(code, match.index + match[0].length);
      add(rustText(en), rustText(fr));
    }
    if (path.endsWith("program/src/french.rs")) {
      const words = code.slice(code.indexOf("pub(crate) fn word("));
      for (const [, en, fr] of words.matchAll(
        /^\s*("(?:[^"\\]|\\.)*") => \{?\s*("(?:[^"\\]|\\.)*")/gm,
      )) {
        add(rustString(en!), rustString(fr!));
      }
    }
  }
  return sources;
}

/** Every domain's texts, from the code under `root` (`web/src`). */
export function allSources(root: string): Record<string, Sources> {
  return {
    ...Object.fromEntries(
      Object.entries(COPY_DOMAINS).map(([domain, copy]) => [domain, copySources(copy.en, copy.fr)]),
    ),
    texts: sayTextSources(root).sources,
    server: serverSources(join(root, "../../crates")),
    words: wordSources(),
    blockOptions: blockOptionSources(),
    blockDescriptions: blockDescriptionSources(),
  };
}
