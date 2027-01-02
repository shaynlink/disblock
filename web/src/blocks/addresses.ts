/**
 * The parts of a text or of a web address, as the bots read them (`crates/program/src/run/`): both
 * are tested with `text_conversions.json`.
 */
import type { UrlPart } from "../types.ts";

/**
 * The text between the first `start` and the next `end`, or nothing when one is missing. An empty
 * `start` is the beginning of the text, an empty `end` its end.
 */
export function between(text: string, start: string, end: string): string {
  const found = text.indexOf(start);
  if (found < 0) return "";
  const from = found + start.length;
  const to = end ? text.indexOf(end, from) : text.length;
  return to < 0 ? "" : text.slice(from, to);
}

function webAddress(value: string): URL | null {
  const url = URL.canParse(value) ? new URL(value) : null;
  return url && /^https?:$/.test(url.protocol) ? url : null;
}

/** Decodes `%C3%A9` and its like, and leaves what is not valid. */
function percentDecoded(value: string): string {
  return value.replace(/(?:%[\da-f]{2})+/gi, (encoded) =>
    new TextDecoder("utf-8", { ignoreBOM: true }).decode(
      Uint8Array.from(encoded.slice(1).split("%"), (byte) => Number.parseInt(byte, 16)),
    ),
  );
}

/** What is no web address has no parts: they are all empty. */
export function urlPart(part: UrlPart, value: string): string {
  const url = webAddress(value);
  if (!url) return "";
  switch (part) {
    case "domain":
      return url.hostname;
    case "path":
      return url.pathname;
    case "last_segment":
      return percentDecoded(url.pathname.split("/").findLast(Boolean) ?? "");
  }
}

/** The first value of a parameter, decoded. */
export function urlParameter(value: string, name: string): string {
  return webAddress(value)?.searchParams.get(name) ?? "";
}
