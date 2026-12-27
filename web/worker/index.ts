/**
 * Serves the web app and forwards /api to the Rust server on Fly.io, so the
 * browser sees a single origin: session cookies stay first-party and no CORS
 * is needed. Discord's outgoing interaction webhooks (/interactions/:botId)
 * are forwarded too, so the endpoint URL bots register lives on this origin,
 * and so are the OAuth discovery documents (/.well-known/oauth-*) and the MCP server.
 * Incoming webhooks (/webhooks/:botId/:name) are deliberately not: bot programs
 * write their responses, so they are served from WEBHOOK_URL, another host.
 *
 * It also serves assistants: each public page as Markdown when they ask for it, and the
 * site's search.
 *
 * With the `ORIGIN_SECRET` secret set (`wrangler secret put ORIGIN_SECRET`),
 * it also tells the server the browser's IP, for per-client rate limits.
 */

import { isPagePath, markdownPath, pageOfMarkdown, prefersMarkdown } from "./markdown.ts";
import { isBlockedProbePath, isFileOnlyPath, isProxiedPath } from "./paths.ts";
import { SEARCH_PATH, answerSearch } from "./search.ts";

declare global {
  interface Env {
    ORIGIN_SECRET?: string;
  }
}
/**
 * Completes the headers of what the assets answer:
 *
 * - They serve text files without a charset, so a browser reads `llms.txt` as Windows-1252
 *   and garbles every "—", "€" and "…". They are UTF-8, and text only.
 * - The address of a page has two versions, HTML and Markdown: caches keep them apart, and
 *   search engines keep the page's own address for a Markdown file.
 */
function withTextHeaders(response: Response, url: URL): Response {
  const type = response.headers.get("content-type") ?? "";
  const isText = /^text\/(?:plain|markdown)\b/i.test(type);
  if (!isText && !isPagePath(url.pathname)) {
    return response;
  }
  const declared = new Response(response.body, response);
  if (isText) {
    if (!/charset=/i.test(type)) {
      declared.headers.set("content-type", `${type}; charset=utf-8`);
    }
    declared.headers.set("x-content-type-options", "nosniff");
  }
  if (isPagePath(url.pathname)) {
    declared.headers.append("vary", "Accept");
  }
  const page = pageOfMarkdown(url.pathname);
  if (page && response.ok) {
    declared.headers.append("link", `<${url.origin}${page}>; rel="canonical"`);
  }
  return declared;
}

/** The page's Markdown, for a request that prefers it and a page that has it. */
async function markdownPage(request: Request, url: URL, assets: Fetcher): Promise<Response | null> {
  if (
    (request.method !== "GET" && request.method !== "HEAD") ||
    !isPagePath(url.pathname) ||
    !prefersMarkdown(request.headers.get("accept"))
  ) {
    return null;
  }
  const file = new URL(markdownPath(url.pathname), url);
  const response = await assets.fetch(new Request(file, request));
  if (!response.ok && response.status !== 304) {
    return null;
  }
  const page = withTextHeaders(response, file);
  const negotiated = new Response(page.body, page);
  negotiated.headers.append("vary", "Accept");
  return negotiated;
}

/**
 * The file at the request's path, or index.html for a client-side route such as /bots/:id.
 * A missing file stays a 404: browsers would keep the HTML sent in place of a build file for a
 * year, and assistants would take it for the document they look for.
 */
async function assetOrApp(request: Request, url: URL, assets: Fetcher): Promise<Response> {
  const asset = await assets.fetch(request);
  if (asset.status !== 404) {
    return asset;
  }
  if (isFileOnlyPath(url.pathname)) {
    return notFoundResponse();
  }
  return assets.fetch(new Request(new URL("/", url), request));
}

function notFoundResponse(): Response {
  return new Response(null, {
    status: 404,
    headers: {
      "cache-control": "no-store",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
    },
  });
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (!isProxiedPath(url.pathname)) {
      if (isBlockedProbePath(url.pathname)) {
        return notFoundResponse();
      }
      if (url.pathname === SEARCH_PATH) {
        return answerSearch(request, url, env.ASSETS);
      }
      const markdown = await markdownPage(request, url, env.ASSETS);
      return markdown ?? withTextHeaders(await assetOrApp(request, url, env.ASSETS), url);
    }

    const headers = new Headers(request.headers);
    headers.delete("host");
    // Never let a browser choose these: only the Worker vouches for an IP.
    headers.delete("x-disblock-origin-secret");
    headers.delete("x-disblock-client-ip");
    const clientIp = request.headers.get("cf-connecting-ip");
    if (env.ORIGIN_SECRET && clientIp) {
      headers.set("x-disblock-origin-secret", env.ORIGIN_SECRET);
      headers.set("x-disblock-client-ip", clientIp);
    }
    headers.set("x-forwarded-host", url.host);
    headers.set("x-forwarded-proto", url.protocol.replace(":", ""));

    return fetch(new URL(url.pathname + url.search, env.API_ORIGIN), {
      method: request.method,
      headers,
      // Cloudflare rejects a body on GET and HEAD before it reaches Fly.
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      // OAuth redirects and their cookies must reach the browser untouched.
      redirect: "manual",
    });
  },
} satisfies ExportedHandler<Env>;
