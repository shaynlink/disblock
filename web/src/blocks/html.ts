/**
 * HTML and Discord Markdown, one written as the other, as the bots do it
 * (`crates/program/src/run/html.rs`): both are tested with `text_conversions.json`.
 */
import { HTML_ENTITIES } from "./htmlEntities.ts";

/** What a conversion from Markdown reads, which is what an embed holds. */
const MAX_MARKDOWN_LEN = 4096;
/** Emphasis inside emphasis, past which the marks are left as they are. */
const MAX_INLINE_DEPTH = 8;
/** Lists inside lists, past which the lines are no longer indented. */
const MAX_INDENT = 10;

const SPACES = /[ \t\n\f\r]+/;
const STARTS_WITH_SPACE = /^[ \t\n\f\r]/;
const ENDS_WITH_SPACE = /[ \t\n\f\r]$/;

const ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

/** Pages number these characters, from 0x80, as Windows does, and browsers follow. */
const WINDOWS_CHARACTERS = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";

function numberedCharacter(digits: string, radix: number): string {
  const code = Number.parseInt(digits, radix);
  if (code >= 0x80 && code <= 0x9f) {
    return WINDOWS_CHARACTERS[code - 0x80];
  }
  return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)
    ? "\ufffd"
    : String.fromCodePoint(code);
}

