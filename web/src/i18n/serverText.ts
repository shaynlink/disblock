/**
 * What the server writes for the dashboard, in the reader's language. The server writes English
 * and French; another language recognises the English by its message, such as
 * `trigger #{0}: {reason}`, and fills that message's translation with what the text held.
 */
import { type Catalog, catalogEntries, localeLoaded } from "./catalog.ts";
import { format } from "./format.ts";
import type { Locale, TranslatedLocale } from "./locales.ts";

interface Matcher {
  readonly pattern: RegExp;
  readonly names: readonly string[];
  /** Whether each value is written as it is, such as a name in quotes, or is a text to translate. */
  readonly verbatim: readonly boolean[];
  readonly translation: string;
}

export interface ServerMessages {
  readonly exact: ReadonlyMap<string, string>;
  readonly patterns: readonly Matcher[];
}

/** Characters around a value that mark it as written by someone: a name, a quote, a command. */
const QUOTES = /[`"«“'/#<@]\s*$/;

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The English messages of a catalog, ready to recognise a text by. */
export function serverMessages(catalog: Catalog): ServerMessages {
  const exact = new Map<string, string>();
  const patterns: (Matcher & { literal: number })[] = [];
  for (const [message, translation] of Object.entries(catalog)) {
    const pieces = message.split(/\{(\w+)\}/);
    if (pieces.length === 1) {
      exact.set(message, translation);
      continue;
    }
    const names: string[] = [];
    const verbatim: boolean[] = [];
    let source = "^";
    let literal = 0;
    pieces.forEach((piece, index) => {
      if (index % 2 === 0) {
        source += escape(piece);
        literal += piece.length;
        return;
      }
      const seen = names.indexOf(piece);
      if (seen === -1) {
        names.push(piece);
        verbatim.push(QUOTES.test(pieces[index - 1]!));
        source += "([\\s\\S]+?)";
      } else {
        source += `\\${seen + 1}`;
      }
    });
    patterns.push({
      pattern: new RegExp(`${source}$`),
      names,
      verbatim,
      translation,
      literal,
    });
  }
  // The most precise message first: `trigger #{0}: {reason}` before `{0}: {1}`.
  patterns.sort((a, b) => b.literal - a.literal);
  return { exact, patterns };
}

/** A text the server wrote, translated with `messages`; what no message matches stays as it is. */
export function translateServerText(
  text: string,
  messages: ServerMessages,
  locale: Locale,
  depth = 0,
): string {
  const found = messages.exact.get(text);
  if (found !== undefined) {
    return found;
  }
  if (depth > 6) {
    return text;
  }
  for (const { pattern, names, verbatim, translation } of messages.patterns) {
    const match = pattern.exec(text);
    if (!match) {
      continue;
    }
    const values = Object.fromEntries(
      names.map((name, index) => {
        const value = match[index + 1]!;
        const number = /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : null;
        return [
          name,
          verbatim[index]
            ? value
            : (number ?? translateServerText(value, messages, locale, depth + 1)),
        ];
      }),
    );
    return format(translation, values, locale);
  }
  return text;
}

const MESSAGES = new Map<TranslatedLocale, ServerMessages>();

function messagesIn(locale: TranslatedLocale): ServerMessages {
  let messages = MESSAGES.get(locale);
  if (!messages) {
    messages = serverMessages(catalogEntries(locale, "server"));
    if (localeLoaded(locale)) {
      MESSAGES.set(locale, messages);
    }
  }
  return messages;
}

/**
 * A text the server wrote, in a language: its English, the French it wrote beside it, or the
 * translation of its English. Older rows with no French read in English.
 */
export function serverText(english: string, french: string | null | undefined, locale: Locale) {
  if (locale === "en") {
    return english;
  }
  if (locale === "fr") {
    return french ?? english;
  }
  return translateServerText(english, messagesIn(locale), locale);
}
