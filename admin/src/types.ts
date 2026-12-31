export type AdminLocale = "en" | "fr";
export type AdminTheme = "night" | "day";
export type Plan = "free" | "nano" | "starter" | "pro" | "ultra" | "max";
export type SuspensionReason = "rate_limit" | "admin";
export type ProviderStatus = "healthy" | "degraded" | "down" | "unconfigured";

export type AdminSection = "overview" | "monitoring" | "marketing" | "users" | "audit";

export interface BotSuspension {
  reason: SuspensionReason;
  at: string;
  note: string | null;
}

export interface AdminIdentity {
  id: string;
  discord_id: string;
  username: string;
  token_id: string;
  token_label: string;
}

export interface AdminSettings {
  free_signups_open: boolean;
  max_active_free_bots: number;
  free_executions_per_minute: number;
  paid_executions_per_minute: number;
  suspend_after_minutes: number;
}

export interface PlanBots {
  plan: Plan;
  bots: number;
  enabled: number;
}

export type AdminPlanBots = PlanBots;

export interface AdminBot {
  id: string;
  owner_id: string;
  name: string;
  owner: string;
  plan: Plan;
  runs_last_hour: number;
  suspension: BotSuspension | null;
}

export interface ProviderBadge {
  provider: string;
  configured: boolean;
  status: ProviderStatus;
  latency_ms: number | null;
  fetched_at: string;
}

export interface AdminOverview {
  admin: AdminIdentity;
  settings: AdminSettings;
  active_free_bots: number;
  plans: PlanBots[];
  waiting_accounts: number;
  oldest_waiting_since: string | null;
  suspended: AdminBot[];
  busiest: AdminBot[];
  total_users: number;
  banned_users: number;
  runs_last_hour: number;
  errors_last_hour: number;
  estimated_mrr_cents: number;
  provider_badges: ProviderBadge[];
}

export interface AuditLogEntry {
  id: number;
  admin_id: string | null;
  admin_username: string | null;
  action: string;
  target: string | null;
  target_label: string | null;
  detail: unknown;
  created_at: string;
}

export interface AuditPage {
  total: number;
  items: AuditLogEntry[];
}

export interface ServerTelemetry {
  release: string;
  admin_host: string;
  admin_port: number | null;
  process_rss_bytes: number | null;
  process_pid: number;
}

export interface TableSizeInfo {
  name: string;
  row_estimate: number;
  total_bytes: number;
}

export interface DatabaseTelemetry {
  ping_ms: number;
  pool_size: number;
  pool_idle: number;
  db_size_bytes: number;
  active_connections: number;
  cache_hit_pct: number;
  tables: TableSizeInfo[];
}

export interface RuntimeSnapshot {
  gateway_sessions: number;
  gateway_held: number;
  gateway_over_server_limit: number;
}

export interface BotsHealthSummary {
  total: number;
  enabled: number;
  online: number;
  starting: number;
  error: number;
  stopped: number;
  suspended: number;
  verified_http: number;
}

export interface HourlyExecutionPoint {
  hour: string;
  runs: number;
  errors: number;
  avg_ms: number;
}

export interface TopErrorRow {
  bot_name: string;
  error: string;
  /** `null` when the error was saved before it had a French version. */
  error_fr: string | null;
  count: number;
  last_seen: string;
}

export interface ExecutionTelemetry {
  runs_1h: number;
  errors_1h: number;
  runs_24h: number;
  errors_24h: number;
  p50_duration_ms_24h: number;
  p95_duration_ms_24h: number;
  hourly: HourlyExecutionPoint[];
  top_errors_24h: TopErrorRow[];
}

export interface MetricHighlight {
  label: string;
  value: string;
}

export interface ProviderReport {
  provider: string;
  label: string;
  configured: boolean;
  status: ProviderStatus;
  latency_ms: number | null;
  console_url: string;
  highlights: MetricHighlight[];
  details: Record<string, unknown>;
  error: string | null;
  fetched_at: string;
}

export interface MonitoringOverview {
  generated_at: string;
  server: ServerTelemetry;
  database: DatabaseTelemetry;
  runtime: RuntimeSnapshot;
  bots: BotsHealthSummary;
  executions: ExecutionTelemetry;
  providers: ProviderReport[];
}

