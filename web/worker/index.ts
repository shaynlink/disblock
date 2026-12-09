/**
 * Serves the web app and forwards /api to the Rust server on Fly.io, so the
 * browser sees a single origin: session cookies stay first-party and no CORS
 * is needed. Discord's outgoing interaction webhooks (/interactions/:botId)
 * are forwarded too, so the endpoint URL bots register lives on this origin.
 * Incoming webhooks (/webhooks/:botId/:name) are deliberately not: bot programs
 * write their responses, so they are served from WEBHOOK_URL, another host.
 *
 * With the `ORIGIN_SECRET` secret set (`wrangler secret put ORIGIN_SECRET`),
 * it also tells the server the browser's IP, for per-client rate limits.
 */

declare global {
  interface Env {
    ORIGIN_SECRET?: string;
  }
}
/** Paths served by the Rust server rather than the static web app. */
const PROXIED_PREFIXES = ["/api/", "/interactions/"];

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

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (!PROXIED_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
      return withTextCharset(await env.ASSETS.fetch(request));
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
      body: request.body,
      // OAuth redirects and their cookies must reach the browser untouched.
      redirect: "manual",
    });
  },
} satisfies ExportedHandler<Env>;
