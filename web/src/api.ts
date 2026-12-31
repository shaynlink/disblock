import type { Locale } from "./i18n/locales.ts";
import * as Sentry from "@sentry/react";
import { DISBLOCK_BOT_PERMISSIONS, inviteUrl as discordInviteUrl } from "./discord/permissions.ts";
import { readStoredLocale } from "./lib/uiLocale.ts";
import { sayIn } from "./lib/say.ts";
import type { RemoteDraftState } from "./lib/drafts.ts";
import type { CloudQuota, Media, MediaPage, MediaUses } from "./lib/media.ts";
import type {
  AnalyticsRange,
  AppConnection,
  AuthorizationDecision,
  AuthorizationReview,
  Bot,
  BotAnalytics,
  BotCapabilities,
  BotDeployment,
  BotDetail,
  BotEnvironment,
  BotHealth,
  CommandTarget,
  CommandTargetInput,
  CreatedPersonalToken,
  EnvironmentInstallation,
  Installation,
  BotIntents,
  BotPresence,
  BotResources,
  BotServerDetails,
  BotServerPage,
  BotSecretSummary,
  BotUsageStats,
  BotVersionDetail,
  BotVersionSummary,
  BotWebhookSummary,
  ErrorLocation,
  ExecutionEntry,
  EnvironmentCommand,
  NewOutgoingWebhook,
  NewPersonalToken,
  OutgoingWebhook,
  OutgoingWebhookWithSecret,
  PersonalToken,
  Program,
  RestoredProgram,
  RunFilters,
  RunLogEntry,
  RunPage,
  RunTrace,
  SavedProgram,
  SetWebhookSecretResponse,
  User,
  WebhookDelivery,
} from "./types.ts";
import { serverText } from "./i18n/serverText.ts";

export type Plan = "free" | "nano" | "starter" | "pro" | "ultra" | "max";

export const PLANS: readonly Plan[] = ["free", "nano", "starter", "pro", "ultra", "max"];

/** A plan's prices and limits, as the server enforces them. `null` means unlimited. */
export type ProgramFormat =
  | { overview: string }
  | { described: Record<string, unknown>; $defs: Record<string, unknown> };

/** Why a program could not be saved. */
export interface ProgramIssue {
  code: string;
  message: string;
  location: ErrorLocation | null;
  /** The first plan that allows the program. */
  plan?: Plan;
}

/** The program as it would be saved, its optional fields filled in, or the first error. */
export type ProgramCheck = { program: Program } | { error: ProgramIssue };

export interface PlanLimits {
  price_month_cents: number;
  price_year_cents: number;
  monthly_executions: number;
  max_guilds: number | null;
  saved_variables: number | null;
  history_days: number;
  versions: number | null;
  /** What every account has on Free, and what each paid bot adds to it. */
  cloud: CloudQuota;
  /** Gateway events and scheduled tasks. */
  gateway: boolean;
  presence: boolean;
  watermark: boolean;
  priority_support: boolean;
  /** Requests to the public API, for the whole account: its best plan counts. */
  api_requests_per_minute: number;
  /** The addresses told what happens to the bot. */
  outgoing_webhooks: number;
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
  /** The Disblock team set the plan: neither checkout nor the portal changes it. */
  plan_set_by_admin: boolean;
  executions_this_month: number;
  extra_executions: number;
  /** What `extra_executions` cost. */
  credits_spent_cents: number;
  /** The most credits this bot may spend in a month; `null` sets no cap. */
  monthly_credit_cap_cents: number | null;
  approximate_guild_count: number | null;
  /** Until then, a Free bot keeps the gateway triggers it had before plans. */
  gateway_grace_until: string | null;
}

export interface LedgerEntry {
  delta_cents: number;
  reason: "top_up" | "executions" | "admin_adjustment" | "referral_reward" | "promo";
  bot_id: string | null;
  bot_name: string | null;
  executions: number | null;
  note?: string | null;
  created_at: string;
}

export interface AccountReferralItem {
  username: string;
  status: string;
  reward_cents: number;
  created_at: string;
  rewarded_at: string | null;
}

