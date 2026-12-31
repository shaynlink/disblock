//! Marketing analytics, PostHog HogQL insights, conversion funnel, attribution,
//! campaign & promo code CRUD, referral review (#33), and waitlist/capacity simulator.

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::{Json, Router, routing};
use disblock_program::Bilingual;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use time::OffsetDateTime;
use uuid::Uuid;

use super::AdminUser;
use super::overview::{PlanBots, estimate_mrr_cents, paid_plan_prices, plan_bots};
use crate::AppState;
use crate::providers::posthog::run_hogql;
use disblock_core::credits;
use disblock_core::error::ApiError;
use disblock_core::guards;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/admin/marketing", routing::get(overview))
        .route("/admin/marketing/campaigns", routing::post(create_campaign))
        .route(
            "/admin/marketing/campaigns/{id}",
            routing::patch(update_campaign),
        )
        .route("/admin/marketing/capacity", routing::put(update_capacity))
        .route(
            "/admin/marketing/referrals/{id}/review",
            routing::post(review_referral),
        )
}

#[derive(Debug, Default, Deserialize)]
struct MarketingQuery {
    days: Option<i32>,
}

#[derive(Debug, Serialize)]
struct MarketingOverview {
    days: i32,
    funnel: ConversionFunnel,
    revenue: RevenueSummary,
    daily_series: Vec<DailyGrowthPoint>,
    attribution: Vec<AttributionRow>,
    templates: Vec<TemplateAdoptionRow>,
    campaigns: Vec<CampaignRow>,
    referrals: ReferralOverview,
    capacity: CapacityOverview,
    posthog: PosthogInsights,
}

#[derive(Debug, Serialize)]
struct ConversionFunnel {
    signed_up_all: i64,
    signed_up_period: i64,
    admitted: i64,
    created_bot: i64,
    saved_program: i64,
    verified_or_online: i64,
    paying: i64,
}

#[derive(Debug, Serialize)]
struct RevenueSummary {
    estimated_mrr_cents: i64,
    estimated_arr_cents: i64,
    top_ups_period_cents: i64,
    top_ups_all_time_cents: i64,
    credits_spent_period_cents: i64,
    outstanding_wallet_cents: i64,
    plans: Vec<PlanBots>,
}

#[derive(Debug, Serialize)]
struct DailyGrowthPoint {
    date: String,
    signups: i64,
    bots_created: i64,
    top_ups_cents: i64,
    executions: i64,
}

#[derive(Debug, Serialize)]
struct AttributionRow {
    source: String,
    campaign: String,
    users: i64,
    admitted: i64,
    bots: i64,
    paying_users: i64,
    estimated_mrr_cents: i64,
}

#[derive(Debug, Serialize)]
struct TemplateAdoptionRow {
    template: String,
    bots: i64,
    online_or_verified: i64,
    paid_bots: i64,
}

