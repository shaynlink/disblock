import type {
  AccountBilling,
  AccountReferral,
  BillingStatus,
  MediaUploadRequest,
  Plan,
  PlanOffer,
  ProgramCheck,
  ProgramFormat,
  PromoRedeemResult,
} from "./api.ts";
import { ApiError, PLANS } from "./api.ts";
import { type Media, mediaAddress, type MediaPage, type MediaUses } from "./lib/media.ts";
import { computeUsageStatsFromEntries } from "./blocks/activity.ts";
import { PLAN_GRID, gridLimits } from "./data/planGrid.ts";
import { starterWorkspace } from "./blocks/blocks.ts";
import { analyticsAnswer } from "./devMockAnalytics.ts";
import type { RemoteDraft, RemoteDraftState } from "./lib/drafts.ts";
import type {
  AppConnection,
  AuthorizationReview,
  Bot,
  BotSuspension,
  BotDeployment,
  BotDetail,
  BotEnvironment,
  BotIntents,
  BotPresence,
  BotResources,
  BotServer,
  BotServerDetails,
  BotServerPage,
  BotVersionDetail,
  BotVersionSummary,
  BotWebhookSummary,
  CommandTarget,
  CommandTargetInput,
  EnvironmentInstallation,
  Installation,
  EnvironmentCommand,
  ExecutionEntry,
  NewOutgoingWebhook,
  NewPersonalToken,
  OutgoingWebhook,
  PersonalToken,
  Program,
  RestoredProgram,
  SavedProgram,
  SetWebhookSecretResponse,
  User,
  WebhookDelivery,
} from "./types.ts";

const DEV_MOCK_STORAGE_KEY = "disblock_dev_mock";

const DEMO_BOT_ID = "11111111-1111-1111-1111-111111111111";

/** Webhooks have their own origin; locally the API serves it on the loopback address. */
function mockWebhookUrl(botId: string, name: string): string {
  return `http://127.0.0.1:8080/webhooks/${botId}/${name}`;
}

const INITIAL_PROGRAM: Program = {
  handlers: [
    {
      trigger: { type: "slash_command", name: "hello", description: "Say hello", options: [] },
      actions: [{ type: "reply", content: "Hello {user}! Welcome to Discord.", ephemeral: false }],
    },
  ],
};

const RICH_TICKET_WORKSPACE = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: "slash_command",
        id: "demo_ticket_cmd",
        x: 40,
        y: 40,
        fields: { NAME: "ticket", DESCRIPTION: "Open a support ticket" },
        inputs: {
          ACTIONS: {
            block: {
              type: "create_channel",
              id: "demo_create_ch",
              fields: {
                KIND: "text",
                NAME: "ticket-{user.name}",
                CATEGORY_ID: "",
                TOPIC: "Ticket for {user}",
                SLOWMODE_SECONDS: 5,
              },
              next: {
                block: {
                  type: "reply",
                  id: "demo_reply",
                  fields: {
                    CONTENT: "Opened {created.channel} for {user}!",
                    EPHEMERAL: true,
                  },
                },
              },
            },
          },
        },
      },
    ],
  },
};

const RICH_TICKET_PROGRAM: Program = {
  handlers: [
    {
      trigger: {
        type: "slash_command",
        name: "ticket",
        description: "Open a support ticket",
        options: [],
      },
      actions: [
        {
          type: "create_channel",
          name: "ticket-{user.name}",
          kind: "text",
          topic: "Ticket for {user}",
          slowmode_seconds: 5,
        },
        {
          type: "reply",
          content: "Opened {created.channel} for {user}!",
          ephemeral: true,
        },
      ],
    },
  ],
};

interface MockVersionRecord {
  detail: BotVersionDetail;
}

const MOCK_DRAFT_KEY = "disblock_dev_mock_draft";

/** The account's copy of the draft, kept across reloads of the tab as the server would. */
function createMockDraft() {
  const storage = typeof sessionStorage === "undefined" ? null : sessionStorage;
  let draft = JSON.parse(storage?.getItem(MOCK_DRAFT_KEY) ?? "null") as RemoteDraft | null;
  return {
    read: () => structuredClone(draft),
    write(next: RemoteDraft) {
      draft = next;
      storage?.setItem(MOCK_DRAFT_KEY, JSON.stringify(next));
    },
    remove() {
      draft = null;
      storage?.removeItem(MOCK_DRAFT_KEY);
    },
  };
}

export interface DevMockHandler {
  request<T>(method: string, path: string, body?: unknown): Promise<T>;
}

/**
 * Creates an in-memory mock implementation of the Disblock HTTP API for local
 * UI inspection and tests without requiring a Discord OAuth session.
 */
