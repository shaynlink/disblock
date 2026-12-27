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
  "/index.md": { type: "text/markdown", body: "# Home" },
  "/pricing/": { type: "text/html", body: "<h1>Pricing</h1>" },
  "/pricing/index.md": { type: "text/markdown", body: "# Pricing" },
  "/llms.txt": { type: "text/plain", body: "# Disblock" },
  "/assets/index-abc.js": { type: "text/javascript", body: "export {}" },
  "/search/en.json": { type: "application/json", body: JSON.stringify(PAGES) },
};

/** The assets binding with `not_found_handling: "none"`: a path without a file is a 404. */
const ASSETS = {
  fetch: async (input: Request | URL) => {
    const file = FILES[new URL(input instanceof URL ? input : input.url).pathname];
    return file
      ? new Response(file.body, { headers: { "content-type": file.type } })
      : new Response(null, { status: 404 });
  },
};

async function get(path: string, headers: Record<string, string> = {}): Promise<Response> {
  return worker.fetch(
    new Request(`https://disblock.org${path}`, { headers }) as Parameters<typeof worker.fetch>[0],
    { ASSETS, API_ORIGIN: "https://api.test" } as unknown as Env,
  );
}

describe("paths without a file", () => {
  it("answers a client-side route with the app", async () => {
    const response = await get("/bots/123/blocks");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("the app");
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
