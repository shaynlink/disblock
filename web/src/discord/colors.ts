import { colorIntToHex, hexToColorInt } from "./discordJson.ts";

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

export interface ColorSwatch {
  id: string;
  hex: string;
  int: number;
}

export const DISCORD_THEME_BACKGROUNDS = {
  dark: "#313338",
  darkEmbed: "#2B2D31",
  light: "#FFFFFF",
  lightEmbed: "#F2F3F5",
} as const;

function swatch(id: string, hex: string): ColorSwatch {
  const int = hexToColorInt(hex);
  if (int === null) {
    throw new Error(`Invalid swatch hex "${hex}"`);
  }
  return { id, hex: hex.toUpperCase(), int };
}

/** Official Discord brand palette. */
export const DISCORD_BRAND_COLORS: readonly ColorSwatch[] = [
  swatch("blurple", "#5865F2"),
  swatch("green", "#57F287"),
  swatch("yellow", "#FEE75C"),
  swatch("fuchsia", "#EB459E"),
  swatch("red", "#ED4245"),
  swatch("white", "#FFFFFF"),
  swatch("dark", "#23272A"),
];

/** The 20 swatches in Discord's role colour editor (10 bright + 10 dark variants). */
export const DISCORD_ROLE_COLORS: readonly ColorSwatch[] = [
  swatch("teal", "#1ABC9C"),
  swatch("green", "#2ECC71"),
  swatch("blue", "#3498DB"),
  swatch("purple", "#9B59B6"),
  swatch("magenta", "#E91E63"),
  swatch("yellow", "#F1C40F"),
  swatch("orange", "#E67E22"),
  swatch("red", "#E74C3C"),
  swatch("grey", "#95A5A6"),
  swatch("slate", "#607D8B"),
  swatch("darkTeal", "#11806A"),
  swatch("darkGreen", "#1F8B4C"),
  swatch("darkBlue", "#206694"),
  swatch("darkPurple", "#71368A"),
  swatch("darkMagenta", "#AD1457"),
  swatch("darkYellow", "#C27C0E"),
  swatch("darkOrange", "#A84300"),
  swatch("darkRed", "#992D22"),
  swatch("darkGrey", "#979C9F"),
  swatch("darkSlate", "#546E7A"),
];

/** Normalizes `#5865f2` or `5865f2` to `#5865F2`, or returns null. */
export function normalizeHex(hex: string): string | null {
  const int = hexToColorInt(hex);
  return int === null ? null : colorIntToHex(int);
}

/** Converts a 24-bit colour integer (0–16777215) to RGB, or null if out of range. */
export function intToRgb(value: number): RgbColor | null {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffff) {
    return null;
  }
  return {
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
  };
}

/** Converts an RGB colour (0–255 channels) to a 24-bit integer, or null if out of range. */
export function rgbToInt(rgb: RgbColor): number | null {
  const channels = [rgb.r, rgb.g, rgb.b];
  if (channels.some((c) => !Number.isInteger(c) || c < 0 || c > 255)) {
    return null;
  }
  return ((rgb.r << 16) | (rgb.g << 8) | rgb.b) >>> 0;
}

export function hexToRgb(hex: string): RgbColor | null {
  const int = hexToColorInt(hex);
  return int === null ? null : intToRgb(int);
}

export function rgbToHex(rgb: RgbColor): string | null {
  const int = rgbToInt(rgb);
  return int === null ? null : colorIntToHex(int);
}

/** Converts RGB (0–255) to HSL (h: 0–360, s: 0–100, l: 0–100). */
export function rgbToHsl(rgb: RgbColor): HslColor {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) {
    return { h: 0, s: 0, l: Math.round(l * 100) };
  }

  const s = delta / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === r) {
    h = ((g - b) / delta) % 6;
  } else if (max === g) {
    h = (b - r) / delta + 2;
  } else {
    h = (r - g) / delta + 4;
  }
  const degrees = Math.round(h * 60);
  return {
    h: degrees < 0 ? degrees + 360 : degrees,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

/** Converts HSL (h: 0–360, s: 0–100, l: 0–100) to RGB (0–255). */
export function hslToRgb(hsl: HslColor): RgbColor {
  const h = ((hsl.h % 360) + 360) % 360;
  const s = Math.min(100, Math.max(0, hsl.s)) / 100;
  const l = Math.min(100, Math.max(0, hsl.l)) / 100;

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;
  if (h < 60) {
    [rPrime, gPrime, bPrime] = [c, x, 0];
  } else if (h < 120) {
    [rPrime, gPrime, bPrime] = [x, c, 0];
  } else if (h < 180) {
    [rPrime, gPrime, bPrime] = [0, c, x];
  } else if (h < 240) {
    [rPrime, gPrime, bPrime] = [0, x, c];
  } else if (h < 300) {
    [rPrime, gPrime, bPrime] = [x, 0, c];
  } else {
    [rPrime, gPrime, bPrime] = [c, 0, x];
  }

  return {
    r: Math.round((rPrime + m) * 255),
    g: Math.round((gPrime + m) * 255),
    b: Math.round((bPrime + m) * 255),
  };
}

function linearizeChannel(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.x relative luminance (0–1). */
export function relativeLuminance(rgb: RgbColor): number {
  return (
    0.2126 * linearizeChannel(rgb.r) +
    0.7152 * linearizeChannel(rgb.g) +
    0.0722 * linearizeChannel(rgb.b)
  );
}

/** WCAG 2.x contrast ratio between two RGB colours (1–21). */
export function contrastRatio(foreground: RgbColor, background: RgbColor): number {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Parses `255, 100, 50` or `rgb(255, 100, 50)`. */
export function parseRgbInput(input: string): RgbColor | null {
  const match = /^(?:rgb\(\s*)?(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)?$/i.exec(
    input.trim(),
  );
  if (!match) {
    return null;
  }
  const rgb = {
    r: Number(match[1]),
    g: Number(match[2]),
    b: Number(match[3]),
  };
  return rgbToInt(rgb) === null ? null : rgb;
}

/** Parses `235, 86%, 65%` or `hsl(235, 86%, 65%)`. */
export function parseHslInput(input: string): HslColor | null {
  const match =
    /^(?:hsl\(\s*)?(-?\d{1,3}(?:\.\d+)?)\s*,\s*(\d{1,3}(?:\.\d+)?)%?\s*,\s*(\d{1,3}(?:\.\d+)?)%?\s*\)?$/i.exec(
      input.trim(),
    );
  if (!match) {
    return null;
  }
  const h = Number(match[1]);
  const s = Number(match[2]);
  const l = Number(match[3]);
  if (!Number.isFinite(h) || s < 0 || s > 100 || l < 0 || l > 100) {
    return null;
  }
  return {
    h: ((Math.round(h) % 360) + 360) % 360,
    s: Math.round(s),
    l: Math.round(l),
  };
}