#[derive(Debug, Serialize)]
struct CampaignRow {
    id: Uuid,
    slug: String,
    name: String,
    channel: String,
    utm_source: String,
    utm_medium: String,
    utm_campaign: String,
    target_path: String,
    tracking_url: String,
    promo_code: Option<String>,
    bonus_credits_cents: i64,
    stripe_coupon_id: Option<String>,
    stripe_promotion_code_id: Option<String>,
    budget_cents: i64,
    active: bool,
    notes: String,
    signups: i64,
    paying_users: i64,
    redemptions: i64,
    estimated_mrr_cents: i64,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

#[derive(Debug, Serialize)]
struct ReferralOverview {
    pending_count: i64,
    rewarded_count: i64,
    rejected_count: i64,
    total_rewarded_cents: i64,
    recent: Vec<AdminReferralRow>,
}

#[derive(Debug, Serialize)]
struct AdminReferralRow {
    id: Uuid,
    referrer_id: Uuid,
    referrer_username: String,
    referred_id: Uuid,
    referred_username: String,
    status: String,
    reward_cents: i64,
    rejection_reason: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    rewarded_at: Option<OffsetDateTime>,
}

#[derive(Debug, Serialize)]
struct CapacityOverview {
    free_signups_open: bool,
    active_free_bots: i64,
    max_active_free_bots: i32,
    waiting_accounts: i64,
    #[serde(with = "time::serde::rfc3339::option")]
    oldest_waiting_since: Option<OffsetDateTime>,
    monthly_infra_cost_cents: i64,
    free_bot_monthly_cost_cents: i64,
    target_gross_margin_pct: i32,
    estimated_mrr_cents: i64,
    net_monthly_margin_cents: i64,
    recommended_free_cap: i64,
}

#[derive(Debug, Serialize)]
struct PosthogInsights {
    configured: bool,
    query_enabled: bool,
    app_url: Option<String>,
    error: Option<String>,
    visitors_period: i64,
    pageviews_period: i64,
    daily: Vec<PosthogDailyPoint>,
    top_pages: Vec<PosthogNamedCount>,
    top_referrers: Vec<PosthogNamedCount>,
    funnel_events: Vec<PosthogNamedCount>,
}

#[derive(Debug, Serialize)]
struct PosthogDailyPoint {
    date: String,
    pageviews: i64,
    visitors: i64,
}

#[derive(Debug, Serialize)]
struct PosthogNamedCount {
    name: String,
    count: i64,
}

async fn load_posthog_insights(state: &AppState, days: i32) -> PosthogInsights {
    let Some(ph) = state.config.posthog.as_ref() else {
        return PosthogInsights {
            configured: false,
            query_enabled: false,
            app_url: None,
            error: Some(
                "Set POSTHOG_PROJECT_API_KEY, POSTHOG_PERSONAL_API_KEY and POSTHOG_PROJECT_ID"
                    .to_owned(),
            ),
            visitors_period: 0,
            pageviews_period: 0,
            daily: Vec::new(),
            top_pages: Vec::new(),
            top_referrers: Vec::new(),
            funnel_events: Vec::new(),
        };
    };

    let app_url = Some(ph.project_id.as_deref().map_or_else(
        || ph.app_host.clone(),
        |id| format!("{}/project/{id}", ph.app_host),
    ));

    if ph.personal_api_key.is_none() || ph.project_id.is_none() {
        return PosthogInsights {
            configured: !ph.project_api_key.is_empty(),
            query_enabled: false,
            app_url,
            error: Some(
                "Missing POSTHOG_PERSONAL_API_KEY or POSTHOG_PROJECT_ID for HogQL queries"
                    .to_owned(),
            ),
            visitors_period: 0,
            pageviews_period: 0,
            daily: Vec::new(),
            top_pages: Vec::new(),
            top_referrers: Vec::new(),
            funnel_events: Vec::new(),
        };
    }

    let daily_q = format!(
        "SELECT formatDateTime(toStartOfDay(timestamp), '%Y-%m-%d') AS day, \
                countIf(event = '$pageview') AS pageviews, \
                uniqExact(distinct_id) AS visitors \
         FROM events WHERE timestamp >= now() - INTERVAL {days} DAY \
         GROUP BY day ORDER BY day ASC"
    );
    let pages_q = format!(
        "SELECT COALESCE(properties.$pathname, '/') AS path, count() AS c \
         FROM events WHERE event = '$pageview' AND timestamp >= now() - INTERVAL {days} DAY \
         GROUP BY path ORDER BY c DESC LIMIT 10"
    );
    let refs_q = format!(
        "SELECT COALESCE(NULLIF(properties.$referring_domain, ''), 'direct') AS ref_domain, uniqExact(distinct_id) AS c \
         FROM events WHERE timestamp >= now() - INTERVAL {days} DAY \
         GROUP BY ref_domain ORDER BY c DESC LIMIT 10"
    );
    let funnel_q = format!(
        "SELECT event, uniqExact(distinct_id) AS actors \
         FROM events WHERE event IN ('landing_cta_click','user_signed_up','bot_created','program_saved','checkout_started','credits_checkout_started','promo_redeemed','referral_rewarded','referral_link_copied') \
           AND timestamp >= now() - INTERVAL {days} DAY \
         GROUP BY event ORDER BY actors DESC"
    );

    let (daily_res, pages_res, refs_res, funnel_res) = tokio::join!(
        run_hogql(&state.http, ph, &daily_q),
        run_hogql(&state.http, ph, &pages_q),
        run_hogql(&state.http, ph, &refs_q),
        run_hogql(&state.http, ph, &funnel_q),
    );

    let mut errors = Vec::new();
    let mut daily = Vec::new();
    let mut pageviews_period = 0;
    let mut visitors_period = 0;

    match daily_res {
        Ok(res) => {
            for r in res.results {
                let pv = r.get(1).and_then(Value::as_i64).unwrap_or(0);
                let vis = r.get(2).and_then(Value::as_i64).unwrap_or(0);
                pageviews_period += pv;
                visitors_period += vis;
                daily.push(PosthogDailyPoint {
                    date: r.first().and_then(Value::as_str).unwrap_or("").to_owned(),
                    pageviews: pv,
                    visitors: vis,
                });
            }
        }
        Err(e) => errors.push(e),
    }

    let map_named = |res: Result<crate::providers::posthog::HogqlResult, String>| -> Result<Vec<PosthogNamedCount>, String> {
        Ok(res?
            .results
            .into_iter()
            .map(|r| PosthogNamedCount {
                name: r.first().and_then(Value::as_str).unwrap_or("unknown").to_owned(),
                count: r.get(1).and_then(Value::as_i64).unwrap_or(0),
            })
            .collect())
    };

    let top_pages = map_named(pages_res).unwrap_or_else(|e| {
        errors.push(e);
        Vec::new()
    });
    let top_referrers = map_named(refs_res).unwrap_or_else(|e| {
        errors.push(e);
        Vec::new()
    });
    let funnel_events = map_named(funnel_res).unwrap_or_else(|e| {
        errors.push(e);
        Vec::new()
    });

    PosthogInsights {
        configured: true,
        query_enabled: true,
        app_url,
        error: (!errors.is_empty()).then(|| errors.join("; ")),
        visitors_period,
        pageviews_period,
        daily,
        top_pages,
        top_referrers,
        funnel_events,
    }
}

async fn overview(
    State(state): State<AppState>,
    AdminUser(_admin): AdminUser,
    Query(query): Query<MarketingQuery>,
) -> Result<Json<MarketingOverview>, ApiError> {
    let days = match query.days.unwrap_or(30) {
        7 => 7,
        90 => 90,
        _ => 30,
    };

    let funnel_row = sqlx::query!(
        r#"SELECT
             count(*)::int8 AS "signed_up_all!",
             count(*) FILTER (WHERE u.created_at >= now() - make_interval(days => $1))::int8 AS "signed_up_period!",
             count(*) FILTER (WHERE u.admitted_at IS NOT NULL)::int8 AS "admitted!",
             count(*) FILTER (WHERE EXISTS (SELECT 1 FROM bots b WHERE b.owner_id = u.id))::int8 AS "created_bot!",
             count(*) FILTER (WHERE EXISTS (
               SELECT 1 FROM bots b
               WHERE b.owner_id = u.id
                 AND EXISTS (
                   -- Every bot starts with an empty version 1: a later version,
                   -- or one with handlers, was saved by its owner.
                   SELECT 1 FROM bot_versions v
                   WHERE v.bot_id = b.id AND (v.version > 1 OR v.handler_count > 0)
                 )
             ))::int8 AS "saved_program!",
             count(*) FILTER (WHERE EXISTS (
               SELECT 1 FROM bots b
               JOIN bot_environments pe ON pe.bot_id = b.id AND pe.slug = 'production'
               WHERE b.owner_id = u.id AND (pe.status = 'online' OR b.interactions_verified_at IS NOT NULL)
             ))::int8 AS "verified_or_online!",
             count(*) FILTER (WHERE EXISTS (
               SELECT 1 FROM bots b JOIN bot_subscriptions s ON s.bot_id = b.id
               WHERE b.owner_id = u.id AND s.status IN ('active', 'trialing')
             ) OR EXISTS (
               SELECT 1 FROM credit_ledger l WHERE l.user_id = u.id AND l.reason = 'top_up'
             ))::int8 AS "paying!"
           FROM users u"#,
        days,
    )
    .fetch_one(&state.db)
    .await?;

    let plans = plan_bots(&state.db).await?;
    let estimated_mrr_cents = estimate_mrr_cents(&state.db).await?;

    let ledger_agg = sqlx::query!(
        r#"SELECT
             COALESCE(sum(delta_cents) FILTER (WHERE reason = 'top_up' AND created_at >= now() - make_interval(days => $1)), 0)::int8 AS "top_ups_period!",
             COALESCE(sum(delta_cents) FILTER (WHERE reason = 'top_up'), 0)::int8 AS "top_ups_all!",
             COALESCE(sum(-delta_cents) FILTER (WHERE reason = 'executions' AND created_at >= now() - make_interval(days => $1)), 0)::int8 AS "spent_period!",
             COALESCE((SELECT sum(balance_cents) FROM credit_wallets), 0)::int8 AS "wallets!"
           FROM credit_ledger"#,
        days,
    )
    .fetch_one(&state.db)
    .await?;

    let series_rows = sqlx::query!(
        r#"SELECT to_char(gs::date, 'YYYY-MM-DD') AS "date!",
                  COALESCE((SELECT count(*) FROM users u WHERE u.created_at >= gs AND u.created_at < gs + interval '1 day'), 0)::int8 AS "signups!",
                  COALESCE((SELECT count(*) FROM bots b WHERE b.created_at >= gs AND b.created_at < gs + interval '1 day'), 0)::int8 AS "bots!",
                  COALESCE((SELECT sum(l.delta_cents) FROM credit_ledger l WHERE l.reason = 'top_up' AND l.created_at >= gs AND l.created_at < gs + interval '1 day'), 0)::int8 AS "top_ups!",
                  COALESCE((SELECT count(*) FROM executions e WHERE e.created_at >= gs AND e.created_at < gs + interval '1 day'), 0)::int8 AS "executions!"
           FROM generate_series(
             date_trunc('day', now() AT TIME ZONE 'UTC') - make_interval(days => $1 - 1),
             date_trunc('day', now() AT TIME ZONE 'UTC'),
             interval '1 day'
           ) AS gs
           ORDER BY gs"#,
        days,
    )
    .fetch_all(&state.db)
    .await?;

    let (paid_plans, plan_prices) = paid_plan_prices();
    let attr_rows = sqlx::query!(
        r#"SELECT
             COALESCE(NULLIF(u.signup_source, ''), 'direct') AS "source!",
             COALESCE(NULLIF(u.signup_campaign, ''), COALESCE(u.campaign_code, '—')) AS "campaign!",
             count(DISTINCT u.id)::int8 AS "users!",
             count(DISTINCT u.id) FILTER (WHERE u.admitted_at IS NOT NULL)::int8 AS "admitted!",
             count(DISTINCT b.id)::int8 AS "bots!",
             count(DISTINCT u.id) FILTER (
               WHERE s.status IN ('active', 'trialing')
                  OR EXISTS (SELECT 1 FROM credit_ledger l WHERE l.user_id = u.id AND l.reason = 'top_up')
             )::int8 AS "paying_users!",
             COALESCE(sum(DISTINCT CASE
               WHEN s.status IN ('active', 'trialing') THEN price.cents
               ELSE 0
             END), 0)::int8 AS "mrr_cents!"
           FROM users u
           LEFT JOIN bots b ON b.owner_id = u.id
           LEFT JOIN bot_subscriptions s ON s.bot_id = b.id
           LEFT JOIN unnest($1::text[], $2::int8[]) AS price (plan, cents) ON price.plan = s.plan
           GROUP BY 1, 2
           ORDER BY count(DISTINCT u.id) DESC
           LIMIT 25"#,
        &paid_plans,
        &plan_prices,
    )
    .fetch_all(&state.db)
    .await?;

    let tpl_rows = sqlx::query!(
        r#"SELECT
             COALESCE(NULLIF(b.source_template, ''), 'custom_blank') AS "template!",
             count(*)::int8 AS "bots!",
             count(*) FILTER (WHERE pe.status = 'online' OR b.interactions_verified_at IS NOT NULL)::int8 AS "online_or_verified!",
             count(*) FILTER (WHERE s.status IN ('active', 'trialing'))::int8 AS "paid_bots!"
           FROM bots b
           LEFT JOIN bot_environments pe ON pe.bot_id = b.id AND pe.slug = 'production'
           LEFT JOIN bot_subscriptions s ON s.bot_id = b.id
           GROUP BY 1
           ORDER BY count(*) DESC
           LIMIT 25"#,
    )
    .fetch_all(&state.db)
    .await?;

    let camp_rows = sqlx::query!(
        r#"SELECT c.id, c.slug, c.name, c.channel, c.utm_source, c.utm_medium, c.utm_campaign,
                  c.target_path, c.promo_code, c.bonus_credits_cents,
                  c.stripe_coupon_id, c.stripe_promotion_code_id, c.budget_cents, c.active,
                  c.notes, c.created_at,
                  COALESCE((SELECT count(*) FROM users u WHERE u.campaign_code = c.slug), 0)::int8 AS "signups!",
                  COALESCE((SELECT count(DISTINCT u.id) FROM users u JOIN bots b ON b.owner_id = u.id JOIN bot_subscriptions s ON s.bot_id = b.id WHERE u.campaign_code = c.slug AND s.status IN ('active', 'trialing')), 0)::int8 AS "paying_users!",
                  COALESCE((SELECT count(*) FROM marketing_promo_redemptions r WHERE r.campaign_id = c.id), 0)::int8 AS "redemptions!",
                  COALESCE((
                    SELECT sum(price.cents)
                    FROM users u JOIN bots b ON b.owner_id = u.id JOIN bot_subscriptions s ON s.bot_id = b.id
                    JOIN unnest($1::text[], $2::int8[]) AS price (plan, cents) ON price.plan = s.plan
                    WHERE u.campaign_code = c.slug AND s.status IN ('active', 'trialing')
                  ), 0)::int8 AS "mrr_cents!"
           FROM marketing_campaigns c
           ORDER BY c.created_at DESC"#,
        &paid_plans,
        &plan_prices,
    )
    .fetch_all(&state.db)
    .await?;

    let referral_stats = sqlx::query!(
        r#"SELECT
             count(*) FILTER (WHERE status = 'pending')::int8 AS "pending!",
             count(*) FILTER (WHERE status = 'rewarded')::int8 AS "rewarded!",
             count(*) FILTER (WHERE status = 'rejected')::int8 AS "rejected!",
             COALESCE(sum(reward_cents) FILTER (WHERE status = 'rewarded'), 0)::int8 AS "total_rewarded!"
           FROM referral_rewards"#,
    )
    .fetch_one(&state.db)
    .await?;

    let recent_referrals = sqlx::query_as!(
        AdminReferralRow,
        "SELECT rr.id, rr.referrer_id, rfr.username AS referrer_username,
                rr.referred_id, rfd.username AS referred_username,
                rr.status, rr.reward_cents, rr.rejection_reason,
                rr.created_at, rr.rewarded_at
         FROM referral_rewards rr
         JOIN users rfr ON rfr.id = rr.referrer_id
         JOIN users rfd ON rfd.id = rr.referred_id
         ORDER BY rr.created_at DESC
         LIMIT 50",
    )
    .fetch_all(&state.db)
    .await?;

    let cap_row = sqlx::query!(
        r#"SELECT free_signups_open, max_active_free_bots, monthly_infra_cost_cents,
                  free_bot_monthly_cost_cents, target_gross_margin_pct,
                  (SELECT count(*) FROM users WHERE admitted_at IS NULL AND banned_at IS NULL) AS "waiting!",
                  (SELECT min(created_at) FROM users WHERE admitted_at IS NULL AND banned_at IS NULL) AS oldest
           FROM admin_settings"#,
    )
    .fetch_one(&state.db)
    .await?;

    let active_free_bots = guards::active_free_bots(&state.db).await?;
    let free_cost_total = active_free_bots * cap_row.free_bot_monthly_cost_cents;
    let total_cost = cap_row.monthly_infra_cost_cents + free_cost_total;
    let net_margin = estimated_mrr_cents - total_cost;
    let recommended_free_cap = compute_recommended_free_cap(
        estimated_mrr_cents,
        cap_row.monthly_infra_cost_cents,
        cap_row.free_bot_monthly_cost_cents,
        cap_row.target_gross_margin_pct,
        cap_row.max_active_free_bots,
    );

    let posthog = load_posthog_insights(&state, days).await;
    let base_url = state.config.public_url.trim_end_matches('/');

    Ok(Json(MarketingOverview {
        days,
        funnel: ConversionFunnel {
            signed_up_all: funnel_row.signed_up_all,
            signed_up_period: funnel_row.signed_up_period,
            admitted: funnel_row.admitted,
            created_bot: funnel_row.created_bot,
            saved_program: funnel_row.saved_program,
            verified_or_online: funnel_row.verified_or_online,
            paying: funnel_row.paying,
        },
        revenue: RevenueSummary {
            estimated_mrr_cents,
            estimated_arr_cents: estimated_mrr_cents * 12,
            top_ups_period_cents: ledger_agg.top_ups_period,
            top_ups_all_time_cents: ledger_agg.top_ups_all,
            credits_spent_period_cents: ledger_agg.spent_period,
            outstanding_wallet_cents: ledger_agg.wallets,
            plans,
        },
        daily_series: series_rows
            .into_iter()
            .map(|r| DailyGrowthPoint {
                date: r.date,
                signups: r.signups,
                bots_created: r.bots,
                top_ups_cents: r.top_ups,
                executions: r.executions,
            })
            .collect(),
        attribution: attr_rows
            .into_iter()
            .map(|r| AttributionRow {
                source: r.source,
                campaign: r.campaign,
                users: r.users,
                admitted: r.admitted,
                bots: r.bots,
                paying_users: r.paying_users,
                estimated_mrr_cents: r.mrr_cents,
            })
            .collect(),
        templates: tpl_rows
            .into_iter()
            .map(|r| TemplateAdoptionRow {
                template: r.template,
                bots: r.bots,
                online_or_verified: r.online_or_verified,
                paid_bots: r.paid_bots,
            })
            .collect(),
        campaigns: camp_rows
            .into_iter()
            .map(|c| {
                let qs =
                    build_tracking_query(&c.slug, &c.utm_source, &c.utm_medium, &c.utm_campaign);
                CampaignRow {
                    tracking_url: format!("{base_url}{}?{qs}", c.target_path),
                    id: c.id,
                    slug: c.slug,
                    name: c.name,
                    channel: c.channel,
                    utm_source: c.utm_source,
                    utm_medium: c.utm_medium,
                    utm_campaign: c.utm_campaign,
                    target_path: c.target_path,
                    promo_code: c.promo_code,
                    bonus_credits_cents: c.bonus_credits_cents,
                    stripe_coupon_id: c.stripe_coupon_id,
                    stripe_promotion_code_id: c.stripe_promotion_code_id,
                    budget_cents: c.budget_cents,
                    active: c.active,
                    notes: c.notes,
                    signups: c.signups,
                    paying_users: c.paying_users,
                    redemptions: c.redemptions,
                    estimated_mrr_cents: c.mrr_cents,
                    created_at: c.created_at,
                }
            })
            .collect(),
        referrals: ReferralOverview {
            pending_count: referral_stats.pending,
            rewarded_count: referral_stats.rewarded,
            rejected_count: referral_stats.rejected,
            total_rewarded_cents: referral_stats.total_rewarded,
            recent: recent_referrals,
        },
        capacity: CapacityOverview {
            free_signups_open: cap_row.free_signups_open,
            active_free_bots,
            max_active_free_bots: cap_row.max_active_free_bots,
            waiting_accounts: cap_row.waiting,
            oldest_waiting_since: cap_row.oldest,
            monthly_infra_cost_cents: cap_row.monthly_infra_cost_cents,
            free_bot_monthly_cost_cents: cap_row.free_bot_monthly_cost_cents,
            target_gross_margin_pct: cap_row.target_gross_margin_pct,
            estimated_mrr_cents,
            net_monthly_margin_cents: net_margin,
            recommended_free_cap,
        },
        posthog,
    }))
}

fn build_tracking_query(slug: &str, source: &str, medium: &str, utm_campaign: &str) -> String {
    let mut pairs = vec![format!("campaign={slug}")];
    if !source.is_empty() {
        pairs.push(format!("utm_source={source}"));
    }
    if !medium.is_empty() {
        pairs.push(format!("utm_medium={medium}"));
    }
    if !utm_campaign.is_empty() {
        pairs.push(format!("utm_campaign={utm_campaign}"));
    }
    pairs.join("&")
}

fn compute_recommended_free_cap(
    mrr_cents: i64,
    infra_cost_cents: i64,
    free_bot_cost_cents: i64,
    target_margin_pct: i32,
    current_cap: i32,
) -> i64 {
    if free_bot_cost_cents <= 0 {
        return i64::from(current_cap);
    }
    let keep_pct = i64::from((100 - target_margin_pct).clamp(5, 100));
    let allowable_total_cost = (mrr_cents * keep_pct) / 100;
    let budget_for_free = (allowable_total_cost - infra_cost_cents).max(0);
    budget_for_free / free_bot_cost_cents
}

#[derive(Debug, Deserialize)]
struct CreateCampaignRequest {
    slug: String,
    name: String,
    channel: String,
    #[serde(default)]
    utm_source: String,
    #[serde(default)]
    utm_medium: String,
    #[serde(default)]
    utm_campaign: String,
    #[serde(default = "default_target_path")]
    target_path: String,
    promo_code: Option<String>,
    #[serde(default)]
    bonus_credits_cents: i64,
    #[serde(default)]
    budget_cents: i64,
    #[serde(default)]
    notes: String,
    #[serde(default)]
    discount_percent_off: Option<i64>,
}

fn default_target_path() -> String {
    "/".to_owned()
}

async fn create_campaign(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Json(body): Json<CreateCampaignRequest>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let slug = body.slug.trim().to_ascii_lowercase();
    if slug.is_empty()
        || slug.len() > 64
        || !slug
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_' || b == b'-')
    {
        return Err(ApiError::BadRequest(Bilingual::new(
            "slug must be lowercase alphanumeric, hyphen, or underscore",
            "l'identifiant ne peut contenir que des minuscules, des chiffres, des tirets et des _",
        )));
    }
    let name = body.name.trim();
    let channel = body.channel.trim();
    if name.is_empty() || channel.is_empty() {
        return Err(ApiError::BadRequest(Bilingual::new(
            "name and channel are required",
            "le nom et le canal sont obligatoires",
        )));
    }
    if body.bonus_credits_cents < 0 || body.budget_cents < 0 {
        return Err(ApiError::BadRequest(Bilingual::new(
            "bonus credits and budget cannot be negative",
            "les crédits offerts et le budget ne peuvent pas être négatifs",
        )));
    }
    let promo_code = body
        .promo_code
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_ascii_uppercase());
    let target_path = if body.target_path.starts_with('/') {
        body.target_path.trim().to_owned()
    } else {
        format!("/{}", body.target_path.trim())
    };

