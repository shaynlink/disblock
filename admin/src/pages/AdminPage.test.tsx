// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { adminApi } from "../api.ts";
import { createAdminMockHandler } from "../devMock.ts";
import { ADMIN_COPY, I18nContext } from "../i18n.ts";
import { AdminPage } from "./AdminPage.tsx";
import { AuditPage } from "./AuditPage.tsx";
import { MarketingPage } from "./MarketingPage.tsx";
import { MonitoringPage } from "./MonitoringPage.tsx";
import { UserDossierPage } from "./UserDossierPage.tsx";
import { UsersPage } from "./UsersPage.tsx";

afterEach(() => {
  vi.restoreAllMocks();
});

function stubAdminFetch() {
  const mock = createAdminMockHandler();
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = url.replace(/^\/admin/, "");
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    const data = await mock.request<unknown>(init?.method ?? "GET", path, body);
    return new Response(
      typeof data === "string" ? data : data === undefined ? null : JSON.stringify(data),
      {
        status: data === undefined ? 204 : 200,
        headers: {
          "Content-Type": typeof data === "string" ? "text/plain" : "application/json",
        },
      },
    );
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("Admin Console", () => {
  it("renders every admin view cleanly in English and French", () => {
    const views = [
      <AdminPage key="overview" />,
      <MonitoringPage key="monitoring" />,
      <MarketingPage key="marketing" onOpenUser={() => {}} />,
      <UsersPage key="users" onOpenUser={() => {}} />,
      <UserDossierPage
        key="dossier"
        userId="00000000-0000-0000-0000-0000000000u1"
        onBack={() => {}}
        onOpenUser={() => {}}
      />,
      <AuditPage key="audit" onOpenUser={() => {}} />,
    ];

    for (const view of views) {
      const enHtml = renderToStaticMarkup(
        <I18nContext.Provider value={{ locale: "en", setLocale: () => {}, copy: ADMIN_COPY.en }}>
          {view}
        </I18nContext.Provider>,
      );
      const frHtml = renderToStaticMarkup(
        <I18nContext.Provider value={{ locale: "fr", setLocale: () => {}, copy: ADMIN_COPY.fr }}>
          {view}
        </I18nContext.Provider>,
      );
      expect(enHtml.length).toBeGreaterThan(20);
      expect(frHtml.length).toBeGreaterThan(20);
    }

    const overviewEn = renderToStaticMarkup(
      <I18nContext.Provider value={{ locale: "en", setLocale: () => {}, copy: ADMIN_COPY.en }}>
        <AdminPage />
      </I18nContext.Provider>,
    );
    expect(overviewEn).toContain("Admin");
    expect(overviewEn).toContain("Cost guards for the Free plan");

    const overviewFr = renderToStaticMarkup(
      <I18nContext.Provider value={{ locale: "fr", setLocale: () => {}, copy: ADMIN_COPY.fr }}>
        <AdminPage />
      </I18nContext.Provider>,
    );
    expect(overviewFr).toContain("Administration");
    expect(overviewFr).toContain("Garde-fous de coût");
  });

  it("proxies overview, settings update, waitlist admission, suspend and resume without exposing any token", async () => {
    const fetchMock = stubAdminFetch();

    const overview = await adminApi.overview();
    expect(overview.admin.username).toBe("DevTester");
    expect(overview.active_free_bots).toBe(312);
    expect(overview.provider_badges).toHaveLength(8);

    // The browser client must never send an Authorization header: Vite injects it server-side.
    const [, firstInit] = fetchMock.mock.calls[0]!;
    expect(firstInit?.headers).toBeUndefined();

    const updated = await adminApi.updateSettings({
      ...overview.settings,
      free_signups_open: false,
      max_active_free_bots: 200,
    });
    expect(updated.free_signups_open).toBe(false);

    const admitted = await adminApi.admitWaiting(5);
    expect(admitted.admitted).toBe(5);

    const targetBot = overview.busiest[0]!;
    await adminApi.suspendBot(targetBot.id, "Loop on message create");
    const afterSuspend = await adminApi.overview();
    expect(afterSuspend.suspended).toHaveLength(1);
    expect(afterSuspend.suspended[0]?.suspension?.note).toBe("Loop on message create");

    await adminApi.resumeBot(targetBot.id);
    const afterResume = await adminApi.overview();
    expect(afterResume.suspended).toHaveLength(0);
  });

  it("aggregates monitoring, marketing campaigns/capacity/referrals, user dossiers and audit log", async () => {
    const fetchMock = stubAdminFetch();

    const monitoring = await adminApi.monitoring(true);
    expect(monitoring.providers.map((p) => p.provider)).toEqual([
      "fly",
      "neon",
      "cloudflare",
      "sentry",
      "github",
      "stripe",
      "posthog",
      "discord",
    ]);

    const marketing = await adminApi.marketing(30);
    expect(marketing.posthog.query_enabled).toBe(true);
    const created = await adminApi.createCampaign({
      slug: "yt-autumn",
      name: "YouTube Autumn",
      channel: "YouTube",
      utm_source: "youtube",
      utm_medium: "video",
      utm_campaign: "autumn",
      target_path: "/fr",
      promo_code: "AUTUMN26",
      bonus_credits_cents: 500,
      budget_cents: 10_000,
      notes: "Creator collab",
      discount_percent_off: null,
    });
    expect(created.id).toBeTruthy();

    await adminApi.updateCapacity({
      monthly_infra_cost_cents: 5_000,
      free_bot_monthly_cost_cents: 10,
      target_gross_margin_pct: 60,
    });

    const usersPage = await adminApi.users({ q: "looper", status: "active" });
    expect(usersPage.items).toHaveLength(1);
    const userId = usersPage.items[0]!.id;

    const dossier = await adminApi.userDossier(userId);
    expect(dossier.username).toBe("looper");

    await adminApi.updateUserNote(userId, "Verified creator");
    const creditRes = await adminApi.adjustUserCredits(userId, 500, "Goodwill bonus");
    expect(creditRes.balance_cents).toBe(950);

    const bot = dossier.bots[0]!;
    await adminApi.setBotPlan(bot.id, "max", "Community bot");
    const given = (await adminApi.userDossier(userId)).bots[0]!;
    expect(given.plan).toBe("max");
    expect(given.plan_override?.note).toBe("Community bot");
    await adminApi.followBotSubscription(bot.id);
    const back = (await adminApi.userDossier(userId)).bots[0]!;
    expect(back.plan).toBe(bot.paid_plan);
    expect(back.plan_override).toBeNull();

    await adminApi.banUser(userId, "Spamming interactions");
    expect((await adminApi.userDossier(userId)).banned_at).toBeTruthy();
    await adminApi.unbanUser(userId);
    expect((await adminApi.userDossier(userId)).banned_at).toBeNull();

    const audit = await adminApi.audit({ q: "adjust_user_credits" });
    expect(audit.items.length).toBeGreaterThanOrEqual(1);

    for (const [, init] of fetchMock.mock.calls) {
      const headers = new Headers(init?.headers);
      expect(headers.has("authorization")).toBe(false);
    }
  });
});
