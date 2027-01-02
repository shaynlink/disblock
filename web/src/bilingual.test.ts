import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { parseSync } from "vite-plus";
import { describe, expect, it } from "vite-plus/test";

const ROOT = join(import.meta.dirname, "../..");

interface Node {
  type: string;
  start: number;
  [key: string]: unknown;
}

/** The functions that take a text in English, then the same in French. */
const PAIRS = new Set(["say", "choice", "flag"]);

/** Calls whose texts are notes for translators, or the French of a table. */
const TRANSLATOR_NOTES = new Set(["wordTable"]);

/** Names that are the same in both languages. */
const NAMES = new Set([
  ...[
    "Disblock",
    "Discord",
    "Free",
    "Nano",
    "Starter",
    "Starter+",
    "Pro",
    "Ultra",
    "Max",
    "Made with Disblock",
  ],
  // The status the runtime gives the bots of the Free plan, in every language.
  "Made by Disblock · disblock.org",
  // The assistants the dashboard helps to connect, and what to type in them.
  ...["Claude Code", "Codex"],
  "claude plugin marketplace add … && claude plugin install disblock@disblock",
  "codex plugin marketplace add … && codex plugin add disblock@disblock && codex mcp login disblock",
  // The title of a release, before the one its notes have in each language.
  "Disblock v…\u00a0· …",
  // Discord's own names, as its developer portal writes them.
  ...["Bot", "Reset Token", "Bot → Privileged Gateway Intents"],
  ...["Server Members Intent", "Message Content Intent"],
  // Fonts, and the people of the examples.
  ...["Inter", "Bricolage Grotesque", "Instrument Sans"],
  ...["Inter Variable", "Bricolage Grotesque Variable", "Instrument Sans Variable"],
  ...["Ada", "Alex"],
  // What the demo bot answers.
  "Pong! 🏓",
  "Design, Build, Ship",
  // Names the code gives to the types of values.
  ...["String", "Number", "Boolean", "Array", "Object", "Any", "Optional"],
  // Terms of schema.org.
  ...["Question", "Answer", "Offer", "Organization", "Blog", "Web"],
  "Stripe: …",
]);

/** Files whose counterpart in the other language is elsewhere. */
const COVERED_ELSEWHERE: Readonly<Record<string, string>> = {
  "web/src/blocks/language/en.ts": "its type gives it the same texts as fr.ts",
  "web/src/blocks/language/fr.ts": "its type gives it the same texts as en.ts",
  "web/src/blocks/calendar.ts": "triggerNames.ts has the French of the labels the server writes",
  "web/src/blocks/emojis.ts": "words the French search also finds an emoji with",
  "web/src/blocks/htmlEntities.ts": "names that HTML gives to characters",
  "web/src/blocks/triggerNames.ts": "the French of the labels preview.ts and the server write",
  "web/src/blocks/wording.ts": "the French of the words of the program",
  "web/src/i18n/extract.ts": "notes for translators, who read them in English",
  "web/src/i18n/locales.ts": "each language's name, written in that language",
  "web/src/canvas/formula.ts": "CANVAS_COPY.fr.formulaProblem has the French of its errors",
  "web/src/seo/ogImage.ts": "names of fonts",
  "web/src/seo/build.ts": "robots.txt and sitemap.xml are for crawlers",
  "web/src/seo/llms.ts": "llms.txt is for language models, which read it in English",
  "web/src/seo/agents.ts": "documents for assistants, which read them in English",
  "web/src/seo/securityTxt.ts": "a file for security tools, whose format is in English",
  "web/src/seo/securityHeaders.ts": "a comment of a generated file",
  "web/src/webmcp/editorTools.ts": "tools for assistants, which read them in English",
  "web/src/webmcp/pageTools.ts": "tools for assistants, which read them in English",
  "web/src/webmcp/siteTools.ts": "tools for assistants, which read them in English",
  "admin/src/serverTexts.ts": "the French of what the server writes",
};

/** Block definitions are in English; blocks/language/fr.ts has their French, which its test checks. */
const COVERED_DIRECTORY = "web/src/blocks/definitions/";

/** JSX attributes whose value is never read by people. */
const TECHNICAL_ATTRIBUTES =
  /^(className|id|key|d|viewBox|fill|stroke.*|type|name|href|to|src|rel|target|role|style|htmlFor|autoComplete|inputMode|points|transform|preserveAspectRatio|content|property|data-.*)$/;

/** What people do not read: developer errors, logs, styles and lookups. */
const TECHNICAL_CALLS =
  /^(console\.\w+|cn|\w*Error|RegExp|Set|URL|\w+\.(includes|startsWith|endsWith|indexOf|has|get|set|test|split|replace|replaceAll|querySelector|querySelectorAll|setAttribute|captureException|captureMessage|font|getContext))$/;

