import { describe, expect, it } from "vite-plus/test";
import { PLANS, type BillingStatus, type Plan } from "../api.ts";
import {
  allowsGateway,
  creditCapReached,
  formatBytes,
  formatCount,
  formatEuros,
  formatPercent,
  formatUtcDay,
  gatewayGraceEnd,
  isFreePlan,
  lacksGateway,
  parseCreditCap,
  planFeatures,
  serverLimitExceeded,
} from "./plan.ts";
import { APP_COPY } from "./i18nCopy.ts";
import { gridLimits } from "../data/planGrid.ts";

const NOW = new Date("2026-12-10T12:00:00Z");

function status(plan: Plan, overrides: Partial<BillingStatus> = {}): BillingStatus {
  return {
    plan,
    limits: gridLimits(plan),
    status: null,
    cancel_at_period_end: false,
    plan_set_by_admin: false,
    executions_this_month: 0,
    extra_executions: 0,
    credits_spent_cents: 0,
    monthly_credit_cap_cents: null,
    approximate_guild_count: null,
    gateway_grace_until: null,
    ...overrides,
  };
}

describe("sizes", () => {
  it("writes them in the units and words of each language", () => {
    expect(formatBytes(20_000_000, "en")).toBe("20 MB");
    expect(formatBytes(5_020_000_000, "en")).toBe("5 GB");
    expect(formatBytes(5_420_000_000, "fr").replace(/\s/g, " ")).toBe("5,4 Go");
    expect(formatBytes(84_300, "fr").replace(/\s/g, " ")).toBe("84 ko");
  });
});

describe("plan hints", () => {
  it("knows a Free bot only once its plan is loaded", () => {
    expect(isFreePlan(null)).toBe(false);
    expect(isFreePlan(status("free"))).toBe(true);
    expect(isFreePlan(status("nano"))).toBe(false);
  });

  it("reports the gateway grace of a bot without events until it ends", () => {
    const grace = "2027-01-02T00:00:00Z";
    expect(gatewayGraceEnd(status("free", { gateway_grace_until: grace }), NOW)).toEqual(
      new Date(grace),
    );
    expect(
      gatewayGraceEnd(status("free", { gateway_grace_until: "2026-12-01T00:00:00Z" }), NOW),
    ).toBeNull();
    expect(gatewayGraceEnd(status("nano", { gateway_grace_until: grace }), NOW)).toEqual(
      new Date(grace),
    );
    expect(gatewayGraceEnd(status("starter", { gateway_grace_until: grace }), NOW)).toBeNull();
    expect(gatewayGraceEnd(status("free"), NOW)).toBeNull();
  });

  it("flags a bot in more servers than its plan allows", () => {
    expect(serverLimitExceeded(status("free", { approximate_guild_count: 51 }))).toEqual({
      servers: 51,
      limit: 50,
    });
    expect(serverLimitExceeded(status("free", { approximate_guild_count: 50 }))).toBeNull();
    expect(serverLimitExceeded(status("max", { approximate_guild_count: 25_000 }))).toBeNull();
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
    expect(free).toContain("1,000 DCU a month");
    expect(free).toContain("Interactions: commands, buttons, menus, modals");
    expect(free).toContain("Up to 50 servers");
    expect(free).not.toContain("Custom status and activity");
    expect(free).toContain("1 outgoing webhook");

    const ultra = planFeatures(status("ultra").limits, APP_COPY.fr, "fr");
    expect(ultra).toContain("Événements gateway et tâches planifiées");
    expect(ultra).toContain("Jusqu'à 5 000 serveurs");
    expect(ultra).toContain("10 webhooks sortants");
    expect(ultra).toContain("Support prioritaire");
  });
});

describe("lacksGateway", () => {
  it("is true of the plans without events, and false before the plan is known", () => {
    expect(PLANS.filter(lacksGateway)).toEqual(["free", "nano"]);
    expect(lacksGateway(null)).toBe(false);
  });
});

describe("allowsGateway", () => {
  it("allows gateway triggers from Starter, during a grace and before the plan is known", () => {
    expect(allowsGateway(null, NOW)).toBe(true);
    expect(allowsGateway(status("starter"), NOW)).toBe(true);
    expect(allowsGateway(status("nano"), NOW)).toBe(false);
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