export interface AccountReferral {
  referral_code: string;
  referral_url: string;
  reward_cents: number;
  annual_cap: number;
  rewarded_this_year: number;
  total_earned_cents: number;
  pending_count: number;
  rewarded_count: number;
  referred_by_username: string | null;
  referrals: AccountReferralItem[];
}

export interface PromoRedeemResult {
  code: string;
  campaign_name: string;
  credits_granted_cents: number;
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
  /** Where to report a faulty authorization request to its application. */
  redirectTo?: string;
  version?: number;
}

export class ApiError extends Error {
  readonly status: number;
  readonly location?: ErrorLocation;
  readonly code?: string;
  readonly plan?: Plan;
  readonly redirectTo?: string;
  /** The bot's latest version, when a save conflicts with it or could not go online. */
  readonly version?: number;

  constructor(status: number, message: string, details: ApiErrorDetails = {}) {
    super(message);
    this.status = status;
    this.location = details.location;
    this.code = details.code;
    this.plan = details.plan;
    this.redirectTo = details.redirectTo;
    this.version = details.version;
  }

  /** The request needs a higher plan for this bot. */
  get planRequired(): boolean {
    return this.code === "plan_required";
  }

  /** Someone else saved `version` since the bot was opened. */
  get versionConflict(): boolean {
    return this.code === "version_conflict";
  }
}

function isPlan(value: unknown): value is Plan {
  return typeof value === "string" && (PLANS as readonly string[]).includes(value);
}

/** The server's message in the reader's language: `error` is English, `error_fr` French. */
function errorText(body: Record<string, unknown>, locale: Locale): string | undefined {
  return typeof body.error === "string"
    ? serverText(body.error, typeof body.error_fr === "string" ? body.error_fr : null, locale)
    : undefined;
}

