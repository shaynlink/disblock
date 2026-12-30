import grid from "../../../plan-grid.json";
import type { Plan, PlanLimits } from "../api.ts";

/**
 * Every plan's price and limits, for the public pages, which are prerendered
 * and cannot ask `GET /billing/plans`. The server checks this file against
 * its own limits (`crates/core/src/plans.rs`).
 */
export interface PlanGrid {
  free_bots_per_account: number;
  credits: {
    block_executions: number;
    block_cents: number;
    top_ups_cents: number[];
    /** The highest monthly credit cap a bot can have. */
    max_cap_cents: number;
  };
  plans: Array<{ plan: Plan; limits: PlanLimits }>;
}

export const PLAN_GRID = grid as PlanGrid;

/** How the public pages name each plan. */
export const PLAN_NAMES: Record<Plan, string> = {
  free: "Free",
  nano: "Nano",
  starter: "Starter",
  pro: "Pro",
  ultra: "Ultra",
  max: "Max",
};

/** The limits of `plan`. */
export function gridLimits(plan: Plan): PlanLimits {
  const entry = PLAN_GRID.plans.find((item) => item.plan === plan);
  if (!entry) {
    throw new Error(`Unknown plan "${plan}"`);
  }
  return entry.limits;
}