export function createDevMockHandler(
  plan: Plan = "pro",
  account: MockAccount = "default",
  suspended: BotSuspension["reason"] | null = null,
  gatewayGrace = true,
  tokenRejected = false,
  apiVersion: ApiVersion | null = null,
): DevMockHandler {
  const waitlisted = account === "waitlisted";
  const user: User = {
    id: "00000000-0000-0000-0000-000000000001",
    discord_id: "123456789012345678",
    username: "DevTester",
    avatar: null,
    admitted: !waitlisted,
    waitlist_position: waitlisted ? 3 : null,
    cloud: true,
  };

  let creditCapCents: number | null = null;

  let bot: BotDetail = {
    id: DEMO_BOT_ID,
    application_id: "987654321098765432",
    name: "Disblock Demo Bot",
    avatar: null,
    enabled: tokenRejected,
    status: tokenRejected ? "error" : "stopped",
    status_detail: null,
    status_detail_fr: null,
    token_rejected: tokenRejected,
    presence: {
      status: "online",
      activity_type: "watching",
      activity_text: "for /hello",
    },
    created_at: hoursAgo(96),
    interactions_verified_at: hoursAgo(95),
    suspension: suspended && {
      reason: suspended,
      at: hoursAgo(1),
      note: suspended === "admin" ? "Spam reported in several servers." : null,
    },
    workspace: structuredClone(starterWorkspace("en")),
    program_version: 2,
    program: structuredClone(INITIAL_PROGRAM),
    latest_version: null,
    unopened_version: null,
  };

  const mockDraft = createMockDraft();
  const versions: MockVersionRecord[] = [
    {
      detail: {
        id: 2,
        version: 2,
        summary: "/hello — Say hello",
        handler_count: 1,
        subflow_count: 0,
        has_blocks: true,
        created_at: new Date("2026-11-29T12:05:00Z").toISOString(),
        workspace: structuredClone(starterWorkspace("en")),
        program: structuredClone(INITIAL_PROGRAM),
      },
    },
    {
      detail: {
        id: 1,
        version: 1,
        summary: "/ticket — Ticket channel setup",
        handler_count: 1,
        subflow_count: 0,
        has_blocks: true,
        created_at: new Date("2026-11-29T11:30:00Z").toISOString(),
        workspace: structuredClone(RICH_TICKET_WORKSPACE),
        program: structuredClone(RICH_TICKET_PROGRAM),
      },
    },
  ];
  const webhookSecrets = new Set<string>();
  // Keep only metadata in the browser mock too: even development mode should never retain a
  // reusable secret plaintext after the simulated save completes.
  const botSecrets = new Map<string, string>();
  let nextVersionId = 3;

  let personalTokens: PersonalToken[] = [
    {
      id: "33333333-3333-3333-3333-333333333331",
      name: "Deploys from GitHub",
      hint: "x7Qa",
      scopes: ["bots:read", "deploy:test"],
      bot_ids: [DEMO_BOT_ID],
      created_at: hoursAgo(24 * 20),
      expires_at: hoursAgo(-24 * 70),
      last_used_at: hoursAgo(3),
    },
  ];
  let appConnections: AppConnection[] = [
    {
      id: "33333333-3333-3333-3333-333333333332",
      client_name: "Demo assistant",
      client_host: "assistant.example.com",
      scopes: ["bots:read", "logs:read"],
      bot_ids: null,
      created_at: hoursAgo(24 * 5),
      last_used_at: hoursAgo(1),
    },
  ];

  const intents: BotIntents = { members: true, message_content: true };

  const resources: BotResources = {
    guilds: [
      {
        id: "111222333444555666",
        name: "Disblock Dev Guild",
        icon: null,
        channels: [
          { id: "222333444555666777", name: "general", kind: "text", parent_id: null },
          { id: "222333444555666778", name: "tickets", kind: "text", parent_id: null },
          { id: "222333444555666779", name: "mod-logs", kind: "text", parent_id: null },
          { id: "222333444555666780", name: "Voice Lobby", kind: "voice", parent_id: null },
        ],
        roles: [
          { id: "333444555666777888", name: "Moderator", color: 0x3b82f6, managed: false },
          { id: "333444555666777889", name: "VIP", color: 0x22c55e, managed: false },
        ],
        members: [
          { id: "444555666777888999", name: "Alice", username: "alice" },
          { id: "444555666777889000", name: "Bob", username: "bob" },
        ],
      },
    ],
  };

  // Two pages as the server cuts them, so the page's "load more" can be tried.
  const serverPages: BotServer[][] = [
    [
      {
        id: "111222333444555666",
        name: "Disblock Dev Guild",
        icon: null,
        members: 1284,
        online: 312,
        permissions: "8",
        runs: 1840,
      },
      {
        id: "613425648685547541",
        name: "Pixel Arcade",
        icon: null,
        members: 18450,
        online: 4021,
        permissions: "68608",
        runs: 326,
      },
      {
        id: "902144365812334592",
        name: "Study Hall",
        icon: null,
        members: 96,
        online: 11,
        permissions: "268520512",
        runs: 0,
      },
    ],
    [
      {
        id: "1184203377421836288",
        name: "Night Owls",
        icon: null,
        members: 730,
        online: 158,
        permissions: "268520512",
        runs: 52,
      },
    ],
  ];
  const serverDetails = (server: BotServer): BotServerDetails => ({
    id: server.id,
    description:
      server.permissions === "8" ? "Where Disblock bots are tried before release." : null,
    owner_id: "444555666777888999",
    owner_name: "Alice",
    bot: {
      nickname: server.permissions === "8" ? "Helper" : null,
      joined_at: hoursAgo(24 * 40),
      roles:
        server.runs === 0
          ? []
          : [
              { id: "333444555666777888", name: "Moderator", color: 0x3b82f6, managed: false },
              { id: "333444555666777890", name: "Disblock Demo Bot", color: 0, managed: true },
            ],
    },
    preferred_locale: "en-US",
    boosts: 7,
    boost_level: 2,
    roles: 14,
    channels: 32,
    activity: {
      days: 30,
      runs: server.runs,
      failed_runs: Math.round(server.runs / 50),
      avg_duration_ms: server.runs === 0 ? 0 : 84,
      last_run_at: server.runs === 0 ? null : hoursAgo(0.4),
      top_triggers:
        server.runs === 0
          ? []
          : [
              { trigger: "/ticket", runs: Math.round(server.runs * 0.6) },
              { trigger: "member join", runs: Math.round(server.runs * 0.3) },
            ],
    },
  });

  const executions: ExecutionEntry[] = [
    {
      id: 6,
      trigger: "/ticket",
      success: true,
      error: null,
      error_fr: null,
      duration_ms: 42,
      created_at: hoursAgo(0.1),
    },
    {
      id: 5,
      trigger: "audit log entry created",
      success: false,
      error:
        "Missing Permissions (HTTP 403): bot needs Manage Webhooks in #mod-logs to execute relay webhook 123456789012345688.",
      error_fr:
        "Missing Permissions (HTTP 403) : le bot a besoin de Gérer les webhooks dans #mod-logs pour exécuter le webhook 123456789012345688.",
      duration_ms: 118,
      created_at: hoursAgo(0.4),
    },
    {
      id: 4,
      trigger: "member join",
      success: true,
      error: null,
      error_fr: null,
      duration_ms: 19,
      created_at: hoursAgo(2),
    },
    {
      id: 3,
      trigger: "/ticket",
      success: false,
      error: "Channel category 999888777666555444 was not found on this server.",
      error_fr: "La catégorie 999888777666555444 est introuvable sur ce serveur.",
      duration_ms: 85,
      created_at: hoursAgo(26),
    },
    {
      id: 2,
      trigger: "/hello",
      success: true,
      error: null,
      error_fr: null,
      duration_ms: 11,
      created_at: hoursAgo(28),
    },
    {
      id: 1,
      trigger: "/hello",
      success: true,
      error: null,
      error_fr: null,
      duration_ms: 14,
      created_at: hoursAgo(72),
    },
  ];

  const summaryOf = (detail: BotVersionDetail): BotVersionSummary => ({
    id: detail.id,
    version: detail.version,
    summary: detail.summary,
    handler_count: detail.handler_count,
    subflow_count: detail.subflow_count,
    has_blocks: detail.has_blocks,
    created_at: detail.created_at,
  });
  // A version saved through the API: a program, without blocks, that is online nowhere.
  const saveThroughApi = (): void => {
    const latest = structuredClone(versions[0].detail.program);
    const program: Program = {
      ...latest,
      handlers: [
        ...latest.handlers,
        {
          trigger: {
            type: "slash_command",
            name: "bye",
            description: "Say goodbye",
            options: [],
          },
          actions: [{ type: "reply", content: "See you soon {user}!", ephemeral: false }],
        },
      ],
    };
    const version = nextVersionId++;
    versions.unshift({
      detail: {
        id: version,
        version,
        summary: `${program.handlers.length} triggers (/hello, /bye)`,
        handler_count: program.handlers.length,
        subflow_count: program.subflows?.length ?? 0,
        has_blocks: false,
        created_at: new Date().toISOString(),
        workspace: null,
        program,
      },
    });
  };

  let connectedAt: number | null = null;

  // Production runs the latest saved version, as after a save without a test environment.
  let deployedVersionId = versions[0].detail.id;
  if (apiVersion === "saved") {
    saveThroughApi();
  }
  let awaitsApiVersion = apiVersion === "meanwhile";
  /** Someone else saves while the bot is open: found out by the first save or by the history. */
  const saveMeanwhile = (): void => {
    if (awaitsApiVersion) {
      awaitsApiVersion = false;
      saveThroughApi();
      rememberApiVersion();
    }
  };
  let nextDeploymentId = 3;
  const deployments: BotDeployment[] = [2, 1].map((versionId, index) => ({
    id: versionId,
    version_id: versionId,
    version: versionId,
    deployed_by: user.id,
    outcome: "succeeded",
    detail: null,
    detail_fr: null,
    discord_payload: {},
    created_at: hoursAgo(24 * (index + 1)),
  }));
  const deployVersion = (versionId: number): void => {
    const version = versions.find((item) => item.detail.id === versionId)?.detail;
    if (!version) {
      throw new Error("version not found");
    }
    deployedVersionId = versionId;
    deployments.unshift({
      id: nextDeploymentId++,
      version_id: versionId,
      version: version.version,
      deployed_by: user.id,
      outcome: "succeeded",
      detail: null,
      detail_fr: null,
      discord_payload: {},
      created_at: new Date().toISOString(),
    });
  };
  // The test application, once connected.
  let testEnvironment: BotEnvironment | null = null;
  const productionEnvironment = (): BotEnvironment => ({
    id: bot.id,
    slug: "production",
    application_id: bot.application_id,
    deployed_version_id: deployedVersionId,
    deployed_version:
      versions.find((item) => item.detail.id === deployedVersionId)?.detail.version ?? null,
    status: bot.status,
    status_detail: bot.status_detail,
    status_detail_fr: bot.status_detail_fr,
    token_rejected: bot.token_rejected,
    updated_at: deployments[0]?.created_at ?? bot.created_at,
  });
  // Where the production application can be installed, as its Developer Portal says.
  let applicationInstallation: Installation = { guild_install: true, user_install: false };
  const productionInstallation = (): EnvironmentInstallation => ({
    application: { ...applicationInstallation },
    required: { guild_install: slashCommandNames().length > 0, user_install: false },
  });
  // Servers each production command is registered in, keyed by `kind:name`.
  const guildTargets = new Map<string, string[]>();
  const slashCommandNames = (): string[] =>
    bot.program.handlers.flatMap((handler) =>
      handler.trigger.type === "slash_command" ? [handler.trigger.name] : [],
    );
  const productionCommands = (): EnvironmentCommand[] =>
    slashCommandNames().flatMap((name) => {
      const guilds = guildTargets.get(`chat_input:${name}`) ?? [null];
      return guilds.map((guildId) => ({
        discord_command_id: `mock-${name}-${guildId ?? "global"}`,
        guild_id: guildId,
        name,
        kind: "chat_input",
        scope: guildId ? "guild" : "global",
        command_payload: {},
        updated_at: deployments[0]?.created_at ?? bot.created_at,
      }));
    });
  const productionTargets = (): CommandTarget[] =>
    slashCommandNames().map((name) => ({
      kind: "chat_input",
      name,
      targetable: true,
      guild_ids: guildTargets.get(`chat_input:${name}`) ?? [],
    }));

  const botSummary = (): Bot => ({
    id: bot.id,
    application_id: bot.application_id,
    name: bot.name,
    avatar: bot.avatar,
    enabled: bot.enabled,
    status: bot.status,
    status_detail: bot.status_detail,
    status_detail_fr: bot.status_detail_fr,
    token_rejected: bot.token_rejected,
    presence: structuredClone(bot.presence),
    created_at: bot.created_at,
    interactions_verified_at: bot.interactions_verified_at,
    suspension: bot.suspension && { ...bot.suspension },
  });

  const cloud = new Map<string, Media>();
  const awaited = new Map<string, MediaUploadRequest>();
  const sources = new Map<string, string>();
  /** The bot's Cloud. The dev server keeps the files themselves (`mockStoragePlugin`). */
  const mockCloud = (method: string, path: string, body: unknown): unknown => {
    const url = new URL(path, "http://mock");
    const [, , , , id, action] = url.pathname.split("/");
    if (!id && method === "GET") {
      const search = (url.searchParams.get("q") ?? "").toLowerCase();
      const items = [...cloud.values()].toReversed();
      const page: MediaPage = {
        items: items.filter(({ name }) => name.toLowerCase().includes(search)),
        next: null,
        usage: {
          bytes: items.reduce((total, { bytes }) => total + bytes, 0),
          files: items.length,
          quota: gridLimits("free").cloud,
        },
      };
      return page;
    }
    if (!id && method === "POST") {
      const upload = body as MediaUploadRequest;
      const known = cloud.get(sources.get(upload.source_sha256) ?? "");
      if (known) {
        return { media: known };
      }
      const uploadId = crypto.randomUUID();
      awaited.set(uploadId, upload);
      return { upload: { id: uploadId, url: `/mock-storage/${uploadId}` } };
    }
    const upload = awaited.get(id ?? "");
    if (id && upload && action === "complete") {
      awaited.delete(id);
      sources.set(upload.source_sha256, id);
      const media: Media = {
        id,
        name: upload.name,
        content_type: upload.content_type,
        bytes: upload.bytes,
        width: 640,
        height: 480,
        created_at: new Date().toISOString(),
      };
      cloud.set(id, media);
      return media;
    }
    const media = cloud.get(id ?? "");
    if (!media) {
      throw new ApiError(404, "not found");
    }
    if (action === "uses") {
      const isUsed = JSON.stringify([bot.workspace, mockDraft.read()]).includes(
        mediaAddress(media.id),
      );
      const uses: MediaUses = { live: false, drafted: isUsed };
      return uses;
    }
    if (method === "PATCH") {
      media.name = (body as { name: string }).name;
      return { ...media };
    }
    if (method === "DELETE") {
      cloud.delete(media.id);
      return null;
    }
    return media;
  };

  return {
    async request<T>(method: string, path: string, body?: unknown): Promise<T> {
      if (method === "GET" && path === "/me") {
        return user as T;
      }
      if (method === "POST" && path === "/auth/logout") {
        setDevMockEnabled(false);
        return undefined as T;
      }
      if (method === "GET" && path === "/bots") {
        return [botSummary()] as T;
      }
      if (method === "POST" && path === "/bots") {
        // Connecting reuses the mock bot, waiting for Discord's endpoint check
        // until the owner has had time to paste the URL.
        bot = { ...bot, interactions_verified_at: null };
        connectedAt = Date.now();
        return botSummary() as T;
      }
      if (method === "GET" && path === `/bots/${bot.id}`) {
        if (
          connectedAt !== null &&
          !bot.interactions_verified_at &&
          Date.now() - connectedAt >= MOCK_ENDPOINT_CHECK_MS
        ) {
          bot = { ...bot, interactions_verified_at: new Date().toISOString() };
        }
        const latest = versions[0].detail;
        const detail: BotDetail = structuredClone({
          ...bot,
          latest_version: latest.version,
          unopened_version: latest.has_blocks
            ? null
            : { program: latest.program, online: deployedVersionId === latest.id },
        });
        return detail as T;
      }
      if (method === "PATCH" && path === `/bots/${bot.id}`) {
        const payload = body as { enabled?: boolean } | undefined;
        const enabled = Boolean(payload?.enabled);
        const running = bot.token_rejected ? "error" : "online";
        bot = { ...bot, enabled, status: enabled ? running : "stopped" };
        return undefined as T;
      }
      if (method === "POST" && path === `/bots/${bot.id}/resume`) {
        if (bot.suspension?.reason !== "rate_limit") {
          throw new Error("Only a per-minute limit suspension can be resumed by its owner");
        }
        bot = { ...bot, suspension: null, status: bot.enabled ? "online" : "stopped" };
        return undefined as T;
      }
      if (method === "PUT" && path === `/bots/${bot.id}/presence`) {
        const payload = (body ?? {}) as Partial<BotPresence>;
        const status = payload.status ?? "online";
        const activityType = payload.activity_type ?? "none";
        const rawText = (payload.activity_text ?? "").trim();
        if (activityType !== "none" && !rawText) {
          throw new Error("Enter activity text or choose None for activity type.");
        }
        if (rawText.length > 128) {
          throw new Error("Activity text must be 128 characters or fewer.");
        }
        bot = {
          ...bot,
          presence: {
            status,
            activity_type: activityType,
            activity_text: activityType === "none" ? "" : rawText,
          },
        };
        return botSummary() as T;
      }
      if (method === "PUT" && path === `/bots/${bot.id}/token`) {
        const payload = (body ?? {}) as { token?: string };
        const token = (payload.token ?? "")
          .trim()
          .replace(/^Bot\s+/i, "")
          .trim();
        if (!token || /\s/.test(token)) {
          throw new Error("Paste the bot token from the Discord developer portal.");
        }
        if (token === "different-app-token") {
          throw new Error(
            "This token belongs to a different Discord application. Paste a reset token for this bot, or add the other bot from the dashboard.",
          );
        }
        bot = {
          ...bot,
          status: bot.enabled ? "online" : bot.status,
          status_detail: null,
          status_detail_fr: null,
          token_rejected: false,
        };
        return botSummary() as T;
      }
      if (method === "GET" && path === `/bots/${bot.id}/intents`) {
        if (bot.token_rejected) {
          throw new Error("Discord rejected the bot token: it was probably reset");
        }
        return intents as T;
      }
      if (method === "GET" && path === `/bots/${bot.id}/resources`) {
        return resources as T;
      }
      const serversPath = `/bots/${bot.id}/servers`;
      if (method === "GET" && path.startsWith(serversPath)) {
        const [address, search] = path.split("?");
        const params = new URLSearchParams(search);
        const inTest = params.get("environment") === "test";
        if (address === serversPath) {
          const index = params.has("after") ? 1 : 0;
          const servers = inTest ? serverPages[0].slice(0, 1) : serverPages[index];
          const page: BotServerPage = {
            servers,
            next: inTest || index === 1 ? null : servers[servers.length - 1].id,
            days: 30,
          };
          return page as T;
        }
        const server = serverPages
          .flat()
          .find((candidate) => address === `${serversPath}/${candidate.id}`);
        if (!server) {
          throw new Error("Discord did not return this server");
        }
        return serverDetails(server) as T;
      }
      if (method === "GET" && path === `/bots/${bot.id}/capabilities`) {
        const { discordCapabilityRegistry } = await import("./blocks/discordCapabilities.ts");
        return { program_version: 2, registry: discordCapabilityRegistry, intents } as T;
      }
      if (method === "PUT" && path === `/bots/${bot.id}/program`) {
        const payload = body as {
          version?: number;
          workspace: object;
          program: Program;
          base_version?: number | null;
        };
        if (payload.version !== 2) {
          throw new Error(
            "this editor requires program version 2; reset the workspace before saving",
          );
        }
        saveMeanwhile();
        const latest = versions[0].detail.version;
        if (typeof payload.base_version === "number" && payload.base_version !== latest) {
          const { ApiError } = await import("./api.ts");
          throw new ApiError(409, `version ${latest} was saved in the meantime`, {
            code: "version_conflict",
            version: latest,
          });
        }
        bot = {
          ...bot,
          workspace: structuredClone(payload.workspace),
          program: structuredClone(payload.program),
        };
        const versionNum = nextVersionId++;
        const firstTrigger = payload.program.handlers[0]?.trigger;
        const summary =
          firstTrigger?.type === "slash_command"
            ? `/${firstTrigger.name} — ${firstTrigger.description}`
            : `Saved ${payload.program.handlers.length} handler(s)`;
        versions.unshift({
          detail: {
            id: versionNum,
            version: versionNum,
            summary,
            handler_count: payload.program.handlers.length,
            subflow_count: payload.program.subflows?.length ?? 0,
            has_blocks: true,
            created_at: new Date().toISOString(),
            workspace: structuredClone(payload.workspace),
            program: structuredClone(payload.program),
          },
        });
        deployVersion(versionNum);
        mockDraft.remove();
        const saved: SavedProgram = { environment: "production", version: versionNum };
        return saved as T;
      }
      if (path === `/bots/${bot.id}/draft`) {
        if (method === "GET") {
          const state: RemoteDraftState = {
            draft: mockDraft.read(),
            program_saved_at: versions[0]?.detail.created_at ?? null,
          };
          return state as T;
        }
        if (method === "PUT") {
          const { workspace, base_version } = body as {
            workspace: object;
            base_version: number | null;
          };
          const updated_at = new Date().toISOString();
          mockDraft.write({ workspace: structuredClone(workspace), base_version, updated_at });
          return { updated_at } as T;
        }
        if (method === "DELETE") {
          mockDraft.remove();
          return undefined as T;
        }
      }
      if (method === "GET" && path === `/bots/${bot.id}/versions`) {
        saveMeanwhile();
        return versions.map((item) => summaryOf(item.detail)) as T;
      }
      const versionMatch = /^\/bots\/[^/]+\/versions\/(\d+)$/.exec(path);
      if (method === "GET" && versionMatch) {
        const versionId = Number(versionMatch[1]);
        const found = versions.find((item) => item.detail.id === versionId);
        if (found) {
          return structuredClone(found.detail) as T;
        }
      }
      const restoreMatch = /^\/bots\/[^/]+\/versions\/(\d+)\/restore$/.exec(path);
      if (method === "POST" && restoreMatch) {
        const versionId = Number(restoreMatch[1]);
        const found = versions.find((item) => item.detail.id === versionId);
        if (found) {
          const restoredVersionNum = nextVersionId++;
          const made = body as { workspace: object } | undefined;
          const workspace = found.detail.workspace ?? made?.workspace ?? null;
          bot = {
            ...bot,
            workspace: structuredClone(workspace ?? bot.workspace),
            program: structuredClone(found.detail.program),
          };
          const created: BotVersionDetail = {
            ...structuredClone(found.detail),
            id: restoredVersionNum,
            version: restoredVersionNum,
            summary: `Restored v${found.detail.version}`,
            workspace: structuredClone(workspace),
            has_blocks: workspace !== null,
            created_at: new Date().toISOString(),
          };
          versions.unshift({ detail: created });
          deployVersion(created.id);
          mockDraft.remove();
          const response: RestoredProgram = {
            workspace: structuredClone(created.workspace),
            program: structuredClone(created.program),
            version: summaryOf(created),
            environment: "production",
          };
          return response as T;
        }
      }
      const environmentsPath = `/bots/${bot.id}/environments`;
      if (method === "GET" && path === environmentsPath) {
        return [productionEnvironment(), ...(testEnvironment ? [testEnvironment] : [])] as T;
      }
      if (method === "PUT" && path === `${environmentsPath}/test/token`) {
        testEnvironment = {
          ...productionEnvironment(),
          id: "00000000-0000-4000-8000-00000000007e",
          slug: "test",
          application_id: "100000000000000099",
          deployed_version_id: null,
          deployed_version: null,
          status: "stopped",
          updated_at: new Date().toISOString(),
        };
        return testEnvironment as T;
      }
      if (method === "DELETE" && path === `${environmentsPath}/test`) {
        if (!testEnvironment) {
          throw new Error("not found");
        }
        testEnvironment = null;
        return undefined as T;
      }
      if (
        method === "GET" &&
        ["deployments", "commands", "targets"].some(
          (part) => path === `${environmentsPath}/test/${part}`,
        )
      ) {
        return [] as T;
      }
      if (method === "GET" && path === `${environmentsPath}/test/installation`) {
        return productionInstallation() as T;
      }
      if (method === "GET" && path === `${environmentsPath}/production/deployments`) {
        return structuredClone(deployments) as T;
      }
      if (method === "GET" && path === `${environmentsPath}/production/commands`) {
        return productionCommands() as T;
      }
      if (method === "GET" && path === `${environmentsPath}/production/installation`) {
        return productionInstallation() as T;
      }
      if (method === "PUT" && path === `${environmentsPath}/production/installation`) {
        const wanted = body as Installation;
        if (!wanted.guild_install && !wanted.user_install) {
          throw new Error("a Discord application must allow at least one installation context");
        }
        applicationInstallation = { ...wanted };
        return productionInstallation() as T;
      }
      if (method === "GET" && path === `${environmentsPath}/production/targets`) {
        return productionTargets() as T;
      }
      if (method === "PUT" && path === `${environmentsPath}/production/targets`) {
        const inputs = (body as { targets: CommandTargetInput[] }).targets;
        guildTargets.clear();
        for (const input of inputs) {
          if (input.guild_ids.length > 0) {
            guildTargets.set(`${input.kind}:${input.name}`, [...input.guild_ids].sort());
          }
        }
        return productionTargets() as T;
      }
      if (method === "POST" && path === `${environmentsPath}/production/deploy`) {
        deployVersion((body as { version_id: number }).version_id);
        return undefined as T;
      }
      if (method === "POST" && path === `${environmentsPath}/production/rollback`) {
        const target = deployments.find(
          (deployment) => deployment.id === (body as { deployment_id: number }).deployment_id,
        );
        if (!target?.version_id) {
          throw new Error("deployment not found");
        }
        deployVersion(target.version_id);
        return undefined as T;
      }
      if (method === "GET" && path === `/bots/${bot.id}/executions`) {
        return executions as T;
      }
      if (method === "GET" && path === `/bots/${bot.id}/webhooks`) {
        const list: BotWebhookSummary[] = [];
        const seen = new Set<string>();
        for (const handler of bot.program.handlers) {
          if (handler.trigger.type === "webhook_received") {
            seen.add(handler.trigger.name);
            list.push({
              name: handler.trigger.name,
              url: mockWebhookUrl(bot.id, handler.trigger.name),
              signature_algorithm: handler.trigger.signature_algorithm ?? "none",
              signature_header: handler.trigger.signature_header ?? "",
              timestamp_header: handler.trigger.timestamp_header ?? "",
              has_secret: webhookSecrets.has(handler.trigger.name),
              configured_in_program: true,
            });
          }
        }
        for (const name of webhookSecrets) {
          if (!seen.has(name)) {
            list.push({
              name,
              url: mockWebhookUrl(bot.id, name),
              signature_algorithm: "none",
              signature_header: "",
              timestamp_header: "",
              has_secret: true,
              configured_in_program: false,
            });
          }
        }
        return list as T;
      }
      if (method === "GET" && path === `/bots/${bot.id}/secrets`) {
        return [...botSecrets.entries()]
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([name, updated_at]) => ({
            name,
            updated_at,
          })) as T;
      }
      const botSecretMatch = /^\/bots\/[^/]+\/secrets\/([^/]+)$/.exec(path);
      if (botSecretMatch) {
        const name = decodeURIComponent(botSecretMatch[1]!);
        if (method === "PUT") {
          const payload = body as { secret?: string } | undefined;
          if (!payload?.secret) throw new Error("Secret is required");
          const updated_at = new Date().toISOString();
          botSecrets.set(name, updated_at);
          return { name, updated_at } as T;
        }
        if (method === "DELETE") {
          botSecrets.delete(name);
          return undefined as T;
        }
      }
      const webhookSecretMatch = /^\/bots\/[^/]+\/webhooks\/([^/]+)\/secret$/.exec(path);
      if (webhookSecretMatch) {
        const name = decodeURIComponent(webhookSecretMatch[1]!);
        if (method === "PUT") {
          webhookSecrets.add(name);
          const payload = body as { secret?: string; generate?: boolean } | undefined;
          const generated =
            payload?.generate || !payload?.secret
              ? `whsec_demo_${Math.random().toString(16).slice(2, 18)}`
              : undefined;
          const resp: SetWebhookSecretResponse = {
            name,
            has_secret: true,
            ...(generated ? { secret: generated } : {}),
          };
          return resp as T;
        }
        if (method === "DELETE") {
          webhookSecrets.delete(name);
          return undefined as T;
        }
      }
      const analyticsPath = `/bots/${bot.id}/analytics`;
      if (method === "GET" && path.startsWith(analyticsPath)) {
        return analyticsAnswer(path.slice(analyticsPath.length), executions, {
          status: bot.status,
          token_rejected: bot.token_rejected,
          historyDays: gridLimits(plan).history_days,
        }) as T;
      }
      if (method === "GET" && path.startsWith(`/bots/${bot.id}/stats`)) {
        const query = path.includes("?") ? path.slice(path.indexOf("?")) : "";
        const days = Number(new URLSearchParams(query).get("days") ?? "14") || 14;
        return computeUsageStatsFromEntries(executions, days) as T;
      }
      if (method === "GET" && path === "/billing/plans") {
        const plans: PlanOffer[] = PLAN_GRID.plans;
        return plans as T;
      }
      if (path === `/billing/bots/${bot.id}` || path === `/billing/bots/${bot.id}/credit-cap`) {
        if (method === "PUT") {
          creditCapCents = (body as { cap_cents: number | null }).cap_cents;
        }
        const status: BillingStatus = {
          plan,
          limits: gridLimits(plan),
          status: plan === "free" ? null : "active",
          cancel_at_period_end: false,
          plan_set_by_admin: false,
          executions_this_month: executions.length,
          extra_executions: 1_000,
          credits_spent_cents: 50,
          monthly_credit_cap_cents: creditCapCents,
          approximate_guild_count: 3,
          // A Free bot created before plans: still in its gateway grace,
          // unless `?mockGrace=none` previews one created since.
          gateway_grace_until:
            plan === "free" && gatewayGrace
              ? new Date(Date.now() + 20 * 86_400_000).toISOString()
              : null,
        };
        return status as T;
      }
      if (method === "GET" && path.startsWith("/program-format")) {
        const named = new URLSearchParams(path.split("?")[1]).get("names")?.split(",");
        const format: ProgramFormat = named
          ? {
              described: Object.fromEntries(named.map((name) => [name, { type: "object" }])),
              $defs: {},
            }
          : { overview: "## Triggers\n- slash_command\n\n## Actions\n- reply\n" };
        return format as T;
      }
      if (method === "POST" && path === `/bots/${bot.id}/program/check`) {
        const { program } = body as { program: Program };
        const faulty = program.handlers.findIndex(({ actions }) => actions.length === 0);
        const check: ProgramCheck =
          faulty < 0
            ? { program: structuredClone(program) }
            : {
                error: {
                  code: "invalid_program",
                  message: "a trigger needs at least one action",
                  location: { handler: faulty },
                },
              };
        return check as T;
      }
      const outgoingMatch =
        /^\/bots\/[^/]+\/outgoing-webhooks(?:\/([^/]+)(?:\/(secret|test|deliveries)(?:\/([^/]+)\/replay)?)?)?$/.exec(
          path,
        );
      if (outgoingMatch) {
        const [, webhookId, part, deliveryId] = outgoingMatch;
        const answer = await mockOutgoingWebhooks(method, webhookId, part, deliveryId, body);
        return structuredClone(answer) as T;
      }
      if (method === "GET" && path === "/account/tokens") {
        return structuredClone(personalTokens) as T;
      }
      if (method === "POST" && path === "/account/tokens") {
        const { expires_in_days: days, ...asked } = body as NewPersonalToken;
        const created: PersonalToken = {
          ...asked,
          id: crypto.randomUUID(),
          hint: "mock",
          created_at: hoursAgo(0),
          expires_at: days === null ? null : hoursAgo(-24 * days),
          last_used_at: null,
        };
        personalTokens = [created, ...personalTokens];
        return { ...created, token: "disblock_pat_not-a-real-token-mock" } as T;
      }
      if (method === "DELETE" && path.startsWith("/account/tokens/")) {
        personalTokens = personalTokens.filter((token) => !path.endsWith(token.id));
        return undefined as T;
      }
      if (method === "GET" && path === "/account/connections") {
        return structuredClone(appConnections) as T;
      }
      if (method === "DELETE" && path.startsWith("/account/connections/")) {
        appConnections = appConnections.filter((connection) => !path.endsWith(connection.id));
        return undefined as T;
      }
      if (path.startsWith("/oauth/authorization")) {
        if (method === "POST") {
          return { redirect_to: "#answered" } as T;
        }
        const verified = new URLSearchParams(path.split("?")[1]).has("verified");
        const review: AuthorizationReview = {
          client_name: "Demo assistant",
          client_host: verified ? "assistant.example.com" : null,
          returns_to: verified ? "assistant.example.com" : null,
          scopes: ["bots:read", "logs:read", "programs:write", "deploy:production"],
          username: user.username,
        };
        return review as T;
      }
      if (method === "GET" && path === "/billing/account") {
        const account: AccountBilling = {
          balance_cents: 450,
          ledger: [
            {
              delta_cents: -50,
              reason: "executions",
              bot_id: bot.id,
              bot_name: bot.name,
              executions: 1_000,
              note: null,
              created_at: hoursAgo(5),
            },
            {
              delta_cents: 500,
              reason: "top_up",
              bot_id: null,
              bot_name: null,
              executions: null,
              note: null,
              created_at: hoursAgo(30),
            },
          ],
          top_ups_cents: [500, 1_000, 2_000],
          block_executions: 1_000,
          block_cents: 50,
          bots: [
            {
              id: bot.id,
              name: bot.name,
              plan,
              executions_this_month: executions.length,
              extra_executions: 1_000,
              monthly_executions: gridLimits(plan).monthly_executions,
            },
          ],
        };
        return account as T;
      }
      if (method === "POST" && path === "/billing/checkout") {
        return { url: `/bots/${bot.id}/billing?billing=success` } as T;
      }
      if (method === "POST" && path === "/billing/portal") {
        return { url: `/bots/${bot.id}/billing` } as T;
      }
      if (method === "POST" && path === "/billing/credits") {
        return { url: "/account/billing?credits=success" } as T;
      }
      if (method === "GET" && path === "/account/referral") {
        const referral: AccountReferral = {
          referral_code: "DEMOREF",
          referral_url: `${window.location.origin}/?ref=DEMOREF`,
          reward_cents: 500,
          annual_cap: 20,
          rewarded_this_year: 1,
          total_earned_cents: 500,
          pending_count: 1,
          rewarded_count: 1,
          referred_by_username: null,
          referrals: [
            {
              username: "al***",
              status: "rewarded",
              reward_cents: 500,
              created_at: hoursAgo(48),
              rewarded_at: hoursAgo(36),
            },
            {
              username: "bo***",
              status: "pending",
              reward_cents: 500,
              created_at: hoursAgo(4),
              rewarded_at: null,
            },
          ],
        };
        return referral as T;
      }
      if (method === "POST" && path === "/account/promo") {
        const { code } = (body ?? {}) as { code?: string };
        const normalized = (code ?? "").trim().toUpperCase();
        if (!normalized) {
          throw new Error("Promo code is required");
        }
        const promo: PromoRedeemResult = {
          code: normalized,
          campaign_name: "Demo Launch",
          credits_granted_cents: 500,
        };
        return promo as T;
      }
      if (method === "DELETE" && path === `/bots/${bot.id}`) {
        return undefined as T;
      }
      if (/^\/bots\/[^/]+\/media(?:[/?]|$)/.test(path)) {
        const answer = mockCloud(method, path, body);
        if (answer !== undefined) {
          return answer as T;
        }
      }
      throw new Error(`Unhandled dev mock API route: ${method} ${path}`);
    },
  };
}

