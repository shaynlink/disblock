/**
 * Serves the web app and forwards /api to the Rust server on Fly.io, so the
 * browser sees a single origin: session cookies stay first-party and no CORS
 * is needed. Discord's outgoing interaction webhooks (/interactions/:botId)
 * are forwarded too, so the endpoint URL bots register lives on this origin,
 * and so are the OAuth discovery documents (/.well-known/oauth-*).
 * Incoming webhooks (/webhooks/:botId/:name) are deliberately not: bot programs
 * write their responses, so they are served from WEBHOOK_URL, another host.
 *
 * With the `ORIGIN_SECRET` secret set (`wrangler secret put ORIGIN_SECRET`),
 * it also tells the server the browser's IP, for per-client rate limits.
 */

import { isBlockedProbePath, isBuildFilePath, isProxiedPath } from "./paths";

declare global {
  interface Env {
    ORIGIN_SECRET?: string;
  }
}
/**
 * Static assets answer `.txt` files as `text/plain` without a charset, so a browser
 * reads `llms.txt` as Windows-1252 and garbles every "—", "€" and "…". These files
 * go through the Worker (`run_worker_first`) to say they are UTF-8, and that they
 * are text only: the security headers of `_headers` cover what assets serve directly.
 */
async function withTextCharset(response: Response): Promise<Response> {
  const type = response.headers.get("content-type");
  if (!type?.startsWith("text/plain")) {
    return response;
  }
  const declared = new Response(response.body, response);
  if (!/charset=/i.test(type)) {
    declared.headers.set("content-type", "text/plain; charset=utf-8");
  }
  declared.headers.set("x-content-type-options", "nosniff");
  return declared;
}

/**
 * The file at the request's path, or index.html for a client-side route such as /bots/:id.
 * A missing build file stays a 404: `_headers` would have browsers keep the HTML sent in its
 * place for a year.
 */
async function assetOrApp(request: Request, url: URL, assets: Fetcher): Promise<Response> {
  const asset = await assets.fetch(request);
  if (asset.status !== 404) {
    return asset;
  }
  if (isBuildFilePath(url.pathname)) {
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
      return withTextCharset(await assetOrApp(request, url, env.ASSETS));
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
