import * as Sentry from "@sentry/react";
import { DISBLOCK_BOT_PERMISSIONS, inviteUrl as discordInviteUrl } from "./discord/permissions.ts";
import type {
  Bot,
  BotSuspension,
  BotCapabilities,
  BotDeployment,
  BotDetail,
  BotEnvironment,
  BotIntents,
  BotPresence,
  BotResources,
  BotSecretSummary,
  BotUsageStats,
  BotVersionDetail,
  BotVersionSummary,
  BotWebhookSummary,
  ErrorLocation,
  ExecutionEntry,
  EnvironmentCommand,
  Program,
  RestoredProgram,
  SetWebhookSecretResponse,
  User,
} from "./types.ts";

export type Plan = "free" | "pro" | "ultra" | "max";

export const PLANS: readonly Plan[] = ["free", "pro", "ultra", "max"];

/** A plan's prices and limits, as the server enforces them. `null` means unlimited. */
export interface PlanLimits {
  price_month_cents: number;
  price_year_cents: number;
  monthly_executions: number;
  max_guilds: number | null;
  saved_variables: number | null;
  history_days: number;
  versions: number | null;
  /** Gateway events and scheduled tasks. */
  gateway: boolean;
  presence: boolean;
  watermark: boolean;
  priority_support: boolean;
}

export interface PlanOffer {
  plan: Plan;
  limits: PlanLimits;
}

export interface BillingStatus {
  plan: Plan;
  limits: PlanLimits;
  /** The Stripe subscription status, also when it no longer grants a plan. */
  status: string | null;
  cancel_at_period_end: boolean;
  executions_this_month: number;
  extra_executions: number;
  approximate_guild_count: number | null;
  /** Until then, a Free bot keeps the gateway triggers it had before plans. */
  gateway_grace_until: string | null;
}

export interface LedgerEntry {
  delta_cents: number;
  reason: "top_up" | "executions";
  bot_id: string | null;
  bot_name: string | null;
  executions: number | null;
  created_at: string;
}

export interface AccountBot {
  id: string;
  name: string;
  plan: Plan;
  executions_this_month: number;
  extra_executions: number;
  monthly_executions: number;
}

/** The account's credits wallet and every bot's plan and runs this month. */
export interface AccountBilling {
  balance_cents: number;
  ledger: LedgerEntry[];
  /** The top-ups on sale. */
  top_ups_cents: number[];
  /** Credits buy this many executions at a time… */
  block_executions: number;
  /** …for this price. */
  block_cents: number;
  bots: AccountBot[];
}

export interface ApiErrorDetails {
  location?: ErrorLocation;
  /** Machine-readable reason, such as `plan_required`. */
  code?: string;
  /** The lowest plan that allows the refused request. */
  plan?: Plan;
}

export class ApiError extends Error {
  readonly status: number;
  readonly location?: ErrorLocation;
  readonly code?: string;
  readonly plan?: Plan;

  constructor(status: number, message: string, details: ApiErrorDetails = {}) {
    super(message);
    this.status = status;
    this.location = details.location;
    this.code = details.code;
    this.plan = details.plan;
  }

  /** The request needs a higher plan for this bot. */
  get planRequired(): boolean {
    return this.code === "plan_required";
  }
}

function isPlan(value: unknown): value is Plan {
  return typeof value === "string" && (PLANS as readonly string[]).includes(value);
}

/** Read the server's JSON error body: `{ error, code?, plan?, location? }`. */
export function parseErrorBody(payload: unknown): { message?: string } & ApiErrorDetails {
  if (!payload || typeof payload !== "object") {
    return {};
  }
  const body = payload as Record<string, unknown>;
  return {
    message: typeof body.error === "string" ? body.error : undefined,
    code: typeof body.code === "string" ? body.code : undefined,
    plan: isPlan(body.plan) ? body.plan : undefined,
    location:
      body.location && typeof body.location === "object"
        ? (body.location as ErrorLocation)
        : undefined,
  };
}

/** `/bots/<uuid>/program` → `/bots/:id/program`, so metrics stay low cardinality. */
function routeOf(path: string): string {
  return path.split("?")[0]!.replace(/\/[0-9a-f-]{36}(?=\/|$)/gi, "/:id");
}

/**
 * Local development with `?mock=1` (kept for the tab) or `?mock=0`: requests go to the
 * mocked API in `devMock.ts` first.
 */
