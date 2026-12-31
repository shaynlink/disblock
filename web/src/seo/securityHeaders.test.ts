import { describe, expect, it } from "vite-plus/test";
import {
  contentSecurityPolicy,
  posthogOrigins,
  scriptHash,
  securityHeadersRule,
  sentryOrigin,
} from "./securityHeaders.ts";

describe("security headers", () => {
  it("hashes the inline script the way browsers do", async () => {
    // printf %s "alert('Hello, world.');" | openssl sha256 -binary | base64, from the
    // CSP specification's example.
    expect(await scriptHash("alert('Hello, world.');")).toBe(
      "'sha256-qznLcsROx4GACP2dm0UCKCzCG+HiZ1guq6ZZDob/Tng='",
    );
  });

  it("allows only the configured analytics and error-tracking origins", async () => {
    const policy = await contentSecurityPolicy({
      appLoaderScript: "start();",
      posthogHost: "https://eu.i.posthog.com/",
      sentryDsn: "https://key@o12.ingest.de.sentry.io/34",
      storageEndpoint: "https://account.r2.cloudflarestorage.com/",
    });
    expect(policy).toContain(
      `script-src 'self' ${await scriptHash("start();")} 'wasm-unsafe-eval'`,
    );
    expect(policy).toContain("https://eu-assets.i.posthog.com");
    expect(policy).toMatch(/connect-src [^;]*https:\/\/o12\.ingest\.de\.sentry\.io/);
    expect(policy).toMatch(/connect-src [^;]*https:\/\/account\.r2\.cloudflarestorage\.com(;| )/);
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toContain("'unsafe-inline' 'wasm");
    expect(policy).not.toMatch(/script-src[^;]*'unsafe-inline'/);

    const bare = await contentSecurityPolicy({ appLoaderScript: "start();" });
    expect(bare).not.toContain("posthog");
    expect(bare).not.toContain("sentry");
    expect(bare).not.toContain("r2.");
  });

  it("derives PostHog's assets host for PostHog Cloud only", () => {
    expect(posthogOrigins("https://us.i.posthog.com")).toEqual([
      "https://us.i.posthog.com",
      "https://us-assets.i.posthog.com",
    ]);
    expect(posthogOrigins("https://analytics.example.com/ingest")).toEqual([
      "https://analytics.example.com",
    ]);
    expect(sentryOrigin("https://key@o1.ingest.sentry.io/2")).toBe("https://o1.ingest.sentry.io");
  });

  it("writes one rule for every path", async () => {
    const rule = await securityHeadersRule({ appLoaderScript: "start();" });
    expect(rule.split("\n")[1]).toBe("/*");
    expect(rule).toContain("  X-Content-Type-Options: nosniff");
    expect(rule).toContain("  Strict-Transport-Security: max-age=31536000; includeSubDomains");
    expect(rule).toContain("  Cross-Origin-Opener-Policy: same-origin");
  });
});
