import { describe, expect, it } from "vite-plus/test";
import fixture from "../../../crates/program/fixtures/discord_limits.json";
import locales from "../../../crates/program/fixtures/discord_locales.json";
import { DISCORD_LIMITS, DISCORD_LOCALES } from "./discordLimits.ts";

describe("DISCORD_LIMITS", () => {
  it("matches the limits the program compiler enforces", () => {
    expect(DISCORD_LIMITS).toEqual(fixture);
  });
});

describe("DISCORD_LOCALES", () => {
  it("matches the locales the program compiler accepts", () => {
    expect(DISCORD_LOCALES).toEqual(locales);
  });
});
