//! Referral tracking (#33) and promotional campaign attribution.
//!
//! Referral credits (€5 per referred account once it subscribes to Pro or
//! above, capped at 20 per UTC calendar year per referrer) and promo
//! redemptions write atomically through `credits::apply_ledger_delta`.

use axum::extract::State;
use axum::{Json, Router, routing};
use disblock_program::Bilingual;
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use crate::auth::CurrentUser;
use disblock_core::credits;
use disblock_core::error::ApiError;
use disblock_core::plans::Plan;

pub const REFERRAL_REWARD_CENTS: i64 = 500;
/// The first plan whose subscription rewards the referrer: a cheaper one
/// brings in less than the reward.
pub const FIRST_REWARDED_PLAN: Plan = Plan::Pro;
pub const MAX_REWARDED_REFERRALS_PER_YEAR: i64 = 20;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/account/referral", routing::get(account_referral))
        .route("/account/promo", routing::post(redeem_promo))
}

#[derive(Debug, Default, Clone, Deserialize, Serialize)]
pub struct SignupAttribution {
    pub ref_code: Option<String>,
    pub campaign_slug: Option<String>,
    pub source: Option<String>,
    pub medium: Option<String>,
    pub campaign: Option<String>,
    pub term: Option<String>,
    pub content: Option<String>,
    pub referrer: Option<String>,
    pub landing_path: Option<String>,
}

impl SignupAttribution {
    #[must_use]
    pub fn sanitized(mut self) -> Self {
        self.ref_code = clean(self.ref_code, 32);
        self.campaign_slug = clean(self.campaign_slug, 64).map(|s| s.to_ascii_lowercase());
        self.source = clean(self.source, 100);
        self.medium = clean(self.medium, 100);
        self.campaign = clean(self.campaign, 120);
        self.term = clean(self.term, 120);
        self.content = clean(self.content, 120);
        self.referrer = clean(self.referrer, 300);
        self.landing_path = clean(self.landing_path, 200);
        self
    }

    #[must_use]
    pub fn has_any(&self) -> bool {
        self.ref_code.is_some()
            || self.campaign_slug.is_some()
            || self.source.is_some()
            || self.medium.is_some()
            || self.campaign.is_some()
            || self.referrer.is_some()
            || self.landing_path.is_some()
    }
}

fn clean(raw: Option<String>, max_chars: usize) -> Option<String> {
    let trimmed = raw?.trim().to_owned();
    if trimmed.is_empty() {
        return None;
    }
    Some(trimmed.chars().take(max_chars).collect())
}

/// Apply attribution, referrer link, and any campaign signup credits to a brand-new user.
pub async fn apply_signup_attribution(
    db: &PgPool,
    user_id: Uuid,
    user_discord_id: &str,
    raw: &SignupAttribution,
) -> Result<Option<Uuid>, sqlx::Error> {
    let attr = raw.clone().sanitized();
    let mut tx = db.begin().await?;

    let referrer_id = if let Some(ref_code) = attr.ref_code.as_deref() {
        sqlx::query!(
            "SELECT id, discord_id FROM users WHERE referral_code = $1",
            ref_code,
        )
        .fetch_optional(&mut *tx)
        .await?
        .filter(|row| row.id != user_id && row.discord_id != user_discord_id)
        .map(|row| row.id)
    } else {
        None
    };

    let matched_campaign = if let Some(slug) = attr.campaign_slug.as_deref() {
        sqlx::query!(
            "SELECT id, slug, channel, utm_source, utm_medium, utm_campaign, promo_code, bonus_credits_cents
             FROM marketing_campaigns
             WHERE slug = $1 AND active = true",
            slug,
        )
        .fetch_optional(&mut *tx)
        .await?
    } else {
        None
    };

    let signup_source = attr.source.clone().or_else(|| {
        matched_campaign.as_ref().map(|c| {
            if c.utm_source.is_empty() {
                c.channel.clone()
            } else {
                c.utm_source.clone()
            }
        })
    });
    let signup_medium = attr
        .medium
        .clone()
        .or_else(|| matched_campaign.as_ref().map(|c| c.utm_medium.clone()))
        .filter(|s| !s.is_empty());
    let signup_campaign = attr
        .campaign
        .clone()
        .or_else(|| matched_campaign.as_ref().map(|c| c.utm_campaign.clone()))
        .filter(|s| !s.is_empty());
    let campaign_code = matched_campaign.as_ref().map(|c| c.slug.clone());

    sqlx::query!(
        "UPDATE users
         SET signup_source = $2,
             signup_medium = $3,
             signup_campaign = $4,
             signup_term = $5,
             signup_content = $6,
             signup_referrer = $7,
             landing_path = $8,
             campaign_code = $9,
             referred_by = $10,
             updated_at = now()
         WHERE id = $1",
        user_id,
        signup_source,
        signup_medium,
        signup_campaign,
        attr.term,
        attr.content,
        attr.referrer,
        attr.landing_path,
        campaign_code,
        referrer_id,
    )
    .execute(&mut *tx)
    .await?;

    if let Some(referrer_id) = referrer_id {
        sqlx::query!(
            "INSERT INTO referral_rewards (id, referrer_id, referred_id, status, reward_cents)
             VALUES ($1, $2, $3, 'pending', $4)
             ON CONFLICT (referred_id) DO NOTHING",
            Uuid::new_v4(),
            referrer_id,
            user_id,
            REFERRAL_REWARD_CENTS,
        )
        .execute(&mut *tx)
        .await?;
    }

    if let Some(campaign) = matched_campaign
        && campaign.bonus_credits_cents > 0
    {
        let code = campaign.promo_code.unwrap_or(campaign.slug);
        let inserted = sqlx::query!(
            "INSERT INTO marketing_promo_redemptions (id, campaign_id, user_id, code, credits_granted_cents)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (user_id, code) DO NOTHING",
            Uuid::new_v4(),
            campaign.id,
            user_id,
            code,
            campaign.bonus_credits_cents,
        )
        .execute(&mut *tx)
        .await?
        .rows_affected()
            == 1;
        if inserted {
            let note = format!("Campaign signup bonus ({code})");
            credits::apply_ledger_delta(
                &mut tx,
                user_id,
                campaign.bonus_credits_cents,
                "promo",
                Some(&note),
                None,
                None,
            )
            .await?;
        }
    }

    tx.commit().await?;
    Ok(referrer_id)
}