export interface ConversionFunnel {
  signed_up_all: number;
  signed_up_period: number;
  admitted: number;
  created_bot: number;
  saved_program: number;
  verified_or_online: number;
  paying: number;
}

export interface RevenueSummary {
  estimated_mrr_cents: number;
  estimated_arr_cents: number;
  top_ups_period_cents: number;
  top_ups_all_time_cents: number;
  credits_spent_period_cents: number;
  outstanding_wallet_cents: number;
  plans: PlanBots[];
}

export interface DailyGrowthPoint {
  date: string;
  signups: number;
  bots_created: number;
  top_ups_cents: number;
  executions: number;
}

export interface AttributionRow {
  source: string;
  campaign: string;
  users: number;
  admitted: number;
  bots: number;
  paying_users: number;
  estimated_mrr_cents: number;
}

export interface TemplateAdoptionRow {
  template: string;
  bots: number;
  online_or_verified: number;
  paid_bots: number;
}

export interface CampaignRow {
  id: string;
  slug: string;
  name: string;
  channel: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  target_path: string;
  tracking_url: string;
  promo_code: string | null;
  bonus_credits_cents: number;
  stripe_coupon_id: string | null;
  stripe_promotion_code_id: string | null;
  budget_cents: number;
  active: boolean;
  notes: string;
  signups: number;
  paying_users: number;
  redemptions: number;
  estimated_mrr_cents: number;
  created_at: string;
}

export interface CreateCampaignRequest {
  slug: string;
  name: string;
  channel: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  target_path: string;
  promo_code: string | null;
  bonus_credits_cents: number;
  budget_cents: number;
  notes: string;
  discount_percent_off: number | null;
}

export interface UpdateCampaignRequest {
  active?: boolean;
  budget_cents?: number;
  bonus_credits_cents?: number;
  notes?: string;
}

export interface AdminReferralRow {
  id: string;
  referrer_id: string;
  referrer_username: string;
  referred_id: string;
  referred_username: string;
  status: string;
  reward_cents: number;
  rejection_reason: string | null;
  created_at: string;
  rewarded_at: string | null;
}

export interface ReferralOverview {
  pending_count: number;
  rewarded_count: number;
  rejected_count: number;
  total_rewarded_cents: number;
  recent: AdminReferralRow[];
}

export interface CapacityOverview {
  free_signups_open: boolean;
  active_free_bots: number;
  max_active_free_bots: number;
  waiting_accounts: number;
  oldest_waiting_since: string | null;
  monthly_infra_cost_cents: number;
  free_bot_monthly_cost_cents: number;
  target_gross_margin_pct: number;
  estimated_mrr_cents: number;
  net_monthly_margin_cents: number;
  recommended_free_cap: number;
}

export interface CapacityUpdateRequest {
  monthly_infra_cost_cents: number;
  free_bot_monthly_cost_cents: number;
  target_gross_margin_pct: number;
}

export interface PosthogDailyPoint {
  date: string;
  pageviews: number;
  visitors: number;
}

export interface PosthogNamedCount {
  name: string;
  count: number;
}

export interface PosthogInsights {
  configured: boolean;
  query_enabled: boolean;
  app_url: string | null;
  error: string | null;
  visitors_period: number;
  pageviews_period: number;
  daily: PosthogDailyPoint[];
  top_pages: PosthogNamedCount[];
  top_referrers: PosthogNamedCount[];
  funnel_events: PosthogNamedCount[];
}

export interface MarketingOverview {
  days: number;
  funnel: ConversionFunnel;
  revenue: RevenueSummary;
  daily_series: DailyGrowthPoint[];
  attribution: AttributionRow[];
  templates: TemplateAdoptionRow[];
  campaigns: CampaignRow[];
  referrals: ReferralOverview;
  capacity: CapacityOverview;
  posthog: PosthogInsights;
}

export type UserStatusFilter = "all" | "active" | "waitlisted" | "banned" | "paying" | "admins";
export type UserPlanFilter = "all" | Plan;
export type UserSortColumn = "created_at" | "username" | "bots" | "executions" | "credits";
export type SortDirection = "asc" | "desc";

