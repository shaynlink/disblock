/**
 * The security headers of every page and asset, which the build adds to `dist/_headers`
 * (Cloudflare Workers Static Assets). The Content-Security-Policy allows the inline app
 * loader by its hash, and the analytics, error-tracking and image storage origins the build
 * is configured with.
 */
export interface SecurityHeaderSources {
  /** The source of the inline script every page starts the app with. */
  appLoaderScript: string;
  /** `VITE_POSTHOG_HOST`, when analytics are built in. */
  posthogHost?: string;
  /** `VITE_SENTRY_DSN`, when error tracking is built in. */
  sentryDsn?: string;
  /** `VITE_R2_ENDPOINT`, when the Cloud is open: browsers upload images to it. */
  storageEndpoint?: string;
}

/** Blockly's sprites, cursors and sounds. */
const BLOCKLY_MEDIA = "https://static.blockly.com";

/** `'sha256-…'`: the CSP source that allows exactly this inline script. */
export async function scriptHash(source: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
  return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
}

/**
 * Where PostHog is reached: its API host and, for PostHog Cloud, the matching assets
 * host it loads its configuration and extensions from.
 */
export function posthogOrigins(host: string): string[] {
  const url = new URL(host);
  const cloud = /^(eu|us)\.i\.posthog\.com$/.exec(url.hostname);
  return cloud ? [url.origin, `https://${cloud[1]}-assets.i.posthog.com`] : [url.origin];
}

/** Where Sentry receives events: the DSN's host. */
export function sentryOrigin(dsn: string): string {
  return new URL(dsn).origin;
}

export async function contentSecurityPolicy(sources: SecurityHeaderSources): Promise<string> {
  const posthog = sources.posthogHost ? posthogOrigins(sources.posthogHost) : [];
  const sentry = sources.sentryDsn ? [sentryOrigin(sources.sentryDsn)] : [];
  const storage = sources.storageEndpoint ? [new URL(sources.storageEndpoint).origin] : [];
  const directives: Array<[string, string[]]> = [
    ["default-src", ["'self'"]],
    [
      "script-src",
      ["'self'", await scriptHash(sources.appLoaderScript), "'wasm-unsafe-eval'", ...posthog],
    ],
    // Blockly and React set inline styles.
    ["style-src", ["'self'", "'unsafe-inline'"]],
    // Embed previews show images from any URL an owner types.
    ["img-src", ["'self'", "data:", "blob:", "https:"]],
    ["font-src", ["'self'", "data:"]],
    ["media-src", ["'self'", BLOCKLY_MEDIA]],
    ["connect-src", ["'self'", BLOCKLY_MEDIA, ...posthog, ...sentry, ...storage]],
    // The local store's worker, and Sentry Replay's compression worker.
    ["worker-src", ["'self'", "blob:"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(" ")}`).join("; ");
}

/** The `_headers` rule for every path. */
export async function securityHeadersRule(sources: SecurityHeaderSources): Promise<string> {
  return [
    "# Security headers of every response, written by the build (src/seo/securityHeaders.ts).",
    "/*",
    `  Content-Security-Policy: ${await contentSecurityPolicy(sources)}`,
    "  Strict-Transport-Security: max-age=31536000; includeSubDomains",
    "  X-Content-Type-Options: nosniff",
    "  X-Frame-Options: DENY",
    // The worker leaves it out where an application may wait for its popup (`keepsOpener`).
    "  Cross-Origin-Opener-Policy: same-origin",
    "  Referrer-Policy: strict-origin-when-cross-origin",
    "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "",
  ].join("\n");
}