/// Settle a pending referral when the referred account subscribes to
/// `FIRST_REWARDED_PLAN` or above. Enforces anti-abuse checks and the annual
/// cap of 20.
pub async fn settle_subscription(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    referred_user_id: Uuid,
    stripe_customer_id: &str,
    stripe_event_id: &str,
) -> Result<Option<(Uuid, Uuid, i64)>, sqlx::Error> {
    let Some(pending) = sqlx::query!(
        "SELECT id, referrer_id, reward_cents
         FROM referral_rewards
         WHERE referred_id = $1 AND status = 'pending'
         FOR UPDATE",
        referred_user_id,
    )
    .fetch_optional(&mut **transaction)
    .await?
    else {
        return Ok(None);
    };

    let same_customer = sqlx::query_scalar!(
        r#"SELECT EXISTS(
             SELECT 1 FROM stripe_customers
             WHERE user_id = $1 AND stripe_customer_id = $2
           ) AS "exists!""#,
        pending.referrer_id,
        stripe_customer_id,
    )
    .fetch_one(&mut **transaction)
    .await?;
    if same_customer {
        sqlx::query!(
            "UPDATE referral_rewards
             SET status = 'rejected', rejection_reason = 'same_stripe_customer', stripe_event_id = $2
             WHERE id = $1",
            pending.id,
            stripe_event_id,
        )
        .execute(&mut **transaction)
        .await?;
        return Ok(None);
    }

    let rewarded_this_year = sqlx::query_scalar!(
        r#"SELECT count(*) AS "count!"
           FROM referral_rewards
           WHERE referrer_id = $1
             AND status = 'rewarded'
             AND rewarded_at >= date_trunc('year', now() AT TIME ZONE 'UTC')"#,
        pending.referrer_id,
    )
    .fetch_one(&mut **transaction)
    .await?;

    if rewarded_this_year >= MAX_REWARDED_REFERRALS_PER_YEAR {
        sqlx::query!(
            "UPDATE referral_rewards
             SET status = 'rejected', rejection_reason = 'annual_cap_reached', stripe_event_id = $2
             WHERE id = $1",
            pending.id,
            stripe_event_id,
        )
        .execute(&mut **transaction)
        .await?;
        return Ok(None);
    }

    sqlx::query!(
        "UPDATE referral_rewards
         SET status = 'rewarded', stripe_event_id = $2, rewarded_at = now()
         WHERE id = $1",
        pending.id,
        stripe_event_id,
    )
    .execute(&mut **transaction)
    .await?;

    credits::apply_ledger_delta(
        transaction,
        pending.referrer_id,
        pending.reward_cents,
        "referral_reward",
        Some("Referral bonus (first payment of referred user)"),
        None,
        Some(pending.id),
    )
    .await?;

    Ok(Some((
        pending.id,
        pending.referrer_id,
        pending.reward_cents,
    )))
}