/** Read the server's JSON error body: `{ error, error_fr?, code?, plan?, location? }`. */
export function parseErrorBody(
  payload: unknown,
  locale: Locale = readStoredLocale(),
): { message?: string } & ApiErrorDetails {
  if (!payload || typeof payload !== "object") {
    return {};
  }
  const body = payload as Record<string, unknown>;
  return {
    message: errorText(body, locale),
    code: typeof body.code === "string" ? body.code : undefined,
    plan: isPlan(body.plan) ? body.plan : undefined,
    redirectTo: typeof body.redirect_to === "string" ? body.redirect_to : undefined,
    version: typeof body.version === "number" ? body.version : undefined,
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

/**
 * Address an environment's runs, secrets or webhooks. The server reads
 * production when no environment is named, so production paths stay as they
 * were before environments existed.
 */
export function inEnvironment(path: string, environment: string): string {
  if (environment === "production") return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}environment=${encodeURIComponent(environment)}`;
}

/** Browsers refuse a request that outlives its page when its body is larger than this. */
const KEEPALIVE_MAX_BYTES = 64 * 1024;

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  leaving = false,
): Promise<T> {
  if (routesToDevMock()) {
    const { tryDevMockRequest } = await import("./devMock.ts");
    const mocked = await tryDevMockRequest<T>(method, path, body);
    if (mocked.handled) {
      return mocked.data;
    }
  }
  const started = performance.now();
  const payload = body === undefined ? undefined : new Blob([JSON.stringify(body)]);
  const response = await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: payload === undefined ? undefined : { "Content-Type": "application/json" },
    body: payload,
    keepalive: leaving && (payload?.size ?? 0) < KEEPALIVE_MAX_BYTES,
  }).catch((cause: unknown) => {
    // The browser words network failures in its own language.
    throw new Error(
      sayIn(readStoredLocale())("Disblock is unreachable", "Disblock est injoignable"),
      { cause },
    );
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
    let message = sayIn(readStoredLocale())(
      "Request failed ({status})",
      "La requête a échoué ({status})",
      { status: response.status },
    );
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
    throw new ApiError(
      response.status,
      sayIn(readStoredLocale())(
        "Could not export data ({status})",
        "Impossible d'exporter les données ({status})",
        { status: response.status },
      ),
    );
  }
  return response.blob();
}

/** What the browser announces before it uploads an image. */
export interface MediaUploadRequest {
  name: string;
  content_type: string;
  bytes: number;
  /** Of the file that was picked, so that the same one is not sent twice. */
  source_sha256: string;
}

/** How often a subscription renews. */
export type BillingInterval = "month" | "year";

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
  botResources: (id: string, environment = "production") =>
    request<BotResources>("GET", inEnvironment(`/bots/${id}/resources`, environment)),
  botServers: (id: string, environment: string, after: string | null) =>
    request<BotServerPage>(
      "GET",
      inEnvironment(`/bots/${id}/servers${after ? `?after=${after}` : ""}`, environment),
    ),
  botServer: (id: string, serverId: string, environment: string) =>
    request<BotServerDetails>("GET", inEnvironment(`/bots/${id}/servers/${serverId}`, environment)),
  /** `baseVersion`: the version the blocks were opened from; a later one makes the save fail. */
  saveProgram: (
    id: string,
    workspace: object,
    program: Program,
    baseVersion: number | null,
    sourceTemplate: string | null,
  ) =>
    request<SavedProgram>("PUT", `/bots/${id}/program`, {
      version: 2,
      workspace,
      program,
      base_version: baseVersion,
      ...(sourceTemplate ? { source_template: sourceTemplate } : {}),
    }),
  draft: (id: string) => request<RemoteDraftState>("GET", `/bots/${id}/draft`),
  /** `leaving`: the page is closing, the request must outlive it. */
  saveDraft: (id: string, workspace: object, baseVersion: number | null, leaving = false) =>
    request<{ updated_at: string }>(
      "PUT",
      `/bots/${id}/draft`,
      { workspace, base_version: baseVersion },
      leaving,
    ),
  deleteDraft: (id: string) => request<void>("DELETE", `/bots/${id}/draft`),
  botVersions: (id: string) => request<BotVersionSummary[]>("GET", `/bots/${id}/versions`),
  botVersion: (id: string, versionId: number) =>
    request<BotVersionDetail>("GET", `/bots/${id}/versions/${versionId}`),
  /** `workspace`: the blocks made for a version that has none. */
  restoreBotVersion: (id: string, versionId: number, workspace: object) =>
    request<RestoredProgram>("POST", `/bots/${id}/versions/${versionId}/restore`, { workspace }),
  botEnvironments: (id: string) => request<BotEnvironment[]>("GET", `/bots/${id}/environments`),
  configureTestEnvironment: (id: string, token: string) =>
    request<BotEnvironment>("PUT", `/bots/${id}/environments/test/token`, { token }),
  removeTestEnvironment: (id: string) => request<void>("DELETE", `/bots/${id}/environments/test`),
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
  environmentInstallation: (id: string, slug: string) =>
    request<EnvironmentInstallation>(
      "GET",
      `/bots/${id}/environments/${encodeURIComponent(slug)}/installation`,
    ),
  setEnvironmentInstallation: (id: string, slug: string, installation: Installation) =>
    request<EnvironmentInstallation>(
      "PUT",
      `/bots/${id}/environments/${encodeURIComponent(slug)}/installation`,
      installation,
    ),
  environmentTargets: (id: string, slug: string) =>
    request<CommandTarget[]>("GET", `/bots/${id}/environments/${encodeURIComponent(slug)}/targets`),
  setEnvironmentTargets: (id: string, slug: string, targets: CommandTargetInput[]) =>
    request<CommandTarget[]>(
      "PUT",
      `/bots/${id}/environments/${encodeURIComponent(slug)}/targets`,
      { targets },
    ),
  deployEnvironmentVersion: (id: string, slug: string, versionId: number) =>
    request<void>("POST", `/bots/${id}/environments/${encodeURIComponent(slug)}/deploy`, {
      version_id: versionId,
    }),
  promoteTestEnvironment: (id: string) =>
    request<void>("POST", `/bots/${id}/environments/test/promote`),
  rollbackEnvironmentDeployment: (id: string, slug: string, deploymentId: number) =>
    request<void>("POST", `/bots/${id}/environments/${encodeURIComponent(slug)}/rollback`, {
      deployment_id: deploymentId,
    }),
  executions: (id: string, environment: string) =>
    request<ExecutionEntry[]>("GET", inEnvironment(`/bots/${id}/executions`, environment)),
  botStats: (id: string, environment: string, days = 14) =>
    request<BotUsageStats>("GET", inEnvironment(`/bots/${id}/stats?days=${days}`, environment)),
  botAnalytics: (id: string, environment: string, range: AnalyticsRange) =>
    request<BotAnalytics>(
      "GET",
      inEnvironment(`/bots/${id}/analytics?range=${range}`, environment),
    ),
  botHealth: (id: string, environment: string) =>
    request<BotHealth>("GET", inEnvironment(`/bots/${id}/analytics/health`, environment)),
  /** A page of runs; `before` is the last run of the page before. */
  botRuns: (id: string, environment: string, filters: RunFilters, before: number | null) => {
    const query = new URLSearchParams({ status: filters.status, sort: filters.sort });
    if (filters.q) query.set("q", filters.q);
    if (before !== null) query.set("before", String(before));
    return request<RunPage<ExecutionEntry>>(
      "GET",
      inEnvironment(`/bots/${id}/analytics/runs?${query}`, environment),
    );
  },
  botLogs: (
    id: string,
    environment: string,
    filters: { errors: boolean; q: string },
    before: number | null,
  ) => {
    const query = new URLSearchParams({ errors: String(filters.errors) });
    if (filters.q) query.set("q", filters.q);
    if (before !== null) query.set("before", String(before));
    return request<RunPage<RunLogEntry>>(
      "GET",
      inEnvironment(`/bots/${id}/analytics/logs?${query}`, environment),
    );
  },
  botRun: (id: string, runId: number) =>
    request<RunTrace>("GET", `/bots/${id}/analytics/runs/${runId}`),
  /** What a program may contain, or the exact schema of what is named. */
  programFormat: (names: readonly string[]) =>
    request<ProgramFormat>(
      "GET",
      names.length > 0
        ? `/program-format?names=${encodeURIComponent(names.join(","))}`
        : "/program-format",
    ),
  /** Checks a program as saving it would, and saves nothing. */
  checkProgram: (id: string, program: unknown) =>
    request<ProgramCheck>("POST", `/bots/${id}/program/check`, { program }),
  outgoingWebhooks: (id: string) =>
    request<OutgoingWebhook[]>("GET", `/bots/${id}/outgoing-webhooks`),
  createOutgoingWebhook: (id: string, webhook: NewOutgoingWebhook) =>
    request<OutgoingWebhookWithSecret>("POST", `/bots/${id}/outgoing-webhooks`, webhook),
  updateOutgoingWebhook: (
    id: string,
    webhookId: string,
    changes: Partial<NewOutgoingWebhook> & { enabled?: boolean },
  ) => request<OutgoingWebhook>("PATCH", `/bots/${id}/outgoing-webhooks/${webhookId}`, changes),
  deleteOutgoingWebhook: (id: string, webhookId: string) =>
    request<void>("DELETE", `/bots/${id}/outgoing-webhooks/${webhookId}`),
  renewOutgoingWebhookSecret: (id: string, webhookId: string) =>
    request<OutgoingWebhookWithSecret>("POST", `/bots/${id}/outgoing-webhooks/${webhookId}/secret`),
  testOutgoingWebhook: (id: string, webhookId: string) =>
    request<WebhookDelivery>("POST", `/bots/${id}/outgoing-webhooks/${webhookId}/test`),
  webhookDeliveries: (id: string, webhookId: string) =>
    request<WebhookDelivery[]>("GET", `/bots/${id}/outgoing-webhooks/${webhookId}/deliveries`),
  replayWebhookDelivery: (id: string, webhookId: string, deliveryId: string) =>
    request<WebhookDelivery>(
      "POST",
      `/bots/${id}/outgoing-webhooks/${webhookId}/deliveries/${deliveryId}/replay`,
    ),
  botWebhooks: (id: string, environment: string) =>
    request<BotWebhookSummary[]>("GET", inEnvironment(`/bots/${id}/webhooks`, environment)),
  setWebhookSecret: (
    id: string,
    environment: string,
    name: string,
    payload: { secret?: string; generate?: boolean },
  ) =>
    request<SetWebhookSecretResponse>(
      "PUT",
      inEnvironment(`/bots/${id}/webhooks/${name}/secret`, environment),
      payload,
    ),
  deleteWebhookSecret: (id: string, environment: string, name: string) =>
    request<void>("DELETE", inEnvironment(`/bots/${id}/webhooks/${name}/secret`, environment)),
  botSecrets: (id: string, environment: string) =>
    request<BotSecretSummary[]>("GET", inEnvironment(`/bots/${id}/secrets`, environment)),
  setBotSecret: (id: string, environment: string, name: string, secret: string) =>
    request<BotSecretSummary>(
      "PUT",
      inEnvironment(`/bots/${id}/secrets/${encodeURIComponent(name)}`, environment),
      { secret },
    ),
  deleteBotSecret: (id: string, environment: string, name: string) =>
    request<void>(
      "DELETE",
      inEnvironment(`/bots/${id}/secrets/${encodeURIComponent(name)}`, environment),
    ),
  plans: () => request<PlanOffer[]>("GET", "/billing/plans"),
  billingStatus: (id: string) => request<BillingStatus>("GET", `/billing/bots/${id}`),
  setCreditCap: (id: string, capCents: number | null) =>
    request<BillingStatus>("PUT", `/billing/bots/${id}/credit-cap`, { cap_cents: capCents }),
  checkout: (botId: string, plan: Plan, interval: BillingInterval) =>
    request<{ url: string }>("POST", "/billing/checkout", { bot_id: botId, plan, interval }),
  accountBilling: () => request<AccountBilling>("GET", "/billing/account"),
  buyCredits: (amountCents: number) =>
    request<{ url: string }>("POST", "/billing/credits", { amount_cents: amountCents }),
  billingPortal: () => request<{ url: string }>("POST", "/billing/portal"),
  referral: () => request<AccountReferral>("GET", "/account/referral"),
  mediaPage: (botId: string, search: string, after: string | null = null) =>
    request<MediaPage>(
      "GET",
      `/bots/${botId}/media?${new URLSearchParams({ q: search, ...(after ? { after } : {}) }).toString()}`,
    ),
  media: (botId: string, id: string) => request<Media>("GET", `/bots/${botId}/media/${id}`),
  beginMediaUpload: (botId: string, upload: MediaUploadRequest) =>
    request<{ media: Media } | { upload: { id: string; url: string } }>(
      "POST",
      `/bots/${botId}/media`,
      upload,
    ),
  completeMediaUpload: (botId: string, id: string) =>
    request<Media>("POST", `/bots/${botId}/media/${id}/complete`),
  renameMedia: (botId: string, id: string, name: string) =>
    request<Media>("PATCH", `/bots/${botId}/media/${id}`, { name }),
  mediaUses: (botId: string, id: string) =>
    request<MediaUses>("GET", `/bots/${botId}/media/${id}/uses`),
  deleteMedia: (botId: string, id: string) => request<void>("DELETE", `/bots/${botId}/media/${id}`),
  redeemPromo: (code: string) => request<PromoRedeemResult>("POST", "/account/promo", { code }),
  personalTokens: () => request<PersonalToken[]>("GET", "/account/tokens"),
  createPersonalToken: (token: NewPersonalToken) =>
    request<CreatedPersonalToken>("POST", "/account/tokens", token),
  revokePersonalToken: (id: string) => request<void>("DELETE", `/account/tokens/${id}`),
  appConnections: () => request<AppConnection[]>("GET", "/account/connections"),
  disconnectApp: (id: string) => request<void>("DELETE", `/account/connections/${id}`),
  /** `query` is the query string the application sent its user with, `?` included. */
  reviewAuthorization: (query: string) =>
    request<AuthorizationReview>("GET", `/oauth/authorization${query}`),
  answerAuthorization: (query: string, decision: AuthorizationDecision) =>
    request<{ redirect_to: string }>("POST", `/oauth/authorization${query}`, decision),
};

export const LOGIN_URL = "/api/auth/login";

/** The link that adds a bot to a server, with its slash commands and the given permissions. */
export function inviteUrl(
  applicationId: string,
  permissions = DISBLOCK_BOT_PERMISSIONS,
  guildId?: string,
): string {
  return discordInviteUrl({ clientId: applicationId, permissions, guildId });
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