    // Optional one-click Stripe Coupon + Promotion Code provisioning when both
    // `discount_percent_off` and `promo_code` are requested and Stripe is configured.
    let (stripe_coupon_id, stripe_promo_id) = if let (Some(pct), Some(code), Some(stripe)) = (
        body.discount_percent_off.filter(|p| (1..=100).contains(p)),
        promo_code.as_deref(),
        state.config.stripe.as_ref(),
    ) {
        let coupon_res = state
            .http
            .post("https://api.stripe.com/v1/coupons")
            .basic_auth(&stripe.secret_key, Some(""))
            .form(&[
                ("percent_off", pct.to_string()),
                ("duration", "once".to_owned()),
                ("name", name.to_owned()),
            ])
            .send()
            .await
            .and_then(reqwest::Response::error_for_status);
        let coupon_id = match coupon_res {
            Ok(resp) => resp
                .json::<Value>()
                .await
                .ok()
                .and_then(|v| v.get("id").and_then(Value::as_str).map(str::to_owned)),
            Err(error) => {
                return Err(ApiError::BillingProvider(format!(
                    "Stripe coupon creation failed: {error}"
                )));
            }
        };
        let promo_id = if let Some(ref cid) = coupon_id {
            match state
                .http
                .post("https://api.stripe.com/v1/promotion_codes")
                .basic_auth(&stripe.secret_key, Some(""))
                .form(&[("coupon", cid.clone()), ("code", code.to_owned())])
                .send()
                .await
                .and_then(reqwest::Response::error_for_status)
            {
                Ok(resp) => resp
                    .json::<Value>()
                    .await
                    .ok()
                    .and_then(|v| v.get("id").and_then(Value::as_str).map(str::to_owned)),
                Err(error) => {
                    return Err(ApiError::BillingProvider(format!(
                        "Stripe promotion code creation failed: {error}"
                    )));
                }
            }
        } else {
            None
        };
        (coupon_id, promo_id)
    } else {
        (None, None)
    };

