import { describe, expect, it } from "vite-plus/test";
import { isBlockedProbePath, isFileOnlyPath, isProxiedPath } from "./paths";

describe("static probe paths", () => {
  it.each([
    "/.env",
    "/.%65nv",
    "/config/.env.production",
    "/%2egit/config",
    "/.git/config",
    "/.vscode/sftp.json",
    "/wp-login.php",
    "/xmlrpc.php",
    "/actuator/env",
    "/debug/default/view",
    "/secrets.json",
    "/docker-compose.yml",
  ])("rejects %s before the SPA fallback", (path) => {
    expect(isBlockedProbePath(path)).toBe(true);
  });

  it.each(["/.well-known/security.txt", "/docs/security", "/robots.txt", "/pricing"])(
    "keeps the legitimate static path %s",
    (path) => {
      expect(isBlockedProbePath(path)).toBe(false);
    },
  );
});

describe("proxied paths", () => {
  it.each([
    "/api",
    "/api/health",
    "/interactions",
    "/interactions/123",
    "/.well-known/oauth-authorization-server",
    "/.well-known/oauth-protected-resource/api/v1",
    "/.well-known/oauth-protected-resource/mcp",
    "/.well-known/oauth-protected-resource",
    "/mcp",
    "/mcp/server-card",
  ])("sends %s to the API origin", (path) => {
    expect(isProxiedPath(path)).toBe(true);
  });

  it("does not capture an ordinary static path", () => {
    expect(isProxiedPath("/docs/security")).toBe(false);
    expect(isProxiedPath("/oauth/authorize")).toBe(false);
    expect(isProxiedPath("/mcp-guide")).toBe(false);
    expect(isProxiedPath("/.well-known/security.txt")).toBe(false);
  });
});

describe("paths that only name files", () => {
  it.each(["/assets/index-abc.js", "/.well-known/agent-card.json", "/pricing.md"])(
    "never answers %s with the app",
    (path) => {
      expect(isFileOnlyPath(path)).toBe(true);
    },
  );

  it.each(["/", "/bots/123/blocks", "/account/api"])("leaves %s to the app", (path) => {
    expect(isFileOnlyPath(path)).toBe(false);
  });
});
