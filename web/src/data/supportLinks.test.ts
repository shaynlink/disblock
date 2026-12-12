import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { supportLinksFromEnv } from "./supportLinks.ts";

describe("supportLinksFromEnv", () => {
  it("accepts only public HTTPS support links", () => {
    expect(
      supportLinksFromEnv({
        VITE_SUPPORT_DISCORD_URL: " https://discord.gg/disblock ",
        VITE_STATUS_PAGE_URL: "https://status.betterstack.com/disblock",
      }),
    ).toEqual({
      discord: "https://discord.gg/disblock",
      status: "https://status.betterstack.com/disblock",
    });
  });

  it("omits missing, malformed, and non-HTTPS links", () => {
    expect(
      supportLinksFromEnv({
        VITE_SUPPORT_DISCORD_URL: "discord.gg/disblock",
        VITE_STATUS_PAGE_URL: "http://status.example.com",
      }),
    ).toEqual({ discord: null, status: null });
  });
});

async function renderPublicSupportPages(env: Record<string, string | undefined>) {
  vi.resetModules();
  vi.stubEnv("VITE_SUPPORT_DISCORD_URL", env.VITE_SUPPORT_DISCORD_URL ?? "");
  vi.stubEnv("VITE_STATUS_PAGE_URL", env.VITE_STATUS_PAGE_URL ?? "");
  const { renderPublicPageHtml } = await import("../prerender.ts");
  return Promise.all([renderPublicPageHtml("help", "en"), renderPublicPageHtml("pricing", "en")]);
}

describe("public support links", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("renders configured Discord and status URLs in the help center and footer", async () => {
    const discord = "https://discord.gg/disblock";
    const status = "https://status.betterstack.com/disblock";
    const [help, pricing] = await renderPublicSupportPages({
      VITE_SUPPORT_DISCORD_URL: discord,
      VITE_STATUS_PAGE_URL: status,
    });

    expect(help).toContain(`href="${discord}"`);
    expect(help).toContain(`href="${status}"`);
    expect(pricing).toContain(`href="${discord}"`);
    expect(pricing).toContain(`href="${status}"`);
  });

  it("keeps support links out of public pages until both are configured", async () => {
    const [help, pricing] = await renderPublicSupportPages({});

    expect(help).not.toContain("discord.gg/disblock");
    expect(help).not.toContain("status.betterstack.com/disblock");
    expect(pricing).not.toContain("discord.gg/disblock");
    expect(pricing).not.toContain("status.betterstack.com/disblock");
  });
});