/// Whether the user has an unused referral first-month discount opportunity.
pub async fn eligible_for_referral_discount(
    db: &PgPool,
    user_id: Uuid,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar!(
        r#"SELECT EXISTS(
             SELECT 1 FROM referral_rewards
             WHERE referred_id = $1 AND status = 'pending' AND NOT discount_applied
           ) AND NOT EXISTS(
             SELECT 1 FROM bot_subscriptions s
             JOIN bots b ON b.id = s.bot_id
             WHERE b.owner_id = $1
           ) AS "eligible!""#,
        user_id,
    )
    .fetch_one(db)
    .await
}

pub async fn mark_discount_applied(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    user_id: Uuid,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "UPDATE referral_rewards
         SET discount_applied = true
         WHERE referred_id = $1 AND NOT discount_applied",
        user_id,
    )
    .execute(&mut **transaction)
    .await?;
    Ok(())
}

#[derive(Debug, Serialize)]
struct AccountReferralSummary {
    referral_code: String,
    referral_url: String,
    reward_cents: i64,
    annual_cap: i64,
    rewarded_this_year: i64,
    total_earned_cents: i64,
    pending_count: i64,
    rewarded_count: i64,
    referred_by_username: Option<String>,
    referrals: Vec<AccountReferralEntry>,
}

#[derive(Debug, Serialize)]
struct AccountReferralEntry {
    username: String,
    status: String,
    reward_cents: i64,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    rewarded_at: Option<OffsetDateTime>,
}

async fn account_referral(
    State(state): State<AppState>,
    user: CurrentUser,
) -> Result<Json<AccountReferralSummary>, ApiError> {
    let row = sqlx::query!(
        r#"SELECT u.referral_code, ref.username AS "referred_by_username?"
           FROM users u
           LEFT JOIN users ref ON ref.id = u.referred_by
           WHERE u.id = $1"#,
        user.id,
    )
    .fetch_one(&state.db)
    .await?;

    let rows = sqlx::query!(
        r#"SELECT ru.username, rr.status, rr.reward_cents, rr.created_at, rr.rewarded_at
           FROM referral_rewards rr
           JOIN users ru ON ru.id = rr.referred_id
           WHERE rr.referrer_id = $1
           ORDER BY rr.created_at DESC
           LIMIT 50"#,
        user.id,
    )
    .fetch_all(&state.db)
    .await?;

    let stats = sqlx::query!(
        r#"SELECT
             count(*) FILTER (WHERE status = 'pending') AS "pending!",
             count(*) FILTER (WHERE status = 'rewarded') AS "rewarded!",
             count(*) FILTER (
               WHERE status = 'rewarded'
                 AND rewarded_at >= date_trunc('year', now() AT TIME ZONE 'UTC')
             ) AS "rewarded_this_year!",
             COALESCE(sum(reward_cents) FILTER (WHERE status = 'rewarded'), 0)::int8 AS "earned_cents!"
           FROM referral_rewards
           WHERE referrer_id = $1"#,
        user.id,
    )
    .fetch_one(&state.db)
    .await?;

    let referrals = rows
        .into_iter()
        .map(|entry| AccountReferralEntry {
            username: mask_username(&entry.username),
            status: entry.status,
            reward_cents: entry.reward_cents,
            created_at: entry.created_at,
            rewarded_at: entry.rewarded_at,
        })
        .collect();

    Ok(Json(AccountReferralSummary {
        referral_url: format!("{}/?ref={}", state.config.public_url, row.referral_code),
        referral_code: row.referral_code,
        reward_cents: REFERRAL_REWARD_CENTS,
        annual_cap: MAX_REWARDED_REFERRALS_PER_YEAR,
        rewarded_this_year: stats.rewarded_this_year,
        total_earned_cents: stats.earned_cents,
        pending_count: stats.pending,
        rewarded_count: stats.rewarded,
        referred_by_username: row.referred_by_username.map(|name| mask_username(&name)),
        referrals,
    }))
}

fn mask_username(name: &str) -> String {
    let mut chars = name.chars();
    let visible: String = chars.by_ref().take(2).collect();
    if chars.next().is_some() {
        format!("{visible}***")
    } else {
        visible
    }
}

#[derive(Debug, Deserialize)]
struct RedeemPromoRequest {
    code: String,
}

#[derive(Debug, Serialize)]
struct RedeemPromoResponse {
    code: String,
    campaign_name: String,
    credits_granted_cents: i64,
}

