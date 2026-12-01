export type DiscordBlock =
  | { type: "codeblock"; lang?: string; code: string }
  | { type: "blockquote"; lines: string[] }
  | { type: "heading"; level: 1 | 2 | 3; text: string }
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
  | { type: "mention"; kind: "user" | "role" | "channel"; id: string };

const RELATIVE_FORMAT = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const FULL_DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const SHORT_DATE_TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const SHORT_TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
});
const LONG_TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
const SHORT_DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const LONG_DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
});

function formatRelative(diffSeconds: number): string {
  const abs = Math.abs(diffSeconds);
  if (abs < 45) {
    return RELATIVE_FORMAT.format(Math.round(diffSeconds), "second");
  }
  if (abs < 2700) {
    return RELATIVE_FORMAT.format(Math.round(diffSeconds / 60), "minute");
  }
  if (abs < 79200) {
    return RELATIVE_FORMAT.format(Math.round(diffSeconds / 3600), "hour");
  }
  if (abs < 2_160_000) {
    return RELATIVE_FORMAT.format(Math.round(diffSeconds / 86400), "day");
  }
  if (abs < 27_648_000) {
    return RELATIVE_FORMAT.format(Math.round(diffSeconds / 2_592_000), "month");
  }
  return RELATIVE_FORMAT.format(Math.round(diffSeconds / 31_536_000), "year");
}

/** Format a Discord `<t:UNIX:style>` timestamp tag into localized display text and full tooltip. */
export function formatDiscordTimestamp(
  unixSeconds: number,
  style = "f",
  nowMs = Date.now(),
): { text: string; full: string } {
  const safeMs = Math.max(-8.64e15, Math.min(8.64e15, unixSeconds * 1000));
  const date = new Date(safeMs);
  if (Number.isNaN(date.getTime())) {
    return { text: `<t:${unixSeconds}:${style}>`, full: "Invalid timestamp" };
  }
  const full = FULL_DATE_FORMAT.format(date);
  switch (style) {
    case "R":
      return { text: formatRelative(unixSeconds - Math.floor(nowMs / 1000)), full };
    case "t":
      return { text: SHORT_TIME_FORMAT.format(date), full };
    case "T":
      return { text: LONG_TIME_FORMAT.format(date), full };
    case "d":
      return { text: SHORT_DATE_FORMAT.format(date), full };
    case "D":
      return { text: LONG_DATE_FORMAT.format(date), full };
    case "F":
      return { text: full, full };
    case "f":
    default:
      return { text: SHORT_DATE_TIME_FORMAT.format(date), full };
  }
}

/** Parse fenced code blocks, headings (`#`/`##`/`###`), blockquotes (`> `), and paragraphs. */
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

/** Parse Discord inline formatting (`**bold**`, `*italic*`, `__underline__`, `~~strike~~`, `` `code` ``, `||spoiler||`, links, mentions, `<t:...>`). */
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

      const delimiters: Array<{
        marker: string;
        type: "spoiler" | "bold" | "underline" | "strike" | "italic";
      }> = [
        { marker: "||", type: "spoiler" },
        { marker: "**", type: "bold" },
        { marker: "__", type: "underline" },
        { marker: "~~", type: "strike" },
        { marker: "*", type: "italic" },
      ];

      let matchedDelimiter = false;
      for (const { marker, type } of delimiters) {
        if (rest.startsWith(marker) && !rest.startsWith(marker + marker[0])) {
          const close = rest.indexOf(marker, marker.length);
          if (close > marker.length) {
            const inner = rest.slice(marker.length, close);
            if (!inner.includes("\n")) {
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
