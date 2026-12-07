import { describe, expect, it } from "vite-plus/test";
import fixture from "../../../crates/program/fixtures/discord_limits.json";
import { DISCORD_LIMITS } from "./discordLimits.ts";

describe("DISCORD_LIMITS", () => {
  it("matches the limits the program compiler enforces", () => {
    expect(DISCORD_LIMITS).toEqual(fixture);
  });
});