let singletonHandler: DevMockHandler | null = null;

/** The mock user: an admitted account, or (`?mockAccount=waitlisted`) on the waiting list. */
export type MockAccount = "default" | "waitlisted";

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

let outgoingWebhooks: OutgoingWebhook[] = [
  {
    id: "22222222-2222-2222-2222-222222222222",
    url: "https://status.example.com/disblock",
    events: ["deployment.failed", "runs.failed"],
    enabled: true,
    over_limit: false,
    gave_up_at: null,
    failing_since: hoursAgo(5),
    created_at: hoursAgo(400),
  },
];
const webhookDeliveries = new Map<string, WebhookDelivery[]>([
  [
    "22222222-2222-2222-2222-222222222222",
    [
      {
        id: "33333333-3333-3333-3333-333333333333",
        event: "runs.failed",
        status: "pending",
        attempts: 4,
        response_status: 503,
        error: "the address answered 503",
        created_at: hoursAgo(5),
        next_attempt_at: hoursAgo(-2),
      },
      {
        id: "44444444-4444-4444-4444-444444444444",
        event: "deployment.failed",
        status: "delivered",
        attempts: 1,
        response_status: 204,
        error: null,
        created_at: hoursAgo(30),
        next_attempt_at: null,
      },
    ],
  ],
]);

