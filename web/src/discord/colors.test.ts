import { describe, expect, it } from "vite-plus/test";
import {
  DISCORD_BRAND_COLORS,
  DISCORD_ROLE_COLORS,
  DISCORD_THEME_BACKGROUNDS,
  contrastRatio,
  hexToRgb,
  hslToRgb,
  intToRgb,
  normalizeHex,
  parseHslInput,
  parseRgbInput,
  relativeLuminance,
  rgbToHex,
  rgbToHsl,
  rgbToInt,
} from "./colors.ts";

describe("Discord colour picker", () => {
  it("converts between hex, integer, RGB and HSL", () => {
    expect(normalizeHex("5865f2")).toBe("#5865F2");
    expect(normalizeHex("#fff")).toBeNull();
    expect(intToRgb(5793266)).toEqual({ r: 88, g: 101, b: 242 });
    expect(intToRgb(0)).toEqual({ r: 0, g: 0, b: 0 });
    expect(intToRgb(0x1000000)).toBeNull();
    expect(intToRgb(-1)).toBeNull();

    expect(rgbToInt({ r: 88, g: 101, b: 242 })).toBe(5793266);
    expect(rgbToInt({ r: 256, g: 0, b: 0 })).toBeNull();
    expect(rgbToHex({ r: 88, g: 101, b: 242 })).toBe("#5865F2");

    const hsl = rgbToHsl({ r: 88, g: 101, b: 242 });
    expect(hsl).toEqual({ h: 235, s: 86, l: 65 });
    const roundTrip = hslToRgb(hsl);
    expect(Math.abs(roundTrip.r - 88)).toBeLessThanOrEqual(2);
    expect(Math.abs(roundTrip.g - 101)).toBeLessThanOrEqual(2);
    expect(Math.abs(roundTrip.b - 242)).toBeLessThanOrEqual(2);

    expect(parseRgbInput("rgb(88, 101, 242)")).toEqual({ r: 88, g: 101, b: 242 });
    expect(parseRgbInput("256, 0, 0")).toBeNull();
    expect(parseHslInput("hsl(235, 86%, 65%)")).toEqual({ h: 235, s: 86, l: 65 });
    expect(parseHslInput("120, 101%, 50%")).toBeNull();
  });

  it("includes Discord's 20 role colours and brand swatches", () => {
    expect(DISCORD_ROLE_COLORS).toHaveLength(20);
    expect(DISCORD_BRAND_COLORS[0]).toEqual({ id: "blurple", hex: "#5865F2", int: 5793266 });
    expect(new Set(DISCORD_ROLE_COLORS.map((c) => c.hex)).size).toBe(20);
  });

  it("computes WCAG contrast ratios accurately", () => {
    const white = hexToRgb("#FFFFFF")!;
    const black = hexToRgb("#000000")!;
    expect(relativeLuminance(white)).toBeCloseTo(1, 5);
    expect(relativeLuminance(black)).toBeCloseTo(0, 5);
    expect(contrastRatio(white, black)).toBeCloseTo(21, 5);

    const blurple = hexToRgb("#5865F2")!;
    const darkBg = hexToRgb(DISCORD_THEME_BACKGROUNDS.dark)!;
    const lightBg = hexToRgb(DISCORD_THEME_BACKGROUNDS.light)!;
    expect(contrastRatio(blurple, darkBg)).toBeCloseTo(2.74, 2);
    expect(contrastRatio(blurple, lightBg)).toBeGreaterThan(4.5);
  });
});
