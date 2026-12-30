export type DiscordBlock =
  | { type: "codeblock"; lang?: string; code: string }
  | { type: "blockquote"; lines: string[] }
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "subtext"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "paragraph"; text: string };

export type DiscordInlineToken =
  | { type: "text"; text: string }
  | { type: "bold"; children: DiscordInlineToken[] }
  | { type: "italic"; children: DiscordInlineToken[] }
  | { type: "underline"; children: DiscordInlineToken[] }
  | { type: "strike"; children: DiscordInlineToken[] }
  | { type: "code"; text: string }
  | { type: "spoiler"; children: DiscordInlineToken[] }
  | { type: "link"; label: string; url: string }
  | { type: "timestamp"; unix: number; style: string }
  | { type: "mention"; kind: "user" | "role" | "channel"; id: string }
  | { type: "broadcast"; name: "everyone" | "here" }
  | { type: "command"; name: string; id: string }
  | { type: "emoji"; name: string; id: string; animated: boolean };

interface TimestampFormats {
  relative: Intl.RelativeTimeFormat;
  full: Intl.DateTimeFormat;
  shortDateTime: Intl.DateTimeFormat;
  shortTime: Intl.DateTimeFormat;
  longTime: Intl.DateTimeFormat;
  shortDate: Intl.DateTimeFormat;
  longDate: Intl.DateTimeFormat;
}

const TIMESTAMP_FORMATS = new Map<string, TimestampFormats>();

