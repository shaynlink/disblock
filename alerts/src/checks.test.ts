import assert from "node:assert/strict";
import { test } from "node:test";

import { readConfig } from "./config.ts";
import { flyAlerts, flyAuthorization } from "./fly.ts";
import type { FlyMetrics } from "./fly.ts";
import { neonResult } from "./neon.ts";
import { postgresAlerts } from "./postgres.ts";
import { periodStart, sentryAlerts } from "./sentry.ts";
import { stripeResult } from "./stripe.ts";

const healthy: FlyMetrics = {
  up: 1,
  memory: 15,
  load: 0,
  throttle: 0,
  oom: 0,
  exit: null,
  errors: null,
  requests: 12,
  latency: 0.2,
};
const flyKeys = (change: Partial<FlyMetrics>) =>
  flyAlerts({ ...healthy, ...change }, "app").map((alert) => `${alert.key}:${alert.severity}`);

test("a healthy app raises nothing", () => {
  assert.deepEqual(flyKeys({}), []);
});

test("each Fly problem raises its own alert", () => {
  assert.deepEqual(flyKeys({ up: null }), ["fly:down:critical"]);
  assert.deepEqual(flyKeys({ up: 2 }), ["fly:duplicate:critical"]);
  assert.deepEqual(flyKeys({ memory: 85 }), ["fly:memory:warning"]);
  assert.deepEqual(flyKeys({ memory: 95 }), ["fly:memory:critical"]);
  assert.deepEqual(flyKeys({ throttle: 3000 }), ["fly:cpu:warning"]);
  assert.deepEqual(flyKeys({ exit: 101 }), ["fly:exit:critical"]);
  assert.deepEqual(flyKeys({ oom: 1, exit: 137 }), ["fly:oom:critical"]);
});

test("5xx and latency need enough traffic to mean something", () => {
  assert.deepEqual(flyKeys({ errors: 2, requests: 2 }), []);
  assert.deepEqual(flyKeys({ errors: 5, requests: 1000 }), []);
  assert.deepEqual(flyKeys({ errors: 5, requests: 100 }), ["fly:errors:warning"]);
  assert.deepEqual(flyKeys({ errors: 50, requests: 100 }), ["fly:errors:critical"]);
  assert.deepEqual(flyKeys({ latency: 5, requests: 3 }), []);
  assert.deepEqual(flyKeys({ latency: 5, requests: 30 }), ["fly:latency:warning"]);
});

test("Fly tokens get the scheme of their kind", () => {
  assert.equal(flyAuthorization("FlyV1 fm2_a"), "FlyV1 fm2_a");
  assert.equal(flyAuthorization("fm2_a"), "FlyV1 fm2_a");
  assert.equal(flyAuthorization("fo1_a"), "Bearer fo1_a");
});

test("Neon reports a missing compute, its costs and recent failed operations", () => {
  const now = Date.parse("2026-12-30T12:00:00Z");
  const base = {
    project: { id: "p", compute_time_seconds: 3600 },
    branches: [{ logical_size: 1024 }],
    production: { disabled: false },
    operations: [],
    now,
  };
  assert.deepEqual(neonResult(base).alerts, []);
  const result = neonResult({
    ...base,
    project: { id: "p", compute_time_seconds: 201 * 3600 },
    branches: [{ logical_size: 6 * 1024 ** 3 }],
    production: undefined,
    operations: [
      { id: "a", status: "failed", action: "start_compute", created_at: "2026-12-30T11:00:00Z" },
      { id: "b", status: "failed", action: "start_compute", created_at: "2026-12-01T11:00:00Z" },
      { id: "c", status: "finished", action: "start_compute", created_at: "2026-12-30T11:00:00Z" },
    ],
  });
  assert.deepEqual(
    result.alerts.map((alert) => alert.key),
    ["neon:endpoint", "neon:storage", "neon:compute"],
  );
  assert.deepEqual(
    result.occurrences?.map((occurrence) => occurrence.id),
    ["neon:operation:a"],
  );
});

test("Postgres thresholds", () => {
  const calm = {
    connections: 5,
    max_connections: 100,
    blocked: 0,
    longest_transaction_seconds: 1,
    oldest_xid_age: 1000,
  };
  assert.deepEqual(postgresAlerts(calm, ""), []);
  assert.deepEqual(
    postgresAlerts(
      {
        connections: 96,
        max_connections: 100,
        blocked: 1,
        longest_transaction_seconds: 400,
        oldest_xid_age: 1.1e9,
      },
      "",
    ).map((alert) => `${alert.key}:${alert.severity}`),
    [
      "postgres:connections:critical",
      "postgres:locks:warning",
      "postgres:transaction:warning",
      "postgres:wraparound:critical",
    ],
  );
});

test("Sentry's usage period starts on the billing day", () => {
  const start = (now: string) => periodStart(Date.parse(now), 5).toISOString().slice(0, 10);
  assert.equal(start("2026-12-30T00:00:00Z"), "2026-12-05");
  assert.equal(start("2027-01-05T00:00:00Z"), "2027-01-05");
  assert.equal(start("2027-01-04T23:00:00Z"), "2026-12-05");
});

test("Sentry spikes and quota", () => {
  const config = { sentryOrg: "org", sentryErrorQuota: 5000 };
  assert.deepEqual(sentryAlerts(10, 100, config), []);
  assert.deepEqual(
    sentryAlerts(100, 4000, config).map((alert) => `${alert.key}:${alert.severity}`),
    ["sentry:spike:critical", "sentry:quota:warning"],
  );
});

const webhook = { url: "https://disblock.org/api/stripe/webhook", status: "enabled" };

test("Stripe announces money problems with their amount, and no customer", () => {
  const event = (type: string, object: object) => ({ id: "evt_1", type, data: { object } });
  const { alerts, occurrences } = stripeResult(
    [
      event("charge.dispute.created", {
        amount: 1999,
        currency: "eur",
        evidence: { customer_email_address: "someone@example.com" },
      }),
      event("invoice.payment_failed", {
        amount_due: 500,
        currency: "jpy",
        customer_email: "someone@example.com",
      }),
      event("customer.created", {}),
    ],
    0,
    [webhook],
  );
  assert.deepEqual(alerts, []);
  assert.equal(occurrences?.length, 2);
  assert.match(occurrences?.[0]?.title ?? "", /19,99\s€/);
  assert.match(occurrences?.[1]?.title ?? "", /500/);
  assert.doesNotMatch(JSON.stringify(occurrences), /someone@/);
});

test("a disabled or failing billing webhook is critical", () => {
  const keys = (undelivered: number, endpoints: Record<string, unknown>[]) =>
    stripeResult([], undelivered, endpoints).alerts.map((alert) => alert.key);
  assert.deepEqual(keys(0, [webhook]), []);
  assert.deepEqual(keys(2, [webhook]), ["stripe:delivery"]);
  assert.deepEqual(keys(0, [{ ...webhook, status: "disabled" }]), ["stripe:endpoint"]);
  assert.deepEqual(keys(0, [{ url: "https://webhooks.example.com", status: "enabled" }]), [
    "stripe:endpoint",
  ]);
});

test("a full Stripe secret key is refused", () => {
  assert.throws(
    () => readConfig({ STRIPE_RESTRICTED_KEY: "sk_live_x" }),
    /must be a restricted key/,
  );
});

test("a missing setting is named", () => {
  assert.throws(() => readConfig({}), /SLACK_WEBHOOK_URL is not set/);
});
