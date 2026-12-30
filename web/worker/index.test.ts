import { describe, expect, it } from "vite-plus/test";
import worker from "./index";

const FILES: Record<string, string> = {
  "/": "the app",
  "/assets/index-abc.js": "export {}",
};

/** The assets binding with `not_found_handling: "none"`: a path without a file is a 404. */
const ASSETS = {
  fetch: async (input: Request) => {
    const body = FILES[new URL(input.url).pathname];
    return new Response(body ?? null, { status: body === undefined ? 404 : 200 });
  },
};

async function get(path: string): Promise<Response> {
  return worker.fetch(
    new Request(`https://disblock.org${path}`) as Parameters<typeof worker.fetch>[0],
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
