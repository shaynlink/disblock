import type {
  AdminBot,
  AdminOverview,
  AdminReferralRow,
  AdminSettings,
  AdminUserListItem,
  AuditLogEntry,
  AuditPage,
  CampaignRow,
  CapacityUpdateRequest,
  CreateCampaignRequest,
  MarketingOverview,
  MonitoringOverview,
  Plan,
  ProviderReport,
  UpdateCampaignRequest,
  UserDossier,
  AdminUsersPage,
} from "./types.ts";

export interface AdminMockHandler {
  request<T>(method: string, path: string, body?: unknown): Promise<T>;
}

const hoursAgo = (hours: number): string =>
  new Date(Date.now() - Math.round(hours * 3_600_000)).toISOString();

const daysAgo = (days: number): string =>
  new Date(Date.now() - Math.round(days * 86_400_000)).toISOString();

const dateStr = (daysBack: number): string =>
  new Date(Date.now() - daysBack * 86_400_000).toISOString().slice(0, 10);

export function createAdminMockHandler(): AdminMockHandler {
  let settings: AdminSettings = {
    free_signups_open: true,
    max_active_free_bots: 500,
    free_executions_per_minute: 60,
    paid_executions_per_minute: 600,
    suspend_after_minutes: 5,
  };
  let capacityConfig: CapacityUpdateRequest = {
    monthly_infra_cost_cents: 4_200,
    free_bot_monthly_cost_cents: 12,
    target_gross_margin_pct: 65,
  };
  let waitingAccounts = 12;

  const ownerAliceId = "00000000-0000-0000-0000-0000000000u1";
  const ownerBobId = "00000000-0000-0000-0000-0000000000u2";
  const ownerCaraId = "00000000-0000-0000-0000-0000000000u3";
  const adminSelfId = "00000000-0000-0000-0000-000000000001";

  let bots: AdminBot[] = [
    {
      id: "00000000-0000-0000-0000-0000000000b1",
      owner_id: ownerAliceId,
      name: "Echo Loop",
      owner: "looper",
      plan: "free",
      runs_last_hour: 3_540,
      suspension: null,
    },
    {
      id: "00000000-0000-0000-0000-0000000000b2",
      owner_id: ownerBobId,
      name: "Guild Helper",
      owner: "helper",
      plan: "pro",
      runs_last_hour: 812,
      suspension: null,
    },
  ];

  const userRecords = new Map<string, UserDossier>([
    [
      ownerAliceId,
      {
        id: ownerAliceId,
        discord_id: "234567890123456789",
        username: "looper",
        avatar: null,
        created_at: daysAgo(18),
        updated_at: hoursAgo(2),
        admitted_at: daysAgo(18),
        waitlist_position: null,
        banned_at: null,
        ban_reason: null,
        banned_by_username: null,
        admin_note: "Runs a high-volume welcome bot in a 1.8k member server.",
        attribution: {
          signup_source: "discord",
          signup_medium: "community",
          signup_campaign: "launch_beta",
          signup_term: null,
          signup_content: "banner",
          signup_referrer: "https://top.gg",
          landing_path: "/templates/ticket-support",
          campaign_code: "LAUNCH2026",
          referral_code: "LOOPER42",
          referred_by_id: null,
          referred_by_username: null,
        },
        sessions: { active_count: 2, latest_expires_at: daysAgo(-5) },
        admin_tokens: [],
        billing: {
          stripe_customer_id: null,
          balance_cents: 450,
          total_top_ups_cents: 500,
          total_spent_executions_cents: 50,
          total_admin_adjustments_cents: 0,
          total_referral_bonus_cents: 0,
          ledger: [
            {
              id: 2,
              delta_cents: -50,
              reason: "executions",
              bot_name: "Echo Loop",
              executions: 1_000,
              note: null,
              admin_username: null,
              created_at: hoursAgo(4),
            },
            {
              id: 1,
              delta_cents: 500,
              reason: "top_up",
              bot_name: null,
              executions: null,
              note: null,
              admin_username: null,
              created_at: daysAgo(3),
            },
          ],
        },
        bots: [
          {
            id: "00000000-0000-0000-0000-0000000000b1",
            application_id: "112233445566778899",
            name: "Echo Loop",
            enabled: true,
            status: "online",
            status_detail: null,
            status_detail_fr: null,
            plan: "free",
            plan_override: null,
            paid_plan: "free",
            subscription_status: null,
            cancel_at_period_end: false,
            current_period_end: null,
            approximate_guild_count: 14,
            executions_this_month: 890,
            extra_executions: 0,
            monthly_executions: 1_000,
            runs_last_hour: 3_540,
            runs_last_30d: 18_420,
            errors_last_30d: 12,
            interactions_verified_at: daysAgo(17),
            source_template: "ticket_support",
            suspension: null,
            created_at: daysAgo(18),
          },
        ],
        recent_executions: [
          {
            bot_name: "Echo Loop",
            trigger: "/hello",
            success: true,
            error: null,
            error_fr: null,
            duration_ms: 42,
            created_at: hoursAgo(0.2),
          },
        ],
        referrals_made: [
          {
            referred_id: ownerBobId,
            referred_username: "helper",
            status: "rewarded",
            reward_cents: 500,
            rejection_reason: null,
            created_at: daysAgo(12),
            rewarded_at: daysAgo(10),
          },
        ],
        audit_history: [],
      },
    ],
    [
      ownerBobId,
      {
        id: ownerBobId,
        discord_id: "345678901234567890",
        username: "helper",
        avatar: null,
        created_at: daysAgo(12),
        updated_at: hoursAgo(6),
        admitted_at: daysAgo(12),
        waitlist_position: null,
        banned_at: null,
        ban_reason: null,
        banned_by_username: null,
        admin_note: null,
        attribution: {
          signup_source: "referral",
          signup_medium: "user",
          signup_campaign: null,
          signup_term: null,
          signup_content: null,
          signup_referrer: null,
          landing_path: "/?ref=LOOPER42",
          campaign_code: null,
          referral_code: "HELPER99",
          referred_by_id: ownerAliceId,
          referred_by_username: "looper",
        },
        sessions: { active_count: 1, latest_expires_at: daysAgo(-3) },
        admin_tokens: [],
        billing: {
          stripe_customer_id: "cus_mock_helper",
          balance_cents: 1_200,
          total_top_ups_cents: 1_000,
          total_spent_executions_cents: 0,
          total_admin_adjustments_cents: 200,
          total_referral_bonus_cents: 0,
          ledger: [],
        },
        bots: [
          {
            id: "00000000-0000-0000-0000-0000000000b2",
            application_id: "223344556677889900",
            name: "Guild Helper",
            enabled: true,
            status: "online",
            status_detail: null,
            status_detail_fr: null,
            plan: "pro",
            plan_override: null,
            paid_plan: "pro",
            subscription_status: "active",
            cancel_at_period_end: false,
            current_period_end: daysAgo(-18),
            approximate_guild_count: 68,
            executions_this_month: 6_140,
            extra_executions: 0,
            monthly_executions: 25_000,
            runs_last_hour: 812,
            runs_last_30d: 29_100,
            errors_last_30d: 3,
            interactions_verified_at: daysAgo(11),
            source_template: "moderation_suite",
            suspension: null,
            created_at: daysAgo(12),
          },
        ],
        recent_executions: [],
        referrals_made: [],
        audit_history: [],
      },
    ],
    [
      ownerCaraId,
      {
        id: ownerCaraId,
        discord_id: "456789012345678901",
        username: "waiter_cara",
        avatar: null,
        created_at: daysAgo(2),
        updated_at: hoursAgo(20),
        admitted_at: null,
        waitlist_position: 1,
        banned_at: null,
        ban_reason: null,
        banned_by_username: null,
        admin_note: null,
        attribution: {
          signup_source: "youtube",
          signup_medium: "video",
          signup_campaign: "tutorial_fr",
          signup_term: null,
          signup_content: null,
          signup_referrer: "https://youtube.com",
          landing_path: "/fr",
          campaign_code: null,
          referral_code: "CARAF11",
          referred_by_id: null,
          referred_by_username: null,
        },
        sessions: { active_count: 1, latest_expires_at: daysAgo(-6) },
        admin_tokens: [],
        billing: {
          stripe_customer_id: null,
          balance_cents: 0,
          total_top_ups_cents: 0,
          total_spent_executions_cents: 0,
          total_admin_adjustments_cents: 0,
          total_referral_bonus_cents: 0,
          ledger: [],
        },
        bots: [],
        recent_executions: [],
        referrals_made: [],
        audit_history: [],
      },
    ],
  ]);

  let campaigns: CampaignRow[] = [
    {
      id: "00000000-0000-0000-0000-0000000000c1",
      slug: "launch-2026",
      name: "Launch Beta 2026",
      channel: "Discord Communities",
      utm_source: "discord",
      utm_medium: "community",
      utm_campaign: "launch_beta",
      target_path: "/templates",
      tracking_url: "https://disblock.org/templates?campaign=launch-2026&utm_source=discord",
      promo_code: "LAUNCH2026",
      bonus_credits_cents: 500,
      stripe_coupon_id: null,
      stripe_promotion_code_id: null,
      budget_cents: 25_000,
      active: true,
      notes: "Spring launch promo campaign",
      signups: 64,
      paying_users: 9,
      redemptions: 18,
      estimated_mrr_cents: 7_400,
      created_at: daysAgo(20),
    },
  ];

  let referralsList: AdminReferralRow[] = [
    {
      id: "00000000-0000-0000-0000-0000000000r1",
      referrer_id: ownerAliceId,
      referrer_username: "looper",
      referred_id: ownerBobId,
      referred_username: "helper",
      status: "rewarded",
      reward_cents: 500,
      rejection_reason: null,
      created_at: daysAgo(12),
      rewarded_at: daysAgo(10),
    },
    {
      id: "00000000-0000-0000-0000-0000000000r2",
      referrer_id: ownerBobId,
      referrer_username: "helper",
      referred_id: ownerCaraId,
      referred_username: "waiter_cara",
      status: "pending",
      reward_cents: 500,
      rejection_reason: null,
      created_at: daysAgo(2),
      rewarded_at: null,
    },
  ];

  const auditEntries: AuditLogEntry[] = [
    {
      id: 1,
      admin_id: adminSelfId,
      admin_username: "DevTester",
      action: "settings",
      target: null,
      target_label: null,
      detail: { max_active_free_bots: 500 },
      created_at: hoursAgo(8),
    },
  ];

  const providers: ProviderReport[] = [
    {
      provider: "fly",
      label: "Fly.io Compute",
      configured: true,
      status: "healthy",
      latency_ms: 94,
      console_url: "https://fly.io/apps/disblock-api",
      highlights: [
        { label: "Machines started", value: "1 / 1" },
        { label: "Region", value: "iad" },
        { label: "Edge req / 1h", value: "42,180" },
      ],
      details: {
        app: "disblock-api",
        release_version: "v2.4.1",
        release_status: "deployed",
        machines: [{ id: "6e82d9", region: "iad", state: "started", memory_mb: 512 }],
      },
      error: null,
      fetched_at: hoursAgo(0.02),
    },
    {
      provider: "neon",
      label: "Neon PostgreSQL",
      configured: true,
      status: "healthy",
      latency_ms: 112,
      console_url: "https://console.neon.tech",
      highlights: [
        { label: "PG Version", value: "17" },
        { label: "Region", value: "aws-us-east-2" },
        { label: "Branches", value: "2" },
      ],
      details: {
        project_name: "disblock-prod",
        branches: [{ id: "br-main", name: "main", state: "ready", logical_size: 48_000_000 }],
      },
      error: null,
      fetched_at: hoursAgo(0.02),
    },
    {
      provider: "cloudflare",
      label: "Cloudflare Edge & Worker",
      configured: true,
      status: "healthy",
      latency_ms: 88,
      console_url: "https://dash.cloudflare.com",
      highlights: [
        { label: "Worker req 24h", value: "128,400" },
        { label: "Worker errors 24h", value: "14" },
        { label: "CPU p99", value: "4.2 ms" },
      ],
      details: {
        worker_name: "disblock-web",
        origin_secret_configured: true,
        worker_requests_24h: 128400,
        worker_errors_24h: 14,
      },
      error: null,
      fetched_at: hoursAgo(0.02),
    },
    {
      provider: "sentry",
      label: "Sentry Errors",
      configured: true,
      status: "degraded",
      latency_ms: 141,
      console_url: "https://sentry.io",
      highlights: [
        { label: "Unresolved issues", value: "2" },
        { label: "Errors 7d", value: "49" },
      ],
      details: {
        issues: [
          {
            shortId: "DISBLOCK-14",
            title: "Interaction webhook timeout (Discord 10062)",
            count: "17",
            lastSeen: hoursAgo(1.5),
          },
        ],
      },
      error: null,
      fetched_at: hoursAgo(0.02),
    },
    {
      provider: "github",
      label: "GitHub Actions",
      configured: true,
      status: "healthy",
      latency_ms: 105,
      console_url: "https://github.com/nvbes/disblock/actions",
      highlights: [
        { label: "Latest CI", value: "success" },
        { label: "Latest Deploy", value: "success" },
      ],
      details: {
        recent_runs: [
          {
            name: "CI",
            conclusion: "success",
            head_branch: "main",
            created_at: hoursAgo(5),
          },
        ],
      },
      error: null,
      fetched_at: hoursAgo(0.02),
    },
    {
      provider: "stripe",
      label: "Stripe Billing",
      configured: true,
      status: "healthy",
      latency_ms: 129,
      console_url: "https://dashboard.stripe.com",
      highlights: [
        { label: "Active subs", value: "59" },
        { label: "Available", value: "€842.00" },
        { label: "Disputes", value: "0" },
      ],
      details: {
        livemode: false,
        active_subscriptions: 59,
        failed_charges: 1,
        disputes_count: 0,
      },
      error: null,
      fetched_at: hoursAgo(0.02),
    },
    {
      provider: "posthog",
      label: "PostHog Analytics",
      configured: true,
      status: "healthy",
      latency_ms: 164,
      console_url: "https://eu.posthog.com",
      highlights: [
        { label: "Visitors 7d", value: "1,940" },
        { label: "Pageviews 7d", value: "6,480" },
      ],
      details: {
        events_7d: 12_400,
        visitors_7d: 1940,
        pageviews_7d: 6480,
      },
      error: null,
      fetched_at: hoursAgo(0.02),
    },
    {
      provider: "discord",
      label: "Discord API & Runtime",
      configured: true,
      status: "healthy",
      latency_ms: 72,
      console_url: "https://discordstatus.com",
      highlights: [
        { label: "Discord Status", value: "All Systems Operational" },
        { label: "Gateway sessions", value: "52" },
      ],
      details: {
        indicator: "none",
        description: "All Systems Operational",
        gateway_sessions: 52,
        online_bots: 368,
      },
      error: null,
      fetched_at: hoursAgo(0.02),
    },
  ];

  const toListItem = (u: UserDossier): AdminUserListItem => {
    const paidBots = u.bots.filter((b) => b.plan !== "free");
    const highest =
      paidBots.find((b) => b.plan === "max")?.plan ??
      paidBots.find((b) => b.plan === "ultra")?.plan ??
      paidBots.find((b) => b.plan === "pro")?.plan ??
      paidBots.find((b) => b.plan === "starter")?.plan ??
      paidBots.find((b) => b.plan === "nano")?.plan ??
      "free";
    return {
      id: u.id,
      discord_id: u.discord_id,
      username: u.username,
      avatar: u.avatar,
      created_at: u.created_at,
      admitted_at: u.admitted_at,
      banned_at: u.banned_at,
      ban_reason: u.ban_reason,
      bots_count: u.bots.length,
      paid_bots_count: paidBots.length,
      suspended_bots_count: u.bots.filter((b) => Boolean(b.suspension)).length,
      executions_30d: u.bots.reduce((acc, b) => acc + b.runs_last_30d, 0),
      credit_balance_cents: u.billing.balance_cents,
      signup_source: u.attribution.signup_source,
      campaign_code: u.attribution.campaign_code,
      referred_count: u.referrals_made.length,
      has_admin_token: u.admin_tokens.some((t) => !t.revoked_at),
      has_note: Boolean(u.admin_note?.trim()),
      highest_plan: highest,
    };
  };

  const pushAudit = (action: string, target: string | null, detail: unknown) => {
    auditEntries.unshift({
      id: auditEntries.length + 1,
      admin_id: adminSelfId,
      admin_username: "DevTester",
      action,
      target,
      target_label: target ? (userRecords.get(target)?.username ?? null) : null,
      detail,
      created_at: new Date().toISOString(),
    });
  };

  return {
    async request<T>(method: string, path: string, body?: unknown): Promise<T> {
      const url = new URL(path, "http://localhost");
      const pathname = url.pathname;

      if (method === "GET" && pathname === "/overview") {
        const overview: AdminOverview = {
          admin: {
            id: adminSelfId,
            discord_id: "123456789012345678",
            username: "DevTester",
            token_id: "00000000-0000-0000-0000-0000000000a1",
            token_label: "local-mock",
          },
          settings,
          active_free_bots: 312,
          plans: [
            { plan: "free", bots: 401, enabled: 312 },
            { plan: "nano", bots: 31, enabled: 28 },
            { plan: "starter", bots: 22, enabled: 20 },
            { plan: "pro", bots: 48, enabled: 45 },
            { plan: "ultra", bots: 9, enabled: 9 },
            { plan: "max", bots: 2, enabled: 2 },
          ],
          waiting_accounts: waitingAccounts,
          oldest_waiting_since: waitingAccounts > 0 ? hoursAgo(50) : null,
          suspended: bots.filter((item) => item.suspension),
          busiest: bots,
          total_users: userRecords.size,
          banned_users: Array.from(userRecords.values()).filter((u) => Boolean(u.banned_at)).length,
          runs_last_hour: 4_352,
          errors_last_hour: 19,
          estimated_mrr_cents: 56_800,
          provider_badges: providers.map((p) => ({
            provider: p.provider,
            configured: p.configured,
            status: p.status,
            latency_ms: p.latency_ms,
            fetched_at: p.fetched_at,
          })),
        };
        return overview as T;
      }

      if (method === "PUT" && pathname === "/settings") {
        settings = body as AdminSettings;
        pushAudit("update_settings", null, settings);
        return settings as T;
      }

      const botPlan = /^\/bots\/([^/]+)\/plan$/.exec(pathname);
      if (botPlan && (method === "PUT" || method === "DELETE")) {
        const [, id] = botPlan;
        const target = [...userRecords.values()].flatMap((d) => d.bots).find((b) => b.id === id);
        if (!target) {
          throw new Error("Bot not found");
        }
        const from = target.plan;
        if (method === "PUT") {
          const { plan, note } = body as { plan: Plan; note: string };
          target.plan = plan;
          target.plan_override = {
            note,
            admin_username: "DevTester",
            created_at: new Date().toISOString(),
          };
          pushAudit("set_bot_plan", id, { from, to: plan, note });
        } else {
          target.plan = target.paid_plan;
          target.plan_override = null;
          pushAudit("remove_bot_plan", id, { from, to: target.plan });
        }
        bots = bots.map((item) => (item.id === id ? { ...item, plan: target.plan } : item));
        return undefined as T;
      }

      const botAction = /^\/bots\/([^/]+)\/(suspend|resume)$/.exec(pathname);
      if (method === "POST" && botAction) {
        const [, id, action] = botAction;
        const { note } = (body ?? {}) as { note?: string };
        bots = bots.map((item) =>
          item.id === id
            ? {
                ...item,
                suspension:
                  action === "suspend"
                    ? { reason: "admin", at: new Date().toISOString(), note: note || null }
                    : null,
              }
            : item,
        );
        for (const dossier of userRecords.values()) {
          dossier.bots = dossier.bots.map((b) =>
            b.id === id
              ? {
                  ...b,
                  suspension:
                    action === "suspend"
                      ? { reason: "admin", at: new Date().toISOString(), note: note || null }
                      : null,
                }
              : b,
          );
        }
        pushAudit(`${action}_bot`, id, note ? { note } : {});
        return undefined as T;
      }

      if (method === "POST" && pathname === "/waitlist/admit") {
        const { count } = body as { count: number };
        const admitted = Math.min(count, waitingAccounts);
        waitingAccounts -= admitted;
        pushAudit("admit_waitlist", null, { count: admitted });
        return { admitted } as T;
      }

      if (method === "GET" && pathname === "/audit") {
        const actionFilter = url.searchParams.get("action");
        const q = (url.searchParams.get("q") ?? "").toLowerCase();
        const filtered = auditEntries.filter((entry) => {
          if (actionFilter && actionFilter !== "all" && entry.action !== actionFilter) {
            return false;
          }
          if (
            q &&
            !`${entry.action} ${entry.admin_username ?? ""} ${entry.target_label ?? ""} ${JSON.stringify(entry.detail)}`
              .toLowerCase()
              .includes(q)
          ) {
            return false;
          }
          return true;
        });
        const page: AuditPage = { total: filtered.length, items: filtered };
        return page as T;
      }

      if (method === "GET" && pathname === "/monitoring") {
        const monitoring: MonitoringOverview = {
          generated_at: new Date().toISOString(),
          server: {
            release: "dev-mock",
            admin_host: "127.0.0.1",
            admin_port: 8081,
            process_rss_bytes: 142_606_336,
            process_pid: 4210,
          },
          database: {
            ping_ms: 4,
            pool_size: 10,
            pool_idle: 8,
            db_size_bytes: 49_807_360,
            active_connections: 6,
            cache_hit_pct: 99.7,
            tables: [
              { name: "executions", row_estimate: 142_300, total_bytes: 28_400_000 },
              { name: "bots", row_estimate: 460, total_bytes: 2_100_000 },
              { name: "users", row_estimate: 392, total_bytes: 980_000 },
            ],
          },
          runtime: {
            gateway_sessions: 52,
            gateway_held: 2,
            gateway_over_server_limit: 0,
          },
          bots: {
            total: 460,
            enabled: 368,
            online: 356,
            starting: 5,
            error: 7,
            stopped: 92,
            suspended: bots.filter((b) => b.suspension).length,
            verified_http: 344,
          },
          executions: {
            runs_1h: 4_352,
            errors_1h: 19,
            runs_24h: 88_940,
            errors_24h: 412,
            p50_duration_ms_24h: 34.2,
            p95_duration_ms_24h: 186.5,
            hourly: Array.from({ length: 12 }, (_, idx) => ({
              hour: `${String(idx * 2).padStart(2, "0")}:00`,
              runs: 5_200 + idx * 410,
              errors: 12 + (idx % 5) * 4,
              avg_ms: 35 + idx * 2,
            })),
            top_errors_24h: [
              {
                bot_name: "Echo Loop",
                error: "Discord HTTP 429: You are being rate limited",
                error_fr: "Discord HTTP 429 : trop de requêtes",
                count: 14,
                last_seen: hoursAgo(0.4),
              },
            ],
          },
          providers,
        };
        return monitoring as T;
      }

      if (method === "GET" && pathname === "/marketing") {
        const days = Number(url.searchParams.get("days") ?? "30") || 30;
        const mrr = 56_800;
        const netMargin =
          mrr -
          capacityConfig.monthly_infra_cost_cents -
          312 * capacityConfig.free_bot_monthly_cost_cents;
        const marketing: MarketingOverview = {
          days,
          funnel: {
            signed_up_all: 392,
            signed_up_period: 128,
            admitted: 380,
            created_bot: 294,
            saved_program: 241,
            verified_or_online: 215,
            paying: 59,
          },
          revenue: {
            estimated_mrr_cents: mrr,
            estimated_arr_cents: mrr * 12,
            top_ups_period_cents: 14_500,
            top_ups_all_time_cents: 62_000,
            credits_spent_period_cents: 4_850,
            outstanding_wallet_cents: 29_400,
            plans: [
              { plan: "free", bots: 401, enabled: 312 },
              { plan: "nano", bots: 31, enabled: 28 },
              { plan: "starter", bots: 22, enabled: 20 },
              { plan: "pro", bots: 48, enabled: 45 },
              { plan: "ultra", bots: 9, enabled: 9 },
              { plan: "max", bots: 2, enabled: 2 },
            ],
          },
          daily_series: Array.from({ length: 14 }, (_, idx) => {
            const back = 13 - idx;
            return {
              date: dateStr(back),
              signups: 4 + (idx % 6),
              bots_created: 3 + (idx % 5),
              top_ups_cents: (idx % 4) * 1_000,
              executions: 2_800 + idx * 320,
            };
          }),
          attribution: [
            {
              source: "discord",
              campaign: "launch_beta",
              users: 64,
              admitted: 64,
              bots: 52,
              paying_users: 9,
              estimated_mrr_cents: 7_400,
            },
            {
              source: "youtube",
              campaign: "tutorial_fr",
              users: 41,
              admitted: 38,
              bots: 31,
              paying_users: 6,
              estimated_mrr_cents: 4_800,
            },
          ],
          templates: [
            { template: "ticket_support", bots: 94, online_or_verified: 81, paid_bots: 21 },
            { template: "moderation_suite", bots: 63, online_or_verified: 52, paid_bots: 14 },
            { template: "welcome_roles", bots: 48, online_or_verified: 41, paid_bots: 7 },
          ],
          campaigns,
          referrals: {
            pending_count: referralsList.filter((r) => r.status === "pending").length,
            rewarded_count: referralsList.filter((r) => r.status === "rewarded").length,
            rejected_count: referralsList.filter((r) => r.status === "rejected").length,
            total_rewarded_cents: referralsList
              .filter((r) => r.status === "rewarded")
              .reduce((acc, r) => acc + r.reward_cents, 0),
            recent: referralsList,
          },
          capacity: {
            free_signups_open: settings.free_signups_open,
            active_free_bots: 312,
            max_active_free_bots: settings.max_active_free_bots,
            waiting_accounts: waitingAccounts,
            oldest_waiting_since: waitingAccounts > 0 ? hoursAgo(50) : null,
            monthly_infra_cost_cents: capacityConfig.monthly_infra_cost_cents,
            free_bot_monthly_cost_cents: capacityConfig.free_bot_monthly_cost_cents,
            target_gross_margin_pct: capacityConfig.target_gross_margin_pct,
            estimated_mrr_cents: mrr,
            net_monthly_margin_cents: netMargin,
            recommended_free_cap:
              capacityConfig.free_bot_monthly_cost_cents > 0
                ? Math.floor(
                    Math.max(
                      0,
                      (mrr * (100 - capacityConfig.target_gross_margin_pct)) / 100 -
                        capacityConfig.monthly_infra_cost_cents,
                    ) / capacityConfig.free_bot_monthly_cost_cents,
                  )
                : settings.max_active_free_bots,
          },
          posthog: {
            configured: true,
            query_enabled: true,
            app_url: "https://eu.posthog.com/project/12345",
            error: null,
            visitors_period: 3_420,
            pageviews_period: 12_890,
            daily: Array.from({ length: 14 }, (_, idx) => ({
              date: dateStr(13 - idx),
              pageviews: 680 + idx * 42,
              visitors: 180 + idx * 14,
            })),
            top_pages: [
              { name: "/", count: 4_810 },
              { name: "/templates", count: 2_310 },
              { name: "/fr", count: 1_940 },
              { name: "/pricing", count: 1_120 },
            ],
            top_referrers: [
              { name: "youtube.com", count: 840 },
              { name: "discord.com", count: 615 },
              { name: "github.com", count: 290 },
            ],
            funnel_events: [
              { name: "login_started", count: 612 },
              { name: "user_signed_up", count: 128 },
              { name: "bot_created", count: 96 },
              { name: "program_saved", count: 78 },
              { name: "checkout_started", count: 31 },
            ],
          },
        };
        return marketing as T;
      }

      if (method === "POST" && pathname === "/marketing/campaigns") {
        const req = body as CreateCampaignRequest;
        const id = `00000000-0000-0000-0000-${String(campaigns.length + 1).padStart(12, "0")}`;
        campaigns = [
          {
            id,
            slug: req.slug,
            name: req.name,
            channel: req.channel,
            utm_source: req.utm_source,
            utm_medium: req.utm_medium,
            utm_campaign: req.utm_campaign,
            target_path: req.target_path || "/",
            tracking_url: `https://disblock.org${req.target_path || "/"}?campaign=${req.slug}`,
            promo_code: req.promo_code ? req.promo_code.toUpperCase() : null,
            bonus_credits_cents: req.bonus_credits_cents,
            stripe_coupon_id: null,
            stripe_promotion_code_id: null,
            budget_cents: req.budget_cents,
            active: true,
            notes: req.notes,
            signups: 0,
            paying_users: 0,
            redemptions: 0,
            estimated_mrr_cents: 0,
            created_at: new Date().toISOString(),
          },
          ...campaigns,
        ];
        pushAudit("create_campaign", id, { slug: req.slug });
        return { id } as T;
      }

      const campPatch = /^\/marketing\/campaigns\/([^/]+)$/.exec(pathname);
      if (method === "PATCH" && campPatch) {
        const [, id] = campPatch;
        const patch = body as UpdateCampaignRequest;
        campaigns = campaigns.map((c) => (c.id === id ? { ...c, ...patch } : c));
        pushAudit("update_campaign", id, patch);
        return undefined as T;
      }

      if (method === "PUT" && pathname === "/marketing/capacity") {
        capacityConfig = body as CapacityUpdateRequest;
        pushAudit("update_capacity", null, capacityConfig);
        return undefined as T;
      }

      const refAction = /^\/marketing\/referrals\/([^/]+)\/review$/.exec(pathname);
      if (method === "POST" && refAction) {
        const [, id] = refAction;
        const { action, reason } = body as { action: "approve" | "reject"; reason?: string };
        referralsList = referralsList.map((r) =>
          r.id === id
            ? {
                ...r,
                status: action === "approve" ? "rewarded" : "rejected",
                rejection_reason: action === "reject" ? (reason ?? "Admin decision") : null,
                rewarded_at: action === "approve" ? new Date().toISOString() : null,
              }
            : r,
        );
        pushAudit("review_referral", id, { action, reason });
        return undefined as T;
      }

      if (method === "GET" && (pathname === "/users" || pathname === "/users/export.csv")) {
        const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
        const status = url.searchParams.get("status") ?? "all";
        const plan = url.searchParams.get("plan") ?? "all";
        let items = Array.from(userRecords.values()).map(toListItem);
        items = items.filter((u) => {
          if (q && !`${u.username} ${u.discord_id} ${u.id}`.toLowerCase().includes(q)) {
            return false;
          }
          if (status === "waitlisted" && (u.admitted_at || u.banned_at)) return false;
          if (status === "banned" && !u.banned_at) return false;
          if (status === "active" && (!u.admitted_at || u.banned_at)) return false;
          if (status === "paying" && u.paid_bots_count === 0) return false;
          if (status === "admins" && !u.has_admin_token) return false;
          if (plan !== "all" && u.highest_plan !== plan) return false;
          return true;
        });
        if (pathname === "/users/export.csv") {
          const header = "id,discord_id,username,status,highest_plan,bots,credits_cents\n";
          const rows = items
            .map(
              (u) =>
                `${u.id},${u.discord_id},${u.username},${u.banned_at ? "banned" : u.admitted_at ? "active" : "waitlisted"},${u.highest_plan},${u.bots_count},${u.credit_balance_cents}`,
            )
            .join("\n");
          return `${header}${rows}` as T;
        }
        const page: AdminUsersPage = { total: items.length, items };
        return page as T;
      }

      const dossierExport = /^\/users\/([^/]+)\/export$/.exec(pathname);
      if (method === "GET" && dossierExport) {
        const [, id] = dossierExport;
        const dossier = userRecords.get(id);
        if (!dossier) {
          throw new Error("User not found");
        }
        const fmt = url.searchParams.get("format") === "csv" ? "csv" : "json";
        if (fmt === "json") {
          return JSON.stringify(dossier, null, 2) as T;
        }
        return `id,discord_id,username,balance_cents\n${dossier.id},${dossier.discord_id},${dossier.username},${dossier.billing.balance_cents}\n` as T;
      }

      const dossierGet = /^\/users\/([^/]+)$/.exec(pathname);
      if (method === "GET" && dossierGet) {
        const [, id] = dossierGet;
        const dossier = userRecords.get(id);
        if (!dossier) {
          throw new Error("User not found");
        }
        return structuredClone(dossier) as T;
      }

      const userAction = /^\/users\/([^/]+)\/(admit|note|ban|unban|credits)$/.exec(pathname);
      if (userAction) {
        const [, id, act] = userAction;
        const dossier = userRecords.get(id);
        if (!dossier) {
          throw new Error("User not found");
        }
        if (method === "POST" && act === "admit") {
          dossier.admitted_at = new Date().toISOString();
          dossier.waitlist_position = null;
          waitingAccounts = Math.max(0, waitingAccounts - 1);
          pushAudit("admit_user", id, {});
          return undefined as T;
        }
        if (method === "PUT" && act === "note") {
          const { note } = body as { note: string };
          dossier.admin_note = note || null;
          pushAudit("update_user_note", id, {});
          return undefined as T;
        }
        if (method === "POST" && act === "ban") {
          const { reason } = body as { reason: string };
          dossier.banned_at = new Date().toISOString();
          dossier.ban_reason = reason;
          dossier.banned_by_username = "DevTester";
          pushAudit("ban_user", id, { reason });
          return undefined as T;
        }
        if (method === "POST" && act === "unban") {
          dossier.banned_at = null;
          dossier.ban_reason = null;
          dossier.banned_by_username = null;
          pushAudit("unban_user", id, {});
          return undefined as T;
        }
        if (method === "POST" && act === "credits") {
          const { delta_cents, note } = body as { delta_cents: number; note: string };
          const next = dossier.billing.balance_cents + delta_cents;
          if (next < 0) {
            throw new Error("Wallet cannot become negative");
          }
          dossier.billing.balance_cents = next;
          dossier.billing.total_admin_adjustments_cents += delta_cents;
          dossier.billing.ledger.unshift({
            id: dossier.billing.ledger.length + 1,
            delta_cents,
            reason: "admin_adjustment",
            bot_name: null,
            executions: null,
            note,
            admin_username: "DevTester",
            created_at: new Date().toISOString(),
          });
          pushAudit("adjust_user_credits", id, { delta_cents, note });
          return { balance_cents: next } as T;
        }
      }

      throw new Error(`Unhandled admin mock route: ${method} ${path}`);
    },
  };
}

let singletonHandler: AdminMockHandler | null = null;

export function isAdminMockEnabled(): boolean {
  if (!import.meta.env.DEV || typeof window === "undefined") {
    return false;
  }
  return new URLSearchParams(window.location.search).get("mock") === "1";
}

export async function tryAdminMockRequest<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<{ handled: true; data: T } | { handled: false }> {
  if (!isAdminMockEnabled()) {
    return { handled: false };
  }
  singletonHandler ??= createAdminMockHandler();
  return { handled: true, data: await singletonHandler.request<T>(method, path, body) };
}