    let id = Uuid::new_v4();
    sqlx::query!(
        "INSERT INTO marketing_campaigns
           (id, slug, name, channel, utm_source, utm_medium, utm_campaign, target_path,
            promo_code, bonus_credits_cents, stripe_coupon_id, stripe_promotion_code_id,
            budget_cents, notes, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)",
        id,
        slug,
        name,
        channel,
        body.utm_source.trim(),
        body.utm_medium.trim(),
        body.utm_campaign.trim(),
        target_path,
        promo_code,
        body.bonus_credits_cents,
        stripe_coupon_id,
        stripe_promo_id,
        body.budget_cents,
        body.notes.trim(),
        admin.id,
    )
    .execute(&state.db)
    .await
    .map_err(|error| match &error {
        sqlx::Error::Database(db) if db.is_unique_violation() => {
            ApiError::Conflict(Bilingual::new(
                "slug or promo code already exists",
                "cet identifiant ou ce code promo existe déjà",
            ))
        }
        _ => ApiError::Database(error),
    })?;

    let mut conn = state.db.acquire().await?;
    guards::audit(
        &mut conn,
        admin.id,
        "campaign_create",
        Some(id),
        &json!({ "slug": slug, "name": name, "promo_code": promo_code }),
    )
    .await?;

    Ok((StatusCode::CREATED, Json(json!({ "id": id }))))
}