/** The outgoing webhooks of the demo bot; what is sent arrives at once. */
async function mockOutgoingWebhooks(
  method: string,
  webhookId: string | undefined,
  part: string | undefined,
  deliveryId: string | undefined,
  body: unknown,
): Promise<unknown> {
  const secret = "whsec_not-a-real-secret-mock";
  const found = outgoingWebhooks.find((webhook) => webhook.id === webhookId);
  if (!webhookId) {
    if (method === "GET") {
      return outgoingWebhooks;
    }
    const created: OutgoingWebhook = {
      ...(body as NewOutgoingWebhook),
      id: crypto.randomUUID(),
      enabled: true,
      over_limit: false,
      gave_up_at: null,
      failing_since: null,
      created_at: hoursAgo(0),
    };
    outgoingWebhooks = [...outgoingWebhooks, created];
    return { ...created, secret };
  }
  if (!found) {
    const { ApiError } = await import("./api.ts");
    throw new ApiError(404, "not found");
  }
  if (part === "secret") {
    return { ...found, secret };
  }
  const deliveries = webhookDeliveries.get(found.id) ?? [];
  if (part === "deliveries" && method === "GET") {
    return deliveries;
  }
  if (part) {
    const replayed = deliveries.find((delivery) => delivery.id === deliveryId);
    const delivery: WebhookDelivery = {
      id: replayed?.id ?? crypto.randomUUID(),
      event: replayed?.event ?? "webhook.test",
      status: "delivered",
      attempts: 1,
      response_status: 204,
      error: null,
      created_at: replayed?.created_at ?? hoursAgo(0),
      next_attempt_at: null,
    };
    webhookDeliveries.set(
      found.id,
      replayed
        ? deliveries.map((item) => (item === replayed ? delivery : item))
        : [delivery, ...deliveries],
    );
    return delivery;
  }
  if (method === "DELETE") {
    outgoingWebhooks = outgoingWebhooks.filter((webhook) => webhook !== found);
    return undefined;
  }
  const updated = { ...found, ...(body as Partial<OutgoingWebhook>) };
  outgoingWebhooks = outgoingWebhooks.map((webhook) => (webhook === found ? updated : webhook));
  return updated;
}

