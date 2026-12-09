import { describe, expect, it } from "vite-plus/test";
import { inEnvironment } from "./api.ts";

describe("inEnvironment", () => {
  it("keeps production paths as they were before environments", () => {
    expect(inEnvironment("/bots/b/secrets", "production")).toBe("/bots/b/secrets");
    expect(inEnvironment("/bots/b/stats?days=7", "production")).toBe("/bots/b/stats?days=7");
  });

  it("names any other environment in the query", () => {
    expect(inEnvironment("/bots/b/secrets", "test")).toBe("/bots/b/secrets?environment=test");
    expect(inEnvironment("/bots/b/stats?days=7", "test")).toBe(
      "/bots/b/stats?days=7&environment=test",
    );
  });
});