#[derive(Debug, Deserialize)]
struct UpdateCampaignRequest {
    active: Option<bool>,
    budget_cents: Option<i64>,
    bonus_credits_cents: Option<i64>,
    notes: Option<String>,
}

async fn update_campaign(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<Uuid>,
    Json(body): Json<UpdateCampaignRequest>,
) -> Result<StatusCode, ApiError> {
    if body.budget_cents.is_some_and(|v| v < 0) || body.bonus_credits_cents.is_some_and(|v| v < 0) {
        return Err(ApiError::BadRequest(Bilingual::new(
            "budget and bonus credits must be non-negative",
            "le budget et les crédits offerts ne peuvent pas être négatifs",
        )));
    }
    let updated = sqlx::query!(
        "UPDATE marketing_campaigns
         SET active = COALESCE($2, active),
             budget_cents = COALESCE($3, budget_cents),
             bonus_credits_cents = COALESCE($4, bonus_credits_cents),
             notes = COALESCE($5, notes),
             updated_at = now()
         WHERE id = $1",
        id,
        body.active,
        body.budget_cents,
        body.bonus_credits_cents,
        body.notes.as_deref().map(str::trim),
    )
    .execute(&state.db)
    .await?
    .rows_affected();
    if updated == 0 {
        return Err(ApiError::NotFound);
    }

    let mut conn = state.db.acquire().await?;
    guards::audit(
        &mut conn,
        admin.id,
        "campaign_update",
        Some(id),
        &json!({ "active": body.active, "budget_cents": body.budget_cents }),
    )
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
struct UpdateCapacityRequest {
    monthly_infra_cost_cents: i64,
    free_bot_monthly_cost_cents: i64,
    target_gross_margin_pct: i32,
}

async fn update_capacity(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Json(body): Json<UpdateCapacityRequest>,
) -> Result<StatusCode, ApiError> {
    if body.monthly_infra_cost_cents < 0 || body.free_bot_monthly_cost_cents < 0 {
        return Err(ApiError::BadRequest(Bilingual::new(
            "costs cannot be negative",
            "les coûts ne peuvent pas être négatifs",
        )));
    }
    if !(0..=95).contains(&body.target_gross_margin_pct) {
        return Err(ApiError::BadRequest(Bilingual::new(
            "target gross margin must be between 0% and 95%",
            "la marge brute visée doit être entre 0 % et 95 %",
        )));
    }

    let mut tx = state.db.begin().await?;
    sqlx::query!(
        "UPDATE admin_settings
         SET monthly_infra_cost_cents = $1,
             free_bot_monthly_cost_cents = $2,
             target_gross_margin_pct = $3,
             updated_at = now(),
             updated_by = $4",
        body.monthly_infra_cost_cents,
        body.free_bot_monthly_cost_cents,
        body.target_gross_margin_pct,
        admin.id,
    )
    .execute(&mut *tx)
    .await?;

    guards::audit(
        &mut tx,
        admin.id,
        "capacity_settings",
        None,
        &json!({
            "monthly_infra_cost_cents": body.monthly_infra_cost_cents,
            "free_bot_monthly_cost_cents": body.free_bot_monthly_cost_cents,
            "target_gross_margin_pct": body.target_gross_margin_pct,
        }),
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
struct ReviewReferralRequest {
    action: String,
    reason: Option<String>,
}

/// A referral whose review is over cannot be reviewed again.
fn already_reviewed(status: &str) -> Bilingual {
    let status_fr = match status {
        "rewarded" => "récompensé",
        "rejected" => "refusé",
        other => other,
    };
    Bilingual::new(
        format!("referral is already {status}"),
        format!("ce parrainage est déjà {status_fr}"),
    )
}

async fn review_referral(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<Uuid>,
    Json(body): Json<ReviewReferralRequest>,
) -> Result<StatusCode, ApiError> {
    let mut tx = state.db.begin().await?;
    let row = sqlx::query!(
        "SELECT id, referrer_id, status, reward_cents
         FROM referral_rewards
         WHERE id = $1
         FOR UPDATE",
        id,
    )
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(ApiError::NotFound)?;

    if row.status != "pending" {
        return Err(ApiError::Conflict(already_reviewed(&row.status)));
    }

    match body.action.as_str() {
        "approve" => {
            sqlx::query!(
                "UPDATE referral_rewards
                 SET status = 'rewarded', rewarded_at = now(), stripe_event_id = 'admin_review'
                 WHERE id = $1",
                id,
            )
            .execute(&mut *tx)
            .await?;
            credits::apply_ledger_delta(
                &mut tx,
                row.referrer_id,
                row.reward_cents,
                "referral_reward",
                Some("Manual admin approval"),
                Some(admin.id),
                Some(id),
            )
            .await?;
        }
        "reject" => {
            let reason = body
                .reason
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or("admin_rejected");
            sqlx::query!(
                "UPDATE referral_rewards
                 SET status = 'rejected', rejection_reason = $2
                 WHERE id = $1",
                id,
                reason,
            )
            .execute(&mut *tx)
            .await?;
        }
        _ => {
            return Err(ApiError::BadRequest(Bilingual::new(
                "action must be `approve` or `reject`",
                "l'action doit être `approve` ou `reject`",
            )));
        }
    }

    guards::audit(
        &mut tx,
        admin.id,
        "referral_review",
        Some(id),
        &json!({ "action": body.action, "reason": body.reason }),
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::compute_recommended_free_cap;

    #[test]
    fn computes_sustainable_free_cap() {
        // MRR €100 = 10_000c, 30% margin -> max cost 7_000c, infra 2_500c -> 4_500c budget / 15c = 300 Free bots
        assert_eq!(
            compute_recommended_free_cap(10_000, 2_500, 15, 30, 500),
            300
        );
        // Zero marginal cost retains explicit current cap
        assert_eq!(compute_recommended_free_cap(0, 2_500, 0, 30, 500), 500);
    }
}