/** Discord's timestamp styles in one language, built once per language. */
function timestampFormats(locale: string): TimestampFormats {
  let formats = TIMESTAMP_FORMATS.get(locale);
  if (!formats) {
    formats = {
      relative: new Intl.RelativeTimeFormat(locale, { numeric: "auto" }),
      full: new Intl.DateTimeFormat(locale, {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      shortDateTime: new Intl.DateTimeFormat(locale, {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      shortTime: new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }),
      longTime: new Intl.DateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      shortDate: new Intl.DateTimeFormat(locale, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }),
      longDate: new Intl.DateTimeFormat(locale, {
        year: "numeric",
        month: "long",
        day: "numeric",
      }),
    };
    TIMESTAMP_FORMATS.set(locale, formats);
  }
  return formats;
}

function formatRelative(format: Intl.RelativeTimeFormat, diffSeconds: number): string {
  const abs = Math.abs(diffSeconds);
  if (abs < 45) {
    return format.format(Math.round(diffSeconds), "second");
  }
  if (abs < 2700) {
    return format.format(Math.round(diffSeconds / 60), "minute");
  }
  if (abs < 79200) {
    return format.format(Math.round(diffSeconds / 3600), "hour");
  }
  if (abs < 2_160_000) {
    return format.format(Math.round(diffSeconds / 86400), "day");
  }
  if (abs < 27_648_000) {
    return format.format(Math.round(diffSeconds / 2_592_000), "month");
  }
  return format.format(Math.round(diffSeconds / 31_536_000), "year");
}

/**
 * Format a Discord `<t:UNIX:style>` timestamp tag into display text and full tooltip, in a
 * BCP 47 language such as `en-US` or `fr-FR`: Discord shows each reader their own.
 */
export function formatDiscordTimestamp(
  unixSeconds: number,
  style = "f",
  nowMs = Date.now(),
  locale = "en-US",
): { text: string; full: string } {
  const formats = timestampFormats(locale);
  const safeMs = Math.max(-8.64e15, Math.min(8.64e15, unixSeconds * 1000));
  const date = new Date(safeMs);
  if (Number.isNaN(date.getTime())) {
    return {
      text: `<t:${unixSeconds}:${style}>`,
      full: locale.startsWith("fr") ? "Date invalide" : "Invalid timestamp",
    };
  }
  const full = formats.full.format(date);
  switch (style) {
    case "R":
      return {
        text: formatRelative(formats.relative, unixSeconds - Math.floor(nowMs / 1000)),
        full,
      };
    case "t":
      return { text: formats.shortTime.format(date), full };
    case "T":
      return { text: formats.longTime.format(date), full };
    case "d":
      return { text: formats.shortDate.format(date), full };
    case "D":
      return { text: formats.longDate.format(date), full };
    case "F":
      return { text: full, full };
    case "f":
    default:
      return { text: formats.shortDateTime.format(date), full };
  }
}

const LIST_ITEM = /^\s*(?:([-*])|(\d{1,9})\.)\s+(.+)$/;

/**
 * Parse fenced code blocks, headings (`#`/`##`/`###`), subtext (`-# `), lists (`- `, `* `,
 * `1. `), blockquotes (`> `, and `>>> ` to the end of the message), and paragraphs.
 */
export function parseDiscordBlocks(input: string): DiscordBlock[] {
  const blocks: DiscordBlock[] = [];
  const lines = input.split("\n");
  let index = 0;
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      blocks.push({ type: "paragraph", text: paragraphLines.join("\n") });
      paragraphLines = [];
    }
  };

  while (index < lines.length) {
    const line = lines[index]!;
    const fenceMatch = /^```([a-zA-Z0-9_-]+)?\s*$/.exec(line);
    if (fenceMatch) {
      let end = index + 1;
      while (end < lines.length && !/^```\s*$/.test(lines[end]!)) {
        end += 1;
      }
      if (end < lines.length) {
        flushParagraph();
        blocks.push({
          type: "codeblock",
          ...(fenceMatch[1] ? { lang: fenceMatch[1] } : {}),
          code: lines.slice(index + 1, end).join("\n"),
        });
        index = end + 1;
        continue;
      }
    }

    if (line.startsWith(">>> ")) {
      flushParagraph();
      blocks.push({ type: "blockquote", lines: [line.slice(4), ...lines.slice(index + 1)] });
      break;
    }

    if (line.startsWith("> ")) {
      flushParagraph();
      const quoteLines: string[] = [];
      while (index < lines.length && lines[index]!.startsWith("> ")) {
        quoteLines.push(lines[index]!.slice(2));
        index += 1;
      }
      blocks.push({ type: "blockquote", lines: quoteLines });
      continue;
    }

    if (line.startsWith("-# ") && line.length > 3) {
      flushParagraph();
      blocks.push({ type: "subtext", text: line.slice(3) });
      index += 1;
      continue;
    }

    const itemMatch = LIST_ITEM.exec(line);
    if (itemMatch) {
      flushParagraph();
      const ordered = itemMatch[2] !== undefined;
      const items: string[] = [];
      while (index < lines.length) {
        const item = LIST_ITEM.exec(lines[index]!);
        if (!item || (item[2] !== undefined) !== ordered) {
          break;
        }
        items.push(item[3]!);
        index += 1;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      flushParagraph();
      blocks.push({
        type: "heading",
        level: headingMatch[1]!.length as 1 | 2 | 3,
        text: headingMatch[2]!,
      });
      index += 1;
      continue;
    }

    paragraphLines.push(line);
    index += 1;
  }

  flushParagraph();
  return blocks;
}

const WORD_CHARACTER = /[\p{L}\p{N}]/u;
const ESCAPABLE = "\\*_~|`>#-[]()<:";

/**
 * Parse Discord inline formatting (`***bold italic***`, `**bold**`, `*italic*`, `_italic_`,
 * `__underline__`, `~~strike~~`, `` `code` ``, `||spoiler||`), links, mentions,
 * `@everyone`/`@here`, command mentions, custom emojis and `<t:...>`.
 */
