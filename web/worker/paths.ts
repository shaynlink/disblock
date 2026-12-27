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
    // The MCP server assistants connect to.
    pathname === "/mcp" ||
    OAUTH_DISCOVERY.test(pathname)
  );
}

/**
 * The files the build names after their content. A path the assets do not have is a file of
 * another build, asked for by a tab opened before a deploy.
 */
export function isBuildFilePath(pathname: string): boolean {
  return pathname.startsWith("/assets/");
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
