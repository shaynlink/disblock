/**
 * Texts that hold values, in the ICU message format: `{name}`, `{name, number}`,
 * `{count, plural, one {# server} other {# servers}}` and `{kind, select, user {…} other {…}}`.
 *
 * An argument the values do not name stays as written, so Discord's own placeholders, such as
 * `{user}` in a template's message, go through. Apostrophes are plain text: French writes
 * `l'{name}`, which ICU's quoting would swallow.
 */
import { LOCALE_META, type Locale } from "./locales.ts";

export type MessageValue = string | number;
export type MessageValues = Readonly<Record<string, MessageValue>>;

type Part =
  | { kind: "text"; text: string }
  | { kind: "argument"; name: string; source: string }
  | { kind: "number"; name: string; source: string }
  | { kind: "pound" }
  | {
      kind: "plural" | "select";
      name: string;
      source: string;
      options: ReadonlyMap<string, readonly Part[]>;
    };

const PARSED = new Map<string, readonly Part[]>();

/** The parts of a message, or its whole text when its braces do not close. */
function parse(message: string): readonly Part[] {
  const cached = PARSED.get(message);
  if (cached) {
    return cached;
  }
  const parser = new Parser(message);
  const parts = parser.parts(false);
  const result = parser.done() ? parts : [{ kind: "text" as const, text: message }];
  PARSED.set(message, result);
  return result;
}

class Parser {
  private at = 0;
  /** Inside an option of a plural, where `#` is its number, even through a select. */
  private inPlural = false;

  private readonly message: string;

  constructor(message: string) {
    this.message = message;
  }

  done(): boolean {
    return this.at === this.message.length;
  }

  /** Parts up to the end, or up to the `}` closing an option of a plural or a select. */
  parts(inOption: boolean): Part[] {
    const parts: Part[] = [];
    let text = "";
    const flush = () => {
      if (text) {
        parts.push({ kind: "text", text });
        text = "";
      }
    };
    while (this.at < this.message.length) {
      const char = this.message[this.at]!;
      if (char === "}" && inOption) {
        break;
      }
      if (char === "#" && this.inPlural) {
        flush();
        parts.push({ kind: "pound" });
        this.at += 1;
        continue;
      }
      if (char === "{") {
        const argument = this.argument();
        if (argument) {
          flush();
          parts.push(argument);
          continue;
        }
      }
      text += char;
      this.at += 1;
    }
    flush();
    return parts;
  }

  /** The argument opening here; null, without moving, when it is not one. */
  private argument(): Part | null {
    const start = this.at;
    const close = this.matchingBrace(start);
    if (close === -1) {
      return null;
    }
    const source = this.message.slice(start, close + 1);
    const inner = this.message.slice(start + 1, close);
    const comma = inner.indexOf(",");
    if (comma === -1) {
      this.at = close + 1;
      return { kind: "argument", name: inner.trim(), source };
    }
    const name = inner.slice(0, comma).trim();
    const rest = inner.slice(comma + 1);
    const typeEnd = rest.indexOf(",");
    const type = (typeEnd === -1 ? rest : rest.slice(0, typeEnd)).trim();
    if (type === "number" && typeEnd === -1) {
      this.at = close + 1;
      return { kind: "number", name, source };
    }
    if ((type !== "plural" && type !== "select") || typeEnd === -1) {
      this.at = close + 1;
      return { kind: "text", text: source };
    }
    this.at = start + 1 + comma + 1 + typeEnd + 1;
    const options = new Map<string, readonly Part[]>();
    for (;;) {
      this.skipSpaces();
      if (this.message[this.at] === "}") {
        this.at += 1;
        break;
      }
      const keyStart = this.at;
      while (this.at < close && !/[\s{]/.test(this.message[this.at]!)) {
        this.at += 1;
      }
      const key = this.message.slice(keyStart, this.at);
      this.skipSpaces();
      if (!key || this.message[this.at] !== "{") {
        this.at = close + 1;
        return { kind: "text", text: source };
      }
      this.at += 1;
      const outer = this.inPlural;
      this.inPlural = outer || type === "plural";
      options.set(key, this.parts(true));
      this.inPlural = outer;
      this.at += 1;
    }
    if (!options.has("other")) {
      return { kind: "text", text: source };
    }
    return { kind: type, name, source, options };
  }

  private matchingBrace(open: number): number {
    let depth = 0;
    for (let index = open; index < this.message.length; index += 1) {
      const char = this.message[index];
      if (char === "{") {
        depth += 1;
      } else if (char === "}") {
        depth -= 1;
        if (depth === 0) {
          return index;
        }
      }
    }
    return -1;
  }

  private skipSpaces(): void {
    while (/\s/.test(this.message[this.at] ?? "")) {
      this.at += 1;
    }
  }
}

const NUMBERS = new Map<Locale, Intl.NumberFormat>();
const PLURALS = new Map<Locale, Intl.PluralRules>();

function numberFormat(locale: Locale): Intl.NumberFormat {
  let format = NUMBERS.get(locale);
  if (!format) {
    format = new Intl.NumberFormat(LOCALE_META[locale].intl);
    NUMBERS.set(locale, format);
  }
  return format;
}

function pluralRules(locale: Locale): Intl.PluralRules {
  let rules = PLURALS.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(LOCALE_META[locale].intl);
    PLURALS.set(locale, rules);
  }
  return rules;
}

