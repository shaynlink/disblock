export type Severity = "critical" | "warning";

/** A condition that is true now. It stays open until a later run no longer reports it. */
export interface Alert {
  /** Stable between runs, and prefixed by the check's name: `fly:memory:disblock-api`. */
  key: string;
  severity: Severity;
  title: string;
  detail: string;
  link: string;
  /** Consecutive runs that must report it before Slack hears about it. Default 1. */
  after?: number;
}

/** Something that happened once, such as a new Sentry issue: announced once, never resolved. */
export interface Occurrence {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  link: string;
}

export interface CheckResult {
  alerts: Alert[];
  occurrences?: Occurrence[];
  /** One line about what was measured, for the message sent on the first run. */
  summary: string;
}

export interface Check {
  name: string;
  label: string;
  link: string;
  /** Null when the check chose not to run: its open alerts are left as they are. */
  run: () => Promise<CheckResult | null>;
}

export interface Config {
  slackWebhookUrl: string;
  flyToken: string;
  flyOrg: string;
  flyApp: string;
  neonApiKey: string;
  neonProjectId: string;
  /** Connection string of a role that only holds `pg_monitor`. Without it, SQL checks are off. */
  monitorDatabaseUrl: string | undefined;
  sentryToken: string;
  sentryOrg: string;
  sentryProjects: string[];
  sentryBaseUrl: string;
  /** Day of the month on which Sentry's usage period starts. */
  sentryPeriodDay: number;
  sentryErrorQuota: number;
  /** Restricted key that only reads events and webhook endpoints. Without it, Stripe is off. */
  stripeKey: string | undefined;
  /** Better Stack heartbeat: it raises an incident when this Worker stops calling it. */
  heartbeatUrl: string | undefined;
}
