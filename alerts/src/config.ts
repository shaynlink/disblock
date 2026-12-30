import type { Config } from "./types.ts";

export type Settings = Record<string, unknown>;

export function readConfig(settings: Settings): Config {
  const optional = (name: string) => {
    const value = settings[name];
    return typeof value === "string" && value !== "" ? value : undefined;
  };
  const required = (name: string) => {
    const value = optional(name);
    if (value === undefined) {
      throw new Error(`${name} is not set`);
    }
    return value;
  };
  const values = (name: string) =>
    required(name)
      .split(",")
      .map((value) => value.trim());
  const stripeKey = optional("STRIPE_RESTRICTED_KEY");
  if (stripeKey !== undefined && !stripeKey.startsWith("rk_")) {
    throw new Error("STRIPE_RESTRICTED_KEY must be a restricted key (rk_…), not a secret key");
  }
  return {
    slackWebhookUrl: required("SLACK_WEBHOOK_URL"),
    flyToken: required("FLY_API_TOKEN"),
    flyOrg: required("FLY_ORG_SLUG"),
    flyApp: required("FLY_APP"),
    neonApiKey: required("NEON_API_KEY"),
    neonProjectId: required("NEON_PROJECT_ID"),
    monitorDatabaseUrl: optional("MONITOR_DATABASE_URL"),
    sentryToken: required("SENTRY_AUTH_TOKEN"),
    sentryOrg: required("SENTRY_ORG"),
    sentryProjects: values("SENTRY_PROJECTS"),
    sentryBaseUrl: required("SENTRY_BASE_URL"),
    sentryPeriodDay: Number(required("SENTRY_PERIOD_DAY")),
    sentryErrorQuota: Number(required("SENTRY_ERROR_QUOTA")),
    stripeKey,
    heartbeatUrl: optional("HEARTBEAT_URL"),
  };
}