/** `?mockSuspended=rate_limit|admin` previews a suspended bot. */
function mockSuspended(): BotSuspension["reason"] | null {
  const param = new URLSearchParams(window.location.search).get("mockSuspended");
  return param === "rate_limit" || param === "admin" ? param : null;
}

function mockAccount(): MockAccount {
  return new URLSearchParams(window.location.search).get("mockAccount") === "waitlisted"
    ? "waitlisted"
    : "default";
}

/** `?mockGrace=none` previews a Free bot without the gateway grace of bots created before plans. */
function mockGatewayGrace(): boolean {
  return new URLSearchParams(window.location.search).get("mockGrace") !== "none";
}

/** `?mockToken=rejected` previews a bot whose token Discord refuses. */
function mockTokenRejected(): boolean {
  return new URLSearchParams(window.location.search).get("mockToken") === "rejected";
}

/** When a version is saved through the API: before the bot is opened, or while it is. */
type ApiVersion = "saved" | "meanwhile";

/** `?mockApiVersion=saved|meanwhile` previews a version saved without blocks. */
function mockApiVersion(): ApiVersion | null {
  const param = new URLSearchParams(window.location.search).get("mockApiVersion");
  if (param !== "meanwhile") {
    return param === "saved" ? "saved" : null;
  }
  // It is still there once the page is reloaded.
  return window.sessionStorage.getItem(MOCK_API_VERSION_KEY) ? "saved" : "meanwhile";
}