function render(
  parts: readonly Part[],
  values: MessageValues,
  locale: Locale,
  count: number | null,
): string {
  let text = "";
  for (const part of parts) {
    switch (part.kind) {
      case "text":
        text += part.text;
        break;
      case "pound":
        text += count === null ? "#" : numberFormat(locale).format(count);
        break;
      case "argument": {
        const value = values[part.name];
        text += value === undefined ? part.source : String(value);
        break;
      }
      case "number": {
        const value = values[part.name];
        text +=
          value === undefined
            ? part.source
            : typeof value === "number"
              ? numberFormat(locale).format(value)
              : value;
        break;
      }
      case "plural": {
        const value = values[part.name];
        if (value === undefined) {
          text += part.source;
          break;
        }
        const amount = Number(value);
        const option =
          part.options.get(`=${amount}`) ??
          part.options.get(pluralRules(locale).select(amount)) ??
          part.options.get("other")!;
        text += render(option, values, locale, amount);
        break;
      }
      case "select": {
        const value = values[part.name];
        if (value === undefined) {
          text += part.source;
          break;
        }
        const option = part.options.get(String(value)) ?? part.options.get("other")!;
        text += render(option, values, locale, count);
        break;
      }
    }
  }
  return text;
}

/** A message with its values, in a language: plurals follow that language's rules. */
export function format(message: string, values: MessageValues, locale: Locale): string {
  return render(parse(message), values, locale, null);
}

/** The names of the values a message takes, plural and select options included. */
export function messageArguments(message: string): string[] {
  const names = new Set<string>();
  const visit = (parts: readonly Part[]) => {
    for (const part of parts) {
      if (part.kind === "argument" || part.kind === "number") {
        names.add(part.name);
      } else if (part.kind === "plural" || part.kind === "select") {
        names.add(part.name);
        for (const option of part.options.values()) {
          visit(option);
        }
      }
    }
  };
  visit(parse(message));
  return [...names].sort();
}

/** A plural or a select of a message: which it is, and the options it offers. */
export interface MessageChoice {
  readonly kind: "plural" | "select";
  readonly options: readonly string[];
}

/** The plurals and selects of a message, by the value they choose on, to compare translations. */
export function messageChoices(message: string): Map<string, MessageChoice> {
  const choices = new Map<string, MessageChoice>();
  const visit = (parts: readonly Part[]) => {
    for (const part of parts) {
      if (part.kind === "plural" || part.kind === "select") {
        choices.set(part.name, { kind: part.kind, options: [...part.options.keys()] });
        for (const option of part.options.values()) {
          visit(option);
        }
      }
    }
  };
  visit(parse(message));
  return choices;
}