export function routesToDevMock(): boolean {
  if (!import.meta.env.DEV || typeof window === "undefined") {
    return false;
  }
  const param = new URLSearchParams(window.location.search).get("mock");
  let hasSessionMock = false;
  try {
    hasSessionMock = window.sessionStorage.getItem("disblock_dev_mock") === "1";
  } catch {
    hasSessionMock = false;
  }
  return param === "1" || param === "0" || hasSessionMock;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (routesToDevMock()) {
    const { tryDevMockRequest } = await import("./devMock.ts");
    const mocked = await tryDevMockRequest<T>(method, path, body);
    if (mocked.handled) {
      return mocked.data;
    }
  }
  const started = performance.now();
  const response = await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const attributes = { route: `${method} ${routeOf(path)}`, status: response.status };
  Sentry.metrics.distribution("api.request.duration", performance.now() - started, {
    unit: "millisecond",
    attributes,
  });
  if (response.status >= 500) {
    Sentry.logger.error("API request failed", attributes);
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    let details: ApiErrorDetails = {};
    try {
      const { message: error, ...rest } = parseErrorBody(await response.json());
      message = error ?? message;
      details = rest;
    } catch {
      // The body was not JSON, keep the generic message.
    }
    throw new ApiError(response.status, message, details);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

async function accountExport(): Promise<Blob> {
  const response = await fetch("/api/account/export", { credentials: "same-origin" });
  if (!response.ok) {
    throw new ApiError(response.status, `Could not export data (${response.status})`);
  }
  return response.blob();
}

/** How often a Pro subscription renews. */
export type BillingInterval = "month" | "year";

/** The cost guards admins change without a deploy. */
export interface AdminSettings {
  free_signups_open: boolean;
  max_active_free_bots: number;
  free_executions_per_minute: number;
  paid_executions_per_minute: number;
  suspend_after_minutes: number;
}

export interface AdminPlanBots {
  plan: Plan;
  bots: number;
  /** Enabled and not suspended. */
  enabled: number;
}

export interface AdminBot {
  id: string;
  name: string;
  owner: string;
  plan: Plan;
  runs_last_hour: number;
  suspension: BotSuspension | null;
}

export interface AdminOverview {
  settings: AdminSettings;
  active_free_bots: number;
  plans: AdminPlanBots[];
  waiting_accounts: number;
  oldest_waiting_since: string | null;
  /** The most recently suspended bots. */
  suspended: AdminBot[];
  /** The bots that ran the most in the last hour. */
  busiest: AdminBot[];
}

export const api = {
  me: () => request<User>("GET", "/me"),
  logout: () => request<void>("POST", "/auth/logout"),
  accountExport,
  deleteAccount: () => request<void>("DELETE", "/account", { confirmation: "DELETE" }),
  bots: () => request<Bot[]>("GET", "/bots"),
  bot: (id: string) => request<BotDetail>("GET", `/bots/${id}`),
  addBot: (token: string) => request<Bot>("POST", "/bots", { token }),
  setEnabled: (id: string, enabled: boolean) => request<void>("PATCH", `/bots/${id}`, { enabled }),
  resumeBot: (id: string) => request<void>("POST", `/bots/${id}/resume`),
  updatePresence: (id: string, presence: BotPresence) =>
    request<Bot>("PUT", `/bots/${id}/presence`, presence),
  replaceToken: (id: string, token: string) => request<Bot>("PUT", `/bots/${id}/token`, { token }),
  deleteBot: (id: string) => request<void>("DELETE", `/bots/${id}`),
  botIntents: (id: string) => request<BotIntents>("GET", `/bots/${id}/intents`),
  botCapabilities: (id: string) => request<BotCapabilities>("GET", `/bots/${id}/capabilities`),
  botResources: (id: string) => request<BotResources>("GET", `/bots/${id}/resources`),
  saveProgram: (id: string, workspace: object, program: Program) =>
    request<void>("PUT", `/bots/${id}/program`, { version: 2, workspace, program }),
  botVersions: (id: string) => request<BotVersionSummary[]>("GET", `/bots/${id}/versions`),
  botVersion: (id: string, versionId: number) =>
    request<BotVersionDetail>("GET", `/bots/${id}/versions/${versionId}`),
  restoreBotVersion: (id: string, versionId: number) =>
    request<RestoredProgram>("POST", `/bots/${id}/versions/${versionId}/restore`),
  botEnvironments: (id: string) => request<BotEnvironment[]>("GET", `/bots/${id}/environments`),
  environmentDeployments: (id: string, slug: string) =>
    request<BotDeployment[]>(
      "GET",
      `/bots/${id}/environments/${encodeURIComponent(slug)}/deployments`,
    ),
  environmentCommands: (id: string, slug: string) =>
    request<EnvironmentCommand[]>(
      "GET",
      `/bots/${id}/environments/${encodeURIComponent(slug)}/commands`,
    ),
  deployEnvironmentVersion: (id: string, slug: string, versionId: number) =>
    request<void>("POST", `/bots/${id}/environments/${encodeURIComponent(slug)}/deploy`, {
      version_id: versionId,
    }),
  rollbackEnvironmentDeployment: (id: string, slug: string, deploymentId: number) =>
    request<void>("POST", `/bots/${id}/environments/${encodeURIComponent(slug)}/rollback`, {
      deployment_id: deploymentId,
    }),
  executions: (id: string) => request<ExecutionEntry[]>("GET", `/bots/${id}/executions`),
  botStats: (id: string, days = 14) =>
    request<BotUsageStats>("GET", `/bots/${id}/stats?days=${days}`),
  botWebhooks: (id: string) => request<BotWebhookSummary[]>("GET", `/bots/${id}/webhooks`),
  setWebhookSecret: (id: string, name: string, payload: { secret?: string; generate?: boolean }) =>
    request<SetWebhookSecretResponse>("PUT", `/bots/${id}/webhooks/${name}/secret`, payload),
  deleteWebhookSecret: (id: string, name: string) =>
    request<void>("DELETE", `/bots/${id}/webhooks/${name}/secret`),
  botSecrets: (id: string) => request<BotSecretSummary[]>("GET", `/bots/${id}/secrets`),
  setBotSecret: (id: string, name: string, secret: string) =>
    request<BotSecretSummary>("PUT", `/bots/${id}/secrets/${encodeURIComponent(name)}`, { secret }),
  deleteBotSecret: (id: string, name: string) =>
    request<void>("DELETE", `/bots/${id}/secrets/${encodeURIComponent(name)}`),
  plans: () => request<PlanOffer[]>("GET", "/billing/plans"),
  billingStatus: (id: string) => request<BillingStatus>("GET", `/billing/bots/${id}`),
  checkout: (botId: string, plan: Plan, interval: BillingInterval) =>
    request<{ url: string }>("POST", "/billing/checkout", { bot_id: botId, plan, interval }),
  accountBilling: () => request<AccountBilling>("GET", "/billing/account"),
  buyCredits: (amountCents: number) =>
    request<{ url: string }>("POST", "/billing/credits", { amount_cents: amountCents }),
  billingPortal: () => request<{ url: string }>("POST", "/billing/portal"),
  adminOverview: () => request<AdminOverview>("GET", "/admin/overview"),
  updateAdminSettings: (settings: AdminSettings) =>
    request<AdminSettings>("PUT", "/admin/settings", settings),
  admitWaiting: (count: number) =>
    request<{ admitted: number }>("POST", "/admin/waitlist/admit", { count }),
  adminSuspendBot: (id: string, note: string) =>
    request<void>("POST", `/admin/bots/${id}/suspend`, { note }),
  adminResumeBot: (id: string) => request<void>("POST", `/admin/bots/${id}/resume`),
};

export const LOGIN_URL = "/api/auth/login";

/** The link that adds a bot to a server, with its slash commands and the given permissions. */
export function inviteUrl(applicationId: string, permissions = DISBLOCK_BOT_PERMISSIONS): string {
  return discordInviteUrl({ clientId: applicationId, permissions });
}

/** Discord avatar of a user or bot, or the default one. */
/**
 * Where Discord sends the bot's slash commands, components and modals. The
 * web origin forwards /interactions to the API, like /api, unless an explicit
 * HTTPS tunnel origin is provided in local development.
 */
export function interactionEndpointUrl(botId: string): string {
  const origin = (
    import.meta.env.VITE_INTERACTIONS_ORIGIN?.trim() || window.location.origin
  ).replace(/\/+$/, "");
  return `${origin}/interactions/${botId}`;
}

/** The application's General Information page, where the endpoint URL is set. */
export function developerPortalUrl(applicationId: string): string {
  return `https://discord.com/developers/applications/${applicationId}/information`;
}

export function avatarUrl(userId: string, hash: string | null): string {
  if (!hash) {
    return "https://cdn.discordapp.com/embed/avatars/0.png";
  }
  return `https://cdn.discordapp.com/avatars/${userId}/${hash}.png?size=128`;
}