export interface UsersFilterParams {
  q?: string;
  status?: UserStatusFilter;
  plan?: UserPlanFilter;
  sort?: UserSortColumn;
  dir?: SortDirection;
  limit?: number;
  offset?: number;
}

export interface AdminUserListItem {
  id: string;
  discord_id: string;
  username: string;
  avatar: string | null;
  created_at: string;
  admitted_at: string | null;
  banned_at: string | null;
  ban_reason: string | null;
  bots_count: number;
  paid_bots_count: number;
  suspended_bots_count: number;
  executions_30d: number;
  credit_balance_cents: number;
  signup_source: string | null;
  campaign_code: string | null;
  referred_count: number;
  has_admin_token: boolean;
  has_note: boolean;
  highest_plan: string;
}

export interface AdminUsersPage {
  total: number;
  items: AdminUserListItem[];
}

export interface UserAttribution {
  signup_source: string | null;
  signup_medium: string | null;
  signup_campaign: string | null;
  signup_term: string | null;
  signup_content: string | null;
  signup_referrer: string | null;
  landing_path: string | null;
  campaign_code: string | null;
  referral_code: string;
  referred_by_id: string | null;
  referred_by_username: string | null;
}

export interface UserSessionSummary {
  active_count: number;
  latest_expires_at: string | null;
}

export interface UserAdminTokenMeta {
  id: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface UserLedgerEntry {
  id: number;
  delta_cents: number;
  reason: string;
  bot_name: string | null;
  executions: number | null;
  note: string | null;
  admin_username: string | null;
  created_at: string;
}

export interface UserBillingSummary {
  stripe_customer_id: string | null;
  balance_cents: number;
  total_top_ups_cents: number;
  total_spent_executions_cents: number;
  total_admin_adjustments_cents: number;
  total_referral_bonus_cents: number;
  ledger: UserLedgerEntry[];
}

export interface PlanOverride {
  note: string;
  admin_username: string | null;
  created_at: string;
}

export interface UserBotDetail {
  id: string;
  application_id: string;
  name: string;
  enabled: boolean;
  status: string;
  status_detail: string | null;
  status_detail_fr: string | null;
  plan: Plan;
  /** The plan an admin set, which replaces the one of the subscription. */
  plan_override: PlanOverride | null;
  /** The plan the subscription pays for, whether or not it applies. */
  paid_plan: Plan;
  subscription_status: string | null;
  cancel_at_period_end: boolean;
  current_period_end: string | null;
  approximate_guild_count: number | null;
  executions_this_month: number;
  extra_executions: number;
  monthly_executions: number;
  runs_last_hour: number;
  runs_last_30d: number;
  errors_last_30d: number;
  interactions_verified_at: string | null;
  source_template: string | null;
  suspension: BotSuspension | null;
  created_at: string;
}

export interface UserExecutionEntry {
  bot_name: string;
  trigger: string;
  success: boolean;
  error: string | null;
  error_fr: string | null;
  duration_ms: number;
  created_at: string;
}

export interface UserReferralMade {
  referred_id: string;
  referred_username: string;
  status: string;
  reward_cents: number;
  rejection_reason: string | null;
  created_at: string;
  rewarded_at: string | null;
}

export interface UserAuditEntry {
  id: number;
  admin_username: string | null;
  action: string;
  target: string | null;
  detail: unknown;
  created_at: string;
}

export interface UserDossier {
  id: string;
  discord_id: string;
  username: string;
  avatar: string | null;
  created_at: string;
  updated_at: string;
  admitted_at: string | null;
  waitlist_position: number | null;
  banned_at: string | null;
  ban_reason: string | null;
  banned_by_username: string | null;
  admin_note: string | null;
  attribution: UserAttribution;
  sessions: UserSessionSummary;
  admin_tokens: UserAdminTokenMeta[];
  billing: UserBillingSummary;
  bots: UserBotDetail[];
  recent_executions: UserExecutionEntry[];
  referrals_made: UserReferralMade[];
  audit_history: UserAuditEntry[];
}
