import { describe, expect, it } from "vite-plus/test";
import { givesAccess, suggestedAccess } from "./apiAccess.ts";

describe("suggestedAccess", () => {
  it("leaves production for the account to tick", () => {
    expect(suggestedAccess(["bots:read", "deploy:test", "deploy:production"])).toEqual({
      scopes: ["bots:read", "deploy:test"],
      bot_ids: null,
    });
  });
});

describe("givesAccess", () => {
  it("needs a permission and a bot", () => {
    expect(givesAccess({ scopes: ["bots:read"], bot_ids: null })).toBe(true);
    expect(givesAccess({ scopes: ["bots:read"], bot_ids: ["1"] })).toBe(true);
    expect(givesAccess({ scopes: ["bots:read"], bot_ids: [] })).toBe(false);
    expect(givesAccess({ scopes: [], bot_ids: null })).toBe(false);
  });
});
