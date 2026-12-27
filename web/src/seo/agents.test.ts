import { describe, expect, it } from "vite-plus/test";
import headers from "../../public/_headers?raw";
import {
  agentSkillsIndex,
  aiCatalog,
  apiCatalog,
  authMd,
  type SkillFile,
  skillPath,
} from "./agents.ts";
import { seoHead } from "./build.ts";

const SITE = "https://disblock.org";

const SKILLS: SkillFile[] = Object.entries(
  import.meta.glob<string>("../../../plugins/disblock/skills/*/SKILL.md", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
).map(([file, source]) => ({ name: file.split("/").at(-2) ?? "", source }));

describe("documents for assistants", () => {
  it("catalogs the API and the MCP server", () => {
    const { linkset } = JSON.parse(apiCatalog(SITE)) as {
      linkset: Array<{ anchor: string; "service-doc": unknown[] }>;
    };
    expect(linkset.map(({ anchor }) => anchor)).toEqual([`${SITE}/api/v1`, `${SITE}/mcp`]);
    for (const entry of linkset) {
      expect(entry["service-doc"]).not.toHaveLength(0);
    }
  });

  it("names each resource as registries want it", () => {
    const { entries } = JSON.parse(aiCatalog(SITE)) as {
      entries: Array<{ identifier: string; url: string; representativeQueries: string[] }>;
    };
    expect(entries.map(({ url }) => url)).toContain(`${SITE}/mcp/server-card`);
    for (const { identifier, representativeQueries } of entries) {
      expect(identifier).toMatch(/^urn:air:disblock\.org:[a-z/-]+:[a-z]+$/);
      expect(representativeQueries.length).toBeGreaterThanOrEqual(2);
      expect(representativeQueries.length).toBeLessThanOrEqual(5);
    }
  });

  it("publishes the plugin's skills with their digest", async () => {
    const { skills } = JSON.parse(await agentSkillsIndex(SITE, SKILLS)) as {
      skills: Array<Record<"name" | "description" | "url" | "digest", string>>;
    };
    expect(skills.map(({ name }) => name)).toEqual([
      "change-bot",
      "check-program-in-ci",
      "fix-bot",
    ]);
    for (const { name, description, url, digest } of skills) {
      expect(description).toMatch(/ Use when /);
      expect(url).toBe(`${SITE}/${skillPath(name)}`);
      expect(digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    }
    await expect(agentSkillsIndex(SITE, [{ name: "broken", source: "name: x" }])).rejects.toThrow(
      "The skill broken has no name",
    );
  });

  it("explains access with addresses of the site", () => {
    const text = authMd(SITE);
    expect(text).toMatch(/^# .*auth\.md$/m);
    expect(text).toContain(`${SITE}/api/oauth/register`);
    expect(text).toContain("`deploy:production`");
  });

  it("are named by both home pages, as HTML and as Markdown", () => {
    const links = [...headers.matchAll(/^ {2}Link: (.+)$/gm)].map(([, value]) => value);
    expect(links).toHaveLength(4);
    expect(new Set(links).size).toBe(1);
  });

  it("tells about the search in every page's head", () => {
    expect(seoHead(SITE, "fr", "pricing")).toContain(
      '<meta name="agent:endpoint" content="https://disblock.org/.well-known/search?q={query}&amp;lang=fr" />',
    );
  });
});
