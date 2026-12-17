/**
 * Where the lines of a text go. The bot lays texts out with the same rules
 * (`crates/server/src/runtime/canvas/layout.rs`), so an image looks the same here and on
 * Discord: change both together.
 */
import type { CanvasFont } from "./canvas.ts";

/** Height of a line, for a font size of 1. */
export const LINE_HEIGHT = 1.25;
/** From the top of a line to the foot of its letters, for a font size of 1. */
export const BASELINE = 0.95;
const MIN_SIZE = 8;

export const FONT_FAMILIES: Readonly<Record<CanvasFont, string>> = {
  inter: "Inter Variable",
  bricolage_grotesque: "Bricolage Grotesque Variable",
  instrument_sans: "Instrument Sans Variable",
  jetbrains_mono: "JetBrains Mono Variable",
};

export interface TextLayout {
  size: number;
  lines: string[];
}

type Width = (text: string) => number;

const MEASURE_SIZE = 100;
const widths = new Map<string, number>();
let context: CanvasRenderingContext2D | null = null;

/** About the width another font gives a character, as the bot counts it. */
function fallbackWidth(code: number): number {
  const between = (from: number, to: number) => code >= from && code <= to;
  if (
    between(0x200b, 0x200f) ||
    between(0x300, 0x36f) ||
    between(0xfe00, 0xfe0f) ||
    between(0x1f3fb, 0x1f3ff) ||
    between(0xe0000, 0xe007f)
  ) {
    return 0;
  }
  if (between(0x1f000, 0x1faff)) {
    return 1.25;
  }
  return code >= 0x1100 ? 1 : 0.6;
}

/** Ranges the fonts have no glyph for: Latin, Greek, Cyrillic and punctuation are theirs. */
function hasGlyph(code: number): boolean {
  return (code < 0x530 && (code < 0x300 || code > 0x36f)) || (code >= 0x1e00 && code < 0x2000);
}

/** Width of a text in one line, for a font size of 1: the sum of its characters. */
export function textWidth(text: string, font: CanvasFont, bold: boolean): number {
  let total = 0;
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    const key = `${bold ? 700 : 400} ${font} ${character}`;
    let width = widths.get(key);
    if (width === undefined) {
      context ??= document.createElement("canvas").getContext("2d");
      if (context && (hasGlyph(code) || (code >= 0x2010 && code < 0x2600))) {
        context.font = `${bold ? 700 : 400} ${MEASURE_SIZE}px "${FONT_FAMILIES[font]}"`;
        width = context.measureText(character).width / MEASURE_SIZE;
      } else {
        width = fallbackWidth(code);
      }
      widths.set(key, width);
    }
    total += width;
  }
  return total;
}

/** Loads the fonts of canvases, and measures again what was measured without them. */
export async function loadCanvasFonts(): Promise<void> {
  await Promise.all(
    Object.values(FONT_FAMILIES).flatMap((family) =>
      [400, 700].map((weight) => document.fonts.load(`${weight} ${MEASURE_SIZE}px "${family}"`)),
    ),
  );
  widths.clear();
}

/** Wraps a text at its size, or at the largest smaller one that fits in `width` by `height`. */
export function fitText(
  text: string,
  size: number,
  width: number,
  height: number,
  measure: Width,
): TextLayout {
  const shown = text.replace(/[^\P{Cc}\n]|[￾￿]/gu, "");
  let fitted = Math.max(size, MIN_SIZE);
  for (;;) {
    // Half a pixel of tolerance keeps roundings from shrinking a text whose frame was drawn
    // around it.
    const { lines, fits } = wrap(shown, (width + 0.5) / fitted, measure);
    if ((fits && lines.length * LINE_HEIGHT * fitted <= height + 0.5) || fitted <= MIN_SIZE) {
      return { size: fitted, lines };
    }
    fitted = Math.max(fitted - Math.max(Math.floor(fitted / 20), 1), MIN_SIZE);
  }
}

/** Breaks a text at its spaces. `fits` says whether every word does. */
function wrap(text: string, maxWidth: number, measure: Width): { lines: string[]; fits: boolean } {
  const lines: string[] = [];
  let fits = true;
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ").filter(Boolean)) {
      const longer = line ? `${line} ${word}` : word;
      if (measure(longer) <= maxWidth) {
        line = longer;
        continue;
      }
      fits &&= measure(word) <= maxWidth;
      if (line) {
        lines.push(line);
      }
      line = word;
    }
    lines.push(line);
  }
  return { lines, fits };
}