const MOCK_API_VERSION_KEY = "disblock_dev_mock_api_version";

function rememberApiVersion(): void {
  if (typeof sessionStorage !== "undefined") {
    sessionStorage.setItem(MOCK_API_VERSION_KEY, "1");
  }
}

/** How long the mock takes to "receive" Discord's PING after a bot connects. */
const MOCK_ENDPOINT_CHECK_MS = 8000;

/** `?mockPlan=free` previews the dashboard of a Free bot, and so on for each plan; Pro otherwise. */
function mockPlan(): Plan {
  const param = new URLSearchParams(window.location.search).get("mockPlan");
  return PLANS.find((plan) => plan === param) ?? "pro";
}

/** Checks and persists explicit `?mock=1` / `?mock=0` opt-in during local development. */
export function isDevMockEnabled(): boolean {
  if (!import.meta.env.DEV || typeof window === "undefined") {
    return false;
  }
  const param = new URLSearchParams(window.location.search).get("mock");
  if (param === "1") {
    try {
      window.sessionStorage.setItem(DEV_MOCK_STORAGE_KEY, "1");
    } catch {
      // Ignore storage access errors.
    }
    return true;
  }
  if (param === "0") {
    setDevMockEnabled(false);
    return false;
  }
  try {
    return window.sessionStorage.getItem(DEV_MOCK_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setDevMockEnabled(enabled: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (enabled) {
      window.sessionStorage.setItem(DEV_MOCK_STORAGE_KEY, "1");
    } else {
      window.sessionStorage.removeItem(DEV_MOCK_STORAGE_KEY);
      singletonHandler = null;
    }
  } catch {
    // Ignore storage access errors.
  }
}

export type DevMockResult<T> = { handled: true; data: T } | { handled: false };

export async function tryDevMockRequest<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<DevMockResult<T>> {
  if (!isDevMockEnabled()) {
    return { handled: false };
  }
  singletonHandler ??= createDevMockHandler(
    mockPlan(),
    mockAccount(),
    mockSuspended(),
    mockGatewayGrace(),
    mockTokenRejected(),
    mockApiVersion(),
  );
  return { handled: true, data: await singletonHandler.request<T>(method, path, body) };
}
