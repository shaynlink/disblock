/**
 * Serves the web app and forwards /api to the Rust server on Fly.io, so the
 * browser sees a single origin: session cookies stay first-party and no CORS
 * is needed. Discord's outgoing interaction webhooks (/interactions/:botId)
 * are forwarded too, so the endpoint URL bots register lives on this origin,
 * and so are the OAuth discovery documents (/.well-known/oauth-*) and the MCP server.
 * Incoming webhooks (/webhooks/:botId/:name) are deliberately not: bot programs
 * write their responses, so they are served from WEBHOOK_URL, another host.
 *
 * It sends HTTP to HTTPS, and answers an address that names nothing with a 404.
 *
 * It also serves assistants: each public page as Markdown when they ask for it, and the
 * site's search.
 *
 * With the `ORIGIN_SECRET` secret set (`wrangler secret put ORIGIN_SECRET`),
 * it also tells the server the browser's IP, for per-client rate limits.
 */

import { CHANGELOG_FEEDS, WEBSUB_HUB } from "../src/data/changelogFeed.ts";
import { isPagePath, markdownPath, pageOfMarkdown, prefersMarkdown } from "./markdown.ts";
import {
  docsIndexTarget,
  isAppPath,
  isBlockedProbePath,
  isFileOnlyPath,
  isProxiedPath,
  keepsOpener,
} from "./paths.ts";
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
  if (
    (response.ok || response.status === 304) &&
    Object.values(CHANGELOG_FEEDS).includes(url.pathname)
  ) {
    const rss = new Response(response.body, response);
    rss.headers.set("content-type", "application/rss+xml; charset=utf-8");
    rss.headers.set("cache-control", "public, no-cache, must-revalidate");
    rss.headers.set(
      "link",
      `<${url.origin}${url.pathname}>; rel="self", <${WEBSUB_HUB}>; rel="hub"`,
    );
    return rss;
  }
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

/** Leaves out the header that cuts a popup from the application that opened it. */
function withOpener(response: Response, url: URL): Response {
  if (!keepsOpener(url)) {
    return response;
  }
  const opened = new Response(response.body, response);
  opened.headers.delete("cross-origin-opener-policy");
  return opened;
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

/** The addresses of a machine's own servers, such as `wrangler dev`: they have no HTTPS. */
const LOCAL_HOSTNAME = /^(?:localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/;

/**
 * The HTTPS address of a request made over HTTP, or null. Both answered alike, so search
 * engines found every page twice. A request with a body keeps its method through a 308.
 */
function httpsRedirect(request: Request, url: URL): Response | null {
  if (url.protocol !== "http:" || LOCAL_HOSTNAME.test(url.hostname)) {
    return null;
  }
  const secure = new URL(url);
  secure.protocol = "https:";
  const isRead = request.method === "GET" || request.method === "HEAD";
  return Response.redirect(secure.href, isRead ? 301 : 308);
}

/**
 * The file at the request's path, index.html for a client-side route such as /bots/:id, or a
 * 404 for a path that names nothing: with the app and a 200 there, search engines would index
 * every mistyped address as a copy of the home page.
 */
async function assetOrApp(request: Request, url: URL, assets: Fetcher): Promise<Response> {
  const asset = await assets.fetch(request);
  if (asset.status === 307 && isPagePath(url.pathname)) {
    // The path of a page without its final slash. It never moves back: a permanent redirect
    // has search engines keep the page's own address, where a temporary one keeps both.
    return new Response(null, { status: 301, headers: asset.headers });
  }
  if (asset.status !== 404) {
    return asset;
  }
  if (isFileOnlyPath(url.pathname)) {
    return notFoundResponse();
  }
  if (isAppPath(url.pathname)) {
    const app = await assets.fetch(new Request(new URL("/", url), request));
    // The document is the home page's, canonical link included, until the app draws the view.
    const view = new Response(app.body, app);
    view.headers.set("x-robots-tag", "noindex");
    return view;
  }
  return notFoundPage(request, url, assets);
}

/** The page that says an address names nothing, in the language of the address. */
async function notFoundPage(request: Request, url: URL, assets: Fetcher): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return notFoundResponse();
  }
  const file = /^\/fr(?:\/|$)/.test(url.pathname) ? "/fr/404" : "/404";
  const page = await assets.fetch(new URL(file, url));
  if (!page.ok) {
    return notFoundResponse();
  }
  const answer = new Response(request.method === "HEAD" ? null : page.body, {
    status: 404,
    headers: page.headers,
  });
  answer.headers.set("cache-control", "no-store");
  answer.headers.delete("etag");
  return answer;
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
    const secure = httpsRedirect(request, url);
    if (secure) {
      return secure;
    }
    if (!isProxiedPath(url.pathname)) {
      if (isBlockedProbePath(url.pathname)) {
        return notFoundResponse();
      }
      if (url.pathname === SEARCH_PATH) {
        return answerSearch(request, url, env.ASSETS);
      }
      const docs = docsIndexTarget(url.pathname);
      if (docs) {
        return Response.redirect(new URL(docs, url).href, 301);
      }
      const markdown = await markdownPage(request, url, env.ASSETS);
      const answer = markdown ?? withTextHeaders(await assetOrApp(request, url, env.ASSETS), url);
      return withOpener(answer, url);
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