/** A sentence, or a capitalised word: not an identifier, a path or a class list. */
function isProse(text: string): boolean {
  const trimmed = text.trim();
  const isClassList = /(^|\s)[a-z]+-(\d|\[)/.test(trimmed);
  if (isClassList) return false;
  return (
    /^[A-ZÀ-Ý][a-zà-ÿ'’]+([ .,:;!?…]|$)/.test(trimmed) ||
    /(^|\s)[a-zà-ÿ'’]{2,} [a-zà-ÿ'’]{2,} [a-zà-ÿ'’]{2,}/.test(trimmed)
  );
}

function isNode(value: unknown): value is Node {
  return typeof value === "object" && value !== null && "type" in value;
}

function calleeName(node: unknown): string {
  if (!isNode(node)) return "";
  if (node.type === "Identifier") return String(node.name);
  // `sayIn(locale)("Save", "Enregistrer")`
  if (node.type === "CallExpression" && calleeName(node.callee) === "sayIn") return "say";
  if (node.type === "MemberExpression") {
    return `${calleeName(node.object)}.${calleeName(node.property)}`;
  }
  return "";
}

/** `locale === "fr" ? … : …`, where both languages are side by side. */
function testsLocale(node: unknown, source: string): boolean {
  if (!isNode(node)) return false;
  return /^(\w*(locale|french)\w*(\(\))?( [!=]== "(en|fr)"|\.startsWith\("fr"\))?)$/i.test(
    source.slice(node.start, node.end as number),
  );
}

/** `if (locale === "fr") { return … }`: the rest of the function is the English. */
function answersFrenchFirst(body: Node, source: string): boolean {
  return (body.body as Node[]).some(
    (statement) => statement.type === "IfStatement" && testsLocale(statement.test, source),
  );
}

/** The French half of a pair, such as `TITLES_FR` or `titleFr()`, or the English texts it lists. */
function isFrenchHalf(name: unknown): boolean {
  return isNode(name) && /(_FR|Fr)$/.test(String(name.name));
}

/**
 * The English a table such as `TITLES_FR` gives the French of, and the labels the server writes
 * in its logs, which `LOGGED_PLAIN` reads back in each language.
 */
function translatedTexts(path: string): string[] {
  const source = readFileSync(join(ROOT, path), "utf8");
  const tables = source.matchAll(/const (?:\w+_FR|LOGGED_PLAIN)\b[^=]*= \{([\s\S]*?)\n\};/g);
  return [...tables].flatMap(([, table]) =>
    [...table!.matchAll(/^ {2}(?:"([^"]+)"|(\w+)):/gm)].map(([, quoted, bare]) => quoted ?? bare!),
  );
}

/** The texts of a file that have no counterpart in the other language. */
function monolingualTexts(path: string, translated: ReadonlySet<string>): string[] {
  const source = readFileSync(join(ROOT, path), "utf8");
  const found: string[] = [];
  const report = (node: Node, text: string) => {
    const name = text.trim();
    if (isProse(text) && !NAMES.has(name) && !translated.has(name)) {
      const line = source.slice(0, node.start).split("\n").length;
      found.push(`${path}:${line} ${text.trim().replace(/\s+/g, " ").slice(0, 100)}`);
    }
  };
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!isNode(value)) return;
    const node = value;
    switch (node.type) {
      case "ImportDeclaration":
      case "ExportAllDeclaration":
      case "TSTypeAliasDeclaration":
      case "TSInterfaceDeclaration":
      case "TSTypeAnnotation":
      case "TSTypeParameterInstantiation":
        return;
      case "TSAsExpression":
      case "TSSatisfiesExpression":
      case "TSNonNullExpression":
        return walk(node.expression);
      case "VariableDeclarator":
        if (isFrenchHalf(node.id)) return;
        break;
      case "FunctionDeclaration":
        if (isFrenchHalf(node.id)) return;
        break;
      case "BlockStatement":
        if (answersFrenchFirst(node, source)) return;
        break;
      case "BinaryExpression":
        if (/^[!=]==?$/.test(String(node.operator))) return;
        break;
      case "SwitchCase":
        return walk(node.consequent);
      case "ConditionalExpression":
        if (testsLocale(node.test, source)) return;
        break;
      case "NewExpression":
      case "CallExpression": {
        const name = calleeName(node.callee);
        if (PAIRS.has(name) || TRANSLATOR_NOTES.has(name) || TECHNICAL_CALLS.test(name)) return;
        break;
      }
      case "Property": {
        const key = node.key as Node;
        const name = String(key.name ?? key.value);
        if (/^(en|fr|french|className)$/.test(name)) return;
        return walk(node.value);
      }
      case "JSXAttribute": {
        const name = String((node.name as Node).name);
        if (TECHNICAL_ATTRIBUTES.test(name)) return;
        return walk(node.value);
      }
      case "JSXText":
        return report(node, String(node.value));
      case "Literal":
        if (typeof node.value === "string") report(node, node.value);
        return;
      case "TemplateLiteral": {
        const quasis = node.quasis as { value: { cooked: string } }[];
        report(node, quasis.map((quasi) => quasi.value.cooked).join("…"));
        return walk(node.expressions);
      }
    }
    for (const key of Object.keys(node)) {
      if (key !== "type" && key !== "start" && key !== "end") walk(node[key]);
    }
  };
  walk(parseSync(path, source).program.body);
  return found;
}

/** Each language has its own file, or its own half of the file: types and parity tests cover them. */
const DICTIONARIES = /\.(en|fr)\.ts$|\/i18nCopy\.ts$|admin\/src\/i18n\.ts$/;

function sources(directory: string): string[] {
  return readdirSync(join(ROOT, directory), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(ROOT, join(entry.parentPath, entry.name)))
    .filter(
      (path) =>
        /\.tsx?$/.test(path) &&
        !/\.test\.tsx?$|\.d\.ts$|\/devMock\w*\.ts$/.test(path) &&
        !DICTIONARIES.test(path),
    );
}

describe("every text of the dashboard", () => {
  it("is written in English and in French", () => {
    const all = [...sources("web/src"), ...sources("admin/src")];
    const translated = new Set(all.flatMap(translatedTexts));
    const found = all
      .filter(
        (path) => !path.startsWith(COVERED_DIRECTORY) && !Object.hasOwn(COVERED_ELSEWHERE, path),
      )
      .flatMap((path) => monolingualTexts(path, translated));
    expect(found).toEqual([]);
  });

  it("only exempts files that exist", () => {
    const all = new Set([...sources("web/src"), ...sources("admin/src")]);
    expect(Object.keys(COVERED_ELSEWHERE).filter((path) => !all.has(path))).toEqual([]);
  });
});
