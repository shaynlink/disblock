import { describe, expect, it } from "vite-plus/test";
import worker from "./index";

const PAGES = [
  {
    path: "/docs/triggers/",
    title: "Triggers",
    sections: [
      { heading: null, text: "Every stack starts with a trigger." },
      { heading: "Slash commands", text: `Members run them. ${"More words. ".repeat(100)}` },
    ],
  },
];

const FILES: Record<string, { type: string; body: string }> = {
  "/": { type: "text/html", body: "the app" },
  "/blog/changelog/rss.xml": { type: "application/xml", body: "<rss/>" },
  "/fr/blog/changelog/rss.xml": { type: "application/xml", body: "<rss/>" },
  "/index.md": { type: "text/markdown", body: "# Home" },
  "/pricing/": { type: "text/html", body: "<h1>Pricing</h1>" },
  "/pricing/index.md": { type: "text/markdown", body: "# Pricing" },
  "/llms.txt": { type: "text/plain", body: "# Disblock" },
  "/404": { type: "text/html", body: "not found" },
  "/fr/404": { type: "text/html", body: "introuvable" },
  "/assets/index-abc.js": { type: "text/javascript", body: "export {}" },
  "/search/en.json": { type: "application/json", body: JSON.stringify(PAGES) },
};

/** The assets binding with `not_found_handling: "none"`: a path without a file is a 404. */
const ASSETS = {
  fetch: async (input: Request | URL) => {
    const { pathname } = new URL(input instanceof URL ? input : input.url);
    const file = FILES[pathname];
    if (!file && FILES[`${pathname}/`]) {
      return new Response(null, { status: 307, headers: { location: `${pathname}/` } });
    }
    return file
      ? new Response(file.body, {
          headers: { "content-type": file.type, "cross-origin-opener-policy": "same-origin" },
        })
      : new Response(null, { status: 404 });
  },
};

async function get(
  path: string,
  headers: Record<string, string> = {},
  { origin = "https://disblock.org", method = "GET" } = {},
): Promise<Response> {
  return worker.fetch(
    new Request(`${origin}${path}`, { headers, method }) as Parameters<typeof worker.fetch>[0],
    { ASSETS, API_ORIGIN: "https://api.test" } as unknown as Env,
  );
}

it.each(["/blog/changelog/rss.xml", "/fr/blog/changelog/rss.xml"])(
  "revalidates %s and advertises the canonical subscription",
  async (path) => {
    const response = await get(path + "?check=abc", { accept: "text/markdown" });
    expect(response.headers.get("content-type")).toBe("application/rss+xml; charset=utf-8");
    expect(response.headers.get("cache-control")).toContain("no-cache");
    expect(response.headers.get("link")).toBe(
      `<https://disblock.org${path}>; rel="self", <https://pubsubhubbub.appspot.com/>; rel="hub"`,
    );
    expect(await response.text()).toBe("<rss/>");
  },
);

describe("paths without a file", () => {
  it("answers a client-side route with the app", async () => {
    const response = await get("/bots/123/blocks");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("the app");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
  });

  it.each([
    ["/nope", "not found"],
    ["/blog/nope/", "not found"],
    ["/fr/nope/", "introuvable"],
    ["/bots", "not found"],
  ])("answers %s, which names nothing, with a 404 and its page", async (path, body) => {
    const response = await get(path);
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe(body);
    expect(await (await get(path, {}, { method: "HEAD" })).text()).toBe("");
  });

  it("answers a file of a previous build with a 404 no one keeps", async () => {
    const response = await get("/assets/LegalPage-CyUOgXgL.js");
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("");
  });

  it("serves the files it has", async () => {
    expect(await (await get("/assets/index-abc.js")).text()).toBe("export {}");
  });
});