/** Reads every entity once: `&amp;lt;` is the text `&lt;`. */
export function decodeHtml(value: string): string {
  return value.replace(
    /&(?=[^;]{1,11};)(?:#[xX]([\da-fA-F]+)|#(\d+)|(\w+));/g,
    (entity, hexadecimal?: string, decimal?: string, name?: string) => {
      if (hexadecimal) return numberedCharacter(hexadecimal, 16);
      if (decimal) return numberedCharacter(decimal, 10);
      return HTML_ENTITIES.get(name ?? "") ?? entity;
    },
  );
}

/** The text of a page, a line for each of its paragraphs, list items and rows. */
export function stripHtml(value: string): string {
  return new Writer(false).read(value);
}

export function htmlToMarkdown(value: string): string {
  return new Writer(true).read(value);
}

type Token =
  | { type: "text"; text: string }
  | { type: "open"; name: string; attributes: string }
  | { type: "close"; name: string };

/** Cuts a page into its tags and the text between them. A `<` that starts no tag is text. */
function* tokens(html: string): Generator<Token> {
  let rest = html;
  while (rest) {
    const markup = markupOf(rest);
    if (markup) {
      rest = rest.slice(markup.length);
      if (markup.token) yield markup.token;
      continue;
    }
    const next = rest.indexOf("<", 1);
    const length = next < 0 ? rest.length : next;
    yield { type: "text", text: rest.slice(0, length) };
    rest = rest.slice(length);
  }
}

/** The markup a page starts with, and its length. `null` when it is text. */
function markupOf(rest: string): { token: Token | null; length: number } | null {
  if (rest.startsWith("<!--")) {
    const end = rest.indexOf("-->", 4);
    return { token: null, length: end < 0 ? rest.length : end + 3 };
  }
  const start = /^<(?:[!?]|\/?(?=[a-zA-Z]))/.exec(rest);
  const end = start ? tagEnd(rest) : -1;
  if (!start || end < 0) {
    return null;
  }
  const length = end + 1;
  if (start[0] === "<!" || start[0] === "<?") {
    return { token: null, length };
  }
  const inside = rest.slice(start[0].length, end);
  const written = /^[a-zA-Z\d:-]*/.exec(inside)?.[0] ?? "";
  const name = written.toLowerCase();
  if (start[0] === "</") {
    return { token: { type: "close", name }, length };
  }
  if (["script", "style", "head", "template"].includes(name)) {
    const hidden = new RegExp(`</${name}(?![a-zA-Z\\d])[^>]*>`, "i").exec(rest.slice(length));
    return {
      token: null,
      length: hidden ? length + hidden.index + hidden[0].length : rest.length,
    };
  }
  return { token: { type: "open", name, attributes: inside.slice(written.length) }, length };
}

/**
 * Where the `>` of a tag is: the first one outside of quotes, or the first one if a quote never
 * ends.
 */
function tagEnd(tag: string): number {
  let quote = "";
  for (let index = 0; index < tag.length; index += 1) {
    const character = tag[index];
    if (quote) {
      if (character === quote) quote = "";
    } else if (character === ">") {
      return index;
    } else if (character === '"' || character === "'") {
      quote = character;
    }
  }
  return tag.indexOf(">");
}

function attribute(attributes: string, wanted: string): string | null {
  const pattern =
    /([^ \t\n\f\r/][^ \t\n\f\r=/]*)(?:[ \t\n\f\r]*=[ \t\n\f\r]*(?:"([^"]*)"?|'([^']*)'?|([^ \t\n\f\r]*)))?/g;
  for (const [, name, double, single, bare] of attributes.matchAll(pattern)) {
    if (name.toLowerCase() === wanted) {
      return decodeHtml(double ?? single ?? bare ?? "");
    }
  }
  return null;
}

/** An address Discord makes a link of, without what would end it too soon. */
function webAddress(value: string | null): string | null {
  const address = value?.trim() ?? "";
  return /^https?:\/\//.test(address)
    ? address.replaceAll(" ", "%20").replaceAll("(", "%28").replaceAll(")", "%29")
    : null;
}

/**
 * The marks around a piece of text. They are written with its first word, and not at all when it
 * has none.
 */
interface Mark {
  sign: string;
  /** Where a link leads. */
  address: string | null;
  /** Where the mark was written. */
  start: number | null;
  /** The same mark opened again inside of itself. */
  repeated: number;
}

const LINK = "[";

const MARK_SIGNS: Readonly<Record<string, string>> = {
  b: "**",
  strong: "**",
  i: "*",
  em: "*",
  u: "__",
  ins: "__",
  s: "~~",
  strike: "~~",
  del: "~~",
};

const TITLE_SIGNS: Readonly<Record<string, string>> = { h1: "# ", h2: "## ", h3: "### " };
const SMALL_TITLES: ReadonlySet<string> = new Set(["h4", "h5", "h6"]);
const INLINE_CODE: ReadonlySet<string> = new Set(["code", "kbd", "samp", "tt"]);
const BLOCKS: ReadonlySet<string> = new Set([
  "address",
  "article",
  "aside",
  "body",
  "caption",
  "center",
  "dd",
  "details",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "header",
  "html",
  "main",
  "nav",
  "section",
  "summary",
  "table",
  "tbody",
  "tfoot",
  "thead",
  "tr",
]);

/** Writes a page as text, with Discord's Markdown or without. */
class Writer {
  private out = "";
  /** The line breaks due before the next word. */
  private breaks = 0;
  /** Whether a space is due before the next word. */
  private space = false;
  /** Whether the last line was a title: what follows comes right below it. */
  private afterTitle = false;
  /** What the next line starts with, such as the bullet of a list. */
  private prefix = "";
  /** The lists being written, with the last number of those that count. */
  private readonly lists: { number: number | null }[] = [];
  private quotes = 0;
  private quoteStarts = false;
  private rowHasCell = false;
  private marks: Mark[] = [];
  /** The last mark closed, and where: opened again right there, it goes on. */
  private closed: { at: number; sign: string } | null = null;
  /** The code being read, with its language when it is a block. */
  private code: { language: string | null; text: string } | null = null;
  private readonly markdown: boolean;

  constructor(markdown: boolean) {
    this.markdown = markdown;
  }

  read(html: string): string {
    for (const token of tokens(html)) {
      if (token.type === "text") this.text(token.text);
      else if (token.type === "open") this.open(token.name, token.attributes);
      else this.close(token.name);
    }
    this.endCode();
    this.closeMarks(0);
    return this.out.trimEnd();
  }

  private text(raw: string): void {
    const text = decodeHtml(raw);
    if (this.code) {
      this.code.text += text;
      return;
    }
    if (STARTS_WITH_SPACE.test(text)) this.space = true;
    for (const [index, word] of text.split(SPACES).filter(Boolean).entries()) {
      if (index > 0) this.space = true;
      this.word(word);
    }
    if (ENDS_WITH_SPACE.test(text)) this.space = true;
  }

  private word(word: string): void {
    const startsLine = this.startWord();
    this.out += this.markdown ? escapeWord(word, startsLine && this.marks.length === 0) : word;
  }

  /** Writes what comes before a word, and says whether the word starts a line. */
  private startWord(): boolean {
    const startsLine = this.startLine();
    if (this.space) {
      this.out += " ";
      this.space = false;
    }
    this.openMarks();
    return startsLine;
  }

  private startLine(): boolean {
    const first = this.out === "";
    if (!first && this.breaks === 0) return false;
    const quoted = this.markdown && this.quotes > 0;
    if (!first) this.out += (quoted && !this.quoteStarts ? "\n> " : "\n").repeat(this.breaks);
    if (quoted && this.quoteStarts) this.out += "> ";
    if (this.prefix) this.out += this.prefix;
    else if (this.markdown && !first) {
      this.out += "  ".repeat(Math.min(this.lists.length, MAX_INDENT));
    }
    this.prefix = "";
    this.quoteStarts = false;
    this.afterTitle = false;
    this.breaks = 0;
    this.space = false;
    return true;
  }

  /** Ends the line, and leaves an empty one when `breaks` is 2. Lists and titles stay tight. */
  private block(breaks: 1 | 2): void {
    const tight = this.afterTitle || this.lists.length > 0;
    this.breaks = Math.max(this.breaks, tight ? 1 : breaks);
  }

  private open(name: string, attributes: string): void {
    if (this.code) {
      if (name === "br") this.code.text += "\n";
      else if (name === "code" && this.code.language === "") {
        this.code.language = languageOf(attributes);
      }
      return;
    }
    switch (name) {
      case "br":
        this.breaks = Math.min(this.breaks + 1, 2);
        return;
      case "p":
      case "hr":
        this.block(2);
        return;
      case "ul":
      case "ol":
        if (this.lists.length === 0) this.breaks = 1;
        this.lists.push({ number: name === "ol" ? 0 : null });
        return;
      case "li":
        this.openItem();
        return;
      case "blockquote":
        this.block(1);
        this.quotes += 1;
        this.quoteStarts ||= this.quotes === 1;
        return;
      case "tr":
        this.block(1);
        this.rowHasCell = false;
        return;
      case "td":
      case "th":
        if (this.rowHasCell) {
          this.space = true;
          this.startWord();
          this.out += "|";
          this.space = true;
        }
        this.rowHasCell = true;
        return;
      case "pre":
        this.code = { language: languageOf(attributes), text: "" };
        return;
      case "a": {
        const address = webAddress(attribute(attributes, "href"));
        if (address) this.openMark(LINK, address);
        return;
      }
      case "img":
        this.image(attributes);
        return;
    }
    if (TITLE_SIGNS[name] || SMALL_TITLES.has(name)) {
      this.openTitle(name);
    } else if (INLINE_CODE.has(name) && this.markdown) {
      this.code = { language: null, text: "" };
    } else if (BLOCKS.has(name)) {
      this.block(1);
    } else if (MARK_SIGNS[name]) {
      this.openMark(MARK_SIGNS[name], null);
    }
  }

  private close(name: string): void {
    if (this.code) {
      if (this.code.language === null ? INLINE_CODE.has(name) : name === "pre") this.endCode();
      return;
    }
    switch (name) {
      case "p":
        this.block(2);
        return;
      case "ul":
      case "ol":
        if (this.lists.pop()) this.block(2);
        return;
      case "li":
        this.prefix = "";
        this.block(1);
        return;
      case "blockquote":
        this.quotes = Math.max(0, this.quotes - 1);
        this.quoteStarts &&= this.quotes > 0;
        this.block(1);
        return;
      case "a":
        this.closeMark(LINK);
        return;
    }
    if (TITLE_SIGNS[name] || SMALL_TITLES.has(name)) {
      if (SMALL_TITLES.has(name)) this.closeMark("**");
      this.prefix = "";
      this.block(1);
      this.afterTitle = true;
    } else if (BLOCKS.has(name)) {
      this.block(1);
    } else if (MARK_SIGNS[name]) {
      this.closeMark(MARK_SIGNS[name]);
    }
  }

  /** Discord has three sizes of titles; the smaller ones are bold lines. */
  private openTitle(name: string): void {
    this.block(2);
    const sign = TITLE_SIGNS[name];
    if (!sign) this.openMark("**", null);
    else if (this.markdown) this.prefix += sign;
  }

  private openItem(): void {
    this.block(1);
    if (!this.markdown) return;
    const list = this.lists.at(-1);
    const indent = "  ".repeat(Math.min(Math.max(this.lists.length, 1), MAX_INDENT) - 1);
    if (list && list.number !== null) {
      list.number += 1;
      this.prefix = `${indent}${list.number}. `;
    } else {
      this.prefix = `${indent}- `;
    }
  }

  private image(attributes: string): void {
    const text = attribute(attributes, "alt") ?? "";
    const linked = this.marks.some((mark) => mark.address !== null);
    const address = this.markdown && !linked ? webAddress(attribute(attributes, "src")) : null;
    if (address && !text.trim()) {
      this.word(address);
    } else if (address) {
      this.openMark(LINK, address);
      this.text(escapeHtml(text));
      this.closeMark(LINK);
    } else {
      this.text(escapeHtml(text));
    }
  }

  private endCode(): void {
    const code = this.code;
    this.code = null;
    if (!code) return;
    if (code.language === null) {
      const text = code.text.split(SPACES).filter(Boolean).join(" ");
      if (!text) return;
      this.startWord();
      this.out += text.includes("`") ? `\`\` ${text} \`\`` : `\`${text}\``;
      return;
    }
    const text = code.text.replace(/^\n+|\n+$/g, "").replaceAll("\r", "");
    if (!text.trim()) return;
    this.block(1);
    this.startLine();
    if (this.markdown) {
      const block = `\`\`\`${code.language}\n${text.replaceAll("```", "``\u200b`")}\n\`\`\``;
      this.out += this.quotes > 0 ? block.replaceAll("\n", "\n> ") : block;
    } else {
      this.out += text;
    }
    this.block(1);
  }

  private openMark(sign: string, address: string | null): void {
    if (!this.markdown) return;
    const open = this.marks.find((mark) => mark.sign === sign);
    if (open) open.repeated += 1;
    else this.marks.push({ sign, address, start: null, repeated: 0 });
  }

  private openMarks(): void {
    for (const mark of this.marks) {
      if (mark.start !== null) continue;
      const goesOn =
        mark.address === null &&
        this.closed?.at === this.out.length &&
        this.closed.sign === mark.sign;
      this.out = goesOn ? this.out.slice(0, -mark.sign.length) : this.out + mark.sign;
      this.closed = null;
      mark.start = this.out.length;
    }
  }

  private closeMark(sign: string): void {
    const index = this.marks.findLastIndex((mark) => mark.sign === sign);
    if (index < 0) return;
    if (this.marks[index].repeated > 0) this.marks[index].repeated -= 1;
    else this.closeMarks(index);
  }

  /** Closes a mark and those opened inside of it. */
  private closeMarks(index: number): void {
    for (const { sign, address, start } of this.marks.splice(index).reverse()) {
      if (start === null) continue;
      if (address === null) {
        this.out += sign;
        this.closed = { at: this.out.length, sign };
      } else if (this.out.slice(start) === address) {
        // Discord shows an address as it is, and not one that leads to another.
        this.out = this.out.slice(0, start - LINK.length) + address;
      } else {
        this.out += `](${address})`;
      }
    }
  }
}

/** The language in a class such as `language-rust`. */
function languageOf(attributes: string): string {
  const classes = (attribute(attributes, "class") ?? "").split(SPACES);
  const language = classes
    .map((name) => /^(?:language|lang)-(.*)$/.exec(name)?.[1])
    .find((name) => name !== undefined);
  return language && isLanguage(language) ? language : "";
}

function isLanguage(value: string): boolean {
  return /^[a-zA-Z\d_+#-]*$/.test(value);
}

/** Keeps a word of a page from being read as Markdown. Addresses, mentions and emojis stay. */
function escapeWord(word: string, startsLine: boolean): string {
  if (word.includes("://") || /^<(?:@|#|:|a:|t:|\/)/.test(word)) {
    return word;
  }
  if (startsLine && /^(?:#{1,3}|-#?|>|>>>)$/.test(word)) {
    return `\\${word}`;
  }
  const characters = Array.from(word);
  return characters
    .map((character, index) => {
      const before = characters[index - 1];
      const after = characters[index + 1];
      const escaped =
        "\\*`".includes(character) ||
        (character === "_" && !(isWord(before) && isWord(after))) ||
        ("~|".includes(character) && (before === character || after === character));
      return escaped ? `\\${character}` : character;
    })
    .join("");
}

function isWord(character: string | undefined): boolean {
  return character !== undefined && /^[\p{Alphabetic}\p{N}]$/u.test(character);
}

export function markdownToHtml(value: string): string {
  const text = Array.from(value).slice(0, MAX_MARKDOWN_LEN).join("").replaceAll("\r", "");
  return blocksToHtml(text.split("\n"), false);
}

interface Item {
  indent: number;
  /** The number of a list that counts. */
  number: number | null;
  text: string[];
}

function blocksToHtml(lines: readonly string[], quoted: boolean): string {
  let out = "";
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    const title = titleOf(line);
    if (!line.trim()) {
      index += 1;
    } else if (line.trimStart().startsWith("```")) {
      const code = codeToHtml(line.trimStart().slice(3), lines.slice(index + 1));
      out += code.html;
      index += 1 + code.read;
    } else if (title) {
      out += `<${title.tag}>${inlineToHtml(title.text)}</${title.tag}>`;
      index += 1;
    } else if (line.startsWith("-# ")) {
      out += `<p><small>${inlineToHtml(line.slice(3))}</small></p>`;
      index += 1;
    } else if (!quoted && line.startsWith(">>> ")) {
      const inside = [line.slice(4), ...lines.slice(index + 1)];
      out += `<blockquote>${blocksToHtml(inside, true)}</blockquote>`;
      index = lines.length;
    } else if (!quoted && quoteOf(line) !== null) {
      const inside: string[] = [];
      for (let text = quoteOf(line); text !== null; text = quoteOf(lines[index] ?? "")) {
        inside.push(text);
        index += 1;
      }
      out += `<blockquote>${blocksToHtml(inside, true)}</blockquote>`;
    } else if (itemOf(line)) {
      const items: Item[] = [];
      for (; index < lines.length; index += 1) {
        const item = itemOf(lines[index]);
        if (item) items.push(item);
        else if (lines[index].startsWith("  ") && lines[index].trim()) {
          items.at(-1)?.text.push(lines[index].trimStart());
        } else break;
      }
      const reader = { items, position: 0 };
      while (reader.position < items.length) out += listToHtml(reader);
    } else {
      const paragraph = [line];
      index += 1;
      while (index < lines.length && lines[index].trim() && !startsBlock(lines[index], quoted)) {
        paragraph.push(lines[index]);
        index += 1;
      }
      out += `<p>${inlineToHtml(paragraph.join("\n"))}</p>`;
    }
  }
  return out;
}

function startsBlock(line: string, quoted: boolean): boolean {
  return (
    line.trimStart().startsWith("```") ||
    titleOf(line) !== null ||
    line.startsWith("-# ") ||
    (!quoted && (line.startsWith(">>> ") || quoteOf(line) !== null)) ||
    itemOf(line) !== null
  );
}

function titleOf(line: string): { tag: string; text: string } | null {
  const match = /^(#{1,3}) (.*)$/su.exec(line);
  const text = match?.[2].trim();
  return match && text ? { tag: `h${match[1].length}`, text } : null;
}

function quoteOf(line: string): string | null {
  if (line.startsWith("> ")) return line.slice(2);
  return line === ">" ? "" : null;
}

function itemOf(line: string): Item | null {
  const match = /^( *)(?:[-*]|(\d{1,9})\.) (.*)$/su.exec(line);
  return (
    match && {
      indent: match[1].length,
      number: match[2] === undefined ? null : Number(match[2]),
      text: [match[3].trim()],
    }
  );
}

/** Writes the list that starts at the reader's position, and the ones inside of it. */
function listToHtml(reader: { readonly items: readonly Item[]; position: number }): string {
  const { items } = reader;
  const { indent, number } = items[reader.position];
  const tag = number === null ? "ul" : "ol";
  let out = number === null || number === 1 ? `<${tag}>` : `<ol start="${number}">`;
  for (
    let item = items[reader.position];
    item?.indent === indent && (item.number === null) === (number === null);
    item = items[reader.position]
  ) {
    out += `<li>${inlineToHtml(item.text.join("\n"))}`;
    reader.position += 1;
    while ((items[reader.position]?.indent ?? -1) > indent) out += listToHtml(reader);
    out += "</li>";
  }
  return `${out}</${tag}>`;
}

/** A code block, and how many of the lines after its first one it holds. */
function codeToHtml(first: string, lines: readonly string[]): { html: string; read: number } {
  const beforeFence = (line: string) => /^(.*)```$/su.exec(line.trimEnd())?.[1];
  const code: string[] = [];
  let language = "";
  let read = 0;
  const only = beforeFence(first);
  if (only !== undefined) {
    code.push(only);
  } else {
    if (isLanguage(first.trim())) language = first.trim();
    else code.push(first);
    for (const line of lines) {
      read += 1;
      const last = beforeFence(line);
      if (last !== undefined) {
        if (last) code.push(last);
        break;
      }
      code.push(line);
    }
  }
  const named = language ? ` class="language-${language}"` : "";
  return { html: `<pre><code${named}>${escapeHtml(code.join("\n"))}</code></pre>`, read };
}

interface Piece {
  html: string;
  length: number;
}

/** The marks of Discord, the longest first, and the tag of each. */
const INLINE_MARKS = [
  ["**", "strong"],
  ["__", "u"],
  ["~~", "s"],
  ["||", "span"],
  ["*", "em"],
  ["_", "em"],
] as const;

function inlineToHtml(text: string, depth = 0): string {
  const characters = Array.from(text);
  let out = "";
  let index = 0;
  while (index < characters.length) {
    const character = characters[index];
    const next = characters[index + 1];
    if (character === "\\" && next !== undefined && /^[!-/:-@[-`{-~]$/.test(next)) {
      out += escapeHtml(next);
      index += 2;
      continue;
    }
    const piece =
      character === "`"
        ? codeSpanToHtml(characters.slice(index))
        : (linkToHtml(characters.slice(index), depth) ?? markToHtml(characters, index, depth));
    out += piece?.html ?? (character === "\n" ? "<br>" : escapeHtml(character));
    index += piece?.length ?? 1;
  }
  return out;
}

function runLength(characters: readonly string[], start: number, sign: string): number {
  let end = start;
  while (characters[end] === sign) end += 1;
  return end - start;
}

/** `code`, or its backticks when they are never closed. */
function codeSpanToHtml(characters: readonly string[]): Piece {
  const fence = runLength(characters, 0, "`");
  for (let index = fence; index < characters.length;) {
    const run = runLength(characters, index, "`");
    if (run === fence) {
      const code = characters.slice(fence, index).join("");
      const padded = code.trim() && /^ .* $/s.test(code);
      return {
        html: `<code>${escapeHtml(padded ? code.slice(1, -1) : code)}</code>`,
        length: index + fence,
      };
    }
    index += Math.max(run, 1);
  }
  return { html: "`".repeat(fence), length: fence };
}

function anchor(address: string, content: string): string {
  return `<a href="${escapeHtml(address)}">${content}</a>`;
}

const ADDRESS = /^https?:\/\/./su;

/** `[text](address)`, `<address>` or an address on its own. */
function linkToHtml(characters: readonly string[], depth: number): Piece | null {
  const sign = characters[0];
  if (sign === "[" && depth < MAX_INLINE_DEPTH) {
    const middle = characters.findIndex(
      (character, index) => character === "]" && characters[index + 1] === "(",
    );
    const end = middle < 0 ? -1 : characters.indexOf(")", middle + 2);
    if (middle < 2 || end < 0) return null;
    const target = characters
      .slice(middle + 2, end)
      .join("")
      .replace(/^<(.*)>$/su, "$1");
    if (!ADDRESS.test(target) || /\s/u.test(target)) return null;
    const label = characters.slice(1, middle).join("");
    // A link holds no other link.
    const content = label.includes("://") ? escapeHtml(label) : inlineToHtml(label, depth + 1);
    return { html: anchor(target, content), length: end + 1 };
  }
  if (sign !== "<" && sign !== "h") return null;
  const text = characters.join("");
  if (sign === "<") {
    const target = /^<(https?:\/\/[^>\s]+)>/u.exec(text)?.[1];
    return target
      ? { html: anchor(target, escapeHtml(target)), length: Array.from(target).length + 2 }
      : null;
  }
  if (!ADDRESS.test(text)) return null;
  const target = (/^[^\s<>"]+/u.exec(text)?.[0] ?? "").replace(/[.,:;!?)\]'*_~|]+$/, "");
  return { html: anchor(target, escapeHtml(target)), length: Array.from(target).length };
}

/** The emphasis that starts at `index`. */
function markToHtml(characters: readonly string[], index: number, depth: number): Piece | null {
  if (depth >= MAX_INLINE_DEPTH) return null;
  const sign = characters[index];
  for (const [mark, name] of INLINE_MARKS) {
    if (mark[0] !== sign || runLength(characters, index, sign) < mark.length) continue;
    if (mark === "_" && isWord(characters[index - 1])) continue;
    const start = index + mark.length;
    const end = markEnd(characters, start, sign, mark.length);
    if (end === null) continue;
    const inside = inlineToHtml(characters.slice(start, end).join(""), depth + 1);
    const named = name === "span" ? ' class="spoiler"' : "";
    return { html: `<${name}${named}>${inside}</${name}>`, length: end + mark.length - index };
  }
  return null;
}

/** Where a mark is closed: on the same kind of run, right after a word. */
function markEnd(
  characters: readonly string[],
  start: number,
  sign: string,
  length: number,
): number | null {
  const first = characters[start];
  if (first === undefined || /\s/u.test(first) || (length === 1 && first === sign)) return null;
  for (let index = start; index < characters.length;) {
    if (characters[index] === "\\") {
      index += 2;
      continue;
    }
    if (characters[index] !== sign) {
      index += 1;
      continue;
    }
    const run = runLength(characters, index, sign);
    const closes = length === 1 ? run !== 2 : run >= 2;
    const end = index + Math.max(0, run - length);
    if (
      closes &&
      end > start &&
      !/\s/u.test(characters[index - 1]) &&
      !(sign === "_" && length === 1 && isWord(characters[index + run]))
    ) {
      return end;
    }
    index += run;
  }
  return null;
}
