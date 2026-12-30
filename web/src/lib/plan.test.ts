import { describe, expect, it } from "vite-plus/test";
import type { BillingStatus, Plan } from "../api.ts";
import {
  allowsGateway,
  creditCapReached,
  formatCount,
  formatEuros,
  formatPercent,
  formatUtcDay,
  gatewayGraceEnd,
  isFreePlan,
  parseCreditCap,
  planFeatures,
  serverLimitExceeded,
} from "./plan.ts";
import { APP_COPY } from "./i18nCopy.ts";

const NOW = new Date("2026-12-10T12:00:00Z");

function status(plan: Plan, overrides: Partial<BillingStatus> = {}): BillingStatus {
  return {
    plan,
    limits: {
      price_month_cents: 0,
      price_year_cents: 0,
      monthly_executions: 1000,
      max_guilds: plan === "free" ? 50 : null,
      saved_variables: 5,
      history_days: 7,
      versions: 10,
      gateway: plan !== "free",
      presence: plan !== "free",
      watermark: plan === "free",
      priority_support: plan === "ultra" || plan === "max",
      api_requests_per_minute: 60,
      outgoing_webhooks: plan === "free" ? 1 : 3,
    },
    status: null,
    cancel_at_period_end: false,
    executions_this_month: 0,
    extra_executions: 0,
    credits_spent_cents: 0,
    monthly_credit_cap_cents: null,
    approximate_guild_count: null,
    gateway_grace_until: null,
    ...overrides,
  };
}

describe("plan hints", () => {
  it("knows a Free bot only once its plan is loaded", () => {
    expect(isFreePlan(null)).toBe(false);
    expect(isFreePlan(status("free"))).toBe(true);
    expect(isFreePlan(status("ultra"))).toBe(false);
  });

  it("reports the gateway grace of a Free bot until it ends", () => {
    const grace = "2027-01-02T00:00:00Z";
    expect(gatewayGraceEnd(status("free", { gateway_grace_until: grace }), NOW)).toEqual(
      new Date(grace),
    );
    expect(
      gatewayGraceEnd(status("free", { gateway_grace_until: "2026-12-01T00:00:00Z" }), NOW),
    ).toBeNull();
    expect(gatewayGraceEnd(status("pro", { gateway_grace_until: grace }), NOW)).toBeNull();
    expect(gatewayGraceEnd(status("free"), NOW)).toBeNull();
  });

  it("flags a bot in more servers than its plan allows", () => {
    expect(serverLimitExceeded(status("free", { approximate_guild_count: 51 }))).toEqual({
      servers: 51,
      limit: 50,
    });
    expect(serverLimitExceeded(status("free", { approximate_guild_count: 50 }))).toBeNull();
    expect(serverLimitExceeded(status("max", { approximate_guild_count: 90_000 }))).toBeNull();
    expect(serverLimitExceeded(status("free"))).toBeNull();
  });

  it("formats prices and counts for each locale", () => {
    expect(formatEuros(600, "en")).toBe("€6");
    expect(formatEuros(50, "en")).toBe("€0.50");
    expect(formatEuros(20_000, "fr").replace(/\s/g, " ")).toBe("200 €");
    expect(formatCount(25_000, "en")).toBe("25,000");
    expect(formatCount(1_000_000, "fr").replace(/\s/g, " ")).toBe("1 000 000");
  });

  it("lists what each plan includes", () => {
    const free = planFeatures(status("free").limits, APP_COPY.en, "en");
    expect(free).toContain("1,000 runs a month");
    expect(free).toContain("Interactions: commands, buttons, menus, modals");
    expect(free).toContain("Up to 50 servers");
    expect(free).not.toContain("Custom status and activity");
    expect(free).toContain("1 outgoing webhook");

    const ultra = planFeatures(status("ultra").limits, APP_COPY.fr, "fr");
    expect(ultra).toContain("Événements gateway et tâches planifiées");
    expect(ultra).toContain("Serveurs illimités");
    expect(ultra).toContain("3 webhooks sortants");
    expect(ultra).toContain("Support prioritaire");
  });
});

describe("allowsGateway", () => {
  it("allows gateway triggers on paid plans, during a Free grace and before the plan is known", () => {
    expect(allowsGateway(null, NOW)).toBe(true);
    expect(allowsGateway(status("pro"), NOW)).toBe(true);
    expect(
      allowsGateway(status("free", { gateway_grace_until: "2026-12-20T00:00:00Z" }), NOW),
    ).toBe(true);
    expect(allowsGateway(status("free"), NOW)).toBe(false);
    expect(
      allowsGateway(status("free", { gateway_grace_until: "2026-12-01T00:00:00Z" }), NOW),
    ).toBe(false);
  });
});

describe("formats", () => {
  it("writes percentages the way each language does", () => {
    expect(formatPercent(33.5, "en")).toBe("33.5%");
    expect(formatPercent(33.5, "fr").replace(/\s/g, " ")).toBe("33,5 %");
  });

  it("puts the day before the month, in words", () => {
    expect(formatUtcDay("2026-12-04", "en")).toBe("4 Dec");
    expect(formatUtcDay("2026-12-04", "fr")).toBe("4 déc.");
  });
});

describe("credit cap", () => {
  it("reads euros written with a point or a comma", () => {
    expect(parseCreditCap("5")).toBe(500);
    expect(parseCreditCap(" 2.50 ")).toBe(250);
    expect(parseCreditCap("2,5")).toBe(250);
    expect(parseCreditCap("0")).toBe(0);
    expect(parseCreditCap("1000")).toBe(100_000);
  });

  it("refuses what the server would refuse", () => {
    for (const amount of ["", "abc", "-1", "0.75", "1.234", "1000.50"]) {
      expect(parseCreditCap(amount)).toBeNull();
    }
  });

  it("is reached once the runs are used and one more block would pass it", () => {
    const spent = {
      executions_this_month: 3_000,
      extra_executions: 2_000,
      credits_spent_cents: 100,
    };
    expect(creditCapReached(status("free", { ...spent, monthly_credit_cap_cents: 100 }))).toBe(
      true,
    );
    expect(creditCapReached(status("free", { ...spent, monthly_credit_cap_cents: 150 }))).toBe(
      false,
    );
    expect(creditCapReached(status("free", spent))).toBe(false);
    expect(
      creditCapReached(
        status("free", { ...spent, executions_this_month: 2_999, monthly_credit_cap_cents: 100 }),
      ),
    ).toBe(false);
  });
});