describe("the popup of an application", () => {
  it.each(["/oauth/authorize?client_id=a", "/?signed_in=1"])("stays linked on %s", async (path) => {
    const response = await get(path);
    expect(response.status).toBe(200);
    expect(response.headers.has("cross-origin-opener-policy")).toBe(false);
  });

  it.each(["/", "/pricing/", "/bots/123"])("is cut off on %s", async (path) => {
    expect((await get(path)).headers.get("cross-origin-opener-policy")).toBe("same-origin");
  });
});

describe("the one address of a page", () => {
  it("sends HTTP to HTTPS, and keeps the method of a request with a body", async () => {
    const origin = "http://disblock.org";
    const page = await get("/pricing/?plan=pro", {}, { origin });
    expect(page.status).toBe(301);
    expect(page.headers.get("location")).toBe("https://disblock.org/pricing/?plan=pro");
    const call = await get("/interactions/1", {}, { origin, method: "POST" });
    expect(call.status).toBe(308);
  });

  it("leaves a local server on HTTP", async () => {
    expect((await get("/pricing/", {}, { origin: "http://localhost:8787" })).status).toBe(200);
  });

  it("moves a path without its final slash for good", async () => {
    const response = await get("/pricing");
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("/pricing/");
  });

  it("opens the documentation on its first guide", async () => {
    for (const [path, target] of [
      ["/docs", "/docs/getting-started/"],
      ["/fr/docs/", "/fr/docs/getting-started/"],
    ]) {
      const response = await get(path!);
      expect(response.status).toBe(301);
      expect(response.headers.get("location")).toBe(`https://disblock.org${target}`);
    }
  });
});

describe("pages as Markdown", () => {
  const MARKDOWN = "text/markdown; charset=utf-8";

  it("answers with the page's Markdown when it is asked for", async () => {
    for (const path of ["/pricing/", "/pricing"]) {
      const response = await get(path, { accept: "text/markdown" });
      expect(await response.text()).toBe("# Pricing");
      expect(response.headers.get("content-type")).toBe(MARKDOWN);
      expect(response.headers.get("vary")).toBe("Accept");
      expect(response.headers.get("link")).toBe('<https://disblock.org/pricing/>; rel="canonical"');
    }
    expect(await (await get("/", { accept: "text/markdown" })).text()).toBe("# Home");
  });

  it("keeps HTML for browsers, and says that the answer depends on the request", async () => {
    const response = await get("/pricing/", {
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    });
    expect(await response.text()).toBe("<h1>Pricing</h1>");
    expect(response.headers.get("vary")).toBe("Accept");
  });

  it("answers with the app where there is no Markdown", async () => {
    const response = await get("/bots/123/blocks", { accept: "text/markdown" });
    expect(await response.text()).toBe("the app");
  });

  it("names the page a Markdown file belongs to", async () => {
    const response = await get("/pricing/index.md");
    expect(response.headers.get("content-type")).toBe(MARKDOWN);
    expect(response.headers.get("link")).toBe('<https://disblock.org/pricing/>; rel="canonical"');
  });

  it("declares text files as UTF-8, and answers a missing document with a 404", async () => {
    expect((await get("/llms.txt")).headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect((await get("/.well-known/agent-card.json")).status).toBe(404);
  });
});

describe("the search for assistants", () => {
  it("answers with the best passages in Markdown", async () => {
    const response = await get("/.well-known/search?q=slash+commands");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    const text = await response.text();
    expect(text).toMatch(/^# Search results\n\n## Triggers — Slash commands\n/);
    expect(text).toContain("Source: https://disblock.org/docs/triggers/");
    expect(text.length).toBeLessThan(1000);
  });

  it("says so when nothing matches", async () => {
    const text = await (await get("/.well-known/search?q=zzzz")).text();
    expect(text).toContain("https://disblock.org/llms.txt");
  });

  it("refuses a request without words or in another language", async () => {
    expect((await get("/.well-known/search")).status).toBe(400);
    expect((await get("/.well-known/search?q=bot&lang=de")).status).toBe(400);
  });

  it("asks to come back when the index cannot be read", async () => {
    const response = await get("/.well-known/search?q=bot&lang=fr");
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("60");
  });
});
