import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { siteTools } from "./siteTools.ts";

const fetched = vi.fn<(address: URL) => Promise<Response>>();

function call(name: string, input: Record<string, unknown>, locale: "en" | "fr" = "en") {
  const tool = siteTools(locale).find((candidate) => candidate.name === name);
  if (!tool) {
    throw new Error(`No tool ${name}`);
  }
  return tool.execute(input, undefined);
}

beforeEach(() => {
  vi.stubGlobal("window", { location: { origin: "https://disblock.org" } });
  vi.stubGlobal("fetch", fetched);
  fetched.mockImplementation(
    async () =>
      new Response("# Found", { headers: { "content-type": "text/markdown; charset=utf-8" } }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetched.mockReset();
});

describe("the public pages' tools", () => {
  it("have names a browser accepts", () => {
    for (const { name } of siteTools("en")) {
      expect(name).toMatch(/^[a-z_]{1,30}$/);
    }
  });

  it("search in the page's language", async () => {
    await expect(call("search_disblock", { query: "menu & rôle" }, "fr")).resolves.toEqual({
      markdown: "# Found",
    });
    const address = fetched.mock.calls[0][0];
    expect(address.pathname).toBe("/.well-known/search");
    expect(address.searchParams.get("q")).toBe("menu & rôle");
    expect(address.searchParams.get("lang")).toBe("fr");
  });

  it("read a page of the site, and none elsewhere", async () => {
    await call("read_disblock_page", { path: "https://disblock.org/pricing/" });
    expect(fetched.mock.calls[0][0].href).toBe("https://disblock.org/pricing/");
    await expect(call("read_disblock_page", { path: "https://example.com/" })).rejects.toThrow(
      "Only pages of this site",
    );
    expect(fetched).toHaveBeenCalledOnce();
  });

  it("tell the assistant when a page has no Markdown", async () => {
    fetched.mockImplementation(
      async () => new Response("<html>", { headers: { "content-type": "text/html" } }),
    );
    await expect(call("read_disblock_page", { path: "/bots" })).rejects.toThrow("search_disblock");
    await expect(call("search_disblock", {})).rejects.toThrow("Send query as text.");
  });
});