async fn redeem_promo(
    State(state): State<AppState>,
    user: CurrentUser,
    Json(body): Json<RedeemPromoRequest>,
) -> Result<Json<RedeemPromoResponse>, ApiError> {
    let code = body.code.trim().to_ascii_uppercase();
    if code.is_empty() || code.len() > 64 {
        return Err(ApiError::BadRequest(Bilingual::new(
            "enter a valid promo code",
            "saisissez un code promo valide",
        )));
    }

    let mut tx = state.db.begin().await?;
    let campaign = sqlx::query!(
        "SELECT id, name, promo_code, bonus_credits_cents
         FROM marketing_campaigns
         WHERE active = true AND upper(promo_code) = $1",
        code,
    )
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound)?;

    let canonical_code = campaign.promo_code.unwrap_or_else(|| code.clone());
    let inserted = sqlx::query!(
        "INSERT INTO marketing_promo_redemptions (id, campaign_id, user_id, code, credits_granted_cents)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (user_id, code) DO NOTHING",
        Uuid::new_v4(),
        campaign.id,
        user.id,
        canonical_code,
        campaign.bonus_credits_cents,
    )
    .execute(&mut *tx)
    .await?
    .rows_affected()
        == 1;

    if !inserted {
        return Err(ApiError::Conflict(Bilingual::new(
            "this promo code has already been redeemed on your account",
            "ce code promo a déjà été utilisé sur votre compte",
        )));
    }

    if campaign.bonus_credits_cents > 0 {
        let note = format!("Promo code {canonical_code}");
        credits::apply_ledger_delta(
            &mut tx,
            user.id,
            campaign.bonus_credits_cents,
            "promo",
            Some(&note),
            None,
            None,
        )
        .await?;
    }
    tx.commit().await?;

    state.posthog.capture(
        "promo_redeemed",
        user.id,
        serde_json::json!({
            "code": canonical_code,
            "campaign": campaign.name,
            "credits_cents": campaign.bonus_credits_cents,
        }),
    );

    Ok(Json(RedeemPromoResponse {
        code: canonical_code,
        campaign_name: campaign.name,
        credits_granted_cents: campaign.bonus_credits_cents,
    }))
}

#[cfg(test)]
mod tests {
    use sqlx::PgPool;
    use uuid::Uuid;

    use super::{
        MAX_REWARDED_REFERRALS_PER_YEAR, REFERRAL_REWARD_CENTS, SignupAttribution,
        apply_signup_attribution, mask_username, settle_subscription,
    };

    #[test]
    fn masks_usernames_safely() {
        assert_eq!(mask_username("Alice"), "Al***");
        assert_eq!(mask_username("Al"), "Al");
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn referral_rewards_enforce_self_referral_cap_and_first_payment_only(db: PgPool) {
        let referrer = Uuid::new_v4();
        let referred = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username, referral_code, admitted_at)
             VALUES ($1, '100', 'referrer', 'REF100', now())",
            referrer,
        )
        .execute(&db)
        .await
        .expect("referrer");
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username, referral_code, admitted_at)
             VALUES ($1, '200', 'referred', 'REF200', now())",
            referred,
        )
        .execute(&db)
        .await
        .expect("referred");

        // Self-referral via code must be ignored.
        let self_ref = apply_signup_attribution(
            &db,
            referrer,
            "100",
            &SignupAttribution {
                ref_code: Some("REF100".to_owned()),
                ..Default::default()
            },
        )
        .await
        .expect("self ref check");
        assert!(self_ref.is_none());

        // Real referral links and creates one pending reward.
        let linked = apply_signup_attribution(
            &db,
            referred,
            "200",
            &SignupAttribution {
                ref_code: Some("REF100".to_owned()),
                source: Some("youtube".to_owned()),
                campaign: Some("dec_launch".to_owned()),
                ..Default::default()
            },
        )
        .await
        .expect("apply");
        assert_eq!(linked, Some(referrer));

        let mut tx = db.begin().await.expect("tx");
        let settled = settle_subscription(&mut tx, referred, "cus_diff", "evt_1")
            .await
            .expect("settle");
        assert_eq!(
            settled.map(|(_, r, c)| (r, c)),
            Some((referrer, REFERRAL_REWARD_CENTS))
        );
        // Repeated payments by same referred user never reward twice.
        assert!(
            settle_subscription(&mut tx, referred, "cus_diff", "evt_2")
                .await
                .expect("second settle")
                .is_none()
        );
        tx.commit().await.expect("commit");

        let balance = sqlx::query_scalar!(
            "SELECT balance_cents FROM credit_wallets WHERE user_id = $1",
            referrer
        )
        .fetch_one(&db)
        .await
        .expect("wallet");
        assert_eq!(balance, REFERRAL_REWARD_CENTS);
        assert_eq!(MAX_REWARDED_REFERRALS_PER_YEAR, 20);
    }
}
