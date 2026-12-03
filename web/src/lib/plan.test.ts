import { describe, expect, it } from "vite-plus/test";
import type { BillingStatus, Plan } from "../api.ts";
import { gatewayGraceEnd, isFreePlan, serverLimitExceeded } from "./plan.ts";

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
      priority_support: false,
    },
    status: null,
    cancel_at_period_end: false,
    executions_this_month: 0,
    extra_executions: 0,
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
});
