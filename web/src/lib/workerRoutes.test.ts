import { describe, expect, it } from "vite-plus/test";
import production from "../../wrangler.jsonc?raw";
import staging from "../../wrangler.staging.jsonc?raw";

// Cloudflare looks for a static file first at any path missing there, before the worker can
// send it to the API (`isProxiedPath`).
describe("paths the worker receives", () => {
  it.each([
    ["production", production],
    ["staging", staging],
  ])("include what it sends to the API in %s", (_environment, config) => {
    for (const pattern of ["/api/*", "/interactions/*", "/mcp", "/.well-known/oauth-*"]) {
      expect(config).toContain(`"${pattern}"`);
    }
  });
});