export function tokenizeDiscordInline(input: string, depth = 0): DiscordInlineToken[] {
  if (!input) {
    return [];
  }
  const tokens: DiscordInlineToken[] = [];
  let cursor = 0;

  const pushText = (text: string) => {
    if (!text) return;
    const prev = tokens[tokens.length - 1];
    if (prev && prev.type === "text") {
      prev.text += text;
    } else {
      tokens.push({ type: "text", text });
    }
  };

  while (cursor < input.length) {
    const rest = input.slice(cursor);

    // A backslash shows the next Markdown symbol as written: `\*not italic\*`.
    if (rest.length > 1 && rest[0] === "\\" && ESCAPABLE.includes(rest[1]!)) {
      pushText(rest[1]!);
      cursor += 2;
      continue;
    }

    if (rest.startsWith("`")) {
      const close = rest.indexOf("`", 1);
      if (close > 1) {
        tokens.push({ type: "code", text: rest.slice(1, close) });
        cursor += close + 1;
        continue;
      }
    }

    const tsMatch = /^<t:(-?\d{1,12})(?::([tTdDfFR]))?>/.exec(rest);
    if (tsMatch) {
      tokens.push({
        type: "timestamp",
        unix: Number(tsMatch[1]),
        style: tsMatch[2] ?? "f",
      });
      cursor += tsMatch[0].length;
      continue;
    }

    const emojiMatch = /^<(a?):([\w~]{2,32}):(\d{17,20})>/.exec(rest);
    if (emojiMatch) {
      tokens.push({
        type: "emoji",
        name: emojiMatch[2]!,
        id: emojiMatch[3]!,
        animated: emojiMatch[1] === "a",
      });
      cursor += emojiMatch[0].length;
      continue;
    }

    const commandMatch =
      /^<\/([\p{Ll}\p{N}_-]{1,32}(?: [\p{Ll}\p{N}_-]{1,32}){0,2}):(\d{17,20})>/u.exec(rest);
    if (commandMatch) {
      tokens.push({ type: "command", name: commandMatch[1]!, id: commandMatch[2]! });
      cursor += commandMatch[0].length;
      continue;
    }

    const broadcastMatch = /^@(everyone|here)\b/.exec(rest);
    if (broadcastMatch) {
      tokens.push({ type: "broadcast", name: broadcastMatch[1] as "everyone" | "here" });
      cursor += broadcastMatch[0].length;
      continue;
    }

    const mentionMatch = /^<(@!?|@&|#)(\d{17,20})>/.exec(rest);
    if (mentionMatch) {
      const prefix = mentionMatch[1]!;
      const kind = prefix === "#" ? "channel" : prefix === "@&" ? "role" : "user";
      tokens.push({ type: "mention", kind, id: mentionMatch[2]! });
      cursor += mentionMatch[0].length;
      continue;
    }

    if (depth < 4) {
      const linkMatch = /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/.exec(rest);
      if (linkMatch) {
        tokens.push({ type: "link", label: linkMatch[1]!, url: linkMatch[2]! });
        cursor += linkMatch[0].length;
        continue;
      }

      if (rest.startsWith("***") && !rest.startsWith("****")) {
        const close = rest.indexOf("***", 3);
        const inner = rest.slice(3, close);
        if (close > 3 && !inner.includes("\n")) {
          tokens.push({
            type: "bold",
            children: [{ type: "italic", children: tokenizeDiscordInline(inner, depth + 1) }],
          });
          cursor += close + 3;
          continue;
        }
      }

      const delimiters: Array<{
        marker: string;
        type: "spoiler" | "bold" | "underline" | "strike" | "italic";
      }> = [
        { marker: "||", type: "spoiler" },
        { marker: "**", type: "bold" },
        { marker: "__", type: "underline" },
        { marker: "~~", type: "strike" },
        { marker: "*", type: "italic" },
        { marker: "_", type: "italic" },
      ];

      let matchedDelimiter = false;
      for (const { marker, type } of delimiters) {
        if (rest.startsWith(marker) && !rest.startsWith(marker + marker[0])) {
          const close = rest.indexOf(marker, marker.length);
          if (close > marker.length) {
            const inner = rest.slice(marker.length, close);
            // Discord leaves `snake_case_words` alone: `_` only marks italics at word edges.
            const wordEdges =
              marker !== "_" ||
              (!WORD_CHARACTER.test(input[cursor - 1] ?? "") &&
                !WORD_CHARACTER.test(rest[close + 1] ?? ""));
            if (!inner.includes("\n") && wordEdges) {
              tokens.push({
                type,
                children: tokenizeDiscordInline(inner, depth + 1),
              });
              cursor += close + marker.length;
              matchedDelimiter = true;
              break;
            }
          }
        }
      }
      if (matchedDelimiter) {
        continue;
      }
    }

    pushText(input[cursor]!);
    cursor += 1;
  }

  return tokens;
}
