import { localeOfSegment } from "../src/i18n/locales.ts";

/**
 * Paths that are only requested by scanners looking for exposed source,
 * credentials, or framework diagnostics. Do not let the SPA fallback turn
 * those misses into a successful HTML response.
 */
const BLOCKED_PROBE_PATHS: readonly RegExp[] = [
  /(?:^|\/)\.env(?:$|[./])/i,
  /(?:^|\/)\.(?:git|svn|hg|bzr)(?:$|\/)/i,
  /(?:^|\/)\.vscode(?:$|\/)/i,
  /^\/(?:wp-(?:admin|includes)(?:\/|$)|wp-login\.php$|xmlrpc\.php$|phpinfo(?:\.php|\.html)?$|info\.php$|actuator(?:\/|$)|debug(?:\/|$)|server-status(?:\/|$))/i,
  /^\/(?:config|secrets|env-config)\.(?:json|js)$/i,
  /^\/(?:docker-compose|database|backup|dump|db)\.(?:ya?ml|sql)$/i,
];

/** OAuth discovery documents, which the API writes for the origin it is served from. */
const OAUTH_DISCOVERY =
  /^\/\.well-known\/oauth-(?:authorization-server|protected-resource)(?:\/|$)/;

export function isProxiedPath(pathname: string): boolean {
  return (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/interactions" ||
    pathname.startsWith("/interactions/") ||
    // The MCP server assistants connect to, and the card that presents it.
    pathname === "/mcp" ||
    pathname === "/mcp/server-card" ||
    OAUTH_DISCOVERY.test(pathname)
  );
}

/**
 * Paths that only name files, never a view of the app: a missing one is a 404. Under
 * `/assets/`, it is a file of another build, asked for by a tab opened before a deploy. Under
 * `/.well-known/` and among Markdown files, it is a document Disblock does not have.
 */
export function isFileOnlyPath(pathname: string): boolean {
  return /^\/(?:assets|\.well-known)\//.test(pathname) || pathname.endsWith(".md");
}

/**
 * The app's own views, which the router draws in the browser: no file holds them. Every other
 * path without a file names nothing. `workerRoutes.test.ts` checks them against the routes.
 */
export function isAppPath(pathname: string): boolean {
  return /^\/(?:account|cloud|bots\/[^/]+|oauth\/authorize)(?:\/|$)/.test(pathname);
}

/** The first segment of a path when it names a language, such as `/fr`; empty for English. */
export function localePrefix(pathname: string): string {
  const segment = pathname.split("/")[1] ?? "";
  return localeOfSegment(segment) ? `/${segment}` : "";
}

/**
 * Pages an application may open in a popup it waits for: the request for access, and "/" as
 * sign-in returns to it, on its way back to that request. `Cross-Origin-Opener-Policy` would
 * cut the popup from the application, which would take it for closed.
 */
export function keepsOpener(url: URL): boolean {
  return (
    /^\/oauth\/authorize(?:\/|$)/.test(url.pathname) ||
    (url.pathname === "/" && url.searchParams.has("signed_in"))
  );
}

/** Where the documentation opens: `/docs` has no page of its own. */
export function docsIndexTarget(pathname: string): string | null {
  const prefix = localePrefix(pathname);
  return /^\/docs\/?$/.test(pathname.slice(prefix.length))
    ? `${prefix}/docs/getting-started/`
    : null;
}

export function isBlockedProbePath(pathname: string): boolean {
  let decodedPath = pathname;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    // Keep malformed encodings as-is; they cannot name a valid asset path.
  }
  return BLOCKED_PROBE_PATHS.some((pattern) => pattern.test(decodedPath));
}
